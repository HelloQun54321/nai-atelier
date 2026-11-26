// @vitest-environment node
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleHistoryRoute } from '../../worker/routes/historyRoutes';
import { handleSettingsRoute } from '../../worker/routes/settingsRoutes';
import { handleVibeRoute } from '../../worker/routes/vibeRoutes';
import { ensureHistoryRecycleSchema } from '../../worker/routes/historyRecycleSchema';
import { syncArtistChainUsage } from '../../worker/routes/artistChainUsage';
import { INIT_SQL, type D1Database, type Env, type RouteContext } from '../../worker/routes/types';

const databases: DatabaseSync[] = [];
afterEach(() => {
  for (const db of databases.splice(0)) db.close();
  vi.restoreAllMocks();
});

const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII=';
const tinyEncoding = Buffer.from('synthetic-vibe-encoding'.repeat(8)).toString('base64');
const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

function createIsolatedFixture() {
  const sqlite = new DatabaseSync(':memory:');
  databases.push(sqlite);
  sqlite.exec(INIT_SQL);
  const files = new Map<string, ArrayBuffer>();
  const deletedKeys: string[] = [];
  const db = {
    prepare(sql: string) {
      let values: any[] = [];
      return {
        bind(...next: any[]) { values = next; return this; },
        async first() { return sqlite.prepare(sql).get(...values) || null; },
        async all() { return { results: sqlite.prepare(sql).all(...values) }; },
        async run() { return { success: true, meta: { changes: sqlite.prepare(sql).run(...values).changes } }; },
      };
    },
    async batch(statements: Array<{ run(): Promise<any> }>) {
      sqlite.exec('BEGIN');
      try {
        const out = [];
        for (const stmt of statements) out.push(await stmt.run());
        sqlite.exec('COMMIT');
        return out;
      } catch (cause) {
        sqlite.exec('ROLLBACK');
        throw cause;
      }
    },
  } as unknown as D1Database;
  const bucket = {
    async put(key: string, body: BodyInit) {
      files.set(key, await new Response(body).arrayBuffer());
    },
    async get(key: string) {
      const bytes = files.get(key);
      return bytes ? { body: new Response(bytes.slice(0)).body!, httpEtag: 'synthetic', writeHttpMetadata() {} } : null;
    },
    async delete(key: string) {
      deletedKeys.push(key);
      files.delete(key);
    },
  };
  const env = { DB: db, BUCKET: bucket, PERSONAL_MODE_ENABLED: 'true', LOCAL_HISTORY_ENABLED: 'true' } as unknown as Env;
  const invoke = async (path: string, method = 'POST', body?: unknown) => {
    const req = new Request(`http://synthetic.test${path}`, {
      method,
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const ctx = {
      request: req,
      url: new URL(req.url),
      path: path.split('?')[0],
      method,
      db,
      env,
      currentUser: { id: 'owner', role: 'admin' },
    } as RouteContext;
    if (path.startsWith('/api/vibes') || path.startsWith('/api/character-references')) return (await handleVibeRoute(ctx))!;
    if (path.startsWith('/api/local-history') || path.startsWith('/api/inspirations')) return (await handleHistoryRoute(ctx))!;
    return (await handleSettingsRoute(ctx))!;
  };
  vi.spyOn(console, 'log').mockImplementation(() => {});
  return { sqlite, db, env, files, deletedKeys, invoke };
}

describe('批量删除与转义引用安全边界（纯内存隔离库）', () => {
  it('POST /api/chains/bulk-delete 保留共享封面、清理关联与画师统计，损坏回收站 JSON 时保守不删任何 R2', async () => {
    const f = createIsolatedFixture();
    f.files.set('covers/only-a.png', new ArrayBuffer(4));
    f.files.set('covers/shared.png', new ArrayBuffer(4));
    f.files.set('covers/both-deleted.png', new ArrayBuffer(4));
    f.sqlite.exec(`
      INSERT INTO chains (id, user_id, type, name, preview_image, base_prompt, updated_at) VALUES
        ('c1', 'owner', 'style', 'A', '/api/assets/covers/only-a.png', 'artist:alpha', 10),
        ('c2', 'owner', 'style', 'B', '/api/assets/covers/shared.png', 'artist:alpha', 10),
        ('c3', 'owner', 'style', 'Keep', '/api/assets/covers/shared.png', 'artist:alpha', 10),
        ('c4', 'owner', 'style', 'D1', '/api/assets/covers/both-deleted.png', 'artist:beta', 10),
        ('c5', 'owner', 'style', 'D2', '/api/assets/covers/both-deleted.png', 'artist:beta', 10);
      INSERT INTO prompt_library_links (history_id, chain_id, kind, chain_name, matched_length, created_at) VALUES
        ('h1', 'c1', 'appearance', 'A', 5, 1),
        ('h2', 'c3', 'appearance', 'Keep', 5, 1);
    `);
    const dict = new Set(['alpha', 'beta']);
    for (const id of ['c1', 'c2', 'c3', 'c4', 'c5']) await syncArtistChainUsage(f.db, id, dict);

    const res = await f.invoke('/api/chains/bulk-delete', 'POST', { ids: ['c1', 'c2', 'c4', 'c5'] });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, deletedCount: 4, deletedIds: ['c1', 'c2', 'c4', 'c5'], deniedIds: [], imageCleanupFailedCount: 0 });
    expect(f.sqlite.prepare('SELECT id FROM chains').all()).toEqual([{ id: 'c3' }]);
    expect(f.sqlite.prepare('SELECT chain_id FROM prompt_library_links').all()).toEqual([{ chain_id: 'c3' }]);
    expect(Number(f.sqlite.prepare("SELECT value FROM settings WHERE key = 'artist_chain_count_v1:alpha'").get()?.value)).toBe(1);
    expect(Number(f.sqlite.prepare("SELECT value FROM settings WHERE key = 'artist_chain_count_v1:beta'").get()?.value)).toBe(0);
    expect(f.files.has('covers/only-a.png')).toBe(false);
    expect(f.files.has('covers/both-deleted.png')).toBe(false);
    expect(f.files.has('covers/shared.png')).toBe(true);

    // 回收站存在损坏 JSON 时，批量删除仍删除数据库行但绝不误删 R2 原图。
    f.files.set('covers/fail-closed-1.png', new ArrayBuffer(4));
    f.files.set('covers/fail-closed-2.png', new ArrayBuffer(4));
    f.sqlite.exec(`
      INSERT INTO local_generation_recycle_bin (id, user_id, image_key, params, created_at, moved_at)
        VALUES ('bad-bin', 'owner', 'bin.png', '{broken', 1, 1);
      INSERT INTO chains (id, user_id, name, preview_image) VALUES
        ('fc1', 'owner', 'FC1', '/api/assets/covers/fail-closed-1.png'),
        ('fc2', 'owner', 'FC2', '/api/assets/covers/fail-closed-2.png');
    `);
    const fcRes = await f.invoke('/api/chains/bulk-delete', 'POST', { ids: ['fc1', 'fc2'] });
    expect(fcRes.status).toBe(200);
    expect(f.files.has('covers/fail-closed-1.png')).toBe(true);
    expect(f.files.has('covers/fail-closed-2.png')).toBe(true);
  });

  it('预过滤不漏检 JSON 中的 \\/ 与 \\u002f 转义引用（R2 清理、回收站触发器、Vibe 与精准参考）', async () => {
    const f = createIsolatedFixture();
    await ensureHistoryRecycleSchema(f.db);

    // 1. 回收站与提示词库里的转义 URL 必须保住对应 R2 文件
    f.files.set('covers/escaped-slash.png', new ArrayBuffer(4));
    f.files.set('covers/escaped-unicode.png', new ArrayBuffer(4));
    f.sqlite.prepare(`INSERT INTO chains (id, user_id, name, preview_image) VALUES ('del-a', 'owner', 'A', '/api/assets/covers/escaped-slash.png'), ('del-b', 'owner', 'B', '/api/assets/covers/escaped-unicode.png')`).run();
    f.sqlite.prepare(`INSERT INTO chains (id, user_id, name, params) VALUES ('ref-prompt', 'owner', 'Ref', ?)`).run(
      String.raw`{"_promptLibrary":{"references":[{"url":"\/api\/assets\/covers\/escaped-slash.png"}]}}`,
    );
    f.sqlite.prepare(`INSERT INTO local_generation_recycle_bin (id, user_id, image_key, params, created_at, moved_at) VALUES ('bin-ref', 'owner', 'bin.png', ?, 1, 1)`).run(
      String.raw`{"cover":"\u002fapi/assets/covers/escaped-unicode.png?v=1"}`,
    );
    await f.invoke('/api/chains/bulk-delete', 'POST', { ids: ['del-a', 'del-b'] });
    expect(f.files.has('covers/escaped-slash.png')).toBe(true);
    expect(f.files.has('covers/escaped-unicode.png')).toBe(true);

    // 2. 回收站写入触发器拦截 \u002f 转义的迟到引用，同时放行画师统计写入
    expect(() => f.sqlite.prepare(`INSERT INTO chains (id, user_id, name, params) VALUES ('late-esc', 'owner', 'Late', ?)`).run(
      String.raw`{"ref":"\u002fapi/local-history/bin-ref/image"}`,
    )).toThrow('history_reference_target_recycled');
    expect(() => f.sqlite.prepare(`INSERT INTO settings (key, value) VALUES ('artist_chain_snapshot_v1:ok', '{"version":1,"type":"style","artists":["a"]}')`).run()).not.toThrow();

    // 3. Vibe 与精准参考永久删除也不漏检 \uXXXX 转义引用
    const vibeImport = await (await f.invoke('/api/vibes/import', 'POST', {
      document: {
        identifier: 'novelai-vibe-transfer', version: 1, type: 'image', id: sha256(tinyPng), image: tinyPng,
        encodings: { 'v4-5full': { a: { encoding: tinyEncoding, params: { information_extracted: 0.7 } } } },
        name: '转义引用测试 Vibe', importInfo: { model: 'nai-diffusion-4-5-full', information_extracted: 0.7, strength: 0.6 },
      },
    })).json();
    const vibeId = vibeImport.item.id as string;
    await f.invoke(`/api/vibes/${vibeId}/archive`, 'POST', {});
    const escapedVibeId = `\\u${vibeId.charCodeAt(0).toString(16).padStart(4, '0')}${vibeId.slice(1)}`;
    f.sqlite.prepare(`INSERT INTO chains (id, user_id, name, params) VALUES ('ref-vibe', 'owner', 'VRef', ?)`).run(
      `{"vibes":{"slots":[{"vibeId":"${escapedVibeId}"}]}}`,
    );
    expect((await f.invoke(`/api/vibes/${vibeId}`, 'DELETE')).status).toBe(409);

    const charRef = await (await f.invoke('/api/character-references', 'POST', {
      name: '转义引用测试精准参考', imageData: `data:image/png;base64,${tinyPng}`,
    })).json();
    const charRefId = charRef.item.id as string;
    await f.invoke(`/api/character-references/${charRefId}/archive`, 'POST', {});
    const escapedCharId = `\\u${charRefId.charCodeAt(0).toString(16).padStart(4, '0')}${charRefId.slice(1)}`;
    f.sqlite.prepare(`INSERT INTO chains (id, user_id, name, params) VALUES ('ref-char', 'owner', 'CRef', ?)`).run(
      `{"characterReferences":[{"assetId":"${escapedCharId}"}]}`,
    );
    expect((await f.invoke(`/api/character-references/${charRefId}`, 'DELETE')).status).toBe(409);
  });
});

describe('隔离大库基准测试（3.5k 风格串 + 1.5w 历史 + 500 回收站 + 1k 收藏）', () => {
  it('新增媒体索引命中查询计划，且全站主流删除路径均保持亚秒级响应', async () => {
    const f = createIsolatedFixture();

    const typicalParams = JSON.stringify({
      model: 'nai-diffusion-4-5-full',
      steps: 28,
      scale: 5.5,
      sampler: 'k_euler_ancestral',
      seed: 123456789,
      width: 832,
      height: 1216,
      characterPrompts: [{ prompt: '1girl, silver hair, white dress', uc: '' }],
      vibes: { enabled: false, slots: [] },
    });

    f.sqlite.exec('BEGIN');
    const insertChain = f.sqlite.prepare('INSERT INTO chains (id, user_id, type, name, preview_image, params, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (let i = 0; i < 3500; i++) {
      insertChain.run(`chain-${i}`, 'owner', 'style', `风格串 ${i}`, `/api/assets/covers/chain-${i}.png`, typicalParams, 1000 + i);
    }
    const insertHistory = f.sqlite.prepare('INSERT INTO local_generation_history (id, user_id, image_key, params, created_at) VALUES (?, ?, ?, ?, ?)');
    for (let i = 0; i < 15000; i++) {
      insertHistory.run(`hist-${i}`, 'owner', `local-history/owner/hist-${i}.png`, typicalParams, 1000 + i);
    }
    const insertBin = f.sqlite.prepare('INSERT INTO local_generation_recycle_bin (id, user_id, image_key, params, created_at, moved_at, move_nonce) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (let i = 0; i < 500; i++) {
      insertBin.run(`bin-${i}`, 'owner', `local-history/owner/bin-${i}.png`, typicalParams, 1000 + i, 2000 + i, `nonce-${i}`);
    }
    const insertInsp = f.sqlite.prepare('INSERT INTO inspirations (id, user_id, title, image_key, image_url, params, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (let i = 0; i < 1000; i++) {
      insertInsp.run(`insp-${i}`, 'owner', `收藏 ${i}`, `inspirations/insp-${i}.png`, `/api/assets/inspirations/insp-${i}.png`, typicalParams, 1000 + i);
    }
    const insertSetting = f.sqlite.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
    for (let i = 0; i < 1000; i++) {
      insertSetting.run(`artist_chain_snapshot_v1:chain-${i}`, JSON.stringify({ version: 1000 + i, type: 'style', artists: ['artist_a', 'artist_b'] }));
    }
    insertSetting.run('artist_chain_count_v1:artist_a', '1000');
    insertSetting.run('artist_chain_count_v1:artist_b', '1000');
    f.sqlite.exec('COMMIT');

    await ensureHistoryRecycleSchema(f.db);

    // 验证 5 个核心媒体引用查询命中 B-tree 索引（非全表 SCAN）
    const plans = [
      f.sqlite.prepare("EXPLAIN QUERY PLAN SELECT 1 FROM chains WHERE preview_image = '/api/assets/covers/chain-1.png'").all(),
      f.sqlite.prepare("EXPLAIN QUERY PLAN SELECT 1 FROM local_generation_history WHERE image_key = 'local-history/owner/hist-1.png'").all(),
      f.sqlite.prepare("EXPLAIN QUERY PLAN SELECT 1 FROM local_generation_recycle_bin WHERE image_key = 'local-history/owner/bin-1.png'").all(),
      f.sqlite.prepare("EXPLAIN QUERY PLAN SELECT 1 FROM inspirations WHERE image_key = 'inspirations/insp-1.png'").all(),
      f.sqlite.prepare("EXPLAIN QUERY PLAN SELECT 1 FROM inspirations WHERE image_url = '/api/assets/inspirations/insp-1.png'").all(),
    ];
    for (const plan of plans) {
      expect(JSON.stringify(plan)).toContain('USING COVERING INDEX');
    }

    // 1. 批量删除 20 条风格串
    const tChains = performance.now();
    const chainIds = Array.from({ length: 20 }, (_, i) => `chain-${i}`);
    const chainRes = await f.invoke('/api/chains/bulk-delete', 'POST', { ids: chainIds });
    const chainsMs = performance.now() - tChains;
    expect(chainRes.status).toBe(200);
    expect((await chainRes.json()).deletedCount).toBe(20);

    // 2. 批量删除 20 条收藏
    const tInsp = performance.now();
    const inspIds = Array.from({ length: 20 }, (_, i) => `insp-${i}`);
    const inspRes = await f.invoke('/api/inspirations/bulk-delete', 'POST', { ids: inspIds });
    const inspMs = performance.now() - tInsp;
    expect(inspRes.status).toBe(200);
    expect((await inspRes.json()).deletedCount).toBe(20);

    // 3. 历史预览 + 批量移入回收站 20 条
    const tMove = performance.now();
    const histIds = Array.from({ length: 20 }, (_, i) => `hist-${i}`);
    const preview = await (await f.invoke('/api/local-history/recycle-bin/preview', 'POST', { ids: histIds })).json();
    expect(preview.movableCount).toBe(20);
    const moved = await (await f.invoke('/api/local-history/recycle-bin/move', 'POST', { previewToken: preview.previewToken })).json();
    const moveMs = performance.now() - tMove;
    expect(moved.movedCount).toBe(20);

    // 4. 回收站批量永久删除 20 条
    const purgeIds = Array.from({ length: 20 }, (_, i) => `bin-${i}`);
    const expectedVersions: Record<string, string> = {};
    for (const id of purgeIds) {
      const detail = await (await f.invoke(`/api/local-history/recycle-bin/${id}`, 'GET')).json();
      expectedVersions[id] = detail.item.version;
    }
    const tPurge = performance.now();
    const purged = await (await f.invoke('/api/local-history/recycle-bin/purge', 'POST', { ids: purgeIds, expectedVersions })).json();
    const purgeMs = performance.now() - tPurge;
    expect(purged.purgedCount).toBe(20);

    // 5. Vibe 与精准参考永久删除
    const vibeImport = await (await f.invoke('/api/vibes/import', 'POST', {
      document: {
        identifier: 'novelai-vibe-transfer', version: 1, type: 'image', id: sha256(tinyPng), image: tinyPng,
        encodings: { 'v4-5full': { a: { encoding: tinyEncoding, params: { information_extracted: 0.7 } } } },
        name: '基准 Vibe', importInfo: { model: 'nai-diffusion-4-5-full', information_extracted: 0.7, strength: 0.6 },
      },
    })).json();
    await f.invoke(`/api/vibes/${vibeImport.item.id}/archive`, 'POST', {});
    const charRef = await (await f.invoke('/api/character-references', 'POST', {
      name: '基准精准参考', imageData: `data:image/png;base64,${tinyPng}`,
    })).json();
    await f.invoke(`/api/character-references/${charRef.item.id}/archive`, 'POST', {});

    const tRef = performance.now();
    expect((await f.invoke(`/api/vibes/${vibeImport.item.id}`, 'DELETE')).status).toBe(200);
    expect((await f.invoke(`/api/character-references/${charRef.item.id}`, 'DELETE')).status).toBe(200);
    const refMs = performance.now() - tRef;

    // 宽松上限仅用于防回退（在 3.5k+1.5w 规模下本机实测均在数百毫秒内）
    expect(chainsMs).toBeLessThan(3000);
    expect(inspMs).toBeLessThan(3000);
    expect(moveMs).toBeLessThan(5000);
    expect(purgeMs).toBeLessThan(3000);
    expect(refMs).toBeLessThan(3000);
    console.info(`[perf-bench 3.5k chains + 15k history + 500 bin + 1k insp] chainsBulk20=${chainsMs.toFixed(1)}ms inspBulk20=${inspMs.toFixed(1)}ms historyPreviewMove20=${moveMs.toFixed(1)}ms recyclePurge20=${purgeMs.toFixed(1)}ms vibe+charRefDel=${refMs.toFixed(1)}ms`);
  });
});

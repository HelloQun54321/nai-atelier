import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { encode } from 'fast-png';
import { Miniflare, convertV4MiniflareOptions, Log, LogLevel } from 'miniflare';
import { fileURLToPath } from 'node:url';
import { projectRoot } from '../support/workspace.mjs';

// 普通 SQLite 通过不代表 D1 能执行：在实际本地 D1/R2 绑定下验证完整历史生命周期。
test('本地 D1：历史移入、恢复、永久删除与 Roll 引用的事务边界', async () => {
  const bundled = await build({ entryPoints: [fileURLToPath(new URL('../../worker/index.ts', import.meta.url))],
    absWorkingDir: projectRoot, bundle: true, format: 'esm', platform: 'browser', write: false, logLevel: 'silent' });
  const mf = new Miniflare(convertV4MiniflareOptions({ script: bundled.outputFiles[0].text, modules: true, compatibilityDate: '2026-04-09',
    d1Databases: ['DB'], d1Persist: false, r2Buckets: ['BUCKET'], r2Persist: false,
    bindings: { PERSONAL_MODE_ENABLED: 'true', LOCAL_HISTORY_ENABLED: 'true' }, log: new Log(LogLevel.NONE) }));
  const root = 'http://localhost/api/local-history';
  const invoke = async (path, body) => {
    const response = await mf.dispatchFetch(root + path, body === undefined ? undefined : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.equal(response.status, 200, `${path}: ${response.status}`);
    return response.json();
  };
  const bin = '/recycle-bin';
  const image = encode({ width: 2, height: 2, channels: 4, data: new Uint8Array(16).fill(255) });
  try {
    for (const id of ['plain', 'favorite', 'referenced']) {
      // 导入回执含原记录校验信息，本身不构成创作引用。
      await invoke(id === 'plain' ? '/import' : '', { id, isFavorite: id === 'favorite', prompt: `synthetic ${id}`, createdAt: 123,
        params: { steps: 28 }, imageUrl: 'data:image/png;base64,' + Buffer.from(image).toString('base64') });
    }
    const db = await mf.getD1Database('DB');
    await db.prepare('INSERT INTO chains(id,name,params) VALUES(?,?,?)')
      .bind('chain', 'synthetic chain', JSON.stringify({ image: '/api/local-history/referenced/image?full=1' })).run();

    const days = await invoke(bin + '/preview', { days: 7 });
    assert.equal(days.movableCount, 1);
    assert.equal(days.requestedCount, 3);
    const count = await invoke(bin + '/preview', { keepCount: 1 });
    assert.equal(count.movableCount, 1);
    assert.deepEqual(count.skipped, [{ id: 'favorite', reasons: ['favorite'] }]);

    const preview = await invoke(bin + '/preview', { ids: ['plain', 'favorite', 'referenced'] });
    assert.equal(preview.movableCount, 1);
    assert.deepEqual(preview.skipped, [{ id: 'favorite', reasons: ['favorite'] }, { id: 'referenced', reasons: ['chain'] }]);
    const moved = await invoke(bin + '/move', { previewToken: preview.previewToken });
    assert.deepEqual(moved.completedIds, ['plain'], JSON.stringify(moved));
    assert.deepEqual(moved.skipped, preview.skipped);

    const media = await mf.dispatchFetch(root + bin + '/plain/image');
    assert.equal(media.status, 200);
    assert.deepEqual(new Uint8Array(await media.arrayBuffer()), image);
    const first = (await invoke(bin + '/plain')).item;
    const restored = await invoke(bin + '/restore', { ids: ['plain'], expectedVersions: { plain: first.version } });
    assert.deepEqual(restored.completedIds, ['plain']);
    assert.equal((await invoke('/plain')).item.prompt, 'synthetic plain');

    await db.prepare('UPDATE chains SET params = ? WHERE id = ?').bind('unreadable', 'chain').run();
    const protectedMove = await invoke(bin + '/move', { ids: ['plain'] });
    assert.deepEqual(protectedMove.skipped, [{ id: 'plain', reasons: ['reference_check_failed'] }]);
    assert.equal((await invoke('/plain')).item.id, 'plain');
    await db.prepare('UPDATE chains SET params = ? WHERE id = ?').bind('{}', 'chain').run();
    assert.deepEqual((await invoke(bin + '/move', { ids: ['plain'] })).completedIds, ['plain']);
    const again = (await invoke(bin + '/plain')).item;
    const purged = await invoke(bin + '/purge', { ids: ['plain'], expectedVersions: { plain: again.version } });
    assert.deepEqual(purged.completedIds, ['plain']);
    assert.deepEqual(purged.warnings, []);
    assert.equal(await (await mf.getR2Bucket('BUCKET')).get('local-history/local-owner/plain.png'), null);
    assert.equal((await invoke(bin)).count, 0);

    const rollUrl = 'http://localhost/api/style-roll';
    const candidate = { id: 'candidate', tags: [{ tag: 'synthetic artist', weight: 1 }], createdAt: 1, archived: false };
    const experiment = {
      version: 1, id: 'synthetic-roll', name: 'synthetic roll', revision: 0, createdAt: 1, updatedAt: 1,
      template: { prompt: '{style}, synthetic subject', negativePrompt: '', params: {
        model: 'nai-diffusion-4-5-full', seed: 1, width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral',
      } },
      artists: [], candidates: [candidate], rounds: [], rules: { minArtists: 1, maxArtists: 1, minWeight: 1, maxWeight: 1 },
    };
    const saveRoll = body => mf.dispatchFetch(rollUrl, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const id = 'roll-original';
    await invoke('/import', { id, prompt: 'synthetic roll original', createdAt: 456, sourceChainId: `style-roll:${experiment.id}`,
      modules: [{ id: `style-roll:${candidate.id}`, name: 'Roll', content: '', isActive: false }],
      params: { steps: 28 }, imageUrl: 'data:image/png;base64,' + Buffer.from(image).toString('base64') });
    const beforeRoll = await invoke(bin + '/preview', { ids: [id] });
    assert.equal(beforeRoll.movableCount, 1);
    const created = await saveRoll(experiment);
    assert.equal(created.status, 200);
    const { experiment: savedRoll } = await created.json();
    const afterRoll = await invoke(bin + '/move', { previewToken: beforeRoll.previewToken });
    assert.deepEqual(afterRoll.completedIds, []);
    assert.deepEqual(afterRoll.skipped, [{ id, reasons: ['roll'] }]);

    const archived = await saveRoll({ ...savedRoll, candidates: [{ ...candidate, archived: true }] });
    assert.equal(archived.status, 200);
    const { experiment: archivedRoll } = await archived.json();
    assert.deepEqual((await invoke(bin + '/move', { ids: [id] })).completedIds, [id]);
    // 移入先提交时，既不能重新启用旧候选，也不能删除记录后重建同一个悬空关联。
    const refused = await saveRoll({ ...archivedRoll, candidates: [candidate] });
    assert.equal(refused.status, 409);
    assert.match(await refused.text(), /候选原图已在历史回收站/);
    assert.equal((await mf.dispatchFetch(`${rollUrl}/${experiment.id}?revision=${archivedRoll.revision}`, { method: 'DELETE' })).status, 200);
    assert.equal((await saveRoll(experiment)).status, 409);
    const rollBinItem = (await invoke(`${bin}/${id}`)).item;
    assert.deepEqual((await invoke(bin + '/restore', { ids: [id], expectedVersions: { [id]: rollBinItem.version } })).completedIds, [id]);
    assert.equal((await saveRoll(experiment)).status, 200);

    // 验证真实 D1 下的批量删除（触发 deleteR2Files 多键路径，不得触碰 D1 复合 SELECT 分支上限）及参考库永久删除。
    const bucket = await mf.getR2Bucket('BUCKET');
    const apiJson = async (urlPath, method = 'POST', body) => {
      const res = await mf.dispatchFetch(`http://localhost${urlPath}`, {
        method,
        ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      });
      return { status: res.status, body: await res.json() };
    };
    await bucket.put('covers/d1-a.png', image);
    await bucket.put('covers/d1-b.png', image);
    await bucket.put('covers/d1-shared.png', image);
    await db.prepare(`INSERT INTO chains (id, user_id, name, preview_image) VALUES
      ('d1-c1', 'local-owner', 'C1', '/api/assets/covers/d1-a.png'),
      ('d1-c2', 'local-owner', 'C2', '/api/assets/covers/d1-b.png'),
      ('d1-c3', 'local-owner', 'C3', '/api/assets/covers/d1-shared.png'),
      ('d1-c4', 'local-owner', 'C4', '/api/assets/covers/d1-shared.png')`).run();
    const bulkChains = await apiJson('/api/chains/bulk-delete', 'POST', { ids: ['d1-c1', 'd1-c2', 'd1-c3'] });
    assert.equal(bulkChains.status, 200);
    assert.equal(bulkChains.body.deletedCount, 3);
    assert.equal(bulkChains.body.imageCleanupFailedCount, 0);
    assert.equal(await bucket.get('covers/d1-a.png'), null);
    assert.equal(await bucket.get('covers/d1-b.png'), null);
    assert.notEqual(await bucket.get('covers/d1-shared.png'), null);

    await bucket.put('inspirations/d1-i1.png', image);
    await bucket.put('inspirations/d1-i2.png', image);
    await db.prepare(`INSERT INTO inspirations (id, user_id, title, image_key, image_url, created_at) VALUES
      ('d1-i1', 'local-owner', 'I1', 'inspirations/d1-i1.png', '/api/assets/inspirations/d1-i1.png', 1),
      ('d1-i2', 'local-owner', 'I2', 'inspirations/d1-i2.png', '/api/assets/inspirations/d1-i2.png', 1)`).run();
    const bulkInsp = await apiJson('/api/inspirations/bulk-delete', 'POST', { ids: ['d1-i1', 'd1-i2'] });
    assert.equal(bulkInsp.status, 200);
    assert.equal(bulkInsp.body.deletedCount, 2);
    assert.equal(await bucket.get('inspirations/d1-i1.png'), null);
    assert.equal(await bucket.get('inspirations/d1-i2.png'), null);

    const charCreated = await apiJson('/api/character-references', 'POST', {
      name: 'D1 精准参考', imageData: 'data:image/png;base64,' + Buffer.from(image).toString('base64'),
    });
    assert.equal(charCreated.status, 201);
    assert.equal((await apiJson(`/api/character-references/${charCreated.body.item.id}/archive`, 'POST', {})).status, 200);
    const charDeleted = await apiJson(`/api/character-references/${charCreated.body.item.id}`, 'DELETE');
    assert.equal(charDeleted.status, 200, JSON.stringify(charDeleted.body));

    const vibeB64 = Buffer.from(image).toString('base64');
    const vibeImported = await apiJson('/api/vibes/import', 'POST', {
      document: {
        identifier: 'novelai-vibe-transfer', version: 1, type: 'image', id: createHash('sha256').update(vibeB64).digest('hex'), image: vibeB64,
        encodings: { 'v4-5full': { a: { encoding: Buffer.from('synthetic-vibe-encoding'.repeat(8)).toString('base64'), params: { information_extracted: 0.7 } } } },
        name: 'D1 Vibe', importInfo: { model: 'nai-diffusion-4-5-full', information_extracted: 0.7, strength: 0.6 },
      },
    });
    assert.equal(vibeImported.status, 200, JSON.stringify(vibeImported.body));
    assert.equal((await apiJson(`/api/vibes/${vibeImported.body.item.id}/archive`, 'POST', {})).status, 200);
    const vibeDeleted = await apiJson(`/api/vibes/${vibeImported.body.item.id}`, 'DELETE');
    assert.equal(vibeDeleted.status, 200, JSON.stringify(vibeDeleted.body));

    // 真实 D1 下回收站批量永久删除（>=2 条，走 deleteR2Files 多键路径）
    for (const hid of ['d1-purge-1', 'd1-purge-2']) {
      await invoke('/import', { id: hid, prompt: `synthetic ${hid}`, createdAt: 789,
        params: { steps: 28 }, imageUrl: 'data:image/png;base64,' + vibeB64 });
    }
    assert.deepEqual((await invoke(bin + '/move', { ids: ['d1-purge-1', 'd1-purge-2'] })).completedIds, ['d1-purge-1', 'd1-purge-2']);
    const purgeVersions = {};
    for (const hid of ['d1-purge-1', 'd1-purge-2']) purgeVersions[hid] = (await invoke(`${bin}/${hid}`)).item.version;
    const bulkPurged = await invoke(bin + '/purge', { ids: ['d1-purge-1', 'd1-purge-2'], expectedVersions: purgeVersions });
    assert.deepEqual(bulkPurged.completedIds, ['d1-purge-1', 'd1-purge-2']);
    assert.deepEqual(bulkPurged.warnings, []);
    assert.equal(await bucket.get('local-history/local-owner/d1-purge-1.png'), null);
    assert.equal(await bucket.get('local-history/local-owner/d1-purge-2.png'), null);
  } finally { await mf.dispose(); }
});

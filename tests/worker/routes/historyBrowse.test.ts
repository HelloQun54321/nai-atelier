import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleHistoryRoute } from '../../../worker/routes/historyRoutes';
import { INIT_SQL, type D1Database, type RouteContext } from '../../../worker/routes/types';
import { buildBrowserHistoryOrder } from '../../../services/historyBrowse';
import type { LocalGenItem } from '../../../types';

const sqlite = new DatabaseSync(':memory:');
const statements: string[] = [];
const bucket = { get: vi.fn(), put: vi.fn(), delete: vi.fn() };
const db = { prepare(query: string) {
  statements.push(query); let values: unknown[] = [];
  return {
    bind(...next: unknown[]) { values = next; return this; },
    async first() { return sqlite.prepare(query).get(...values as (string | number)[]) || null; },
    async all() { return { results: sqlite.prepare(query).all(...values as (string | number)[]) }; },
    async run() { return { success: true, meta: { changes: sqlite.prepare(query).run(...values as (string | number)[]).changes } }; },
  };
} } as unknown as D1Database;
const invoke = async (query = '', body?: unknown) => {
  const path = body === undefined ? `/api/local-history/browse${query}` : '/api/local-history/browse-page';
  const request = new Request(`http://localhost${path}`, { method: body === undefined ? 'GET' : 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return (await handleHistoryRoute({ request, url: new URL(request.url), path: new URL(request.url).pathname, method: request.method, db, currentUser: { id: 'owner' }, env: { LOCAL_HISTORY_ENABLED: 'true', BUCKET: bucket } } as unknown as RouteContext))!;
};
const items = Array.from({ length: 65 }, (_, index) => ({
  id: `row-${String(index).padStart(3, '0')}`, createdAt: 1000 + Math.floor(index / 2),
  prompt: index % 2 ? '100%_tag' : 'normal prompt', negativePrompt: 'negative test',
  params: { model: index % 2 ? 'model-a' : 'model-b', ...(index % 2 ? { _local_edit: { operation: 'inpaint' } } : {}) },
  edit: index % 2 ? { operation: 'inpaint' } : undefined,
  isFavorite: index % 3 === 0, favoriteAt: 5000 - index,
  sourceChainId: index % 2 ? 'preset' : undefined, sourceChainName: index % 2 ? '合成来源' : undefined,
})) as LocalGenItem[];
beforeAll(async () => { sqlite.exec(INIT_SQL); await invoke(); });
beforeEach(() => {
  sqlite.exec('DELETE FROM local_generation_history');
  const insert = sqlite.prepare('INSERT INTO local_generation_history (id,user_id,image_key,prompt,negative_prompt,params,source_chain_id,source_chain_name,is_favorite,favorite_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  for (const item of items) insert.run(item.id, 'owner', `synthetic/${item.id}`, item.prompt, item.negativePrompt || '', JSON.stringify(item.params), item.sourceChainId || null, item.sourceChainName || '', Number(item.isFavorite), item.favoriteAt || null, item.createdAt);
  insert.run('private-other', 'other-owner', 'other-key', 'private', '', '{}', null, '', 1, 9000, 9000);
  statements.length = 0; vi.clearAllMocks();
});
afterAll(() => sqlite.close());

it('外部图片反推结果沿用灵感持久化，按精确来源和所有者恢复，两类 Tag 与页码分离', async () => {
  const requestInspiration = async (suffix = '', body?: unknown) => {
    const request = new Request(`http://localhost/api/inspirations${suffix}`, { method: body === undefined ? 'GET' : 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return (await handleHistoryRoute({ request, url: new URL(request.url), path: '/api/inspirations', method: request.method, db, currentUser: { id: 'owner', username: 'test', role: 'admin' }, env: { BUCKET: bucket } } as unknown as RouteContext))!;
  };
  sqlite.exec('DELETE FROM inspirations');
  const analysis = { externalSourceTags: ['原站标签'], externalSourcePage: 1, imageTagger: { result: { model: 'test', tags: [] }, prompt: 'blue hair', createdAt: 1 } };
  for (const [id, sourceType, sourceId] of [['p', 'pixiv', '100'], ['d', 'danbooru', '100'], ['other', 'pixiv', '101']]) {
    expect((await requestInspiration('', { id, sourceType, sourceId, imageUrl: '/api/assets/test', prompt: 'blue hair', analysis })).status).toBe(200);
  }
  sqlite.prepare('UPDATE inspirations SET user_id = ? WHERE id = ?').run('other-owner', 'other');
  for (const [sourceType, expected] of [['pixiv', 'p'], ['danbooru', 'd']]) {
    const found = await (await requestInspiration(`?sourceType=${sourceType}&sourceId=100`)).json();
    expect(found.map((item: { id: string }) => item.id)).toEqual([expected]);
    expect(found[0]).toMatchObject({ prompt: 'blue hair', analysis });
  }
  expect(await (await requestInspiration('?sourceType=pixiv&sourceId=101')).json()).toEqual([]);
  expect(await (await requestInspiration('?sourceType=pixiv&sourceId=100%27%20OR%201%3D1')).json()).toEqual([]);
  expect((await requestInspiration('?sourceType=unknown&sourceId=100')).status).toBe(400);
  expect((await requestInspiration('?sourceType=pixiv')).status).toBe(400);
  expect((await requestInspiration('?sourceType=&sourceId=')).status).toBe(400);
  expect(bucket.put).not.toHaveBeenCalled();
});

describe('历史浏览查询（隔离 SQLite，无真实资产）', () => {
  it('历史与灵感按 ID 读取完整详情，旧记录不受首页限制，拒绝其他所有者', async () => {
    const detail = async (path: string) => {
      const request = new Request(`http://localhost${path}`);
      return (await handleHistoryRoute({ request, url: new URL(request.url), path, method: 'GET', db, currentUser: { id: 'owner' }, env: { LOCAL_HISTORY_ENABLED: 'true', BUCKET: bucket } } as unknown as RouteContext))!;
    };
    const row = await detail('/api/local-history/row-000');
    expect(row.status).toBe(200);
    expect(await row.json()).toMatchObject({ item: { id: 'row-000', prompt: 'normal prompt', imageUrl: '/api/local-history/row-000/image', params: { model: 'model-b' } } });
    sqlite.prepare('UPDATE local_generation_history SET external_source = ?, external_id = ? WHERE id = ?').run('st-chatu8', 'a'.repeat(64), 'row-000');
    expect(await (await detail('/api/local-history/row-000')).json()).toMatchObject({ item: { imageUrl: `/api/integrations/st-chatu8/history/${'a'.repeat(64)}/image` } });
    sqlite.prepare('INSERT OR REPLACE INTO inspirations (id,user_id,title,prompt,created_at,updated_at) VALUES (?,?,?,?,?,?)').run('detail-test', 'owner', '完整灵感', 'long prompt', 1, 1);
    expect(await (await detail('/api/inspirations/detail-test')).json()).toMatchObject({ item: { id: 'detail-test', title: '完整灵感', prompt: 'long prompt' } });
    sqlite.prepare('UPDATE inspirations SET user_id = ? WHERE id = ?').run('other-owner', 'detail-test');
    for (const path of ['/api/local-history/private-other', '/api/local-history/missing', '/api/inspirations/detail-test', '/api/inspirations/missing']) expect((await detail(path)).status).toBe(404);
    expect(bucket.get).not.toHaveBeenCalled(); expect(bucket.put).not.toHaveBeenCalled();
  });
  it.each(['newest', 'oldest', 'favorite', 'random'] as const)('%s 的完整索引与浏览器兼容读取一致且稳定', async sort => {
    const query = { sort, seed: 'stable', favoriteOnly: sort === 'favorite' };
    const suffix = `?sort=${sort}&seed=stable${query.favoriteOnly ? '&favorite=1' : ''}`;
    const first = await (await invoke(suffix)).json();
    expect(first.ids).toEqual(buildBrowserHistoryOrder(items, query).ids);
    expect(await (await invoke(suffix)).json()).toEqual(first);
    expect(first.ids).not.toContain('private-other');
    expect(statements.every(sql => /^\s*SELECT\b/i.test(sql))).toBe(true);
    expect(bucket.get).not.toHaveBeenCalled(); expect(bucket.put).not.toHaveBeenCalled(); expect(bucket.delete).not.toHaveBeenCalled();
  });
  it('组合日期/模型/方式/来源/收藏，搜索通配符按字面匹配且排序不能注入 SQL', async () => {
    const result = await (await invoke('?from=1004&to=1014&model=model-a&operation=inpaint&source=preset&favorite=1&search=100%25_tag&sort=oldest')).json();
    expect(result.ids).toEqual(['row-009', 'row-015', 'row-021', 'row-027']);
    expect((await (await invoke('?search=合成来源')).json()).ids).toHaveLength(32);
    expect((await (await invoke('?search=negative%20test')).json()).ids).toHaveLength(65);
    expect((await (await invoke('?sort=created_at;DROP%20TABLE%20local_generation_history')).json()).ids).toHaveLength(65);
    const unfavorited = await (await invoke('?favorite=0')).json();
    expect(unfavorited.ids).toEqual(buildBrowserHistoryOrder(items, { favoriteFilter: 'unfavorited' }).ids);
    expect(unfavorited.ids).toHaveLength(43);
  });
  it('新图不会改变既有索引的按 ID 翻页，跨页没有重复，读取隔离其他用户', async () => {
    const { ids } = await (await invoke('?sort=random&seed=stable')).json() as { ids: string[] };
    sqlite.prepare('INSERT INTO local_generation_history (id,user_id,image_key,created_at) VALUES (?,?,?,?)').run('new', 'owner', 'new-key', 9999);
    const all = [];
    for (let page = 0; page < 4; page++) {
      const result = await (await invoke('', { ids: ids.slice(page * 20, page * 20 + 20) })).json();
      all.push(...result.items.map((item: { id: string }) => item.id));
    }
    expect(all).toEqual(ids); expect(new Set(all).size).toBe(65);
    expect((await (await invoke('', { ids: ['private-other', ids[2], ids[1], ids[2]] })).json()).items.map((item: { id: string }) => item.id)).toEqual([ids[2], ids[1]]);
  });
  it('非法 ID 批次被拒绝，已删除 ID 跳过，不读取原图', async () => {
    expect((await invoke('', { ids: [1] })).status).toBe(400);
    expect((await invoke('', { ids: Array(101).fill('row-000') })).status).toBe(400);
    const response = await (await invoke('', { ids: ['missing', 'row-001'] })).json();
    expect(response.items.map((item: { id: string }) => item.id)).toEqual(['row-001']);
    expect(bucket.get).not.toHaveBeenCalled();
  });
  it('手动将历史图片归并到已有风格串：跳过系统托管来源、校验类型与访客权限，并在风格串历史查询中可见', async () => {
    sqlite.exec("DELETE FROM chains");
    sqlite.prepare("INSERT INTO chains (id, user_id, type, name, created_at) VALUES (?, ?, ?, ?, ?)").run('style-target', 'owner', 'style', '复古厚涂', 1);
    sqlite.prepare("INSERT INTO chains (id, user_id, type, name, created_at) VALUES (?, ?, ?, ?, ?)").run('char-target', 'owner', 'character', '角色卡', 2);
    sqlite.prepare("UPDATE local_generation_history SET source_chain_id = 'roll:exp-1' WHERE id = 'row-002'").run();
    sqlite.prepare("UPDATE local_generation_history SET source_chain_id = 'artist-sample:a' WHERE id = 'row-004'").run();

    const callLink = async (body: unknown, role = 'admin') => {
      const request = new Request('http://localhost/api/local-history/link-source', { method: 'POST', body: JSON.stringify(body) });
      return (await handleHistoryRoute({ request, url: new URL(request.url), path: '/api/local-history/link-source', method: 'POST', db, currentUser: { id: 'owner', role }, env: { LOCAL_HISTORY_ENABLED: 'true', BUCKET: bucket } } as unknown as RouteContext))!;
    };

    expect((await callLink({ ids: ['row-000'], sourceChainId: 'style-target' }, 'guest')).status).toBe(403);
    expect((await callLink({ ids: ['row-000'], sourceChainId: 'missing-chain' })).status).toBe(404);
    expect((await callLink({ ids: ['row-000'], sourceChainId: 'char-target' })).status).toBe(400);

    const res = await callLink({ ids: ['row-000', 'row-001', 'row-002', 'row-004', 'private-other'], sourceChainId: 'style-target' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      updatedCount: 2,
      skippedCount: 3,
      updatedIds: ['row-000', 'row-001'],
      skippedIds: ['row-002', 'row-004', 'private-other'],
      sourceChainId: 'style-target',
      sourceChainName: '复古厚涂',
      sourceChainType: 'style',
    });

    const listReq = new Request('http://localhost/api/local-history?sourceChainId=style-target');
    const listRes = (await handleHistoryRoute({ request: listReq, url: new URL(listReq.url), path: '/api/local-history', method: 'GET', db, currentUser: { id: 'owner' }, env: { LOCAL_HISTORY_ENABLED: 'true', BUCKET: bucket } } as unknown as RouteContext))!;
    const listBody = await listRes.json() as { items: Array<{ id: string; sourceChainName?: string }> };
    expect(listBody.items.map(item => item.id).sort()).toEqual(['row-000', 'row-001']);
    expect(listBody.items[0].sourceChainName).toBe('复古厚涂');
  });
  it('连续筛选复用 models/sources 聚合缓存，历史写入或归并后立即失效并反映最新来源', async () => {
    const first = await (await invoke('?sort=newest')).json() as { models: string[]; sources: Array<{ id: string; name: string }> };
    expect(first.models).toEqual(['model-a', 'model-b']);
    statements.length = 0;

    const second = await (await invoke('?model=model-a&sort=oldest')).json() as { models: string[]; sources: Array<{ id: string; name: string }> };
    expect(second.models).toEqual(first.models);
    expect(second.sources).toEqual(first.sources);
    expect(statements.some(sql => /SELECT DISTINCT|GROUP BY/i.test(sql))).toBe(false);

    sqlite.prepare("INSERT OR REPLACE INTO chains (id, user_id, type, name, created_at) VALUES (?, ?, ?, ?, ?)").run('fresh-chain', 'owner', 'style', '新归并风格', 1);
    const linkReq = new Request('http://localhost/api/local-history/link-source', { method: 'POST', body: JSON.stringify({ ids: ['row-000'], sourceChainId: 'fresh-chain' }) });
    await handleHistoryRoute({ request: linkReq, url: new URL(linkReq.url), path: '/api/local-history/link-source', method: 'POST', db, currentUser: { id: 'owner', role: 'admin' }, env: { LOCAL_HISTORY_ENABLED: 'true', BUCKET: bucket } } as unknown as RouteContext);

    statements.length = 0;
    const afterLink = await (await invoke('?sort=newest')).json() as { sources: Array<{ id: string; name: string }> };
    expect(statements.some(sql => /GROUP BY/i.test(sql))).toBe(true);
    expect(afterLink.sources.some(item => item.id === 'fresh-chain' && item.name === '新归并风格')).toBe(true);
  });

  it('GET /api/inspirations 全量读取支持 ETag / If-None-Match 304 且在新增/更新后立即失效', async () => {
    sqlite.exec('DELETE FROM inspirations');
    sqlite.prepare('INSERT INTO inspirations (id, user_id, title, image_url, prompt, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('insp-1', 'owner', '灵感一', '/api/assets/1.png', 'sky', 100, 100);
    const callInspirations = (ifNoneMatch?: string) => {
      const url = new URL('http://localhost/api/inspirations');
      const headers = ifNoneMatch ? { 'If-None-Match': ifNoneMatch } : undefined;
      return handleHistoryRoute({ request: new Request(url, { headers }), url, path: url.pathname, method: 'GET', db, currentUser: { id: 'owner', role: 'admin' }, env: { BUCKET: bucket } } as unknown as RouteContext);
    };
    const first = (await callInspirations())!;
    expect(first.status).toBe(200);
    const etag = first.headers.get('ETag')!;
    expect(etag).toMatch(/^W\/"inspirations-/);
    expect(await first.json()).toHaveLength(1);

    statements.length = 0;
    const hit = (await callInspirations(etag))!;
    expect(hit.status).toBe(304);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('COUNT(*)');

    sqlite.prepare('UPDATE inspirations SET updated_at = 200, title = ? WHERE id = ?').run('灵感一改', 'insp-1');
    const afterUpdate = (await callInspirations(etag))!;
    expect(afterUpdate.status).toBe(200);
    expect(afterUpdate.headers.get('ETag')).not.toBe(etag);
    expect((await afterUpdate.json())[0].title).toBe('灵感一改');
  });
});

it('轨迹按实际来源跨组读取，隔离其他用户、回收站与无关历史，内部关联不混入模型参数', async () => {
  const set = sqlite.prepare('UPDATE local_generation_history SET params = ? WHERE id = ?');
  set.run(JSON.stringify({ _local_edit: { operation: 'inpaint', parentHistoryId: 'row-000' } }), 'row-001');
  const trajectory = { groupId: 'edit', parentId: 'row-001' };
  for (const id of ['row-002', 'row-003', 'private-other']) set.run(JSON.stringify({ _local_trajectory: trajectory }), id);
  const request = new Request('http://localhost/api/local-history?trajectoryId=row-003');
  const result = await handleHistoryRoute({ request, url: new URL(request.url), path: '/api/local-history',
    method: 'GET', db, currentUser: { id: 'owner' }, env: { LOCAL_HISTORY_ENABLED: 'true', BUCKET: bucket } } as unknown as RouteContext);
  expect((await result!.json() as { ids: string[] }).ids.sort()).toEqual(['row-000', 'row-001', 'row-002', 'row-003']);
  const response = await invoke('', { ids: ['row-002'] });
  const { items: [item] } = await response.json() as { items: LocalGenItem[] };
  expect(item.trajectory).toEqual(trajectory);
  expect(item.params).not.toHaveProperty('_local_trajectory');
});

describe('创作轨迹只切换已存在的连线', () => {
  const call = async (suffix: string, body?: unknown, role = 'admin') => {
    const request = new Request('http://localhost/api/local-history' + suffix, body === undefined ? undefined
      : { method: 'POST', body: JSON.stringify(body) });
    const url = new URL(request.url);
    return (await handleHistoryRoute({ request, url, path: url.pathname, method: request.method, db,
      currentUser: { id: 'owner', role }, env: { LOCAL_HISTORY_ENABLED: 'true', BUCKET: bucket } } as unknown as RouteContext))!;
  };
  const setParams = (id: string, params: unknown) => sqlite.prepare('UPDATE local_generation_history SET params = ? WHERE id = ?')
    .run(JSON.stringify(params), id);
  const params = (id: string) => JSON.parse(sqlite.prepare('SELECT params FROM local_generation_history WHERE id = ?').get(id)!.params as string);
  const related = async (id: string) => ((await (await call('?trajectoryId=' + id)).json()).ids as string[]).sort();

  it('封面只作已记录的轨迹来源，断开和接回不需要伪造历史或由客户端指定父图', async () => {
    const parentId = 'cover:' + '1'.repeat(32);
    setParams('row-001', { _local_trajectory: { groupId: 'first', parentId } });
    setParams('row-002', { _local_trajectory: { groupId: 'later', parentId: 'row-001' } });
    setParams('row-003', { _local_trajectory: { groupId: 'older-branch', parentId } });
    expect(await related(parentId)).toEqual(['row-001', 'row-002', 'row-003']);
    expect(await related('row-002')).toEqual(['row-001', 'row-002', 'row-003']);
    expect((await call('/trajectory', { id: 'row-001', detached: true })).status).toBe(200);
    expect(await related(parentId)).toEqual(['row-003']);
    expect((await call('/trajectory', { id: 'row-001', detached: false, parentId: 'row-003' })).status).toBe(200);
    expect(await related(parentId)).toEqual(['row-001', 'row-002', 'row-003']);
    expect(params('row-001')._local_trajectory.parentId).toBe(parentId);
  });

  it('整组断开、重新连接都保留底图和下游关系，其他用户同名分组完全不动', async () => {
    const link = { groupId: 'same-recipe', parentId: 'row-000' };
    const edit = { operation: 'inpaint', parentHistoryId: 'row-000', strength: 0.88 };
    setParams('row-001', { _local_trajectory: { ...link, assistant: true }, _local_edit: edit });
    setParams('row-002', { _local_trajectory: { ...link, maskMark: 'b'.repeat(32) }, _local_edit: edit });
    setParams('row-003', { _local_trajectory: { groupId: 'next', parentId: 'row-002' } });
    setParams('private-other', { _local_trajectory: link });
    expect(await related('row-000')).toEqual(['row-000', 'row-001', 'row-002', 'row-003']);
    const detach = { id: 'row-002', detached: true, parentId: 'private-other', groupId: 'next' };
    expect((await call('/trajectory', detach, 'guest')).status).toBe(403);
    expect((await call('/trajectory', detach)).status).toBe(200);
    expect((await call('/trajectory', detach)).status).toBe(409);
    expect(await related('row-000')).toEqual(['row-000']);
    expect(await related('row-002')).toEqual(['row-001', 'row-002', 'row-003']);
    expect(params('row-001')).toEqual({ _local_trajectory: { ...link, assistant: true, detached: true }, _local_edit: edit });
    expect(params('row-002')).toEqual({ _local_trajectory: { ...link, maskMark: 'b'.repeat(32), detached: true }, _local_edit: edit });
    expect(params('private-other')).toEqual({ _local_trajectory: link });
    expect((await call('/trajectory', { id: 'row-001', detached: false })).status).toBe(200);
    expect(await related('row-003')).toEqual(['row-000', 'row-001', 'row-002', 'row-003']);
    expect(bucket.get).not.toHaveBeenCalled();
    expect(bucket.put).not.toHaveBeenCalled();
    expect(bucket.delete).not.toHaveBeenCalled();
  });
  it('旧编辑图可以撤销断开，新起点不能凭底图恢复连接，拒绝其他用户和无效历史', async () => {
    const edit = { operation: 'image-to-image', parentHistoryId: 'row-000' };
    setParams('row-001', { _local_edit: edit });
    setParams('row-002', { _local_edit: edit, _local_trajectory: { groupId: 'new', detached: true } });
    expect((await call('/trajectory', { id: 'private-other', detached: true })).status).toBe(404);
    expect((await call('/trajectory', { id: 'row-001', detached: 'true' })).status).toBe(400);
    expect((await call('/trajectory', { id: 'row-001', detached: true })).status).toBe(200);
    expect(await related('row-001')).toEqual(['row-001']);
    expect((await call('/trajectory', { id: 'row-001', detached: false })).status).toBe(200);
    expect(await related('row-000')).toEqual(['row-000', 'row-001']);
    expect((await call('/trajectory', { id: 'row-002', detached: false })).status).toBe(409);
    expect(params('row-002')._local_edit).toEqual(edit);
  });
});

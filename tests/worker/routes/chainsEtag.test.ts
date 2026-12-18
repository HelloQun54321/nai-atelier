import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { handleSettingsRoute } from '../../../worker/routes/settingsRoutes';
import { INIT_SQL, type D1Database, type RouteContext } from '../../../worker/routes/types';

const sqlite = new DatabaseSync(':memory:');
const queries: string[] = [];

const db = {
  prepare(sql: string) {
    let values: unknown[] = [];
    const exec = {
      sql,
      bind(...bound: unknown[]) {
        values = bound;
        return exec;
      },
      async first() {
        queries.push(sql);
        return sqlite.prepare(sql).get(...values as (string | number | null)[]) || null;
      },
      async all() {
        queries.push(sql);
        return { results: sqlite.prepare(sql).all(...values as (string | number | null)[]) };
      },
      async run() {
        queries.push(sql);
        const res = sqlite.prepare(sql).run(...values as (string | number | null)[]);
        return { success: true, meta: { changes: res.changes } };
      },
    };
    return exec;
  },
  async batch(statements: Array<{ run: () => Promise<unknown> }>) {
    const results = [];
    for (const stmt of statements) results.push(await stmt.run());
    return results;
  },
  async dump() {
    return new ArrayBuffer(0);
  },
  async exec(sql: string) {
    sqlite.exec(sql);
    return { results: [], success: true, meta: {} };
  },
} as unknown as D1Database;

const invoke = (
  path: string,
  options: { method?: string; body?: unknown; role?: string; ifNoneMatch?: string } = {},
) => {
  const method = options.method || 'GET';
  const headers: Record<string, string> = {};
  if (options.ifNoneMatch) headers['If-None-Match'] = options.ifNoneMatch;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const request = new Request(`http://localhost${path}`, {
    method,
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  return handleSettingsRoute({
    request,
    env: { ASSETS: { fetch: async () => new Response() } },
    url: new URL(request.url),
    path: new URL(request.url).pathname,
    method,
    db,
    currentUser: { id: 'owner', username: 'owner', role: options.role || 'admin' },
    initDB: async () => { sqlite.exec(INIT_SQL); },
  } as RouteContext);
};

beforeAll(() => {
  sqlite.exec(INIT_SQL);
});

beforeEach(() => {
  sqlite.exec('DELETE FROM chains');
  sqlite.prepare(`INSERT INTO chains (id, user_id, username, type, name, tags, guest_hidden, created_at, updated_at)
    VALUES ('c1', 'owner', 'owner', 'style', '风格一', '[]', 0, 100, 100),
           ('c2', 'owner', 'owner', 'style', '私密二', '[]', 1, 200, 200)`).run();
  queries.length = 0;
});

afterAll(() => {
  sqlite.close();
});

it('GET /api/chains 支持 ETag / If-None-Match 304，且游客与管理员作用域隔离', async () => {
  const first = (await invoke('/api/chains'))!;
  expect(first.status).toBe(200);
  const adminEtag = first.headers.get('ETag')!;
  expect(adminEtag).toMatch(/^W\/"chains-all-/);
  expect(await first.json()).toHaveLength(2);

  // 管理员命中 304：仅执行覆盖索引元数据查询，不执行 SELECT *
  queries.length = 0;
  const hit = (await invoke('/api/chains', { ifNoneMatch: adminEtag }))!;
  expect(hit.status).toBe(304);
  expect(hit.headers.get('ETag')).toBe(adminEtag);
  expect(queries.some(sql => /SELECT \*/i.test(sql))).toBe(false);

  // 游客使用管理员 ETag 不得命中 304，必须返回过滤后的列表和 guest ETag
  const guestRes = (await invoke('/api/chains', { role: 'guest', ifNoneMatch: adminEtag }))!;
  expect(guestRes.status).toBe(200);
  const guestEtag = guestRes.headers.get('ETag')!;
  expect(guestEtag).toMatch(/^W\/"chains-guest-/);
  expect((await guestRes.json()).map((item: { id: string }) => item.id)).toEqual(['c1']);

  const guestHit = (await invoke('/api/chains', { role: 'guest', ifNoneMatch: guestEtag }))!;
  expect(guestHit.status).toBe(304);
});

it('PUT /api/chains/:id 返回增量回执并立即使旧 ETag 失效', async () => {
  const first = (await invoke('/api/chains'))!;
  const oldEtag = first.headers.get('ETag')!;

  const putRes = (await invoke('/api/chains/c1', {
    method: 'PUT',
    body: { name: '风格一改', tags: ['夜景', 'aitag'], previewImage: '' },
  }))!;
  expect(putRes.status).toBe(200);
  const putBody = await putRes.json() as { success: boolean; updatedAt: number; tags: string[]; previewImage: string };
  expect(putBody.success).toBe(true);
  expect(putBody.updatedAt).toBeGreaterThan(100);
  expect(putBody.tags).toEqual(['夜景']);
  expect(putBody.previewImage).toBe('');

  const afterPut = (await invoke('/api/chains', { ifNoneMatch: oldEtag }))!;
  expect(afterPut.status).toBe(200);
  expect(afterPut.headers.get('ETag')).not.toBe(oldEtag);
  const updated = (await afterPut.json()).find((item: { id: string }) => item.id === 'c1');
  expect(updated.name).toBe('风格一改');
});

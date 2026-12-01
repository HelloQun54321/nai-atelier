// @vitest-environment node
import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, it, vi } from 'vitest';
import { handleAitagRoute } from '../../../worker/routes/aitagRoutes';
import { INIT_SQL, type D1Database, type RouteContext } from '../../../worker/routes/types';

const databases: DatabaseSync[] = [];
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); databases.splice(0).forEach(db => db.close()); });
function fixture(options: { maxD1Bytes?: number } = {}) {
  const sqlite = new DatabaseSync(':memory:'); databases.push(sqlite); sqlite.exec(INIT_SQL);
  const encoder = new TextEncoder();
  const db = { prepare(sql: string) {
    let values: any[] = [];
    return { bind(...next: any[]) { values = next; return this; },
      async first() { return sqlite.prepare(sql).get(...values) || null; },
      async all() { return { results: sqlite.prepare(sql).all(...values) }; },
      async run() {
        if (options.maxD1Bytes) {
          for (const value of values) {
            if (typeof value === 'string' && encoder.encode(value).byteLength > options.maxD1Bytes) {
              throw new Error('D1_ERROR: string or blob too big: SQLITE_TOOBIG');
            }
          }
        }
        return { success: true, meta: { changes: sqlite.prepare(sql).run(...values).changes } };
      },
    };
  }, async batch(statements: { run(): Promise<unknown> }[]) { const result = []; for (const statement of statements) result.push(await statement.run()); return result; } } as unknown as D1Database;
  const files = new Map<string, Uint8Array>(), pending: Promise<unknown>[] = [];
  const invoke = async (path: string) => {
    const url = new URL(path, 'http://localhost');
    return (await handleAitagRoute({ db, url, path: url.pathname, method: 'GET', request: new Request(url), currentUser: { id: 'owner' },
      env: { BUCKET: {
        put: async (key: string, bytes: ArrayBuffer | Uint8Array) => files.set(key, bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)),
        get: async (key: string) => {
          const stored = files.get(key);
          return stored ? { text: async () => new TextDecoder().decode(stored) } : null;
        },
      } },
      ctx: { waitUntil: (task: Promise<unknown>) => pending.push(task) }, initDB: async () => { throw new Error('不迁移真实资料'); },
    } as unknown as RouteContext))!;
  };
  return { sqlite, files, pending, invoke };
}
const works = [1, 2].map(id => ({ id, title: `synthetic-${id}`, AI_type: 'NAI', image_count: 2 }));
const detail = (id: number) => ({ work: works[id - 1], images: [{ work_id: id, file_name: `${id}_p3.png`, remote_image_url: `https://ai-img.10118899.xyz/${id}.png`, ai_json: { prompt: `recipe-${id}`, model: 'nai-diffusion-4-5-full' } }] });

it.each([
  ['q=Taitaile', '/api/ai_works_search'],
  ['prompt=synthetic-no-match', '/api/ai_works_search'],
  ['sort=monthly&time_range=current&q=Taitaile', '/api/rank/monthly/real'],
  ['sort=monthly&time_range=m2026-09&q=Taitaile', '/api/rank/monthly/fixed'],
])('搜索及月榜的 404 完整空列表按在线无结果处理：%s', async (query, remotePath) => {
  const f = fixture();
  const fetch = vi.fn(async (value: string | URL) => {
    expect(new URL(value).pathname).toBe(remotePath);
    return Response.json({ page: 1, page_size: 60, total: 0, items: [] }, { status: 404 });
  });
  vi.stubGlobal('fetch', fetch);
  const response = await f.invoke(`/api/aitag/search?${query}`);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ page: 1, page_size: 60, total: 0, items: [], source: 'remote' });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(f.files.size).toBe(0);
  expect(f.sqlite.prepare('SELECT COUNT(*) AS count FROM aitag_works').get()?.count).toBe(0);
  await Promise.all(f.pending);
});

it.each([
  [404, { error: 'not found' }],
  [404, { page: 1, page_size: 60, total: 0, items: [], error: 'sensitive_content_blocked' }],
  [404, { page: 1, page_size: 60, total: 0, items: [{ id: 1 }] }],
  [404, { total: 0, items: [] }],
  [503, { page: 1, page_size: 60, total: 0, items: [] }],
])('非正常空结果仍上报上游错误：%s %j', async (status, payload) => {
  const f = fixture();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(payload, { status })));
  await expect(f.invoke('/api/aitag/search?q=synthetic')).rejects.toThrow(`aitag HTTP ${status}`);
  expect(f.pending).toHaveLength(0);
  expect(f.files.size).toBe(0);
});

it('详情 404 不被搜索空结果规则吞掉，损坏 JSON 仍报错', async () => {
  const f = fixture();
  const fetch = vi.fn(async () => Response.json({ page: 1, page_size: 60, total: 0, items: [] }, { status: 404 }));
  vi.stubGlobal('fetch', fetch);
  await expect(f.invoke('/api/aitag/work/999')).rejects.toThrow('aitag HTTP 404');
  fetch.mockImplementation(async () => new Response('<html>upstream error</html>', { status: 404 }));
  await expect(f.invoke('/api/aitag/search?q=synthetic')).rejects.toThrow('aitag HTTP 404');
  fetch.mockImplementation(async () => new Response('invalid JSON'));
  await expect(f.invoke('/api/aitag/search?q=synthetic')).rejects.toThrow('aitag returned invalid JSON');
});

it('按作品编号直接取缓存条目，不触发关键词全表匹配', async () => {
  const f = fixture();
  await f.invoke('/api/aitag/cache/first-images?ids=&timeout_ms=0');
  f.sqlite.prepare("INSERT INTO aitag_works(id,source_sort,source_page,source_index,ai_type,raw_json,local_cover_url,first_image_json,is_favorite) VALUES(3,'new',1,0,'NAI','{}','/synthetic/three.png',NULL,1)").run();
  f.sqlite.prepare('INSERT INTO aitag_work_details(work_id,detail_json) VALUES(3,?)')
    .run(JSON.stringify({ images: [{ ai_json: { prompt: 'detail-only-needle' }, local_image_url: '/synthetic/three.png' }] }));
  const byId = await (await f.invoke('/api/aitag/cache/search?ids=3')).json() as any;
  expect(byId.items.map((work: any) => work.id)).toEqual([3]);
  expect(byId.total).toBe(1);
  // 关键词不再扫描整组详情：同样的词用 q 搜不到，但按编号仍可直接取回。
  const byQuery = await (await f.invoke('/api/aitag/cache/search?q=detail-only-needle')).json() as any;
  expect(byQuery.items).toHaveLength(0);
});

it('列表下发首图派生结论，不再附带完整参数', async () => {
  const f = fixture();
  await f.invoke('/api/aitag/cache/first-images?ids=&timeout_ms=0');
  f.sqlite.prepare("INSERT INTO aitag_works(id,source_sort,source_page,source_index,ai_type,raw_json,local_cover_url,first_image_json,is_favorite) VALUES(9,'new',1,0,'NAI','{}','/synthetic/nine.png',?,1)")
    .run(JSON.stringify({
      ai_json: { model: 'NovelAI Diffusion V4.5 1229B44F', width: 832, height: 1216, prompt: '1girl, artist:synthetic', reference_image_multiple: ['synthetic'] },
      prompt_text: '1girl, artist:synthetic',
    }));
  const data = await (await f.invoke('/api/aitag/cache/search?ids=9')).json() as any;
  const work = data.items[0];
  expect(work.firstImage.ai_json).toBeUndefined();
  expect(work.firstImage.prompt_text).toBe('1girl, artist:synthetic');
  expect(work.firstImageMeta).toMatchObject({ width: 832, height: 1216, hasVibe: true, hasPrecise: false, hasMetadata: true });
  expect(work.firstImageMeta.model).toContain('V4.5');
  expect(work.firstImageMeta.promptText).toContain('artist:synthetic');
});

it('首图资料独立参与缓存关键词和提示词检索，兼容旧列表、详情及缓存组合', async () => {
  const f = fixture();
  await f.invoke('/api/aitag/cache/first-images?ids=&timeout_ms=0');
  const insert = f.sqlite.prepare("INSERT INTO aitag_works(id,source_sort,source_page,source_index,ai_type,raw_json,local_cover_url,first_image_json,is_favorite) VALUES(?,'new',1,?,'NAI',?,?,?,1)");
  insert.run(1,0,'{}','/synthetic/one.png',JSON.stringify({ai_json:{prompt:'audit-needle, artist:synthetic'}}));
  insert.run(2,1,JSON.stringify({prompt:'audit-needle'}),null,null);
  insert.run(3,2,'{}','/synthetic/three.png',null);
  insert.run(4,3,'{}',null,'broken-json');
  insert.run(6,4,'{}','/synthetic/six.png',JSON.stringify({ai_json:{prompt:'normal',uc:'negative-needle',model:'metadata-only'}}));
  insert.run(7,5,'{}','/synthetic/seven.png',JSON.stringify({ai_json:JSON.stringify({Comment:JSON.stringify({v4_prompt:{caption:{base_caption:'comment-needle',char_captions:[{char_caption:'char-needle'}]}},uc:'excluded-needle'})})}));
  f.sqlite.prepare('INSERT INTO aitag_work_details(work_id,detail_json) VALUES(3,?)').run(JSON.stringify({images:[{ai_json:{prompt:'audit-needle'},local_image_url:'/synthetic/three.png'}]}));
  // 提示词检索覆盖整组详情；关键词只查作品自身字段与首图元数据，不再逐行扫描详情 JSON。
  const promptAll = await (await f.invoke('/api/aitag/cache/search?prompt=AUDIT-NEEDLE')).json() as any;
  expect(promptAll.items.map((work: any) => work.id)).toEqual([1,2,3]);
  const qAll = await (await f.invoke('/api/aitag/cache/search?q=AUDIT-NEEDLE')).json() as any;
  expect(qAll.items.map((work: any) => work.id)).toEqual([1,2]);
  for (const field of ['prompt','q']) {
    const first = await (await f.invoke(`/api/aitag/cache/search?cacheFilter=first-image&${field}=audit-needle`)).json() as any;
    expect(first.items.map((work: any) => work.id)).toEqual([1]); expect(first.total).toBe(1);
  }
  const promptFull = await (await f.invoke('/api/aitag/cache/search?cacheFilter=full&prompt=audit-needle')).json() as any;
  expect(promptFull.items.map((work: any) => work.id)).toEqual([3]);
  // 详情命中依赖提示词检索：关键词不再把整组详情算作命中。
  const qFull = await (await f.invoke('/api/aitag/cache/search?cacheFilter=full&q=audit-needle')).json() as any;
  expect(qFull.items).toHaveLength(0);
  const favorite = await (await f.invoke('/api/aitag/cache/search?cacheFilter=favorite&q=audit-needle&prompt=artist%3Asynthetic')).json() as any;
  expect(favorite.items.map((work: any) => work.id)).toEqual([1]);
  for (const value of ['negative-needle','metadata-only','excluded-needle']) {
    const result = await (await f.invoke(`/api/aitag/cache/search?cacheFilter=first-image&prompt=${value}`)).json() as any;
    expect(result.items).toHaveLength(0);
  }
  for (const value of ['comment-needle','char-needle']) {
    const result = await (await f.invoke(`/api/aitag/cache/search?cacheFilter=first-image&prompt=${value}`)).json() as any;
    expect(result.items.map((work: any) => work.id)).toEqual([7]);
  }
  expect(f.files.size).toBe(0); expect(f.pending).toHaveLength(0);
});

it.each(['new','monthly'])('资料等待只在同一来源批次提前所需作品，sort=%s，所有原图仍保存', async sort => {
  vi.useFakeTimers(); const f = fixture();
  const listed = [...works, {...works[1],id:3}]; const requested: number[] = [];
  let finish!: (value: Response) => void;
  vi.stubGlobal('fetch', vi.fn(async (value: string | URL) => {
    const url = new URL(value);
    if (url.pathname.includes('ai_works_search')) return Response.json({items:listed,total:3,page:1});
    if (url.hostname === 'aitag.win') {
      const id = Number(url.pathname.split('/').pop()); requested.push(id);
      if (id === 1) return new Promise<Response>(resolve => { finish = resolve; });
      return Response.json({...detail(2),work:listed[id-1],images:[{...detail(2).images[0],work_id:id,remote_image_url:`https://ai-img.10118899.xyz/${id}.png`}]});
    }
    if (url.hostname !== 'ai-img.10118899.xyz') throw new Error('测试禁止外网');
    return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'image/png'}});
  }));
  await f.invoke('/api/aitag/search'); expect(requested).toEqual([1]);
  await f.invoke(`/api/aitag/cache/first-images?ids=3&metadata_ids=3,999&timeout_ms=0&sort=${sort}`);
  finish(Response.json(detail(1))); await vi.advanceTimersByTimeAsync(550);
  expect(requested).toEqual(sort === 'new' ? [1,3] : [1,2]);
  await vi.advanceTimersByTimeAsync(1650); await Promise.all(f.pending);
  expect(requested).toEqual(sort === 'new' ? [1,3,2] : [1,2,3]);
  expect(f.files.size).toBe(3);
});

it.each([false, true])('慢原图不阻塞元数据和下一作品，图片失败=%s仍保留真实资料且普通poll不提前命中', async failImage => {
  vi.useFakeTimers(); const f = fixture();
  let finish!: (value: Response) => void;
  const slow = new Promise<Response>(resolve => { finish = resolve; });
  const fetch = vi.fn(async (value: string | URL) => {
    const url = new URL(value);
    if (url.hostname === 'aitag.win' && url.pathname.includes('ai_works_search')) return Response.json({ items: works, total: 2, page: 1 });
    if (url.hostname === 'aitag.win' && url.pathname.startsWith('/api/work/')) return Response.json(detail(Number(url.pathname.split('/').pop())));
    if (url.hostname === 'ai-img.10118899.xyz') return url.pathname === '/1.png' ? slow : new Response(new Uint8Array([2, 3, 4]), { headers: { 'content-type': 'image/png' } });
    throw new Error('测试禁止外网');
  }); vi.stubGlobal('fetch', fetch); vi.spyOn(console, 'error').mockImplementation(() => {});
  await f.invoke('/api/aitag/search?page=1');
  expect(f.pending).toHaveLength(1);
  let settled = false; void f.pending[0].then(() => { settled = true; });
  await vi.advanceTimersByTimeAsync(0);
  const early = await (await f.invoke('/api/aitag/cache/first-images?ids=1,2&metadata_ids=1,2&timeout_ms=0')).json() as any;
  expect(early.items).toHaveLength(1); expect(early.items[0]).toMatchObject({ id: 1, firstImageStatus: 'metadata', firstImageMeta: { promptText: 'recipe-1' } });
  expect(early.items[0].firstImage.ai_json).toBeUndefined();
  expect(early.items[0].localFirstImageUrl).toBeFalsy(); expect(f.files.size).toBe(0);
  await vi.advanceTimersByTimeAsync(550);
  const next = await (await f.invoke('/api/aitag/cache/first-images?ids=1,2&metadata_ids=2,999&timeout_ms=0')).json() as any;
  expect(next.items.map((item: any) => item.id)).toEqual([2]); expect(next.items[0].firstImageMeta.promptText).toBe('recipe-2');
  expect(fetch.mock.calls.filter(([url]) => new URL(url).hostname === 'ai-img.10118899.xyz')).toHaveLength(1);
  const ordinary = await (await f.invoke('/api/aitag/cache/first-images?ids=1,2&timeout_ms=0')).json() as any;
  expect(ordinary.items).toEqual([]); expect(ordinary.timedOut).toBe(true);
  expect(settled).toBe(false);
  // 重复列表请求复用同作品在途任务，不再获取详情或启动重复原图保存。
  await f.invoke('/api/aitag/search?page=1');
  expect(fetch.mock.calls.filter(([url]) => String(url).includes('/api/work/'))).toHaveLength(2);
  finish(failImage ? new Response(null, { status: 503 }) : new Response(new Uint8Array([1, 9, 8]), { headers: { 'content-type': 'image/png' } }));
  await vi.advanceTimersByTimeAsync(1100); await Promise.all(f.pending);
  expect(settled).toBe(true);
  const final = await (await f.invoke('/api/aitag/cache/first-images?ids=1,2&timeout_ms=0')).json() as any;
  expect(final.items).toHaveLength(2);
  expect(final.items[0].firstImageMeta.promptText).toBe('recipe-1');
  expect(final.items[0].firstImageStatus).toBe(failImage ? 'error' : 'cached');
  if (!failImage) expect(f.files.get('aitag-covers/1.webp')).toEqual(new Uint8Array([1, 9, 8]));
  expect(f.files.get('aitag-covers/2.webp')).toEqual(new Uint8Array([2, 3, 4]));
  expect(f.sqlite.prepare('SELECT COUNT(*) AS count FROM aitag_work_details').get()?.count).toBe(0);
  if (!failImage) {
    const calls = fetch.mock.calls.length;
    await f.invoke('/api/aitag/search?page=1'); await Promise.all(f.pending);
    expect(fetch).toHaveBeenCalledTimes(calls + 1);
    expect(vi.getTimerCount()).toBe(0);
  }
});

it('图片连续失败两次后停止本批图片请求，元数据继续取得；下次请求可复用资料重试图片', async () => {
  vi.useFakeTimers(); const f = fixture();
  const three = [...works, { ...works[1], id: 3 }];
  let failing = true;
  const fetch = vi.fn(async (value: string | URL) => {
    const url = new URL(value);
    if (url.pathname.includes('ai_works_search')) return Response.json({ items: three, total: 3, page: 1 });
    if (url.hostname === 'aitag.win') {
      const id = Number(url.pathname.split('/').pop()); return Response.json({ work: { id }, images: [{ work_id: id, file_name: `${id}_p0`, remote_image_url: `https://ai-img.10118899.xyz/${id}.png`, ai_json: { prompt: String(id) } }] });
    }
    if (url.hostname !== 'ai-img.10118899.xyz') throw new Error('测试禁止外网');
    return failing ? new Response(null, { status: 503 }) : new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/png' } });
  }); vi.stubGlobal('fetch', fetch); vi.spyOn(console, 'error').mockImplementation(() => {});
  await f.invoke('/api/aitag/search'); await vi.advanceTimersByTimeAsync(1650); await Promise.all(f.pending);
  expect(fetch.mock.calls.filter(([url]) => new URL(url).hostname === 'ai-img.10118899.xyz')).toHaveLength(2);
  const metadata = await (await f.invoke('/api/aitag/cache/first-images?ids=3&metadata_ids=3&timeout_ms=0')).json() as any;
  expect(metadata.items[0]).toMatchObject({ id: 3, firstImageStatus: 'metadata' });
  failing = false; await f.invoke('/api/aitag/search');
  await vi.advanceTimersByTimeAsync(1650); await Promise.all(f.pending);
  expect(fetch.mock.calls.filter(([url]) => new URL(url).hostname === 'aitag.win' && String(url).includes('/api/work/'))).toHaveLength(3);
  expect(f.files.size).toBe(3);
});

it('旧首图JSON损坏时回退远程资料并恢复图片缓存', async () => {
  vi.useFakeTimers(); const f = fixture();
  await f.invoke('/api/aitag/cache/first-images?ids=1&timeout_ms=0');
  f.sqlite.prepare("INSERT INTO aitag_works (id,source_sort,first_image_json) VALUES (1,'new','broken-json')").run();
  const fetch = vi.fn(async (value: string | URL) => {
    const url = new URL(value);
    if (url.pathname.includes('ai_works_search')) return Response.json({ items: [works[0]], total: 1 });
    if (url.hostname === 'aitag.win') return Response.json(detail(1));
    if (url.hostname === 'ai-img.10118899.xyz') return new Response(new Uint8Array([7]), { headers: { 'content-type': 'image/png' } });
    throw new Error('测试禁止外网');
  }); vi.stubGlobal('fetch', fetch);
  await f.invoke('/api/aitag/search'); await vi.advanceTimersByTimeAsync(550); await Promise.all(f.pending);
  expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/api/work/1'))).toBe(true);
  const row = f.sqlite.prepare('SELECT first_image_json,cover_status FROM aitag_works WHERE id=1').get()!;
  expect(JSON.parse(String(row.first_image_json)).ai_json.prompt).toBe('recipe-1'); expect(row.cover_status).toBe('cached');
});

it('慢图迟到失败不降级详情已经保存成功的首图快照，排队图片也复用新成功结果', async () => {
  vi.useFakeTimers(); const f = fixture(); let finish!: (value: Response) => void;
  const slow = new Promise<Response>(resolve => { finish = resolve; });
  const fetch = vi.fn(async (value: string | URL) => {
    const url = new URL(value);
    if (url.pathname.includes('ai_works_search')) return Response.json({ items: works, total: 2 });
    if (url.hostname === 'aitag.win') return Response.json(detail(Number(url.pathname.split('/').pop())));
    if (url.hostname === 'ai-img.10118899.xyz') return slow;
    throw new Error('测试禁止外网');
  }); vi.stubGlobal('fetch', fetch); vi.spyOn(console, 'error').mockImplementation(() => {});
  await f.invoke('/api/aitag/search'); await vi.advanceTimersByTimeAsync(550);
  const snapshots = works.map(work => ({ ...detail(work.id).images[0], local_image_url: `/api/assets/actual-${work.id}.png`, image_cache_status: 'cached' }));
  const update = f.sqlite.prepare("UPDATE aitag_works SET local_cover_url=?,first_image_json=?,cover_status='cached' WHERE id=?");
  snapshots.forEach((snapshot, index) => update.run(snapshot.local_image_url, JSON.stringify(snapshot), index + 1));
  finish(new Response(null, { status: 503 })); await vi.advanceTimersByTimeAsync(550); await Promise.all(f.pending);
  expect(fetch.mock.calls.filter(([url]) => new URL(url).hostname === 'ai-img.10118899.xyz')).toHaveLength(1);
  for (const [index, snapshot] of snapshots.entries()) {
    const row = f.sqlite.prepare('SELECT local_cover_url,first_image_json,cover_status FROM aitag_works WHERE id=?').get(index + 1)!;
    expect(row.local_cover_url).toBe(snapshot.local_image_url); expect(row.cover_status).toBe('cached'); expect(JSON.parse(String(row.first_image_json))).toEqual(snapshot);
  }
});

it('超大作品详情自动转存 R2 并在 D1 保留轻量索引，不触发 SQLITE_TOOBIG', async () => {
  const f = fixture({ maxD1Bytes: 1_000_000 });
  const bigChunk = 'x'.repeat(600_000);
  const bigDetail = {
    work: { id: 151768757, title: 'synthetic-oversized', AI_type: 'NAI', image_count: 2 },
    images: [0, 1].map(index => ({
      work_id: 151768757,
      author_id: 52919215,
      image_type: 'NAI',
      file_name: `151768757_p${index}.webp`,
      remote_image_url: `https://ai-img.10118899.xyz/NAI/52919215/151768757_p${index}.webp`,
      ai_json: { prompt: `oversized-prompt-${index}`, payload: bigChunk },
    })),
  };
  const fetch = vi.fn(async (value: string | URL) => {
    const url = new URL(value);
    if (url.pathname.endsWith('/api/work/151768757')) return Response.json(bigDetail);
    if (url.hostname === 'ai-img.10118899.xyz') return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/webp' } });
    throw new Error('测试禁止外网');
  });
  vi.stubGlobal('fetch', fetch);

  await f.invoke('/api/aitag/cache/first-images?ids=&timeout_ms=0');
  f.sqlite.prepare("INSERT INTO aitag_works(id,source_sort,source_page,source_index,ai_type,raw_json) VALUES(151768757,'new',1,0,'NAI','{}')").run();

  const firstResp = await f.invoke('/api/aitag/work/151768757');
  expect(firstResp.status).toBe(200);
  const firstBody = await firstResp.json() as any;
  expect(firstBody.images).toHaveLength(2);
  expect(firstBody.images[0].ai_json.prompt).toBe('oversized-prompt-0');
  await Promise.all(f.pending);

  const row = f.sqlite.prepare('SELECT detail_json FROM aitag_work_details WHERE work_id=151768757').get() as { detail_json: string };
  expect(row.detail_json.length).toBeLessThan(900_000);
  expect(JSON.parse(row.detail_json)._detailR2Key).toBe('aitag-details/151768757.json');
  expect(f.files.has('aitag-details/151768757.json')).toBe(true);

  const cachedResp = await f.invoke('/api/aitag/work/151768757');
  expect(cachedResp.status).toBe(200);
  const cachedBody = await cachedResp.json() as any;
  expect(cachedBody.images[1].ai_json.prompt).toBe('oversized-prompt-1');
  expect(cachedBody.work.hasFullyCachedImages).toBe(true);
  expect(fetch.mock.calls.filter(([url]) => String(url).endsWith('/api/work/151768757'))).toHaveLength(1);

  const listBody = await (await f.invoke('/api/aitag/cache/search?ids=151768757')).json() as any;
  expect(listBody.items[0]).toMatchObject({ id: 151768757, hasCachedDetail: true, hasFullyCachedImages: true, image_count: 2 });
});

it('指定画师筛选在在线搜索与本地缓存下均严格按画师 ID 或昵称过滤，剔除标题/标签撞词杂项', async () => {
  const f = fixture();
  const remoteWorks = [
    { id: 201, userId: 1049807, userName: 'Frost', title: 'winter sky', AI_type: 'NAI', image_count: 1 },
    { id: 202, userId: 888888, userName: 'Other', title: 'Frost 1049807 tribute', tags: ['Frost'], AI_type: 'NAI', image_count: 1 },
  ];
  const requestedUrls: URL[] = [];
  const fetch = vi.fn(async (value: string | URL) => {
    const url = new URL(value);
    requestedUrls.push(url);
    if (url.pathname.includes('ai_works_search')) return Response.json({ page: 1, page_size: 60, total: 2, items: remoteWorks });
    if (url.pathname.endsWith('/api/work/201')) return Response.json({ work: remoteWorks[0], images: [{ work_id: 201, author_id: 1049807, file_name: '201_p0.webp', remote_image_url: 'https://ai-img.10118899.xyz/NAI/1049807/201_p0.webp' }] });
    if (url.hostname === 'ai-img.10118899.xyz') return new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/webp' } });
    throw new Error(`unexpected fetch: ${url}`);
  });
  vi.stubGlobal('fetch', fetch);

  const byIdResp = await (await f.invoke('/api/aitag/search?author=1049807')).json() as any;
  expect(byIdResp.items.map((item: any) => item.id)).toEqual([201]);
  expect(byIdResp.items[0]).toMatchObject({ id: 201, userId: 1049807, userName: 'Frost' });
  expect(byIdResp.rawItemCount).toBe(2);
  expect(requestedUrls[0].searchParams.get('q')).toContain('1049807');
  await Promise.all(f.pending);
  // 只为命中画师的作品拉取首图，不为被过滤掉的杂项浪费请求。
  expect(requestedUrls.some(url => url.pathname.endsWith('/api/work/202'))).toBe(false);

  const byNameResp = await (await f.invoke('/api/aitag/search?author=frost')).json() as any;
  expect(byNameResp.items.map((item: any) => item.id)).toEqual([201]);

  const cacheById = await (await f.invoke('/api/aitag/cache/search?author=1049807')).json() as any;
  expect(cacheById.items.map((item: any) => item.id)).toEqual([201]);
  expect(cacheById.total).toBe(1);

  const cacheByName = await (await f.invoke('/api/aitag/cache/search?author=frost')).json() as any;
  expect(cacheByName.items.map((item: any) => item.id)).toEqual([201]);
  expect(cacheByName.total).toBe(1);
});

it('metadata_only=1 优先读取本地 D1 与 R2 溢出缓存，不触发外网请求与套图升级', async () => {
  const f = fixture();
  await f.invoke('/api/aitag/cache/first-images?ids=&timeout_ms=0');
  const r2Detail = {
    work: { id: 501, title: 'r2-work', AI_type: 'NAI' },
    images: [{ work_id: 501, file_name: '501_p0', remote_image_url: 'https://ai-img.10118899.xyz/NAI/1/501_p0.webp', ai_json: { prompt: 'from-r2-cache' } }],
  };
  f.files.set('aitag-details/501.json', new TextEncoder().encode(JSON.stringify(r2Detail)));
  f.sqlite.prepare('INSERT INTO aitag_work_details(work_id, detail_json) VALUES(501, ?)').run(JSON.stringify({ _detailR2Key: 'aitag-details/501.json', images: [] }));

  const fetch = vi.fn(async () => { throw new Error('命中本地缓存时不应发外网请求'); });
  vi.stubGlobal('fetch', fetch);

  const resp = await f.invoke('/api/aitag/work/501?metadata_only=1');
  expect(resp.status).toBe(200);
  const body = await resp.json() as any;
  expect(body).toMatchObject({ found: true, source: 'cache' });
  expect(body.detail.images[0].ai_json.prompt).toBe('from-r2-cache');
  expect(fetch).not.toHaveBeenCalled();
  expect(f.pending).toHaveLength(0);
  expect(f.files.size).toBe(1);
});

it('metadata_only=1 本地未命中时仅拉取一次作品 JSON，不写 D1/R2 也不下载套图，404 优雅返回未收录', async () => {
  const f = fixture();
  const fetch = vi.fn(async (value: string | URL) => {
    const url = new URL(value);
    if (url.pathname === '/api/work/601') {
      return Response.json({
        work: { id: 601, title: 'remote-work', AI_type: 'NAI' },
        images: [
          { work_id: 601, author_id: 12, file_name: '601_p1.png', remote_image_url: 'https://ai-img.10118899.xyz/NAI/12/601_p1.webp', ai_json: { prompt: 'page-1' } },
          { work_id: 601, author_id: 12, file_name: '601_p0.png', remote_image_url: 'https://ai-img.10118899.xyz/NAI/12/601_p0.webp', ai_json: { prompt: 'page-0' } },
        ],
      });
    }
    if (url.pathname === '/api/work/604') {
      return Response.json({ error: 'work not found' }, { status: 404 });
    }
    if (url.pathname === '/api/work/605') {
      return new Response('upstream down', { status: 503 });
    }
    throw new Error(`不应请求非元数据地址: ${url}`);
  });
  vi.stubGlobal('fetch', fetch);

  const hitResp = await f.invoke('/api/aitag/work/601?metadata_only=1');
  expect(hitResp.status).toBe(200);
  const hitBody = await hitResp.json() as any;
  expect(hitBody).toMatchObject({ found: true, source: 'remote' });
  expect(hitBody.detail.images.map((item: any) => item.file_name)).toEqual(['601_p0', '601_p1']);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(f.files.size).toBe(0);
  expect(f.pending).toHaveLength(0);
  expect(f.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='aitag_work_details'").get()).toBeUndefined();

  const missResp = await f.invoke('/api/aitag/work/604?metadata_only=1');
  expect(missResp.status).toBe(200);
  expect(await missResp.json()).toEqual({ found: false, source: 'remote', detail: null });
  expect(f.files.size).toBe(0);
  expect(f.pending).toHaveLength(0);

  const errorResp = await f.invoke('/api/aitag/work/605?metadata_only=1');
  expect(errorResp.status).toBe(502);
});

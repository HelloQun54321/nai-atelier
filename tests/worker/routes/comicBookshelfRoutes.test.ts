import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createComicBook } from '../../../services/comic/comicBookshelf';
import {
  clearComicBookshelfSnapshots,
  comicBookshelfService,
  COMIC_TAB_ID,
  readLocalBookshelfCache,
  subscribeComicCrossTabEvents,
  writeLocalBookshelfCache,
} from '../../../services/comic/comicBookshelfService';
import {
  deleteCustomComicTemplate,
  loadCustomComicTemplates,
  saveCustomComicTemplate,
  updateCustomComicTemplate,
} from '../../../services/comic/comicCustomTemplates';
import { createInitialComicDraft } from '../../../services/comic/comicGeometry';
import { handleComicBookshelfRoute } from '../../../worker/routes/comicBookshelfRoutes';
import { handleHistoryRoute } from '../../../worker/routes/historyRoutes';
import { INIT_SQL, type D1Database, type Env, type RouteContext } from '../../../worker/routes/types';

const databases: DatabaseSync[] = [];
afterEach(() => {
  for (const db of databases.splice(0)) db.close();
  clearComicBookshelfSnapshots();
  vi.restoreAllMocks();
});

function createFixture() {
  const sqlite = new DatabaseSync(':memory:');
  databases.push(sqlite);
  sqlite.exec(INIT_SQL);

  const db = {
    prepare(query: string) {
      let values: unknown[] = [];
      return {
        query,
        bind(...next: unknown[]) {
          values = next;
          return this;
        },
        async first() {
          return sqlite.prepare(query).get(...(values as never[])) || null;
        },
        async all() {
          return { results: sqlite.prepare(query).all(...(values as never[])) };
        },
        async run() {
          return { meta: sqlite.prepare(query).run(...(values as never[])), success: true };
        },
      };
    },
    async batch(statements: Array<{ run(): Promise<unknown> }>) {
      sqlite.exec('BEGIN');
      try {
        const out = [];
        for (const st of statements) out.push(await st.run());
        sqlite.exec('COMMIT');
        return out;
      } catch (cause) {
        sqlite.exec('ROLLBACK');
        throw cause;
      }
    },
  } as unknown as D1Database;

  const bucket = {
    delete: vi.fn(async () => {}),
    get: vi.fn(async () => null),
    put: vi.fn(async () => {}),
  };
  const env = { DB: db, BUCKET: bucket, LOCAL_HISTORY_ENABLED: 'true' } as unknown as Env;

  const invoke = async (
    path: string,
    method = 'GET',
    body?: unknown,
    role: 'admin' | 'guest' = 'admin',
    headers?: Record<string, string>,
  ) => {
    const request = new Request(`http://localhost${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const ctx = {
      request,
      url: new URL(request.url),
      path: path.split('?')[0],
      method,
      db,
      env,
      currentUser: { id: 'owner', role },
    } as RouteContext;
    if (path.startsWith('/api/comic-books')) {
      return (await handleComicBookshelfRoute(ctx))!;
    }
    return (await handleHistoryRoute(ctx))!;
  };

  const addHistory = (id: string) => {
    sqlite
      .prepare('INSERT INTO local_generation_history (id, user_id, image_key, created_at, prompt) VALUES (?, ?, ?, ?, ?)')
      .run(id, 'owner', `local-history/owner/${id}.png`, 1000, 'comic test');
  };

  return { sqlite, invoke, addHistory };
}

describe('comicBookshelfRoutes D1 persistence & recycle-bin reference protection (Phase 4)', () => {
  it('supports creating, listing, updating, and deleting two-level comic books and rejects guests', async () => {
    const f = createFixture();
    const guestRes = await f.invoke('/api/comic-books', 'GET', undefined, 'guest');
    expect(guestRes.status).toBe(403);

    const page1 = createInitialComicDraft('classic-4-121');
    page1.title = '第 1 页';
    const book = createComicBook('雨夜物语 · 第 1 话', [page1], { id: 'ep-1' });

    const putRes = await f.invoke('/api/comic-books/ep-1', 'PUT', book);
    expect(putRes.status).toBe(200);
    const saved = (await putRes.json() as { book: { revision: number; title: string; pages: unknown[] } }).book;
    expect(saved.revision).toBe(1);
    expect(saved.title).toBe('雨夜物语 · 第 1 话');
    expect(saved.pages).toHaveLength(1);

    const listRes = await f.invoke('/api/comic-books', 'GET');
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json() as { books: Array<{ id: string }> }).books;
    expect(listed.map(b => b.id)).toEqual(['ep-1']);

    const delRes = await f.invoke('/api/comic-books/ep-1', 'DELETE');
    expect(delRes.status).toBe(200);
    const afterDel = (await (await f.invoke('/api/comic-books', 'GET')).json() as { books: unknown[] }).books;
    expect(afterDel).toHaveLength(0);
  });

  it('protects history images referenced by comic pages from recycle-bin move and releases protection upon book deletion', async () => {
    const f = createFixture();
    f.addHistory('h-panel');
    f.addHistory('h-aipage');
    f.addHistory('h-free');

    const page = createInitialComicDraft('classic-4-121');
    page.panels[0].image = {
      url: '/api/local-history/h-panel/image',
      historyId: 'h-panel',
      offsetX: 0,
      offsetY: 0,
      scale: 1,
    };
    page.aiPage.generatedPageImage = {
      url: '/api/local-history/h-aipage/image',
      historyId: 'h-aipage',
      width: 832,
      height: 1216,
    };
    const book = createComicBook('引用保护测试集', [page], { id: 'book-ref' });
    expect((await f.invoke('/api/comic-books/book-ref', 'PUT', book)).status).toBe(200);

    // 批量移入回收站：被漫画引用的两张必须被 comic 理由拦截，未引用的 h-free 正常移入
    const moveRes = await f.invoke('/api/local-history/recycle-bin/move', 'POST', {
      ids: ['h-panel', 'h-aipage', 'h-free'],
    });
    const moved = await moveRes.json() as {
      movedCount: number;
      completedIds: string[];
      skipped: Array<{ id: string; reasons: string[] }>;
    };
    expect(moved.movedCount).toBe(1);
    expect(moved.completedIds).toEqual(['h-free']);
    expect(moved.skipped).toContainEqual({ id: 'h-panel', reasons: expect.arrayContaining(['comic']) });
    expect(moved.skipped).toContainEqual({ id: 'h-aipage', reasons: expect.arrayContaining(['comic']) });

    // 尝试把已经进回收站的 h-free 写入漫画书架，SQL 触发器必须拦截返回 409
    const badPage = createInitialComicDraft('single-splash');
    badPage.panels[0].image = {
      url: '/api/local-history/h-free/image',
      historyId: 'h-free',
      offsetX: 0,
      offsetY: 0,
      scale: 1,
    };
    const conflictBook = createComicBook('冲突引用测试', [badPage], { id: 'book-conflict' });
    const conflictRes = await f.invoke('/api/comic-books/book-conflict', 'PUT', conflictBook);
    expect(conflictRes.status).toBe(409);
    const conflictJson = await conflictRes.json() as { code?: string };
    expect(conflictJson.code).toBe('history_reference_target_recycled');

    // 删除该漫画作品后，原本受保护的 h-panel 与 h-aipage 即可正常移入回收站
    expect((await f.invoke('/api/comic-books/book-ref', 'DELETE')).status).toBe(200);
    const releaseMove = await (await f.invoke('/api/local-history/recycle-bin/move', 'POST', {
      ids: ['h-panel', 'h-aipage'],
    })).json() as { movedCount: number; completedIds: string[] };
    expect(releaseMove.movedCount).toBe(2);
    expect(releaseMove.completedIds).toEqual(['h-panel', 'h-aipage']);
  });

  it('enforces optimistic revision locking, supports forceOverwrite, summary mode, and preserves extension fields', async () => {
    const f = createFixture();
    const page1 = createInitialComicDraft('classic-4-121');
    page1.aiPage.generatedPageImage = {
      url: '/api/local-history/cover-1/image',
      historyId: 'cover-1',
      width: 832,
      height: 1216,
    };
    const book = {
      ...createComicBook('版本并发测试', [page1], { id: 'book-rev' }),
      meta: { series: 'test-series', chapter: 2 },
      futureExtension: { flag: true },
    };

    const createRes = await f.invoke('/api/comic-books/book-rev', 'PUT', {
      book,
      expectedRevision: 0,
    });
    expect(createRes.status).toBe(200);
    const created = (await createRes.json() as { book: { revision: number; meta?: unknown; futureExtension?: unknown } }).book;
    expect(created.revision).toBe(1);
    expect(created.meta).toEqual({ series: 'test-series', chapter: 2 });
    expect(created.futureExtension).toEqual({ flag: true });

    // ?summary=1 返回轻量摘要，默认 GET 保持完整兼容
    const summaryRes = await f.invoke('/api/comic-books?summary=1', 'GET');
    expect(summaryRes.status).toBe(200);
    const summaryList = (await summaryRes.json() as { books: Array<Record<string, unknown>> }).books;
    expect(summaryList).toHaveLength(1);
    expect(summaryList[0].pageCount).toBe(1);
    expect(summaryList[0].coverUrl).toBe('/api/local-history/cover-1/image');
    expect(summaryList[0].pages).toBeUndefined();
    expect(summaryList[0].meta).toEqual({ series: 'test-series', chapter: 2 });

    // 过期 revision（envelope）触发 409 revision_conflict
    const staleEnvelopeRes = await f.invoke('/api/comic-books/book-rev', 'PUT', {
      book: { ...book, title: '过期窗口标题' },
      expectedRevision: 0,
    });
    expect(staleEnvelopeRes.status).toBe(409);
    const staleBody = await staleEnvelopeRes.json() as { code: string; currentRevision: number; latestBook: { title: string; revision: number } };
    expect(staleBody.code).toBe('revision_conflict');
    expect(staleBody.currentRevision).toBe(1);
    expect(staleBody.latestBook.title).toBe('版本并发测试');

    // 过期 X-Expected-Revision header 同样拦截
    const staleHeaderRes = await f.invoke('/api/comic-books/book-rev', 'PUT', { ...book, title: 'Header过期' }, 'admin', {
      'X-Expected-Revision': '0',
    });
    expect(staleHeaderRes.status).toBe(409);
    expect((await staleHeaderRes.json() as { code: string }).code).toBe('revision_conflict');

    // forceOverwrite 绕过冲突并保留扩展字段
    const forceRes = await f.invoke('/api/comic-books/book-rev', 'PUT', {
      book: { ...book, title: '强制覆盖标题' },
      expectedRevision: 0,
      forceOverwrite: true,
    });
    expect(forceRes.status).toBe(200);
    const forced = (await forceRes.json() as { book: { revision: number; title: string; meta?: unknown; futureExtension?: unknown } }).book;
    expect(forced.revision).toBe(2);
    expect(forced.title).toBe('强制覆盖标题');
    expect(forced.meta).toEqual({ series: 'test-series', chapter: 2 });
    expect(forced.futureExtension).toEqual({ flag: true });
  });

  it('deduplicates redundant saveBook PUTs, avoids cross-tab cache clobbering, and supports custom templates meta sync', async () => {
    const store = new Map<string, string>();
    const storageMock = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, String(v)); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => { store.clear(); },
    };
    const originalStorage = (globalThis as { localStorage?: unknown }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', { value: storageMock, configurable: true, writable: true });

    const originalFetch = globalThis.fetch;
    let putCount = 0;
    const f = createFixture();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const reqUrl = String(input);
      const method = init?.method || 'GET';
      if (method === 'PUT') putCount += 1;
      const bodyObj = init?.body ? JSON.parse(String(init.body)) : undefined;
      const headers = init?.headers as Record<string, string> | undefined;
      return f.invoke(reqUrl, method, bodyObj, 'admin', headers);
    }) as typeof fetch;

    try {
      const receivedEvents: string[] = [];
      const unsub = subscribeComicCrossTabEvents(ev => {
        receivedEvents.push(ev.type);
      });

      const pageA = createInitialComicDraft('classic-4-121');
      const bookA = createComicBook('作品A', [pageA], { id: 'book-a' });
      const bookB = createComicBook('作品B（其他标签页新增）', [createInitialComicDraft('single-splash')], { id: 'book-b' });

      // 模拟另一标签页先写入了 bookB 到 localStorage 缓存
      writeLocalBookshelfCache([bookB]);

      const firstSave = await comicBookshelfService.saveBook(bookA, { expectedRevision: 0 });
      expect(firstSave.ok).toBe(true);
      expect(firstSave.syncedToServer).toBe(true);
      expect(firstSave.book.revision).toBe(1);
      expect(putCount).toBe(1);
      // 自身标签页事件被自动过滤
      expect(receivedEvents).toEqual([]);
      expect(COMIC_TAB_ID).toBeTruthy();

      // 本地缓存合并后必须同时保留 bookA 与 bookB（不互相覆盖）
      const cachedIds = readLocalBookshelfCache().map(b => b.id).sort();
      expect(cachedIds).toEqual(['book-a', 'book-b']);

      // 仅修改 updatedAt 时跳过冗余 PUT
      const redundantSave = await comicBookshelfService.saveBook(
        { ...firstSave.book, updatedAt: firstSave.book.updatedAt + 9999 },
        { expectedRevision: 1 },
      );
      expect(redundantSave.ok).toBe(true);
      expect(putCount).toBe(1);

      // 过期 expectedRevision 返回结构化 revision_conflict
      const conflictSave = await comicBookshelfService.saveBook(
        { ...firstSave.book, title: '冲突修改A' },
        { expectedRevision: 0 },
      );
      expect(conflictSave.ok).toBe(false);
      expect(conflictSave.conflict?.code).toBe('revision_conflict');
      expect(conflictSave.conflict?.currentRevision).toBe(1);
      expect(conflictSave.conflict?.latestBook?.title).toBe('作品A');

      // 自定义模板：每次写入重读 localStorage，并保留 aiDescription / meta
      const t1 = saveCustomComicTemplate('斜切模板1', pageA.panels, {
        aiDescription: '紧张追逐戏三格',
        meta: { genre: 'action' },
      });
      expect(t1).toHaveLength(1);
      expect(t1[0].aiDescription).toBe('紧张追逐戏三格');
      expect(t1[0].meta).toEqual({ genre: 'action' });
      const updatedTemplates = updateCustomComicTemplate(t1[0].id, {
        aiDescription: '更新后说明',
      });
      expect(updatedTemplates[0].aiDescription).toBe('更新后说明');
      expect(loadCustomComicTemplates()).toHaveLength(1);
      expect(deleteCustomComicTemplate(t1[0].id)).toHaveLength(0);

      unsub();
    } finally {
      globalThis.fetch = originalFetch;
      Object.defineProperty(globalThis, 'localStorage', { value: originalStorage, configurable: true, writable: true });
    }
  });
});

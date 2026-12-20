import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createComicAssetLookup } from '../../../services/comic/comicAssets';
import { createComicBook } from '../../../services/comic/comicBookshelf';
import { createInitialComicDraft } from '../../../services/comic/comicGeometry';
import {
  comicAssetsOrphanQueueKey,
  detectAndSanitizeComicAsset,
  handleComicAssetRoute,
} from '../../../worker/routes/comicAssetRoutes';
import { handleComicBookshelfRoute } from '../../../worker/routes/comicBookshelfRoutes';
import { INIT_SQL, type D1Database, type Env, type RouteContext } from '../../../worker/routes/types';

const databases: DatabaseSync[] = [];
afterEach(() => {
  for (const db of databases.splice(0)) db.close();
  vi.restoreAllMocks();
});

const makePngBytes = () => new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

const makeWebpBytes = () => new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4c,
]);

const makeGifBytes = () => new Uint8Array([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00,
  0x01, 0x00, 0x80, 0x00, 0x00, 0x00, 0x00, 0x00,
]);

function createFixture() {
  const sqlite = new DatabaseSync(':memory:');
  databases.push(sqlite);
  sqlite.exec(INIT_SQL);

  const r2Store = new Map<string, { body: ArrayBuffer; contentType?: string }>();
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
    put: vi.fn(async (key: string, body: ArrayBuffer, opts?: { httpMetadata?: { contentType?: string } }) => {
      r2Store.set(key, { body, contentType: opts?.httpMetadata?.contentType });
    }),
    get: vi.fn(async (key: string) => r2Store.get(key) || null),
    delete: vi.fn(async (key: string) => {
      r2Store.delete(key);
    }),
  };

  const env = { DB: db, BUCKET: bucket } as unknown as Env;

  const invoke = async (
    path: string,
    method = 'GET',
    options: {
      body?: BodyInit;
      headers?: Record<string, string>;
      role?: 'admin' | 'guest';
    } = {},
  ) => {
    const request = new Request(`http://localhost${path}`, {
      method,
      headers: options.headers,
      ...(options.body !== undefined ? { body: options.body } : {}),
    });
    const ctx = {
      request,
      url: new URL(request.url),
      path: path.split('?')[0],
      method,
      db,
      env,
      currentUser: { id: 'owner', role: options.role || 'admin' },
    } as RouteContext;
    if (path.startsWith('/api/comic-books')) {
      return (await handleComicBookshelfRoute(ctx))!;
    }
    return (await handleComicAssetRoute(ctx))!;
  };

  return { invoke, bucket, r2Store, sqlite };
}

describe('comicAssetRoutes D1+R2 custom bubbles & transparent image assets', () => {
  it('validates binary image headers and strips active scripts/handlers from SVGs', () => {
    expect(() => detectAndSanitizeComicAsset(new Uint8Array(24), 'bad.exe', 'application/octet-stream')).toThrow(/仅支持/);

    const dirtySvg = new TextEncoder().encode(
      '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" onload="alert(1)"><script>alert(2)</script><path d="M0 0h10" onclick="evil()"/><a href="javascript:alert(3)"><rect width="10" height="10"/></a></svg>',
    );
    const cleaned = detectAndSanitizeComicAsset(dirtySvg, 'bubble.svg', 'image/svg+xml');
    expect(cleaned.mimeType).toBe('image/svg+xml');
    const text = new TextDecoder().decode(cleaned.bytes);
    expect(text).not.toContain('<script');
    expect(text).not.toContain('onload=');
    expect(text).not.toContain('onclick=');
    expect(text).not.toContain('javascript:');
    expect(text).toContain('<path');
  });

  it('supports upload, list filtering, rename, delete, and preserves R2 objects still referenced by saved comic books', async () => {
    const f = createFixture();

    // 访客禁止访问
    expect((await f.invoke('/api/comic-assets', 'GET', { role: 'guest' })).status).toBe(403);

    // 1. 上传透明底 PNG 自定义气泡
    const bubbleRes = await f.invoke('/api/comic-assets', 'POST', {
      body: makePngBytes(),
      headers: {
        'Content-Type': 'image/png',
        'X-Asset-Kind': 'bubble',
        'X-Asset-Filename': encodeURIComponent('日漫手绘气泡.png'),
        'X-Asset-Width': '640',
        'X-Asset-Height': '420',
      },
    });
    expect(bubbleRes.status).toBe(200);
    const bubbleJson = await bubbleRes.json() as { asset: { id: string; kind: string; name: string; url: string; mimeType: string; r2Key: string } };
    expect(bubbleJson.asset.kind).toBe('bubble');
    expect(bubbleJson.asset.name).toBe('日漫手绘气泡');
    expect(bubbleJson.asset.mimeType).toBe('image/png');
    expect(f.r2Store.has(bubbleJson.asset.r2Key)).toBe(true);

    // 2. 上传透明底 WebP 与 GIF 自定义图片
    const webpRes = await f.invoke('/api/comic-assets', 'POST', {
      body: makeWebpBytes(),
      headers: {
        'Content-Type': 'image/webp',
        'X-Asset-Kind': 'image',
        'X-Asset-Filename': encodeURIComponent('速度网点.webp'),
      },
    });
    expect(webpRes.status).toBe(200);
    const webpJson = await webpRes.json() as { asset: { id: string; r2Key: string; url: string; mimeType: string } };
    expect(webpJson.asset.mimeType).toBe('image/webp');

    const gifRes = await f.invoke('/api/comic-assets', 'POST', {
      body: makeGifBytes(),
      headers: {
        'Content-Type': 'image/gif',
        'X-Asset-Kind': 'image',
        'X-Asset-Filename': encodeURIComponent('闪光特效.gif'),
      },
    });
    expect(gifRes.status).toBe(200);

    // 2.5 上传透明底 PNG 自定义漫画框（kind=frame）
    const frameRes = await f.invoke('/api/comic-assets', 'POST', {
      body: makePngBytes(),
      headers: {
        'Content-Type': 'image/png',
        'X-Asset-Kind': 'frame',
        'X-Asset-Filename': encodeURIComponent('少女漫画花边框.png'),
        'X-Asset-Width': '832',
        'X-Asset-Height': '1216',
      },
    });
    expect(frameRes.status).toBe(200);
    const frameJson = await frameRes.json() as { asset: { id: string; kind: string; name: string } };
    expect(frameJson.asset.kind).toBe('frame');
    expect(frameJson.asset.name).toBe('少女漫画花边框');

    // 3. 分类查询
    const onlyBubbles = await (await f.invoke('/api/comic-assets?kind=bubble')).json() as { assets: Array<{ id: string }> };
    expect(onlyBubbles.assets.map(a => a.id)).toEqual([bubbleJson.asset.id]);
    const onlyFrames = await (await f.invoke('/api/comic-assets?kind=frame')).json() as { assets: Array<{ id: string }> };
    expect(onlyFrames.assets.map(a => a.id)).toEqual([frameJson.asset.id]);

    // 4. 重命名素材
    const renameRes = await f.invoke(`/api/comic-assets/${bubbleJson.asset.id}`, 'PATCH', {
      body: JSON.stringify({ name: '主角专用云朵泡', textPadding: { top: 0.18, right: 0.15, bottom: 0.2, left: 0.15 } }),
    });
    expect(renameRes.status).toBe(200);
    const renamed = await renameRes.json() as { asset: { name: string; textPadding?: { top: number } } };
    expect(renamed.asset.name).toBe('主角专用云朵泡');
    expect(renamed.asset.textPadding?.top).toBe(0.18);

    // 5. 将 bubbleJson.asset 写入已保存的漫画书架，再删除素材库记录：R2 文件必须受保护不被删
    const page = createInitialComicDraft('classic-4-121');
    page.bubbles.push({
      id: 'b-custom-1',
      shape: 'soft',
      customAssetId: bubbleJson.asset.id,
      customImageUrl: bubbleJson.asset.url,
      x: 0.5,
      y: 0.5,
      width: 0.3,
      height: 0.2,
      hasTail: false,
      tailX: 0.5,
      tailY: 0.6,
      text: '测试',
      writingMode: 'vertical',
      fontSize: 22,
      textColor: '#111827',
      fillColor: '#ffffff',
      strokeColor: '#111827',
      strokeWidth: 3,
      rotation: 0,
    });
    const book = createComicBook('自定义气泡引用测试', [page], { id: 'book-asset-ref' });
    expect((await f.invoke('/api/comic-books/book-asset-ref', 'PUT', { body: JSON.stringify(book) })).status).toBe(200);

    const delRefRes = await f.invoke(`/api/comic-assets/${bubbleJson.asset.id}`, 'DELETE');
    expect(delRefRes.status).toBe(200);
    const delRefJson = await delRefRes.json() as { keptReferencedFile: boolean };
    expect(delRefJson.keptReferencedFile).toBe(true);
    expect(f.r2Store.has(bubbleJson.asset.r2Key)).toBe(true);

    // 6. 未被引用的 webp 素材删除时，同步释放 R2 对象
    const delFreeRes = await f.invoke(`/api/comic-assets/${webpJson.asset.id}`, 'DELETE');
    expect(delFreeRes.status).toBe(200);
    const delFreeJson = await delFreeRes.json() as { keptReferencedFile: boolean };
    expect(delFreeJson.keptReferencedFile).toBe(false);
    expect(f.r2Store.has(webpJson.asset.r2Key)).toBe(false);
  });

  it('supports AI recognition metadata CRUD and safe deferred R2 orphan GC', async () => {
    const f = createFixture();
    const manyTags = Array.from({ length: 25 }, (_, i) => `tag_${i}`);
    manyTags.push('tag_0'); // 重复标签应去重

    // 1. POST 时携带 URI 编码的 AI 元数据请求头，并验证长度截断与标签上限 20
    const postRes = await f.invoke('/api/comic-assets', 'POST', {
      body: makePngBytes(),
      headers: {
        'Content-Type': 'image/png',
        'X-Asset-Kind': 'bubble',
        'X-Asset-Filename': encodeURIComponent('爆炸喊叫泡.png'),
        'X-Asset-Ai-Prompt-Tags': encodeURIComponent('spiky speech bubble, jagged outline, shout bubble'),
        'X-Asset-Ai-Description': encodeURIComponent('用于角色怒吼、震惊爆发的夸张尖刺气泡'),
        'X-Asset-Tags': encodeURIComponent(JSON.stringify(manyTags)),
        'X-Asset-Meta': encodeURIComponent(JSON.stringify({ source: 'pack-a', priority: 2 })),
      },
    });
    expect(postRes.status).toBe(200);
    const created = (await postRes.json() as {
      asset: {
        id: string;
        r2Key: string;
        url: string;
        aiPromptTags?: string;
        aiDescription?: string;
        tags?: string[];
        meta?: Record<string, unknown>;
      };
    }).asset;
    expect(created.aiPromptTags).toBe('spiky speech bubble, jagged outline, shout bubble');
    expect(created.aiDescription).toBe('用于角色怒吼、震惊爆发的夸张尖刺气泡');
    expect(created.tags).toHaveLength(20);
    expect(created.meta).toEqual({ source: 'pack-a', priority: 2 });

    // 验证 O(1) lookup helper
    const lookup = createComicAssetLookup([created as never]);
    expect(lookup(created.id)?.name).toBe('爆炸喊叫泡');
    expect(lookup('missing')).toBeUndefined();

    // 2. PATCH 更新部分字段保留其余字段，传 null/[] 清除对应字段
    const patchRes = await f.invoke(`/api/comic-assets/${created.id}`, 'PATCH', {
      body: JSON.stringify({
        aiPromptTags: 'cloud thought bubble, dreamy',
        tags: [],
        meta: null,
      }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json() as {
      asset: {
        aiPromptTags?: string;
        aiDescription?: string;
        tags?: string[];
        meta?: Record<string, unknown>;
      };
    }).asset;
    expect(patched.aiPromptTags).toBe('cloud thought bubble, dreamy');
    expect(patched.aiDescription).toBe('用于角色怒吼、震惊爆发的夸张尖刺气泡');
    expect(patched.tags).toBeUndefined();
    expect(patched.meta).toBeUndefined();

    // 3. 引用中删除素材 -> R2 保留并进入孤儿队列
    const page = createInitialComicDraft('classic-4-121');
    page.bubbles.push({
      id: 'b-gc-1',
      shape: 'shout',
      customAssetId: created.id,
      customImageUrl: created.url,
      x: 0.5,
      y: 0.5,
      width: 0.3,
      height: 0.2,
      hasTail: false,
      tailX: 0.5,
      tailY: 0.6,
      text: '啊！',
      writingMode: 'vertical',
      fontSize: 22,
      textColor: '#111827',
      fillColor: '#ffffff',
      strokeColor: '#111827',
      strokeWidth: 3,
      rotation: 0,
    });
    const book = createComicBook('GC 引用测试', [page], { id: 'book-gc-1' });
    expect((await f.invoke('/api/comic-books/book-gc-1', 'PUT', { body: JSON.stringify(book) })).status).toBe(200);

    const delRes = await f.invoke(`/api/comic-assets/${created.id}`, 'DELETE');
    const delJson = await delRes.json() as { keptReferencedFile: boolean };
    expect(delJson.keptReferencedFile).toBe(true);
    expect(f.r2Store.has(created.r2Key)).toBe(true);

    const queueKey = comicAssetsOrphanQueueKey('owner');
    const queueRow = f.sqlite.prepare('SELECT value FROM settings WHERE key = ?').get(queueKey) as { value: string } | undefined;
    expect(queueRow).toBeTruthy();
    expect(JSON.parse(queueRow!.value)).toHaveLength(1);

    // 4. 仍被引用时调用 /api/comic-assets/gc 绝不误删
    const gcWhileRef = await (await f.invoke('/api/comic-assets/gc', 'POST')).json() as { deletedCount: number; remainingCount: number };
    expect(gcWhileRef).toEqual({ ok: true, deletedCount: 0, remainingCount: 1 });
    expect(f.r2Store.has(created.r2Key)).toBe(true);

    // 5. 更新作品移除引用后，自动触发 sweepOrphanComicAssets 删除 R2 对象并清空队列
    page.bubbles = [];
    const updatedBook = { ...book, pages: [page], revision: 1 };
    expect((await f.invoke('/api/comic-books/book-gc-1', 'PUT', { body: JSON.stringify(updatedBook) })).status).toBe(200);
    expect(f.r2Store.has(created.r2Key)).toBe(false);
    expect(f.sqlite.prepare('SELECT value FROM settings WHERE key = ?').get(queueKey)).toBeUndefined();

    // 6. 再测删书触发孤儿 GC
    const postRes2 = await f.invoke('/api/comic-assets', 'POST', {
      body: makePngBytes(),
      headers: {
        'Content-Type': 'image/png',
        'X-Asset-Kind': 'image',
        'X-Asset-Filename': encodeURIComponent('删书回收图.png'),
      },
    });
    const created2 = (await postRes2.json() as { asset: { id: string; r2Key: string; url: string } }).asset;
    const page2 = createInitialComicDraft('single-splash');
    page2.imageLayers = [{
      id: 'img-gc-2',
      name: '测试图',
      url: created2.url,
      assetId: created2.id,
      customAssetId: created2.id,
      x: 0.5,
      y: 0.5,
      width: 0.3,
      height: 0.3,
      rotation: 0,
    }];
    const book2 = createComicBook('GC 删书测试', [page2], { id: 'book-gc-2' });
    expect((await f.invoke('/api/comic-books/book-gc-2', 'PUT', { body: JSON.stringify(book2) })).status).toBe(200);
    expect((await (await f.invoke(`/api/comic-assets/${created2.id}`, 'DELETE')).json() as { keptReferencedFile: boolean }).keptReferencedFile).toBe(true);
    expect(f.r2Store.has(created2.r2Key)).toBe(true);

    expect((await f.invoke('/api/comic-books/book-gc-2', 'DELETE')).status).toBe(200);
    expect(f.r2Store.has(created2.r2Key)).toBe(false);
  });
});

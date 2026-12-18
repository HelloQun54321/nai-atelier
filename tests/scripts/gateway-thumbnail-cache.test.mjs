import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { unlink } from 'node:fs/promises';
import { createWorkspace, removeWorkspace } from '../support/workspace.mjs';

test('ThumbnailCache 命中热内存 LRU 时免读磁盘，O(1) 统计与索引刷盘准确', async () => {
  const workspace = createWorkspace('thumb-hot-lru-');
  const previousRoot = process.env.NAI_RESOURCE_ROOT;
  process.env.NAI_RESOURCE_ROOT = workspace;
  try {
    // 使用带查询参数的动态导入隔离模块级 CACHE_DIR 常量。
    const { ThumbnailCache } = await import(`../../scripts/gateway-thumbnail-cache.mjs?test=${Date.now()}`);
    const cache = new ThumbnailCache(2);
    await cache.init();

    const payload = Buffer.from('synthetic-webp-bytes-001');
    const source = '/api/assets/synthetic-hot-1.png';
    await cache.put(source, 'thumb-480', payload, { pinned: false });
    assert.equal(cache.stats().count, 1);
    assert.equal(cache.stats().bytes, payload.length);
    assert.equal(cache.stats().pinnedCount, 0);

    // 删除磁盘文件后，仍可从热内存 LRU 直接零磁盘命中返回相同字节。
    const key = cache.keyFor(source, 'thumb-480');
    await unlink(join(workspace, 'thumbnails', `${key}.webp`));
    let loaderCalled = 0;
    const hit = await cache.get(source, 'thumb-480', async () => {
      loaderCalled += 1;
      return { status: 200, buffer: payload };
    }, { pinned: true });
    assert.equal(loaderCalled, 0);
    assert.deepEqual(hit.buffer, payload);
    assert.equal(cache.stats().pinnedCount, 1);
    assert.equal(cache.stats().pinnedBytes, payload.length);

    await cache.flushIndexWrite();
  } finally {
    if (previousRoot === undefined) delete process.env.NAI_RESOURCE_ROOT;
    else process.env.NAI_RESOURCE_ROOT = previousRoot;
    removeWorkspace(workspace);
  }
});

test('ThumbnailCache 支持延迟磁盘对账并在后台清理孤儿与临时文件', async () => {
  const { existsSync } = await import('node:fs');
  const { mkdir, writeFile } = await import('node:fs/promises');
  const workspace = createWorkspace('thumb-defer-reconcile-');
  const previousRoot = process.env.NAI_RESOURCE_ROOT;
  process.env.NAI_RESOURCE_ROOT = workspace;
  try {
    const thumbDir = join(workspace, 'thumbnails');
    await mkdir(thumbDir, { recursive: true });
    const orphanPath = join(thumbDir, 'orphan-1.webp');
    const tmpPath = join(thumbDir, 'partial.webp.tmp');
    await writeFile(orphanPath, 'orphan');
    await writeFile(tmpPath, 'tmp');

    const { ThumbnailCache } = await import(`../../scripts/gateway-thumbnail-cache.mjs?defer=${Date.now()}`);
    const cache = new ThumbnailCache(2);
    await cache.init({ deferReconcile: true });
    // deferReconcile 阶段不扫盘，孤儿文件尚未删除
    assert.equal(existsSync(orphanPath), true);
    assert.equal(existsSync(tmpPath), true);

    await cache.reconcileDisk();
    assert.equal(existsSync(orphanPath), false);
    assert.equal(existsSync(tmpPath), false);
  } finally {
    if (previousRoot === undefined) delete process.env.NAI_RESOURCE_ROOT;
    else process.env.NAI_RESOURCE_ROOT = previousRoot;
    removeWorkspace(workspace);
  }
});

test('ThumbnailCache 支持 AbortSignal 取消排队任务且共享 inFlight 仅在全部等待方取消时中止', async () => {
  const workspace = createWorkspace('thumb-abort-');
  const previousRoot = process.env.NAI_RESOURCE_ROOT;
  process.env.NAI_RESOURCE_ROOT = workspace;
  try {
    const { ThumbnailCache } = await import(`../../scripts/gateway-thumbnail-cache.mjs?abort=${Date.now()}`);
    const cache = new ThumbnailCache(1);
    await cache.init();

    // 占满唯一槽位后，排队任务被取消应立即出队且不占用后续槽位。
    let releaseFirst;
    const first = cache.withJobSlot(() => new Promise(resolve => { releaseFirst = resolve; }), 0);
    const queuedAbort = new AbortController();
    let queuedStarted = false;
    const queued = cache.withJobSlot(async () => { queuedStarted = true; }, 0, queuedAbort.signal);
    queuedAbort.abort();
    await assert.rejects(queued, err => err?.name === 'AbortError');
    assert.equal(cache.jobQueue.length, 0);
    releaseFirst('done');
    assert.equal(await first, 'done');
    assert.equal(queuedStarted, false);

    // 共享 inFlight：仅 1 个等待方取消不应中止仍在等待的另一方；全部取消才中止上游。
    const { default: sharp } = await import('sharp');
    const tinyPng = await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 100, g: 120, b: 140 } } }).png().toBuffer();
    let resolveLoad;
    let loadAborted = false;
    const c1 = new AbortController();
    const c2 = new AbortController();
    const loader = signal => new Promise((resolve, reject) => {
      resolveLoad = () => resolve({ status: 200, headers: { 'content-type': 'image/png' }, buffer: tinyPng });
      signal?.addEventListener('abort', () => {
        loadAborted = true;
        reject(new DOMException('Aborted', 'AbortError'));
      }, { once: true });
    });
    const p1 = cache.get('/api/assets/shared-abort-1.png', 'thumb-160', loader, { signal: c1.signal });
    const p2 = cache.get('/api/assets/shared-abort-1.png', 'thumb-160', loader, { signal: c2.signal });
    c1.abort();
    await assert.rejects(p1, err => err?.name === 'AbortError');
    assert.equal(loadAborted, false);
    resolveLoad();
    const res2 = await p2;
    assert.ok(res2.buffer.length > 0);
    assert.equal(loadAborted, false);

    let allAborted = false;
    const c3 = new AbortController();
    const p3 = cache.get('/api/assets/shared-abort-2.png', 'thumb-160', signal => new Promise((_, reject) => {
      signal?.addEventListener('abort', () => {
        allAborted = true;
        reject(new DOMException('Aborted', 'AbortError'));
      }, { once: true });
    }), { signal: c3.signal });
    await new Promise(resolve => setImmediate(resolve));
    c3.abort();
    await assert.rejects(p3, err => err?.name === 'AbortError');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(allAborted, true);
    assert.equal(cache.inFlight.size, 0);

    await cache.flushIndexWrite();
  } finally {
    if (previousRoot === undefined) delete process.env.NAI_RESOURCE_ROOT;
    else process.env.NAI_RESOURCE_ROOT = previousRoot;
    removeWorkspace(workspace);
  }
});

test('ThumbnailCache O(k) LRU 淘汰按最久未访问顺序移除，命中后晋升到队尾且保留 pinned', async () => {
  const { existsSync } = await import('node:fs');
  const workspace = createWorkspace('thumb-lru-evict-');
  const previousRoot = process.env.NAI_RESOURCE_ROOT;
  process.env.NAI_RESOURCE_ROOT = workspace;
  try {
    const { ThumbnailCache } = await import(`../../scripts/gateway-thumbnail-cache.mjs?lru=${Date.now()}`);
    const cache = new ThumbnailCache(2, {
      cacheLimit: 100,
      cachePruneTarget: 60,
      pinCacheLimit: 200,
      pinCacheTarget: 100,
    });
    await cache.init();

    const buf = Buffer.alloc(30, 1);
    const sPinned = '/api/assets/lru-pinned.png';
    const s1 = '/api/assets/lru-1.png';
    const s2 = '/api/assets/lru-2.png';
    const s3 = '/api/assets/lru-3.png';
    const s4 = '/api/assets/lru-4.png';

    await cache.put(sPinned, 'thumb-160', buf, { pinned: true });
    await cache.put(s1, 'thumb-160', buf);
    await cache.put(s2, 'thumb-160', buf);
    // 命中 s1 使其移动到队尾，s2 成为最久未访问普通条目。
    await cache.get(s1, 'thumb-160', async () => { throw new Error('不应回源'); });
    await cache.put(s3, 'thumb-160', buf);
    await cache.put(s4, 'thumb-160', buf);
    // 总字节 150 > cacheLimit 100，应优先淘汰 s2、s1、s3 直至 <= 60。
    await cache.prune();

    assert.equal(cache.has(sPinned, 'thumb-160'), true);
    assert.equal(cache.has(s2, 'thumb-160'), false);
    assert.equal(cache.has(s1, 'thumb-160'), false);
    assert.equal(cache.has(s3, 'thumb-160'), false);
    assert.equal(cache.has(s4, 'thumb-160'), true);
    assert.equal(existsSync(join(workspace, 'thumbnails', `${cache.keyFor(s2, 'thumb-160')}.webp`)), false);
    assert.equal(existsSync(join(workspace, 'thumbnails', `${cache.keyFor(s4, 'thumb-160')}.webp`)), true);
    assert.equal(cache.stats().bytes, 60);

    // 验证 flushIndexWrite 会清理后台 pruneTimer。
    cache.schedulePrune(60_000);
    await cache.flushIndexWrite();
    assert.equal(cache.pruneTimer, null);
  } finally {
    if (previousRoot === undefined) delete process.env.NAI_RESOURCE_ROOT;
    else process.env.NAI_RESOURCE_ROOT = previousRoot;
    removeWorkspace(workspace);
  }
});

test('ThumbnailCache 追加写 journal 并在重启时重放（容忍末尾截断脏行且后续追加不断裂）', async () => {
  const { existsSync } = await import('node:fs');
  const { appendFile, readFile } = await import('node:fs/promises');
  const workspace = createWorkspace('thumb-journal-replay-');
  const previousRoot = process.env.NAI_RESOURCE_ROOT;
  process.env.NAI_RESOURCE_ROOT = workspace;
  try {
    const { ThumbnailCache } = await import(`../../scripts/gateway-thumbnail-cache.mjs?journal=${Date.now()}`);
    const thumbDir = join(workspace, 'thumbnails');
    const indexPath = join(thumbDir, 'index.json');
    const journalPath = join(thumbDir, 'index.journal.ndjson');

    const cache1 = new ThumbnailCache(2);
    await cache1.init({ deferReconcile: true });
    const s1 = '/api/assets/j-1.png';
    const s2 = '/api/assets/j-2.png';
    const s3 = '/api/assets/j-3.png';
    const buf = Buffer.from('journal-payload');

    await cache1.put(s1, 'thumb-160', buf);
    await cache1.put(s2, 'thumb-160', buf);
    await cache1.get(s1, 'thumb-160', async () => { throw new Error('不应回源'); });
    await cache1.flushIndexWrite();

    // 未达压缩阈值时只写 journal，不重写 index.json。
    assert.equal(existsSync(indexPath), false);
    assert.equal(existsSync(journalPath), true);
    const journalText = await readFile(journalPath, 'utf8');
    const ops = journalText.trim().split('\n').map(line => JSON.parse(line));
    assert.equal(ops.some(op => op.op === 'put'), true);
    assert.equal(ops.some(op => op.op === 'touch' && op.k === cache1.keyFor(s1, 'thumb-160')), true);

    // 模拟崩溃导致的末尾截断半行（无结尾换行符）。
    await appendFile(journalPath, '{"op":"put","k":"truncated-key"', 'utf8');

    const cache2 = new ThumbnailCache(2);
    await cache2.init({ deferReconcile: true });
    assert.equal(cache2.has(s1, 'thumb-160'), true);
    assert.equal(cache2.has(s2, 'thumb-160'), true);
    // 重放后 LRU 顺序应为 [s2, s1]（s1 被 touch 到尾部）。
    assert.deepEqual([...cache2.entries.keys()], [cache2.keyFor(s2, 'thumb-160'), cache2.keyFor(s1, 'thumb-160')]);

    // 继续追加新操作并刷盘，不能被前面的无换行截断行粘连破坏。
    await cache2.put(s3, 'thumb-160', buf);
    await cache2.flushIndexWrite();

    const cache3 = new ThumbnailCache(2);
    await cache3.init({ deferReconcile: true });
    assert.equal(cache3.has(s3, 'thumb-160'), true);
    assert.deepEqual([...cache3.entries.keys()], [
      cache3.keyFor(s2, 'thumb-160'),
      cache3.keyFor(s1, 'thumb-160'),
      cache3.keyFor(s3, 'thumb-160'),
    ]);
  } finally {
    if (previousRoot === undefined) delete process.env.NAI_RESOURCE_ROOT;
    else process.env.NAI_RESOURCE_ROOT = previousRoot;
    removeWorkspace(workspace);
  }
});

test('ThumbnailCache 兼容旧版 index.json 升序迁移并按阈值自动压缩清理 journal', async () => {
  const { existsSync } = await import('node:fs');
  const { mkdir, readFile, writeFile } = await import('node:fs/promises');
  const workspace = createWorkspace('thumb-legacy-compact-');
  const previousRoot = process.env.NAI_RESOURCE_ROOT;
  process.env.NAI_RESOURCE_ROOT = workspace;
  try {
    const thumbDir = join(workspace, 'thumbnails');
    const indexPath = join(thumbDir, 'index.json');
    const journalPath = join(thumbDir, 'index.journal.ndjson');
    await mkdir(thumbDir, { recursive: true });

    const { ThumbnailCache } = await import(`../../scripts/gateway-thumbnail-cache.mjs?compact=${Date.now()}`);
    const probe = new ThumbnailCache(1);
    const kOld = probe.keyFor('/api/assets/legacy-old.png', 'thumb-160');
    const kNew = probe.keyFor('/api/assets/legacy-new.png', 'thumb-160');
    const kMid = probe.keyFor('/api/assets/legacy-mid.png', 'thumb-160');
    await writeFile(join(thumbDir, `${kOld}.webp`), 'old');
    await writeFile(join(thumbDir, `${kNew}.webp`), 'new');
    await writeFile(join(thumbDir, `${kMid}.webp`), 'mid');
    // 故意以乱序写入旧版对象格式 index.json。
    await writeFile(indexPath, JSON.stringify({
      [kNew]: { file: `${kNew}.webp`, size: 3, accessedAt: 300, source: '/api/assets/legacy-new.png', variant: 'thumb-160', pinned: false },
      [kOld]: { file: `${kOld}.webp`, size: 3, accessedAt: 100, source: '/api/assets/legacy-old.png', variant: 'thumb-160', pinned: false },
      [kMid]: { file: `${kMid}.webp`, size: 3, accessedAt: 200, source: '/api/assets/legacy-mid.png', variant: 'thumb-160', pinned: false },
    }));

    const cache = new ThumbnailCache(2, { journalCompactMaxOps: 3 });
    await cache.init({ deferReconcile: true });
    assert.deepEqual([...cache.entries.keys()], [kOld, kMid, kNew]);
    assert.equal(cache.stats().count, 3);
    assert.equal(cache.stats().bytes, 9);

    // 写入 2 条仍只落在 journal；第 3 条达到阈值触发自动压缩并删除 journal。
    const buf = Buffer.from('cmp');
    await cache.put('/api/assets/c-1.png', 'thumb-160', buf);
    await cache.put('/api/assets/c-2.png', 'thumb-160', buf);
    await cache.flushIndexWrite();
    assert.equal(existsSync(journalPath), true);

    await cache.put('/api/assets/c-3.png', 'thumb-160', buf);
    await cache.flushIndexWrite();
    assert.equal(existsSync(journalPath), false);
    assert.equal(cache.journalDiskOps, 0);

    const compacted = JSON.parse(await readFile(indexPath, 'utf8'));
    assert.equal(Object.keys(compacted).length, 6);
    assert.equal(Boolean(compacted[cache.keyFor('/api/assets/c-3.png', 'thumb-160')]), true);
  } finally {
    if (previousRoot === undefined) delete process.env.NAI_RESOURCE_ROOT;
    else process.env.NAI_RESOURCE_ROOT = previousRoot;
    removeWorkspace(workspace);
  }
});

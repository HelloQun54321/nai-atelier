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

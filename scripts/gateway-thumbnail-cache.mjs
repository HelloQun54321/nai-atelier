import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { availableParallelism, totalmem } from 'node:os';
import { join } from 'node:path';
import { createResponseMemoryCache } from './media-memory-cache.mjs';

const CACHE_VERSION = 'v1';
const HISTORY_THUMBNAIL_CACHE_VERSION = 'v2';
const CACHE_DIR = join(process.env.NAI_RESOURCE_ROOT || join(process.cwd(), 'local-cache'), 'thumbnails');
const CACHE_INDEX = join(CACHE_DIR, 'index.json');
const CACHE_LIMIT = 1024 * 1024 * 1024;
const CACHE_PRUNE_TARGET = 900 * 1024 * 1024;
// pinned 封面缓存总量上限：封面单张数十 KB，正常画师/角色数量级远达不到；
// 一旦超过（如目录被批量刷新）按最久未访问淘汰，避免 pinned 无界增长
// 反噬普通缩略图缓存（prune 目标永不达成）和磁盘占用。
const PIN_CACHE_LIMIT = 256 * 1024 * 1024;
const PIN_CACHE_TARGET = 200 * 1024 * 1024;

export const THUMB_WIDTHS = new Map([
  ['thumb-160', 160],
  ['thumb-240', 240],
  ['thumb-320', 320],
  ['thumb-480', 480],
  ['thumb-640', 640],
  ['thumb-960', 960],
]);

export const selectThumbnailConcurrency = ({
  logicalProcessors = availableParallelism(),
  totalMemoryBytes = totalmem(),
} = {}) => {
  const memoryGb = totalMemoryBytes / (1024 ** 3);
  // 档位按"网络抓取为瓶颈"标定：远端图片单张 0.8-3s 纯 I/O 等待，sharp 缩放
  // （≤960px webp，effort 3-4）每张仅几十毫秒，按 CPU 保守分档会卡错资源，
  // 一页 40 张图在 4 并发下要 10s+ 才能填满。CPU 占用仍受档位上限约束。
  if (logicalProcessors >= 16 && memoryGb >= 24) return 16;
  if (logicalProcessors >= 12 && memoryGb >= 16) return 12;
  if (logicalProcessors >= 8 && memoryGb >= 12) return 8;
  return 4;
};

export const THUMBNAIL_JOB_CONCURRENCY = selectThumbnailConcurrency();

const PREWARM_CONCURRENCY = 2;
const PREWARM_MAX_PENDING = 300;

/** 图库低优先级预热：按实际缩略图档位入队，同来源共享任务；页面离开撤销未启动租约。 */
export const createThumbnailPreWarmer = ({ cache, loadOriginal, concurrency = PREWARM_CONCURRENCY, maxPending = PREWARM_MAX_PENDING } = {}) => {
  const pending = new Map();
  const running = new Map();
  const owners = new Map();
  let scheduled = false;
  const isNeeded = task => task.leases.size > 0;
  const pump = () => {
    scheduled = false;
    while (running.size < concurrency && pending.size) {
      const task = [...pending.values()].sort((a, b) => a.priority - b.priority)[0];
      pending.delete(task.key);
      if (!isNeeded(task)) continue;
      running.set(task.key, task);
      // cache.get 调用零参数闭包，来源必须在此绑定，不能直接传入需要 source 的函数。
      Promise.resolve().then(() => cache.get(task.source, task.variant, () => loadOriginal(task.source), { pinned: task.pinned, priority: task.priority }))
        .catch(() => {}).finally(() => { running.delete(task.key); pump(); });
    }
  };
  const schedule = () => { if (!scheduled) { scheduled = true; setImmediate(pump); } };
  return {
    enqueue(sources, { pinned = false, variant = 'thumb-320', owner = '', generation = 0, priority = 2 } = {}) {
      if (!THUMB_WIDTHS.has(variant)) return 0;
      const state = owners.get(owner);
      if (owner && state && (generation < state.generation || (generation === state.generation && state.cancelled))) return 0;
      if (owner) {
        owners.delete(owner); owners.set(owner, { generation, cancelled: false });
        while (owners.size > 1024) owners.delete(owners.keys().next().value);
      }
      let added = 0;
      for (const source of sources) {
        if (pinned ? cache.isPinned(source, variant) : cache.has(source, variant)) continue;
        const key = JSON.stringify([source, variant, pinned]);
        let task = pending.get(key) || running.get(key);
        if (!task) {
          if (pending.size >= maxPending) break;
          task = { key, source, variant, pinned, priority, leases: new Map() };
          pending.set(key, task); added++;
        }
        task.priority = Math.min(task.priority, priority);
        task.leases.set(owner, generation);
      }
      if (pending.size) schedule();
      return added;
    },
    cancel(owner, generation) {
      if (!owner) return;
      const state = owners.get(owner);
      if (!state || generation >= state.generation) owners.set(owner, { generation, cancelled: true });
      while (owners.size > 1024) owners.delete(owners.keys().next().value);
      for (const task of pending.values()) {
        if ((task.leases.get(owner) ?? Infinity) <= generation) task.leases.delete(owner);
        if (!isNeeded(task)) pending.delete(task.key);
      }
    },
    get pendingCount() { return pending.size; },
  };
};

const getArtistSamplePreviewCrop = async image => {
  const metadata = await image.metadata();
  if (metadata.format !== 'jpeg' || metadata.width !== 768 || metadata.height !== 768 || metadata.hasAlpha
    || (metadata.orientation && metadata.orientation !== 1)) return null;
  const { data, info } = await image.clone().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  if (info.width !== 768 || info.height !== 768 || info.channels !== 3) return null;
  // shortcut: 仅支持已核实的 768 方形 JPEG、79px 纯黑列及左85/右86px内的压缩过渡，图包换规格时重新抽样，不追裁深色画面。
  for (let y = 0; y < 768; y++) {
    for (let x = 0; x < 79; x++) {
      const left = (y * 768 + x) * 3, right = (y * 768 + 767 - x) * 3;
      if (data[left] || data[left + 1] || data[left + 2] || data[right] || data[right + 1] || data[right + 2]) return null;
    }
  }
  const contentEdge = (right, limit) => {
    for (let offset = 79; offset <= limit; offset++) {
      for (let y = 0; y < 768; y++) {
        const pixel = (y * 768 + (right ? 767 - offset : offset)) * 3;
        if (Math.max(data[pixel], data[pixel + 1], data[pixel + 2]) > 32) return offset;
      }
    }
    return 79;
  };
  const left = contentEdge(false, 85), right = contentEdge(true, 86);
  for (let y = 0; y < 768; y++) {
    for (let x = 79; x < 689; x++) {
      const pixel = (y * 768 + x) * 3;
      if (data[pixel] || data[pixel + 1] || data[pixel + 2]) return { left, top: 0, width: 768 - left - right, height: 768 };
    }
  }
  return null;
};

const HOT_MEMORY_MAX_ENTRIES = 2048;
const HOT_MEMORY_MAX_BYTES = 96 * 1024 * 1024;
const INDEX_WRITE_DEBOUNCE_MS = 2500;
const INDEX_WRITE_MAX_WAIT_MS = 10_000;

export class ThumbnailCache {
  constructor(concurrency = THUMBNAIL_JOB_CONCURRENCY) {
    this.entries = {};
    this.inFlight = new Map();
    this.sourceMemoryCache = createResponseMemoryCache({ maxEntries: 16, maxBytes: 32 * 1024 * 1024 });
    // 热缩略图字节驻留内存 LRU（最多 2048 张 / 96MB）：命中时零磁盘 readFile，直接 <0.2ms 返回。
    this.hotThumbnails = new Map();
    this.hotBytes = 0;
    this.totalBytes = 0;
    this.pinnedBytes = 0;
    this.entryCount = 0;
    this.pinnedCount = 0;
    this.activeJobs = 0;
    this.concurrency = concurrency;
    this.jobQueue = [];
    this.writeTimer = null;
    this.firstPendingWriteAt = 0;
    this.indexWritePromise = Promise.resolve();
    this.pruneTimer = null;
    this.prunePromise = null;
    this.pruneDirty = false;
  }

  recomputeAccounting() {
    let totalBytes = 0;
    let pinnedBytes = 0;
    let entryCount = 0;
    let pinnedCount = 0;
    for (const entry of Object.values(this.entries)) {
      const size = Math.max(0, Number(entry?.size || 0));
      entryCount += 1;
      totalBytes += size;
      if (entry?.pinned) {
        pinnedCount += 1;
        pinnedBytes += size;
      }
    }
    this.totalBytes = totalBytes;
    this.pinnedBytes = pinnedBytes;
    this.entryCount = entryCount;
    this.pinnedCount = pinnedCount;
  }

  setEntry(key, entry) {
    const previous = this.entries[key];
    if (previous) {
      const prevSize = Math.max(0, Number(previous.size || 0));
      this.totalBytes -= prevSize;
      this.entryCount -= 1;
      if (previous.pinned) {
        this.pinnedBytes -= prevSize;
        this.pinnedCount -= 1;
      }
    }
    const nextSize = Math.max(0, Number(entry?.size || 0));
    this.entries[key] = entry;
    this.totalBytes += nextSize;
    this.entryCount += 1;
    if (entry?.pinned) {
      this.pinnedBytes += nextSize;
      this.pinnedCount += 1;
    }
  }

  removeEntry(key) {
    const previous = this.entries[key];
    if (!previous) return;
    const prevSize = Math.max(0, Number(previous.size || 0));
    this.totalBytes = Math.max(0, this.totalBytes - prevSize);
    this.entryCount = Math.max(0, this.entryCount - 1);
    if (previous.pinned) {
      this.pinnedBytes = Math.max(0, this.pinnedBytes - prevSize);
      this.pinnedCount = Math.max(0, this.pinnedCount - 1);
    }
    delete this.entries[key];
    this.evictHotThumbnail(key);
  }

  getHotThumbnail(key) {
    const buffer = this.hotThumbnails.get(key);
    if (!buffer) return null;
    this.hotThumbnails.delete(key);
    this.hotThumbnails.set(key, buffer);
    return buffer;
  }

  putHotThumbnail(key, buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length > HOT_MEMORY_MAX_BYTES) return;
    this.evictHotThumbnail(key);
    this.hotThumbnails.set(key, buffer);
    this.hotBytes += buffer.length;
    while (this.hotThumbnails.size > HOT_MEMORY_MAX_ENTRIES || this.hotBytes > HOT_MEMORY_MAX_BYTES) {
      const oldest = this.hotThumbnails.keys().next().value;
      if (oldest === undefined) break;
      this.evictHotThumbnail(oldest);
    }
  }

  evictHotThumbnail(key) {
    const existing = this.hotThumbnails.get(key);
    if (!existing) return;
    this.hotBytes = Math.max(0, this.hotBytes - existing.length);
    this.hotThumbnails.delete(key);
  }

  async init({ deferReconcile = false } = {}) {
    await mkdir(CACHE_DIR, { recursive: true });
    try { this.entries = JSON.parse(await readFile(CACHE_INDEX, 'utf8')); } catch { this.entries = {}; }
    this.recomputeAccounting();
    if (!deferReconcile) await this.reconcileDisk();
  }

  /** 核对磁盘文件与内存索引：移除已失效条目并分片清理 .tmp 与孤儿缓存文件（O(N) 不阻塞事件循环）。 */
  async reconcileDisk() {
    let fileList;
    try { fileList = await readdir(CACHE_DIR); } catch { return; }
    const files = new Set(fileList);
    let dirty = false;
    for (const [key, entry] of Object.entries(this.entries)) {
      if (!entry?.file || !files.has(entry.file)) {
        delete this.entries[key];
        dirty = true;
      }
    }
    if (dirty) this.recomputeAccounting();
    const referencedFiles = new Set();
    for (const entry of Object.values(this.entries)) {
      if (entry?.file) referencedFiles.add(entry.file);
    }
    const candidates = [];
    for (const file of files) {
      if (file === 'index.json') continue;
      if (file.endsWith('.tmp') || !referencedFiles.has(file)) candidates.push(file);
    }
    if (candidates.length) {
      // 删除前统一重建一次当前引用集合（O(N)），避免后台期间误删刚刚写入的新缓存文件。
      const latestReferenced = new Set();
      for (const entry of Object.values(this.entries)) {
        if (entry?.file) latestReferenced.add(entry.file);
      }
      for (let i = 0; i < candidates.length; i += 1) {
        const file = candidates[i];
        if (!file.endsWith('.tmp') && latestReferenced.has(file)) continue;
        await unlink(join(CACHE_DIR, file)).catch(() => {});
        if (i % 64 === 63) await new Promise(resolve => setImmediate(resolve));
      }
    }
    if (dirty) this.scheduleIndexWrite();
  }

  flushIndexWrite({ force = false } = {}) {
    if (!force && !this.writeTimer) return this.indexWritePromise;
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    this.firstPendingWriteAt = 0;
    const snapshot = `${JSON.stringify(this.entries)}\n`;
    this.indexWritePromise = this.indexWritePromise.catch(() => {}).then(async () => {
      const temporary = `${CACHE_INDEX}.${process.pid}.tmp`;
      await writeFile(temporary, snapshot, 'utf8');
      await rename(temporary, CACHE_INDEX);
    }).catch(() => {});
    return this.indexWritePromise;
  }

  scheduleIndexWrite() {
    const now = Date.now();
    if (!this.firstPendingWriteAt) this.firstPendingWriteAt = now;
    const elapsed = now - this.firstPendingWriteAt;
    if (elapsed >= INDEX_WRITE_MAX_WAIT_MS) {
      void this.flushIndexWrite({ force: true });
      return;
    }
    clearTimeout(this.writeTimer);
    const delay = Math.min(INDEX_WRITE_DEBOUNCE_MS, INDEX_WRITE_MAX_WAIT_MS - elapsed);
    this.writeTimer = setTimeout(() => { void this.flushIndexWrite({ force: true }); }, delay);
    this.writeTimer.unref?.();
  }

  async withJobSlot(task, priority = 0, signal) {
    const createAbortError = () => signal?.reason ?? new DOMException('Aborted', 'AbortError');
    if (signal?.aborted) throw createAbortError();
    const wakeNext = () => {
      while (this.jobQueue.length) {
        const next = this.jobQueue.shift();
        if (next.settled) continue;
        next.cleanup();
        next.resolve();
        return;
      }
    };
    // 循环等待而非一次判断：被唤醒者恢复执行前，并发的早到调用可能已把槽位占满，
    // 单次 if 会短暂突破并发上限（sharp 内存尖峰）；已取消的排队请求直接移出队列，不占槽位。
    while (this.activeJobs >= this.concurrency) {
      if (signal?.aborted) throw createAbortError();
      await new Promise((resolve, reject) => {
        const waiter = { resolve, reject, priority, settled: false, cleanup: () => {} };
        const onAbort = () => {
          if (waiter.settled) return;
          waiter.settled = true;
          const index = this.jobQueue.indexOf(waiter);
          if (index >= 0) this.jobQueue.splice(index, 1);
          reject(createAbortError());
        };
        waiter.cleanup = () => {
          waiter.settled = true;
          signal?.removeEventListener('abort', onAbort);
        };
        this.jobQueue.push(waiter);
        this.jobQueue.sort((a, b) => a.priority - b.priority);
        signal?.addEventListener('abort', onAbort, { once: true });
      });
      if (signal?.aborted) {
        wakeNext();
        throw createAbortError();
      }
    }
    this.activeJobs++;
    try { return await task(); } finally {
      this.activeJobs--;
      wakeNext();
    }
  }

  /** 将超限淘汰移出实时缩略图槽位，合并到后台定时任务执行，避免清理阻塞并发出图。 */
  schedulePrune(delayMs = 1500) {
    if (this.pinnedBytes <= PIN_CACHE_LIMIT && this.totalBytes <= CACHE_LIMIT) return;
    this.pruneDirty = true;
    if (this.pruneTimer || this.prunePromise) return;
    this.pruneTimer = setTimeout(() => {
      this.pruneTimer = null;
      this.runBackgroundPrune();
    }, delayMs);
    this.pruneTimer.unref?.();
  }

  runBackgroundPrune() {
    if (!this.pruneDirty || this.prunePromise) return;
    this.pruneDirty = false;
    this.prunePromise = this.prune().catch(() => {}).finally(() => {
      this.prunePromise = null;
      if (this.pruneDirty) this.schedulePrune(200);
    });
  }

  async prune() {
    // O(1) 快速退出：常规写入未触及上限时跳过全表扫描。
    if (this.pinnedBytes <= PIN_CACHE_LIMIT && this.totalBytes <= CACHE_LIMIT) return;

    // 先约束 pinned 总量：超过上限时按最久未访问淘汰固定封面
    if (this.pinnedBytes > PIN_CACHE_LIMIT) {
      const pinnedOldest = Object.entries(this.entries)
        .filter(([, entry]) => entry.pinned)
        .sort((a, b) => Number(a[1].accessedAt || 0) - Number(b[1].accessedAt || 0));
      for (const [key, entry] of pinnedOldest) {
        await unlink(join(CACHE_DIR, entry.file)).catch(() => {});
        this.removeEntry(key);
        if (this.pinnedBytes <= PIN_CACHE_TARGET) break;
      }
      console.warn(`[cache] pinned 封面缓存超过 ${PIN_CACHE_LIMIT >> 20}MB 上限，已按最久未访问淘汰到 ${PIN_CACHE_TARGET >> 20}MB 以内`);
      this.scheduleIndexWrite();
    }

    if (this.totalBytes <= CACHE_LIMIT) return;
    // 只淘汰普通（非固定）缩略图；pinned 封面图（画师/角色 Tag 当前封面）永久保留，
    // 不受 1GB 容量限制影响。
    const oldest = Object.entries(this.entries)
      .filter(([, entry]) => !entry.pinned)
      .sort((a, b) => Number(a[1].accessedAt || 0) - Number(b[1].accessedAt || 0));
    for (const [key, entry] of oldest) {
      await unlink(join(CACHE_DIR, entry.file)).catch(() => {});
      this.removeEntry(key);
      if (this.totalBytes <= CACHE_PRUNE_TARGET) break;
    }
    this.scheduleIndexWrite();
  }

  keyFor(source, variant, previewTransform = '') {
    const version = variant === 'thumb-960' && (
      /^\/api\/local-history\/(?:recycle-bin\/)?[^/]+\/image$/i.test(source)
      || /^\/api\/integrations\/(?:st-chatu8|st-baibai)\/history\/[a-f0-9]{64}\/image$/i.test(source)
    ) ? HISTORY_THUMBNAIL_CACHE_VERSION : CACHE_VERSION;
    return createHash('sha256').update(`${version}|${variant}|${source}${previewTransform ? `|${previewTransform}` : ''}`).digest('hex');
  }

  has(source, variant, { previewTransform = '' } = {}) {
    return Boolean(this.entries[this.keyFor(source, variant, previewTransform)]);
  }

  stats() {
    return {
      count: this.entryCount,
      bytes: this.totalBytes,
      pinnedCount: this.pinnedCount,
      pinnedBytes: this.pinnedBytes,
      limitBytes: CACHE_LIMIT,
      pinnedLimitBytes: PIN_CACHE_LIMIT,
    };
  }

  /** 该缩略图是否已标记为固定保留（封面图）。 */
  isPinned(source, variant, { previewTransform = '' } = {}) {
    return this.entries[this.keyFor(source, variant, previewTransform)]?.pinned === true;
  }

  async put(source, variant, buffer, { pinned = false, previewTransform = '' } = {}) {
    const key = this.keyFor(source, variant, previewTransform);
    const file = `${key}.webp`;
    const temp = join(CACHE_DIR, `${key}.${process.pid}.${Date.now()}.tmp`);
    await writeFile(temp, buffer);
    await rename(temp, join(CACHE_DIR, file));
    this.setEntry(key, { file, size: buffer.length, accessedAt: Date.now(), source, variant, pinned });
    this.putHotThumbnail(key, buffer);
    this.scheduleIndexWrite();
    this.schedulePrune();
    return { etag: `"nai-${key}"` };
  }

  async get(source, variant, loadOriginal, { pinned = false, priority = 0, previewTransform = '', signal } = {}) {
    const createAbortError = () => signal?.reason ?? new DOMException('Aborted', 'AbortError');
    if (signal?.aborted) throw createAbortError();
    const key = this.keyFor(source, variant, previewTransform);
    const existing = this.entries[key];
    if (existing) {
      const hotBuffer = this.getHotThumbnail(key);
      if (hotBuffer) {
        existing.accessedAt = Date.now();
        if (pinned && !existing.pinned) {
          this.setEntry(key, { ...existing, pinned: true });
          this.scheduleIndexWrite();
        }
        return { buffer: hotBuffer, etag: `"nai-${key}"` };
      }
      try {
        const buffer = await readFile(join(CACHE_DIR, existing.file));
        if (signal?.aborted) throw createAbortError();
        existing.accessedAt = Date.now();
        this.putHotThumbnail(key, buffer);
        // 请求标记为固定保留时升级该条目的 pinned 状态（封面图不再被 LRU 淘汰）。
        if (pinned && !existing.pinned) {
          this.setEntry(key, { ...existing, pinned: true });
          this.scheduleIndexWrite();
        }
        return { buffer, etag: `"nai-${key}"` };
      } catch (readError) {
        if (signal?.aborted || readError?.name === 'AbortError') throw readError;
        this.removeEntry(key);
      }
    }
    let shared = this.inFlight.get(key);
    if (!shared) {
      const controller = new AbortController();
      const jobSignal = controller.signal;
      const created = { controller, users: 0, done: false, promise: null };
      created.promise = this.withJobSlot(async () => {
        const original = await this.sourceMemoryCache.get(source, loadOriginal, 30_000, jobSignal);
        if (jobSignal.aborted) throw jobSignal.reason ?? new DOMException('Aborted', 'AbortError');
        if (original.status >= 400) {
          const error = new Error('Source image was not found');
          error.status = original.status;
          throw error;
        }
        const { default: sharp } = await import('sharp');
        const image = sharp(original.buffer, { failOn: 'warning', limitInputPixels: 100_000_000 }).rotate();
        const crop = /^artist-sample-padding-v[12]$/.test(previewTransform) ? await getArtistSamplePreviewCrop(image) : null;
        if (jobSignal.aborted) throw jobSignal.reason ?? new DOMException('Aborted', 'AbortError');
        if (crop) image.extract(crop);
        const output = await image
          .resize({ width: THUMB_WIDTHS.get(variant), height: THUMB_WIDTHS.get(variant), fit: 'inside', withoutEnlargement: true })
          .webp({ quality: variant === 'thumb-960' ? 78 : 72, effort: 2 })
          .toBuffer();
        if (jobSignal.aborted) throw jobSignal.reason ?? new DOMException('Aborted', 'AbortError');
        const file = `${key}.webp`;
        const temp = join(CACHE_DIR, `${key}.${process.pid}.${Date.now()}.tmp`);
        await writeFile(temp, output);
        await rename(temp, join(CACHE_DIR, file));
        this.setEntry(key, { file, size: output.length, accessedAt: Date.now(), source, variant, pinned });
        this.putHotThumbnail(key, output);
        this.scheduleIndexWrite();
        this.schedulePrune();
        return { buffer: output, etag: `"nai-${key}"` };
      }, priority, jobSignal).finally(() => {
        created.done = true;
        if (this.inFlight.get(key) === created) this.inFlight.delete(key);
      });
      shared = created;
      this.inFlight.set(key, shared);
    }
    // 同 key 并发请求共享任务引用计数：仅当所有等待方都取消时才中止底层排队/拉取。
    shared.users++;
    return new Promise((resolve, reject) => {
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        signal?.removeEventListener('abort', onAbort);
        if (--shared.users === 0 && !shared.done) {
          shared.controller.abort();
          if (this.inFlight.get(key) === shared) this.inFlight.delete(key);
        }
      };
      const onAbort = () => {
        release();
        reject(createAbortError());
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      shared.promise.then(
        value => { if (!released) { release(); resolve(value); } },
        err => { if (!released) { release(); reject(err); } },
      );
    });
  }
}

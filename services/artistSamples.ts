import type { NAIParams } from '../types';
import { ApiError, notifyLanAccessRequired, parseErrorResponse } from './api';
import { t } from './i18n';
import { getArtistDictionaryEntriesAt, getArtistDictionaryPage, type ArtistDictionaryEntry } from './tagDictionary';

export type ArtistSamplePack = 'v45' | 'v5';
export const isArtistSampleModelForPack = (pack: ArtistSamplePack, model = '') =>
  pack === 'v45' ? /^nai-diffusion-4-5-/.test(model) && !model.endsWith('-inpainting') : /^nai-diffusion-5-full(?:-medium)?$/.test(model);
export const isArtistSampleSourceForPack = (pack: ArtistSamplePack, source?: { model?: string } | null) =>
  pack === 'v45' || source?.model === 'nai-diffusion-5-full';
export type ArtistSampleRemoval = { source: 'own'; pack: ArtistSamplePack; tag: string; id: string }
  | { source: 'pack'; pack: ArtistSamplePack; tag: string; revision: string; index: number; imageCount: number };
export interface ArtistSampleTemplate { prompt: string; negativePrompt: string; characterPrompt?: string; params: NAIParams }
export interface ArtistOwnSample extends ArtistSampleTemplate { id: string; tag: string; pack: ArtistSamplePack; imageUrl: string; createdAt: number }
export const isArtistOwnSampleForPack = (sample: ArtistOwnSample, pack: ArtistSamplePack = sample.pack) =>
  sample.pack === pack && (pack === 'v45' || isArtistSampleModelForPack(pack, sample.params?.model));
export interface ArtistSampleDownloadStatus {
  stage: 'missing' | 'downloading' | 'verifying' | 'paused' | 'error' | 'ready';
  receivedBytes: number;
  totalBytes: number;
  error?: string;
}
export interface ArtistSamplePackStatus {
  model?: string;
  id: ArtistSamplePack;
  label: string;
  filename: string;
  path?: string;
  phase: 'unconfigured' | 'indexing' | 'ready' | 'error';
  progress: number;
  processedBytes: number;
  totalBytes: number;
  count: number;
  imageCount?: number;
  revision: string;
  error?: string;
  managed?: boolean;
  download?: ArtistSampleDownloadStatus;
  files?: { filename: string; size: number; active: boolean; download: ArtistSampleDownloadStatus; count?: number }[];
  /** 当前生效的样张来源：本地导入的 .pack、原址下载的图包、本地原图文件，或尚未配置。 */
  source?: 'pack' | 'download' | 'file' | 'none';
  /** 本地导入的样张包信息（source 为 pack 时提供）。 */
  packFile?: { path: string; bytes: number; artists: number; images: number };
}
export interface ArtistSampleStatus { available: boolean; canManage: boolean; packs: ArtistSamplePackStatus[]; downloadDirectory?: string }
export interface ArtistSampleCatalog { pack: ArtistSamplePack; revision: string; tags: string[]; model?: string }
export interface ArtistSampleLookup { pack: ArtistSamplePack; revision: string; tag: string; canonicalTag?: string; imageCount: number; sourceUrl: string; model?: string }
export interface ArtistSampleLookupBatch { pack: ArtistSamplePack; revision: string; model?: string; results: Record<string, ArtistSampleLookup | null> }
export interface ArtistSampleLookupOptions { revision?: string; skipCache?: boolean }

const MAX_LOOKUP_CACHE_SIZE = 1500;
const LOOKUP_BATCH_WINDOW_MS = 16;
const LOOKUP_BATCH_MAX_TAGS = 60;

const lookupCache = new Map<string, ArtistSampleLookup>();
const packRevisions = new Map<ArtistSamplePack, string>();
let cacheEpoch = 0;
let batchEndpointUnsupported = false;

const lookupCacheKey = (pack: ArtistSamplePack, revision: string, tag: string) => `${pack}:${revision}:${tag}`;

const purgePackLookupCache = (pack: ArtistSamplePack) => {
  const prefix = `${pack}:`;
  for (const key of lookupCache.keys()) {
    if (key.startsWith(prefix)) lookupCache.delete(key);
  }
};

const syncPackRevision = (pack: ArtistSamplePack, revision: unknown) => {
  if (typeof revision !== 'string') return;
  const previous = packRevisions.get(pack);
  if (previous !== undefined && previous !== revision) purgePackLookupCache(pack);
  packRevisions.set(pack, revision);
};

const writeLookupCache = (pack: ArtistSamplePack, result: ArtistSampleLookup, epoch: number) => {
  if (epoch !== cacheEpoch || !result || typeof result.revision !== 'string') return;
  syncPackRevision(pack, result.revision);
  const key = lookupCacheKey(pack, result.revision, result.tag);
  if (lookupCache.has(key)) lookupCache.delete(key);
  else if (lookupCache.size >= MAX_LOOKUP_CACHE_SIZE) {
    const oldest = lookupCache.keys().next().value;
    if (oldest !== undefined) lookupCache.delete(oldest);
  }
  lookupCache.set(key, result);
};

/** 同步读取已缓存的画师样张查询结果，避免已知卡片切换或重挂载时再次闪烁。 */
export const peekArtistSampleLookup = (pack: ArtistSamplePack, tag: string, revision?: string): ArtistSampleLookup | undefined => {
  const effectiveRevision = revision ?? packRevisions.get(pack);
  if (effectiveRevision === undefined) return undefined;
  const key = lookupCacheKey(pack, effectiveRevision, tag);
  const cached = lookupCache.get(key);
  if (!cached) return undefined;
  // LRU 触碰刷新
  lookupCache.delete(key);
  lookupCache.set(key, cached);
  return cached;
};

/** 清空样张查询缓存（可选限定单个模型包），并递增代数防止旧请求回填脏数据。 */
export const clearArtistSampleLookupCache = (pack?: ArtistSamplePack) => {
  cacheEpoch += 1;
  batchEndpointUnsupported = false;
  if (pack) {
    purgePackLookupCache(pack);
    packRevisions.delete(pack);
  } else {
    lookupCache.clear();
    packRevisions.clear();
  }
};

const createAbortError = (signal?: AbortSignal) => {
  if (signal?.reason !== undefined) return signal.reason;
  return new DOMException('aborted', 'AbortError');
};

interface LookupWaiter {
  resolve: (value: ArtistSampleLookup) => void;
  reject: (reason?: unknown) => void;
  signal?: AbortSignal;
  onAbort?: () => void;
  settled: boolean;
}

interface PendingPackBatch {
  timer: number | null;
  tags: Map<string, Set<LookupWaiter>>;
}

const pendingLookupBatches = new Map<ArtistSamplePack, PendingPackBatch>();

const settleWaiter = (waiter: LookupWaiter, handler: () => void) => {
  if (waiter.settled) return false;
  waiter.settled = true;
  if (waiter.signal && waiter.onAbort) waiter.signal.removeEventListener('abort', waiter.onAbort);
  handler();
  return true;
};

const emptyLookupResult = (pack: ArtistSamplePack, tag: string, batch: ArtistSampleLookupBatch): ArtistSampleLookup => ({
  pack,
  revision: batch.revision || '',
  tag,
  imageCount: 0,
  sourceUrl: '',
  ...(batch.model ? { model: batch.model } : {}),
});

const fetchSingleLookupForWaiters = (pack: ArtistSamplePack, tag: string, waiters: Set<LookupWaiter>, epoch: number) => {
  const active = [...waiters].filter(waiter => !waiter.settled);
  if (!active.length) return;
  const controller = new AbortController();
  let remaining = active.length;
  for (const waiter of active) {
    const prevOnAbort = waiter.onAbort;
    if (waiter.signal && prevOnAbort) waiter.signal.removeEventListener('abort', prevOnAbort);
    const onAbort = () => {
      if (!settleWaiter(waiter, () => waiter.reject(createAbortError(waiter.signal)))) return;
      waiters.delete(waiter);
      remaining -= 1;
      if (remaining === 0) controller.abort();
    };
    waiter.onAbort = onAbort;
    waiter.signal?.addEventListener('abort', onAbort, { once: true });
    if (waiter.signal?.aborted) onAbort();
  }
  if (remaining === 0) return;
  void request<ArtistSampleLookup>(`lookup?${new URLSearchParams({ pack, tag })}`, { signal: controller.signal }).then(result => {
    writeLookupCache(pack, { ...result, tag: result.tag ?? tag }, epoch);
    for (const waiter of [...waiters]) {
      settleWaiter(waiter, () => waiter.resolve(result));
    }
    waiters.clear();
  }).catch(error => {
    for (const waiter of [...waiters]) {
      settleWaiter(waiter, () => waiter.reject(error));
    }
    waiters.clear();
  });
};

const flushLookupBatch = (pack: ArtistSamplePack) => {
  const pending = pendingLookupBatches.get(pack);
  if (!pending) return;
  if (pending.timer !== null) {
    window.clearTimeout(pending.timer);
    pending.timer = null;
  }
  pendingLookupBatches.delete(pack);
  const tagMap = pending.tags;
  if (!tagMap.size) return;

  const epoch = cacheEpoch;
  if (batchEndpointUnsupported) {
    for (const [tag, waiters] of tagMap) fetchSingleLookupForWaiters(pack, tag, waiters, epoch);
    return;
  }

  const tags = [...tagMap.keys()];
  const controller = new AbortController();
  let activeCount = 0;
  for (const [, waiters] of tagMap) {
    for (const waiter of [...waiters]) {
      if (waiter.settled) { waiters.delete(waiter); continue; }
      activeCount += 1;
      const prevOnAbort = waiter.onAbort;
      if (waiter.signal && prevOnAbort) waiter.signal.removeEventListener('abort', prevOnAbort);
      const onAbort = () => {
        if (!settleWaiter(waiter, () => waiter.reject(createAbortError(waiter.signal)))) return;
        waiters.delete(waiter);
        activeCount -= 1;
        // 仅当同一批次内所有调用方均取消时，才中止共享 HTTP 请求。
        if (activeCount === 0) controller.abort();
      };
      waiter.onAbort = onAbort;
      waiter.signal?.addEventListener('abort', onAbort, { once: true });
      if (waiter.signal?.aborted) onAbort();
    }
  }
  const activeTags = tags.filter(tag => (tagMap.get(tag)?.size ?? 0) > 0);
  if (!activeTags.length || activeCount === 0) return;

  void request<ArtistSampleLookupBatch>('lookup-batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pack, tags: activeTags }),
    signal: controller.signal,
  }).then(batch => {
    if (!batch || typeof batch.results !== 'object' || batch.results === null) {
      throw new Error(t('样张读取失败'));
    }
    if (epoch === cacheEpoch) syncPackRevision(pack, batch.revision);
    for (const tag of activeTags) {
      const waiters = tagMap.get(tag);
      if (!waiters || !waiters.size) continue;
      if (!Object.prototype.hasOwnProperty.call(batch.results, tag)) {
        fetchSingleLookupForWaiters(pack, tag, waiters, epoch);
        continue;
      }
      const raw = batch.results[tag];
      const result = raw === null ? emptyLookupResult(pack, tag, batch) : raw;
      if (raw !== null) writeLookupCache(pack, { ...result, tag: result.tag ?? tag }, epoch);
      for (const waiter of [...waiters]) settleWaiter(waiter, () => waiter.resolve(result));
      waiters.clear();
    }
  }).catch(error => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
      batchEndpointUnsupported = true;
      for (const tag of activeTags) {
        const waiters = tagMap.get(tag);
        if (waiters?.size) fetchSingleLookupForWaiters(pack, tag, waiters, epoch);
      }
      return;
    }
    for (const tag of activeTags) {
      const waiters = tagMap.get(tag);
      if (!waiters) continue;
      for (const waiter of [...waiters]) settleWaiter(waiter, () => waiter.reject(error));
      waiters.clear();
    }
  });
};
import { publishWorkspaceSync, subscribeWorkspaceSync } from './workspaceSync';
export const ARTIST_SAMPLES_CHANGED = 'nai-artist-samples-changed';
export const broadcastArtistSamplesChanged = () => {
  window.dispatchEvent(new Event(ARTIST_SAMPLES_CHANGED));
  publishWorkspaceSync('artist-samples');
};
if (typeof window !== 'undefined') {
  window.addEventListener(ARTIST_SAMPLES_CHANGED, () => { clearArtistSampleLookupCache(); });
  subscribeWorkspaceSync('artist-samples', () => {
    window.dispatchEvent(new Event(ARTIST_SAMPLES_CHANGED));
  });
}

const request = async <T>(path: string, init: RequestInit = {}, timeout = 15_000): Promise<T> => {
  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort();
  init.signal?.addEventListener('abort', cancel, { once: true });
  if (init.signal?.aborted) cancel();
  const timer = window.setTimeout(() => { timedOut = true; controller.abort(); }, timeout);
  try {
    const response = await fetch(`/api/artist-samples/${path}`, { ...init, signal: controller.signal });
    notifyLanAccessRequired(response);
    if (!response.ok) {
      if (path === 'status' && response.status === 404) throw new ApiError(t('本地图包仅支持电脑端及局域网访问'), 404);
      throw await parseErrorResponse(response);
    }
    return await response.json() as T;
  } catch (error) {
    if (timedOut) throw new Error(t('读取画师样张超时，请重试'));
    throw error;
  } finally { window.clearTimeout(timer); init.signal?.removeEventListener('abort', cancel); }
};

export const getArtistSampleStatus = async (signal?: AbortSignal) => {
  const status = await request<ArtistSampleStatus>('status', { signal });
  if (Array.isArray(status?.packs)) {
    for (const pack of status.packs) syncPackRevision(pack.id, pack.revision);
  }
  return status;
};
export const getArtistSampleCatalog = async (pack: ArtistSamplePack) => {
  const catalog = await request<ArtistSampleCatalog>(`catalog?${new URLSearchParams({ pack })}`);
  if (catalog) syncPackRevision(pack, catalog.revision);
  return catalog;
};
/** 批量合并并缓存画师样张查询；若服务端不支持 lookup-batch（404/405）则自动回退单条 GET。 */
export const getArtistSampleLookup = (pack: ArtistSamplePack, tag: string, signal?: AbortSignal, options?: ArtistSampleLookupOptions): Promise<ArtistSampleLookup> => {
  if (signal?.aborted) return Promise.reject(createAbortError(signal));
  if (options?.skipCache) {
    const rev = options.revision ?? packRevisions.get(pack);
    if (rev !== undefined) lookupCache.delete(lookupCacheKey(pack, rev, tag));
  } else {
    const cached = peekArtistSampleLookup(pack, tag, options?.revision);
    if (cached) return Promise.resolve(cached);
  }
  return new Promise<ArtistSampleLookup>((resolve, reject) => {
    let pending = pendingLookupBatches.get(pack);
    if (!pending) {
      pending = { timer: null, tags: new Map() };
      pendingLookupBatches.set(pack, pending);
    }
    let waiters = pending.tags.get(tag);
    if (!waiters) {
      waiters = new Set();
      pending.tags.set(tag, waiters);
    }
    const waiter: LookupWaiter = { resolve, reject, signal, settled: false };
    const onAbort = () => {
      if (!settleWaiter(waiter, () => reject(createAbortError(signal)))) return;
      waiters!.delete(waiter);
      if (waiters!.size === 0) pending!.tags.delete(tag);
      if (pending!.tags.size === 0 && pending!.timer !== null) {
        window.clearTimeout(pending!.timer);
        pending!.timer = null;
        if (pendingLookupBatches.get(pack) === pending) pendingLookupBatches.delete(pack);
      }
    };
    waiter.onAbort = onAbort;
    waiters.add(waiter);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (pending.tags.size >= LOOKUP_BATCH_MAX_TAGS) {
      flushLookupBatch(pack);
    } else if (pending.timer === null) {
      pending.timer = window.setTimeout(() => flushLookupBatch(pack), LOOKUP_BATCH_WINDOW_MS);
    }
  });
};
export const buildArtistSampleImageUrl = (pack: ArtistSamplePack, tag: string, index: number, revision: string) => `/api/artist-samples/image?${new URLSearchParams({ pack, tag, index: String(index), revision })}`;
export type ArtistSamplePackAction = 'pick' | 'cancel' | 'reindex' | 'remove' | 'download' | 'pause' | 'import' | 'useOriginal' | 'deleteStore';
export const controlArtistSamplePack = async (action: ArtistSamplePackAction, pack: ArtistSamplePack, file?: string) => {
  const result = await request<ArtistSampleControlResult>('control', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-nai-local-control': 'true' }, body: JSON.stringify({ action, pack, ...(file !== undefined ? { file } : {}) }),
  }, action === 'pick' || action === 'import' ? 310_000 : 30_000);
  if (!result.cancelled) broadcastArtistSamplesChanged();
  return result;
};
export interface ArtistSampleControlResult {
  cancelled?: boolean;
  status?: ArtistSampleStatus;
  /** 删除来源文件时真正移除与保留（位于应用目录外）的文件路径。 */
  removed?: string[];
  kept?: string[];
}

export const normalizeArtistSampleTag = (tag: string) => tag.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
export const isArtistOwnSampleRemoved = (sample: ArtistOwnSample, removedSamples: ArtistSampleRemoval[] = []) =>
  removedSamples.some(item => item.source === 'own' && item.pack === sample.pack && item.id === sample.id);

export function getAvailableArtistSampleIndices(pack: ArtistSamplePack, tag: string, revision: string, imageCount: number, removedSamples: ArtistSampleRemoval[] = []): number[] {
  const removed = new Set(removedSamples.filter(item => item.source === 'pack' && item.pack === pack && item.tag === tag && item.revision === revision)
    .map(item => item.source === 'pack' ? item.index : -1));
  return Array.from({ length: Math.max(0, Math.floor(imageCount)) }, (_, index) => index).filter(index => !removed.has(index));
}

/** 删除标记仅匹配精确图包名；别名只在目录内唯一时解析。 */
export function getArtistSampleCatalogImageIndex(catalog: ArtistSampleCatalog, tag: string, removedSamples: ArtistSampleRemoval[] = []): number | undefined {
  const matches = catalog.tags.includes(tag) ? [tag] : catalog.tags.filter(name => normalizeArtistSampleTag(name) === normalizeArtistSampleTag(tag));
  if (matches.length !== 1) return undefined;
  return getArtistSampleCatalogImageIndices(catalog, removedSamples).get(matches[0]);
}

export function getArtistSampleCatalogImageIndices(catalog: ArtistSampleCatalog, removedSamples: ArtistSampleRemoval[] = []): Map<string, number> {
  const removals = new Map<string, { count: number; indices: Set<number> }>();
  for (const item of removedSamples) if (item.source === 'pack' && item.pack === catalog.pack && item.revision === catalog.revision) {
    const entry = removals.get(item.tag) || { count: 1, indices: new Set<number>() };
    entry.count = Math.max(entry.count, item.imageCount); entry.indices.add(item.index); removals.set(item.tag, entry);
  }
  const available = new Map<string, number>();
  for (const tag of catalog.tags) {
    const removal = removals.get(tag); let index = 0;
    while (removal?.indices.has(index)) index++;
    if (!removal || index < removal.count) available.set(tag, index);
  }
  return available;
}
export const getAvailableArtistSampleCatalogTags = (catalog: ArtistSampleCatalog, removedSamples: ArtistSampleRemoval[] = []) =>
  [...getArtistSampleCatalogImageIndices(catalog, removedSamples).keys()];
let dictionaryPromise: Promise<ArtistDictionaryEntry[]> | undefined;
/** 一次读取轻量目录，底层仍复用词库分片缓存；样张交集不受列表已加载页数限制。 */
export const getArtistSampleDictionary = () => {
  if (!dictionaryPromise) dictionaryPromise = getArtistDictionaryPage(0).then(first => getArtistDictionaryEntriesAt(Array.from({ length: first.total }, (_, index) => index)))
    .catch(error => { dictionaryPromise = undefined; throw error; });
  return dictionaryPromise;
};

/** 精确匹配唯一名称；冲突条目不通过归一化猜测归属。 */
export const matchArtistSampleTags = (entries: ArtistDictionaryEntry[], tags: string[]) => {
  const unique = (names: string[]) => {
    const matches = new Map<string, Set<string>>();
    names.forEach(name => { const key = normalizeArtistSampleTag(name); if (!matches.has(key)) matches.set(key, new Set()); matches.get(key)!.add(name); });
    return new Set([...matches].filter(([key, names]) => key && names.size === 1).map(([key]) => key));
  };
  const exact = new Set(tags);
  const known = unique(entries.map(entry => entry.name)), samples = unique(tags);
  return entries.filter(entry => exact.has(entry.name) || (known.has(normalizeArtistSampleTag(entry.name)) && samples.has(normalizeArtistSampleTag(entry.name))));
};

/** 样张独有名称只补到浏览目录；不写回全局词库，0 表示未知热度。 */
export const getSampledArtistDictionaryEntries = (entries: ArtistDictionaryEntry[], tags: string[]): ArtistDictionaryEntry[] => {
  const exact = new Set(entries.map(entry => entry.name));
  const matched = matchArtistSampleTags(entries, tags);
  const matchedKeys = new Set(matched.map(entry => normalizeArtistSampleTag(entry.name)));
  const knownCounts = new Map<string, number>(), sampleCounts = new Map<string, number>();
  for (const name of exact) {
    const key = normalizeArtistSampleTag(name);
    knownCounts.set(key, (knownCounts.get(key) || 0) + 1);
  }
  const names = [...new Set(tags)].filter(name => normalizeArtistSampleTag(name));
  for (const name of names) {
    const key = normalizeArtistSampleTag(name);
    sampleCounts.set(key, (sampleCounts.get(key) || 0) + 1);
  }
  return [...matched, ...names.filter(name => {
    if (exact.has(name)) return false;
    const key = normalizeArtistSampleTag(name);
    return !(knownCounts.get(key) === 1 && sampleCounts.get(key) === 1 && matchedKeys.has(key));
  }).map(name => ({ name, chinese: '', postCount: 0, postCountKnown: false }))];
};

/** 保留无图词库画师，仅追加当前图包未匹配的原名。 */
export const mergeArtistSampleDictionary = (entries: ArtistDictionaryEntry[], tags: string[]): ArtistDictionaryEntry[] => {
  const names = new Set(entries.map(entry => entry.name));
  return [...entries, ...getSampledArtistDictionaryEntries(entries, tags).filter(entry => !names.has(entry.name))];
};

/** 完整浏览目录合并所有已就绪来源；只请求轻量名单，不读取图片。 */
export const getArtistSampleLibrary = async (): Promise<ArtistDictionaryEntry[]> => {
  const [entries, status] = await Promise.all([getArtistSampleDictionary(), getArtistSampleStatus().catch(error => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  })]);
  if (!status) return entries;
  const packs = status.packs.filter(pack => pack.phase === 'ready' && isArtistSampleSourceForPack(pack.id, pack));
  const catalogs = await Promise.all(packs.map(pack => getArtistSampleCatalog(pack.id)));
  return mergeArtistSampleDictionary(entries, catalogs.filter(catalog => isArtistSampleSourceForPack(catalog.pack, catalog)).flatMap(catalog => catalog.tags));
};

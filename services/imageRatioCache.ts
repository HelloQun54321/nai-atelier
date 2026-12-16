/**
 * 客户端图片自然宽高比 LRU 缓存（内存 + 防抖 localStorage 持久化）。
 * 重访列表或虚拟卡片重新挂载前即可获知真实比例，减少图片加载后的二次高度跳动与重排。
 */

const STORAGE_KEY = 'nai_image_ratio_cache_v1';
const SENTINEL_KEY = 'nai_image_ratio_cache_epoch';
const MAX_ENTRIES = 2000;
const PERSIST_DELAY_MS = 1500;

const memoryCache = new Map<string, number>();
let hydrated = false;
let sentinelWritten = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

const normalizeRatio = (ratio: number): number | undefined => {
  if (!Number.isFinite(ratio) || ratio <= 0.05 || ratio >= 20) return undefined;
  return Math.round(ratio * 10000) / 10000;
};

const syncResetIfCleared = () => {
  if (typeof window === 'undefined') return;
  try {
    if (sentinelWritten && window.localStorage.getItem(SENTINEL_KEY) === null) {
      memoryCache.clear();
      hydrated = false;
      sentinelWritten = false;
      if (persistTimer !== null) {
        clearTimeout(persistTimer);
        persistTimer = null;
      }
    }
  } catch {
    /* localStorage 不可用时仅用内存缓存。 */
  }
};

const ensureHydrated = () => {
  syncResetIfCleared();
  if (hydrated) return;
  hydrated = true;
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    for (const entry of parsed) {
      if (!Array.isArray(entry) || entry.length !== 2) continue;
      const [key, value] = entry;
      if (typeof key !== 'string' || typeof value !== 'number') continue;
      const normalized = normalizeRatio(value);
      if (normalized !== undefined) memoryCache.set(key, normalized);
    }
    while (memoryCache.size > MAX_ENTRIES) {
      const oldest = memoryCache.keys().next().value;
      if (oldest === undefined) break;
      memoryCache.delete(oldest);
    }
  } catch {
    /* 损坏的旧缓存直接忽略，后续写入自动覆盖。 */
  }
};

const flushPersist = () => {
  persistTimer = null;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SENTINEL_KEY, '1');
    sentinelWritten = true;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...memoryCache.entries()]));
  } catch {
    /* 空间受限时静默保留内存缓存，不影响浏览。 */
  }
};

const schedulePersist = () => {
  if (typeof window === 'undefined') return;
  if (!sentinelWritten) {
    try {
      window.localStorage.setItem(SENTINEL_KEY, '1');
      sentinelWritten = true;
    } catch {
      /* 忽略存储受限。 */
    }
  }
  if (persistTimer !== null) return;
  persistTimer = setTimeout(flushPersist, PERSIST_DELAY_MS);
};

export const getCachedImageRatio = (key: string): number | undefined => {
  if (!key) return undefined;
  ensureHydrated();
  const value = memoryCache.get(key);
  if (value === undefined) return undefined;
  // LRU 触碰保活热点条目。
  memoryCache.delete(key);
  memoryCache.set(key, value);
  return value;
};

export const setCachedImageRatio = (key: string, width: number, height: number): number | undefined => {
  if (!key || !(width > 0 && height > 0)) return undefined;
  const ratio = normalizeRatio(width / height);
  if (ratio === undefined) return undefined;
  ensureHydrated();
  const existing = memoryCache.get(key);
  memoryCache.delete(key);
  memoryCache.set(key, ratio);
  if (memoryCache.size > MAX_ENTRIES) {
    const oldest = memoryCache.keys().next().value;
    if (oldest !== undefined) memoryCache.delete(oldest);
  }
  if (existing !== ratio) schedulePersist();
  return ratio;
};

export const readCachedImageRatios = (namespace: string): Record<string, number> => {
  if (!namespace) return {};
  ensureHydrated();
  const prefix = `${namespace}:`;
  const result: Record<string, number> = {};
  for (const [key, value] of memoryCache.entries()) {
    if (key.startsWith(prefix)) result[key.slice(prefix.length)] = value;
  }
  return result;
};

export const clearCachedImageRatios = () => {
  memoryCache.clear();
  hydrated = false;
  sentinelWritten = false;
  if (persistTimer !== null) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(SENTINEL_KEY);
    } catch {
      /* 忽略清理异常。 */
    }
  }
};

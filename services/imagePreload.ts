import { useEffect } from 'react';
import { isDocumentScrolling } from './scrollActivity';
import { isMobileViewport } from './mobileImageCache';

const MAX_LOADED_DISPLAY_CACHE = 4000;
const MAX_ACTIVE_PREFETCHES = 2;
const HOVER_PREFETCH_DEFER_MS = 100;

const loadedUrls = new Set<string>();
const loadedDisplayByBaseSrc = new Map<string, { url: string; variantWidth: number }>();
const activePrefetches = new Map<string, AbortController>();
const prefetchedUrls = new Set<string>();

const setBoundedMapEntry = <K, V>(map: Map<K, V>, key: K, value: V, limit = MAX_LOADED_DISPLAY_CACHE) => {
  map.delete(key);
  map.set(key, value);
  if (map.size > limit) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
};

export const isDisplayUrlLoaded = (url: string): boolean =>
  Boolean(url) && !url.startsWith('blob:') && loadedUrls.has(url);

export const recordLoadedDisplayUrl = (url: string, variantWidth = 0, baseSrc?: string) => {
  if (!url || url.startsWith('blob:')) return;
  loadedUrls.delete(url);
  loadedUrls.add(url);
  if (loadedUrls.size > MAX_LOADED_DISPLAY_CACHE) {
    const oldest = loadedUrls.values().next().value;
    if (oldest !== undefined) loadedUrls.delete(oldest);
  }
  if (baseSrc) {
    const previous = loadedDisplayByBaseSrc.get(baseSrc);
    if (!previous || variantWidth >= previous.variantWidth || !isDisplayUrlLoaded(previous.url)) {
      setBoundedMapEntry(loadedDisplayByBaseSrc, baseSrc, { url, variantWidth });
    }
  }
};

export const forgetLoadedDisplayUrl = (url: string, baseSrc?: string) => {
  if (url) loadedUrls.delete(url);
  if (baseSrc && loadedDisplayByBaseSrc.get(baseSrc)?.url === url) {
    loadedDisplayByBaseSrc.delete(baseSrc);
  }
};

/** 查找某原图在会话内已解码的最佳展示地址（供详情/大图 0ms 首帧无缝复用）。 */
export const findLoadedDisplayUrl = (src?: string | null): string | null => {
  if (!src) return null;
  if (isDisplayUrlLoaded(src)) return src;
  const entry = loadedDisplayByBaseSrc.get(src);
  if (entry && isDisplayUrlLoaded(entry.url)) return entry.url;
  return null;
};

/** 轻量可取消图片预取：并发上限 2，跳过已缓存/data/blob，防止悬停或连翻占满连接池。 */
export const prefetchImageUrl = (rawUrl?: string | null): (() => void) => {
  if (!rawUrl || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return () => {};
  if (isDisplayUrlLoaded(rawUrl) || prefetchedUrls.has(rawUrl)) return () => {};
  if (typeof fetch !== 'function' || typeof AbortController === 'undefined') return () => {};
  if (activePrefetches.has(rawUrl)) return () => {};
  if (activePrefetches.size >= MAX_ACTIVE_PREFETCHES) {
    const oldest = activePrefetches.entries().next().value;
    if (oldest) {
      oldest[1].abort();
      activePrefetches.delete(oldest[0]);
    }
  }
  const controller = new AbortController();
  activePrefetches.set(rawUrl, controller);
  const init: RequestInit & { priority?: string } = {
    credentials: 'same-origin',
    cache: 'default',
    signal: controller.signal,
    priority: 'low',
  };
  fetch(rawUrl, init)
    .then(response => {
      if (response.ok && !controller.signal.aborted) {
        prefetchedUrls.add(rawUrl);
        if (prefetchedUrls.size > MAX_LOADED_DISPLAY_CACHE) {
          const oldest = prefetchedUrls.values().next().value;
          if (oldest !== undefined) prefetchedUrls.delete(oldest);
        }
        // 读取响应体确保完整写入浏览器 HTTP 缓存，随后释放引用。
        return response.arrayBuffer().catch(() => undefined);
      }
      return undefined;
    })
    .catch(() => undefined)
    .finally(() => {
      if (activePrefetches.get(rawUrl) === controller) activePrefetches.delete(rawUrl);
    });
  return () => {
    if (activePrefetches.get(rawUrl) === controller) {
      controller.abort();
      activePrefetches.delete(rawUrl);
    }
  };
};

/** 后台预载相邻大图（±1）：短防抖避免连按方向键轰炸连接，切图或卸载自动取消。 */
export const useNeighborImagePreload = (urls: readonly (string | null | undefined)[] | undefined, active = true) => {
  const key = urls ? urls.filter(Boolean).join('\0') : '';
  useEffect(() => {
    if (!active || !key) return;
    const targets = key.split('\0').filter(Boolean).slice(0, 2);
    if (!targets.length) return;
    const cancels: Array<() => void> = [];
    const timer = window.setTimeout(() => {
      if (isDocumentScrolling()) return;
      for (const url of targets) cancels.push(prefetchImageUrl(url));
    }, 120);
    return () => {
      window.clearTimeout(timer);
      for (const cancel of cancels) cancel();
    };
  }, [active, key]);
};

/** 生成卡片悬停（~100ms 防抖）与按下（立即）预取事件绑定，卸载/移出自动中止。 */
export const createCardImagePrefetchController = () => {
  let hoverTimer: number | null = null;
  let cancelPrefetch: (() => void) | null = null;
  const clear = () => {
    if (hoverTimer !== null) {
      window.clearTimeout(hoverTimer);
      hoverTimer = null;
    }
    cancelPrefetch?.();
    cancelPrefetch = null;
  };
  return {
    onPointerEnter: (url?: string | null) => {
      if (!url || isMobileViewport() || isDocumentScrolling()) return;
      clear();
      hoverTimer = window.setTimeout(() => {
        hoverTimer = null;
        if (isDocumentScrolling()) return;
        cancelPrefetch = prefetchImageUrl(url);
      }, HOVER_PREFETCH_DEFER_MS);
    },
    onPointerLeave: clear,
    onPointerDown: (url?: string | null) => {
      if (!url) return;
      if (hoverTimer !== null) {
        window.clearTimeout(hoverTimer);
        hoverTimer = null;
      }
      cancelPrefetch?.();
      cancelPrefetch = prefetchImageUrl(url);
    },
    cancel: clear,
  };
};

export const clearImagePreloadCache = () => {
  loadedUrls.clear();
  loadedDisplayByBaseSrc.clear();
  prefetchedUrls.clear();
  activePrefetches.forEach(controller => controller.abort());
  activePrefetches.clear();
};

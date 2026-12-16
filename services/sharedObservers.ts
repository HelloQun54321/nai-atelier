/**
 * 全站列表卡片共用观察器与窗口事件池。
 * 将数百上千张卡片的独立 IntersectionObserver / ResizeObserver / matchMedia / window 事件
 * 收敛为按滚动容器或事件名复用的极少数单例，避免长列表监听与观察器爆炸。
 */

const WINDOW_ROOT_KEY = Symbol('window-root');

export const findScrollRootFast = (node: HTMLElement | null): HTMLElement | null => {
  if (!node) return null;
  const viewport = node.closest<HTMLElement>('.workspace-scroll-viewport');
  if (viewport) return viewport;
  let parent = node.parentElement;
  while (parent) {
    const { overflowY } = window.getComputedStyle(parent);
    if (/auto|scroll|overlay/.test(overflowY)) return parent;
    parent = parent.parentElement;
  }
  return null;
};

type IntersectionHandler = (entries: IntersectionObserverEntry[]) => void;

interface PooledIntersectionObserver {
  observer: IntersectionObserver;
  targets: Map<Element, Set<IntersectionHandler>>;
}

const intersectionPools = new WeakMap<
  typeof IntersectionObserver,
  Map<Element | typeof WINDOW_ROOT_KEY, Map<string, PooledIntersectionObserver>>
>();

/** 复用同一 (root, rootMargin) 的 IntersectionObserver；最后一个目标卸载后自动 disconnect。 */
export const observeIntersection = (
  element: Element,
  options: { root?: Element | null; rootMargin?: string },
  handler: IntersectionHandler,
): (() => void) => {
  const Ctor = typeof window !== 'undefined' ? window.IntersectionObserver : undefined;
  if (!Ctor) return () => {};
  const root = options.root ?? null;
  const rootKey: Element | typeof WINDOW_ROOT_KEY = root ?? WINDOW_ROOT_KEY;
  const marginKey = options.rootMargin ?? '0px';

  let byRoot = intersectionPools.get(Ctor);
  if (!byRoot) {
    byRoot = new Map();
    intersectionPools.set(Ctor, byRoot);
  }
  let byMargin = byRoot.get(rootKey);
  if (!byMargin) {
    byMargin = new Map();
    byRoot.set(rootKey, byMargin);
  }
  let pool = byMargin.get(marginKey);
  if (!pool) {
    const targets = new Map<Element, Set<IntersectionHandler>>();
    const observer = new Ctor(entries => {
      if (!entries?.length) return;
      const grouped = new Map<Element, IntersectionObserverEntry[]>();
      let untargeted: IntersectionObserverEntry[] | null = null;
      for (const entry of entries) {
        if (!entry.target) {
          (untargeted ??= []).push(entry);
          continue;
        }
        const list = grouped.get(entry.target);
        if (list) list.push(entry);
        else grouped.set(entry.target, [entry]);
      }
      if (untargeted) {
        // 兼容单测中省略 entry.target 的 IntersectionObserver 桩。
        const broadcast = untargeted;
        [...targets.values()].forEach(handlers => {
          [...handlers].forEach(fn => fn(broadcast));
        });
      }
      grouped.forEach((targetEntries, target) => {
        const handlers = targets.get(target);
        if (!handlers) return;
        // 迭代快照，避免回调中立即取消观察影响后续处理器。
        [...handlers].forEach(fn => fn(targetEntries));
      });
    }, root ? { root, rootMargin: marginKey } : { rootMargin: marginKey });
    pool = { observer, targets };
    byMargin.set(marginKey, pool);
  }

  let handlers = pool.targets.get(element);
  const isNewTarget = !handlers;
  if (!handlers) {
    handlers = new Set();
    pool.targets.set(element, handlers);
  }
  handlers.add(handler);
  // 先登记回调再 observe，避免同步回调型观察器在 observe() 内立即触发时遗漏处理器。
  if (isNewTarget) pool.observer.observe(element);

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    const currentHandlers = pool.targets.get(element);
    if (!currentHandlers) return;
    currentHandlers.delete(handler);
    if (currentHandlers.size === 0) {
      pool.targets.delete(element);
      pool.observer.unobserve?.(element);
    }
    if (pool.targets.size === 0) {
      pool.observer.disconnect();
      byMargin.delete(marginKey);
      if (byMargin.size === 0) byRoot.delete(rootKey);
    }
  };
};

type ResizeHandler = (entry?: ResizeObserverEntry) => void;

interface PooledResizeObserver {
  observer: ResizeObserver;
  targets: Map<Element, Set<ResizeHandler>>;
}

const resizePools = new WeakMap<typeof ResizeObserver, PooledResizeObserver>();

/** 全站共享单个 ResizeObserver；回调带 entries 时仅分发变更目标，兼容无参测试桩。 */
export const observeResize = (element: Element, handler: ResizeHandler): (() => void) => {
  const Ctor = typeof window !== 'undefined' ? window.ResizeObserver : undefined;
  if (!Ctor) return () => {};
  let pool = resizePools.get(Ctor);
  if (!pool) {
    const targets = new Map<Element, Set<ResizeHandler>>();
    const observer = new Ctor(entries => {
      if (entries && entries.length > 0) {
        for (const entry of entries) {
          if (!entry.target) {
            // 兼容单测中省略 entry.target 的 ResizeObserverEntry 桩。
            [...targets.values()].forEach(handlers => {
              [...handlers].forEach(fn => fn(entry));
            });
            continue;
          }
          const handlers = targets.get(entry.target);
          if (!handlers) continue;
          [...handlers].forEach(fn => fn(entry));
        }
        return;
      }
      // 兼容单测中手动触发无参 callback() 的 ResizeObserver 桩。
      [...targets.values()].forEach(handlers => {
        [...handlers].forEach(fn => fn(undefined));
      });
    });
    pool = { observer, targets };
    resizePools.set(Ctor, pool);
  }

  let handlers = pool.targets.get(element);
  const isNewTarget = !handlers;
  if (!handlers) {
    handlers = new Set();
    pool.targets.set(element, handlers);
  }
  handlers.add(handler);
  // 先登记回调再 observe，避免同步回调型观察器在 observe() 内立即触发时遗漏处理器。
  if (isNewTarget) pool.observer.observe(element);

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    const currentHandlers = pool.targets.get(element);
    if (!currentHandlers) return;
    currentHandlers.delete(handler);
    if (currentHandlers.size === 0) {
      pool.targets.delete(element);
      pool.observer.unobserve?.(element);
    }
    if (pool.targets.size === 0) {
      pool.observer.disconnect();
      resizePools.delete(Ctor);
    }
  };
};

const windowEventPools = new Map<string, { listeners: Set<() => void>; dispatch: () => void }>();

/** 同一 window 事件只挂载一条底层 listener，按引用计数自动清理。 */
export const subscribeWindowEvent = (eventName: string, listener: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => {};
  let pool = windowEventPools.get(eventName);
  if (!pool) {
    const listeners = new Set<() => void>();
    const dispatch = () => { [...listeners].forEach(fn => fn()); };
    window.addEventListener(eventName, dispatch);
    pool = { listeners, dispatch };
    windowEventPools.set(eventName, pool);
  }
  pool.listeners.add(listener);
  return () => {
    pool.listeners.delete(listener);
    if (pool.listeners.size === 0) {
      window.removeEventListener(eventName, pool.dispatch);
      windowEventPools.delete(eventName);
    }
  };
};

interface PooledMediaQuery {
  matchMediaFn: typeof window.matchMedia;
  media: MediaQueryList;
  listeners: Set<() => void>;
  dispatch: () => void;
}

const mediaQueryPools = new Map<string, PooledMediaQuery>();

/** 同一媒体查询全站共用单个 MediaQueryList 与 change 监听；自动感知测试替换 matchMedia。 */
export const subscribeMediaQuery = (query: string, listener: () => void): (() => void) => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  let pool = mediaQueryPools.get(query);
  if (pool && pool.matchMediaFn !== window.matchMedia) {
    if (typeof pool.media.removeEventListener === 'function') pool.media.removeEventListener('change', pool.dispatch);
    mediaQueryPools.delete(query);
    pool = undefined;
  }
  if (!pool) {
    const media = window.matchMedia(query);
    if (!media || typeof media.addEventListener !== 'function') return () => {};
    const listeners = new Set<() => void>();
    const dispatch = () => { [...listeners].forEach(fn => fn()); };
    media.addEventListener('change', dispatch);
    pool = { matchMediaFn: window.matchMedia, media, listeners, dispatch };
    mediaQueryPools.set(query, pool);
  }
  pool.listeners.add(listener);
  const boundPool = pool;
  return () => {
    boundPool.listeners.delete(listener);
    if (boundPool.listeners.size === 0) {
      if (typeof boundPool.media.removeEventListener === 'function') boundPool.media.removeEventListener('change', boundPool.dispatch);
      if (mediaQueryPools.get(query) === boundPool) mediaQueryPools.delete(query);
    }
  };
};

export const readMediaQueryMatches = (query: string): boolean => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  const pool = mediaQueryPools.get(query);
  if (pool && pool.matchMediaFn === window.matchMedia) return Boolean(pool.media.matches);
  return Boolean(window.matchMedia(query)?.matches);
};

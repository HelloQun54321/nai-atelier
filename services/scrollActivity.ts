const SCROLL_IDLE_MS = 260;
const FAST_SCROLL_IDLE_MS = 160;
/** 超过约 2600px/s 才视为高速甩屏；中键匀速自动滚动与常规浏览保持 0 延迟预加载。 */
const FAST_SCROLL_VELOCITY_PX_PER_SEC = 2600;

let scrolling = false;
let fastScrolling = false;
let idleTimer: number | null = null;
let fastIdleTimer: number | null = null;
let initialized = false;
const listeners = new Set<(active: boolean) => void>();
const fastListeners = new Set<(active: boolean) => void>();
const lastScrollSample = new WeakMap<EventTarget, { top: number; time: number }>();

const setScrolling = (next: boolean) => {
  if (scrolling === next) return;
  scrolling = next;
  if (typeof document !== 'undefined') {
    if (next) document.documentElement.dataset.scrolling = 'true';
    else delete document.documentElement.dataset.scrolling;
  }
  listeners.forEach(listener => listener(next));
};

const setFastScrolling = (next: boolean) => {
  if (fastScrolling === next) return;
  fastScrolling = next;
  if (typeof document !== 'undefined') {
    if (next) document.documentElement.dataset.fastScrolling = 'true';
    else delete document.documentElement.dataset.fastScrolling;
  }
  fastListeners.forEach(listener => listener(next));
};

const readTargetScrollTop = (target: EventTarget | null): number | null => {
  if (!target) return null;
  if (target === document || target === window) {
    return typeof window !== 'undefined' ? window.scrollY : null;
  }
  if (typeof HTMLElement !== 'undefined' && target instanceof HTMLElement) {
    return target.scrollTop;
  }
  return null;
};

export const isDocumentScrolling = () =>
  typeof document !== 'undefined' && document.documentElement.dataset.scrolling === 'true';

export const isFastScrolling = () =>
  typeof document !== 'undefined' && document.documentElement.dataset.fastScrolling === 'true';

export const subscribeScrollActivity = (listener: (active: boolean) => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const subscribeFastScroll = (listener: (active: boolean) => void) => {
  fastListeners.add(listener);
  return () => { fastListeners.delete(listener); };
};

/** 滚动期间标记根元素状态并区分高速甩屏，停稳后恢复，供玻璃折射、后台预热与甩屏图片退避使用。 */
export const initScrollActivity = () => {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') return;
  initialized = true;
  const handleScroll = (event: Event) => {
    setScrolling(true);
    if (idleTimer !== null) window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      idleTimer = null;
      setScrolling(false);
      setFastScrolling(false);
    }, SCROLL_IDLE_MS);

    const target = event.target ?? window;
    const top = readTargetScrollTop(target);
    if (top === null) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = lastScrollSample.get(target);
    lastScrollSample.set(target, { top, time: now });
    if (!prev) return;
    const dt = now - prev.time;
    if (dt < 4 || dt > 300) return;
    const velocity = (Math.abs(top - prev.top) / dt) * 1000;
    if (velocity >= FAST_SCROLL_VELOCITY_PX_PER_SEC) {
      setFastScrolling(true);
      if (fastIdleTimer !== null) window.clearTimeout(fastIdleTimer);
      fastIdleTimer = window.setTimeout(() => {
        fastIdleTimer = null;
        setFastScrolling(false);
      }, FAST_SCROLL_IDLE_MS);
    }
  };
  window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
};

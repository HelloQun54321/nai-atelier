const SCROLL_IDLE_MS = 140;

let scrolling = false;
let idleTimer: number | null = null;
let initialized = false;
const listeners = new Set<(active: boolean) => void>();

const setScrolling = (next: boolean) => {
  if (scrolling === next) return;
  scrolling = next;
  if (typeof document !== 'undefined') {
    if (next) document.documentElement.dataset.scrolling = 'true';
    else delete document.documentElement.dataset.scrolling;
  }
  listeners.forEach(listener => listener(next));
};

export const isDocumentScrolling = () =>
  typeof document !== 'undefined' && document.documentElement.dataset.scrolling === 'true';

export const subscribeScrollActivity = (listener: (active: boolean) => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** 滚动期间标记根元素状态（零布局读取），停稳约 140ms 后恢复，供玻璃折射与后台预热退避。 */
export const initScrollActivity = () => {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') return;
  initialized = true;
  const handleScroll = () => {
    setScrolling(true);
    if (idleTimer !== null) window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      idleTimer = null;
      setScrolling(false);
    }, SCROLL_IDLE_MS);
  };
  window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
};

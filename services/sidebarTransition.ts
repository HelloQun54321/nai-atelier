type SidebarTransitionListener = (transitioning: boolean) => void;

const listeners = new Set<SidebarTransitionListener>();
let transitioning = false;
let fallbackTimer: number | null = null;

const syncDocumentFlag = (active: boolean) => {
  if (typeof document === 'undefined') return;
  if (active) document.documentElement.dataset.sidebarTransitioning = 'true';
  else delete document.documentElement.dataset.sidebarTransitioning;
};

const notifyListeners = () => {
  listeners.forEach(listener => listener(transitioning));
};

export const isSidebarTransitioning = () => transitioning;

export const subscribeSidebarTransition = (listener: SidebarTransitionListener) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** 侧栏折叠/展开 200ms 过渡期间标记暂停高开销重算，停稳后统一落位一次。 */
export const beginSidebarTransition = (fallbackMs = 260) => {
  if (typeof document !== 'undefined' && document.documentElement.dataset.motion === 'off') {
    endSidebarTransition();
    return;
  }
  if (fallbackTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(fallbackTimer);
    fallbackTimer = null;
  }
  const changed = !transitioning;
  transitioning = true;
  syncDocumentFlag(true);
  if (changed) notifyListeners();
  if (typeof window !== 'undefined') {
    fallbackTimer = window.setTimeout(() => {
      fallbackTimer = null;
      endSidebarTransition();
    }, fallbackMs);
  }
};

export const endSidebarTransition = () => {
  if (fallbackTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(fallbackTimer);
    fallbackTimer = null;
  }
  if (!transitioning) {
    syncDocumentFlag(false);
    return;
  }
  transitioning = false;
  syncDocumentFlag(false);
  notifyListeners();
};

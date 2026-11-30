import { useSyncExternalStore } from 'react';

export const EXTERNAL_NAVIGATE_AFTER_SAVE_KEY = 'nai_aitag_navigate_after_save';

const listeners = new Set<() => void>();
let fallbackValue = true;

const notifyListeners = () => {
  listeners.forEach(listener => listener());
};

/** 读取外站图库（AITag 与所长法典）共用的「保存后跳转」偏好，默认开启。 */
export const getNavigateAfterSave = (): boolean => {
  try {
    return localStorage.getItem(EXTERNAL_NAVIGATE_AFTER_SAVE_KEY) !== 'false';
  } catch {
    return fallbackValue;
  }
};

/** 更新外站图库共用的「保存后跳转」偏好，并立即同步到同一会话内保活的其他图库页。 */
export const setNavigateAfterSave = (next: boolean): void => {
  fallbackValue = next;
  try {
    localStorage.setItem(EXTERNAL_NAVIGATE_AFTER_SAVE_KEY, String(next));
  } catch {
    /* 存储不可用时保留当前选择。 */
  }
  notifyListeners();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === EXTERNAL_NAVIGATE_AFTER_SAVE_KEY || event.key === null) {
      notifyListeners();
    }
  });
}

export const useNavigateAfterSave = (): [boolean, (next: boolean) => void] => [
  useSyncExternalStore(subscribe, getNavigateAfterSave, () => true),
  setNavigateAfterSave,
];

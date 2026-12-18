import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/** 判断元素是否对用户可见：排除 hidden 属性 / aria-hidden / 计算样式为隐藏。
 *  不依赖 offsetParent / 尺寸（jsdom 中恒为空，且对 fixed 定位祖先也失真）。 */
const isExposed = (element: HTMLElement) => {
  if (element.hasAttribute('hidden')) return false;
  if (element.getAttribute('aria-hidden') === 'true') return false;
  const style = window.getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden';
};

const exposedModals = () => Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"]')).filter(dialog => {
  for (let node: HTMLElement | null = dialog; node; node = node.parentElement) {
    if (!isExposed(node)) return false;
  }
  return true;
});

/** 非模态面板（如电脑端停靠助手）只在没有其他可见模态窗口时处理键盘，不抢窗口的 Esc 与焦点循环。 */
export const hasExposedModalOutside = (root: HTMLElement | null) => exposedModals().some(dialog => !root?.contains(dialog));

/** 按遮罩层级与嵌套关系识别最上层窗口，避免确认框与父窗口同时处理键盘。 */
export const isTopmostModal = (root: HTMLElement | null) => {
  if (!root) return false;
  const dialogs = exposedModals();
  const layer = (dialog: HTMLElement) => {
    let z = 0;
    for (let node: HTMLElement | null = dialog; node; node = node.parentElement) {
      const value = Number(window.getComputedStyle(node).zIndex);
      const token = /(?:^|\s)z-\[(\d+)\]/.exec(node.className);
      z = Math.max(z, Number.isFinite(value) ? value : 0, Number(token?.[1] || 0));
    }
    return z;
  };
  const top = dialogs.reduce<HTMLElement | null>((current, dialog) => {
    if (!current || current.contains(dialog)) return dialog;
    if (dialog.contains(current)) return current;
    return layer(dialog) >= layer(current) ? dialog : current;
  }, null);
  return top === root;
};

/** 弹层内当前可聚焦元素（排除禁用 / aria-hidden / 不可见）。 */
const getFocusable = (root: HTMLElement | null) => {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(element => {
    for (let node: HTMLElement | null = element; node; node = node.parentElement) {
      if (!isExposed(node)) return false;
      if (node instanceof HTMLDetailsElement && !node.open && !node.querySelector('summary')?.contains(element)) return false;
      if (node === root) break;
    }
    return true;
  });
};

/**
 * 模态可访问性：打开时记住打开前的焦点元素并移入弹层，Tab/Shift+Tab 在弹层内循环，
 * 关闭后把焦点归还给触发元素。Esc 关闭仍由各组件既有的 window keydown 处理，
 * 不在本 hook 内重复绑定，避免与手势返回等路径双发。
 * 返回的 ref 应挂在弹层的内容容器（role="dialog" 节点）上。
 */
export interface UseModalA11yOptions {
  /** 无显式 autoFocus 时的初始焦点：'first' 移入首个控件（默认，适合确认框），'container' 停在弹层容器自身（避免点击打开浮层时给首个 select/input 亮蓝框）。 */
  initialFocus?: 'first' | 'container';
}

export const useModalA11y = <T extends HTMLElement = HTMLElement>(open: boolean, options?: UseModalA11yOptions) => {
  const initialFocus = options?.initialFocus ?? 'first';
  const dialogRef = useRef<T>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    // 记住触发元素：多数弹层由按钮打开，此时焦点就在该按钮上；
    // 打开前焦点在 body（例如经程序触发）则不强行归还。
    const active = document.activeElement;
    returnFocusRef.current = active instanceof HTMLElement && active !== document.body ? active : null;

    const dialog = dialogRef.current;
    if (dialog) {
      // 让弹层容器本身可聚焦（对话框卸载时移除该临时 tabindex 不必要——容器随 open 一并卸载）。
      if (!dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1');
      // 各弹层的 autoFocus 目标（取消钮/搜索框/名称输入）均位于首个可聚焦位置，
      // React 挂载时已聚焦，这里仅在无 autoFocus 时按需移入首个控件或停留在弹层容器。
      const autoFocused = dialog.querySelector<HTMLElement>('[autofocus]');
      if (!autoFocused) {
        if (initialFocus === 'container') {
          dialog.focus({ preventScroll: true });
        } else {
          const focusable = getFocusable(dialog);
          (focusable[0] ?? dialog)?.focus();
        }
      }
    }

    // Tab 圈禁：焦点在弹层外或到达首/末元素时折返。
    const handleTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.defaultPrevented || !isTopmostModal(dialogRef.current)) return;
      const root = dialogRef.current;
      if (!root) return;
      const focusable = getFocusable(root);
      if (focusable.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;
      if (event.shiftKey && (activeElement === first || activeElement === root || !root.contains(activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (activeElement === last || !root.contains(activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleTab);
    return () => {
      document.removeEventListener('keydown', handleTab);
      // 关闭后归还焦点；目标元素可能已卸载，仅当仍在文档中才聚焦。
      const target = returnFocusRef.current;
      returnFocusRef.current = null;
      if (target && target.isConnected && !(target instanceof HTMLButtonElement && target.disabled)) {
        target.focus({ preventScroll: true });
      }
    };
  }, [open, initialFocus]);

  return dialogRef;
};

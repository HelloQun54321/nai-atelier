import { RefObject, useLayoutEffect, useRef } from 'react';
import { findVirtualMasonryItemMetrics } from './ShortestColumnMasonry';

/**
 * 返回常驻列表时保留原视口；若目标卡片因排序变化离开视口（含已被虚拟化卸载），将其滚回可见区域。
 */
export const useRestoreListAnchor = (
  scrollRef: RefObject<HTMLElement | null>,
  targetId?: string,
  readyKey?: string | number,
  resetKey?: unknown,
) => {
  const restoredTargetRef = useRef<string | undefined>(undefined);
  const previousResetKey = useRef(resetKey);

  useLayoutEffect(() => {
    // 主动筛选压过旧返回目标，即使该目标此时尚未出现在结果里。
    if (!Object.is(previousResetKey.current, resetKey)) {
      previousResetKey.current = resetKey;
      restoredTargetRef.current = targetId;
    }
    if (!targetId) {
      restoredTargetRef.current = undefined;
      return;
    }
    if (restoredTargetRef.current === targetId) return;

    const root = scrollRef.current;
    if (!root) return;
    const style = getComputedStyle(root);
    const topInset = parseFloat(style.scrollPaddingTop) || 0;
    const bottomInset = parseFloat(style.scrollPaddingBottom) || 0;
    const target = Array.from(root.querySelectorAll<HTMLElement>('[data-return-item-id]'))
      .find(element => element.dataset.returnItemId === targetId);
    if (target) {
      const rootRect = root.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const isVisible = targetRect.bottom > rootRect.top + topInset && targetRect.top < rootRect.bottom - bottomInset;
      if (!isVisible) {
        const centeredTop = root.scrollTop + targetRect.top - rootRect.top
          - (rootRect.height + topInset - bottomInset - targetRect.height) / 2;
        root.scrollTop = Math.max(0, centeredTop);
      }
      restoredTargetRef.current = targetId;
      return;
    }

    // 虚拟瀑布流中离屏卡片尚未挂载时，直接用纯 JS 预估/实测坐标滚回视口。
    const virtual = findVirtualMasonryItemMetrics(root, targetId);
    if (!virtual || !(root.clientHeight > 0)) return;
    const visibleTop = root.scrollTop + topInset;
    const visibleBottom = root.scrollTop + root.clientHeight - bottomInset;
    const isVisible = virtual.top + virtual.height > visibleTop && virtual.top < visibleBottom;
    if (!isVisible) {
      const centeredTop = virtual.top - (root.clientHeight + topInset - bottomInset - virtual.height) / 2;
      root.scrollTop = Math.max(0, centeredTop);
    }
    restoredTargetRef.current = targetId;
  }, [readyKey, scrollRef, targetId, resetKey]);
};

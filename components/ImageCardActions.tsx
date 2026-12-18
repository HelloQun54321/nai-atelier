import React, { useLayoutEffect, useRef } from 'react';
import { useGalleryFrostedCaption } from '../services/appearancePreferences';
import { isSidebarTransitioning, subscribeSidebarTransition } from '../services/sidebarTransition';
import { observeResize, subscribeWindowEvent } from '../services/sharedObservers';

/** 先填满右列，再向左换列；窄图保留左侧操作，空间不足时只补足必需高度。 */
export function imageCardActionLayout({ width, height, count, buttonWidth, buttonHeight, gap, inset, bottom, leftWidth, leftBottom, singleColumn = false }: {
  width: number; height: number; count: number; buttonWidth: number; buttonHeight: number;
  gap: number; inset: number; bottom: number; leftWidth: number; leftBottom: number;
  singleColumn?: boolean;
}) {
  const stackBelowLeft = width - 2 * inset - leftWidth < buttonWidth;
  const top = stackBelowLeft ? Math.max(inset, leftBottom + gap) : inset;
  const columns = singleColumn ? 1 : Math.max(1, Math.floor((width - 2 * inset - (stackBelowLeft ? 0 : leftWidth) + gap) / (buttonWidth + gap)));
  const minRows = Math.ceil(count / columns);
  const rows = Math.min(count, Math.max(minRows, Math.floor((height - top - bottom - inset + gap) / (buttonHeight + gap))));
  const minHeight = Math.max(top + minRows * (buttonHeight + gap) - gap, leftBottom) + bottom + inset;
  return { rows, top, minHeight };
}

type ImageCardActionsProps = React.HTMLAttributes<HTMLDivElement> & { singleColumn?: boolean };

type LayoutMeasure = () => (() => void) | undefined;
const pendingLayouts = new Set<LayoutMeasure>();
const deferredSidebarLayouts = new Set<LayoutMeasure>();
let layoutFrame: number | null = null;
let sidebarUnsubscribe: (() => void) | null = null;

function flushScheduledLayouts() {
  if (layoutFrame !== null) return;
  layoutFrame = requestAnimationFrame(() => {
    layoutFrame = null;
    const batch = [...pendingLayouts];
    pendingLayouts.clear();
    const writes = batch.map(read => read());
    writes.forEach(write => write?.());
  });
}

// 整个图库缩放与批量挂载均先统一读尺寸再统一写样式，避免每张卡片强迫下一张同步回流；侧栏过渡期内延迟至停稳后一次性批量排布。
function scheduleLayout(measure: LayoutMeasure) {
  if (isSidebarTransitioning()) {
    deferredSidebarLayouts.add(measure);
    if (!sidebarUnsubscribe) {
      sidebarUnsubscribe = subscribeSidebarTransition(active => {
        if (active) return;
        sidebarUnsubscribe?.();
        sidebarUnsubscribe = null;
        if (!deferredSidebarLayouts.size) return;
        deferredSidebarLayouts.forEach(item => pendingLayouts.add(item));
        deferredSidebarLayouts.clear();
        flushScheduledLayouts();
      });
    }
    return;
  }
  pendingLayouts.add(measure);
  flushScheduledLayouts();
}

const sameElements = (a: readonly HTMLElement[], b: readonly HTMLElement[]): boolean => (
  a.length === b.length && a.every((element, index) => element === b[index])
);

export const ImageCardActions: React.FC<ImageCardActionsProps> = React.memo(({ children, className = '', singleColumn = false, ...props }) => {
  const ref = useRef<HTMLDivElement>(null);
  const frostedCaption = useGalleryFrostedCaption();
  const syncTargetsRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root?.parentElement) {
      syncTargetsRef.current = null;
      return;
    }
    const frame = root.closest<HTMLElement>('.mobile-gallery-frame')
      ?? root.parentElement.querySelector<HTMLElement>('.mobile-gallery-frame') ?? root.parentElement;
    const card = frame.closest<HTMLElement>('.gallery-image-card, .press-reveal-surface') ?? root.parentElement;
    let captions: HTMLElement[] = [], left: HTMLElement[] = [], navigation: HTMLElement[] = [], items: HTMLElement[] = [];
    let initialized = false;
    const originalMinHeight = frame.style.minHeight;
    const restoreFrame = () => {
      frame.style.minHeight = originalMinHeight;
      frame.style.removeProperty('--image-card-caption-height');
      frame.removeAttribute('data-image-action-frame');
    };
    const measure: LayoutMeasure = () => {
      if (!items.length) {
        return () => {
          restoreFrame();
          root.style.removeProperty('grid-template-rows');
          root.style.removeProperty('top');
        };
      }
      const bounds = frame.getBoundingClientRect();
      const buttonWidth = Math.max(0, ...items.map(item => item.offsetWidth));
      const buttonHeight = Math.max(0, ...items.map(item => item.offsetHeight));
      if (!bounds.width || !bounds.height || !buttonWidth || !buttonHeight) return;
      const style = getComputedStyle(root);
      const gap = parseFloat(style.rowGap) || 8;
      const inset = parseFloat(style.right) || 8;
      const captionHeight = Math.max(0, ...captions.map(caption => {
        const rect = caption.getBoundingClientRect();
        return rect.width && rect.top < bounds.bottom && rect.bottom > bounds.top
          ? Math.min(bounds.bottom, rect.bottom) - Math.max(bounds.top, rect.top) : 0;
      }));
      const navigationHeight = Math.max(0, ...navigation.map(item => item.offsetHeight));
      const leftRects = left.map(item => item.getBoundingClientRect()).filter(rect => rect.width && rect.height && rect.top < bounds.bottom && rect.bottom > bounds.top);
      const layout = imageCardActionLayout({ width: bounds.width, height: bounds.height, count: items.length,
        buttonWidth, buttonHeight, gap, inset, bottom: captionHeight + (navigationHeight ? navigationHeight + gap : 0),
        leftWidth: Math.max(0, ...leftRects.map(rect => rect.right - bounds.left + gap - inset)),
        leftBottom: Math.max(0, ...leftRects.map(rect => rect.bottom - bounds.top)), singleColumn,
      });
      const rows = `repeat(${layout.rows}, ${buttonHeight}px)`, top = `${layout.top}px`;
      const minHeight = originalMinHeight ? `max(${originalMinHeight}, ${Math.ceil(layout.minHeight)}px)` : `${Math.ceil(layout.minHeight)}px`;
      return () => {
        if (root.style.gridTemplateRows !== rows) root.style.gridTemplateRows = rows;
        if (root.style.top !== top) root.style.top = top;
        if (frame.style.minHeight !== minHeight) frame.style.minHeight = minHeight;
        if (frame.style.getPropertyValue('--image-card-caption-height') !== `${captionHeight}px`) frame.style.setProperty('--image-card-caption-height', `${captionHeight}px`);
        if (frame.getAttribute('data-image-action-frame') !== 'true') frame.setAttribute('data-image-action-frame', 'true');
      };
    };
    const schedule = () => scheduleLayout(measure);
    // 仅观察卡片 frame 尺寸变化（共享单例 ResizeObserver），移除每卡 MutationObserver 与逐按钮观察。
    // children 更新时只比对参与排布的 DOM 节点引用，JSX/选中态/忙图标变化不触发测量。
    const syncTargets = () => {
      const nextCaptions = [...card.querySelectorAll<HTMLElement>('.gallery-card-caption, [data-image-action-caption]')];
      const nextLeft = [...card.querySelectorAll<HTMLElement>(`[data-image-action-left]${frostedCaption ? ', .gallery-cover-source' : ''}`)];
      const nextNavigation = [...frame.querySelectorAll<HTMLElement>('.gallery-cover-navigation')];
      const nextItems = [...root.querySelectorAll<HTMLElement>('button, [data-image-action-item]')];
      const unchanged = initialized
        && sameElements(captions, nextCaptions)
        && sameElements(left, nextLeft)
        && sameElements(navigation, nextNavigation)
        && sameElements(items, nextItems);
      if (unchanged) return;
      initialized = true;
      captions = nextCaptions;
      left = nextLeft;
      navigation = nextNavigation;
      items = nextItems;
      scheduleLayout(measure);
    };
    syncTargetsRef.current = syncTargets;
    syncTargets();
    const unobserveFrame = observeResize(frame, schedule);
    const unsubscribeResize = subscribeWindowEvent('resize', schedule);
    return () => {
      if (syncTargetsRef.current === syncTargets) syncTargetsRef.current = null;
      unobserveFrame();
      unsubscribeResize();
      pendingLayouts.delete(measure);
      deferredSidebarLayouts.delete(measure);
      if (!pendingLayouts.size && layoutFrame !== null) { cancelAnimationFrame(layoutFrame); layoutFrame = null; }
      restoreFrame();
    };
  }, [frostedCaption, singleColumn]);
  useLayoutEffect(() => {
    syncTargetsRef.current?.();
  }, [children, frostedCaption, singleColumn]);
  return <div {...props} ref={ref} data-card-action="true" className={`image-card-actions absolute right-2 top-2 z-20 gap-2 ${className}`}>{children}</div>;
});

import { RefObject, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { appearanceScrollBehavior } from '../services/appearancePreferences';
import {
  findVirtualMasonryItemMetrics,
  getMasonryScrollDelta,
  isMasonryProgrammaticScroll,
  isMasonryWidthSyncPending,
  onceMasonryWidthSettled,
  setMasonryAnchorKey,
} from './ShortestColumnMasonry';

interface SelectionAnchor {
  id: string | number;
  /** null 表示居中；主动滚动或关闭详情后保留当前屏幕高度。 */
  offset: number | null;
  /** 用户接管滚动后记录卡片上一次文档坐标，仅补偿真实布局重排位移，绝不把中键自动滚动往回拽。 */
  cardPosition?: number;
}

/** 点击作品平滑居中，按作品身份补偿重排，避免侧栏展开后定位到另一张图。 */
export const useGallerySelectionAnchor = (
  rootRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLDivElement | null>,
  selectedId: string | number | null,
  active: boolean,
  enabled = true,
) => {
  const anchorRef = useRef<SelectionAnchor | null>(null);
  const previousRef = useRef({ selectedId: null as string | number | null, active: false, enabled: true });
  const closingRef = useRef(false);
  const suspendedRef = useRef(false);
  const adjustmentFrameRef = useRef<number | null>(null);
  const writtenScrollRef = useRef<number | null>(null);
  const smoothTargetRef = useRef<number | null>(null);
  const smoothCardPositionRef = useRef<number | null>(null);
  const smoothMasonryDeltaRef = useRef<number>(0);
  const pendingSelectionRef = useRef<SelectionAnchor | null>(null);
  const deferredWidthSyncUnsubRef = useRef<(() => void) | null>(null);
  const deferredSmoothFrameRef = useRef<number | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const cancelDeferredSmooth = () => {
    if (deferredSmoothFrameRef.current !== null) {
      cancelAnimationFrame(deferredSmoothFrameRef.current);
      deferredSmoothFrameRef.current = null;
    }
  };
  const stopSmoothScroll = () => {
    cancelDeferredSmooth();
    if (smoothTargetRef.current === null) return;
    smoothTargetRef.current = null;
    smoothCardPositionRef.current = null;
    smoothMasonryDeltaRef.current = 0;
    const root = rootRef.current;
    if (root && root.clientHeight > 0) root.scrollTo({ top: root.scrollTop, behavior: 'instant' });
  };

  const getCard = useCallback((id = anchorRef.current?.id) => {
    const root = rootRef.current;
    if (id === undefined || !root) return null;
    const cached = cardRef.current;
    if (cached?.dataset.galleryWorkId === String(id) && root.contains(cached)) return cached;
    // 同一作品的重排沿用节点；换作品、换列或删除后才重新查找。
    cardRef.current = Array.from(root.querySelectorAll<HTMLElement>('[data-gallery-work-id]'))
      .find(card => card.dataset.galleryWorkId === String(id)) ?? null;
    return cardRef.current;
  }, [rootRef]);
  const readOffset = useCallback((id = anchorRef.current?.id) => {
    const root = rootRef.current;
    if (!root || root.clientHeight === 0 || id === undefined) return null;
    const card = getCard(id);
    if (card) {
      const rect = card.getBoundingClientRect();
      if (rect.height === 0) return null;
      return rect.top + rect.height / 2 - root.getBoundingClientRect().top - root.clientTop;
    }
    const virtual = findVirtualMasonryItemMetrics(root, String(id));
    if (!virtual || !(virtual.height > 0)) return null;
    return virtual.top + virtual.height / 2 - root.scrollTop;
  }, [getCard, rootRef]);
  const prepareSelection = useCallback((id: string | number) => {
    if (!enabled) return;
    pendingSelectionRef.current = { id, offset: readOffset(id) };
    setMasonryAnchorKey(rootRef.current, String(id));
  }, [enabled, readOffset, rootRef]);
  const adjust = (smooth = false) => {
    const root = rootRef.current;
    const anchor = anchorRef.current;
    if (!enabled || !root || !anchor || suspendedRef.current || root.clientHeight === 0) return;
    const offset = readOffset();
    if (offset === null) return;
    const cardPosition = root.scrollTop + offset;
    const clamp = (top: number) => Math.max(0, Math.min(root.scrollHeight - root.clientHeight, top));
    // 用户已接管滚动位置（offset !== null 且非居中动画）：只补偿卡片自身的纯布局重排位移，
    // 绝不拿滞后的 offset 反算 scrollTop 把鼠标中键自动滚动往回拽。
    if (!smooth && smoothTargetRef.current === null && anchor.offset !== null && anchor.cardPosition !== undefined) {
      const layoutShift = cardPosition - anchor.cardPosition;
      if (Math.abs(layoutShift) <= 1) {
        anchor.offset = offset;
        return;
      }
      const compensatedTop = clamp(root.scrollTop + layoutShift);
      anchor.cardPosition = cardPosition;
      if (Math.abs(root.scrollTop - compensatedTop) > 1) {
        root.scrollTo({ top: compensatedTop, behavior: 'instant' });
        writtenScrollRef.current = root.scrollTop;
        anchor.offset = cardPosition - root.scrollTop;
      }
      return;
    }
    const style = getComputedStyle(root);
    const targetOffset = anchor.offset ?? (root.clientHeight + (parseFloat(style.scrollPaddingTop) || 0) - (parseFloat(style.scrollPaddingBottom) || 0)) / 2;
    const nextTop = clamp(cardPosition - targetOffset);
    const currentMasonryDelta = getMasonryScrollDelta(root);
    const alreadyCompensated = smoothCardPositionRef.current === null
      ? 0
      : currentMasonryDelta - smoothMasonryDeltaRef.current;
    const shift = smoothCardPositionRef.current === null
      ? 0
      : (cardPosition - smoothCardPositionRef.current) - alreadyCompensated;
    // 布局位移即时抵消，不能让正在进行的居中动画从挤压后的跳点重新滚回；
    // 若瀑布流已先一步按锚点投影过 scrollTop，必须扣除已补偿量避免二次累加位移。
    const shifted = smoothTargetRef.current !== null && Math.abs(shift) > 1;
    if (shifted) root.scrollTo({ top: clamp(root.scrollTop + shift), behavior: 'instant' });
    if (Math.abs(root.scrollTop - nextTop) > 1) {
      const animate = smooth || smoothTargetRef.current !== null;
      if (animate && !shifted && smoothTargetRef.current !== null && Math.abs(smoothTargetRef.current - nextTop) <= 1) return;
      smoothTargetRef.current = animate ? nextTop : null;
      smoothCardPositionRef.current = animate ? cardPosition : null;
      smoothMasonryDeltaRef.current = animate ? currentMasonryDelta : 0;
      root.scrollTo({ top: nextTop, behavior: animate ? 'smooth' : 'instant' });
      writtenScrollRef.current = animate ? nextTop : root.scrollTop;
    } else if (smoothTargetRef.current !== null) {
      smoothTargetRef.current = null;
      smoothCardPositionRef.current = null;
      smoothMasonryDeltaRef.current = 0;
      writtenScrollRef.current = root.scrollTop;
    }
  };

  useLayoutEffect(() => {
    const previous = previousRef.current;
    const smooth = enabled && active && selectedId !== null
      && ((previous.active && selectedId !== previous.selectedId) || !previous.enabled)
      && appearanceScrollBehavior() === 'smooth';
    const stateChanged = selectedId !== previous.selectedId || active !== previous.active || enabled !== previous.enabled;
    if (stateChanged) {
      stopSmoothScroll();
      if (selectedId !== null) {
        anchorRef.current = { id: selectedId, offset: null };
      } else if (!closingRef.current || !active || !previous.active) {
        anchorRef.current = null;
      }
      closingRef.current = false;
      suspendedRef.current = false;
      writtenScrollRef.current = null;
    }
    previousRef.current = { selectedId, active, enabled };
    const root = rootRef.current;
    setMasonryAnchorKey(root, enabled && anchorRef.current ? String(anchorRef.current.id) : null);

    deferredWidthSyncUnsubRef.current?.();
    deferredWidthSyncUnsubRef.current = null;
    cancelDeferredSmooth();

    const runSelectionLayout = (afterMasonryWidthSync: boolean) => {
      if (stateChanged) {
        const pending = pendingSelectionRef.current;
        const currentRoot = rootRef.current;
        if (active && currentRoot && pending && pending.id === selectedId && pending.offset !== null) {
          const offset = readOffset();
          if (offset !== null) {
            // 先恢复点击前的屏幕高度，再开始主动居中；手机隐藏列表时不写滚动。
            const top = Math.max(0, Math.min(currentRoot.scrollHeight - currentRoot.clientHeight, currentRoot.scrollTop + offset - pending.offset));
            if (Math.abs(currentRoot.scrollTop - top) > 1) currentRoot.scrollTo({ top, behavior: 'instant' });
            writtenScrollRef.current = currentRoot.scrollTop;
          }
        }
        pendingSelectionRef.current = null;
      }
      if (!enabled || !active) return;
      // 刚在同一帧内改写过 scrollTop + scrollHeight 时，Chromium 可能吞掉同微任务里的 smooth 动画；
      // 仅对 smooth 居中延后一帧（16ms）启动，即时保位/关窗锁定仍同步在绘制前完成。
      if (afterMasonryWidthSync && smooth) {
        deferredSmoothFrameRef.current = requestAnimationFrame(() => {
          deferredSmoothFrameRef.current = null;
          adjust(true);
        });
        return;
      }
      adjust(smooth);
    };

    // 若瀑布流正在同一帧绘制前同步投影新宽度，等它写入最终 paddingTop 与 scrollTop 后再立即启动居中/保位，
    // 全程仍在同一帧绘制前完成，杜绝拿旧宽度坐标先滚一下又被改写打断的诡异抖动。
    if (enabled && active && root && isMasonryWidthSyncPending(root)) {
      deferredWidthSyncUnsubRef.current = onceMasonryWidthSettled(root, () => {
        deferredWidthSyncUnsubRef.current = null;
        runSelectionLayout(true);
      });
      return;
    }
    runSelectionLayout(false);
  });

  const hasAnchor = enabled && (selectedId !== null || anchorRef.current !== null);

  useEffect(() => {
    const root = rootRef.current;
    const content = contentRef.current;
    // 未选中作品且无待保持的关闭锚点时，不挂载全列表子树 MutationObserver 与 ResizeObserver。
    if (!enabled || !active || !hasAnchor || !root || !content) return;
    const previousOverflowAnchor = root.style.overflowAnchor;
    root.style.overflowAnchor = 'none';
    let inputFrame: number | null = null;
    let observedCard: HTMLElement | null = null;
    const cancelAdjustmentFrame = () => {
      if (adjustmentFrameRef.current !== null) {
        cancelAnimationFrame(adjustmentFrameRef.current);
        adjustmentFrameRef.current = null;
      }
    };
    const resize = new ResizeObserver(() => {
      if (!anchorRef.current) return;
      // 尺寸回调发生在绘制前，立即补偿；瀑布流随后重建由 DOM 观察补偿。
      adjust();
      schedule();
    });
    const observeCard = () => {
      const card = getCard() ?? null;
      if (observedCard === card) return;
      if (observedCard) resize.unobserve(observedCard);
      observedCard = card;
      if (card) resize.observe(card);
    };
    const schedule = () => {
      if (!anchorRef.current || adjustmentFrameRef.current !== null) return;
      adjustmentFrameRef.current = requestAnimationFrame(() => {
        adjustmentFrameRef.current = null;
        if (!anchorRef.current) return;
        observeCard();
        adjust();
      });
    };
    const mutation = new MutationObserver(records => {
      if (!anchorRef.current) return;
      if (records.some(record => record.type === 'childList' || !(record.target instanceof Element) || !record.target.closest('[data-card-action]'))) schedule();
    });
    resize.observe(root);
    resize.observe(content);
    observeCard();
    mutation.observe(content, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });

    // 滚轮、触摸、滚动条和键盘滚动优先于自动定位，异步加载不能拉回用户。
    const onIntent = (event: Event) => {
      if (event instanceof KeyboardEvent && (!['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)
        || (event.target instanceof Element && event.target.closest('input, textarea, select, button, [role="button"]')))) return;
      if (!anchorRef.current) return;
      stopSmoothScroll();
      suspendedRef.current = true;
      writtenScrollRef.current = null;
      cancelAdjustmentFrame();
      if (inputFrame !== null) cancelAnimationFrame(inputFrame);
      inputFrame = requestAnimationFrame(() => {
        inputFrame = null;
        suspendedRef.current = false;
      });
    };
    root.addEventListener('wheel', onIntent, { passive: true });
    root.addEventListener('touchstart', onIntent, { passive: true });
    root.addEventListener('pointerdown', onIntent, { passive: true });
    root.addEventListener('keydown', onIntent);
    schedule();
    return () => {
      stopSmoothScroll();
      root.style.overflowAnchor = previousOverflowAnchor;
      resize.disconnect();
      mutation.disconnect();
      cancelAdjustmentFrame();
      if (inputFrame !== null) cancelAnimationFrame(inputFrame);
      deferredWidthSyncUnsubRef.current?.();
      deferredWidthSyncUnsubRef.current = null;
      cancelDeferredSmooth();
      suspendedRef.current = false;
      root.removeEventListener('wheel', onIntent);
      root.removeEventListener('touchstart', onIntent);
      root.removeEventListener('pointerdown', onIntent);
      root.removeEventListener('keydown', onIntent);
    };
    // 观察器读取 ref 中的最新锚点，仅在锚点激活期间挂载，不随图片与收藏状态重建。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, enabled, hasAnchor, rootRef, contentRef]);

  return {
    // 关闭详情后的重排也交给作品锚点，避免像素恢复定时器与它争抢滚动。
    hasAnchor,
    prepareSelection,
    preserveOnClose: () => {
      if (!enabled) return;
      stopSmoothScroll();
      const offset = readOffset();
      if (anchorRef.current && offset !== null) {
        anchorRef.current.offset = offset;
        anchorRef.current.cardPosition = undefined;
      }
      if (anchorRef.current) setMasonryAnchorKey(rootRef.current, String(anchorRef.current.id));
      closingRef.current = true;
    },
    clearAnchor: () => {
      stopSmoothScroll();
      deferredWidthSyncUnsubRef.current?.();
      deferredWidthSyncUnsubRef.current = null;
      anchorRef.current = null;
      pendingSelectionRef.current = null;
      closingRef.current = false;
      setMasonryAnchorKey(rootRef.current, null);
    },
    onScroll: () => {
      const root = rootRef.current;
      if (!enabled || !active || !root || root.clientHeight === 0 || !anchorRef.current) return;
      // 原生平滑滚动的中间帧不改变居中目标，手动输入会先停止动画。
      if (smoothTargetRef.current !== null) {
        if (Math.abs(root.scrollTop - smoothTargetRef.current) <= 1) {
          smoothTargetRef.current = null;
          smoothCardPositionRef.current = null;
          writtenScrollRef.current = root.scrollTop;
        }
        return;
      }
      if (writtenScrollRef.current !== null && Math.abs(root.scrollTop - writtenScrollRef.current) <= 1) return;
      // 虚拟瀑布流因宽度变化或少量删项同步投影的 scrollTop 属于内部坐标换算，不能当作用户手滚而抹掉锚点。
      if (isMasonryProgrammaticScroll(root, root.scrollTop)) {
        writtenScrollRef.current = root.scrollTop;
        return;
      }
      // 收到用户真实滚动（含鼠标中键自动滚动）：取消排队补偿并记录当前文档坐标，仅补偿后续真实布局重排，绝不往回拽。
      if (adjustmentFrameRef.current !== null) {
        cancelAnimationFrame(adjustmentFrameRef.current);
        adjustmentFrameRef.current = null;
      }
      if (selectedId === null) {
        anchorRef.current = null;
        setMasonryAnchorKey(root, null);
      } else {
        const offset = readOffset();
        if (offset !== null) {
          anchorRef.current.offset = offset;
          anchorRef.current.cardPosition = root.scrollTop + offset;
        }
      }
    },
  };
};

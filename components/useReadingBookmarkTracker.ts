import { RefObject, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  ReadingBookmarkDraft,
  ReadingBookmarkScope,
  saveAutoReadingBookmark,
} from '../services/readingBookmarks';
import { findVirtualMasonryItemMetrics } from './ShortestColumnMasonry';

const AUTO_TRACK_DEBOUNCE_MS = 380;
const AUTO_TRACK_MIN_SCROLL_TOP = 48;
const HIGHLIGHT_CLASS = 'reading-bookmark-highlight';
const HIGHLIGHT_DURATION_MS = 1800;

const highlightTimers = new WeakMap<HTMLElement, number>();

/** 给刚跳回的目标卡片施加短时高亮脉冲，便于视线立刻锁定。 */
export const pulseBookmarkTarget = (element: HTMLElement | null): void => {
  if (!element) return;
  const previous = highlightTimers.get(element);
  if (previous) window.clearTimeout(previous);
  element.classList.remove(HIGHLIGHT_CLASS);
  // 触发重排确保重复点击同一书签也能重新播放一次提示脉冲。
  void element.offsetWidth;
  element.classList.add(HIGHLIGHT_CLASS);
  const timer = window.setTimeout(() => {
    element.classList.remove(HIGHLIGHT_CLASS);
    highlightTimers.delete(element);
  }, HIGHLIGHT_DURATION_MS);
  highlightTimers.set(element, timer);
};

/**
 * 扫描滚动容器内最靠近视口顶部的可见卡片锚点 ID。
 * 忽略已完全滚出视口上方或尚未进入视口的卡片。
 */
export const findTopVisibleAnchorId = (
  root: HTMLElement | null,
  selector: string,
  readId: (element: HTMLElement) => string | undefined,
): string | null => {
  if (!root) return null;
  const rootRect = root.getBoundingClientRect();
  if (rootRect.height <= 0) return null;
  const style = getComputedStyle(root);
  const topInset = parseFloat(style.scrollPaddingTop) || 0;
  const visibleTop = rootRect.top + topInset;
  const visibleBottom = rootRect.bottom;
  const nodes = root.querySelectorAll<HTMLElement>(selector);
  let bestId: string | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const id = readId(node);
    if (!id) continue;
    const rect = node.getBoundingClientRect();
    if (rect.height <= 0 || rect.width <= 0) continue;
    if (rect.bottom <= visibleTop + 16 || rect.top >= visibleBottom) continue;
    // 优先取顶部刚好进入或紧贴视口顶缘的卡片
    const distance = Math.abs(rect.top - visibleTop);
    if (distance < bestScore) {
      bestScore = distance;
      bestId = id;
    }
  }
  return bestId;
};

/**
 * 将目标卡片滚动到容器视口中上部并触发短时高亮。
 * 支持普通 DOM 卡片与虚拟瀑布流（ShortestColumnMasonry）离屏卡片坐标直达。
 */
export const scrollToBookmarkAnchor = (
  root: HTMLElement | null,
  anchorId: string,
  selector: string,
  readId: (element: HTMLElement) => string | undefined,
): boolean => {
  if (!root || !anchorId) return false;
  const style = getComputedStyle(root);
  const topInset = parseFloat(style.scrollPaddingTop) || 0;
  const bottomInset = parseFloat(style.scrollPaddingBottom) || 0;

  const findDomTarget = () =>
    Array.from(root.querySelectorAll<HTMLElement>(selector)).find(node => readId(node) === anchorId) || null;

  const centerDomTarget = (target: HTMLElement) => {
    const rootRect = root.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const centeredTop = root.scrollTop + targetRect.top - rootRect.top
      - Math.max(24, (rootRect.height + topInset - bottomInset - targetRect.height) * 0.35);
    root.scrollTop = Math.max(0, centeredTop);
    pulseBookmarkTarget(target);
  };

  const direct = findDomTarget();
  if (direct) {
    centerDomTarget(direct);
    return true;
  }

  const virtual = findVirtualMasonryItemMetrics(root, anchorId);
  if (!virtual || !(root.clientHeight > 0)) return false;
  const centeredTop = virtual.top - Math.max(24, (root.clientHeight + topInset - bottomInset - virtual.height) * 0.35);
  root.scrollTop = Math.max(0, centeredTop);

  // 虚拟瀑布流滚到位后，等一到两帧待卡片挂载 DOM 再微调位置并高亮。
  window.requestAnimationFrame(() => {
    const mounted = findDomTarget();
    if (mounted) {
      centerDomTarget(mounted);
      return;
    }
    window.requestAnimationFrame(() => {
      const mountedLater = findDomTarget();
      if (mountedLater) centerDomTarget(mountedLater);
    });
  });
  return true;
};

/**
 * 带短时帧级重试的书签定位：处理刷新或切换筛选后虚拟瀑布流尚在测量列高的极短窗口。
 * 返回取消函数，供 React effect 清理调用。
 */
export const scrollToBookmarkAnchorWithRetry = (
  getRoot: () => HTMLElement | null,
  anchorId: string,
  selector: string,
  readId: (element: HTMLElement) => string | undefined,
  maxAttempts = 16,
): (() => void) => {
  let cancelled = false;
  let frame = 0;
  let attempts = 0;

  const attempt = () => {
    if (cancelled) return;
    attempts += 1;
    const ok = scrollToBookmarkAnchor(getRoot(), anchorId, selector, readId);
    if (ok || attempts >= maxAttempts) return;
    frame = window.requestAnimationFrame(attempt);
  };

  frame = window.requestAnimationFrame(attempt);
  return () => {
    cancelled = true;
    if (frame) window.cancelAnimationFrame(frame);
  };
};

interface UseReadingBookmarkTrackerOptions<TState> {
  scope: ReadingBookmarkScope;
  scrollRef: RefObject<HTMLElement | null>;
  selector: string;
  readId: (element: HTMLElement) => string | undefined;
  resolveDraft: (anchorId: string) => ReadingBookmarkDraft<TState> | null;
  enabled?: boolean;
  /** 如生成历史第 2 页以上，即使页内 scrollTop=0 也允许记下页首卡片作为「上次看到」。 */
  allowAtTop?: boolean;
}

/**
 * 统一的阅读位置采集 Hook：
 * - 滚动停稳后静默记录「上次看到」（不会在 scrollTop=0 初始加载时覆盖旧记录）；
 * - 提供 `captureCurrentDraft()` 给顶栏「在此插书签」按钮直接取用当前视口顶部卡片；
 * - 提供 `suppressAutoTrack(ms)` 避免刚跳转书签时误覆写；
 * - 提供 `recordExplicitAnchor(anchorId)` 给用户点开某张卡片查看详情时顺手更新「上次看到」。
 */
export const useReadingBookmarkTracker = <TState = Record<string, unknown>>({
  scope,
  scrollRef,
  selector,
  readId,
  resolveDraft,
  enabled = true,
  allowAtTop = false,
}: UseReadingBookmarkTrackerOptions<TState>) => {
  const timerRef = useRef<number | null>(null);
  const jumpCancelRef = useRef<(() => void) | null>(null);
  const suppressUntilRef = useRef(0);
  const resolveRef = useRef(resolveDraft);
  resolveRef.current = resolveDraft;
  const readIdRef = useRef(readId);
  readIdRef.current = readId;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const allowAtTopRef = useRef(allowAtTop);
  allowAtTopRef.current = allowAtTop;

  const suppressAutoTrack = useCallback((durationMs = 900) => {
    suppressUntilRef.current = Date.now() + durationMs;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleJumpScroll = useCallback((anchorId: string) => {
    jumpCancelRef.current?.();
    jumpCancelRef.current = scrollToBookmarkAnchorWithRetry(
      () => scrollRef.current,
      anchorId,
      selector,
      el => readIdRef.current(el),
    );
  }, [scrollRef, selector]);

  const captureCurrentDraft = useCallback((): ReadingBookmarkDraft<TState> | null => {
    const anchorId = findTopVisibleAnchorId(scrollRef.current, selector, readIdRef.current);
    if (!anchorId) return null;
    return resolveRef.current(anchorId);
  }, [scrollRef, selector]);

  const recordExplicitAnchor = useCallback((anchorId: string) => {
    if (!enabledRef.current || !anchorId) return;
    const draft = resolveRef.current(anchorId);
    if (draft) saveAutoReadingBookmark(scope, draft);
  }, [scope]);

  const onScrollTrack = useCallback(() => {
    if (!enabledRef.current) return;
    if (Date.now() < suppressUntilRef.current) return;
    const root = scrollRef.current;
    if (!root) return;
    if (!allowAtTopRef.current && root.scrollTop < AUTO_TRACK_MIN_SCROLL_TOP) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (!enabledRef.current || Date.now() < suppressUntilRef.current) return;
      const currentRoot = scrollRef.current;
      if (!currentRoot) return;
      if (!allowAtTopRef.current && currentRoot.scrollTop < AUTO_TRACK_MIN_SCROLL_TOP) return;
      const anchorId = findTopVisibleAnchorId(currentRoot, selector, readIdRef.current);
      if (!anchorId) return;
      const draft = resolveRef.current(anchorId);
      if (draft) saveAutoReadingBookmark(scope, draft);
    }, AUTO_TRACK_DEBOUNCE_MS);
  }, [scope, scrollRef, selector]);

  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    jumpCancelRef.current?.();
    jumpCancelRef.current = null;
  }, []);

  return useMemo(() => ({
    onScrollTrack,
    captureCurrentDraft,
    recordExplicitAnchor,
    suppressAutoTrack,
    scheduleJumpScroll,
  }), [onScrollTrack, captureCurrentDraft, recordExplicitAnchor, suppressAutoTrack, scheduleJumpScroll]);
};

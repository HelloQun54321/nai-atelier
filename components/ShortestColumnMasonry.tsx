import { Fragment, ReactNode, RefObject, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { isSidebarTransitioning, subscribeSidebarTransition } from '../services/sidebarTransition';
import { findScrollRootFast, observeResize, subscribeWindowEvent } from '../services/sharedObservers';
import { ImageActivityContext } from './SmartImage';

/**
 * 通用“最短列分配”虚拟窗口瀑布流（风格串/自定义角色、生成历史、图库共用）。
 *
 * 布局保持 requestedColumns 条固定宽度轨道；只渲染 min(requestedColumns, items.length)
 * 个非空列。长列表或离屏分组启用列内 paddingTop/paddingBottom 虚拟窗口，仅挂载视口及
 * 上下缓冲区的卡片节点，保持完整列高、列尾哨兵位置及零视觉差异。
 */

/**
 * 解析“偏好 + 当前视口 → 请求列数”，与 index.css 中 `.mobile-gallery` 的断点保持一致：
 *
 * 默认/手机：2；>= 768px：4；>= 1280px：5；>= 1600px：6。
 * 移动端设置（columns: 'auto' | 1 | 2 | 3）只在 < 768px 生效；
 * 桌面端设置（desktopColumns: 'auto' | 1-7）为明确数值时优先，auto 时用断点默认值。
 * 600-767px 横屏且移动端为 auto 时按 CSS 规则为 3 列。
 */
export const resolveMasonryColumnCount = (
  preferences: MobileImageDisplayPreferences,
  viewportWidth: number,
  isLandscape: boolean,
  desktopOverride?: number,
): number => {
  const { columns, desktopColumns } = preferences;
  if (viewportWidth < 768) {
    if (columns === 'auto') {
      return viewportWidth >= 600 && isLandscape ? 3 : 2;
    }
    return columns;
  }
  if (desktopColumns !== 'auto') return desktopColumns;
  if (desktopOverride !== undefined) return desktopOverride;
  if (viewportWidth < 1280) return 4;
  if (viewportWidth < 1600) return 5;
  return 6;
};

const DESKTOP_MIN_CARD_WIDTH = 200;
const DEFAULT_MIN_CARD_WIDTH = 180;
const VIRTUALIZE_MIN_ITEMS = 48;
const MIN_OVERSCAN_PX = 900;

/** 自动列数按图库宽度约束；详情分栏可临时限制明确列数，不改用户偏好或手机列数。
 *  `freezeContainerWidth` 在详情分栏打开时冻结容器宽度采样：并排详情会挤窄列表，
 *  不冻结就会 5 列→4 列→5 列地重排两次；窗口 resize 仍按视口断点正常收敛。 */
export const useMasonryColumnCount = (preferences: MobileImageDisplayPreferences, desktopOverride?: number, containerRef?: RefObject<HTMLElement | null>, minimumCardWidth = DEFAULT_MIN_CARD_WIDTH, fitExplicitColumns = false, freezeContainerWidth = false): number => {
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === 'undefined' ? 0 : window.innerWidth,
    height: typeof window === 'undefined' ? 0 : window.innerHeight,
  }));
  useEffect(() => subscribeWindowEvent('resize', () => {
    setViewport(previous => (previous.width === window.innerWidth && previous.height === window.innerHeight ? previous : { width: window.innerWidth, height: window.innerHeight }));
  }), []);
  const requested = resolveMasonryColumnCount(preferences, viewport.width, viewport.width > viewport.height, desktopOverride);
  // 电脑端（含明确列数）都按实际内容宽度兜底；详情临时指定列数时不参与。
  const desktop = viewport.width >= 768 && desktopOverride === undefined;
  const floor = preferences.desktopColumns === 'auto' || fitExplicitColumns ? minimumCardWidth : DESKTOP_MIN_CARD_WIDTH;
  // 弹窗／预览自行指定了卡片宽度或开启拟合时，已经按自己的容器排过版，仍以显式列数优先；
  // 主图库沿用默认卡宽时才做窄窗兜底，避免向右操作列撑高图片框。
  const clampNarrow = preferences.desktopColumns === 'auto' || fitExplicitColumns || minimumCardWidth === DEFAULT_MIN_CARD_WIDTH;
  const latestWidthRef = useRef(0);
  const [clamped, setClamped] = useState<{ requested: number; floor: number; columns: number } | null>(null);
  const clampedRef = useRef(clamped);
  clampedRef.current = clamped;
  useEffect(() => {
    const element = containerRef?.current;
    if (!desktop || !clampNarrow || !element || freezeContainerWidth || typeof ResizeObserver === 'undefined') return;
    let deferred = false;
    const applyWidth = (width: number) => {
      // 隐藏的零宽度不改变列数；图片为主的工作区可沿用同一布局并要求更大的预览。
      if (!(width > 0)) return;
      latestWidthRef.current = width;
      // 侧栏 200ms 过渡期间冻结列数重算，避免半途跨阈值引发全页搬列重挂载。
      if (isSidebarTransitioning()) {
        deferred = true;
        return;
      }
      const nextColumns = Math.min(requested, Math.max(1, Math.floor((width + 12) / (floor + 12))));
      const previous = clampedRef.current;
      // 仅在最终列数实际变化时调用 setState，避免函数式更新仍触发一次无意义的组件重渲染。
      if (previous && previous.requested === requested && previous.floor === floor && previous.columns === nextColumns) return;
      const next = { requested, floor, columns: nextColumns };
      clampedRef.current = next;
      setClamped(next);
    };
    const observer = new ResizeObserver(entries => {
      applyWidth(entries[0]?.contentRect.width ?? 0);
    });
    observer.observe(element);
    const unsubscribe = subscribeSidebarTransition(active => {
      if (!active && deferred) {
        deferred = false;
        applyWidth(latestWidthRef.current);
      }
    });
    return () => {
      observer.disconnect();
      unsubscribe();
    };
  }, [containerRef, desktop, clampNarrow, freezeContainerWidth, requested, floor]);
  if (!desktop || !clampNarrow) return requested;
  if (clamped && clamped.requested === requested && clamped.floor === floor) return clamped.columns;
  if (latestWidthRef.current > 0) return Math.min(requested, Math.max(1, Math.floor((latestWidthRef.current + 12) / (floor + 12))));
  return requested;
};

/**
 * 按最短列分配卡片。保持 items 原有顺序，逐张放入当前预计高度最小的列；
 * 高度相同时取索引最小的列，保证最初的 N 张卡片自然从左到右各占一列。
 * 返回 usedColumns = min(columnCount, items.length) 个非空列（不生成空列）；
 * 网格轨道数与列宽由调用方按 requestedColumns 决定。
 */
export const computeShortestColumnAssignment = <T,>(
  items: readonly T[],
  columnCount: number,
  estimateHeight: (item: T, columnWidth: number) => number,
  columnWidth: number,
  /** 保留集合内的卡片保持原列，其余卡片按最短列分配。 */
  placement?: { previous: ReadonlyMap<string, number>; next: Map<string, number>; key: (item: T) => string; measuredHeights?: readonly number[] },
  gap = 0,
): T[][] => {
  const count = Math.max(0, Math.min(columnCount, items.length));
  const columns: T[][] = Array.from({ length: count }, () => []);
  if (count === 0) return columns;
  const heights = placement?.measuredHeights ? placement.measuredHeights.map(height => height + gap) : new Array<number>(count).fill(0);
  for (const item of items) {
    let target = 0;
    for (let i = 1; i < count; i += 1) {
      if (heights[i] < heights[target]) target = i;
    }
    const retained = placement?.previous.get(placement.key(item));
    if (placement) {
      if (retained !== undefined && retained < count) target = retained;
      placement.next.set(placement.key(item), target);
    }
    columns[target].push(item);
    // 实测高度已包含旧卡片及其间距，只有新增卡片才继续累计。
    if (retained === undefined || !placement?.measuredHeights) heights[target] += estimateHeight(item, columnWidth) + gap;
  }
  return columns;
};

interface ColumnMetrics {
  tops: number[];
  bottoms: number[];
  heights: number[];
  totalHeight: number;
}

interface ColumnSlice {
  start: number;
  end: number;
  padTop: number;
  padBottom: number;
  emptyHeight: number;
}

type VirtualItemLookup = (key: string) => { top: number; height: number } | null;
const virtualItemRegistry = new WeakMap<HTMLElement, Set<VirtualItemLookup>>();

/** 供返回锚点与作品选中定位查询离屏虚拟卡片在滚动容器内的坐标。 */
export const findVirtualMasonryItemMetrics = (
  root: HTMLElement | null,
  key: string,
): { top: number; height: number } | null => {
  if (!root || !key) return null;
  const lookups = virtualItemRegistry.get(root);
  if (!lookups) return null;
  for (const lookup of lookups) {
    const found = lookup(key);
    if (found) return found;
  }
  return null;
};

interface ShortestColumnMasonryProps<T> {
  /** 已排好序的展示数据，布局层不重新筛选或排序。 */
  items: readonly T[];
  /** 请求列数（用户设置/窗口断点解析结果）：决定网格轨道数与列宽，不随卡片数量变化。 */
  columns: number;
  getItemKey: (item: T) => string;
  /** 卡片预计高度（px）。columnWidth 为当前列实际宽度。 */
  estimateItemHeight: (item: T, columnWidth: number) => number;
  renderItem: (item: T) => ReactNode;
  className?: string;
  /** 列间距与卡片间距，默认 12px（与 .75rem 一致）。 */
  gap?: number;
  /** 默认保留已浏览卡片所属列，尺寸返回只整理视口下方尚未浏览的尾部。 */
  stableColumns?: boolean;
  /** 主动改变查询条件时，即使结果恰好沿用旧前缀，也按新集合分列。 */
  resetKey?: unknown;
  /** 默认开启视口窗口虚拟化；可在特定静态场景显式关闭。 */
  virtualize?: boolean;
}

const masonryScrollRoot = (element: HTMLElement | null) => findScrollRootFast(element);

const readContainerOffsetTop = (container: HTMLElement, root: HTMLElement): number => {
  const rootRect = root.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  // 真实浏览器中以视口坐标差 + scrollTop 精确覆盖多日期分组与内边距；jsdom 未 mock 几何时回退 offsetTop 链。
  if (rootRect.height > 0 && (containerRect.height > 0 || containerRect.top !== 0 || rootRect.top !== 0)) {
    return containerRect.top - rootRect.top + root.scrollTop;
  }
  let offset = 0;
  let node: HTMLElement | null = container;
  while (node && node !== root) {
    offset += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return offset;
};

const computeColumnSlice = (metrics: ColumnMetrics, winTop: number, winBottom: number): ColumnSlice => {
  const length = metrics.tops.length;
  if (length === 0) return { start: 0, end: -1, padTop: 0, padBottom: 0, emptyHeight: 0 };
  // 二分找第一个 bottoms[i] >= winTop
  let low = 0, high = length - 1, start = length;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (metrics.bottoms[mid] >= winTop) { start = mid; high = mid - 1; }
    else low = mid + 1;
  }
  if (start >= length) return { start: 0, end: -1, padTop: 0, padBottom: 0, emptyHeight: metrics.totalHeight };
  // 二分找最后一个 tops[i] <= winBottom
  low = start; high = length - 1;
  let end = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (metrics.tops[mid] <= winBottom) { end = mid; low = mid + 1; }
    else high = mid - 1;
  }
  if (end < start) return { start: 0, end: -1, padTop: 0, padBottom: 0, emptyHeight: metrics.totalHeight };
  return {
    start,
    end,
    padTop: metrics.tops[start],
    padBottom: Math.max(0, metrics.totalHeight - metrics.bottoms[end]),
    emptyHeight: 0,
  };
};

const computeSlicesForViewport = (
  metrics: readonly ColumnMetrics[],
  scrollTop: number,
  viewportHeight: number,
  containerOffsetTop: number,
  totalItems: number,
  virtualizeEnabled: boolean,
): ColumnSlice[] | null => {
  if (!virtualizeEnabled || viewportHeight <= 0 || metrics.length === 0) return null;
  let maxColHeight = 0;
  for (const column of metrics) if (column.totalHeight > maxColHeight) maxColHeight = column.totalHeight;
  const overscan = Math.max(viewportHeight, MIN_OVERSCAN_PX);
  const relTop = scrollTop - containerOffsetTop;
  const winTop = relTop - overscan;
  const winBottom = relTop + viewportHeight + overscan;
  const containerOffscreen = maxColHeight < winTop || 0 > winBottom;
  // 视口内的小列表直接全量挂载；长列表或滚出视口的分组（如生成历史旧日期段）启用虚拟窗口。
  if (totalItems <= VIRTUALIZE_MIN_ITEMS && !containerOffscreen) return null;
  return metrics.map(column => computeColumnSlice(column, winTop, winBottom));
};

const sameColumnSlices = (a: readonly ColumnSlice[] | null, b: readonly ColumnSlice[] | null): boolean => {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].start !== b[i].start || a[i].end !== b[i].end) return false;
    if ((a[i].emptyHeight > 0) !== (b[i].emptyHeight > 0)) return false;
  }
  return true;
};

/** 判断 candidate 是否为 reference 的子序列：允许删项，不允许新增或换序。 */
const isKeySubsequence = (candidate: readonly string[], reference: readonly string[]) => {
  let cursor = 0;
  for (const key of candidate) {
    while (cursor < reference.length && reference[cursor] !== key) cursor += 1;
    if (cursor === reference.length) return false;
    cursor += 1;
  }
  return true;
};

/** 纯 JS 视口计算：虚拟窗口开启时直接基于各列前缀高度二分定位已浏览末尾，零 DOM 强制回流。 */
const computeVirtualViewport = <T,>(
  layout: readonly (readonly T[])[],
  metrics: readonly ColumnMetrics[],
  key: (item: T) => string,
  indices: ReadonlyMap<string, number>,
  scrollTop: number,
  viewportHeight: number,
  containerOffsetTop: number,
) => {
  if (!(viewportHeight > 0) || layout.length !== metrics.length) return;
  const relBottom = scrollTop + viewportHeight - containerOffsetTop;
  let viewedThrough = -1;
  for (let column = 0; column < layout.length; column += 1) {
    const tops = metrics[column].tops;
    const length = tops.length;
    let low = 0, high = length - 1, last = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (tops[mid] <= relBottom) { last = mid; low = mid + 1; }
      else high = mid - 1;
    }
    if (last >= 0) viewedThrough = Math.max(viewedThrough, indices.get(key(layout[column][last])) ?? -1);
  }
  const topOffset = containerOffsetTop - scrollTop;
  return { viewedThrough, bottom: viewportHeight, tops: metrics.map(() => topOffset) };
};

/** 只识别一项一个根节点的可见列表；隐藏或几何未知时保留旧分列。 */
const readMasonryViewport = <T,>(element: HTMLElement | null, layout: readonly (readonly T[])[], key: (item: T) => string, indices: ReadonlyMap<string, number>, root = masonryScrollRoot(element)) => {
  if (!element || element.getBoundingClientRect().width <= 0) return;
  const bottom = root ? Math.min(root.getBoundingClientRect().bottom, window.innerHeight) : window.innerHeight;
  if (!(bottom > 0)) return;
  const columns = element.children;
  if (columns.length !== layout.length) return;
  let viewedThrough = -1;
  const tops: number[] = [];
  for (let column = 0; column < columns.length; column++) {
    const cards = columns[column].children;
    const length = layout[column].length;
    if (cards.length !== length + 1 || !cards[length].hasAttribute('data-masonry-load-end')) return;
    tops.push(columns[column].getBoundingClientRect().top);
    // 每列自上而下单调排列，二分找视口下沿，长列表不随滚动全量测量。
    let low = 0, high = length - 1, last = -1;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      const rect = cards[middle].getBoundingClientRect();
      if (!(rect.height > 0)) return;
      if (rect.top <= bottom) { last = middle; low = middle + 1; }
      else high = middle - 1;
    }
    if (last >= 0) viewedThrough = Math.max(viewedThrough, indices.get(key(layout[column][last])) ?? -1);
  }
  return { viewedThrough, bottom, tops };
};

/**
 * 显式列容器瀑布流：外层等宽 Grid 只负责生成列，每列是 flex column，
 * 卡片保持自然高度。长列表按列内上下留白虚拟挂载可见区卡片，并懒实测挂载卡高度。
 */
export const ShortestColumnMasonry = <T,>({
  items,
  columns,
  getItemKey,
  estimateItemHeight,
  renderItem,
  className,
  gap = 12,
  stableColumns = true,
  resetKey,
  virtualize = true,
}: ShortestColumnMasonryProps<T>) => {
  const viewActive = useContext(ImageActivityContext);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [, setWindowRevision] = useState(0);
  const [measureRevision, setMeasureRevision] = useState(0);
  const latestWidth = useRef(0);
  const getItemKeyRef = useRef(getItemKey);
  getItemKeyRef.current = getItemKey;
  const measuredHeightsRef = useRef<Map<string, number>>(new Map());
  const measuredWidthRef = useRef(0);
  const viewportRef = useRef<{ root: HTMLElement | null; scrollTop: number; viewportHeight: number; containerOffsetTop: number }>({
    root: null, scrollTop: 0, viewportHeight: 0, containerOffsetTop: 0,
  });
  const lastSlicesRef = useRef<ColumnSlice[] | null>(null);
  const prevMetricsRef = useRef<ColumnMetrics[]>([]);
  const committed = useRef({ count: 0, keys: [] as string[], indices: new Map<string, number>(), layout: [] as T[][], placement: new Map<string, number>(), heights: new Map<string, number>(), columnWidth: 0, resetKey });
  const viewedThrough = useRef(-1);
  const removalScrollCompensation = useRef(0);

  // 首帧同步量宽并记录滚动视口几何：保证第一帧即按真实列宽与可视窗口渲染，不闪「加载更多」。
  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const syncViewportSample = () => {
      const root = masonryScrollRoot(element);
      if (!root) {
        viewportRef.current = { root: null, scrollTop: 0, viewportHeight: 0, containerOffsetTop: 0 };
        return;
      }
      const viewportHeight = root.clientHeight;
      if (viewportHeight <= 0) return;
      viewportRef.current = {
        root,
        scrollTop: root.scrollTop,
        viewportHeight,
        containerOffsetTop: readContainerOffsetTop(element, root),
      };
    };
    const applyWidth = (width: number) => {
      // 详情覆盖或 keep-alive 隐藏时宽度为 0；保留已有卡片，避免清空列表及滚动锚点。
      if (width <= 0) return;
      const firstMeasurement = latestWidth.current === 0;
      latestWidth.current = width;
      syncViewportSample();
      // 固定分列时由 CSS 连续伸缩；保留最新宽度供增删内容使用，不逐帧重渲染整批卡片。
      if (firstMeasurement) setContainerWidth(width);
      else if (!stableColumns) {
        setContainerWidth(previous => (Math.abs(previous - width) > 0.5 ? width : previous));
      }
    };
    applyWidth(element.clientWidth || element.getBoundingClientRect().width);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(entries => {
      applyWidth(entries[0]?.contentRect.width ?? 0);
    });
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [stableColumns]);

  // 请求列数：决定网格轨道数与列宽，防御 NaN/Infinity/<1 后至少为 1
  const requestedColumns = Number.isFinite(columns) ? Math.max(1, Math.floor(columns)) : 1;
  // 使用列数：实际需要放入内容的列数，只用于分列数组
  const usedColumns = Math.min(requestedColumns, items.length);

  // 列宽必须按 requestedColumns 计算：少图分组不能通过减少轨道数来放大卡片
  const columnWidth =
    containerWidth > 0 ? (latestWidth.current - (requestedColumns - 1) * gap) / requestedColumns : 0;

  if (columnWidth > 0 && Math.abs(columnWidth - measuredWidthRef.current) > 1) {
    measuredWidthRef.current = columnWidth;
    measuredHeightsRef.current.clear();
  }

  const computed = useMemo(() => {
    const readKey = getItemKeyRef.current;
    const keys = items.map(readKey);
    const indices = new Map(keys.map((key, index) => [key, index]));
    // 仅同序列或尾部追加沿用列；筛选删项与中途插入必须按新集合重新平衡。
    const samePrefix = keys.length >= committed.current.keys.length && committed.current.keys.every((key, index) => key === keys[index]);
    // 少量删除（例如收录一张作品后它不再匹配筛选）只是少了几张卡：
    // 沿用旧列让同列后续卡片自然上移即可，重新分列会把整页搬走。
    const removedCount = committed.current.keys.length - keys.length;
    const smallRemoval = removedCount > 0
      && removedCount <= Math.max(1, Math.ceil(committed.current.keys.length / 10))
      && isKeySubsequence(keys, committed.current.keys);
    const reusableColumns = samePrefix || smallRemoval;
    const previous = stableColumns && committed.current.count === usedColumns && reusableColumns && Object.is(committed.current.resetKey, resetKey)
      ? committed.current.placement : new Map<string, number>();
    // 被删卡片若原本在视口上方，内容变短会让整页上移；记录其高度，提交后回填滚动位置。
    removalScrollCompensation.current = 0;
    if (smallRemoval && containerRef.current) {
      const element = containerRef.current;
      const root = masonryScrollRoot(element);
      if (root && committed.current.layout.length === element.children.length) {
        const removedKeys = new Set(committed.current.keys.filter(key => !indices.has(key)));
        const useVirtualMetrics = Boolean(lastSlicesRef.current && prevMetricsRef.current.length === committed.current.layout.length);
        if (useVirtualMetrics) {
          const relScrollTop = root.scrollTop - readContainerOffsetTop(element, root);
          let delta = 0;
          committed.current.layout.forEach((columnItems, columnIndex) => {
            const colMetrics = prevMetricsRef.current[columnIndex];
            if (!colMetrics) return;
            columnItems.forEach((item, itemIndex) => {
              if (!removedKeys.has(readKey(item))) return;
              if (colMetrics.bottoms[itemIndex] <= relScrollTop) delta += colMetrics.heights[itemIndex] + gap;
            });
          });
          removalScrollCompensation.current = delta;
        } else {
          const rootTop = root.getBoundingClientRect().top;
          let delta = 0;
          committed.current.layout.forEach((columnItems, columnIndex) => {
            const columnElement = element.children[columnIndex] as HTMLElement | undefined;
            if (!columnElement) return;
            columnItems.forEach((item, itemIndex) => {
              if (!removedKeys.has(readKey(item))) return;
              const card = columnElement.children[itemIndex] as HTMLElement | undefined;
              if (!card) return;
              const rect = card.getBoundingClientRect();
              if (rect.height > 0 && rect.bottom <= rootTop) delta += rect.height + gap;
            });
          });
          removalScrollCompensation.current = delta;
        }
      }
    }
    if (!previous.size) viewedThrough.current = -1;
    const heights = new Map<string, number>();
    const estimate = (item: T, width: number) => {
      const key = readKey(item);
      if (!heights.has(key)) heights.set(key, estimateItemHeight(item, width));
      return heights.get(key)!;
    };
    let retained = previous;
    // 尺寸返回只整理未浏览的纯尾部，避免插到另一列的可见卡片前面。
    if (previous.size && keys.length === committed.current.keys.length && columnWidth === committed.current.columnWidth) {
      const changed = items.map(item => estimate(item, columnWidth)).some((height, index) => height !== committed.current.heights.get(keys[index]));
      const vp = viewportRef.current;
      const viewport = !changed ? undefined
        : lastSlicesRef.current && prevMetricsRef.current.length === committed.current.layout.length && vp.viewportHeight > 0
          ? computeVirtualViewport(committed.current.layout, prevMetricsRef.current, readKey, indices, vp.scrollTop, vp.viewportHeight, vp.containerOffsetTop)
          : readMasonryViewport(containerRef.current, committed.current.layout, readKey, indices);
      if (viewport) {
        viewedThrough.current = Math.max(viewedThrough.current, viewport.viewedThrough);
        const prefixHeights = new Array<number>(usedColumns).fill(0);
        let end = -1;
        // 新比例可能缩短可见区承托，再多保留一段，保证移动后的尾部仍在屏幕下方。
        for (; end + 1 < items.length && (end < viewedThrough.current || prefixHeights.some((height, column) => viewport.tops[column] + height < viewport.bottom));) {
          end++;
          const column = previous.get(keys[end])!;
          prefixHeights[column] += estimate(items[end], columnWidth) + gap;
        }
        if (end < items.length - 1) retained = new Map(keys.slice(0, end + 1).map(key => [key, previous.get(key)!]));
      }
    }
    // 纯尾追加按屏幕上的真实列高接续；异步图片/文字的估高误差不能让实际短列一直断粮。
    const measured = previous.size && keys.length > committed.current.keys.length
      ? Array.from(containerRef.current?.children || [], column => column.getBoundingClientRect().height) : [];
    const measuredHeights = measured.length === usedColumns && measured.every(height => height > 0) ? measured : undefined;
    const placement = new Map<string, number>();
    const layout = usedColumns === 0 || columnWidth <= 0 ? [] as T[][]
      : computeShortestColumnAssignment(items, usedColumns, estimate, columnWidth,
        stableColumns ? { previous: retained, next: placement, key: readKey, measuredHeights } : undefined, gap);
    return { layout, placement, keys, indices, heights: new Map(keys.map(key => [key, heights.get(key) ?? committed.current.heights.get(key)!])), columnWidth, count: usedColumns, resetKey };
  }, [items, usedColumns, estimateItemHeight, columnWidth, stableColumns, getItemKey, gap, resetKey]);

  const columnMetrics = useMemo<ColumnMetrics[]>(() => {
    void measureRevision;
    const readKey = getItemKeyRef.current;
    return computed.layout.map(col => {
      const length = col.length;
      const tops = new Array<number>(length);
      const bottoms = new Array<number>(length);
      const heights = new Array<number>(length);
      let cursor = 0;
      for (let i = 0; i < length; i += 1) {
        const key = readKey(col[i]);
        const raw = measuredHeightsRef.current.get(key) ?? computed.heights.get(key) ?? 200;
        const height = Math.max(24, Number.isFinite(raw) ? raw : 200);
        tops[i] = cursor;
        heights[i] = height;
        cursor += height;
        bottoms[i] = cursor;
        if (i < length - 1) cursor += gap;
      }
      return { tops, bottoms, heights, totalHeight: cursor };
    });
  }, [computed, gap, measureRevision]);

  const vpNow = viewportRef.current;
  const effectiveSlices = computeSlicesForViewport(
    columnMetrics,
    vpNow.scrollTop,
    vpNow.viewportHeight,
    vpNow.containerOffsetTop,
    items.length,
    virtualize && columnWidth > 0,
  );
  lastSlicesRef.current = effectiveSlices;
  prevMetricsRef.current = columnMetrics;

  const columnMetricsRef = useRef(columnMetrics);
  columnMetricsRef.current = columnMetrics;
  const itemsLengthRef = useRef(items.length);
  itemsLengthRef.current = items.length;
  const virtualizeEnabled = virtualize && columnWidth > 0;

  useEffect(() => { if (columnWidth > 0) committed.current = computed; }, [computed, columnWidth]);

  // 少量删除后回填滚动位置：被删卡片原本在视口上方时，内容变短会让整页看起来往上跳。
  useLayoutEffect(() => {
    const delta = removalScrollCompensation.current;
    if (delta <= 0) return;
    removalScrollCompensation.current = 0;
    const root = masonryScrollRoot(containerRef.current);
    if (!root) return;
    root.scrollTop = Math.max(0, root.scrollTop - delta);
  }, [computed]);

  // 注册虚拟坐标查询，供返回锚点与作品居中定位在目标卡被虚拟卸载时直接跳至精确位置。
  useEffect(() => {
    const element = containerRef.current;
    const root = masonryScrollRoot(element);
    if (!element || !root) return;
    const lookup: VirtualItemLookup = key => {
      const current = committed.current;
      const metrics = columnMetricsRef.current;
      if (!current.layout.length || current.layout.length !== metrics.length) return null;
      const colHint = current.placement.get(key);
      const colIndices = colHint !== undefined ? [colHint] : current.layout.map((_, idx) => idx);
      for (const colIdx of colIndices) {
        const col = current.layout[colIdx];
        if (!col) continue;
        const itemIdx = col.findIndex(item => getItemKeyRef.current(item) === key);
        if (itemIdx >= 0) {
          const offsetTop = readContainerOffsetTop(element, root);
          return {
            top: offsetTop + metrics[colIdx].tops[itemIdx],
            height: metrics[colIdx].heights[itemIdx],
          };
        }
      }
      return null;
    };
    let set = virtualItemRegistry.get(root);
    if (!set) {
      set = new Set();
      virtualItemRegistry.set(root, set);
    }
    set.add(lookup);
    return () => {
      set.delete(lookup);
      if (set.size === 0) virtualItemRegistry.delete(root);
    };
  }, [columnWidth]);

  // 滚动同步：更新虚拟渲染窗口（仅切片边界实际变化时触发一次 React 渲染）并推进已浏览游标。
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const root = masonryScrollRoot(element);
    let frame: number | null = null;
    let deferredForSidebar = false;

    const syncViewportAndViewed = () => {
      if (isSidebarTransitioning()) {
        deferredForSidebar = true;
        return;
      }
      const current = committed.current;
      const metrics = columnMetricsRef.current;
      if (root && root.clientHeight > 0) {
        const scrollTop = root.scrollTop;
        const viewportHeight = root.clientHeight;
        const containerOffsetTop = readContainerOffsetTop(element, root);
        viewportRef.current = { root, scrollTop, viewportHeight, containerOffsetTop };
        const nextSlices = computeSlicesForViewport(
          metrics,
          scrollTop,
          viewportHeight,
          containerOffsetTop,
          itemsLengthRef.current,
          virtualizeEnabled,
        );
        if (!sameColumnSlices(lastSlicesRef.current, nextSlices)) {
          setWindowRevision(value => value + 1);
        }
        if (stableColumns && nextSlices && metrics.length === current.layout.length) {
          const vp = computeVirtualViewport(
            current.layout,
            metrics,
            item => getItemKeyRef.current(item),
            current.indices,
            scrollTop,
            viewportHeight,
            containerOffsetTop,
          );
          if (vp) viewedThrough.current = Math.max(viewedThrough.current, vp.viewedThrough);
          return;
        }
      }
      if (!stableColumns) return;
      const viewport = readMasonryViewport(element, current.layout, item => getItemKeyRef.current(item), current.indices, root);
      if (viewport) viewedThrough.current = Math.max(viewedThrough.current, viewport.viewedThrough);
    };

    const scheduleSync = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        syncViewportAndViewed();
      });
    };

    syncViewportAndViewed();
    const target = root || window;
    target.addEventListener('scroll', scheduleSync, { passive: true });
    let lastObservedRootHeight = root?.clientHeight ?? 0;
    const unobserveRoot = root
      ? observeResize(root, () => {
          const nextHeight = root.clientHeight;
          if (nextHeight === lastObservedRootHeight) return;
          lastObservedRootHeight = nextHeight;
          scheduleSync();
        })
      : () => {};
    const unsubscribeSidebar = subscribeSidebarTransition(active => {
      if (!active && deferredForSidebar) {
        deferredForSidebar = false;
        scheduleSync();
      }
    });
    return () => {
      target.removeEventListener('scroll', scheduleSync);
      unobserveRoot();
      unsubscribeSidebar();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [stableColumns, computed, virtualizeEnabled, viewActive]);

  // 保活视图切回可见时首帧同步一次滚动位置，立即挂载恢复位置对应的虚拟切片。
  useLayoutEffect(() => {
    if (!viewActive || !virtualizeEnabled) return;
    const element = containerRef.current;
    const root = masonryScrollRoot(element);
    if (!element || !root || root.clientHeight <= 0) return;
    const scrollTop = root.scrollTop;
    const viewportHeight = root.clientHeight;
    const containerOffsetTop = readContainerOffsetTop(element, root);
    viewportRef.current = { root, scrollTop, viewportHeight, containerOffsetTop };
    const nextSlices = computeSlicesForViewport(
      columnMetricsRef.current,
      scrollTop,
      viewportHeight,
      containerOffsetTop,
      itemsLengthRef.current,
      true,
    );
    if (!sameColumnSlices(lastSlicesRef.current, nextSlices)) {
      setWindowRevision(value => value + 1);
    }
  }, [viewActive, virtualizeEnabled]);

  // 仅在虚拟化启用时懒实测当前挂载的少量卡片真实高度，确保向上回滚零跳动。
  const sliceSignature = effectiveSlices
    ? effectiveSlices.map(slice => `${slice.start}:${slice.end}`).join('|')
    : '';
  useEffect(() => {
    if (!effectiveSlices || !containerRef.current) return;
    const element = containerRef.current;
    const disposers: Array<() => void> = [];
    let flushFrame: number | null = null;
    const scheduleFlush = () => {
      if (flushFrame !== null) return;
      flushFrame = requestAnimationFrame(() => {
        flushFrame = null;
        setMeasureRevision(value => value + 1);
      });
    };
    const readKey = getItemKeyRef.current;
    computed.layout.forEach((col, colIdx) => {
      const slice = effectiveSlices[colIdx];
      if (!slice || slice.end < slice.start) return;
      const colElement = element.children[colIdx] as HTMLElement | undefined;
      if (!colElement) return;
      const visibleCount = slice.end - slice.start + 1;
      // 仅对一项对应一个根 DOM 节点的常规卡片做实测，兼容多根节点展开组。
      if (colElement.children.length !== visibleCount + 1) return;
      for (let localIdx = 0; localIdx < visibleCount; localIdx += 1) {
        const cardEl = colElement.children[localIdx] as HTMLElement | undefined;
        const item = col[slice.start + localIdx];
        if (!cardEl || !item) continue;
        const key = readKey(item);
        disposers.push(observeResize(cardEl, entry => {
          if (isSidebarTransitioning()) return;
          const boxHeight = entry?.borderBoxSize?.[0]?.blockSize
            ?? entry?.contentRect?.height
            ?? cardEl.getBoundingClientRect().height;
          if (!(boxHeight > 0)) return;
          const previous = measuredHeightsRef.current.get(key) ?? computed.heights.get(key);
          if (previous !== undefined && Math.abs(boxHeight - previous) <= 2) return;
          measuredHeightsRef.current.set(key, boxHeight);
          scheduleFlush();
        }));
      }
    });
    return () => {
      disposers.forEach(dispose => dispose());
      if (flushFrame !== null) cancelAnimationFrame(flushFrame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computed, sliceSignature]);

  const layout = computed.layout;
  const virtualSignature = items.length
    ? `${items.length}:${getItemKeyRef.current(items[0])}:${getItemKeyRef.current(items[items.length - 1])}`
    : '0';

  return (
    <div
      ref={containerRef}
      data-masonry-empty={items.length === 0 ? 'true' : undefined}
      data-masonry-virtual={effectiveSlices ? 'true' : undefined}
      data-masonry-signature={virtualSignature}
      className={className ? `chain-masonry ${className}` : 'chain-masonry'}
      style={{ gridTemplateColumns: `repeat(${requestedColumns}, minmax(0, 1fr))`, gap: `${gap}px` }}
    >
      {layout.map((column, index) => {
        const slice = effectiveSlices?.[index];
        const visibleItems = slice
          ? (slice.end >= slice.start ? column.slice(slice.start, slice.end + 1) : [])
          : column;
        const columnStyle: React.CSSProperties = slice
          ? slice.end >= slice.start
            ? {
                position: 'relative',
                paddingTop: slice.padTop > 0 ? `${Math.round(slice.padTop)}px` : undefined,
                paddingBottom: slice.padBottom > 0 ? `${Math.round(slice.padBottom)}px` : undefined,
              }
            : {
                position: 'relative',
                minHeight: slice.emptyHeight > 0 ? `${Math.round(slice.emptyHeight)}px` : undefined,
              }
          : { position: 'relative' };
        return (
          <div key={index} className="chain-masonry-column" style={columnStyle}>
            {visibleItems.map(item => (
              <Fragment key={getItemKey(item)}>{renderItem(item)}</Fragment>
            ))}
            <div data-masonry-load-end="true" aria-hidden="true" style={{ position: 'absolute', bottom: 0, width: 1, height: 1 }} />
          </div>
        );
      })}
    </div>
  );
};

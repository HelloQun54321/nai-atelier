import { t, useLanguage, getLanguage } from '../services/i18n';
import { PressRevealSurface } from './PressRevealSurface';

import React, { useCallback, useContext, useLayoutEffect, useMemo, useState, useEffect, useRef } from 'react';
import { LocalHistoryDateRange, LocalHistoryPage, type LocalHistoryMovePreview, type LocalHistoryMoveSelection, localHistory } from '../services/localHistory';
import { GenerationMode, LocalGenItem, PromptChain, User } from '../types';
import { PAGINATION_CONFIG } from '../config/pagination';
import { MobileBottomSheet, MobileSettingsAction, MobileUpdateDot, useMobileHistoryLayer } from './MobileUI';
import { extractMetadata, IMPORT_SESSION_KEY, parseNovelAIMetadata } from '../services/metadataService';
import { compilePrompt, hasConsistentStructuredHistoryPrompt } from '../services/promptUtils';
import { ParamsViewer } from './ParamsViewer';
import { useAlertDialogEffect, useConfirmDialog } from './ConfirmDialog';
import { ImageActivityContext, SmartImage } from './SmartImage';
import { createUuid } from '../services/id';
import { mobileGalleryClassName, mobileGalleryStyle, useMobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { ShortestColumnMasonry, useMasonryColumnCount } from './ShortestColumnMasonry';
import { AlertTriangle, CalendarDays, Clock3, Download, FlaskConical, Footprints, GitFork, Heart, HeartOff, Images, Layers, ListChecks, LoaderCircle, Maximize2, MoreVertical, Trash2 } from 'lucide-react';
import { CloseButton, EmptyState, IconButton, InlineSpinner, PageSpinner, ToolbarButton, ToolbarSearch, ToolbarSelect, WorkspaceChrome, WorkspaceToolbar } from './DesignSystem';
import { buildMediaUrl, canUseMediaGateway } from '../services/mobileImageCache';
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import { useGalleryLoadMore } from './useGalleryLoadMore';
import { useImageRatios } from './useImageRatios';
import { observeIntersection, subscribeWindowEvent } from '../services/sharedObservers';
import { isDocumentScrolling, subscribeScrollActivity } from '../services/scrollActivity';
import { getLabModeLabel, stripTransientHistoryParams } from '../services/labWorkspace';
import { collectionTargetActive, syncHistoryCollectionFavorites } from '../services/collectionFavorites';
import { IMAGE_CARD_ACTION_CLASS, IMAGE_CARD_ACTION_TONE, ImageShareActions } from './ImageShareActions';
import { ImageCardActions } from './ImageCardActions';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { AnchoredToolbarPopover } from './ToolbarPopover';
import { isSystemManagedHistorySource, resolveHistoryFavoriteFilter, type HistoryBrowseOrder, type HistoryBrowseQuery } from '../services/historyBrowse';
import { isPlaygroundChainId } from '../services/workspaceTabs';
import { HistoryBrowseControls } from './HistoryBrowseControls';
import { HistoryImageViewer } from './HistoryImageViewer';
import { NAI_UPSCALE_FACTOR, UPSCALE_MAX_AREA, downloadUpscaledImage, upscaleConfirmMessage, upscaleHistoryImage, upscaleSupported } from '../services/naiUpscale';
import { beginExportTarget } from '../services/exportLocation';
import { batchDownloadImages, formatTimestampFilename, notifyBatchExportResult, type BatchDownloadProgress } from '../services/batchImageDownload';
import type { NotifyFn } from './Layout';
import { ToolbarCountBadge } from './ToolbarCountBadge';
import { ListJumpButton } from './ListJumpButton';
import {
    ReadingBookmarkEntry,
    saveAutoReadingBookmark,
    toggleCardReadingBookmark,
    useReadingBookmarks,
} from '../services/readingBookmarks';
import { useReadingBookmarkTracker } from './useReadingBookmarkTracker';
import { CardBookmarkActionButton, ReadingBookmarkButton } from './ReadingBookmarkButton';
import { RecycleBinPanel, summarizeHistoryBinIssues } from './RecycleBinPanel';
import { HistoryExportDialog } from './HistoryExportDialog';
import { SelectionActionMenu } from './SelectionActionMenu';
import { HistoryLinkChainDialog } from './HistoryLinkChainDialog';

const TrajectoryCompare = React.lazy(() => import('./trajectory/TrajectoryCompare'));

interface GenHistoryProps {
    currentUser: User;
    chains: PromptChain[];
    notify: NotifyFn;
    onNavigateToPlayground?: () => void;
    onViewTrajectory?: (item: LocalGenItem) => void;
    onRefreshInspiration?: () => void;
    /** 由创作足迹页带入的筛选；token 变化时应用一次，不覆盖用户后续手动筛选。 */
    initialQuery?: { query: HistoryBrowseQuery; token: number } | null;
    onOpenFootprint?: () => void;
}

const toDateInputValue = (date: Date) => {
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const formatHistoryDay = (key: string) => {
    const today = toDateInputValue(new Date());
    const yesterday = toDateInputValue(new Date(Date.now() - 86400000));
    if (key === today) return '今天';
    if (key === yesterday) return '昨天';
    const date = new Date(`${key}T00:00:00`);
    return date.toLocaleDateString(getLanguage(), { ...(date.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {}), month: 'long', day: 'numeric', weekday: 'short' });
};

const HISTORY_THUMBNAIL_VARIANT = 'thumb-960';
const HISTORY_CARD_HOVER_ACTIONS = 'hover-reveal-md';

const getDownloadFilename = (createdAt = Date.now()) => {
    const date = new Date(createdAt);
    const pad = (value: number) => String(value).padStart(2, '0');
    const timestamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
    return `NAI-${timestamp}.png`;
};

const HISTORY_PREWARM_CONCURRENCY = 2;
const prewarmQueue: string[] = [];
const prewarmInFlight = new Set<string>();
let prewarmActiveWorkers = 0;

const waitUntilScrollIdle = async () => {
    while (isDocumentScrolling()) {
        await new Promise<void>(resolve => {
            let settled = false;
            const finish = () => {
                if (settled) return;
                settled = true;
                unsubscribe();
                window.clearTimeout(timer);
                resolve();
            };
            const unsubscribe = subscribeScrollActivity(active => {
                if (!active) finish();
            });
            const timer = window.setTimeout(finish, 200);
        });
    }
};

const drainHistoryPrewarmQueue = () => {
    while (prewarmActiveWorkers < HISTORY_PREWARM_CONCURRENCY && prewarmQueue.length > 0) {
        prewarmActiveWorkers += 1;
        void (async () => {
            try {
                while (prewarmQueue.length > 0) {
                    await waitUntilScrollIdle();
                    const source = prewarmQueue.shift();
                    if (!source) break;
                    try {
                        const response = await fetch(buildMediaUrl(source, HISTORY_THUMBNAIL_VARIANT), {
                            cache: 'force-cache',
                            credentials: 'same-origin',
                        });
                        if (response.ok) await response.arrayBuffer();
                    } catch {
                        // 相邻页预热仅作尽力优化，不应影响翻页。
                    } finally {
                        prewarmInFlight.delete(source);
                    }
                }
            } finally {
                prewarmActiveWorkers -= 1;
                if (prewarmQueue.length > 0) drainHistoryPrewarmQueue();
            }
        })();
    }
};

const prewarmHistoryThumbnails = (items: LocalGenItem[]) => {
    for (const item of items) {
        const source = item.imageUrl;
        if (!canUseMediaGateway(source) || prewarmInFlight.has(source)) continue;
        prewarmInFlight.add(source);
        prewarmQueue.push(source);
    }
    drainHistoryPrewarmQueue();
};

/**
 * 单张历史卡的展示比例：真实测量比（加载后纠正错误元数据）→ 有效 params 宽高比 → 默认 832/1216。
 * 防御 0/负数/NaN/Infinity/缺失；估算列高与卡片实渲染共用同一套逻辑。
 */
const resolveHistoryImageRatio = (item: LocalGenItem, measuredRatio?: number) => {
    if (typeof measuredRatio === 'number' && Number.isFinite(measuredRatio) && measuredRatio > 0) return measuredRatio;
    const { width, height } = item.params || {};
    if (typeof width === 'number' && typeof height === 'number' && Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) return width / height;
    return 832 / 1216;
};

/**
 * 生成历史卡片（React.memo）：瀑布流/网格大量卡片时避免每张卡片随父级重渲染整块重建。
 * 纯 props 化：状态（选中/待收藏）以布尔传入，回调都以 item 作第一参（父级稳定 useCallback，
 * 内容仅随对应状态/集合变化而重建），让 memo 浅比较在绝大多数无关渲染下直接短路。
 */
const HistoryCard = React.memo(function HistoryCard({
    item,
    measuredRatio,
    preserveRatioUntilMeasured,
    isSelected,
    isBookmarked,
    selectionMode,
    isFavoritePending,
    moveDisabled,
    singleColumn,
    onToggleSelect,
    onOpen,
    onFavorite,
    onDelete,
    onToggleBookmark,
    onImageLoadRatio,
    notify,
}: {
    item: LocalGenItem;
    /** 已加载测量的真实比例（纠正错误元数据），缺省时卡片用 params/默认比例兜底 */
    measuredRatio?: number;
    preserveRatioUntilMeasured: boolean;
    isSelected: boolean;
    isBookmarked: boolean;
    selectionMode: boolean;
    isFavoritePending: boolean;
    moveDisabled: boolean;
    singleColumn: boolean;
    onToggleSelect: (itemId: string) => void;
    onOpen: (item: LocalGenItem) => void;
    onFavorite: (item: LocalGenItem) => Promise<void>;
    onDelete: (item: LocalGenItem, e: React.MouseEvent) => void;
    onToggleBookmark: (item: LocalGenItem) => void;
    onImageLoadRatio: (itemId: string, ratio: number) => void;
    notify: GenHistoryProps['notify'];
}) {
  const language = useLanguage();
    // 图片区展示比例：真实测量比 → params → 默认；父级传下来时随真实比例更新（只影响这张卡）
    const ratio = useMemo(() => resolveHistoryImageRatio(item, measuredRatio), [item, measuredRatio]);

    const createdAt = useMemo(() => new Date(item.createdAt).toLocaleString(getLanguage()), [item.createdAt, language]);
    const favoriteTarget = { imageUrl: item.imageUrl, sourceType: 'history' as const, sourceId: item.id };
    const isFavorited = Boolean(item.isFavorite) || collectionTargetActive(favoriteTarget);

    return (
        <PressRevealSurface pressDisabled={selectionMode}
            data-history-id={item.id}

            role="button"
            tabIndex={0}
            aria-label={t("查看生成于 {0} 的图片", [createdAt])}
            className={`appearance-group mobile-gallery-item gallery-image-card group relative flex-col bg-white dark:bg-gray-800 rounded-lg overflow-hidden cursor-pointer border hover:border-indigo-500 transition-colors ${isSelected ? 'border-indigo-500 ring-2 ring-indigo-500' : 'border-gray-200 dark:border-gray-700'}`}
            onKeyDown={event => {
                if (event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return;
                event.preventDefault();
                if (selectionMode) onToggleSelect(item.id); else onOpen(item);
            }}
            onClick={() => {
                if (selectionMode) onToggleSelect(item.id);
                else onOpen(item);
            }}
        >
            <div className="appearance-media mobile-gallery-frame md:aspect-square relative w-full overflow-hidden bg-gray-200 dark:bg-gray-900" style={{ '--mobile-image-ratio': `${ratio}` } as React.CSSProperties}>
                <SmartImage src={item.imageUrl} thumbnailVariant={singleColumn ? HISTORY_THUMBNAIL_VARIANT : undefined} alt={t("生成于 {0} 的图片", [createdAt])} className={`w-full h-full ${preserveRatioUntilMeasured && !measuredRatio ? 'object-contain' : 'object-cover'}`} onLoad={event => {
                    const image = event.currentTarget;
                    const imageRatio = image.naturalWidth / Math.max(1, image.naturalHeight);
                    if (Number.isFinite(imageRatio) && imageRatio > 0) onImageLoadRatio(item.id, imageRatio);
                }} />
                <div className="pointer-events-none absolute inset-0 bg-black/20 opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
                {selectionMode && <div className={`absolute left-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full border text-sm font-bold shadow transition ${isSelected ? 'border-indigo-500 bg-indigo-700 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90 dark:hover:from-indigo-500 dark:hover:to-violet-600 text-white' : 'border-white/80 bg-black/55 text-transparent'}`}>{isSelected ? '✓' : ''}</div>}
                {selectionMode && isFavorited && (
                    <span
                        data-history-favorite-badge="true"
                        aria-label={t("已收藏")}
                        title={t("已收藏")}
                        className={`pointer-events-none absolute right-2 top-2 z-10 inline-flex items-center justify-center ${IMAGE_CARD_ACTION_CLASS} !border-rose-400 !bg-rose-500 !text-white`}
                    >
                        <Heart className="h-4 w-4 fill-current" />
                    </span>
                )}
                {!selectionMode && <ImageCardActions onPointerDown={event => event.stopPropagation()}>
                    <ImageShareActions imageUrl={item.imageUrl} generationData={{ prompt: item.prompt, negativePrompt: item.negativePrompt, params: item.params }} filename={getDownloadFilename(item.createdAt)} notify={notify} variant="card" className="flex-col" favorite={favoriteTarget} favoriteActive={Boolean(item.isFavorite)} favoritePending={isFavoritePending} onToggleFavorite={() => onFavorite(item)} />
                    <CardBookmarkActionButton active={isBookmarked} label={createdAt} onToggle={() => onToggleBookmark(item)} />
                </ImageCardActions>}
                {!selectionMode && <div data-card-action="true" data-image-action-left className={`absolute left-2 top-2 z-10 ${HISTORY_CARD_HOVER_ACTIONS}`} onPointerDown={event => event.stopPropagation()}>
                    <button type="button" disabled={moveDisabled} onClick={e => onDelete(item, e)} className={`${IMAGE_CARD_ACTION_CLASS} ${IMAGE_CARD_ACTION_TONE.delete} inline-flex items-center justify-center`} aria-label={t("移入回收站")} title={t("移入回收站")}>
                        <Trash2 className="h-4 w-4" />
                    </button>
                </div>}
                <div data-image-action-caption className="hover-reveal-md hover-reveal-info absolute bottom-0 left-0 right-0 hidden p-2 bg-gradient-to-t from-black/80 to-transparent text-white text-micro md:block truncate">
                    {createdAt}
                </div>
            </div>
        </PressRevealSurface>
    );
});

const getHistoryItemKey = (item: LocalGenItem) => item.id;

const HISTORY_GROUP_ROOT_MARGIN = '1600px 0px';
const HISTORY_GROUP_ESTIMATED_GAP = 12;

interface CachedHistoryGroupHeight {
    height: number;
    count: number;
    columns: number;
}

const estimateHistoryGroupHeight = (
    items: LocalGenItem[],
    columns: number,
    containerWidth: number,
    estimateItemHeight: (item: LocalGenItem, columnWidth: number) => number,
) => {
    const safeColumns = Math.max(1, columns);
    const totalGap = Math.max(0, safeColumns - 1) * HISTORY_GROUP_ESTIMATED_GAP;
    const columnWidth = Math.max(120, (Math.max(240, containerWidth) - totalGap) / safeColumns);
    const colHeights = new Array<number>(safeColumns).fill(0);
    for (const item of items) {
        let target = 0;
        for (let i = 1; i < safeColumns; i += 1) {
            if (colHeights[i] < colHeights[target]) target = i;
        }
        colHeights[target] += estimateItemHeight(item, columnWidth) + HISTORY_GROUP_ESTIMATED_GAP;
    }
    return Math.max(120, Math.round(Math.max(...colHeights)));
};

/**
 * 历史日期分组视口窗口容器：通过 sharedObservers 共用同一个 IntersectionObserver，
 * 离屏超 1600px 时缓存实测高度并卸载重型 ShortestColumnMasonry / 网格节点，
 * 将滚动监听、ResizeObserver 与 DOM 节点稳定收敛在 O(1)。
 */
const HistoryGroupSection: React.FC<{
    groupKey: string;
    label: string;
    items: LocalGenItem[];
    scrollRootRef: React.RefObject<HTMLDivElement | null>;
    heightCacheRef: React.MutableRefObject<Map<string, CachedHistoryGroupHeight>>;
    viewActiveRef: React.RefObject<boolean>;
    initiallyMounted: boolean;
    forceMounted: boolean;
    imageDisplay: ReturnType<typeof useMobileImageDisplayPreferences>;
    columns: number;
    estimateItemHeight: (item: LocalGenItem, columnWidth: number) => number;
    renderItem: (item: LocalGenItem) => React.ReactNode;
}> = ({
    groupKey,
    label,
    items,
    scrollRootRef,
    heightCacheRef,
    viewActiveRef,
    initiallyMounted,
    forceMounted,
    imageDisplay,
    columns,
    estimateItemHeight,
    renderItem,
}) => {
    const hasIO = typeof window !== 'undefined' && typeof window.IntersectionObserver === 'function';
    const [isNear, setIsNear] = useState(() => initiallyMounted || !hasIO);
    const sectionRef = useRef<HTMLElement>(null);
    const bodyRef = useRef<HTMLDivElement>(null);
    const itemsLengthRef = useRef(items.length);
    itemsLengthRef.current = items.length;
    const columnsRef = useRef(columns);
    columnsRef.current = columns;
    const forceMountedRef = useRef(forceMounted);
    forceMountedRef.current = forceMounted;
    const mounted = isNear || forceMounted || !hasIO;

    useEffect(() => {
        if (initiallyMounted) setIsNear(true);
    }, [initiallyMounted]);

    const measureAndCacheHeight = useCallback(() => {
        const body = bodyRef.current;
        if (!body) return;
        const measured = body.getBoundingClientRect().height || body.offsetHeight;
        if (measured > 0) {
            heightCacheRef.current.set(groupKey, {
                height: measured,
                count: itemsLengthRef.current,
                columns: columnsRef.current,
            });
        }
    }, [groupKey, heightCacheRef]);

    // 取消置顶前在布局清理阶段记录实测高度（此时 DOM 尚未卸载），避免滚动条跳动。
    useLayoutEffect(() => {
        if (!forceMounted) return;
        return () => {
            measureAndCacheHeight();
        };
    }, [forceMounted, measureAndCacheHeight]);

    useEffect(() => {
        if (!hasIO) return;
        const section = sectionRef.current;
        if (!section) return;
        const root = scrollRootRef.current;
        return observeIntersection(section, { root, rootMargin: HISTORY_GROUP_ROOT_MARGIN }, entries => {
            const entry = entries[entries.length - 1];
            if (!entry) return;
            // keep-alive 隐藏或打开回收站时容器高度为 0，禁止此时误判离屏并清空缓存高度。
            if (!viewActiveRef.current) return;
            const currentRoot = scrollRootRef.current;
            if (currentRoot && currentRoot.clientHeight <= 0) return;
            if (entry.rootBounds && entry.rootBounds.height <= 0) return;
            if (entry.isIntersecting) {
                setIsNear(true);
                return;
            }
            if (!forceMountedRef.current) measureAndCacheHeight();
            setIsNear(false);
        });
    }, [hasIO, scrollRootRef, viewActiveRef, measureAndCacheHeight]);

    let placeholderHeight = 0;
    if (!mounted) {
        const cached = heightCacheRef.current.get(groupKey);
        if (cached && cached.count === items.length && cached.columns === columns) {
            placeholderHeight = Math.round(cached.height);
        } else if (cached && cached.count > 0 && cached.columns > 0) {
            placeholderHeight = Math.max(
                120,
                Math.round(cached.height * (items.length / cached.count) * (cached.columns / Math.max(1, columns))),
            );
        } else {
            const width = scrollRootRef.current?.clientWidth || (typeof window === 'undefined' ? 1024 : window.innerWidth);
            placeholderHeight = estimateHistoryGroupHeight(items, columns, width, estimateItemHeight);
        }
    }

    return (
        <section ref={sectionRef} data-history-group={groupKey}>
            {label && <div className="mb-2 flex items-center gap-2 py-1.5">
                <CalendarDays className="h-4 w-4 text-indigo-500" />
                <h2 className="text-sm font-bold text-gray-700 dark:text-gray-200">{t(label)}</h2>
                <span className="text-xs text-gray-400">{t("{0} 张", [items.length])}</span>
            </div>}
            {mounted ? (
                <div ref={bodyRef}>
                    {imageDisplay.layout === 'masonry' ? (
                        <ShortestColumnMasonry
                            stableColumns
                            items={items}
                            columns={columns}
                            getItemKey={getHistoryItemKey}
                            estimateItemHeight={estimateItemHeight}
                            renderItem={renderItem}
                        />
                    ) : (
                        <div className={`${mobileGalleryClassName(imageDisplay)} workspace-card-grid workspace-history-grid`} style={mobileGalleryStyle(imageDisplay, columns)}>
                            {items.map(renderItem)}
                        </div>
                    )}
                </div>
            ) : (
                <div data-history-group-placeholder="true" aria-hidden="true" style={{ height: `${placeholderHeight}px` }} />
            )}
        </section>
    );
};

export const GenHistory: React.FC<GenHistoryProps> = ({ chains, notify, onNavigateToPlayground, onViewTrajectory, onRefreshInspiration, initialQuery, onOpenFootprint }) => {
  const language = useLanguage();
    const confirmAction = useConfirmDialog();
    const [upscalingId, setUpscalingId] = useState<string | null>(null);
    const imageDisplay = useMobileImageDisplayPreferences('history');
    // 与 CSS 768px 断点一致：手机端改用底部面板与触控控件；图片卡不再追加文字行。
    const [isMobileViewport, setIsMobileViewport] = useState(() => (typeof window === 'undefined' ? false : window.innerWidth < 768));
    useEffect(() => subscribeWindowEvent('resize', () => {
        setIsMobileViewport(window.innerWidth < 768);
    }), []);
    const [items, setItems] = useState<LocalGenItem[]>([]);
    // 图片加载后从文件真实尺寸得到的宽高比，按帧合并更新以纠正错误的 params.width/height（不修改数据库）
    const [actualImageRatios, updateImageRatio] = useImageRatios('history');
    const [lightbox, setLightbox] = useState<LocalGenItem | null>(null);
    const itemsRef = useRef(items); itemsRef.current = items;
    const lightboxRef = useRef(lightbox); lightboxRef.current = lightbox;
    const returnItemRef = useRef<string | null>(null);
    const navigationRequestRef = useRef(0);
    const navigationBusyRef = useRef(false);
    const [isNavigating, setIsNavigating] = useState(false);
    const [detailsOpen, setDetailsOpen] = useState(() => window.innerWidth >= 768);
    const trajectoryTarget = useRef<LocalGenItem | null>(null);
    const requestCloseLightbox = useMobileHistoryLayer(Boolean(lightbox), () => {
        lightboxRef.current = null; navigationRequestRef.current++; setLightbox(null);
        if (trajectoryTarget.current) onViewTrajectory?.(trajectoryTarget.current);
        trajectoryTarget.current = null;
    }, 'history-detail');
    const closeLightbox = () => {
        lightboxRef.current = null; navigationRequestRef.current++; requestCloseLightbox();
    };
    const [selectionMode, setSelectionMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

    // 分页相关状态
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(0);
    const [totalCount, setTotalCount] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const loadingRef = useRef(false);
    const [favoriteOnly, setFavoriteOnly] = useState(false);
    const [browseQuery, setBrowseQuery] = useState<HistoryBrowseQuery>({ sort: 'newest' });
    const [searchDraft, setSearchDraft] = useState('');
    const searchTimerRef = useRef<number | null>(null);
    const [browseOptions, setBrowseOptions] = useState<Omit<HistoryBrowseOrder, 'ids'>>({ models: [], sources: [] });
    const [newImageCount, setNewImageCount] = useState(0);
    const dateRangeRef = useRef<LocalHistoryDateRange>({ sort: 'newest', browseKey: createUuid() });
    const viewActive = useContext(ImageActivityContext);
    const viewActiveRef = useRef(viewActive);
    viewActiveRef.current = viewActive;
    const [comparison, setComparison] = useState<LocalGenItem[]>([]);
    const [loadingComparison, setLoadingComparison] = useState(false);
    const comparisonRequest = useRef(0);
    useEffect(() => {
        setComparison([]);
        setLoadingComparison(false);
        return () => { comparisonRequest.current++; };
    }, [selectedIds, selectionMode, viewActive]);
    const compareSelected = async () => {
        if (selectedIds.size !== 2 || loadingComparison) return;
        const request = ++comparisonRequest.current;
        try {
            setLoadingComparison(true);
            // 用点击顺序确定 A/B，跨页选择也要核对两张图片仍在使用中的历史内。
            const pair = await localHistory.getItemsByIds([...selectedIds]);
            if (request !== comparisonRequest.current || !viewActiveRef.current) return;
            if (pair.length !== 2) {
                notify(t('部分历史未能载入'), 'error');
                return;
            }
            setComparison(pair);
        } catch {
            if (request === comparisonRequest.current) notify(t('部分历史未能载入'), 'error');
        } finally {
            if (request === comparisonRequest.current) setLoadingComparison(false);
        }
    };
    const dirtyHistoryRef = useRef(false);
    const dirtyHistoryReloadRef = useRef(false);
    const historyChangeRef = useRef<(change: { type: string; id?: string; favorite?: boolean; external?: boolean }) => void>(() => {});
    const changeRequestRef = useRef(0);
    const [migrationProgress, setMigrationProgress] = useState<{ current: number; total: number } | null>(null);
    const [pendingFavoriteIds, setPendingFavoriteIds] = useState<Set<string>>(new Set());
    const pendingFavoriteIdsRef = useRef<Set<string>>(new Set());
    const [showRecycleBin, setShowRecycleBin] = useState(false);
    const [linkStyleTarget, setLinkStyleTarget] = useState<{ ids: string[]; currentChainId?: string; fromSelection?: boolean } | null>(null);
    const [linkingStyleChain, setLinkingStyleChain] = useState(false);
    const [showMigrationArchive, setShowMigrationArchive] = useState(false);
    const [migrationArchive, setMigrationArchive] = useState<Awaited<ReturnType<typeof localHistory.getBrowserMigrationRecovery>> | null>(null);
    const [moveCapability, setMoveCapability] = useState<'remote' | 'requires-remote-migration' | null>(null);
    const readMigrationStatus = async (includeArchive = false) => {
        try {
            const capability = await localHistory.getRecycleBinCapabilities();
            setMoveCapability(capability.move);
            if (includeArchive || capability.move !== 'remote') {
                const archive = await localHistory.getBrowserMigrationRecovery();
                setMigrationArchive(archive);
                if (!archive.active.length && !archive.bin.length && !archive.error) setShowMigrationArchive(false);
            }
        } catch { setMoveCapability(null); }
    };
    const retryMigration = async () => {
        setMigrationProgress({ current: 0, total: 0 });
        try { await localHistory.prepare(setMigrationProgress); }
        catch (error) { notify(error instanceof Error ? error.message : t('历史迁移失败'), 'error'); }
        finally { setMigrationProgress(null); await readMigrationStatus(true); void refreshPageRef.current(1, true); }
    };
    const moveBusyRef = useRef(false);
    const [moveBusy, setMoveBusy] = useState(false);
    const [bulkDownloadProgress, setBulkDownloadProgress] = useState<BatchDownloadProgress | null>(null);
    const bulkDownloadAbortRef = useRef<AbortController | null>(null);
    const [showExportModal, setShowExportModal] = useState(false);
    // 缓存管理
    const pageCacheRef = useRef<Record<number, LocalGenItem[]>>({});
    const inflightPagesRef = useRef<Record<string, Promise<LocalHistoryPage>>>({});
    const currentPageRef = useRef(1);
    const loadRequestRef = useRef(0);
    const refreshPageRef = useRef<(page: number, force?: boolean) => Promise<void>>(async () => undefined);

    // 清理相关状态
    const [showCleanMenu, setShowCleanMenu] = useState(false);
    const managementAnchorRef = useRef<HTMLDivElement>(null);
    const managementAfterBackRef = useRef<((event: PopStateEvent) => void) | null>(null);
    const [showCleanModal, setShowCleanModal] = useState(false);
    const requestCloseCleanModal = useMobileHistoryLayer(showCleanModal, () => setShowCleanModal(false), 'history-clean');
    const [cleanMode, setCleanMode] = useState<'days' | 'count'>('days');
    const [cleanDays, setCleanDays] = useState<number>(PAGINATION_CONFIG.CLEANUP.DEFAULT_DAYS);
    const [cleanCount, setCleanCount] = useState<number>(PAGINATION_CONFIG.CLEANUP.DEFAULT_COUNT);
    // 确认展示服务端冻结的真实候选；未知或失败时不能伪装成零。
    const [cleanPreview, setCleanPreview] = useState<LocalHistoryMovePreview | null | 'error'>(null);
    const cleanPreviewSeqRef = useRef(0);
    const [isPreparingImport, setIsPreparingImport] = useState(false);
    const [importMode, setImportMode] = useState<GenerationMode>('text-to-image');
    const [reuseEditMask, setReuseEditMask] = useState(false);
    const targetImportMode = importMode;
    const canReuseEditMask = targetImportMode !== 'text-to-image' && targetImportMode !== 'image-to-image'
        && lightbox?.edit?.operation === targetImportMode && lightbox.edit.maskAvailable;
    useEffect(() => {
        setImportMode('text-to-image');
        setReuseEditMask(false);
    }, [lightbox?.id]);

    const getHistoryNegativePrompt = (item: LocalGenItem) => {
        return item.negativePrompt ?? '';
    };

    const getImportDataFromHistoryItem = async (item: LocalGenItem) => {
        const fallbackData = {
            prompt: item.prompt,
            negativePrompt: getHistoryNegativePrompt(item),
            params: stripTransientHistoryParams(item.params),
        };

        if (hasConsistentStructuredHistoryPrompt(item)) {
            return {
                ...fallbackData,
                basePrompt: item.basePrompt || '',
                subjectPrompt: item.subjectPrompt || '',
                modules: item.modules || [],
            };
        }

        // Old local records did not store the split fields. If their linked
        // source chain still produces exactly the saved prompt, we can safely
        // recover the original split instead of guessing from tag wording.
        const source = !item.edit && item.sourceChainId && !isPlaygroundChainId(item.sourceChainId)
            ? chains.find(chain => chain.id === item.sourceChainId)
            : undefined;
        if (source) {
            const sourceSubject = source.variableValues?.subject || '';
            const compiled = compilePrompt(source, sourceSubject);
            const normalize = (value: string) => value.split(',').map(tag => tag.trim()).filter(Boolean).join(',');
            if (normalize(compiled) === normalize(item.prompt)) {
                return {
                    ...fallbackData,
                    basePrompt: source.basePrompt || '',
                    subjectPrompt: sourceSubject,
                    modules: source.modules || [],
                };
            }
        }

        if (Object.prototype.hasOwnProperty.call(item, 'negativePrompt')) {
            return fallbackData;
        }

        try {
            const response = await fetch(item.imageUrl);
            const blob = await response.blob();
            const file = new File([blob], 'history.png', { type: blob.type || 'image/png' });
            const rawMeta = await extractMetadata(file);
            if (!rawMeta) {
                return fallbackData;
            }

            return parseNovelAIMetadata(rawMeta, item.params);
        } catch (e) {
            console.warn('Failed to read history image metadata', e);
            return fallbackData;
        }
    };

    const { PAGE_SIZE } = PAGINATION_CONFIG;

    const setCacheState = (nextCache: Record<number, LocalGenItem[]>) => {
        pageCacheRef.current = nextCache;
    };

    const getHistoryQueryKey = () => {
        const range = dateRangeRef.current;
        return range.browseKey || '';
    };

    const trimCacheAroundPage = (centerPage: number, totalPages: number, extraPages: Record<number, LocalGenItem[]> = {}) => {
        const validPages = [centerPage - 1, centerPage, centerPage + 1].filter(page => page >= 1 && page <= totalPages);
        const nextCache: Record<number, LocalGenItem[]> = {};

        validPages.forEach(page => {
            const data = extraPages[page] ?? pageCacheRef.current[page];
            if (data) {
                nextCache[page] = data;
            }
        });

        setCacheState(nextCache);
    };

    // 获取页面数据（优先从缓存）
    const getPageData = async (page: number, force = false, includeCount = false): Promise<LocalHistoryPage> => {
        const cached = pageCacheRef.current[page];
        if (!force && cached && !includeCount) {
            return { items: cached };
        }

        const cacheKey = `${getHistoryQueryKey()}:${page}:${includeCount ? 'count' : 'items'}`;
        const inflight = inflightPagesRef.current[cacheKey];
        if (!force && inflight) {
            return inflight;
        }

        // then/catch 回调执行时 const 已完成赋值，自引用比较安全
        const request: Promise<LocalHistoryPage> = localHistory.getPage(page - 1, PAGE_SIZE, dateRangeRef.current, includeCount)
            .then(data => {
                if (inflightPagesRef.current[cacheKey] === request) {
                    delete inflightPagesRef.current[cacheKey];
                }
                return data;
            })
            .catch(error => {
                if (inflightPagesRef.current[cacheKey] === request) {
                    delete inflightPagesRef.current[cacheKey];
                }
                throw error;
            });

        inflightPagesRef.current[cacheKey] = request;
        return request;
    };

    const preloadPage = async (page: number, totalPages: number, centerPage: number) => {
        if (page < 1 || page > totalPages) {
            return;
        }

        try {
            const queryKey = getHistoryQueryKey();
            const { items: data } = await getPageData(page);

            if (currentPageRef.current !== centerPage || getHistoryQueryKey() !== queryKey) {
                return;
            }

            if (!pageCacheRef.current[page]) {
                const nextCache = {
                    ...pageCacheRef.current,
                    [page]: data,
                };
                setCacheState(nextCache);
                trimCacheAroundPage(centerPage, totalPages, nextCache);
            }
            window.setTimeout(() => {
                if (currentPageRef.current === centerPage && getHistoryQueryKey() === queryKey) void prewarmHistoryThumbnails(data);
            }, 2500);
        } catch (e) {
            console.warn('预加载页面失败:', e);
        }
    };

    // 跳转到指定页
    const goToPage = async (page: number, force: boolean = false) => {
        const requestId = ++loadRequestRef.current;
        loadingRef.current = true;
        setLoadFailed(false);
        setIsLoading(true);

        try {
            const range = dateRangeRef.current;
            if (!range.orderIds) {
                const order = await localHistory.getBrowseOrder(range);
                if (requestId !== loadRequestRef.current || range.browseKey !== getHistoryQueryKey()) return;
                dateRangeRef.current = { ...range, orderIds: order.ids };
                setBrowseOptions({ models: order.models, sources: order.sources });
            }
            const requestedPage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
            let pageResult = await getPageData(requestedPage, force, true);
            const count = Number(pageResult.count || 0);
            const calculatedTotalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
            const targetPage = Math.max(1, Math.min(requestedPage, calculatedTotalPages));

            if (requestId !== loadRequestRef.current) return;

            currentPageRef.current = targetPage;
            setCurrentPage(targetPage);
            setTotalPages(calculatedTotalPages);
            setTotalCount(count);

            if (targetPage !== requestedPage) pageResult = await getPageData(targetPage, force);
            const data = pageResult.items;
            if (requestId !== loadRequestRef.current) return;

            setItems(data);
            setAppendFailed(false);
            if (historyScrollRef.current) historyScrollRef.current.scrollTop = 0;
            if (targetPage > 1 && data[0] && !pendingHistoryBookmarkRef.current) {
                saveAutoReadingBookmark('history', buildHistoryBookmarkDraft(data[0]));
            }
            // 更新缓存并清理
            const nextCache = {
                ...pageCacheRef.current,
                [targetPage]: data,
            };
            setCacheState(nextCache);
            trimCacheAroundPage(targetPage, calculatedTotalPages, nextCache);
            // 预加载相邻页面（当前页 +1 和 -1）
            if (targetPage > 1) {
                void preloadPage(targetPage - 1, calculatedTotalPages, targetPage);
            }
            if (targetPage < calculatedTotalPages) {
                void preloadPage(targetPage + 1, calculatedTotalPages, targetPage);
            }
        } catch (e) {
            console.error('加载页面失败:', e);
            if (requestId === loadRequestRef.current) {
                setLoadFailed(true);
                notify('加载失败，请重试', 'error');
            }
        } finally {
            if (requestId === loadRequestRef.current) {
                loadingRef.current = false;
                setIsLoading(false);
            }
        }
    };

    refreshPageRef.current = goToPage;
    useAlertDialogEffect(loadFailed ? t('历史加载失败') : '', {
        title: t('加载失败'),
        action: { label: t('重试'), onClick: () => { void goToPage(currentPageRef.current, true); } },
    });

    // 自动翻页：把下一页内容追加到当前列表下方（与分页器跳页的整页替换不同）。
    // 追加模式不回顶、不替换，最新图始终留在列表顶部；用 ref 防并发与跳页竞态。
    const appendingRef = useRef(false);
    const appendingQueryRef = useRef('');
    const [isAppending, setIsAppending] = useState(false);
    const [appendFailed, setAppendFailed] = useState(false);
    const appendNextPage = async () => {
        if (appendingRef.current && appendingQueryRef.current === getHistoryQueryKey()) return;
        const order = dateRangeRef.current.orderIds || [];
        const lastId = itemsRef.current.at(-1)?.id;
        const lastIndex = lastId ? order.indexOf(lastId) : -1;
        if (lastIndex < 0 || lastIndex >= order.length - 1) return;
        appendingRef.current = true;
        const appendKey = getHistoryQueryKey();
        appendingQueryRef.current = appendKey; setIsAppending(true);
        try {
            const beforePage = currentPageRef.current;
            const queryKey = getHistoryQueryKey();
            const next = Math.floor((lastIndex + 1) / PAGE_SIZE) + 1;
            const { items: data } = await getPageData(next, appendFailed);
            // 加载期间用户跳页/筛选：丢弃本次结果，避免拼接到错误列表上。
            if (currentPageRef.current !== beforePage || getHistoryQueryKey() !== queryKey) return;
            // 索引仍有图片却读到空页时保留现场并等待重试，不循环命中空的预取缓存。
            if (!data.length) throw new Error('历史分页未返回图片');
            const targetPage = Math.min(next, totalPages);
            if (targetPage !== next) return;
            currentPageRef.current = targetPage;
            setItems(previous => {
                const loaded = new Set(previous.map(item => item.id));
                return [...previous, ...data.filter(item => !loaded.has(item.id) && order.indexOf(item.id) > lastIndex)];
            });
            setCurrentPage(targetPage);
            const nextCache = { ...pageCacheRef.current, [targetPage]: data };
            setCacheState(nextCache);
            trimCacheAroundPage(targetPage, totalPages, nextCache);
            if (targetPage < totalPages) {
                void preloadPage(targetPage + 1, totalPages, targetPage);
            }
        } catch (e) {
            console.error('追加页面失败:', e);
            if (getHistoryQueryKey() === appendKey) { setAppendFailed(true); notify('加载失败，请重试', 'error'); }
        } finally {
            if (appendingQueryRef.current === appendKey) { appendingRef.current = false; setIsAppending(false); }
        }
    };

    // 滚动接近列表底部自动加载下一页（追加模式，与 Pixiv 相同的哨兵机制）：
    // 追加完成后若哨兵仍在视口（用户停在底部/快速滚动）会立即再触发，
    // 实现不间断连续加载；内容增长使哨兵移出视口后自然停止。
    const historyScrollRef = useRef<HTMLDivElement>(null);
    const historyGroupHeightsRef = useRef<Map<string, CachedHistoryGroupHeight>>(new Map());
    const [pinnedItemId, setPinnedItemId] = useState<string | null>(null);
    const pinnedTimerRef = useRef<number | null>(null);
    const pinHistoryItemTemporarily = useCallback((id: string | null) => {
        if (pinnedTimerRef.current !== null) {
            window.clearTimeout(pinnedTimerRef.current);
            pinnedTimerRef.current = null;
        }
        setPinnedItemId(id);
        if (!id) return;
        pinnedTimerRef.current = window.setTimeout(() => {
            pinnedTimerRef.current = null;
            setPinnedItemId(current => current === id ? null : current);
        }, 2000);
    }, []);
    useEffect(() => () => {
        if (pinnedTimerRef.current !== null) window.clearTimeout(pinnedTimerRef.current);
    }, []);
    const masonryColumns = useMasonryColumnCount(imageDisplay, undefined, historyScrollRef);
    const onScrollRestore = useKeepAliveScrollRestore(historyScrollRef, 'history');
    const historyPageSentinelRef = useRef<HTMLDivElement>(null);

    interface HistoryBookmarkState {
        browseQuery: HistoryBrowseQuery;
        page: number;
    }
    const { manual: manualHistoryBookmarks } = useReadingBookmarks<HistoryBookmarkState>('history');
    const bookmarkedHistoryIds = useMemo(() => new Set(manualHistoryBookmarks.map(entry => entry.anchorId)), [manualHistoryBookmarks]);

    const buildHistoryBookmarkDraft = useCallback((item: LocalGenItem) => {
        const order = dateRangeRef.current.orderIds || [];
        const idx = order.indexOf(item.id);
        const itemPage = idx >= 0 ? Math.floor(idx / PAGE_SIZE) + 1 : currentPageRef.current;
        const summaryParts: string[] = [t('第 {0} 页', [itemPage])];
        const q = browseQueryRef.current;
        if (q.search) summaryParts.push(`“${q.search}”`);
        if (resolveHistoryFavoriteFilter(q) === 'favorite') summaryParts.push(t('已收藏'));
        if (q.sort === 'random') summaryParts.push(t('随机顺序'));
        const linkedChainName = item.sourceChainName?.trim()
            || (item.sourceChainId ? chains.find(chain => chain.id === item.sourceChainId)?.name?.trim() : '');
        return {
            label: linkedChainName || new Date(item.createdAt).toLocaleString(getLanguage()),
            anchorId: item.id,
            previewImage: item.imageUrl || undefined,
            summary: summaryParts.join(' · '),
            state: {
                browseQuery: { ...q },
                page: itemPage,
            } as HistoryBookmarkState,
        };
    }, [chains]);

    const bookmarkTracker = useReadingBookmarkTracker<HistoryBookmarkState>({
        scope: 'history',
        scrollRef: historyScrollRef,
        selector: '[data-history-id]',
        readId: element => element.dataset.historyId,
        enabled: !isLoading && !showRecycleBin && !showMigrationArchive && items.length > 0,
        allowAtTop: currentPage > 1,
        resolveDraft: anchorId => {
            const target = itemsRef.current.find(item => item.id === anchorId);
            return target ? buildHistoryBookmarkDraft(target) : null;
        },
    });

    const pendingHistoryBookmarkRef = useRef<string | null>(null);
    const jumpToHistoryBookmark = useCallback(async (entry: ReadingBookmarkEntry<HistoryBookmarkState>) => {
        bookmarkTracker.suppressAutoTrack(1500);
        setShowRecycleBin(false);
        setShowMigrationArchive(false);
        setLightbox(null);
        exitSelectionMode();
        const savedQuery: HistoryBrowseQuery = entry.state?.browseQuery && typeof entry.state.browseQuery === 'object'
            ? { ...entry.state.browseQuery }
            : { sort: 'newest' };
        const queryChanged = JSON.stringify(savedQuery) !== JSON.stringify(browseQueryRef.current);
        if (queryChanged || !dateRangeRef.current.orderIds) {
            navigationRequestRef.current++;
            navigationBusyRef.current = false; setIsNavigating(false);
            appendingRef.current = false; appendingQueryRef.current = ''; setIsAppending(false);
            setAppendFailed(false);
            loadRequestRef.current++;
            setNewImageCount(0);
            setBrowseQuery(savedQuery);
            setFavoriteOnly(resolveHistoryFavoriteFilter(savedQuery) === 'favorite');
            const nextRange: LocalHistoryDateRange = { ...savedQuery, browseKey: createUuid() };
            dateRangeRef.current = nextRange;
            setCacheState({}); inflightPagesRef.current = {};
            historyGroupHeightsRef.current.clear();
            pinHistoryItemTemporarily(null);
            try {
                const order = await localHistory.getBrowseOrder(nextRange);
                if (dateRangeRef.current.browseKey !== nextRange.browseKey) return;
                dateRangeRef.current = { ...nextRange, orderIds: order.ids };
                setBrowseOptions({ models: order.models, sources: order.sources });
            } catch {
                notify(t('加载失败，请重试'), 'error');
                return;
            }
        }
        const orderIds = dateRangeRef.current.orderIds || [];
        const idx = orderIds.indexOf(entry.anchorId);
        const fallbackPage = Math.max(1, Number(entry.state?.page) || 1);
        const targetPage = idx >= 0 ? Math.floor(idx / PAGE_SIZE) + 1 : fallbackPage;
        if (idx < 0 && orderIds.length > 0) {
            notify(t('原图片已移除，已跳回对应页码'));
        }
        pendingHistoryBookmarkRef.current = idx >= 0 ? entry.anchorId : null;
        const alreadyLoaded = idx >= 0 && itemsRef.current.some(item => item.id === entry.anchorId);
        if (!alreadyLoaded || queryChanged) {
            await goToPage(targetPage, queryChanged);
        }
        const targetId = pendingHistoryBookmarkRef.current;
        if (!targetId) return;
        pendingHistoryBookmarkRef.current = null;
        pinHistoryItemTemporarily(targetId);
        bookmarkTracker.scheduleJumpScroll(targetId);
    }, [bookmarkTracker, notify, pinHistoryItemTemporarily]);

    const navigateToHistoryIndex = async (targetIndex: number): Promise<void> => {
        if (navigationBusyRef.current || !lightboxRef.current) return;
        const order = dateRangeRef.current.orderIds || [];
        const targetId = order[targetIndex];
        if (!targetId) return;
        const requestId = ++navigationRequestRef.current;
        const queryKey = getHistoryQueryKey();
        navigationBusyRef.current = true; setIsNavigating(true);
        try {
            const page = Math.floor(targetIndex / PAGE_SIZE) + 1;
            const cachedItem = itemsRef.current.find(item => item.id === targetId);
            const data = cachedItem ? [] : (await getPageData(page)).items;
            if (requestId !== navigationRequestRef.current || queryKey !== getHistoryQueryKey() || !lightboxRef.current) return;
            const target = cachedItem || data.find(item => item.id === targetId);
            if (!target) {
                await removeBrowseItems(new Set([targetId]));
                notify('这张历史图片已被移除', 'error');
                const remaining = dateRangeRef.current.orderIds || [];
                if (remaining.length) await navigateToHistoryIndex(Math.min(targetIndex, remaining.length - 1));
                else setLightbox(null);
                return;
            }
            if (data.length) {
                pageCacheRef.current[page] = data;
                setItems(previous => {
                    const merged = new Map(previous.map(item => [item.id, item]));
                    data.forEach(item => merged.set(item.id, item));
                    const positions = new Map(order.map((id, index) => [id, index]));
                    return [...merged.values()].filter(item => positions.has(item.id)).sort((a, b) => positions.get(a.id)! - positions.get(b.id)!);
                });
                if (page > currentPageRef.current) { currentPageRef.current = page; setCurrentPage(page); }
            }
            returnItemRef.current = target.id;
                setLightbox(target);
            const pages = Math.ceil(order.length / PAGE_SIZE);
            if (page < pages) void preloadPage(page + 1, pages, currentPageRef.current);
            if (page > 1) void preloadPage(page - 1, pages, currentPageRef.current);
        } catch (cause) {
            if (requestId === navigationRequestRef.current) notify(cause instanceof Error ? cause.message : '图片加载失败，请重试', 'error');
        } finally {
            if (requestId === navigationRequestRef.current) { navigationBusyRef.current = false; setIsNavigating(false); }
        }
    };

    const removeBrowseItems = async (removed: Set<string>): Promise<void> => {
        if (!dateRangeRef.current.orderIds?.some(id => removed.has(id))) return;
        const wasLoading = loadingRef.current;
        const oldOrder = dateRangeRef.current.orderIds || [];
        const active = lightboxRef.current;
        const activeIndex = active ? oldOrder.indexOf(active.id) : -1;
        const ids = oldOrder.filter(id => !removed.has(id));
        navigationRequestRef.current++; loadRequestRef.current++;
        navigationBusyRef.current = false; setIsNavigating(false);
        dateRangeRef.current = { ...dateRangeRef.current, orderIds: ids, browseKey: createUuid() };
        appendingRef.current = false; appendingQueryRef.current = ''; setIsAppending(false);
        setAppendFailed(false);
        setCacheState({}); inflightPagesRef.current = {};
        setItems(previous => previous.filter(item => !removed.has(item.id)));
        setTotalCount(ids.length); setTotalPages(Math.max(1, Math.ceil(ids.length / PAGE_SIZE)));
        if (wasLoading) await goToPage(Math.min(currentPageRef.current, Math.max(1, Math.ceil(ids.length / PAGE_SIZE))), true);
        if (active && removed.has(active.id)) {
            if (ids.length) await navigateToHistoryIndex(Math.min(Math.max(0, activeIndex), ids.length - 1));
            else setLightbox(null);
        }
        if (!active && itemsRef.current.every(item => removed.has(item.id)) && ids.length) {
            await goToPage(Math.min(currentPageRef.current, Math.ceil(ids.length / PAGE_SIZE)), true);
        }
    };

    // 返回定位到最后查看的作品；翻图过程中保留背景列表与同一筛选/随机会话。
    useEffect(() => {
        if (lightbox) return;
        navigationRequestRef.current++; navigationBusyRef.current = false; setIsNavigating(false);
        const id = returnItemRef.current;
        if (!id) return;
        returnItemRef.current = null;
        pinHistoryItemTemporarily(id);
        const frame = window.requestAnimationFrame(() => {
            const card = Array.from(historyScrollRef.current?.querySelectorAll<HTMLElement>('[data-history-id]') || []).find(node => node.dataset.historyId === id);
            card?.scrollIntoView?.({ block: 'nearest' }); card?.focus({ preventScroll: true });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [lightbox, pinHistoryItemTemporarily]);

    historyChangeRef.current = change => {
        if (change.type === 'migration-failed') { void readMigrationStatus(true); return; }
        if (change.type === 'remote-takeover') {
            if (!viewActiveRef.current) {
                dirtyHistoryRef.current = true;
                dirtyHistoryReloadRef.current = true;
                return;
            }
            void readMigrationStatus(true);
        }
        if (!['add', 'favorite', 'move', 'restore'].includes(change.type) && !change.external) return;
        if (moveBusyRef.current && change.type === 'move') return;
        // 隐藏的 keep-alive 历史页只标记脏状态，切回前台时再统一刷新，避免后台无效请求与重渲染。
        if (!viewActiveRef.current) {
            dirtyHistoryRef.current = true;
            if (change.type === 'favorite' || change.type === 'delete' || change.external) {
                dirtyHistoryReloadRef.current = true;
            }
            return;
        }
        if (change.type === 'delete' && change.id) { void removeBrowseItems(new Set([change.id])); return; }
        if (change.type === 'favorite' && change.id && typeof change.favorite === 'boolean') {
            const activeFavoriteFilter = resolveHistoryFavoriteFilter(dateRangeRef.current);
            if ((activeFavoriteFilter === 'favorite' && !change.favorite) || (activeFavoriteFilter === 'unfavorited' && change.favorite)) {
                void removeBrowseItems(new Set([change.id]));
                return;
            }
            patchFavoriteState(new Set([change.id]), change.favorite);
            if (activeFavoriteFilter === 'all' || dateRangeRef.current.orderIds?.includes(change.id)) return;
        }
        const queryKey = getHistoryQueryKey();
        const requestId = ++changeRequestRef.current;
        void localHistory.getBrowseOrder(dateRangeRef.current).then(order => {
            if (queryKey !== getHistoryQueryKey() || requestId !== changeRequestRef.current) return;
            if (!dateRangeRef.current.orderIds) {
                dateRangeRef.current = { ...dateRangeRef.current, orderIds: order.ids, browseKey: createUuid() };
                setBrowseOptions({ models: order.models, sources: order.sources });
                setCacheState({}); inflightPagesRef.current = {};
                historyGroupHeightsRef.current.clear();
                pinHistoryItemTemporarily(null);
                void refreshPageRef.current(1, true);
                return;
            }
            const current = dateRangeRef.current.orderIds || [];
            const nextIds = new Set(order.ids);
            const removed = current.filter(id => !nextIds.has(id));
            if (removed.length) void removeBrowseItems(new Set(removed));
            const existing = new Set(current);
            const added = order.ids.filter(id => !existing.has(id)).length;
            if (!added) return;
            const nearTop = (historyScrollRef.current?.scrollTop || 0) < 80;
            if (nearTop && !lightboxRef.current && dateRangeRef.current.sort === 'newest') {
                dateRangeRef.current = { ...dateRangeRef.current, orderIds: order.ids, browseKey: createUuid() };
                setCacheState({}); inflightPagesRef.current = {};
                historyGroupHeightsRef.current.clear();
                pinHistoryItemTemporarily(null);
                setNewImageCount(0); void refreshPageRef.current(1, true);
            } else setNewImageCount(added);
        }).catch(() => { /* 后台更新失败不覆盖已加载图片；下一次数据事件会重新检查。 */ });
    };

    const showNewImages = () => {
        applyBrowseQuery({ ...browseQuery, sort: 'newest', seed: undefined });
    };
    useGalleryLoadMore(historyScrollRef, historyPageSentinelRef, !isLoading && !isAppending && !appendFailed && items.length > 0 && items.at(-1)?.id !== dateRangeRef.current.orderIds?.at(-1), () => { void appendNextPage(); }, '1200px 0px', `${currentPage}:${items.length}`);

    const applyBrowseQuery = (query: HistoryBrowseQuery) => {
        navigationRequestRef.current++;
        navigationBusyRef.current = false; setIsNavigating(false);
        appendingRef.current = false; appendingQueryRef.current = ''; setIsAppending(false);
        setAppendFailed(false);
        loadRequestRef.current++;
        setNewImageCount(0);
        setBrowseQuery(query);
        setFavoriteOnly(resolveHistoryFavoriteFilter(query) === 'favorite');
        dateRangeRef.current = { ...query, browseKey: createUuid() };
        setCacheState({}); inflightPagesRef.current = {};
        historyGroupHeightsRef.current.clear();
        pinHistoryItemTemporarily(null);
        currentPageRef.current = 1;
        exitSelectionMode();
        void goToPage(1, true);
    };
    const applyBrowseQueryRef = useRef(applyBrowseQuery);
    applyBrowseQueryRef.current = applyBrowseQuery;
    const browseQueryRef = useRef(browseQuery);
    browseQueryRef.current = browseQuery;
    // 顶栏搜索与筛选共用同一份查询：输入停顿后应用，筛选变化时回填输入框。
    useEffect(() => { setSearchDraft(browseQuery.search || ''); }, [browseQuery.search]);
    useEffect(() => () => { if (searchTimerRef.current !== null) window.clearTimeout(searchTimerRef.current); }, []);
    const updateSearch = (value: string) => {
        setSearchDraft(value);
        if (searchTimerRef.current !== null) window.clearTimeout(searchTimerRef.current);
        searchTimerRef.current = window.setTimeout(() => {
            searchTimerRef.current = null;
            applyBrowseQueryRef.current({ ...browseQueryRef.current, search: value.trim() || undefined });
        }, 350);
    };
    const appliedInitialQueryRef = useRef(0);
    useEffect(() => {
        if (!initialQuery || initialQuery.token === appliedInitialQueryRef.current) return;
        appliedInitialQueryRef.current = initialQuery.token;
        applyBrowseQueryRef.current({ ...initialQuery.query });
    }, [initialQuery?.token]);

    // keep-alive 下组件只在首次挂载时加载一次：若当时数据源短暂异常（返回 0 条），
    // 或后台期间收到数据变更，切回激活时统一补刷。
    useEffect(() => () => {
        if (!managementAfterBackRef.current) return;
        window.removeEventListener('popstate', managementAfterBackRef.current);
        managementAfterBackRef.current = null;
    }, [viewActive]);
    const prevViewActiveRef = useRef(false);
    useEffect(() => {
        if (viewActive && !prevViewActiveRef.current) {
            const wasDirty = dirtyHistoryRef.current;
            const needsReload = dirtyHistoryReloadRef.current;
            dirtyHistoryRef.current = false;
            dirtyHistoryReloadRef.current = false;
            if (totalCount === 0 || needsReload) {
                setCacheState({});
                inflightPagesRef.current = {};
                void refreshPageRef.current(totalCount === 0 ? 1 : currentPageRef.current, true);
            } else if (wasDirty) {
                historyChangeRef.current({ type: 'add' });
            }
        }
        prevViewActiveRef.current = viewActive;
    }, [totalCount, viewActive]);

    useEffect(() => {
        const unsubscribe = localHistory.subscribe(change => historyChangeRef.current(change));

        const initialize = async () => {
            setMigrationProgress({ current: 0, total: 0 });
            try {
                const migratedCount = await localHistory.prepare(setMigrationProgress);
                if (migratedCount > 0) {
                    notify(`已将 ${migratedCount} 张历史图片迁移到本地数据目录`);
                }
            } catch (e: any) {
                notify('历史图片迁移失败，浏览器原数据已保留: ' + (e?.message || '未知错误'), 'error');
            } finally {
                setMigrationProgress(null);
                void readMigrationStatus(true);
                void refreshPageRef.current(1, true);
            }
        };

        const refreshAgentChanges = () => historyChangeRef.current({ type: 'remote-takeover', external: true });
        window.addEventListener('nai-project-data-changed', refreshAgentChanges);
        void initialize();
        return () => {
            unsubscribe();
            window.removeEventListener('nai-project-data-changed', refreshAgentChanges);
        };
    }, []);

    const getDisplayedRange = () => {
        if (items.length === 0 || totalCount === 0) {
            return { start: 0, end: 0 };
        }

        const order = dateRangeRef.current.orderIds || [];
        const first = order.indexOf(items[0].id);
        const last = order.indexOf(items[items.length - 1].id);
        return { start: first + 1, end: last + 1 };
    };

    /** 官方独立放大器：不进历史、不覆盖原图，付费拿回 2× 成品后走统一导出通道保存。 */
    const handleUpscale = async (item: LocalGenItem) => {
        if (upscalingId) return;
        const width = item.params?.width || 0, height = item.params?.height || 0;
        // 目录选择需要用户手势，必须在点击的同步栈里取好，不能等确认弹窗和网络往返之后。
        const target = beginExportTarget();
        if (!await confirmAction({
            title: `用官方放大器把这张图放大 ${NAI_UPSCALE_FACTOR} 倍？`,
            message: upscaleConfirmMessage(width, height),
            confirmLabel: '放大并保存',
        })) return;
        setUpscalingId(item.id);
        try {
            const result = await upscaleHistoryImage(item.id, { createdAt: item.createdAt });
            const receipt = await downloadUpscaledImage(result, target);
            notify(receipt.path ? `已放大并保存到 ${receipt.path}` : (result.width && result.height ? `已放大到 ${result.width}×${result.height}，文件已开始下载` : '已放大，文件已开始下载'), 'success');
        } catch (error) {
            notify(error instanceof Error ? error.message : '放大失败', 'error');
        } finally { setUpscalingId(null); }
    };

    const getProtectedMoveIds = () => {
        const protectedIds = new Set(pendingFavoriteIdsRef.current);
        const known = [...itemsRef.current, ...Object.values(pageCacheRef.current).flat(), ...(lightboxRef.current ? [lightboxRef.current] : [])];
        known.forEach(item => {
            if (item.isFavorite || collectionTargetActive({ imageUrl: item.imageUrl, sourceType: 'history', sourceId: item.id })) protectedIds.add(item.id);
        });
        return [...protectedIds];
    };
    const movePreviewMessage = (preview: LocalHistoryMovePreview) => [
        t('候选 {0} 张 · 可移入 {1} 张 · 跳过 {2} 张', [preview.requestedCount, preview.movableCount, preview.skippedCount]),
        ...summarizeHistoryBinIssues(preview.skipped),
        t('有效收藏与引用会跳过。移入回收站不释放空间，也不会自动过期，可在回收站恢复。'),
    ].join('\n');
    const executeMove = async (preview: LocalHistoryMovePreview) => {
        const result = await localHistory.moveToRecycleBin({ previewToken: preview.previewToken, protectedIds: getProtectedMoveIds() });
        const completed = new Set(result.completedIds);
        if (completed.size) await removeBrowseItems(completed);
        setSelectedIds(previous => new Set([...previous].filter(id => !completed.has(id))));
        const reasons = summarizeHistoryBinIssues([...result.skipped, ...result.failed]);
        const warnings = summarizeHistoryBinIssues(result.warnings);
        notify([t('已移入回收站 {0} 张 · 跳过 {1} 张 · 失败 {2} 张', [completed.size, result.skippedCount, result.failedCount]), ...reasons, ...warnings].join('\n'), result.skippedCount || result.failedCount ? 'error' : 'success');
    };
    const requestMove = async (selection: LocalHistoryMoveSelection) => {
        if (moveBusyRef.current) return;
        if (moveCapability !== 'remote') { notify(t('请先连接本地服务完成浏览器历史迁移，再使用回收站清理。原资料仍可只读浏览与导出。'), 'error'); return; }
        moveBusyRef.current = true; setMoveBusy(true);
        try {
            const preview = await localHistory.previewMove({ ...selection, protectedIds: getProtectedMoveIds() });
            if (!await confirmAction({ title: t('移入回收站'), message: movePreviewMessage(preview), confirmLabel: t('确认移入回收站'), tone: 'danger' })) return;
            await executeMove(preview);
        } catch (error) {
            notify(error instanceof Error ? error.message : t('移入回收站失败'), 'error');
        } finally { moveBusyRef.current = false; setMoveBusy(false); }
    };
    const handleDelete = async (id: string, e?: React.MouseEvent) => {
        e?.stopPropagation();
        await requestMove({ ids: [id] });
    };
    const handleBulkDelete = async () => {
        if (selectedIds.size) await requestMove({ ids: [...selectedIds] });
    };

    const handleBulkDownload = async () => {
        if (bulkDownloadAbortRef.current || !selectedIds.size) return;
        const orderIds = dateRangeRef.current.orderIds || [];
        const selectedSet = new Set(selectedIds);
        const orderedIds = [
            ...orderIds.filter(id => selectedSet.has(id)),
            ...[...selectedSet].filter(id => !orderIds.includes(id)),
        ];
        const controller = new AbortController();
        bulkDownloadAbortRef.current = controller;
        setBulkDownloadProgress({ completed: 0, total: orderedIds.length, exported: 0, skipped: 0, failed: 0, partCount: 0 });
        try {
            const known = new Map<string, LocalGenItem>();
            for (const item of [...itemsRef.current, ...Object.values(pageCacheRef.current).flat()]) {
                known.set(item.id, item);
            }
            const missingIds = orderedIds.filter(id => !known.has(id));
            if (missingIds.length) {
                const fetched = await localHistory.getItemsByIds(missingIds);
                for (const item of fetched) known.set(item.id, item);
            }
            const targets = orderedIds
                .map(id => known.get(id))
                .filter((item): item is LocalGenItem => Boolean(item))
                .map(item => ({
                    id: item.id,
                    imageUrl: item.imageUrl,
                    filename: formatTimestampFilename(item.createdAt),
                    createdAt: item.createdAt,
                    generationData: { prompt: item.prompt, negativePrompt: item.negativePrompt, params: item.params },
                }));
            if (!targets.length) {
                notify(t('未找到可下载的历史图片'), 'error');
                return;
            }
            const result = await batchDownloadImages(targets, {
                archivePrefix: 'NAI-历史导出',
                category: 'images-generated',
                signal: controller.signal,
                onProgress: next => setBulkDownloadProgress(next),
            });
            notifyBatchExportResult(result, notify);
        } catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError') return;
            notify(error instanceof Error ? error.message : t('批量下载失败'), 'error');
        } finally {
            bulkDownloadAbortRef.current = null;
            setBulkDownloadProgress(null);
        }
    };

    const patchFavoriteState = (ids: Set<string>, favorite: boolean) => {
        const favoriteAt = favorite ? Date.now() : undefined;
        const patchItems = (source: LocalGenItem[]) => source.map(item => {
            if (!ids.has(item.id)) return item;
            const updated = { ...item, isFavorite: favorite };
            if (favoriteAt) updated.favoriteAt = favoriteAt;
            else delete updated.favoriteAt;
            return updated;
        });
        setItems(patchItems);
        const nextCache = Object.fromEntries(
            Object.entries(pageCacheRef.current).map(([page, pageItems]) => [page, patchItems(pageItems)])
        );
        setCacheState(nextCache);
        setLightbox(current => current && ids.has(current.id) ? patchItems([current])[0] : current);
    };

    const setFavoritePending = (ids: Iterable<string>, pending: boolean) => {
        const next = new Set(pendingFavoriteIdsRef.current);
        for (const id of ids) pending ? next.add(id) : next.delete(id);
        pendingFavoriteIdsRef.current = next;
        setPendingFavoriteIds(next);
    };

    const handleFavorite = async (item: LocalGenItem, event?: React.SyntheticEvent) => {
        event?.stopPropagation();
        if (moveBusyRef.current || pendingFavoriteIdsRef.current.has(item.id)) return;
        const favoriteTarget = { imageUrl: item.imageUrl, sourceType: 'history' as const, sourceId: item.id };
    const isFavorited = Boolean(item.isFavorite) || collectionTargetActive(favoriteTarget);
        const favorite = !(Boolean(item.isFavorite) || collectionTargetActive(favoriteTarget));
        const originalQueryKey = getHistoryQueryKey();
        setFavoritePending([item.id], true);
        try {
            await localHistory.setFavorite(item.id, favorite);
            await syncHistoryCollectionFavorites([item.id], favorite);
            onRefreshInspiration?.();
            const activeFavoriteFilter = resolveHistoryFavoriteFilter(dateRangeRef.current);
            if ((activeFavoriteFilter === 'favorite' && !favorite) || (activeFavoriteFilter === 'unfavorited' && favorite)) {
                await removeBrowseItems(new Set([item.id]));
            } else {
                patchFavoriteState(new Set([item.id]), favorite);
            }
            if (originalQueryKey !== getHistoryQueryKey() && !dateRangeRef.current.orderIds) historyChangeRef.current({ type: 'remote-takeover', external: true });
            notify(favorite ? '已加入收藏库' : '已取消收藏', 'success');
        } catch (e: any) {
            notify((favorite ? '收藏失败: ' : '取消收藏失败: ') + (e?.message || '未知错误'), 'error');
        } finally {
            setFavoritePending([item.id], false);
        }
    };

    const handleBulkFavorite = async (favorite: boolean) => {
        if (moveBusyRef.current) return;
        const ids = Array.from(selectedIds);
        if (!ids.length) return;
        setFavoritePending(ids, true);
        try {
            await localHistory.setFavorites(ids, favorite);
            await syncHistoryCollectionFavorites(ids, favorite);
            onRefreshInspiration?.();
            const activeFavoriteFilter = resolveHistoryFavoriteFilter(dateRangeRef.current);
            if ((activeFavoriteFilter === 'favorite' && !favorite) || (activeFavoriteFilter === 'unfavorited' && favorite)) {
                await removeBrowseItems(new Set(ids));
            } else {
                patchFavoriteState(new Set(ids), favorite);
            }
            setSelectionMode(false);
            setSelectedIds(new Set());
            notify(favorite ? `已收藏 ${ids.length} 张历史图片` : `已取消收藏 ${ids.length} 张历史图片`);
        } catch (e: any) {
            notify((favorite ? '批量收藏失败: ' : '批量取消收藏失败: ') + (e?.message || '未知错误'), 'error');
        } finally {
            setFavoritePending(ids, false);
        }
    };

    const patchSourceChainState = (ids: Set<string>, target: { id: string; name: string }) => {
        const update = (item: LocalGenItem): LocalGenItem => (
            ids.has(item.id)
                ? { ...item, sourceChainId: target.id, sourceChainName: target.name, sourceChainType: 'style' }
                : item
        );
        setItems(previous => previous.map(update));
        setLightbox(previous => (previous ? update(previous) : previous));
        setCacheState(Object.fromEntries(
            Object.entries(pageCacheRef.current).map(([page, list]) => [Number(page), list.map(update)]),
        ));
        setBrowseOptions(previous => (
            previous.sources.some(source => source.id === target.id)
                ? previous
                : { ...previous, sources: [...previous.sources, { id: target.id, name: target.name }] }
        ));
    };

    const handleConfirmLinkStyleChain = async (targetChain: PromptChain) => {
        if (!linkStyleTarget || linkingStyleChain) return;
        setLinkingStyleChain(true);
        try {
            const result = await localHistory.linkToSourceChain(linkStyleTarget.ids, { id: targetChain.id, name: targetChain.name });
            if (result.updatedCount > 0) {
                if (dateRangeRef.current.source && dateRangeRef.current.source !== result.sourceChainId) {
                    await removeBrowseItems(new Set(result.updatedIds));
                } else {
                    patchSourceChainState(new Set(result.updatedIds), { id: result.sourceChainId, name: result.sourceChainName });
                }
                if (linkStyleTarget.fromSelection) {
                    setSelectionMode(false);
                    setSelectedIds(new Set());
                }
                const message = result.skippedCount > 0
                    ? t('已将 {0} 张图片添加到风格串「{1}」（跳过 {2} 张系统来源）', [result.updatedCount, result.sourceChainName, result.skippedCount])
                    : t('已将 {0} 张图片添加到风格串「{1}」', [result.updatedCount, result.sourceChainName]);
                notify(message, 'success');
                setLinkStyleTarget(null);
            } else {
                notify(t('所选图片为系统托管来源，无法添加到风格串'), 'error');
            }
        } catch (error) {
            notify(error instanceof Error ? error.message : t('添加到风格串失败'), 'error');
        } finally {
            setLinkingStyleChain(false);
        }
    };

    const exitSelectionMode = () => {
        setSelectionMode(false);
        setSelectedIds(new Set());
    };

    const selectCurrentPage = () => {
        setSelectedIds(previous => {
            const next = new Set(previous);
            items.forEach(item => next.add(item.id));
            return next;
        });
    };

    const selectAllFiltered = () => {
        const allIds = dateRangeRef.current.orderIds?.length ? dateRangeRef.current.orderIds : items.map(item => item.id);
        setSelectedIds(new Set(allIds));
    };

    const invertCurrentPageSelection = () => {
        setSelectedIds(previous => {
            const next = new Set(previous);
            items.forEach(item => next.has(item.id) ? next.delete(item.id) : next.add(item.id));
            return next;
        });
    };

    const afterManagementClose = (action: () => void) => {
        if (managementAfterBackRef.current) return;
        const open = () => { setShowCleanMenu(false); action(); };
        const sheetMarker = window.history.state?.__naiMobileLayer;
        if (!isMobileViewport || !sheetMarker?.startsWith('sheet-')) { open(); return; }
        // 先退出手机管理面板的历史层，不把已关闭的管理层留在回收站或清理确认框下方。
        const afterBack = (event: PopStateEvent) => {
            if (event.state?.__naiMobileLayers?.includes(sheetMarker)) return;
            window.removeEventListener('popstate', afterBack);
            managementAfterBackRef.current = null;
            open();
        };
        managementAfterBackRef.current = afterBack;
        window.addEventListener('popstate', afterBack);
        window.history.back();
    };

    const openRecycleBin = () => afterManagementClose(() => setShowRecycleBin(true));
    const openExportModal = () => afterManagementClose(() => setShowExportModal(true));
    const handleClearAll = () => afterManagementClose(() => { void requestMove({ clear: true }); });

    // 连续输入只接纳最后一个冻结预览，旧结果即使迟到也不得覆盖当前条件。
    const refreshCleanPreview = (mode: 'days' | 'count', value: number) => {
        const seq = ++cleanPreviewSeqRef.current;
        const normalized = Math.floor(value);
        setCleanPreview(null);
        if (!Number.isFinite(normalized) || normalized < 1) return;
        localHistory.previewMove({ ...(mode === 'days' ? { days: normalized } : { keepCount: normalized }), protectedIds: getProtectedMoveIds() }).then(
            preview => { if (seq === cleanPreviewSeqRef.current) setCleanPreview(preview); },
            () => { if (seq === cleanPreviewSeqRef.current) setCleanPreview('error'); },
        );
    };
    const cleanPreviewLabel = cleanPreview && cleanPreview !== 'error' ? cleanPreview.movableCount : '…';
    const handleCleanMenuClick = (mode: 'days' | 'count') => {
        if (moveCapability !== 'remote') { setShowCleanMenu(false); notify(t('请先连接本地服务完成浏览器历史迁移，再使用回收站清理。原资料仍可只读浏览与导出。'), 'error'); return; }
        afterManagementClose(() => {
            setCleanMode(mode); setShowCleanModal(true);
            refreshCleanPreview(mode, mode === 'days' ? cleanDays : cleanCount);
        });
    };
    const handleCleanConfirm = async () => {
        if (moveBusyRef.current || !cleanPreview || cleanPreview === 'error') return;
        const normalizedValue = Math.floor(cleanMode === 'days' ? cleanDays : cleanCount);
        if (!Number.isFinite(normalizedValue) || normalizedValue < 1) return;
        moveBusyRef.current = true; setMoveBusy(true);
        const preview = cleanPreview;
        try {
            if (!await confirmAction({ title: t('移入回收站'), message: movePreviewMessage(preview), confirmLabel: t('确认移入回收站'), tone: 'danger' })) return;
            await executeMove(preview);
            cleanPreviewSeqRef.current++; setCleanPreview(null); setShowCleanModal(false);
        } catch (error) {
            notify(error instanceof Error ? error.message : t('移入回收站失败'), 'error');
            refreshCleanPreview(cleanMode, normalizedValue);
        } finally { moveBusyRef.current = false; setMoveBusy(false); }
    };

    const handleImportToLab = async () => {
        if (!lightbox || isPreparingImport) return;

        setIsPreparingImport(true);
        try {
            const importData = await getImportDataFromHistoryItem(lightbox);
            if (lightboxRef.current?.id !== lightbox.id) return;
            const pendingImport = targetImportMode === 'text-to-image'
                ? { ...importData, targetMode: 'text-to-image', parentHistoryId: lightbox.id }
                : {
                    ...importData,
                    mode: 'image-edit',
                    baseImageUrl: lightbox.imageUrl,
                    parentHistoryId: lightbox.id,
                    imageEditOperation: targetImportMode,
                    editMetadata: lightbox.edit?.operation === targetImportMode ? lightbox.edit : undefined,
                    reuseEditMask: Boolean(canReuseEditMask && reuseEditMask),
                };
            sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify(pendingImport));
            setLightbox(null);
            notify(`正在导入到实验室 · ${getLabModeLabel(targetImportMode)}`);
            onNavigateToPlayground?.();
        } catch (e: any) {
            notify('导入失败: ' + e.message, 'error');
        } finally {
            setIsPreparingImport(false);
        }
    };

    const historyGroups = useMemo(() => {
        if (browseQuery.sort === 'random' || browseQuery.sort === 'favorite') return [{ key: 'ordered', label: '', items }];
        const groups = new Map<string, LocalGenItem[]>();
        items.forEach(item => {
            const key = toDateInputValue(new Date(item.createdAt));
            const group = groups.get(key) || [];
            group.push(item);
            groups.set(key, group);
        });
        return Array.from(groups, ([key, groupItems]) => ({ key, label: t(formatHistoryDay(key)), items: groupItems }));
    }, [items, browseQuery.sort, language]);
    const selectionFavoritePending = Array.from(selectedIds).some(id => pendingFavoriteIds.has(id));

    // 历史卡预计高度：图片区（列宽 / 图片比例）+ 边框 2px；通过 ref 读取最新比例，避免图片加载重建回调。
    const actualImageRatiosRef = useRef(actualImageRatios);
    actualImageRatiosRef.current = actualImageRatios;
    const estimateHistoryCardHeight = useCallback(
        (item: LocalGenItem, columnWidth: number) => {
            // 估算高度 = 图区（列宽 / 展示比例）+ 边框；与卡片实测共用同一比例解析，不重复加 gap
            const ratio = resolveHistoryImageRatio(item, actualImageRatiosRef.current[item.id]);
            const imageHeight = Math.max(1, columnWidth) / Math.max(0.1, ratio);
            return imageHeight + 2;
        },
        [],
    );

    // 卡片回调全部以 item 作参数、useCallback 保持稳定：某一张图加载完成/收藏状态变化时，
    // 其余卡片的 memo 浅比较直接短路，只有真正相关的卡片重渲染。
    const handleToggleSelect = useCallback((itemId: string) => {
        setSelectedIds(previous => {
            const next = new Set(previous);
            next.has(itemId) ? next.delete(itemId) : next.add(itemId);
            return next;
        });
    }, []);

    const handleOpenHistoryItem = useCallback((item: LocalGenItem) => {
        returnItemRef.current = item.id;
        bookmarkTracker.recordExplicitAnchor(item.id);
        setLightbox(item);
    }, [bookmarkTracker]);

    // 卡片保留稳定回调，同时使用最新筛选、待处理状态与删除确认逻辑。
    const cardActionsRef = useRef({ favorite: handleFavorite, delete: handleDelete, buildBookmarkDraft: buildHistoryBookmarkDraft });
    cardActionsRef.current = { favorite: handleFavorite, delete: handleDelete, buildBookmarkDraft: buildHistoryBookmarkDraft };
    const handleCardFavorite = useCallback((item: LocalGenItem) => cardActionsRef.current.favorite(item), []);

    const handleCardDelete = useCallback((item: LocalGenItem, event: React.MouseEvent) => {
        void cardActionsRef.current.delete(item.id, event);
    }, []);

    const handleCardToggleBookmark = useCallback((item: LocalGenItem) => {
        const res = toggleCardReadingBookmark('history', cardActionsRef.current.buildBookmarkDraft(item));
        notify(res.added ? t('已加入书签') : t('已移除书签'));
    }, [notify]);

    const handleImageLoadRatio = useCallback((itemId: string, ratio: number) => {
        updateImageRatio(itemId, ratio, 1);
    }, [updateImageRatio]);

    const renderHistoryCard = (item: LocalGenItem) => (
        <HistoryCard
            key={item.id}
            item={item}
            measuredRatio={actualImageRatios[item.id]}
            preserveRatioUntilMeasured={imageDisplay.layout === 'masonry'}
            isSelected={selectedIds.has(item.id)}
            isBookmarked={bookmarkedHistoryIds.has(item.id)}
            selectionMode={selectionMode}
            isFavoritePending={pendingFavoriteIds.has(item.id)}
            moveDisabled={moveBusy || moveCapability !== 'remote'}
            singleColumn={masonryColumns === 1}
            onToggleSelect={handleToggleSelect}
            onOpen={handleOpenHistoryItem}
            onFavorite={handleCardFavorite}
            onDelete={handleCardDelete}
            onToggleBookmark={handleCardToggleBookmark}
            onImageLoadRatio={handleImageLoadRatio}
            notify={notify}
        />
    );

    const activeAnchorId = lightbox?.id ?? pinnedItemId;

    return (<>
        {comparison.length === 2 && viewActive && <React.Suspense fallback={null}>
            <TrajectoryCompare items={comparison} onClose={() => setComparison([])} onViewTrajectory={onViewTrajectory} />
        </React.Suspense>}
        <div style={showRecycleBin || showMigrationArchive ? { display: 'none' } : undefined} className="workspace-canvas flex-1 flex flex-col h-full bg-gray-50 dark:bg-gray-900 overflow-hidden">
            <WorkspaceChrome>
<WorkspaceToolbar>
                <div className="history-toolbar-shell">
                    <HistoryBrowseControls query={browseQuery} options={browseOptions} mobile={isMobileViewport} onApply={applyBrowseQuery} />
                    <ListJumpButton page={currentPage} totalPages={totalPages} disabled={isLoading} onJump={page => goToPage(page)} />
                    <ReadingBookmarkButton<HistoryBookmarkState>
                        scope="history"
                        disabled={isLoading}
                        onCaptureCurrent={() => bookmarkTracker.captureCurrentDraft()}
                        onJump={jumpToHistoryBookmark}
                        notify={notify}
                    />
                    <ToolbarSearch value={searchDraft} trailing={!isLoading && !loadFailed && <ToolbarCountBadge inline total={totalCount} loaded={items.length} />} onChange={event => updateSearch(event.target.value)} placeholder={t("搜索标题、提示词或标签")} aria-label={t("搜索历史")} containerClassName="min-w-0 flex-1 md:max-w-none!" />
                    {onOpenFootprint && <ToolbarButton aria-label={t('创作足迹')} title={t('创作足迹')} onClick={onOpenFootprint} className="mobile-browse-action mobile-touch md:hidden !px-2.5"><Footprints /></ToolbarButton>}
                    <div className="history-toolbar-status">
                        {selectionMode ? (
                            <SelectionActionMenu
                                selectedCount={selectedIds.size}
                                countLabel={t("已选 {0} 张", [selectedIds.size])}
                                progressLabel={bulkDownloadProgress ? `${bulkDownloadProgress.completed}/${bulkDownloadProgress.total}` : undefined}
                                busy={moveBusy || Boolean(bulkDownloadProgress)}
                                selectAllAriaLabel="全选本页"
                                onSelectAll={selectCurrentPage}
                                invertLabel="反选"
                                invertAriaLabel="反选本页"
                                onInvert={invertCurrentPageSelection}
                                onClear={() => setSelectedIds(new Set())}
                                quickSelects={totalCount > items.length ? [{
                                    label: '全选全部筛选结果',
                                    ariaLabel: '全选全部筛选结果',
                                    count: totalCount,
                                    disabled: totalCount === 0 || moveBusy || Boolean(bulkDownloadProgress),
                                    onClick: selectAllFiltered,
                                }] : undefined}
                                onExit={exitSelectionMode}
                                actions={[
                                    ...(selectedIds.size === 2 ? [{
                                        label: '对比',
                                        ariaLabel: '图片对比',
                                        icon: loadingComparison ? <LoaderCircle className="animate-spin" /> : <Images />,
                                        disabled: loadingComparison || moveBusy || Boolean(bulkDownloadProgress),
                                        onClick: () => void compareSelected(),
                                    }] : []),
                                    {
                                        label: '收藏',
                                        ariaLabel: '收藏选中',
                                        icon: <Heart />,
                                        disabled: !selectedIds.size || selectionFavoritePending || moveBusy || Boolean(bulkDownloadProgress),
                                        onClick: () => void handleBulkFavorite(true),
                                    },
                                    {
                                        label: '取消收藏',
                                        ariaLabel: '取消收藏',
                                        icon: <HeartOff />,
                                        disabled: !selectedIds.size || selectionFavoritePending || moveBusy || Boolean(bulkDownloadProgress),
                                        onClick: () => void handleBulkFavorite(false),
                                    },
                                    {
                                        label: '添加到风格串',
                                        ariaLabel: '添加到风格串',
                                        icon: <Layers />,
                                        disabled: !selectedIds.size || moveBusy || linkingStyleChain || Boolean(bulkDownloadProgress),
                                        onClick: () => setLinkStyleTarget({ ids: Array.from(selectedIds), fromSelection: true }),
                                    },
                                    {
                                        label: bulkDownloadProgress ? '停止下载' : '下载',
                                        ariaLabel: bulkDownloadProgress ? '停止下载' : '下载选中',
                                        icon: bulkDownloadProgress ? <LoaderCircle className="animate-spin" /> : <Download />,
                                        badge: bulkDownloadProgress ? `${bulkDownloadProgress.completed}/${bulkDownloadProgress.total}` : undefined,
                                        disabled: (!selectedIds.size && !bulkDownloadProgress) || moveBusy,
                                        onClick: () => bulkDownloadProgress ? bulkDownloadAbortRef.current?.abort() : void handleBulkDownload(),
                                    },
                                    {
                                        label: '移入回收站',
                                        ariaLabel: '移入回收站',
                                        icon: <Trash2 />,
                                        tone: 'danger',
                                        disabled: !selectedIds.size || moveBusy || Boolean(bulkDownloadProgress) || moveCapability !== 'remote',
                                        onClick: () => void handleBulkDelete(),
                                    },
                                ]}
                            />
                        ) : (
                            <ToolbarButton aria-label={t("批量选择图片")} title={t("批量选择图片")} onClick={() => { setSelectionMode(true); setSelectedIds(new Set()); setShowCleanMenu(false); }} disabled={migrationProgress !== null} className="history-icon-compact max-md:hidden lg:min-w-[92px]">
                                <ListChecks /><span className="history-button-label">{t("多选")}</span>
                            </ToolbarButton>
                        )}
                        {newImageCount > 0 && <ToolbarButton aria-label={t("新增 {0} 张图片 · 查看最新", [newImageCount])} title={t("新增 {0} 张图片 · 查看最新", [newImageCount])} onClick={showNewImages} className="history-new-image-action !px-2.5"><span className="history-new-image-label">{t("新图")}</span><span className="tabular-nums">+{newImageCount}</span></ToolbarButton>}
                        <ToolbarButton aria-label={t("回收站")} title={t("回收站")} onClick={openRecycleBin} disabled={moveBusy} className="mobile-browse-action history-icon-compact">
                            <Trash2 /><span className="history-button-label">{t("回收站")}</span>
                        </ToolbarButton>
                        <div ref={managementAnchorRef} className="relative">
                            <IconButton active={showCleanMenu} label={newImageCount ? t("更多操作，新增 {0} 张图片", [newImageCount]) : t("更多操作")} title={migrationProgress ? migrationProgress.total > 0 ? t("正在迁移浏览器历史 {0}/{1}，请勿关闭页面…", [migrationProgress.current, migrationProgress.total]) : t("正在检查浏览器历史…") : t("更多操作")} className="history-management-button relative" onClick={() => setShowCleanMenu(value => !value)} disabled={migrationProgress !== null} aria-expanded={showCleanMenu} aria-haspopup="dialog">
                                {migrationProgress ? <span role="status" aria-label={t("历史迁移进度")}><LoaderCircle className="animate-spin" /></span> : <MoreVertical />}
                                {isMobileViewport && <MobileUpdateDot position="left-1 top-1" />}
                                {newImageCount > 0 && <span aria-hidden="true" className="history-new-image-badge">{newImageCount > 99 ? '99+' : '+' + newImageCount}</span>}
                            </IconButton>
                            {showCleanMenu && !isMobileViewport && (
                                <AnchoredToolbarPopover anchorRef={managementAnchorRef} title={t("更多操作")} width={256} onClose={() => setShowCleanMenu(false)}>
                                    <button
                                        type="button"
                                        disabled={totalCount === 0} onClick={openExportModal}
                                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm border-b border-gray-200 mb-2 pb-3 dark:border-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40"
                                    >
                                        <Download className="h-4 w-4" />{t("导出历史图片…")}</button>
                                    <button
                                        type="button"
                                        disabled={moveBusy || moveCapability !== 'remote'} onClick={() => handleCleanMenuClick('days')}
                                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-800"
                                    >
                                        <Clock3 className="h-4 w-4" />{t("按时间清理历史…")}</button>
                                    <button
                                        type="button"
                                        disabled={moveBusy || moveCapability !== 'remote'} onClick={() => handleCleanMenuClick('count')}
                                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-800"
                                    >
                                        <Layers className="h-4 w-4" />{t("按数量保留最新…")}</button>
                                    <button
                                        type="button"
                                        disabled={moveBusy || moveCapability !== 'remote'} onClick={handleClearAll}
                                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm border-t border-gray-200 mt-2 pt-3 dark:border-gray-800 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                                    >
                                        <Trash2 className="h-4 w-4" />{t("全部移入回收站…")}</button>
                                </AnchoredToolbarPopover>
                            )}
                        </div>
                    </div>
                </div>
            </WorkspaceToolbar>

            <ImagePreviewPortal><MobileBottomSheet open={showCleanMenu && isMobileViewport} title={t("更多操作")} onClose={() => setShowCleanMenu(false)}>
                <div className="space-y-2">
                            {newImageCount > 0 && <ToolbarButton className="w-full" onClick={() => { setShowCleanMenu(false); showNewImages(); }}>{t("新增 {0} 张图片 · 查看最新", [newImageCount])}</ToolbarButton>}
                            <button onClick={() => { setSelectionMode(true); setSelectedIds(new Set()); setShowCleanMenu(false); }} className="mobile-touch w-full rounded-xl bg-indigo-50 px-4 text-left text-sm font-bold text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-300">{t("批量选择图片")}</button>
                            <button disabled={totalCount === 0} onClick={openExportModal} className="appearance-group mobile-touch w-full rounded-xl bg-gray-100 px-4 text-left text-sm font-medium dark:bg-gray-800 disabled:opacity-40">{t("导出历史图片…")}</button>
                            <button onClick={() => handleCleanMenuClick('days')} className="appearance-group mobile-touch w-full rounded-xl bg-gray-100 px-4 text-left text-sm dark:bg-gray-800">{t("按时间移入回收站…")}</button>
                            <button onClick={() => handleCleanMenuClick('count')} className="appearance-group mobile-touch w-full rounded-xl bg-gray-100 px-4 text-left text-sm dark:bg-gray-800">{t("只保留最近指定数量")}</button>
                            <button disabled={moveBusy || moveCapability !== 'remote'} onClick={handleClearAll} className="mobile-touch w-full rounded-xl bg-red-50 px-4 text-left text-sm font-bold text-red-600 dark:bg-red-950/40 dark:text-red-400">{t("全部移入回收站…")}</button>
                </div>
                <MobileSettingsAction />
            </MobileBottomSheet></ImagePreviewPortal>

            </WorkspaceChrome>
            <div ref={historyScrollRef} onScroll={() => { onScrollRestore(); bookmarkTracker.onScrollTrack(); }} className="workspace-scroll-viewport flex-1 overflow-y-auto p-4 md:p-6 pb-20">
                {(moveCapability === 'requires-remote-migration' || migrationArchive?.error) && <div role="status" className="mb-4 space-y-2 text-sm"><p>{t('请先完成本地历史迁移，再使用回收站清理')}</p>{migrationArchive?.error && <p className="break-words">{migrationArchive.error}</p>}<div className="flex flex-wrap gap-2">{migrationArchive && <ToolbarButton onClick={() => setShowMigrationArchive(true)}>{t('浏览器历史只读档案')}</ToolbarButton>}<ToolbarButton disabled={migrationProgress !== null} onClick={() => void retryMigration()}>{t('重试迁移')}</ToolbarButton></div></div>}
                {isLoading && items.length > 0 && <InlineSpinner label={t('加载中…')} className="mb-4 w-full" />}
                {isLoading && items.length === 0 ? (
                    <PageSpinner />
                ) : loadFailed && items.length === 0 ? null : items.length === 0 ? (
                    <EmptyState
                        className="h-full py-10"
                        icon={favoriteOnly ? <Heart className="h-8 w-8" /> : <Clock3 className="h-8 w-8" />}
                        title={browseQuery.from || browseQuery.to || browseQuery.search || browseQuery.model || browseQuery.operation || browseQuery.source ? t("没有符合条件的历史图片") : favoriteOnly ? t("还没有收藏历史图片") : resolveHistoryFavoriteFilter(browseQuery) === 'unfavorited' ? t("没有未收藏的历史图片") : t("暂无生成记录")}
                        action={browseQuery.from || browseQuery.to || browseQuery.search || browseQuery.model || browseQuery.operation || browseQuery.source ? <ToolbarButton onClick={() => { if (searchTimerRef.current !== null) { window.clearTimeout(searchTimerRef.current); searchTimerRef.current = null; } applyBrowseQuery({ sort: 'newest', seed: undefined }); }}>{t("清除筛选")}</ToolbarButton> : undefined}
                    />
                ) : (
                    <>
                        <div className="space-y-6">
                          {historyGroups.map((group, index) => (
                            <HistoryGroupSection
                              key={group.key}
                              groupKey={group.key}
                              label={group.label}
                              items={group.items}
                              scrollRootRef={historyScrollRef}
                              heightCacheRef={historyGroupHeightsRef}
                              viewActiveRef={viewActiveRef}
                              initiallyMounted={index < 3 || group.key === 'ordered'}
                              forceMounted={group.key === 'ordered' || (activeAnchorId !== null && group.items.some(item => item.id === activeAnchorId))}
                              imageDisplay={imageDisplay}
                              columns={masonryColumns}
                              estimateItemHeight={estimateHistoryCardHeight}
                              renderItem={renderHistoryCard}
                            />
                          ))}
                        </div>
                        {/* 底部分页信息：跳页已移到顶栏，这里只报当前范围与加载状态。 */}
                        <div className="mt-12 md:mt-16">
                            {totalCount > 0 && <div ref={historyPageSentinelRef} data-history-load-more="true" className="h-1 w-full" aria-hidden="true" />}
                            <div className="flex flex-col items-center justify-center py-6">
                                {appendFailed && <ToolbarButton onClick={() => { setAppendFailed(false); void appendNextPage(); }}>{t("加载更多失败 · 重试")}</ToolbarButton>}
                                {isLoading || isAppending ? (
                                    <InlineSpinner label={t('加载中…')} />
                                ) : (
                                    <div className="text-sm text-gray-500 dark:text-gray-400 text-center">
                                        <p>{t("当前显示第 {0} - {1} 张", [getDisplayedRange().start, getDisplayedRange().end])}</p>
                                        {items.length >= totalCount && <p className="mt-1">{t('已全部加载')}</p>}
                                    </div>
                                )}
                            </div>
                        </div>
                    </>
                )}
            </div>

            {/* 大图浏览保持同一查询索引，常用操作置顶，长参数可收起。 */}
            {lightbox && <HistoryImageViewer
                item={lightbox}
                index={Math.max(0, dateRangeRef.current.orderIds?.indexOf(lightbox.id) ?? 0)}
                total={totalCount}
                navigating={isNavigating || isPreparingImport || moveBusy}
                deleteLabel="移入回收站"
                deleteDisabled={moveCapability !== 'remote'}
                favoritePending={pendingFavoriteIds.has(lightbox.id)}
                detailsOpen={detailsOpen}
                onDetailsChange={setDetailsOpen}
                onNavigate={delta => void navigateToHistoryIndex((dateRangeRef.current.orderIds?.indexOf(lightbox.id) ?? 0) + delta)}
                onClose={closeLightbox}
                onFavorite={() => handleFavorite(lightbox)}
                onDelete={() => void handleDelete(lightbox.id)}
                filename={getDownloadFilename(lightbox.createdAt)}
                notify={notify}
            >
                            <div className="flex-shrink-0 space-y-3" role="group" aria-label={t("历史图片操作")}>
                                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
                                    <span className="shrink-0 text-sm font-semibold">{t("导入模式")}</span>
                                    <ToolbarSelect label={t("实验室导入模式")} containerClassName="min-w-0 w-full" value={targetImportMode} disabled={isPreparingImport} onChange={event => { setImportMode(event.target.value as GenerationMode); setReuseEditMask(false); }}>
                                        <option value="text-to-image">{t("文生图")}</option>
                                        <option value="image-to-image">{t("图生图")}</option>
                                        <option value="inpaint">{t("局部重绘")}</option>
                                        <option value="outpaint">{t("扩图")}</option>
                                    </ToolbarSelect>
                                </div>
                                {canReuseEditMask && <label className="flex items-center gap-2 text-sm">
                                    <input type="checkbox" checked={reuseEditMask} disabled={isPreparingImport} onChange={event => setReuseEditMask(event.target.checked)} />
                                    {t("复用原蒙版")}</label>}
                                <div className="@container grid grid-flow-col grid-cols-1 auto-cols-max gap-2">
                                    <ToolbarButton tone="primary" className="min-w-0" onClick={handleImportToLab} disabled={isPreparingImport} aria-busy={isPreparingImport}>
                                        {isPreparingImport ? <LoaderCircle className="animate-spin" /> : <FlaskConical />}
                                        <span className="truncate">{isPreparingImport ? t("导入中…") : t("导入到实验室")}</span>
                                    </ToolbarButton>
                                    {onViewTrajectory && <ToolbarButton className="min-w-[44px]" aria-label={t('创作轨迹')} title={t('创作轨迹')} disabled={isPreparingImport}
                                        onClick={() => { trajectoryTarget.current = lightbox; closeLightbox(); }}>
                                        <GitFork /><span className="hidden @[17rem]:inline">{t('轨迹')}</span>
                                    </ToolbarButton>}
                                </div>
                                <ToolbarButton className="w-full" onClick={() => void handleUpscale(lightbox)} disabled={isPreparingImport || Boolean(upscalingId) || !upscaleSupported(lightbox.params?.width, lightbox.params?.height)} aria-busy={upscalingId === lightbox.id}
                                    title={upscaleSupported(lightbox.params?.width, lightbox.params?.height) ? undefined : t("这张图超过官方 {0} 像素上限，无法放大", [String(UPSCALE_MAX_AREA)])}>
                                    {upscalingId === lightbox.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Maximize2 className="h-4 w-4" />}
                                    {upscalingId === lightbox.id ? t("正在放大…") : t("官方放大 {0} 倍", [String(NAI_UPSCALE_FACTOR)])}
                                </ToolbarButton>
                                {!isSystemManagedHistorySource(lightbox.sourceChainId) && (
                                    <ToolbarButton
                                        className="w-full"
                                        onClick={() => setLinkStyleTarget({
                                            ids: [lightbox.id],
                                            currentChainId: lightbox.sourceChainType === 'style' ? lightbox.sourceChainId : undefined,
                                        })}
                                        disabled={moveBusy || linkingStyleChain}
                                    >
                                        <Layers className="h-4 w-4" />
                                        {lightbox.sourceChainType === 'style' && lightbox.sourceChainName
                                            ? <span className="truncate" title={lightbox.sourceChainName}>{t('添加到风格串 · 当前：{0}', [lightbox.sourceChainName])}</span>
                                            : t('添加到风格串')}
                                    </ToolbarButton>
                                )}
                            </div>
                            <div className="space-y-4">
                                <details open className="rounded-lg border border-gray-200 p-3 dark:border-gray-700"><summary className="mb-3 cursor-pointer text-xs font-semibold">{t("提示词与生成参数")}</summary><ParamsViewer
                                    params={lightbox.params}
                                    prompt={lightbox.prompt}
                                    negativePrompt={getHistoryNegativePrompt(lightbox)}
                                    edit={lightbox.edit}
                                    notify={notify}
                                /></details>
                            </div>

            </HistoryImageViewer>}

            {/* Clean Modal */}
            {showCleanModal && (<ImagePreviewPortal>
                <div role="dialog" aria-modal="true" aria-label={t("确认清理历史")} className="fixed inset-0 z-[1250] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                    <div className="appearance-panel bg-white dark:bg-gray-900 rounded-2xl p-6 max-h-[calc(100dvh-2rem)] max-w-sm w-full overflow-y-auto shadow-2xl border border-gray-200 dark:border-gray-800">
                        <h3 className="mb-4 flex items-center gap-2 text-xl font-bold text-gray-900 dark:text-white"><AlertTriangle className="h-5 w-5 text-amber-500" />{t("确认清理")}</h3>
                        <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                            {cleanMode === 'days'
                                ? t("将 {0} 天前的 {1} 张图片移入回收站", [Math.floor(cleanDays), cleanPreviewLabel])
                                : t("保留最近 {1} 张，其余可移入 {0} 张", [cleanPreviewLabel, Math.floor(cleanCount)])
                            }
                        </p>
                        {cleanPreview === 'error' && <p role="alert" className="text-xs text-red-500 mb-2">{t("读取失败，请重试")}</p>}
                        {cleanPreview && cleanPreview !== 'error' && <div role="region" aria-label={t('{0}预览', [t('清理')])} tabIndex={0} className="mb-3 max-h-[40dvh] overflow-y-auto">
                            <p className="whitespace-pre-wrap break-words text-xs">{movePreviewMessage(cleanPreview)}</p>
                        </div>}
                        <div className="mb-4">
                            {cleanMode === 'days' ? (
                                <div>
                                    <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t("天数")}</label>
                                    <input
                                        type="number"
                                        min="1"
                                        value={cleanDays}
                                        onChange={e => {
                                            const value = Number(e.target.value);
                                            setCleanDays(value);
                                            refreshCleanPreview('days', value);
                                        }}
                                        className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-sm outline-none dark:text-white"
                                    />
                                </div>
                            ) : (
                                <div>
                                    <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t("保留数量")}</label>
                                    <input
                                        type="number"
                                        min="1"
                                        value={cleanCount}
                                        onChange={e => {
                                            const value = Number(e.target.value);
                                            setCleanCount(value);
                                            refreshCleanPreview('count', value);
                                        }}
                                        className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-sm outline-none dark:text-white"
                                    />
                                </div>
                            )}
                        </div>
                        <div className="flex gap-2">
                            <button
                                onClick={requestCloseCleanModal}
                                className="appearance-group flex-1 py-2 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 rounded-xl font-bold"
                            >
                                {t("取消")}</button>
                            <button
 onClick={handleCleanConfirm}
                                disabled={moveBusy || !cleanPreview || cleanPreview === 'error' || !Number.isFinite(cleanMode === 'days' ? cleanDays : cleanCount) || (cleanMode === 'days' ? cleanDays : cleanCount) < 1}
                                className="flex-1 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {t("确认移入回收站")}</button>
                        </div>
                    </div>
                </div>
            </ImagePreviewPortal>)}

        </div>
        {showExportModal && <HistoryExportDialog
            open
            onClose={() => setShowExportModal(false)}
            currentQuery={browseQuery}
            filteredCount={totalCount}
            filteredOrderIds={dateRangeRef.current.orderIds}
            notify={notify}
        />}
        {linkStyleTarget && <HistoryLinkChainDialog
            open
            count={linkStyleTarget.ids.length}
            currentChainId={linkStyleTarget.currentChainId}
            chains={chains}
            busy={linkingStyleChain}
            onSelect={handleConfirmLinkStyleChain}
            onClose={() => setLinkStyleTarget(null)}
        />}
        {showMigrationArchive && migrationArchive && <RecycleBinPanel archive={migrationArchive} onRetryMigration={retryMigration} onBack={() => setShowMigrationArchive(false)} notify={notify} />}
        {showRecycleBin && !showMigrationArchive && <RecycleBinPanel onBack={() => setShowRecycleBin(false)} notify={notify} />}
    </>);
};

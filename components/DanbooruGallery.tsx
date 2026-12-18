import { useGalleryFrostedCaption } from '../services/appearancePreferences';
import { t, useLanguage, getLanguage } from '../services/i18n';
import React, { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, RefreshCw, ScanSearch, Search } from 'lucide-react';
import {
  DanbooruPost,
  DanbooruTagCategory,
  danbooruAllTags,
  danbooruPromptTags,
  danbooruService,
  resolveDanbooruQuery,
  buildDanbooruFilterQuery,
} from '../services/danbooruService';
import { db } from '../services/dbService';
import { copyTagText as copyText, externalImageAnalysis, externalImageDrafts, type ExternalImageTags } from '../services/externalImageTags';
import { IMPORT_SESSION_KEY, PendingImportData, type BaseImageImport } from '../services/metadataService';
import { Inspiration, NAIParams, User, type ImageEditOperation } from '../types';
import { mobileGalleryClassName, mobileGalleryStyle, useMobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { useStaleGuard } from './useStaleGuard';
import { EmptyState, IconButton, InlineSpinner, PageSpinner, ToolbarButton, ToolbarSearch, WorkspaceChrome, WorkspaceToolbar } from './DesignSystem';
import { ToolbarCountBadge } from './ToolbarCountBadge';
import { ListJumpButton } from './ListJumpButton';
import { DetailSidePanel, DetailImageStage, TagChipGroup } from './DetailPanel';
import { ExternalImageTools } from './ExternalImageTools';
import { ImageTaggerPanel } from './ImageTaggerPanel';
import { FilterPanelFooter, FilterToggleButton, TOOLBAR_FIELD_CLASS, TOOLBAR_LABEL_CLASS, TOOLBAR_MENU_CLASS, ToolbarPopover } from './ToolbarPopover';
import { useMobileHistoryLayer } from './MobileUI';
import { ShortestColumnMasonry, useMasonryColumnCount } from './ShortestColumnMasonry';
import { SmartImage } from './SmartImage';
import { createCardImagePrefetchController, findLoadedDisplayUrl } from '../services/imagePreload';
import { ImageShareOverlay } from './ImageShareActions';
import { PressRevealSurface } from './PressRevealSurface';
import { ImageLightbox } from './ImageLightbox';
import { getMobileOriginalUrl, selectThumbnailVariant } from '../services/mobileImageCache';
import { createMediaPrewarmSession } from '../services/mediaPrewarm';
import { galleryHistoryService, GalleryHistoryItem } from '../services/galleryHistoryService';
import { Clock } from 'lucide-react';
import { useGallerySelectionAnchor } from './useGallerySelectionAnchor';
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import { useGalleryLoadMore } from './useGalleryLoadMore';
import { matchesDanbooruImageFilters } from '../services/danbooruQuery';

interface DanbooruGalleryProps {
  active: boolean;
  selectionFocusEnabled?: boolean;
  currentUser: User;
  notify: (message: string, type?: 'success' | 'error') => void;
  onNavigateToPlayground: () => void;
  onRefreshInspiration?: () => void;
}

const PAGE_SIZE = 40;
const defaultParams: NAIParams = {
  width: 832,
  height: 1216,
  steps: 28,
  scale: 5,
  sampler: 'k_euler_ancestral',
  seed: undefined,
  qualityToggle: true,
  ucPreset: 4,
  characters: [],
  useCoords: false,
  variety: false,
  cfgRescale: 0,
};

const categoryLabels: Record<DanbooruTagCategory, string> = {
  artist: '画师',
  copyright: '作品',
  character: '角色',
  general: '普通',
  meta: '元数据',
};

const formatCount = (value: number) => new Intl.NumberFormat(getLanguage(), {
  notation: Math.abs(value) >= 10000 ? 'compact' : 'standard',
  maximumFractionDigits: 1,
}).format(value);

type DanbooruSort = 'rank' | 'score' | 'favcount' | 'latest';
type DanbooruRating = 'all' | 'g' | 's' | 'q' | 'e';
type DanbooruRatio = 'all' | 'portrait' | 'landscape' | 'square';

const getDanbooruHistoryKey = (item: { id: string }) => item.id;
const getDanbooruPostKey = (post: DanbooruPost) => String(post.id);
const isTinyDanbooruPreview = (url: string) => /\/180x180\//.test(url);

/** 小卡片优先拉取 previewUrl 避免走 850px+ sampleUrl；180px 极小图在高分屏大目标下保留 sampleUrl 防糊。 */
const resolveDanbooruCardSrc = (post: Pick<DanbooruPost, 'previewUrl' | 'sampleUrl'>, effectiveTargetPx: number) => {
  const preview = post.previewUrl || '';
  const sample = post.sampleUrl || '';
  if (!preview) return sample;
  if (!sample || preview === sample) return preview;
  if (effectiveTargetPx <= 480 && (!isTinyDanbooruPreview(preview) || effectiveTargetPx <= 240)) {
    return preview;
  }
  return sample;
};

export const DanbooruGallery: React.FC<DanbooruGalleryProps> = ({ active, selectionFocusEnabled = true, notify, onNavigateToPlayground, onRefreshInspiration }) => {
  useLanguage();
  const imageDisplay = useMobileImageDisplayPreferences('danbooru');
  const scrollRef = useRef<HTMLDivElement>(null);
  const galleryContentRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('order:rank');
  const [sort, setSort] = useState<DanbooruSort>('rank');
  const [rating, setRating] = useState<DanbooruRating>('all');
  const [ratio, setRatio] = useState<DanbooruRatio>('all');
  const [soloOnly, setSoloOnly] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historyItems, setHistoryItems] = useState<GalleryHistoryItem[]>([]);
  const [items, setItems] = useState<DanbooruPost[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [reverseOpen, setReverseOpen] = useState(false);
  useEffect(() => { setZoomOpen(false); }, [selectedId]);
  const prefetchRef = useRef<ReturnType<typeof createCardImagePrefetchController> | null>(null);
  if (!prefetchRef.current) prefetchRef.current = createCardImagePrefetchController();
  useEffect(() => () => { prefetchRef.current?.cancel(); }, []);
  const selectionAnchor = useGallerySelectionAnchor(scrollRef, galleryContentRef, selectedId, active, selectionFocusEnabled);
  const onScrollRestore = useKeepAliveScrollRestore(scrollRef, 'danbooru', { skipRestore: selectionAnchor.hasAnchor });
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(active);
  const [isAppending, setIsAppending] = useState(false);
  const [error, setError] = useState('');
  const retryLoad = useRef<(() => Promise<void>) | null>(null);
  const [appendError, setAppendError] = useState('');
  const loadedRef = useRef(false);
  // 追加模式状态：当前查询/页码的同步镜像（防并发与跳页竞态）。
  const queryRef = useRef(query);
  const pageRef = useRef(page);
  const appendingRef = useRef(false);
  const loadGuard = useStaleGuard();
  const loadSeqRef = useRef(0);
  const activeRef = useRef(active); activeRef.current = active;
  const requestController = useRef<AbortController | null>(null);
  const prewarm = useRef<ReturnType<typeof createMediaPrewarmSession> | null>(null);
  if (!prewarm.current) prewarm.current = createMediaPrewarmSession();
  const nextPagePrefetchRef = useRef<{ query: string; page: number; controller: AbortController; promise: Promise<Awaited<ReturnType<typeof danbooruService.search>> | null> } | null>(null);

  const scheduleNextPagePrefetch = (query: string, page: number, hasMore: boolean) => {
    if (!activeRef.current || !hasMore || showHistory) return;
    const existing = nextPagePrefetchRef.current;
    if (existing && existing.query === query && existing.page === page + 1) return;
    existing?.controller.abort();
    const controller = new AbortController();
    const seq = loadSeqRef.current;
    const promise = danbooruService.search({ query, page: page + 1, limit: PAGE_SIZE, signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted || !activeRef.current || !loadGuard.isCurrent(seq)) return null;
        prewarmSources(result.items.map(item => resolveDanbooruCardSrc(item, estimateCardTargetPx())), seq);
        return result;
      })
      .catch(() => null);
    nextPagePrefetchRef.current = { query, page: page + 1, controller, promise };
  };

  const consumeNextPagePrefetch = (query: string, page: number) => {
    const prefetch = nextPagePrefetchRef.current;
    if (!prefetch || prefetch.query !== query || prefetch.page !== page) return null;
    return prefetch.promise.finally(() => {
      if (nextPagePrefetchRef.current === prefetch) nextPagePrefetchRef.current = null;
    });
  };

  const selected = useMemo(() => items.find(item => item.id === selectedId) || null, [items, selectedId]);
  const closeMobileDetail = useMobileHistoryLayer(Boolean(selected), () => { selectionAnchor.preserveOnClose(); setSelectedId(null); }, 'danbooru-detail');

  // 只预热下一页的前两行；当前屏幕由 SmartImage 的显示请求优先加载。
  const prewarmSources = (sources: string[], seq: number) => {
    requestAnimationFrame(() => {
      if (!activeRef.current || !loadGuard.isCurrent(seq)) return;
      const frame = scrollRef.current?.querySelector<HTMLElement>('.mobile-gallery-frame');
      const width = frame?.clientWidth || 160;
      const columns = Math.max(1, Math.round((scrollRef.current?.clientWidth || window.innerWidth) / width));
      const variant = selectThumbnailVariant(width * Math.max(1, window.devicePixelRatio || 1));
      prewarm.current?.enqueue(sources.filter(Boolean).slice(0, Math.min(18, columns * 2)), variant);
    });
  };
  const cancelBackground = () => {
    requestController.current?.abort();
    nextPagePrefetchRef.current?.controller.abort();
    nextPagePrefetchRef.current = null;
    prewarm.current?.cancel();
    appendingRef.current = false;
    setIsAppending(false);
  };

  // 记录足迹
  useEffect(() => {
    if (selected) {
      galleryHistoryService.recordView({
        id: `danbooru:${selected.id}`,
        source: 'danbooru',
        sourceId: selected.id,
        title: selected.tags.character[0] || selected.tags.artist[0] || `#${selected.id}`,
        artistName: selected.tags.artist[0],
        previewUrl: selected.previewUrl,
        sampleUrl: selected.sampleUrl,
        tags: danbooruPromptTags(selected).split(', ').filter(Boolean),
        width: selected.width,
        height: selected.height,
        score: selected.score,
        bookmarks: selected.favCount,
      });
    }
  }, [selected]);

  const loadHistory = () => {
    loadSeqRef.current = loadGuard.begin();
    cancelBackground();
    setLoading(false);
    const history = galleryHistoryService.getHistory('danbooru');
    setHistoryItems(history);
    setShowHistory(true);
  };

  const beginLoad = () => {
    const seq = loadGuard.begin();
    loadSeqRef.current = seq;
    cancelBackground();
    requestController.current = new AbortController();
    setLoading(true);
    retryLoad.current = null;
    setError('');
    setAppendError('');
    return seq;
  };

  const load = async (nextQuery = query, nextPage = page, mySeq = beginLoad()) => {
    setShowHistory(false);
    try {
      const result = await danbooruService.search({ query: nextQuery, page: nextPage, limit: PAGE_SIZE, signal: requestController.current?.signal });
      if (!activeRef.current || !loadGuard.isCurrent(mySeq)) return;
      setItems(result.items);
      setHasMore(result.hasMore);
      setQuery(result.query);
      setPage(result.page);
      queryRef.current = result.query;
      pageRef.current = result.page;
      setSelectedId(current => result.items.some(item => item.id === current) ? current : null);
      loadedRef.current = true;
      scheduleNextPagePrefetch(result.query, result.page, result.hasMore);
      requestAnimationFrame(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; });
    } catch (loadError) {
      if (!loadGuard.isCurrent(mySeq)) return;
      const message = loadError instanceof Error ? loadError.message : 'Danbooru 查询失败';
      retryLoad.current = () => load(nextQuery, nextPage);
      setError(message);
      notify(message, 'error');
    } finally {
      // 过期的旧加载不得提前关掉新加载的 spinner（会重建触底哨兵、提前打开追加闸门）
      if (loadGuard.isCurrent(mySeq)) setLoading(false);
    }
  };

  const handleApplyFilter = async (overrides: {
    sort?: DanbooruSort;
    rating?: DanbooruRating;
    ratio?: DanbooruRatio;
    soloOnly?: boolean;
    inputVal?: string;
  } = {}) => {
    const s = overrides.sort !== undefined ? overrides.sort : sort;
    const r = overrides.rating !== undefined ? overrides.rating : rating;
    const rat = overrides.ratio !== undefined ? overrides.ratio : ratio;
    const solo = overrides.soloOnly !== undefined ? overrides.soloOnly : soloOnly;
    const term = overrides.inputVal !== undefined ? overrides.inputVal : input;
    // 序号覆盖翻译、下载及追加整个链路，慢词典响应也不得发起过期查询。
    const mySeq = beginLoad();
    setShowHistory(false);

    if (overrides.sort !== undefined) setSort(s);
    if (overrides.rating !== undefined) setRating(r);
    if (overrides.ratio !== undefined) setRatio(rat);
    if (overrides.soloOnly !== undefined) setSoloOnly(solo);

    try {
      const resolvedTag = term.trim() ? await resolveDanbooruQuery(term.trim()) : '';
      if (!loadGuard.isCurrent(mySeq)) return;
      const finalQuery = buildDanbooruFilterQuery({
        query: resolvedTag,
        sort: s,
        rating: r,
        ratio: rat,
        subject: solo ? 'solo' : 'all',
      });
      await load(finalQuery || 'order:rank', 1, mySeq);
    } catch (e: any) {
      if (!loadGuard.isCurrent(mySeq)) return;
      const message = e?.message || '筛选查询失败';
      retryLoad.current = () => handleApplyFilter(overrides);
      setError(message);
      // 请求还未发出时保留原筛选，避免界面宣称已应用无效条件。
      setSort(sort); setRating(rating); setRatio(ratio); setSoloOnly(soloOnly);
      notify(message, 'error');
    } finally {
      if (loadGuard.isCurrent(mySeq)) setLoading(false);
    }
  };

  // 排行榜与名额不足的 solo 查询在本地筛选；边界与普通搜索的上游条件一致。
  const hasLocalFilter = !showHistory && (rating !== 'all' || ratio !== 'all' || soloOnly);
  const displayedItems = useMemo(() => {
    if (showHistory) return items;
    return items.filter(post => matchesDanbooruImageFilters(post, { rating, ratio, subject: soloOnly ? 'solo' : 'all' }));
  }, [items, rating, ratio, showHistory, soloOnly]);
  // 自动加载：把下一页内容追加到当前列表下方，失败后等待用户显式重试。
  const appendNextPage = async () => {
    if (appendingRef.current || loading) return;
    const beforePage = pageRef.current;
    const beforeQuery = queryRef.current;
    const beforeSeq = loadSeqRef.current;
    appendingRef.current = true;
    setIsAppending(true);
    setAppendError('');
    try {
      // 优先消费投机预取的下一页（预取失败则回退正常请求）
      const prefetched = await consumeNextPagePrefetch(beforeQuery, beforePage + 1);
      if (!activeRef.current || !loadGuard.isCurrent(beforeSeq)) return;
      const result = prefetched || await danbooruService.search({ query: beforeQuery, page: beforePage + 1, limit: PAGE_SIZE, signal: requestController.current?.signal });
      // 加载期间用户搜索/跳页：丢弃本次结果，避免拼接到错误列表上。
      if (!activeRef.current || !loadGuard.isCurrent(beforeSeq) || pageRef.current !== beforePage || queryRef.current !== beforeQuery) return;
      setItems(previous => {
        const ids = new Set(previous.map(post => post.id));
        return [...previous, ...result.items.filter(post => !ids.has(post.id))];
      });
      setHasMore(result.hasMore);
      setPage(result.page);
      pageRef.current = result.page;
      // 延续下一页元数据预取，图片只预热前两行。
      scheduleNextPagePrefetch(beforeQuery, result.page, result.hasMore);
    } catch (appendError) {
      if (!loadGuard.isCurrent(beforeSeq)) return;
      const message = appendError instanceof Error ? appendError.message : 'Danbooru 加载失败';
      setAppendError(message);
      notify(message, 'error');
    } finally {
      if (loadGuard.isCurrent(beforeSeq)) {
        appendingRef.current = false;
        setIsAppending(false);
      }
    }
  };

  useEffect(() => {
    if (!active) {
      loadSeqRef.current = loadGuard.begin(); cancelBackground(); setLoading(false);
    } else if (!loadedRef.current) void load(queryRef.current, pageRef.current);
    else {
      requestController.current = new AbortController();
      scheduleNextPagePrefetch(queryRef.current, pageRef.current, hasMore);
    }
    return () => cancelBackground();
    // 隐藏保留已完成列表，返回时只恢复下一页预取。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // 滚动接近列表底部自动加载下一页（追加模式，与 Pixiv 相同的哨兵机制）：
  // 追加完成后若哨兵仍在视口（用户停在底部/快速滚动）会立即再触发，
  // 实现不间断连续加载；内容增长使哨兵移出视口后自然停止。
  const appendSentinelRef = useRef<HTMLDivElement>(null);
  useGalleryLoadMore(scrollRef, appendSentinelRef, active && !showHistory && hasMore && !loading && !isAppending && !error && !appendError, () => { void appendNextPage(); }, hasLocalFilter ? '2400px 0px' : '1200px 0px', page);

  // 瀑布流（masonry 布局时）：真实宽高比完整显示，最短列分配互相补齐。
  const masonryColumns = useMasonryColumnCount(imageDisplay, undefined, galleryContentRef, undefined, false, Boolean(selected));
  const estimateCardTargetPx = () => {
    const dpr = Math.max(1, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1);
    const frameWidth = galleryContentRef.current?.clientWidth
      ? galleryContentRef.current.clientWidth / Math.max(1, masonryColumns)
      : (typeof window !== 'undefined' ? Math.min(window.innerWidth, 1280) : 960) / Math.max(1, masonryColumns);
    return Math.ceil(Math.max(120, frameWidth) * dpr);
  };
  const cardTargetPx = estimateCardTargetPx();
  const selectedCardSrc = selected ? resolveDanbooruCardSrc(selected, cardTargetPx) : '';
  const selectedPlaceholderSrc = selected
    ? (findLoadedDisplayUrl(selectedCardSrc) ?? findLoadedDisplayUrl(selected.sampleUrl) ?? undefined)
    : undefined;
  const getPostRatio = (post: DanbooruPost) => {
    const ratio = Number(post.width) / Math.max(1, Number(post.height) || 1);
    return Number.isFinite(ratio) && ratio > 0 ? ratio : 0.75;
  };
  const frostedCaption = useGalleryFrostedCaption();
  const estimateDanbooruCardHeight = React.useCallback((post: DanbooruPost, columnWidth: number) => {
    const imageHeight = Math.max(1, columnWidth) / Math.max(0.1, getPostRatio(post));
    return imageHeight + (frostedCaption ? 2 : 52);
  }, [frostedCaption]);
  const estimateDanbooruHistoryHeight = React.useCallback((_item: unknown, columnWidth: number) => columnWidth * 1.5 + (frostedCaption ? 2 : 52), [frostedCaption]);

  const renderHistoryCard = (item: GalleryHistoryItem) => {
    const cardSrc = resolveDanbooruCardSrc(item, cardTargetPx);
    return (
    <PressRevealSurface as="article" key={item.id} data-gallery-work-id={item.sourceId} className={`appearance-group mobile-gallery-item gallery-image-card group relative flex-col overflow-hidden rounded-lg border bg-white transition-[filter,box-shadow,border-color] duration-150 dark:bg-gray-800 ${selectionFocusEnabled && selectedId !== null && selectedId !== Number(item.sourceId) ? 'brightness-[.7]' : ''} ${selectedId === Number(item.sourceId) ? 'border-indigo-500 ring-2 ring-indigo-500' : 'border-gray-200 dark:border-gray-700 hover:border-indigo-500'}`}>
      <button
        type="button"
        onPointerEnter={() => prefetchRef.current?.onPointerEnter(item.sampleUrl ? getMobileOriginalUrl(item.sampleUrl) : '')}
        onPointerLeave={() => prefetchRef.current?.onPointerLeave()}
        onPointerDown={() => prefetchRef.current?.onPointerDown(item.sampleUrl ? getMobileOriginalUrl(item.sampleUrl) : '')}
        onClick={() => {
          selectionAnchor.prepareSelection(Number(item.sourceId));
          const existing = items.find(p => p.id === Number(item.sourceId));
          if (existing) {
            setSelectedId(existing.id);
          } else {
            // 临时包装一个 post 以便在侧栏查看与操作
            const dummyPost: DanbooruPost = {
              id: Number(item.sourceId),
              score: item.score || 0,
              favCount: item.bookmarks || 0,
              rating: 's',
              fileExt: 'jpg',
              previewUrl: item.previewUrl,
              sampleUrl: item.sampleUrl,
              sourceUrl: item.sampleUrl,
              postUrl: `https://danbooru.donmai.us/posts/${item.sourceId}`,
              tags: {
                artist: item.artistName ? [item.artistName] : [],
                copyright: [],
                character: [item.title],
                general: item.tags,
                meta: [],
              },
              width: item.width || 800,
              height: item.height || 1200,
            };
            setItems(prev => [dummyPost, ...prev]);
            setSelectedId(dummyPost.id);
          }
        }}
        className="gallery-card-visual block w-full text-left"
      >
        <div className="appearance-media mobile-gallery-frame relative aspect-[3/4] overflow-hidden bg-gray-200 dark:bg-gray-800">
          <SmartImage src={cardSrc} alt={item.title} />
        </div>
        <div className="gallery-card-caption p-2.5">
          <p className="truncate text-xs font-bold">{item.title}</p>
          <p className="gallery-card-meta mt-1 truncate text-micro text-gray-500">{item.artistName || `Danbooru #${item.sourceId}`}</p>
        </div>
      </button>
      {item.sampleUrl && <ImageShareOverlay imageUrl={getMobileOriginalUrl(item.sampleUrl)} filename={`danbooru-${item.sourceId}.png`} favorite={{ imageUrl: item.sampleUrl, title: item.title, sourceType: 'danbooru', sourceId: String(item.sourceId), sourceUrl: 'https://danbooru.donmai.us/posts/' + encodeURIComponent(String(item.sourceId)) }} notify={notify} />}
    </PressRevealSurface>
    );
  };

  const renderDanbooruCard = (post: DanbooruPost) => {
    const title = post.tags.character[0] || post.tags.artist[0] || `#${post.id}`;
    const ratio = `${post.width || 3} / ${post.height || 4}`;
    const cardSrc = resolveDanbooruCardSrc(post, cardTargetPx);
    return (
      <PressRevealSurface as="article"
        key={post.id} data-gallery-work-id={post.id}
        data-safe-mode-work="true"
        className={`appearance-group mobile-gallery-item gallery-image-card group relative flex-col overflow-hidden rounded-lg border bg-white transition-[filter,box-shadow,border-color] duration-150 dark:bg-gray-800 ${selectionFocusEnabled && selectedId !== null && selectedId !== post.id ? 'brightness-[.7]' : ''} ${
          selectedId === post.id ? 'border-indigo-500 ring-2 ring-indigo-500' : 'border-gray-200 dark:border-gray-700 hover:border-indigo-500'
        }`}
      >
        <button
          type="button"
          onPointerEnter={() => prefetchRef.current?.onPointerEnter(post.sampleUrl ? getMobileOriginalUrl(post.sampleUrl) : '')}
          onPointerLeave={() => prefetchRef.current?.onPointerLeave()}
          onPointerDown={() => prefetchRef.current?.onPointerDown(post.sampleUrl ? getMobileOriginalUrl(post.sampleUrl) : '')}
          onClick={() => { selectionAnchor.prepareSelection(post.id); setSelectedId(post.id); }}
          className="gallery-card-visual block w-full text-left"
        >
          <div
            className="appearance-media mobile-gallery-frame relative aspect-[3/4] overflow-hidden bg-gray-200 dark:bg-gray-800"
            style={{ '--mobile-image-ratio': ratio } as React.CSSProperties}
          >
            <SmartImage src={cardSrc} alt={title.replaceAll('_', ' ')} />
            {!frostedCaption && <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/75 to-transparent px-2 pb-2 pt-8 text-micro text-white">
              <span>♥ {formatCount(post.favCount)}</span>
              <span>▲ {formatCount(post.score)}</span>
            </div>}
          </div>
          <div className="gallery-card-caption p-2.5">
            <p data-safe-mode-title="true" className="truncate text-xs font-bold">{title.replaceAll('_', ' ')}</p>
            <p className="gallery-card-meta mt-1 truncate text-micro text-gray-500">{post.tags.artist.slice(0, 2).join(', ').replaceAll('_', ' ') || `Danbooru #${post.id}`}</p>
            {frostedCaption && <div className="gallery-card-meta mt-1 flex justify-between text-micro"><span>♥ {formatCount(post.favCount)}</span><span>▲ {formatCount(post.score)}</span></div>}
          </div>
        </button>
        {post.sampleUrl && <ImageShareOverlay imageUrl={getMobileOriginalUrl(post.sampleUrl)} filename={`danbooru-${post.id}.${post.fileExt}`} favorite={collectionImage(post)} notify={notify} />}
      </PressRevealSurface>
    );
  };

  const importToPlayground = (prompt: string) => {
    const pending: PendingImportData = { prompt, negativePrompt: '', params: defaultParams, mode: 'append-prompt' };
    sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify(pending));
    notify('所选 Tag 已追加到实验室');
    onNavigateToPlayground();
  };

  /** 把当前作品图片作为底图送进实验室，与 Pixiv／AITag／法典详情同一套入口。 */
  const sendBaseImage = (operation: ImageEditOperation) => {
    if (!selected?.sampleUrl) return;
    try {
      const payload: BaseImageImport = { mode: 'base-image', imageEditOperation: operation, baseImageUrl: getMobileOriginalUrl(selected.sampleUrl) };
      sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify(payload));
      onNavigateToPlayground();
    } catch (error) {
      notify(error instanceof Error ? error.message : t('导入失败'), 'error');
    }
  };

  const collectionImage = (post: DanbooruPost) => ({ imageUrl: post.sampleUrl, sourceType: 'danbooru' as const, sourceId: String(post.id), sourceUrl: post.postUrl, title: post.tags.character[0] || post.tags.artist[0] || 'Danbooru #' + post.id, prompt: externalImageDrafts.get('danbooru:' + post.id + ':0')?.prompt || danbooruPromptTags(post), analysis: externalImageAnalysis(danbooruAllTags(post), 0, externalImageDrafts.get('danbooru:' + post.id + ':0')) });

  const saveReverseTags = async (post: DanbooruPost, reverse?: ExternalImageTags, existing?: Inspiration): Promise<Inspiration> => {
    if (!existing) throw new Error('请先收藏这张图片');
    const updates = { analysis: externalImageAnalysis(danbooruAllTags(post), 0, reverse, existing), ...(reverse ? { prompt: reverse.prompt } : {}) };
    await db.updateInspiration(existing.id, updates);
    onRefreshInspiration?.(); notify('已更新收藏库，原站与反推 Tag 分别保留');
    return { ...existing, ...updates };
  };

  const submitSearch = async (event?: FormEvent) => {
    event?.preventDefault();
    void handleApplyFilter({ inputVal: input });
  };

  return (
    <div className="workspace-canvas flex min-h-0 flex-1 flex-col bg-gray-50 dark:bg-gray-900">
      <WorkspaceChrome>
<WorkspaceToolbar>
        <ToolbarPopover title={t("Danbooru 筛选")} width={320} count={Number(sort !== 'rank') + Number(rating !== 'all') + Number(ratio !== 'all') + Number(soloOnly)}>
        <div className="space-y-3.5">
          <FilterToggleButton active={soloOnly} onClick={() => { void handleApplyFilter({ soloOnly: !soloOnly }); }}>
            {t("仅单人 (solo)")}
          </FilterToggleButton>
          <label className={TOOLBAR_LABEL_CLASS}>
            {t("排序方式")}<select
              value={sort}
              onChange={event => { void handleApplyFilter({ sort: event.target.value as DanbooruSort }); }}
              className={TOOLBAR_FIELD_CLASS}
            >
              <option value="rank">{t("综合热度")}</option>
              <option value="score">{t("高分榜")}</option>
              <option value="favcount">{t("收藏榜")}</option>
              <option value="latest">{t("最新")}</option>
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className={TOOLBAR_LABEL_CLASS}>
              {t("评级范围")}<select
                value={rating}
                onChange={event => { void handleApplyFilter({ rating: event.target.value as DanbooruRating }); }}
                className={TOOLBAR_FIELD_CLASS}
              >
                <option value="all">{t("全部评级")}</option>
                <option value="g">{t("全年龄 G")}</option>
                <option value="s">{t("微涩 S")}</option>
                <option value="q">{t("擦边 Q")}</option>
                <option value="e">R-18 E</option>
              </select>
            </label>
            <label className={TOOLBAR_LABEL_CLASS}>
              {t("画幅比例")}<select
                value={ratio}
                onChange={event => { void handleApplyFilter({ ratio: event.target.value as DanbooruRatio }); }}
                className={TOOLBAR_FIELD_CLASS}
              >
                <option value="all">{t("不限比例")}</option>
                <option value="portrait">{t("竖屏")}</option>
                <option value="landscape">{t("横屏")}</option>
                <option value="square">{t("方图")}</option>
              </select>
            </label>
          </div>
          <FilterPanelFooter onReset={() => void handleApplyFilter({ sort: 'rank', rating: 'all', ratio: 'all', soloOnly: false })} resetDisabled={sort === 'rank' && rating === 'all' && ratio === 'all' && !soloOnly} />
        </div>
        </ToolbarPopover>
        <ListJumpButton page={page} disabled={loading} onJump={target => { void load(queryRef.current, target); }} />
        <form onSubmit={submitSearch} className="min-w-0 flex-1"><ToolbarSearch value={input} trailing={loadedRef.current && <ToolbarCountBadge inline total={showHistory ? historyItems.length : rating !== 'all' || ratio !== 'all' || soloOnly ? Math.min(items.length, displayedItems.length) : items.length} loaded={showHistory ? undefined : items.length} />} onChange={event => setInput(event.target.value)} placeholder={t("输入中文或英文 Tag，回车搜索")} aria-label={t("搜索 Danbooru")} containerClassName="md:max-w-none!" /></form>
        <ToolbarButton aria-label={t("浏览足迹")} onClick={() => (showHistory ? void handleApplyFilter() : loadHistory())} tone={showHistory ? 'primary' : 'neutral'} className="mobile-touch !px-2.5 md:!px-3"><Clock /><span className="toolbar-responsive-label hidden md:inline">{t("足迹")}</span></ToolbarButton>
      </WorkspaceToolbar>

      </WorkspaceChrome>
      <div className={`aitag-split relative grid min-h-0 flex-1 grid-cols-1 ${selected ? 'lg:grid-cols-[minmax(0,1fr)_460px]' : ''}`}>
        <main ref={scrollRef} onScroll={() => { selectionAnchor.onScroll(); onScrollRestore(); }} className={`${selected ? 'hidden lg:block' : 'block'} workspace-scroll-viewport min-h-0 overflow-x-hidden overflow-y-auto p-3 md:p-5`}>
          <div ref={galleryContentRef}>
          {showHistory ? (
            <div className="mb-3 flex items-center justify-between text-xs text-gray-500">
              <span className="font-bold text-gray-700 dark:text-gray-200">{t("本地浏览足迹 ({0} 条)", [historyItems.length])}</span>
              <button
                type="button"
                onClick={() => {
                  galleryHistoryService.clear('danbooru');
                  setHistoryItems([]);
                }}
                className="text-red-500 hover:underline"
              >
                {t("清空足迹")}</button>
            </div>
          ) : (
            <div className="mb-3 flex items-center justify-between text-xs text-gray-500">
              <span>
                {query === 'order:rank'
                  ? t("综合热门推荐")
                  : query.startsWith('explore:popular_month')
                  ? t("高分榜 · 月度热门")
                  : query.startsWith('explore:popular_week')
                  ? t("收藏榜 · 本周精选")
                  : t("检索：{0}", [query.replaceAll('_', ' ')])}
              </span>
            </div>
          )}

          {error && !showHistory && <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
            <span>{t(error)}</span>
            {retryLoad.current && <ToolbarButton onClick={() => void retryLoad.current?.()}>{t('重试加载')}</ToolbarButton>}
          </div>}

          {showHistory ? (
            historyItems.length ? (
              imageDisplay.layout === 'masonry' ? (
                <ShortestColumnMasonry
                  stableColumns
                  items={historyItems}
                  columns={masonryColumns}
                  getItemKey={getDanbooruHistoryKey}
                  estimateItemHeight={estimateDanbooruHistoryHeight}
                  renderItem={renderHistoryCard}
                />
              ) : (
                <div className={`${mobileGalleryClassName(imageDisplay)} workspace-card-grid`} style={mobileGalleryStyle(imageDisplay, masonryColumns)}>
                  {historyItems.map(renderHistoryCard)}
                </div>
              )
            ) : (
              <EmptyState className="min-h-72 py-10" icon={<Clock className="h-8 w-8" />} title={t("暂无 Danbooru 浏览足迹")} />
            )
          ) : loading && !displayedItems.length ? (
            <PageSpinner />
          ) : displayedItems.length ? (
            imageDisplay.layout === 'masonry' ? (
              <ShortestColumnMasonry
                stableColumns
                items={displayedItems}
                columns={masonryColumns}
                getItemKey={getDanbooruPostKey}
                estimateItemHeight={estimateDanbooruCardHeight}
                renderItem={renderDanbooruCard}
              />
            ) : (
              <div className={`${mobileGalleryClassName(imageDisplay)} workspace-card-grid`} style={mobileGalleryStyle(imageDisplay, masonryColumns)}>
                {displayedItems.map(renderDanbooruCard)}
              </div>
            )
          ) : !loading && !error && (isAppending ? (
            <div className="flex min-h-72 items-center justify-center py-10">
              <InlineSpinner label={t('正在加载更多…')} />
            </div>
          ) : (
            <EmptyState className="min-h-72 py-10" icon={<Search className="h-8 w-8" />} title={t("没有找到匹配图片")} />
          ))}

          {!showHistory && !error && (!loading || displayedItems.length > 0) && (
            <div className="mt-5 flex flex-col items-center gap-3 pb-4">
              <div ref={appendSentinelRef} className="h-1 w-full" aria-hidden="true" />
              {isAppending && displayedItems.length > 0 && <InlineSpinner label={t('正在加载更多…')} className="text-xs" />}
              {appendError && <div role="alert" className="flex items-center gap-2 text-xs text-red-600 dark:text-red-300"><span>{appendError}</span><ToolbarButton onClick={() => void appendNextPage()}>{t('重试加载')}</ToolbarButton></div>}
              {hasMore
                ? <ToolbarButton onClick={() => void appendNextPage()} disabled={loading || isAppending}>{t('加载更多')}</ToolbarButton>
                : <span className="text-xs text-gray-500">{t('已全部加载')}</span>}
            </div>
          )}
          </div>
        </main>

        <DetailSidePanel
          open={Boolean(selected)}
          title={selected ? `Danbooru #${selected.id}` : t("作品详情")}
          sensitiveTitle
          subInfo={selected ? `${selected.width}×${selected.height} · ${selected.fileExt.toUpperCase()}` : undefined}
          sourceUrl={selected?.postUrl}
          onBack={closeMobileDetail}
          onClose={() => { selectionAnchor.preserveOnClose(); setSelectedId(null); }}
        >
          {selected ? <div className="space-y-4">
            <DetailImageStage pressResetKey={selected.id}>
              <button type="button" className="block w-full cursor-zoom-in" aria-label={t("放大查看：{0}", [`Danbooru #${selected.id}`])} onClick={() => setZoomOpen(true)}>
                <SmartImage
                  eager
                  src={selected.sampleUrl || selectedCardSrc}
                  placeholderSrc={selectedPlaceholderSrc}
                  upgradeSrc={selected.sampleUrl ? getMobileOriginalUrl(selected.sampleUrl) : undefined}
                  upgradeVariant="original"
                  alt={`Danbooru #${selected.id}`}
                  className="max-h-[62vh] w-full object-contain"
                />
              </button>
              {selected.sampleUrl && <ImageShareOverlay imageUrl={getMobileOriginalUrl(selected.sampleUrl)} filename={`danbooru-${selected.id}.${selected.fileExt}`} favorite={collectionImage(selected)} notify={notify} />}
            </DetailImageStage>
            {zoomOpen && <ImageLightbox
              src={selected.sampleUrl}
              placeholderSrc={selectedPlaceholderSrc}
              alt={`Danbooru #${selected.id}`}
              filename={`danbooru-${selected.id}.${selected.fileExt}`}
              favorite={collectionImage(selected)}
              notify={notify}
              onClose={() => setZoomOpen(false)}
            />}
            <ExternalImageTools key={`danbooru:${selected.id}`} source="danbooru"
              sourcePrompt={danbooruPromptTags(selected)} sourceCopy={danbooruAllTags(selected).join(', ')} onImport={importToPlayground} notify={notify}
              trailingAction={<>
                <ToolbarPopover label="用作底图" title={t('用作底图')} icon={<ImagePlus />} iconOnly iconTone="ghost" width={208} disabled={!selected.sampleUrl}>
                  {close => <>{([['image-to-image', '图生图'], ['inpaint', '局部重绘'], ['outpaint', '扩图']] as const).map(([operation, label]) => <button key={operation} type="button" className={TOOLBAR_MENU_CLASS} onClick={() => { close(); sendBaseImage(operation); }}><ImagePlus />{t(label)}</button>)}</>}
                </ToolbarPopover>
                <IconButton label={t("反推 Tag")} title={t("用本地模型反推这张图的 Tag")} tone="ghost" disabled={!selected.sampleUrl} onClick={() => setReverseOpen(true)}><ScanSearch /></IconButton>
              </>}
              sourceTags={<>
                {(Object.keys(categoryLabels) as DanbooruTagCategory[]).map(category => selected.tags[category].length > 0 && <section key={category}>
              <div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-black text-gray-700 dark:text-gray-200">{categoryLabels[category]} · {selected.tags[category].length}</h3><button type="button" onClick={() => void copyText(selected.tags[category].join(', ')).then(() => notify(`已复制${categoryLabels[category]} Tag`))} className="text-micro text-gray-500 hover:text-indigo-500">{t("复制")}</button></div>
              <TagChipGroup chips={selected.tags[category].map(tag => ({ label: tag.replaceAll('_', ' '), onClick: () => { setInput(tag); void handleApplyFilter({ inputVal: tag }); } }))} />
                </section>)}
              </>} />
            {reverseOpen && <ImageTaggerPanel contextual open onClose={() => setReverseOpen(false)} notify={notify}
              imageUrl={selected.sampleUrl ? getMobileOriginalUrl(selected.sampleUrl) : undefined} />}
          </div> : <div className="flex h-full items-center justify-center px-8 text-center text-sm text-gray-400">{t("选择作品")}</div>}
        </DetailSidePanel>
      </div>
    </div>
  );
};

import { PromptLibraryCaptureButton } from './PromptLibraryAccess';
import { ToolbarCountBadge } from './ToolbarCountBadge';
import { ListJumpButton } from './ListJumpButton';
import { SearchFilterChip, SearchFilterChips } from './SearchFilterChips';
import { useGalleryFrostedCaption } from '../services/appearancePreferences';
import { t, useLanguage } from '../services/i18n';
import { PressRevealSurface } from './PressRevealSurface';
import { ViewableImage } from './ImageLightbox';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AitagCacheStatus,
  AitagImage,
  AitagWorkDetail,
  AitagWorkSummary,
  aitagPromptHasArtistTags,
  aitagService,
  buildAitagChainDescription,
  buildAitagImageUrl,
  buildAitagPreviewUrl,
  extractAitagPrompt,
  getAitagGenerationLabels,
  getAitagMetadataText,
  getAitagModelLabel,
  getAitagSavedChainWorkIds,
  getAitagType,
  getAitagWorkAuthorId,
  getAitagWorkAuthorName,
  getAitagWorkModelLabels,
  getAitagWorkPromptTexts,
  getAitagWorkReferenceUsage,
  hasAitagLocalPromptTerms,
  matchesAitagAuthorFilter,
  matchesAitagPromptQuery,
  mergeAitagWorks,
  parseAitagAiJson,
  parseAitagPromptQuery,
} from '../services/aitagService';
import { getArtistSampleDictionary } from '../services/artistSamples';
import { normalizeRollArtistKey } from '../services/styleRollSeed';
import { normalizeChainTags } from '../services/chainTags';
import { IMPORT_SESSION_KEY, parseNovelAIMetadata, type BaseImageImport } from '../services/metadataService';
import { NAIParams, PromptChain, User, type ImageEditOperation } from '../types';
import { SmartImage } from './SmartImage';
import { createCardImagePrefetchController, findLoadedDisplayUrl } from '../services/imagePreload';
import { GalleryModelBadge } from './GalleryModelBadge';
import { ShortestColumnMasonry, useMasonryColumnCount } from './ShortestColumnMasonry';
import { useMobileHistoryLayer } from './MobileUI';
import { createUuid } from '../services/id';
import { mobileGalleryClassName, mobileGalleryStyle, useMobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { useStaleGuard } from './useStaleGuard';
import { Check, Copy, FlaskConical, ImagePlus, Layers, LoaderCircle, SaveAll, SquareArrowOutUpRight } from 'lucide-react';
import { IconButton, InlineSpinner, PageSpinner, ToolbarButton, ToolbarSearch, WorkspaceChrome, WorkspaceToolbar } from './DesignSystem';
import { DetailSidePanel } from './DetailPanel';
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import { useGalleryLoadMore } from './useGalleryLoadMore';
import { useGallerySelectionAnchor } from './useGallerySelectionAnchor';
import { FilterPanelFooter, FilterToggleButton, TOOLBAR_FIELD_CLASS, TOOLBAR_LABEL_CLASS, TOOLBAR_MENU_CLASS, ToolbarPopover } from './ToolbarPopover';
import { IMAGE_CARD_ACTION_CLASS, IMAGE_CARD_ACTION_TONE, ImageShareOverlay } from './ImageShareActions';
import { collectionSnapshot, subscribeCollection, aitagCollectionImages, type CollectionTarget } from '../services/collectionFavorites';
import { useNavigateAfterSave } from '../services/externalSavePreference';
import { buildMediaUrl, getMobileOriginalUrl } from '../services/mobileImageCache';

interface AitagGalleryProps {
  active: boolean;
  selectionFocusEnabled?: boolean;
  currentUser: User;
  notify: (msg: string, type?: 'success' | 'error') => void;
  onNavigateToPlayground: () => void;
  onNavigateToChains?: () => void;
  onCreateArtistChain: (chain: PromptChain, options?: { openEditor?: boolean }) => Promise<void>;
  onRefreshInspiration?: () => void;
  /** 当前风格串列表，用于筛选已保存到风格串的作品。 */
  chains?: PromptChain[];
}

const PAGE_SIZE = 60;
const FIRST_IMAGE_IDLE_DELAYS_MS = [1500, 3000, 6000];
/** 依赖元数据的筛选等待后台补齐首图信息的上限；超时或连续多轮零推进后按无法判断处理，不再阻挡后续加载。 */
const METADATA_WAIT_MS = 120_000;
const METADATA_STALL_IDLE_ROUNDS = 4;

const formatCount = (value?: number) => {
  const count = Number(value || 0);
  if (count >= 10000) return `${(count / 10000).toFixed(1).replace(/\.0$/, '')}w`;
  if (count >= 1000) return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(count);
};

const getPixivUrl = (work: AitagWorkSummary) => `https://www.pixiv.net/artworks/${work.id}`;
const getAitagUrl = (work: AitagWorkSummary) => `https://aitag.win/i/${work.id}`;
type AitagSort = 'new' | 'monthly';
type AitagCardCacheLevel = 'full' | 'first-image' | 'none';
type AitagCacheFilter = 'all' | 'full' | 'first-image' | 'favorite';
type AitagArtistFilter = 'all' | 'with' | 'without';
type AitagChainFilter = 'all' | 'saved' | 'unsaved';

/** 服务端查询条件签名：追加加载只接在同一组条件的结果之后。 */
const buildAitagQuerySignature = (q: string, prompt: string, author: string, sort: string, rankMonth: string, cacheFilter: string) =>
  `${q}|${prompt}|${author}|${sort}|${rankMonth}|${cacheFilter}`;

const normalizeAitagRankMonth = (value?: string) => {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'older') return 'older';
  if (/^m\d{4}-\d{2}$/.test(raw)) return raw;
  if (/^\d{4}-\d{2}$/.test(raw)) return `m${raw}`;
  return 'current';
};

const getAitagTimeRange = (sort: AitagSort, rankMonth: string) => (
  sort === 'monthly' ? normalizeAitagRankMonth(rankMonth) : 'all'
);

const uniqueUrls = (urls: string[]) => Array.from(new Set(urls.filter(Boolean)));
const getAitagWorkKey = (work: AitagWorkSummary) => String(work.id);

const parseAitagArrayField = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return [];

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const detailHasFullyCachedImages = (detail?: AitagWorkDetail) => {
  if (detail?.isPreviewOnly) return false;
  const images = detail?.images || [];
  return images.length > 0 && images.every(image => Boolean(image.local_image_url));
};

const getAitagWorkImageCount = (work: AitagWorkSummary, detail?: AitagWorkDetail) => {
  const directCount = Number(work.image_count ?? work.imageCount ?? 0);
  if (directCount > 0) return directCount;

  const detailCount = detail?.images?.length || 0;
  if (detailCount > 0) return detailCount;

  const originalUrlsCount = parseAitagArrayField(work.original_urls ?? work.originalUrls).length;
  if (originalUrlsCount > 0) return originalUrlsCount;

  const imageUrlsCount = parseAitagArrayField(work.image_urls ?? work.imageUrls).length;
  if (imageUrlsCount > 0) return imageUrlsCount;

  return 0;
};

const getAitagCardCacheLevel = (work: AitagWorkSummary, detail?: AitagWorkDetail): AitagCardCacheLevel => {
  if (work.hasFullyCachedImages || detailHasFullyCachedImages(detail)) return 'full';
  if (work.localFirstImageUrl || work.local_cover_url) return 'first-image';
  return 'none';
};

const getAitagImageRatio = (image?: AitagImage) => {
  const metadata = parseAitagAiJson(image?.ai_json);
  const comment = parseAitagAiJson(metadata?.Comment ?? metadata?.comment);
  const width = Number(comment?.width ?? metadata?.width);
  const height = Number(comment?.height ?? metadata?.height);
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
    ? width / height
    : undefined;
};

const getWorkModelLabel = (work: AitagWorkSummary) => getAitagWorkModelLabels(work).label;
/** 卡片角落只放短名（V4.5 Full / V5 Curated），筛选项仍用完整标签。 */
const getWorkModelBadgeLabel = (work: AitagWorkSummary) => getAitagWorkModelLabels(work).badge;

const isAitagFavorite = (work: AitagWorkSummary) => {
  if (typeof work.isFavorite === 'boolean') return work.isFavorite;
  if (typeof work.is_favorite === 'boolean') return work.is_favorite;
  return Number(work.is_favorite || 0) === 1;
};

const needsFirstImageCacheRefresh = (work: AitagWorkSummary) => {
  if (work.localFirstImageUrl || work.local_cover_url) return false;
  // error 也允许重试：上游的 502 多为 Cloudflare 挑战/限流等瞬时故障，
  // 批量缓存侧有连续失败熔断，不会因此轰炸 aitag.win。
  return true;
};

/**
 * aitag.win 列表不带首图元数据，由后端逐个补齐；补齐前模型、画师串和提示词细筛无法判断。
 * 首图缓存失败（error）视为已有结论，不再等待。
 */
const isAitagMetadataPending = (work: AitagWorkSummary) => (
  !(work.firstImage || work.first_image)
  && String(work.firstImageStatus || work.cover_status || '').toLowerCase() !== 'error'
);

const buildPreviewDetail = (work: AitagWorkSummary): AitagWorkDetail | null => {
  const firstImage = work.firstImage || work.first_image;
  if (!firstImage) return null;
  return {
    work,
    images: [firstImage],
    isPreviewOnly: true,
  };
};

/**
 * 首图候选全部加载失败后的占位：给出「重试」「打开原页」两个出口，避免只留灰块。
 * - 重试：重置 SmartImage 的 key（连同失败态一并清空），从候选列表第一个重新尝试；
 * - 打开原页：优先 aitag 原页（带 SPA 视口加载），fallback 到 Pixiv 原页。
 */
const AitagPreviewFallback: React.FC<{ work: AitagWorkSummary; onRetry: () => void }> = ({ work, onRetry }) => (
  // 卡片整体是 role="button"（点击/Enter 打开详情）：占位内的重试钮与原页链接都要拦掉
  // 键盘/点击冒泡，避免误开详情。原页链接 href 本身可 Tab 聚焦、Enter 在新标签打开。
  <div className="appearance-media absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gray-100 px-3 dark:bg-gray-800">
    <span className="text-meta text-gray-400">{t("图片加载失败")}</span>
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={event => { event.stopPropagation(); onRetry(); }}
        onKeyDown={event => { event.stopPropagation(); }}
        className="appearance-group rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-xs font-bold text-gray-700 shadow-sm hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
      >
        {t("重试")}</button>
      <a
        href={getAitagUrl(work)}
        target="_blank"
        rel="noreferrer"
        onClick={event => event.stopPropagation()}
        onKeyDown={event => { event.stopPropagation(); }}
        className="appearance-group rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-xs font-bold text-indigo-600 shadow-sm hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-indigo-400"
      >
        {t("打开原页")}</a>
    </div>
  </div>
);

const getAitagCardCandidates = (work: AitagWorkSummary, detail?: AitagWorkDetail | null): string[] => {
  const firstImage = work.firstImage;
  const legacyFirstImage = work.first_image;
  const detailImage = detail?.images?.[0];
  return uniqueUrls([
    work.localFirstImageUrl || '',
    work.local_cover_url || '',
    firstImage?.local_image_url || '',
    legacyFirstImage?.local_image_url || '',
    detailImage?.local_image_url || '',
    firstImage ? buildAitagImageUrl(firstImage) : '',
    legacyFirstImage ? buildAitagImageUrl(legacyFirstImage) : '',
    detailImage ? buildAitagImageUrl(detailImage) : '',
    work.remoteFirstImageUrl || '',
    work.remote_cover_url || '',
    buildAitagPreviewUrl(work),
  ]);
};

const AitagPreviewImage: React.FC<{ work: AitagWorkSummary; detail?: AitagWorkDetail; imageFit: 'contain' | 'cover'; onImageLoad?: (width: number, height: number) => void; onResolveFirstImage: () => Promise<unknown>; notify: AitagGalleryProps['notify']; favorite: CollectionTarget; onFavoriteChange: (active: boolean) => void }> = ({ work, detail, imageFit, onImageLoad, onResolveFirstImage, notify, favorite, onFavoriteChange }) => {
  useLanguage();
  const firstImage = work.firstImage;
  const legacyFirstImage = work.first_image;
  const detailImage = detail?.images?.[0];
  // 详情缓存完成后的本地首图优先于远程源；按实际地址建立签名，
  // 无关的收藏／比例重渲染保留失败进度，新增本地源才重新选择。
  const candidates = getAitagCardCandidates(work, detail);
  const candidatesKey = JSON.stringify(candidates);
  const [candidatePosition, setCandidatePosition] = useState({ key: candidatesKey, index: 0 });
  // 缓存完成后的新候选优先从本地首图开始，旧候选的失败进度不能挡住新源。
  const index = candidatePosition.key === candidatesKey ? candidatePosition.index : 0;
  // 显式重试意图：候选源变化时重置 index；用户点「重试」时把 key 重置以清掉 SmartImage 失败态
  const [retryKey, setRetryKey] = useState(0);
  // 列表猜测的 _p0.webp 404 后正在拉详情解析真实首图文件名期间保持加载态，避免误闪「图片加载失败」。
  const [resolvingKey, setResolvingKey] = useState('');
  const resolvedAttemptKeyRef = useRef('');
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const isResolvingFirstImage = resolvingKey === candidatesKey;

  const src = candidates[index] || '';

  if (!candidates.length) {
    return <div className="appearance-media w-full h-full bg-gray-200 dark:bg-gray-800" />;
  }
  if (index >= candidates.length) {
    if (isResolvingFirstImage) {
      return (
        <div className="appearance-media absolute inset-0 flex items-center justify-center bg-gray-100 dark:bg-gray-800">
          <InlineSpinner className="h-5 w-5 text-gray-400" />
        </div>
      );
    }
    return <AitagPreviewFallback work={work} onRetry={() => {
      resolvedAttemptKeyRef.current = '';
      setResolvingKey('');
      setCandidatePosition({ key: candidatesKey, index: 0 });
      setRetryKey(value => value + 1);
    }} />;
  }
  return (<>
    <SmartImage
      key={retryKey}
      src={src}
      retryAttempt={retryKey}
      retainWhileLoading
      alt=""
      className={`w-full h-full ${imageFit === 'contain' ? 'object-contain' : 'object-cover'}`}
      onLoad={event => {
        const image = event.currentTarget;
        if (image.naturalWidth > 0 && image.naturalHeight > 0) {
          onImageLoad?.(image.naturalWidth, image.naturalHeight);
        }
      }}
      onError={() => {
        // 只在候选内前进：耗尽后不再自增，渲染上面的占位而不是空白
        setCandidatePosition(current => ({ key: candidatesKey, index: Math.min((current.key === candidatesKey ? current.index : 0) + 1, candidates.length) }));
        // 列表猜测的 p0 未必存在；缺少首图元数据时复用详情请求取得真实文件名，解析完成前显示加载态而非立刻报失败。
        if (index === candidates.length - 1 && !detailImage && !firstImage && !legacyFirstImage && resolvedAttemptKeyRef.current !== candidatesKey) {
          resolvedAttemptKeyRef.current = candidatesKey;
          setResolvingKey(candidatesKey);
          void Promise.resolve(onResolveFirstImage())
            .catch(() => {})
            .finally(() => {
              if (mountedRef.current) setResolvingKey(current => (current === candidatesKey ? '' : current));
            });
        }
      }}
    />
    <ImageShareOverlay imageUrl={getMobileOriginalUrl(src)} filename={`aitag-${work.id}-p1.png`} notify={notify} favorite={favorite} onFavoriteChange={onFavoriteChange} />
  </>);
};

interface AitagPageCache {
  items: AitagWorkSummary[];
  details: Record<number, AitagWorkDetail>;
  selectedId: number | null;
  q: string;
  prompt: string;
  author: string;
  authorLabel: string;
  sort: AitagSort;
  rankMonth: string;
  availableMonths: string[];
  cacheFilter: AitagCacheFilter;
  /** 最近一次实际检索使用的关键词、提示词与画师条件；输入框未提交的修改不显示为生效条件，也不参与本地细筛。 */
  appliedQ: string;
  appliedPrompt: string;
  appliedAuthor: string;
  appliedAuthorLabel: string;
  modelFilter: string;
  artistFilter: AitagArtistFilter;
  chainFilter: AitagChainFilter;
  excludeVibe: boolean;
  excludePrecise: boolean;
  page: number;
  total: number;
  error: string | null;
  hasLoaded: boolean;
  cacheStatus: AitagCacheStatus | null;
  isOfflineCache: boolean;
}

let aitagPageCache: AitagPageCache = {
  items: [],
  details: {},
  selectedId: null,
  q: '',
  prompt: '',
  author: '',
  authorLabel: '',
  sort: 'new',
  rankMonth: 'current',
  availableMonths: [],
  cacheFilter: 'all',
  appliedQ: '',
  appliedPrompt: '',
  appliedAuthor: '',
  appliedAuthorLabel: '',
  modelFilter: '',
  artistFilter: 'all',
  chainFilter: 'all',
  excludeVibe: false,
  excludePrecise: false,
  page: 1,
  total: 0,
  error: null,
  hasLoaded: false,
  cacheStatus: null,
  isOfflineCache: false,
};

const aitagRatioCache: Record<number, number> = {};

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

export const AitagGallery: React.FC<AitagGalleryProps> = ({ active, selectionFocusEnabled = true, currentUser, notify, onNavigateToPlayground, onNavigateToChains, onCreateArtistChain, onRefreshInspiration, chains }) => {
  useLanguage();
  const imageDisplay = useMobileImageDisplayPreferences('aitag');
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const galleryContentRef = useRef<HTMLDivElement>(null);
  const detailScrollRef = useRef<HTMLDivElement>(null);
  const hasLoadedRef = useRef(aitagPageCache.hasLoaded);
  const cacheStatusRefreshTimerRef = useRef<number | null>(null);
  const [items, setItems] = useState<AitagWorkSummary[]>(() => mergeAitagWorks([], aitagPageCache.items));
  const [details, setDetails] = useState<Record<number, AitagWorkDetail>>(() => aitagPageCache.details);
  const [selectedId, setSelectedId] = useState<number | null>(() => aitagPageCache.selectedId);
  const prefetchRef = useRef<ReturnType<typeof createCardImagePrefetchController> | null>(null);
  if (!prefetchRef.current) prefetchRef.current = createCardImagePrefetchController();
  useEffect(() => () => { prefetchRef.current?.cancel(); }, []);
  /** 保存后该作品会移出「未保存」筛选：记录它原来的列与列内位置，交给同列下一张接替居中。 */
  const pendingSavedAnchor = useRef<{ columnIndex: number; indexInColumn: number } | null>(null);
  const selectionAnchor = useGallerySelectionAnchor(mainScrollRef, galleryContentRef, selectedId, active, selectionFocusEnabled);
  const onMainScrollRestore = useKeepAliveScrollRestore(mainScrollRef, 'aitag', { skipRestore: selectionAnchor.hasAnchor });
  // 换作品从对应作品的详情位置起步；切页返回则保留同一作品的位置。
  useLayoutEffect(() => {
    if (detailScrollRef.current) detailScrollRef.current.scrollTop = 0;
  }, [selectedId]);
  const onDetailScrollRestore = useKeepAliveScrollRestore(detailScrollRef, `aitag-detail-${selectedId}`, { skipRestore: selectedId === null });
  const [q, setQ] = useState(() => aitagPageCache.q);
  const [prompt, setPrompt] = useState(() => aitagPageCache.prompt);
  const [author, setAuthor] = useState(() => aitagPageCache.author);
  const [authorLabel, setAuthorLabel] = useState(() => aitagPageCache.authorLabel);
  const [sort, setSort] = useState<AitagSort>(() => aitagPageCache.sort);
  const [rankMonth, setRankMonth] = useState(() => aitagPageCache.rankMonth);
  const [availableMonths, setAvailableMonths] = useState<string[]>(() => aitagPageCache.availableMonths);
  const [cacheFilter, setCacheFilter] = useState<AitagCacheFilter>(() => aitagPageCache.cacheFilter);
  const [appliedQ, setAppliedQ] = useState(() => aitagPageCache.appliedQ);
  const [appliedPrompt, setAppliedPrompt] = useState(() => aitagPageCache.appliedPrompt);
  const [appliedAuthor, setAppliedAuthor] = useState(() => aitagPageCache.appliedAuthor);
  const [appliedAuthorLabel, setAppliedAuthorLabel] = useState(() => aitagPageCache.appliedAuthorLabel);
  const [artistFilter, setArtistFilter] = useState<AitagArtistFilter>(() => aitagPageCache.artistFilter);
  const [chainFilter, setChainFilter] = useState<AitagChainFilter>(() => aitagPageCache.chainFilter);
  const [excludeVibe, setExcludeVibe] = useState(() => aitagPageCache.excludeVibe);
  const [excludePrecise, setExcludePrecise] = useState(() => aitagPageCache.excludePrecise);
  const [knownArtists, setKnownArtists] = useState<ReadonlySet<string> | null>(null);
  const [page, setPage] = useState(() => aitagPageCache.page);
  const [total, setTotal] = useState(() => aitagPageCache.total);
  const [cacheStatus, setCacheStatus] = useState<AitagCacheStatus | null>(() => aitagPageCache.cacheStatus);
  const [isLoading, setIsLoading] = useState(() => !aitagPageCache.hasLoaded);
  const [isAppending, setIsAppending] = useState(false);
  const [appendError, setAppendError] = useState<string | null>(null);
  const appendRun = useRef(0);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const savingImageRef = useRef<string | null>(null);
  const [savingImage, setSavingImage] = useState<string | null>(null);
  const savedBatchImages = useRef(new Set<string>());
  /** 卡片左上角「收录首图」的进行中作品 id，避免连点重复建串。 */
  const [savingWorkId, setSavingWorkId] = useState<number | null>(null);
  const batchDetailWork = useRef<number | null>(null);
  const [navigateAfterSave, setNavigateAfterSave] = useNavigateAfterSave();
  const [batchProgress, setBatchProgress] = useState<{ workId: number; completed: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(() => aitagPageCache.error);
  const [isOfflineCache, setIsOfflineCache] = useState(() => aitagPageCache.isOfflineCache);
  const [showFilters, setShowFilters] = useState(false);
  const [filterDraft, setFilterDraft] = useState<{
    author: string;
    authorLabel: string;
    prompt: string;
    cacheFilter: AitagCacheFilter;
    sort: AitagSort;
    rankMonth: string;
    modelFilter: string;
    artistFilter: AitagArtistFilter;
    chainFilter: AitagChainFilter;
    excludeVibe: boolean;
    excludePrecise: boolean;
  }>(() => ({
    author: aitagPageCache.author,
    authorLabel: aitagPageCache.authorLabel,
    prompt: aitagPageCache.prompt,
    cacheFilter: aitagPageCache.cacheFilter,
    sort: aitagPageCache.sort,
    rankMonth: aitagPageCache.rankMonth,
    modelFilter: aitagPageCache.modelFilter,
    artistFilter: aitagPageCache.artistFilter,
    chainFilter: aitagPageCache.chainFilter,
    excludeVibe: aitagPageCache.excludeVibe,
    excludePrecise: aitagPageCache.excludePrecise,
  }));
  const [documentVisible, setDocumentVisible] = useState(() => document.visibilityState === 'visible');
  const [resultRevision, setResultRevision] = useState(0);

  const selectedDetail = selectedId ? details[selectedId] : null;
  const selectedImages = useMemo(() => {
    if (!selectedDetail) return [];
    const favorites = aitagCollectionImages(selectedDetail);
    return selectedDetail.images
      .map((image, index) => ({ image, favorite: favorites[index] }))
      .sort((a, b) => a.image.file_name.localeCompare(b.image.file_name, undefined, { numeric: true }));
  }, [selectedDetail]);
  const selectedSummary = items.find(item => item.id === selectedId) || null;
  const selectedWork = selectedDetail?.work || selectedSummary;
  const selectedAuthorId = getAitagWorkAuthorId(selectedWork) ?? getAitagWorkAuthorId(selectedSummary);
  const selectedAuthorName = getAitagWorkAuthorName(selectedWork) || getAitagWorkAuthorName(selectedSummary);
  const closeDetail = () => {
    batchDetailWork.current = null;
    selectionAnchor.preserveOnClose();
    aitagPageCache = { ...aitagPageCache, selectedId: null };
    setSelectedId(null);
  };
  const closeMobileDetail = useMobileHistoryLayer(active && Boolean(selectedWork), closeDetail, 'aitag-detail');

  // 模型、画师串、风格串与提示词细筛作用于已加载/已缓存的条目（按首图或已加载详情的元数据判断），
  // 选项改变即时生效；服务端检索条件（关键词、提示词主条件、缓存、排序、月份）仍按页拉取。
  const [modelFilter, setModelFilter] = useState(() => aitagPageCache.modelFilter);
  const modelOptions = useMemo(
    () => Array.from(new Set(items.map(getWorkModelLabel).filter(Boolean))).sort(),
    [items],
  );
  const savedChainWorkIds = useMemo(() => getAitagSavedChainWorkIds(chains), [chains]);
  const promptQuery = useMemo(() => parseAitagPromptQuery(appliedPrompt), [appliedPrompt]);
  const remotePrompt = useMemo(() => parseAitagPromptQuery(prompt).remote, [prompt]);
  const hasLocalPromptTerms = hasAitagLocalPromptTerms(promptQuery);
  const metadataFilterActive = Boolean(modelFilter) || artistFilter !== 'all' || hasLocalPromptTerms || excludeVibe || excludePrecise;
  const hasLocalFilter = metadataFilterActive || chainFilter !== 'all';
  const matchesChainFilter = (work: AitagWorkSummary) => chainFilter === 'all' || savedChainWorkIds.has(Number(work.id)) === (chainFilter === 'saved');
  // 等待超时仍未补齐元数据的作品不再计为待定，避免一直暂停后续加载。
  const [metadataGiveUpIds, setMetadataGiveUpIds] = useState<ReadonlySet<number>>(() => new Set());
  const isWorkMetadataPending = (work: AitagWorkSummary) => (
    metadataFilterActive && !isOfflineCache && cacheFilter === 'all' && matchesChainFilter(work) && isAitagMetadataPending(work) && !metadataGiveUpIds.has(Number(work.id))
  );
  const pendingMetadataItems = metadataFilterActive ? items.filter(isWorkMetadataPending) : [];
  // 轮询循环跨多批运行，从这里读取最新的待补齐作品，补入尚未轮询的部分。
  const pendingMetadataIdsRef = useRef<number[]>([]);
  useEffect(() => {
    pendingMetadataIdsRef.current = pendingMetadataItems.map(item => Number(item.id)).filter(Number.isFinite);
  });
  // 裸画师名需要词库识别；进入 AITag 页面或启用画师串筛选时静默读取一次缓存到内存，用于卡片「无画师串」提示与筛选。
  useEffect(() => {
    if ((!active && artistFilter === 'all') || knownArtists) return;
    let current = true;
    getArtistSampleDictionary()
      .then(entries => { if (current) setKnownArtists(new Set(entries.map(entry => normalizeRollArtistKey(entry.name)))); })
      .catch(() => { if (current) setKnownArtists(new Set()); });
    return () => { current = false; };
  }, [active, artistFilter, knownArtists]);
  const artistMatchCache = useMemo(() => new Map<string, boolean>(), [knownArtists]);
  const promptHasKnownArtist = (text: string) => {
    const cached = artistMatchCache.get(text);
    if (cached !== undefined) return cached;
    const matched = aitagPromptHasArtistTags(text, knownArtists);
    artistMatchCache.set(text, matched);
    return matched;
  };
  const workPromptTextsCacheRef = useRef(
    new WeakMap<AitagWorkSummary, { detail: AitagWorkDetail | undefined; texts: string[] }>(),
  );
  const getCachedWorkPromptTexts = (work: AitagWorkSummary, detail?: AitagWorkDetail) => {
    const cached = workPromptTextsCacheRef.current.get(work);
    if (cached && cached.detail === detail) return cached.texts;
    const texts = getAitagWorkPromptTexts(work, detail);
    workPromptTextsCacheRef.current.set(work, { detail, texts });
    return texts;
  };
  const cardPromptStatusCacheRef = useRef(
    new WeakMap<AitagWorkSummary, {
      detail: AitagWorkDetail | undefined;
      knownArtists: ReadonlySet<string> | null;
      status: 'pending' | 'no-prompt' | 'no-artist' | 'ok';
    }>(),
  );
  const getCardPromptStatus = (work: AitagWorkSummary, detail?: AitagWorkDetail) => {
    const cached = cardPromptStatusCacheRef.current.get(work);
    if (cached && cached.detail === detail && cached.knownArtists === knownArtists) {
      return cached.status;
    }
    const firstImage = work.firstImage || work.first_image || detail?.images[0];
    const hasLoadedMetadata = Boolean(
      (detail && !detail.isPreviewOnly)
      || work.firstImageMeta
      || (firstImage && (firstImage.ai_json !== undefined || firstImage.prompt_text !== undefined)),
    );
    let status: 'pending' | 'no-prompt' | 'no-artist' | 'ok' = 'pending';
    if (hasLoadedMetadata) {
      const promptTexts = getCachedWorkPromptTexts(work, detail);
      if (promptTexts.length === 0) status = 'no-prompt';
      else if (knownArtists && knownArtists.size > 0 && !promptTexts.some(promptHasKnownArtist)) status = 'no-artist';
      else status = 'ok';
    }
    cardPromptStatusCacheRef.current.set(work, { detail, knownArtists, status });
    return status;
  };
  const matchesMetadataFilters = useMemo(() => {
    const matches = new WeakMap<AitagWorkSummary, boolean>();
    const check = (work: AitagWorkSummary) => {
      const detail = details[work.id];
      // 没有任何元数据时无法判断模型、画师串或提示词，先隐藏，补齐后再按条件显示。
      if (metadataFilterActive && !(work.firstImage || work.first_image) && !(detail && !detail.isPreviewOnly && detail.images.length)) return false;
      if (modelFilter && getWorkModelLabel(work) !== modelFilter) return false;
      if (excludeVibe || excludePrecise) {
        const usage = getAitagWorkReferenceUsage(work);
        if (usage.unknown || (excludeVibe && usage.vibe) || (excludePrecise && usage.precise)) return false;
      }
      if (artistFilter === 'all' && !hasLocalPromptTerms) return true;
      const texts = getCachedWorkPromptTexts(work, detail);
      if (artistFilter !== 'all' && texts.some(text => aitagPromptHasArtistTags(text, knownArtists)) !== (artistFilter === 'with')) return false;
      return matchesAitagPromptQuery(texts, promptQuery);
    };
    return (work: AitagWorkSummary) => {
      if (!matches.has(work)) matches.set(work, check(work));
      return matches.get(work)!;
    };
  }, [details, metadataFilterActive, modelFilter, excludeVibe, excludePrecise, artistFilter, hasLocalPromptTerms, knownArtists, promptQuery]);
  const matchesLocalFilters = (work: AitagWorkSummary, ignoreChainFilter = false) => (
    matchesAitagAuthorFilter(work, appliedAuthor) && (ignoreChainFilter || matchesChainFilter(work)) && matchesMetadataFilters(work)
  );
  const matchingItems = useMemo(() => items.filter(work => (
    matchesAitagAuthorFilter(work, appliedAuthor)
    && (chainFilter === 'all' || savedChainWorkIds.has(Number(work.id)) === (chainFilter === 'saved'))
    && matchesMetadataFilters(work)
  )), [items, appliedAuthor, chainFilter, savedChainWorkIds, matchesMetadataFilters]);
  const resultKey = JSON.stringify([resultRevision, appliedQ, appliedPrompt, appliedAuthor, sort, rankMonth, cacheFilter, modelFilter, artistFilter, chainFilter, excludeVibe, excludePrecise]);
  const visibleOrder = useRef<{ key: string; ids: number[] }>({ key: resultKey, ids: [] });
  const visibleItems = useMemo(() => {
    if (visibleOrder.current.key !== resultKey) return matchingItems;
    const remaining = new Map(matchingItems.map(work => [work.id, work]));
    const ordered: AitagWorkSummary[] = [];
    // 后补资料的命中项接在已显示作品后面，不反复插入正在浏览的卡片前方。
    for (const id of visibleOrder.current.ids) {
      const work = remaining.get(id);
      if (work) { ordered.push(work); remaining.delete(id); }
    }
    return [...ordered, ...remaining.values()];
  }, [matchingItems, resultKey]);
  useLayoutEffect(() => {
    visibleOrder.current = { key: resultKey, ids: visibleItems.map(work => work.id) };
  }, [resultKey, visibleItems]);
  // 保存后作品移出「未保存」筛选：把选中作品的锚点交给同列下一张并重新居中，
  // 否则详情关闭、列表恢复全宽后，同列填补者会被顶到视口外，看起来整页上移。
  useLayoutEffect(() => {
    const pending = pendingSavedAnchor.current;
    if (!pending || selectedId !== null) return;
    let attempts = 0;
    let frame = 0;
    const tryCenter = () => {
      const root = mainScrollRef.current;
      const list = root?.querySelector<HTMLElement>('.chain-masonry');
      // 详情关闭与列表恢复全宽可能跨一两帧：宽度还没恢复时继续等，别直接放弃。
      if (!root || !list || list.getBoundingClientRect().width <= 0) {
        if (attempts++ < 12) frame = requestAnimationFrame(tryCenter);
        return;
      }
      pendingSavedAnchor.current = null;
      const column = list.children[pending.columnIndex] as HTMLElement | undefined;
      const cards = column ? [...column.children].filter(element => element.getBoundingClientRect().height > 0) : [];
      const filler = cards[Math.min(pending.indexInColumn, cards.length - 1)] as HTMLElement | undefined;
      if (!filler) return;
      const rect = filler.getBoundingClientRect();
      const rootRect = root.getBoundingClientRect();
      const target = root.scrollTop + (rect.top - rootRect.top) + rect.height / 2 - root.clientHeight / 2;
      root.scrollTo({ top: Math.max(0, Math.min(root.scrollHeight - root.clientHeight, target)), behavior: 'instant' });
    };
    frame = requestAnimationFrame(tryCenter);
    return () => cancelAnimationFrame(frame);
  }, [selectedId, visibleItems]);
  // 筛选或取消收藏移走当前作品时，不留下找不到目标的暗态与详情。
  useEffect(() => {
    if (!isLoading && selectedId !== null && !visibleItems.some(work => work.id === selectedId)) {
      // 本轮保存只改变「未存」归属时保留详情，供查看结果与重试；其他筛选仍正常清选。
      if (chainFilter === 'unsaved' && batchDetailWork.current === selectedId && items.some(work => work.id === selectedId && matchesLocalFilters(work, true))) return;
      selectionAnchor.clearAnchor();
      aitagPageCache = { ...aitagPageCache, selectedId: null };
      setSelectedId(null);
    }
  });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasNextPage = page < totalPages;

  // 瀑布流（masonry 布局时）：图片加载后按真实宽高比完整显示，最短列分配互相补齐。
  const [aitagRatios, setAitagRatios] = useState<Record<number, number>>(() => ({ ...aitagRatioCache }));
  // 图片逐张就绪时立刻 setState 会让整页瀑布流重复估高重排；合并到一个短窗口批量落地，
  // 只改这一批卡片的比例，其余卡片保持原布局。
  const pendingAitagRatiosRef = useRef<Record<number, number>>({});
  const aitagRatioFlushRef = useRef<number | null>(null);
  const queueAitagRatio = React.useCallback((workId: number, ratio: number) => {
    if (!Number.isFinite(ratio) || ratio <= 0) return;
    pendingAitagRatiosRef.current[workId] = ratio;
    if (aitagRatioFlushRef.current !== null) return;
    aitagRatioFlushRef.current = window.setTimeout(() => {
      aitagRatioFlushRef.current = null;
      const batch = pendingAitagRatiosRef.current;
      pendingAitagRatiosRef.current = {};
      for (const [id, value] of Object.entries(batch)) aitagRatioCache[Number(id)] = value;
      setAitagRatios(previous => {
        let changed = false;
        const next = { ...previous };
        for (const [id, value] of Object.entries(batch)) {
          if (next[Number(id)] === value) continue;
          next[Number(id)] = value;
          changed = true;
        }
        return changed ? next : previous;
      });
    }, 150);
  }, []);
  useEffect(() => () => {
    if (aitagRatioFlushRef.current !== null) window.clearTimeout(aitagRatioFlushRef.current);
    aitagRatioFlushRef.current = null;
  }, []);
  const masonryColumns = useMasonryColumnCount(imageDisplay, undefined, galleryContentRef, undefined, false, Boolean(selectedWork));
  const frostedCaption = useGalleryFrostedCaption();
  const aitagRatiosRef = useRef(aitagRatios);
  aitagRatiosRef.current = aitagRatios;
  const detailsRef = useRef(details);
  detailsRef.current = details;
  const estimateAitagCardHeight = React.useCallback((work: AitagWorkSummary, columnWidth: number) => {
    const image = work.firstImage || work.first_image || detailsRef.current[work.id]?.images[0];
    const meta = work.firstImageMeta;
    // 列表下发的宽高比可直接用于估高，不必等首图下载完成再测量；通过 ref 读最新比例避免每 150ms 触发瀑布流重建。
    const metaRatio = meta && meta.width > 0 && meta.height > 0 ? meta.width / meta.height : undefined;
    const ratio = aitagRatiosRef.current[work.id] || aitagRatioCache[work.id] || metaRatio || getAitagImageRatio(image) || 1;
    const imageHeight = Math.max(1, columnWidth) / Math.max(0.1, ratio);
    return imageHeight + (frostedCaption ? 2 : 70);
  }, [frostedCaption]);
  const renderAitagCard = (work: AitagWorkSummary) => {
    const isSaved = savedChainWorkIds.has(Number(work.id));
    const savedLabel = t(isSaved ? '已收录到风格串' : '未收录到风格串');
    const isSelected = selectedId === work.id;
    const detail = details[work.id];
    const imageCount = getAitagWorkImageCount(work, detail);
    const cacheLevel = getAitagCardCacheLevel(work, detail);
    const cacheMarker = cacheLevel === 'full' ? 'bg-emerald-500' : 'bg-sky-500';
    const firstImage = work.firstImage || work.first_image || detail?.images[0];
    const modelLabel = getWorkModelBadgeLabel(work);
    const referenceUsage = getAitagWorkReferenceUsage(work);
    const meta = work.firstImageMeta;
    const metaRatio = meta && meta.width > 0 && meta.height > 0 ? meta.width / meta.height : 0;
    const measuredRatio = aitagRatios[work.id] || aitagRatioCache[work.id] || metaRatio || getAitagImageRatio(firstImage);
    const ratioStyle = measuredRatio ? `${Math.round(measuredRatio * 1000)} / 1000` : '1';
    const cardPromptStatus = getCardPromptStatus(work, detail);
    const showNoPromptBadge = cardPromptStatus === 'no-prompt';
    const showNoArtistBadge = cardPromptStatus === 'no-artist';
    const prefetchUrl = (() => {
      const candidate = getAitagCardCandidates(work, detail)[0];
      return candidate ? getMobileOriginalUrl(candidate) : '';
    })();
    return (
      <PressRevealSurface
        key={work.id}
        data-safe-mode-work="true"
        data-gallery-work-id={work.id}
        role="button"
        aria-pressed={isSelected}
        aria-label={t("查看作品 {0}", [work.title || `#${work.id}`])}
        tabIndex={0}
        onPointerEnter={() => prefetchRef.current?.onPointerEnter(prefetchUrl)}
        onPointerLeave={() => prefetchRef.current?.onPointerLeave()}
        onPointerDown={() => prefetchRef.current?.onPointerDown(prefetchUrl)}
        onClick={() => loadDetail(work)}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            loadDetail(work);
          }
        }}
        className={`appearance-group mobile-gallery-item gallery-image-card gallery-card-visual group relative text-left rounded-lg overflow-hidden border transition-[filter,box-shadow,border-color] duration-150 flex flex-col bg-white dark:bg-gray-850 ${selectionFocusEnabled && selectedId !== null && !isSelected ? 'brightness-[.7]' : ''} ${
          isSelected ? 'border-indigo-500 ring-2 ring-indigo-500/30' : 'border-gray-200 dark:border-gray-800 hover:border-indigo-400'
        }`}
      >
        <div className="appearance-media mobile-gallery-frame md:aspect-square relative overflow-hidden bg-gray-100 dark:bg-gray-800" style={{ '--mobile-image-ratio': ratioStyle } as React.CSSProperties}>
          <AitagPreviewImage
            work={work}
            detail={details[work.id]}
            imageFit={imageDisplay.layout === 'masonry' ? 'contain' : 'cover'}
            notify={notify}
            favorite={{ imageUrl: '', sourceType: 'aitag', sourceId: String(work.id), title: work.title, groupSize: Number(work.image_count || work.imageCount || 1), getGroup: async () => aitagCollectionImages(await getDetail(work)) }}
            onFavoriteChange={active => updateWorkFavorite(work, active)}
            onResolveFirstImage={() => getDetail(work).catch(console.error)}
            onImageLoad={(width, height) => {
              const ratio = width / Math.max(1, height);
              // 缩略图整数像素取整不改变原图比例，避免每张图就绪都触发一次整列估高。
              if (measuredRatio && Math.abs(ratio / measuredRatio - 1) < 0.005) return;
              if (Number.isFinite(ratio) && ratio > 0 && aitagRatios[work.id] !== ratio) queueAitagRatio(work.id, ratio);
            }}
          />
          {/* 保存状态用单个圆钮表达：已收录是翠绿实底 + 对勾（只作状态）；未收录是磨砂底 + 图层图标，
              点一下直接把首图收进风格串，不必先点开作品。 */}
          {isSaved ? (
            <span role="img" aria-label={savedLabel} title={savedLabel} data-aitag-chain-status="saved"
              className={`absolute left-2 top-2 z-10 inline-flex items-center justify-center ${IMAGE_CARD_ACTION_CLASS} ${IMAGE_CARD_ACTION_TONE.saved}`}>
              <Check aria-hidden="true" className="h-4 w-4" strokeWidth={3} />
            </span>
          ) : (
            <button type="button" data-card-action="true" aria-label={savedLabel} data-aitag-chain-status="unsaved"
              title={firstImage ? t('收录首图到风格串') : t('首图元数据准备中…')}
              disabled={!firstImage || savingWorkId !== null}
              onClick={event => { event.stopPropagation(); void saveFirstImageToChain(work, firstImage); }}
              onPointerDown={event => event.stopPropagation()}
              className={`hover-reveal-md absolute left-2 top-2 z-10 inline-flex items-center justify-center ${IMAGE_CARD_ACTION_CLASS} disabled:opacity-45`}>
              {savingWorkId === Number(work.id)
                ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
                : <Layers aria-hidden="true" className="h-4 w-4" />}
            </button>
          )}
          {!frostedCaption && <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/70 text-white text-micro">
            {t('{0}页', [imageCount])}
          </div>}
        </div>
        <div className="gallery-card-caption flex flex-1 flex-col justify-center gap-0.5 px-3 py-2">
          {/* 参考类型与缺失提示贴作品名放在信息栏第一行，模型徽章在最后一行右端，均与风格串页面对齐。 */}
          {(referenceUsage.precise || referenceUsage.vibe || showNoPromptBadge || showNoArtistBadge) && <div className="flex w-fit max-w-full flex-wrap items-center gap-1">
            {referenceUsage.precise && (
              <span data-badge-tone="precise" className="gallery-card-badge rounded-full border border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-950/40 dark:text-cyan-300" title={t("精准参考")}>
                {t("精准")}
              </span>
            )}
            {referenceUsage.vibe && (
              <span data-badge-tone="vibe" className="gallery-card-badge rounded-full border border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-950/40 dark:text-violet-300" title={t("氛围参考")}>
                {t("氛围")}
              </span>
            )}
            {showNoPromptBadge && (
              <span data-badge-tone="no-prompt" data-aitag-prompt-status="no-prompt" className="gallery-card-badge rounded-full border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300" title={t("无提示词")}>
                {t("无词")}
              </span>
            )}
            {showNoArtistBadge && (
              <span data-badge-tone="no-artist" data-aitag-artist-status="without" className="gallery-card-badge rounded-full border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300" title={t("无画师串")}>
                {t("无画师")}
              </span>
            )}
          </div>}
          <div className="flex min-w-0 items-center gap-2">
            {cacheLevel !== 'none' && <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${cacheMarker}`} />}
            <h3 data-safe-mode-title="true" className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
              {work.title || `#${work.id}`}
            </h3>
            {modelLabel && <GalleryModelBadge model={modelLabel} className="ml-1" />}
          </div>
        </div>
      </PressRevealSurface>
    );
  };
  const cacheNeedsMoreData = isOfflineCache && visibleItems.length === 0;
  const isAitagConnected = !isOfflineCache && !error;
  const hasPendingMetadata = pendingMetadataItems.length > 0;
  const hasPendingFirstImageCache = visibleItems.some(needsFirstImageCacheRefresh) || hasPendingMetadata;
  // 一整页作品仍在等待元数据时暂停自动追加：继续拉页只会让后端排队补齐更多作品、频繁请求 aitag.win。
  const metadataBacklogFull = pendingMetadataItems.length >= PAGE_SIZE;
  const allowBackgroundChecks = active && documentVisible;
  // 手上已拉出的待补齐元数据在切标签页或最小化窗口时继续读完并同步结果，不强行 abort 掐断；
  // 自动往后翻页与下一页预取仍严格受 allowBackgroundChecks 约束，绝不在后台多翻页。
  const canPollFirstImageCache = hasPendingMetadata || allowBackgroundChecks;

  useEffect(() => {
    const updateVisibility = () => setDocumentVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', updateVisibility);
    return () => document.removeEventListener('visibilitychange', updateVisibility);
  }, []);

  const resetScrollPositions = () => {
    selectionAnchor.clearAnchor();
    if (mainScrollRef.current) mainScrollRef.current.scrollTop = 0;
    onMainScrollRestore();
  };

  // 滚动接近列表底部自动加载下一页（追加模式，与 Pixiv 相同的哨兵机制）：
  // 追加完成后若哨兵仍在视口（用户停在底部/快速滚动）会立即再触发，
  // 实现不间断连续加载；内容增长使哨兵移出视口后自然停止。
  const appendingRef = useRef(false);
  const appendSentinelRef = useRef<HTMLDivElement>(null);
  const querySignatureRef = useRef(aitagPageCache.hasLoaded
    ? buildAitagQuerySignature(aitagPageCache.appliedQ, aitagPageCache.appliedPrompt, aitagPageCache.appliedAuthor, aitagPageCache.sort, aitagPageCache.rankMonth, aitagPageCache.cacheFilter)
    : '');
  // 每次 loadWorks 递增的序号：非追加路径（搜索/筛选/跳页）此前无竞态守卫，慢的旧响应
  // 会覆盖新结果并污染模块级 aitagPageCache；卸载后迟到的响应同样不该再写。
  const loadGuard = useStaleGuard();
  useEffect(() => {
    if (allowBackgroundChecks) return;
    appendRun.current++; appendingRef.current = false;
    setIsAppending(false); setAppendError(null);
  }, [allowBackgroundChecks]);
  // 下一页投机预取：当前页稳定后后台请求下一页，哨兵触底追加时直接消费，
  // 把 JSON 往返从滚动路径上移走。签名与页码都匹配才可消费，过期预取自然作废。
  const prefetchedPageRef = useRef<{ signature: string; page: number; promise: Promise<any> } | null>(null);
  const lastPageHadItemsRef = useRef(items.length > 0);

  // 签名使用已生效的关键词、提示词与画师：输入框里尚未提交的草稿不影响当前结果的追加加载。
  const getQuerySignature = () => buildAitagQuerySignature(appliedQ, appliedPrompt, appliedAuthor, sort, rankMonth, cacheFilter);
  const appliedRemotePrompt = useMemo(() => parseAitagPromptQuery(appliedPrompt).remote, [appliedPrompt]);
  // 本地细筛或指定画师会让单页命中率显著降低：提前更早触发自动追加并增大单批凑齐目标，避免刚滑几行就撞底等待。
  const hasSparseFilter = hasLocalFilter || Boolean(appliedAuthor.trim());
  const appendNextPage = async () => {
    if (!allowBackgroundChecks || appendingRef.current || isLoading || metadataBacklogFull) return;
    appendingRef.current = true;
    const run = ++appendRun.current;
    setIsAppending(true); setAppendError(null);
    try {
      // 追加循环只在开头取一次守卫序号，且每页让位给用户触发的新加载：
      // 此前每页都 begin()，会持续作废在途的用户搜索，导致搜索结果被静默丢弃
      const appendSeq = loadGuard.begin();
      // 开启本地筛选或指定画师时，稀疏命中会导致单页有效结果过少。
      // 采用自适应自动连拉（最多连续批拉 4 页，或满足新增至少 20 个符合筛选的作品），填补视口空白并保持浏览余量。
      let currentPageToLoad = page + 1;
      let currentTotalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      // 待补齐元数据的作品可能命中，计入潜在结果，避免为凑数连续拉取更多同样待定的页面。
      const countPotentialItems = (list: AitagWorkSummary[]) => list.filter(work => matchesLocalFilters(work) || isWorkMetadataPending(work)).length;
      const currentVisibleCount = hasSparseFilter ? countPotentialItems(items) : visibleItems.length;
      const targetVisibleCount = hasSparseFilter ? currentVisibleCount + 20 : currentVisibleCount + 1;
      const maxBatchPages = hasSparseFilter ? 4 : 1;
      // 无有效 prompt 的作品被过滤后，整页可能零贡献；此时突破 maxBatchPages 继续连拉，
      // 直到拿到至少一条有效条目（另有上限保护），避免列表空白卡住。
      const maxSkippedPages = 6;
      let pagesFetched = 0;
      let skippedPages = 0;

      while (currentPageToLoad <= currentTotalPages && pagesFetched < maxBatchPages + (skippedPages > 0 ? maxSkippedPages : 0)) {
        if (!loadGuard.isCurrent(appendSeq) || appendRun.current !== run) break;
        const itemsBefore = aitagPageCache.items.length;
        const loadedCount = await loadWorks(currentPageToLoad, { append: true, silent: true, guardSeq: appendSeq });
        if (!loadGuard.isCurrent(appendSeq) || appendRun.current !== run) break;
        pagesFetched++;
        currentPageToLoad++;
        if (loadedCount === undefined || loadedCount === 0) break;
        // 该页条目全部因无有效 prompt 被过滤（零新增）：继续拉下一页填补空白
        if (aitagPageCache.items.length - itemsBefore === 0) {
          skippedPages++;
          currentTotalPages = Math.max(1, Math.ceil(aitagPageCache.total / PAGE_SIZE));
          continue;
        }
        // 如果在筛选模式下已凑足目标增量，则停止连续拉取
        if (!hasSparseFilter || countPotentialItems(aitagPageCache.items) >= targetVisibleCount) {
          break;
        }
        currentTotalPages = Math.max(1, Math.ceil(aitagPageCache.total / PAGE_SIZE));
      }
    } finally {
      if (appendRun.current === run) { appendingRef.current = false; setIsAppending(false); }
    }
  };
  // 页码前进即重新监听：本地筛选可能让新一页全部被隐藏，卡片不变也要能继续追加；
  // 叠加筛选态放大预加载触发距离，确保用户滚到末尾前就开始补齐后续页。
  useGalleryLoadMore(mainScrollRef, appendSentinelRef, allowBackgroundChecks && hasNextPage && !isLoading && !isAppending && !appendError && !metadataBacklogFull, () => { void appendNextPage(); }, hasSparseFilter ? '2400px 0px' : '1200px 0px', page);

  const loadWorks = async (
    targetPage = page,
    options: {
      resetScroll?: boolean;
      sortOverride?: AitagSort;
      rankMonthOverride?: string;
      cacheFilterOverride?: AitagCacheFilter;
      qOverride?: string;
      promptOverride?: string;
      authorOverride?: string;
      authorLabelOverride?: string;
      silent?: boolean;
      /** 追加模式：下一页内容接到当前列表下方（连续滚动），不替换不回顶。 */
      append?: boolean;
      /** 复用调用方的守卫序号（后台追加连拉共用一次 begin，让位用户加载）。 */
      guardSeq?: number;
    } = {}
  ) => {
    const isAppend = options.append === true;
    if (!isAppend) {
      appendRun.current++; appendingRef.current = false;
      setIsAppending(false); setAppendError(null);
      if (options.resetScroll) setResultRevision(value => value + 1);
    }
    if (isAppend) {
      const signature = getQuerySignature();
      if (querySignatureRef.current !== signature) return;
    }
    // 追加模式复用 appendNextPage 的守卫序号，避免后台连拉作废用户的前台加载
    const mySeq = options.guardSeq ?? loadGuard.begin();
    const myAppendRun = appendRun.current;
    const isCurrent = () => loadGuard.isCurrent(mySeq) && (!isAppend || appendRun.current === myAppendRun);
    const targetSort = options.sortOverride || sort;
    const targetRankMonth = options.rankMonthOverride || rankMonth;
    const targetTimeRange = getAitagTimeRange(targetSort, targetRankMonth);
    const targetCacheFilter = options.cacheFilterOverride || cacheFilter;
    // 追加、静默刷新沿用已生效条件接续当前结果；主动检索才提交输入框里的草稿。
    const keepAppliedQuery = isAppend || options.silent === true;
    const targetQ = options.qOverride ?? (keepAppliedQuery ? appliedQ : q);
    const targetPrompt = options.promptOverride ?? (keepAppliedQuery ? appliedPrompt : prompt);
    const targetAuthor = options.authorOverride ?? (keepAppliedQuery ? appliedAuthor : author);
    const targetAuthorLabel = options.authorLabelOverride ?? (keepAppliedQuery ? appliedAuthorLabel : authorLabel);
    const targetRemotePrompt = options.promptOverride !== undefined
      ? parseAitagPromptQuery(targetPrompt).remote
      : keepAppliedQuery ? appliedRemotePrompt : remotePrompt;
    // 签名按本次实际条件生成：覆盖值在下一次渲染才进入状态，旧值签名会让后续追加全部被丢弃。
    const prefetchSignature = buildAitagQuerySignature(targetQ, targetPrompt, targetAuthor, targetSort, targetRankMonth, targetCacheFilter);
    if (!options.silent) setIsLoading(true);
    aitagPageCache = { ...aitagPageCache, error: null };
    setError(null);
    try {
      let data;
      let offline = isAppend && aitagPageCache.isOfflineCache;
      // 命中投机预取（同签名同页）则直接消费；预取失败（null）回退正常请求
      const prefetched = prefetchedPageRef.current;
      if (prefetched && prefetched.signature === prefetchSignature && prefetched.page === targetPage) {
        prefetchedPageRef.current = null;
        data = await prefetched.promise;
      }
      if (!isCurrent()) return;
      if (!data) {
        try {
          if (targetCacheFilter === 'all' && !offline) {
          data = await aitagService.search({
            page: targetPage,
            pageSize: PAGE_SIZE,
            q: targetQ,
            prompt: targetRemotePrompt,
            author: targetAuthor,
            sort: targetSort,
            timeRange: targetTimeRange,
          });
        } else {
          data = await aitagService.searchCache({
            page: targetPage,
            pageSize: PAGE_SIZE,
            q: targetQ,
            prompt: targetRemotePrompt,
            author: targetAuthor,
            sort: targetSort,
            cacheFilter: targetCacheFilter,
            timeRange: targetTimeRange,
          });
        }
      } catch (remoteError) {
        if (!isCurrent()) return;
        data = await aitagService.searchCache({
          page: targetPage,
          pageSize: PAGE_SIZE,
          q: targetQ,
          prompt: targetRemotePrompt,
          author: targetAuthor,
          sort: targetSort,
          cacheFilter: targetCacheFilter,
          timeRange: targetTimeRange,
        });
        offline = true;
        }
      }

      // 等待期间用户又触发了新的加载，或组件已卸载：丢弃过期结果，不写状态也不污染模块级缓存
      if (!isCurrent()) return;

      const nextItems = Array.isArray(data.items) ? data.items : [];
      const rawFetchedCount = typeof data.rawItemCount === 'number' ? data.rawItemCount : nextItems.length;
      lastPageHadItemsRef.current = rawFetchedCount > 0;
      const reportedTotal = Number(data.total || 0);
      const nextTotal = reportedTotal;
      const nextPage = Number(data.page || targetPage);
      const nextStatus = data.status || null;
      const nextError = offline ? 'aitag.win 暂时不可用，正在使用本地缓存' : null;

      // 追加期间用户搜索/筛选/跳页（querySignature 已变化）：丢弃本次结果，避免拼接到错误列表上。
      if (isAppend && querySignatureRef.current !== getQuerySignature()) return;

      hasLoadedRef.current = true;
      aitagPageCache = {
        ...aitagPageCache,
        items: mergeAitagWorks(isAppend ? aitagPageCache.items : [], nextItems),
        total: nextTotal,
        page: nextPage,
        error: nextError,
        hasLoaded: true,
        cacheStatus: nextStatus,
        isOfflineCache: offline,
        ...(isAppend ? {} : { appliedQ: targetQ, appliedPrompt: targetPrompt, appliedAuthor: targetAuthor, appliedAuthorLabel: targetAuthorLabel }),
      };

      if (!isAppend) {
        querySignatureRef.current = prefetchSignature;
        setMetadataGiveUpIds(new Set());
        setAppliedQ(targetQ);
        setAppliedPrompt(targetPrompt);
        setAppliedAuthor(targetAuthor);
        setAppliedAuthorLabel(targetAuthorLabel);
      }
      setItems(previous => mergeAitagWorks(isAppend ? previous : [], nextItems));
      setTotal(nextTotal);
      setPage(nextPage);
      setCacheStatus(nextStatus);
      setIsOfflineCache(offline);
      setError(nextError);
      if (options.resetScroll) resetScrollPositions();

      return rawFetchedCount;
    } catch (e: unknown) {
      if (!isCurrent()) return 0;
      const errMessage = e instanceof Error ? e.message : String(e);
      const nextError = errMessage || '本地没有这一页，且当前无法联网获取';
      if (isAppend) { setAppendError(nextError); return 0; }
      aitagPageCache = { ...aitagPageCache, error: nextError };
      setError(nextError);
      notify('aitag 加载失败: ' + (errMessage || '未知错误'), 'error');
      return 0;
    } finally {
      // 过期的旧加载不得提前关掉新加载的 spinner
      if (!options.silent && loadGuard.isCurrent(mySeq)) setIsLoading(false);
    }
  };

  useEffect(() => {
    // 等最新筛选状态落定后再预取，遵守与追加相同的资料积压上限。
    if (!allowBackgroundChecks || isLoading || isAppending || appendError || metadataBacklogFull || !hasNextPage || !lastPageHadItemsRef.current) return;
    const signature = getQuerySignature();
    if (querySignatureRef.current !== signature) return;
    if (prefetchedPageRef.current?.signature === signature && prefetchedPageRef.current.page === page + 1) return;
    const params = { page: page + 1, pageSize: PAGE_SIZE, q: appliedQ, prompt: appliedRemotePrompt, author: appliedAuthor, sort, timeRange: getAitagTimeRange(sort, rankMonth) };
    prefetchedPageRef.current = {
      signature,
      page: page + 1,
      promise: (cacheFilter === 'all' && !isOfflineCache ? aitagService.search(params) : aitagService.searchCache({ ...params, cacheFilter })).catch(() => null),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowBackgroundChecks, isLoading, isAppending, appendError, metadataBacklogFull, hasNextPage, page, appliedQ, appliedRemotePrompt, appliedPrompt, appliedAuthor, sort, rankMonth, cacheFilter, isOfflineCache]);

  useEffect(() => {
    const refreshAgentChanges = (event: Event) => {
      const resource = (event as CustomEvent).detail?.resource;
      if (resource === 'aitag' && allowBackgroundChecks) void loadWorks(page, { silent: true });
    };
    window.addEventListener('nai-project-data-changed', refreshAgentChanges);
    return () => window.removeEventListener('nai-project-data-changed', refreshAgentChanges);
  });

  const refreshCacheStatus = async (targetSort = sort, targetRankMonth = rankMonth) => {
    const status = await aitagService.getCacheStatus({
      sort: targetSort,
      timeRange: getAitagTimeRange(targetSort, targetRankMonth),
    });
    setCacheStatus(status);
    aitagPageCache = { ...aitagPageCache, cacheStatus: status };
    return status;
  };

  const scheduleCacheStatusRefresh = () => {
    if (cacheStatusRefreshTimerRef.current !== null) {
      window.clearTimeout(cacheStatusRefreshTimerRef.current);
    }
    cacheStatusRefreshTimerRef.current = window.setTimeout(() => {
      cacheStatusRefreshTimerRef.current = null;
      refreshCacheStatus().catch(console.error);
    }, 800);
  };

  const mergeCachedFirstImageItems = (cachedItems: AitagWorkSummary[]) => {
    const cachedById = new Map(cachedItems.map(item => [Number(item.id), item]));
    setItems(prev => {
      let changed = false;
      const mergedItems = prev.map(item => {
        const cached = cachedById.get(Number(item.id));
        if (!cached) return item;
        changed = true;
        return mergeAitagWorks([item], [cached])[0];
      });
      if (changed) {
        aitagPageCache = { ...aitagPageCache, items: mergedItems };
      }
      return changed ? mergedItems : prev;
    });
  };

  const refreshCurrentPageFromCache = async () => {
    const data = await aitagService.searchCache({
      page,
      pageSize: PAGE_SIZE,
      q: appliedQ,
      prompt: appliedRemotePrompt,
      author: appliedAuthor,
      sort,
      cacheFilter,
      timeRange: getAitagTimeRange(sort, rankMonth),
    });
    const nextItems = Array.isArray(data.items) ? data.items : [];
    if (nextItems.length > 0) {
      mergeCachedFirstImageItems(nextItems);
      setCacheStatus(data.status || cacheStatus);
      aitagPageCache = { ...aitagPageCache, cacheStatus: data.status || cacheStatus };
    } else {
      await refreshCacheStatus();
    }
  };

  const refreshSelectedWorkFromCache = async (workId: number) => {
    const data = await aitagService.searchCache({
      page: 1,
      pageSize: 1,
      ids: [workId],
      sort,
      timeRange: getAitagTimeRange(sort, rankMonth),
    });
    const refreshedWork = (data.items || []).find(item => item.id === workId);
    if (!refreshedWork) return null;

    setItems(prev => {
      const nextItems = prev.map(item => item.id === workId ? mergeAitagWorks([item], [refreshedWork])[0] : item);
      aitagPageCache = { ...aitagPageCache, items: nextItems };
      return nextItems;
    });
    setCacheStatus(data.status || cacheStatus);
    aitagPageCache = { ...aitagPageCache, cacheStatus: data.status || cacheStatus };
    return refreshedWork;
  };

  useEffect(() => {
    if (!hasLoadedRef.current) {
      loadWorks(1);
    } else {
      refreshCacheStatus().catch(console.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // 筛选把作品全部隐藏时仍要轮询待补齐元数据的作品，否则它们永远无法按条件显示。
    if (!canPollFirstImageCache || isLoading || isOfflineCache || (visibleItems.length === 0 && pendingMetadataItems.length === 0) || !hasPendingFirstImageCache) return;

    let cancelled = false;
    let idleRounds = 0;
    let metadataStallRounds = 0;
    let pollRounds = 0;
    let cancelIdleDelay = () => {};
    const controller = new AbortController();
    // 被筛选暂时隐藏、等待元数据的作品优先轮询。接口单次最多一页，每批有结果后从最新列表补入
    // 尚未轮询的作品，超过一页的待补齐作品也会依次轮到；等待上限按作品各自计算。
    const metadataWaitIds = new Set<number>();
    const metadataReadyIds = new Set<number>();
    const metadataWaitStartedAt = new Map<number, number>();
    const pendingIds = new Set<number>();
    const imageWaitIds = new Set(visibleItems.filter(needsFirstImageCacheRefresh).map(item => Number(item.id)).filter(Number.isFinite));
    const hasMetadataWaits = () => [...pendingIds].some(id => metadataWaitIds.has(id) && !metadataReadyIds.has(id));
    const refillMetadataWaits = () => {
      const newIds = pendingMetadataIdsRef.current.filter(id => !metadataWaitIds.has(id) && !metadataReadyIds.has(id));
      // 原图继续后台保存，但不能占着下一批元数据的轮询名额。
      if (newIds.length) for (const id of pendingIds) {
        if (!metadataWaitIds.has(id) || metadataReadyIds.has(id)) pendingIds.delete(id);
      }
      for (const id of newIds) {
        if (pendingIds.size >= PAGE_SIZE) break;
        metadataWaitIds.add(id);
        metadataWaitStartedAt.set(id, Date.now());
        pendingIds.add(id);
      }
      if (!hasMetadataWaits()) for (const id of imageWaitIds) {
        if (pendingIds.size >= PAGE_SIZE) break;
        pendingIds.add(id);
      }
    };
    refillMetadataWaits();
    const giveUpMetadata = (ids: number[]) => {
      ids.forEach(id => pendingIds.delete(id));
      if (!cancelled && ids.length) setMetadataGiveUpIds(previous => new Set([...previous, ...ids]));
    };
    const expireMetadataWaits = () => giveUpMetadata([...pendingIds].filter(id => (
      metadataWaitIds.has(id) && !metadataReadyIds.has(id) && Date.now() - (metadataWaitStartedAt.get(id) ?? 0) >= METADATA_WAIT_MS
    )));
    const giveUpRemainingMetadata = () => giveUpMetadata([...pendingIds].filter(id => metadataWaitIds.has(id) && !metadataReadyIds.has(id)));

    const waitForFirstImages = async () => {
      while (!cancelled && pendingIds.size > 0 && (pollRounds < 4 || hasMetadataWaits())) {
        if (!hasMetadataWaits()) pollRounds++;
        try {
          const data = await aitagService.waitForFirstImageCache({
            ids: Array.from(pendingIds),
            metadataIds: Array.from(pendingIds).filter(id => metadataWaitIds.has(id) && !metadataReadyIds.has(id)),
            sort,
            timeRange: getAitagTimeRange(sort, rankMonth),
            timeoutMs: 3500,
            intervalMs: 1000,
            signal: controller.signal,
          });
          if (cancelled) return;
          const nextItems = Array.isArray(data.items) ? data.items : [];
          if (nextItems.length > 0) {
            idleRounds = 0;
            metadataStallRounds = 0;
            nextItems.forEach(item => {
              const id = Number(item.id);
              if (!isAitagMetadataPending(item)) {
                metadataReadyIds.add(id);
                if (metadataWaitIds.has(id)) pendingIds.delete(id);
              }
              if (!needsFirstImageCacheRefresh(item) || String(item.firstImageStatus || item.cover_status || '').toLowerCase() === 'error') {
                pendingIds.delete(id); imageWaitIds.delete(id);
              } else {
                imageWaitIds.add(id);
              }
            });
            mergeCachedFirstImageItems(nextItems);
            // 已有首图缓存却仍缺元数据的作品无法再等到结果，按无法判断处理，不占用待补齐名额。
            giveUpMetadata(nextItems.filter(item => isAitagMetadataPending(item) && (!needsFirstImageCacheRefresh(item) || String(item.firstImageStatus || item.cover_status || '').toLowerCase() === 'error')).map(item => Number(item.id)).filter(id => metadataWaitIds.has(id)));
            if (data.status) {
              setCacheStatus(data.status);
              aitagPageCache = { ...aitagPageCache, cacheStatus: data.status };
            } else {
              scheduleCacheStatusRefresh();
            }
          } else {
            if (hasMetadataWaits()) {
              metadataStallRounds++;
              if (metadataStallRounds >= METADATA_STALL_IDLE_ROUNDS) {
                // 连续多轮轮询无任何元数据推进（如上游熔断暂停），及时放行避免自动加载被死锁整整两分钟。
                await refreshCurrentPageFromCache().catch(console.error);
                giveUpRemainingMetadata();
                return;
              }
            }
            if (idleRounds >= FIRST_IMAGE_IDLE_DELAYS_MS.length) {
              if (hasMetadataWaits()) {
                // 后端仍在逐个补齐：沿用最长间隔继续等待，不提前放弃隐藏的作品。
                idleRounds = FIRST_IMAGE_IDLE_DELAYS_MS.length - 1;
              } else {
                await refreshCurrentPageFromCache().catch(console.error);
                giveUpRemainingMetadata();
                return;
              }
            }
            const delay = FIRST_IMAGE_IDLE_DELAYS_MS[idleRounds++];
            await new Promise<void>(resolve => {
              let settled = false;
              const finish = () => {
                if (settled) return;
                settled = true;
                window.clearTimeout(timer);
                resolve();
              };
              const timer = window.setTimeout(finish, delay);
              cancelIdleDelay = finish;
              if (cancelled) finish();
            });
            cancelIdleDelay = () => {};
          }
          expireMetadataWaits();
          refillMetadataWaits();
        } catch (e) {
          if (cancelled) return;
          await refreshCurrentPageFromCache().catch(console.error);
          giveUpRemainingMetadata();
          return;
        }
      }
      if (!cancelled && pendingIds.size > 0) await refreshCurrentPageFromCache().catch(console.error);
      giveUpRemainingMetadata();
    };

    waitForFirstImages().catch(console.error);
    return () => {
      cancelled = true;
      controller.abort();
      cancelIdleDelay();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, appliedQ, appliedPrompt, appliedAuthor, sort, rankMonth, cacheFilter, isLoading, isOfflineCache, hasPendingFirstImageCache, metadataFilterActive, canPollFirstImageCache, chainFilter, savedChainWorkIds]);

  useEffect(() => {
    if (!allowBackgroundChecks || !selectedId || !selectedDetail || selectedDetail.isPreviewOnly || detailHasFullyCachedImages(selectedDetail)) return;

    // 后台缓存进度签名：对比相邻两次轮询读到的作品缓存字段，判断是否有真实推进。
    // 只看内容不看对象引用——searchCache 每次返回的都是新对象，引用比较恒为“变化”。
    const cacheProgressKey = (work?: AitagWorkSummary | null) => {
      if (!work) return '';
      return [
        work.hasFullyCachedImages ? 1 : 0,
        work.hasCachedDetail ? 1 : 0,
        work.localFirstImageUrl || '',
        work.local_cover_url || '',
        work.firstImage?.local_image_url || '',
        work.first_image?.local_image_url || '',
        work.firstImageCachedAt || 0,
        work.cover_cached_at || 0,
        work.detailCachedAt || 0,
      ].join('|');
    };

    let isRefreshing = false;
    let unchangedRounds = 0;
    let lastSignature = cacheProgressKey(selectedDetail.work);

    const timer = window.setInterval(async () => {
      if (isRefreshing) return;
      isRefreshing = true;
      try {
        const refreshedWork = await refreshSelectedWorkFromCache(selectedId);
        if (!refreshedWork?.hasFullyCachedImages) {
          // 尚未完整缓存：对比签名，连续 3 次无变化即停止轮询（后台可能永远完成不了，
          // 如上游失联的作品组），避免无限拉取缓存状态；有推进则归零继续等待。
          const signature = cacheProgressKey(refreshedWork);
          if (signature === lastSignature) {
            unchangedRounds += 1;
            if (unchangedRounds >= 3) window.clearInterval(timer);
          } else {
            lastSignature = signature;
            unchangedRounds = 0;
          }
          return;
        }

        const detail = await aitagService.getWork(selectedId);

        setDetails(prev => {
          const nextDetails = { ...prev, [selectedId]: detail };
          aitagPageCache = { ...aitagPageCache, details: nextDetails };
          return nextDetails;
        });
        setItems(prev => {
          const nextItems = prev.map(item => item.id === selectedId
            ? { ...item, hasCachedDetail: true, hasFullyCachedImages: detailHasFullyCachedImages(detail) }
            : item
          );
          aitagPageCache = { ...aitagPageCache, items: nextItems };
          return nextItems;
        });
        refreshCacheStatus().catch(console.error);
        window.clearInterval(timer);
      } catch (e) {
        console.error(e);
        // 拉取失败同样按“无推进”累计：避免因接口持续异常而无限轮询
        unchangedRounds += 1;
        if (unchangedRounds >= 3) window.clearInterval(timer);
      } finally {
        isRefreshing = false;
      }
    }, 3000);

    return () => {
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, selectedDetail?.images.length, selectedDetail?.isPreviewOnly, allowBackgroundChecks]);

  useEffect(() => {
    aitagPageCache = {
      ...aitagPageCache,
      items,
      details,
      selectedId,
      q,
      prompt,
      author,
      authorLabel,
      sort,
      rankMonth,
      availableMonths,
      cacheFilter,
      appliedQ,
      appliedPrompt,
      appliedAuthor,
      appliedAuthorLabel,
      modelFilter,
      artistFilter,
      chainFilter,
      excludeVibe,
      excludePrecise,
      page,
      total,
      error,
      cacheStatus,
      isOfflineCache,
      hasLoaded: hasLoadedRef.current,
    };
  }, [items, details, selectedId, q, prompt, author, authorLabel, sort, rankMonth, availableMonths, cacheFilter, appliedQ, appliedPrompt, appliedAuthor, appliedAuthorLabel, modelFilter, artistFilter, chainFilter, excludeVibe, excludePrecise, page, total, error, cacheStatus, isOfflineCache]);

  useEffect(() => {
    let cancelled = false;
    aitagService.getMonths()
      .then(data => {
        if (cancelled) return;
        const months = Array.from(new Set((data.months || data.availableMonths || [])
          .map(month => String(month || '').trim())
          .filter(month => /^\d{4}-\d{2}$/.test(month))
        ));
        setAvailableMonths(months);
        aitagPageCache = { ...aitagPageCache, availableMonths: months };
      })
      .catch(console.error);

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (cacheStatusRefreshTimerRef.current !== null) {
        window.clearTimeout(cacheStatusRefreshTimerRef.current);
      }
    };
  }, []);

  const handleSearch = () => {
    aitagPageCache = { ...aitagPageCache, selectedId: null };
    setSelectedId(null);
    loadWorks(1, { resetScroll: true });
  };

  /** 本地筛选即时生效；主动改变条件时从新结果顶部开始浏览。 */
  const changeLocalFilter = (apply: () => void) => {
    batchDetailWork.current = null;
    apply();
    resetScrollPositions();
  };

  /** 清除单个服务端检索条件并立即重新检索；其余项回到已生效的值，不顺带提交未应用的草稿。 */
  const clearSearchText = (field: 'q' | 'prompt' | 'author') => {
    const nextQ = field === 'q' ? '' : appliedQ;
    const nextPrompt = field === 'prompt' ? '' : appliedPrompt;
    const nextAuthor = field === 'author' ? '' : appliedAuthor;
    const nextAuthorLabel = field === 'author' ? '' : appliedAuthorLabel;
    // 条件立即从已生效列表移除：远端检索可能要十几秒甚至失败，不能让叉号看起来没反应。
    aitagPageCache = {
      ...aitagPageCache,
      selectedId: null,
      appliedQ: nextQ,
      appliedPrompt: nextPrompt,
      appliedAuthor: nextAuthor,
      appliedAuthorLabel: nextAuthorLabel,
    };
    setSelectedId(null);
    setQ(nextQ);
    setPrompt(nextPrompt);
    setAuthor(nextAuthor);
    setAuthorLabel(nextAuthorLabel);
    setAppliedQ(nextQ);
    setAppliedPrompt(nextPrompt);
    setAppliedAuthor(nextAuthor);
    setAppliedAuthorLabel(nextAuthorLabel);
    loadWorks(1, { resetScroll: true, qOverride: nextQ, promptOverride: nextPrompt, authorOverride: nextAuthor, authorLabelOverride: nextAuthorLabel });
  };

  /** 从作品详情点击画师直达该画师的全部作品：按画师数字 ID 精确筛选并清空原有关键词。 */
  const filterByAuthor = (target: { id?: number | null; name?: string }) => {
    const nextAuthor = target.id ? String(target.id) : String(target.name || '').trim();
    if (!nextAuthor) return;
    const nextLabel = String(target.name || '').trim() || (target.id ? `#${target.id}` : nextAuthor);
    const nextCacheFilter: AitagCacheFilter = isOfflineCache ? cacheFilter : 'all';
    selectionAnchor.clearAnchor();
    aitagPageCache = {
      ...aitagPageCache,
      selectedId: null,
      q: '',
      appliedQ: '',
      author: nextAuthor,
      appliedAuthor: nextAuthor,
      authorLabel: nextLabel,
      appliedAuthorLabel: nextLabel,
      sort: 'new',
      rankMonth: 'current',
      cacheFilter: nextCacheFilter,
    };
    setSelectedId(null);
    setQ('');
    setAppliedQ('');
    setAuthor(nextAuthor);
    setAppliedAuthor(nextAuthor);
    setAuthorLabel(nextLabel);
    setAppliedAuthorLabel(nextLabel);
    setSort('new');
    setRankMonth('current');
    setCacheFilter(nextCacheFilter);
    loadWorks(1, {
      resetScroll: true,
      qOverride: '',
      authorOverride: nextAuthor,
      authorLabelOverride: nextLabel,
      sortOverride: 'new',
      rankMonthOverride: 'current',
      cacheFilterOverride: nextCacheFilter,
    });
    refreshCacheStatus('new', 'current').catch(console.error);
  };

  const resetFilters = () => {
    // 与单个条件一致：已生效条件立即清空，不等远端重新检索返回。
    aitagPageCache = { ...aitagPageCache, selectedId: null, appliedQ: '', appliedPrompt: '', appliedAuthor: '', appliedAuthorLabel: '' };
    setSelectedId(null);
    setQ('');
    setPrompt('');
    setAuthor('');
    setAuthorLabel('');
    setAppliedQ('');
    setAppliedPrompt('');
    setAppliedAuthor('');
    setAppliedAuthorLabel('');
    setCacheFilter('all');
    setSort('new');
    setRankMonth('current');
    setModelFilter('');
    setArtistFilter('all');
    setChainFilter('all');
    setExcludeVibe(false);
    setExcludePrecise(false);
    setFilterDraft({
      author: '',
      authorLabel: '',
      prompt: '',
      cacheFilter: 'all',
      sort: 'new',
      rankMonth: 'current',
      modelFilter: '',
      artistFilter: 'all',
      chainFilter: 'all',
      excludeVibe: false,
      excludePrecise: false,
    });
    loadWorks(1, { resetScroll: true, qOverride: '', promptOverride: '', authorOverride: '', authorLabelOverride: '', cacheFilterOverride: 'all', sortOverride: 'new', rankMonthOverride: 'current' });
    refreshCacheStatus('new', 'current').catch(console.error);
  };

  const handleFiltersOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setFilterDraft({
        author: appliedAuthor,
        authorLabel: appliedAuthorLabel,
        prompt: appliedPrompt,
        cacheFilter,
        sort,
        rankMonth,
        modelFilter,
        artistFilter,
        chainFilter,
        excludeVibe,
        excludePrecise,
      });
    }
    setShowFilters(nextOpen);
  };

  /** 筛选浮层统一通过「应用筛选」或输入框回车提交，避免修改下拉框/开关时提前变动列表或连续发请求。 */
  const applyFilterDraft = () => {
    const nextRankMonth = filterDraft.sort === 'monthly' ? normalizeAitagRankMonth(filterDraft.rankMonth) : rankMonth;
    const localChanged = filterDraft.modelFilter !== modelFilter
      || filterDraft.artistFilter !== artistFilter
      || filterDraft.chainFilter !== chainFilter
      || filterDraft.excludeVibe !== excludeVibe
      || filterDraft.excludePrecise !== excludePrecise;
    const serverChanged = filterDraft.author !== appliedAuthor
      || filterDraft.prompt !== appliedPrompt
      || filterDraft.cacheFilter !== cacheFilter
      || filterDraft.sort !== sort
      || (filterDraft.sort === 'monthly' && nextRankMonth !== rankMonth)
      || q !== appliedQ;

    if (localChanged) {
      changeLocalFilter(() => {
        setModelFilter(filterDraft.modelFilter);
        setArtistFilter(filterDraft.artistFilter);
        setChainFilter(filterDraft.chainFilter);
        setExcludeVibe(filterDraft.excludeVibe);
        setExcludePrecise(filterDraft.excludePrecise);
      });
    }

    if (serverChanged || !localChanged) {
      const sortOrMonthChanged = filterDraft.sort !== sort || (filterDraft.sort === 'monthly' && nextRankMonth !== rankMonth);
      aitagPageCache = { ...aitagPageCache, selectedId: null };
      setSelectedId(null);
      setAuthor(filterDraft.author);
      setAuthorLabel(filterDraft.authorLabel);
      setPrompt(filterDraft.prompt);
      setCacheFilter(filterDraft.cacheFilter);
      setSort(filterDraft.sort);
      setRankMonth(nextRankMonth);
      loadWorks(1, {
        resetScroll: true,
        promptOverride: filterDraft.prompt,
        authorOverride: filterDraft.author,
        authorLabelOverride: filterDraft.authorLabel,
        cacheFilterOverride: filterDraft.cacheFilter,
        sortOverride: filterDraft.sort,
        rankMonthOverride: nextRankMonth,
      });
      if (sortOrMonthChanged) {
        refreshCacheStatus(filterDraft.sort, nextRankMonth).catch(console.error);
      }
    }
  };

  const handleCacheFilterChange = (nextCacheFilter: AitagCacheFilter) => {
    if (nextCacheFilter === cacheFilter && !isLoading) return;
    aitagPageCache = { ...aitagPageCache, selectedId: null };
    setCacheFilter(nextCacheFilter);
    setSelectedId(null);
    loadWorks(1, { resetScroll: true, cacheFilterOverride: nextCacheFilter });
  };

  const handleSortChange = (nextSort: AitagSort) => {
    if (nextSort === sort && !isLoading) return;
    aitagPageCache = { ...aitagPageCache, selectedId: null };
    setSort(nextSort);
    setSelectedId(null);
    loadWorks(1, { resetScroll: true, sortOverride: nextSort });
    refreshCacheStatus(nextSort).catch(console.error);
  };

  const handleRankMonthChange = (nextRankMonth: string) => {
    const normalized = normalizeAitagRankMonth(nextRankMonth);
    if (normalized === rankMonth && !isLoading) return;
    aitagPageCache = { ...aitagPageCache, selectedId: null };
    setRankMonth(normalized);
    setSelectedId(null);
    loadWorks(1, { resetScroll: true, rankMonthOverride: normalized });
    refreshCacheStatus(sort, normalized).catch(console.error);
  };

  useEffect(() => {
    const sync = () => {
      const states = new Map<string, boolean>();
      for (const item of collectionSnapshot()) if (item.sourceType === 'aitag' && item.sourceId) states.set(item.sourceId, Boolean(states.get(item.sourceId) || !item.archived));
      setItems(previous => previous.map(work => states.has(String(work.id)) ? { ...work, isFavorite: states.get(String(work.id)), is_favorite: states.get(String(work.id)) ? 1 : 0 } : work).filter(work => cacheFilter !== 'favorite' || isAitagFavorite(work)));
    };
    sync(); return subscribeCollection(sync);
  }, [cacheFilter]);

  const updateWorkFavorite = (work: AitagWorkSummary, active: boolean) => {
    setItems(previous => {
      const next = previous.map(item => item.id === work.id ? { ...item, isFavorite: active, is_favorite: active ? 1 : 0 } : item).filter(item => cacheFilter !== 'favorite' || isAitagFavorite(item));
      aitagPageCache = { ...aitagPageCache, items: next };
      return next;
    });
    onRefreshInspiration?.();
  };

  /** 跳到指定页：清掉选择锚点与详情选中，再按新页整页重载。 */
  const goToPage = (target: number) => {
    const nextPage = Math.max(1, Math.min(totalPages, target));
    if (!Number.isFinite(nextPage) || nextPage === page) return;
    selectionAnchor.clearAnchor();
    aitagPageCache = { ...aitagPageCache, selectedId: null };
    setSelectedId(null);
    loadWorks(nextPage, { resetScroll: true });
  };

  const inFlightDetailRequestsRef = useRef<Map<number, Promise<AitagWorkDetail>>>(new Map());

  const getDetail = async (work: AitagWorkSummary, requireComplete = false) => {
    const cached = details[work.id];
    if (cached && !cached.isPreviewOnly && (!requireComplete || cached.images.length >= Math.max(getAitagWorkImageCount(work), getAitagWorkImageCount(cached.work)))) return cached;

    const existingRequest = inFlightDetailRequestsRef.current.get(work.id);
    if (existingRequest) return existingRequest;

    const request = (async () => {
      const detail = await aitagService.getWork(work.id);
      setDetails(prev => {
        const nextDetails = { ...prev, [work.id]: detail };
        aitagPageCache = { ...aitagPageCache, details: nextDetails };
        return nextDetails;
      });
      setItems(prev => {
        const nextItems = prev.map(item => item.id === work.id
          ? {
              ...item,
              hasCachedDetail: true,
              hasFullyCachedImages: detailHasFullyCachedImages(detail),
            }
          : item
        );
        aitagPageCache = { ...aitagPageCache, items: nextItems };
        return nextItems;
      });
      refreshCacheStatus().catch(console.error);
      return detail;
    })();
    inFlightDetailRequestsRef.current.set(work.id, request);
    try {
      return await request;
    } finally {
      if (inFlightDetailRequestsRef.current.get(work.id) === request) {
        inFlightDetailRequestsRef.current.delete(work.id);
      }
    }
  };

  /** 列表首图占位态不含完整元数据；仅在确实缺元数据时才复用/补拉完整详情再取回对应图片。 */
  const hasImageMetadata = (image?: AitagImage | null) => Boolean(image && getAitagMetadataText(image).trim());
  const resolveImageWithMetadata = async (image: AitagImage, work: AitagWorkSummary | null | undefined, index = 0): Promise<AitagImage> => {
    if (hasImageMetadata(image)) return image;
    if (!work) return image;
    const detail = await getDetail(work);
    return detail.images.find(item => item.file_name === image.file_name) || detail.images[index] || detail.images[0] || image;
  };

  const parseImageImportData = (image: AitagImage) => {
    const metadataText = getAitagMetadataText(image);
    if (!metadataText.trim()) {
      throw new Error('没有可导入的图片元数据');
    }

    return parseNovelAIMetadata(metadataText, defaultParams);
  };

  const loadDetail = async (work: AitagWorkSummary) => {
    if (work.id === selectedId) {
      closeMobileDetail();
      return;
    }
    batchDetailWork.current = null;
    aitagPageCache = { ...aitagPageCache, selectedId: work.id };
    selectionAnchor.prepareSelection(work.id);
    setSelectedId(work.id);
    if (details[work.id] && !details[work.id].isPreviewOnly) return;

    const previewDetail = buildPreviewDetail(work);
    if (previewDetail) {
      setDetails(prev => {
        const nextDetails = { ...prev, [work.id]: previewDetail };
        aitagPageCache = { ...aitagPageCache, details: nextDetails };
        return nextDetails;
      });
    }

    setIsDetailLoading(!previewDetail);
    try {
      await getDetail(work);
    } catch (e: any) {
      notify('作品详情加载失败: ' + (e.message || '未知错误'), 'error');
    } finally {
      setIsDetailLoading(false);
    }
  };

  const importingImageRef = useRef<string | null>(null);
  const [importingImage, setImportingImage] = useState<string | null>(null);
  const commitImportToPlayground = (image: AitagImage) => {
    const importData = parseImageImportData(image);
    sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify({ ...importData, mode: 'prompt-fragments', fullMetadata: true, targetMode: 'text-to-image' }));
    notify('参数已导入实验室，正在跳转...');
    onNavigateToPlayground();
  };
  const importToPlayground = (image: AitagImage, index = 0) => {
    if (hasImageMetadata(image)) {
      try {
        commitImportToPlayground(image);
      } catch (e: any) {
        notify(e.message || '导入失败', 'error');
      }
      return;
    }
    const imageKey = `${image.work_id}-${image.file_name}`;
    if (importingImageRef.current !== null) return;
    importingImageRef.current = imageKey;
    setImportingImage(imageKey);
    void (async () => {
      try {
        const resolved = await resolveImageWithMetadata(image, selectedWork, index);
        commitImportToPlayground(resolved);
      } catch (e: any) {
        notify(e.message || '导入失败', 'error');
      } finally {
        importingImageRef.current = null;
        setImportingImage(null);
      }
    })();
  };

  const sendBaseImage = (image: AitagImage, operation: ImageEditOperation) => {
    try {
      const payload: BaseImageImport = { mode: 'base-image', imageEditOperation: operation, baseImageUrl: getMobileOriginalUrl(buildAitagImageUrl(image)) };
      sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify(payload));
      onNavigateToPlayground();
    } catch (error) {
      notify(error instanceof Error ? error.message : t('导入失败'), 'error');
    }
  };

  const buildImageChain = (image: AitagImage, index: number, work: AitagWorkSummary): PromptChain => {
    const importData = parseImageImportData(image);
    const referenceUsage = getAitagWorkReferenceUsage(work);
    // AITag 卡片上的参考徽标同样存成风格串标签，保存后能在风格串页面看到。
    const referenceTags = [
      ...(referenceUsage.precise ? ['精准参考'] : []),
      ...(referenceUsage.vibe ? ['氛围参考'] : []),
    ];
    const now = Date.now();
    return {
      id: `aitag-${image.work_id}-${image.file_name}`, userId: currentUser.id, username: currentUser.username, type: 'style',
      name: `${work.title?.trim() || `aitag-${image.work_id}`} P${index + 1}`,
      description: buildAitagChainDescription(image.work_id), tags: normalizeChainTags(referenceTags), previewImage: buildAitagImageUrl(image),
      basePrompt: importData.prompt, negativePrompt: importData.negativePrompt, modules: [], params: importData.params,
      variableValues: { subject: '' }, createdAt: now, updatedAt: now,
    };
  };

  /** 卡片左上角的快捷收录：只取首图建一条风格串，不打开编辑器、不跳转。 */
  const saveFirstImageToChain = async (work: AitagWorkSummary, image?: AitagImage) => {
    if (!image || savingWorkId !== null) return;
    setSavingWorkId(Number(work.id));
    try {
      // 列表不再携带完整参数：缺元数据时复用/补拉整组详情取回同一张图，保证存下的串带全提示词与参数。
      const target = await resolveImageWithMetadata(image, work, 0);
      await onCreateArtistChain(buildImageChain(target, 0, work), { openEditor: false });
      notify(t('已收录首图到风格串'));
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : t('保存失败'), 'error');
    } finally {
      setSavingWorkId(null);
    }
  };

  const saveAsArtistChain = async (image: AitagImage, index: number) => {
    if (savingImageRef.current !== null) return;
    const imageKey = `${image.work_id}-${image.file_name}`;
    const openEditor = navigateAfterSave;
    // 记录被保存作品当前所在列与列内位置：保存后它移出「未保存」筛选，同列下一张接替居中。
    const savedCard = selectedWork ? document.querySelector<HTMLElement>(`[data-gallery-work-id="${selectedWork.id}"]`) : null;
    const savedColumn = savedCard?.parentElement;
    const savedColumnIndex = savedColumn?.parentElement ? [...savedColumn.parentElement.children].indexOf(savedColumn) : -1;
    const savedIndexInColumn = savedCard && savedColumn ? [...savedColumn.children].indexOf(savedCard) : -1;
    if (savedColumnIndex >= 0 && savedIndexInColumn >= 0) pendingSavedAnchor.current = { columnIndex: savedColumnIndex, indexInColumn: savedIndexInColumn };
    savingImageRef.current = imageKey;
    setSavingImage(imageKey);
    try {
      const targetWork = selectedWork;
      if (!targetWork) throw new Error('作品信息不可用');
      const resolved = hasImageMetadata(image) ? image : await resolveImageWithMetadata(image, targetWork, index);
      const chain = buildImageChain(resolved, index, targetWork);
      await onCreateArtistChain(chain, { openEditor });
      notify('已保存到风格串');
    } catch (e: any) {
      pendingSavedAnchor.current = null;
      notify(e.message || '保存失败', 'error');
    } finally {
      savingImageRef.current = null;
      setSavingImage(null);
    }
  };

  const saveWorkAsArtistChains = async () => {
    if (savingImageRef.current !== null || !selectedWork) return;
    const summary = items.find(item => item.id === selectedWork.id);
    const expectedCount = Math.max(getAitagWorkImageCount(selectedWork), summary ? getAitagWorkImageCount(summary) : 0);
    const work = { ...selectedWork, image_count: expectedCount };
    batchDetailWork.current = work.id;
    const navigateOnSuccess = navigateAfterSave;
    const navigateToChains = onNavigateToChains;
    savingImageRef.current = `batch-${work.id}`;
    setSavingImage(savingImageRef.current);
    setBatchProgress({ workId: work.id, completed: 0, total: 0 });
    try {
      const detail = await getDetail(work, true);
      const images = [...detail.images].sort((a, b) => a.file_name.localeCompare(b.file_name, undefined, { numeric: true }));
      if (detail.isPreviewOnly || images.length === 0 || images.length < Math.max(getAitagWorkImageCount(work), getAitagWorkImageCount(detail.work))) throw new Error(t('作品图片尚未完整加载，请稍后重试'));
      let successful = 0, failed = 0;
      const failedPages: string[] = [];
      let firstError = '';
      setBatchProgress({ workId: work.id, completed: 0, total: images.length });
      for (const [index, image] of images.entries()) {
        const key = `${work.id}-${image.file_name}`;
        if (savedBatchImages.current.has(key)) successful++;
        else {
          try {
            await onCreateArtistChain(buildImageChain(image, index, work), { openEditor: false });
            savedBatchImages.current.add(key); successful++;
          } catch (cause) {
            failed++; failedPages.push(`P${index + 1}`);
            if (!firstError) firstError = cause instanceof Error ? cause.message : t('保存失败');
          }
        }
        setBatchProgress({ workId: work.id, completed: index + 1, total: images.length });
      }
      if (failed === 0) for (const image of images) savedBatchImages.current.delete(`${work.id}-${image.file_name}`);
      const summary = t('批量保存完成：成功 {0} 张，失败 {1} 张', [successful, failed]);
      notify(failed ? `${summary} · ${failedPages.join(', ')} · ${t('保存失败：{0}', [firstError])}` : summary, failed ? 'error' : 'success');
      if (failed === 0 && navigateOnSuccess) navigateToChains?.();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : t('保存失败'), 'error');
    } finally {
      savingImageRef.current = null; setSavingImage(null); setBatchProgress(null);
    }
  };

  const activeFilterCount = Number(Boolean(appliedAuthor.trim())) + Number(Boolean(appliedPrompt.trim())) + Number(cacheFilter !== 'all') + Number(sort !== 'new') + Number(Boolean(modelFilter)) + Number(sort === 'monthly' && rankMonth !== 'current') + Number(artistFilter !== 'all') + Number(chainFilter !== 'all') + Number(excludeVibe) + Number(excludePrecise);
  const cacheFilterLabels: Record<AitagCacheFilter, string> = { all: '全部', favorite: '收藏', full: '已缓存全部', 'first-image': '已缓存首图' };
  const rankMonthLabel = rankMonth === 'older' ? t('更早') : rankMonth === 'current' ? t('当前月份') : rankMonth.replace(/^m/, '');
  // 已生效条件：关键词、画师与提示词按最近一次实际检索显示，输入中的草稿不提前出现。
  const filterChips: Array<{ key: string; label: string; onRemove: () => void }> = [
    ...(appliedQ.trim() ? [{ key: 'q', label: t('关键词：{0}', [appliedQ.trim()]), onRemove: () => clearSearchText('q') }] : []),
    ...(appliedAuthor.trim() ? [{ key: 'author', label: t('画师：{0}', [appliedAuthorLabel || appliedAuthor.trim()]), onRemove: () => { setFilterDraft(cur => ({ ...cur, author: '', authorLabel: '' })); clearSearchText('author'); } }] : []),
    ...(appliedPrompt.trim() ? [{ key: 'prompt', label: t('提示词：{0}', [appliedPrompt.trim()]), onRemove: () => { setFilterDraft(cur => ({ ...cur, prompt: '' })); clearSearchText('prompt'); } }] : []),
    ...(cacheFilter !== 'all' ? [{ key: 'cache', label: t('缓存：{0}', [t(cacheFilterLabels[cacheFilter])]), onRemove: () => { setFilterDraft(cur => ({ ...cur, cacheFilter: 'all' })); handleCacheFilterChange('all'); } }] : []),
    ...(sort === 'monthly' ? [{ key: 'sort', label: t('月榜：{0}', [rankMonthLabel]), onRemove: () => { setFilterDraft(cur => ({ ...cur, sort: 'new', rankMonth: 'current' })); handleSortChange('new'); } }] : []),
    ...(modelFilter ? [{ key: 'model', label: t('模型：{0}', [t(modelFilter)]), onRemove: () => { setFilterDraft(cur => ({ ...cur, modelFilter: '' })); changeLocalFilter(() => setModelFilter('')); } }] : []),
    ...(artistFilter !== 'all' ? [{ key: 'artist', label: artistFilter === 'with' ? t('含画师串') : t('无画师串'), onRemove: () => { setFilterDraft(cur => ({ ...cur, artistFilter: 'all' })); changeLocalFilter(() => setArtistFilter('all')); } }] : []),
    ...(chainFilter !== 'all' ? [{ key: 'chain', label: chainFilter === 'saved' ? t('已存风格串') : t('未存风格串'), onRemove: () => { setFilterDraft(cur => ({ ...cur, chainFilter: 'all' })); changeLocalFilter(() => setChainFilter('all')); } }] : []),
    ...(excludeVibe ? [{ key: 'exclude-vibe', label: t('排除氛围参考'), onRemove: () => { setFilterDraft(cur => ({ ...cur, excludeVibe: false })); changeLocalFilter(() => setExcludeVibe(false)); } }] : []),
    ...(excludePrecise ? [{ key: 'exclude-precise', label: t('排除精准参考'), onRemove: () => { setFilterDraft(cur => ({ ...cur, excludePrecise: false })); changeLocalFilter(() => setExcludePrecise(false)); } }] : []),
  ];
  const hasDraftFilters = Boolean(filterDraft.author.trim())
    || Boolean(filterDraft.prompt.trim())
    || filterDraft.cacheFilter !== 'all'
    || filterDraft.sort !== 'new'
    || Boolean(filterDraft.modelFilter)
    || filterDraft.artistFilter !== 'all'
    || filterDraft.chainFilter !== 'all'
    || filterDraft.excludeVibe
    || filterDraft.excludePrecise;
  const canResetFilters = filterChips.length > 0 || Boolean(q.trim()) || hasDraftFilters;
  const activeChips = filterChips.map(chip => ({ ...chip, disabled: isLoading && (chip.key === 'cache' || chip.key === 'sort') }));
  const renderActiveFilters = () => activeChips.length > 0 && <div role="group" aria-label={t('已生效的筛选条件')} className="mb-3 flex flex-wrap items-center gap-1.5">{activeChips.map(chip => <SearchFilterChip key={chip.key} chip={chip} />)}</div>;
  const renderLocalFilterSelects = (mobile: boolean) => {
    return <>
      <label className={`${TOOLBAR_LABEL_CLASS} ${mobile ? 'col-span-2' : ''}`}>{t("模型版本")}<select value={filterDraft.modelFilter} onChange={event => setFilterDraft(cur => ({ ...cur, modelFilter: event.target.value }))} disabled={(!mobile && isLoading) || modelOptions.length === 0} className={TOOLBAR_FIELD_CLASS}><option value="">{t("全部")}</option>{modelOptions.map(label => <option key={label} value={label}>{t(label)}</option>)}</select></label>
      <label className={TOOLBAR_LABEL_CLASS}>{t("画师串")}<select value={filterDraft.artistFilter} onChange={event => setFilterDraft(cur => ({ ...cur, artistFilter: event.target.value as AitagArtistFilter }))} className={TOOLBAR_FIELD_CLASS}><option value="all">{t("全部")}</option><option value="with">{t("含画师串")}</option><option value="without">{t("无画师串")}</option></select></label>
      <label className={TOOLBAR_LABEL_CLASS}>{t("风格串")}<select value={filterDraft.chainFilter} onChange={event => setFilterDraft(cur => ({ ...cur, chainFilter: event.target.value as AitagChainFilter }))} className={TOOLBAR_FIELD_CLASS}><option value="all">{t("全部")}</option><option value="saved">{t("已保存")}</option><option value="unsaved">{t("未保存")}</option></select></label>
      <div className="col-span-full space-y-2 border-t border-gray-100 pt-3 dark:border-gray-800">
        <div className="grid grid-cols-2 gap-2">
          <FilterToggleButton active={filterDraft.excludeVibe} onClick={() => setFilterDraft(cur => ({ ...cur, excludeVibe: !cur.excludeVibe }))}>{t('排除氛围参考')}</FilterToggleButton>
          <FilterToggleButton active={filterDraft.excludePrecise} onClick={() => setFilterDraft(cur => ({ ...cur, excludePrecise: !cur.excludePrecise }))}>{t('排除精准参考')}</FilterToggleButton>
        </div>
      </div>
    </>;
  };

  return (
    <div className="workspace-canvas aitag-workspace flex-1 min-h-0 flex flex-col bg-gray-50 dark:bg-gray-900">
      <WorkspaceChrome>
<WorkspaceToolbar>
          <span role="status" aria-label={isAitagConnected ? t("aitag.win 连接正常") : t("aitag.win 暂时不可用")} title={isAitagConnected ? t("aitag.win 连接正常") : t("aitag.win 暂时不可用")} className={`h-2.5 w-2.5 flex-none rounded-full ${isAitagConnected ? 'bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.14)]' : 'bg-red-500 shadow-[0_0_0_3px_rgba(239,68,68,0.14)]'}`} />
          <ToolbarPopover title={t("AITag 筛选")} count={activeFilterCount} width={480} open={showFilters} onOpenChange={handleFiltersOpenChange}>
            {(close, mobile) => <div className="space-y-3.5">
              {renderActiveFilters()}
              <div className={`grid gap-3 ${mobile ? 'grid-cols-1' : 'grid-cols-2'}`}>
                <label className={TOOLBAR_LABEL_CLASS}>{t("指定画师")}<input value={filterDraft.author} onChange={event => setFilterDraft(cur => ({ ...cur, author: event.target.value, authorLabel: '' }))} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { applyFilterDraft(); close(); } }} placeholder={t("画师名或数字 ID，仅匹配画师")} className={TOOLBAR_FIELD_CLASS} /></label>
                <label className={TOOLBAR_LABEL_CLASS}>{t("提示词搜索")}<input value={filterDraft.prompt} onChange={event => setFilterDraft(cur => ({ ...cur, prompt: event.target.value }))} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { applyFilterDraft(); close(); } }} placeholder={t("逗号分隔多个条件，- 开头排除")} className={TOOLBAR_FIELD_CLASS} /></label>
              </div>
              <div className={`grid gap-3 ${mobile ? 'grid-cols-2' : 'grid-cols-3'}`}>
                <label className={TOOLBAR_LABEL_CLASS}>{t("缓存")}<select value={filterDraft.cacheFilter} onChange={e => setFilterDraft(cur => ({ ...cur, cacheFilter: e.target.value as AitagCacheFilter }))} disabled={isLoading} className={TOOLBAR_FIELD_CLASS}><option value="all">{t("全部")}</option><option value="favorite">{t("收藏")}</option><option value="full">{t("已缓存全部")}</option><option value="first-image">{t("已缓存首图")}</option></select></label>
                <label className={TOOLBAR_LABEL_CLASS}>{t("排序")}<select value={filterDraft.sort} onChange={e => setFilterDraft(cur => ({ ...cur, sort: e.target.value as AitagSort }))} className={TOOLBAR_FIELD_CLASS}><option value="new">{t("最新")}</option><option value="monthly">{t("月榜")}</option></select></label>
                <label className={TOOLBAR_LABEL_CLASS}>{t("月份")}<select value={filterDraft.sort === 'monthly' ? filterDraft.rankMonth : ''} onChange={e => setFilterDraft(cur => ({ ...cur, rankMonth: normalizeAitagRankMonth(e.target.value) }))} disabled={isLoading || filterDraft.sort !== 'monthly'} className={TOOLBAR_FIELD_CLASS}><option value="">{t("无需月份")}</option><option value="current">{t("当前月份")}</option>{availableMonths.map(month => <option key={month} value={`m${month}`}>{month}</option>)}<option value="older">{t("更早")}</option></select></label>
              </div>
              <div className={`grid gap-3 ${mobile ? 'grid-cols-2' : 'grid-cols-3'}`}>{renderLocalFilterSelects(mobile)}</div>
              {mobile && <div className="appearance-group rounded-xl bg-gray-100 p-3 text-sm text-gray-600 dark:bg-gray-800 dark:text-gray-300">{t('共 {0} 条', [formatCount(total)])}{' · '}{t('已加载 {0} 条', [formatCount(visibleItems.length)])}</div>}
              <FilterPanelFooter onReset={() => { resetFilters(); if (mobile) close(); }} resetDisabled={!canResetFilters}>
                <ToolbarButton tone="primary" onClick={() => { applyFilterDraft(); close(); }}>{t("应用筛选")}</ToolbarButton>
              </FilterPanelFooter>
            </div>}
          </ToolbarPopover>
          <ListJumpButton page={page} totalPages={totalPages} disabled={isLoading} onJump={goToPage} />
          <ToolbarSearch value={q} trailing={hasLoadedRef.current && !isOfflineCache && <ToolbarCountBadge inline total={total} loaded={visibleItems.length} />} onChange={event => setQ(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) handleSearch(); }} aria-label={t('搜索 AITag 作品')} placeholder={t("作品、作者、标题或标签，回车检索")} containerClassName="min-w-0 flex-1 md:max-w-none!">
            <SearchFilterChips chips={activeChips} expanded={showFilters} onMore={() => handleFiltersOpenChange(true)} />
          </ToolbarSearch>
      </WorkspaceToolbar>
      </WorkspaceChrome>
      <div className={`aitag-split relative grid min-h-0 flex-1 grid-cols-1 ${selectedWork ? 'lg:grid-cols-[minmax(0,1fr)_460px]' : ''}`}>
        <main
          ref={mainScrollRef}
          onScroll={() => { selectionAnchor.onScroll(); onMainScrollRestore(); }}
          style={{ overflowAnchor: 'none' }}
          className={`${selectedWork ? 'hidden lg:block' : 'block'} workspace-scroll-viewport min-h-0 overflow-x-hidden overflow-y-auto p-4 md:p-6`}
        >
          {error && (
            <div className={`mb-4 rounded border px-4 py-3 text-sm ${
              isOfflineCache
                ? 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300'
                : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-300'
            }`}>
              {t(error)}
            </div>
          )}

          <div ref={galleryContentRef} className={isLoading || visibleItems.length === 0 ? 'h-full' : undefined}>
          {isLoading && visibleItems.length === 0 ? (
            <PageSpinner />
          ) : visibleItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-gray-400">
              {!error && (isAppending
                ? <InlineSpinner label={t("正在加载更多…")} />
                : pendingMetadataItems.length > 0
                  ? <InlineSpinner label={t("正在读取 {0} 个作品的元数据", [pendingMetadataItems.length])} />
                  : <div className="text-sm">{cacheNeedsMoreData ? t("本地没有这一页，且当前无法联网获取") : t("没有匹配结果")}</div>)}
              {filterChips.length > 0 && <ToolbarButton onClick={resetFilters} className="mt-3">{t("清除筛选")}</ToolbarButton>}
            </div>
          ) : (
            imageDisplay.layout === 'masonry' ? (
              <ShortestColumnMasonry
                resetKey={resultKey}
                items={visibleItems}
                columns={masonryColumns}
                getItemKey={getAitagWorkKey}
                estimateItemHeight={estimateAitagCardHeight}
                renderItem={renderAitagCard}
                stableColumns
              />
            ) : (
            <div className={`${mobileGalleryClassName(imageDisplay)} workspace-card-grid workspace-aitag-grid`} style={mobileGalleryStyle(imageDisplay, masonryColumns)}>
              {visibleItems.map(renderAitagCard)}
            </div>
            )
          )}
          </div>

          <div className="relative flex flex-col items-center gap-2 py-6">
            <div ref={appendSentinelRef} className="h-1 w-full" aria-hidden="true" />
            {/* 追加提示悬浮在底部留白内，absolute 不参与布局，出现/消失都不挤动下方统计行 */}
            {isAppending && visibleItems.length > 0 && <InlineSpinner label={t('正在加载更多…')} className="pointer-events-none absolute left-1/2 top-1 -translate-x-1/2 text-xs" />}
            {appendError && <div role="alert" className="flex items-center gap-2 text-xs text-red-600 dark:text-red-300"><span>{appendError}</span><ToolbarButton onClick={() => void appendNextPage()}>{t('重试加载')}</ToolbarButton></div>}
            <div className="flex justify-center items-center gap-2 text-xs text-gray-500">
              {hasNextPage
                ? <ToolbarButton onClick={() => void appendNextPage()} disabled={isAppending || isLoading || metadataBacklogFull} title={metadataBacklogFull ? t('正在读取待筛选作品的元数据，补齐后会自动继续加载') : undefined}>{t("加载更多")}</ToolbarButton>
                : <span>{t("已全部加载")}</span>}
              {pendingMetadataItems.length > 0 && <InlineSpinner label={t("正在读取 {0} 个作品的元数据", [pendingMetadataItems.length])} className="text-xs" />}
            </div>
          </div>
          <div className="flex justify-center pb-6 -mt-3">
            <div className="appearance-group flex flex-wrap justify-center items-center gap-x-4 gap-y-1 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 px-3 py-2 text-xs text-gray-600 dark:text-gray-300">
              <span title={t("当前筛选下已经成功保存到本地的第一张图数量")}>{t("首图保存 {0}", [formatCount(cacheStatus?.firstImagesCount ?? cacheStatus?.coversCount ?? 0)])}</span>
              <span title={t("已经点开并完整保存详情 JSON 的作品数")}>{t("完整保存 {0}", [formatCount(cacheStatus?.detailsCount || 0)])}</span>
              {isOfflineCache && <span className="text-amber-600 dark:text-amber-300">{t("本地缓存模式")}</span>}
            </div>
          </div>
        </main>

        <DetailSidePanel
          open={Boolean(selectedWork)}
          title={selectedWork?.title || t("作品详情")}
          sensitiveTitle
          headerActions={selectedWork && <>
            <IconButton
              label={batchProgress?.workId === selectedWork.id && batchProgress.total > 0 ? t('批量保存风格串 {0}/{1}', [batchProgress.completed, batchProgress.total]) : t('批量保存风格串')}
              tone="ghost"
              data-appearance={undefined}
              className="!text-emerald-600 hover:!bg-emerald-50 dark:!text-emerald-400 dark:hover:!bg-emerald-950/40"
              disabled={savingImage !== null}
              aria-busy={batchProgress?.workId === selectedWork.id}
              onClick={() => void saveWorkAsArtistChains()}
            >
              {batchProgress?.workId === selectedWork.id ? <LoaderCircle className="animate-spin" /> : <SaveAll />}
            </IconButton>
            <IconButton
              label={t('保存后跳转')}
              tone="ghost"
              data-appearance={undefined}
              className={navigateAfterSave
                ? '!bg-indigo-50 !text-indigo-600 hover:!bg-indigo-100/80 dark:!bg-indigo-950/50 dark:!text-indigo-400 dark:hover:!bg-indigo-900/50'
                : '!text-gray-400 hover:!text-gray-600 dark:!text-gray-500 dark:hover:!text-gray-300'}
              aria-pressed={navigateAfterSave}
              disabled={savingImage !== null}
              onClick={() => setNavigateAfterSave(!navigateAfterSave)}
            >
              <SquareArrowOutUpRight />
            </IconButton>
          </>}
          subInfo={selectedWork ? <>
            {(selectedAuthorName || selectedAuthorId) && <>
              <button
                type="button"
                onClick={() => filterByAuthor({ id: selectedAuthorId, name: selectedAuthorName })}
                title={selectedAuthorId
                  ? t('查看 {0} 的全部作品（ID: {1}）', [selectedAuthorName || String(selectedAuthorId), String(selectedAuthorId)])
                  : t('查看 {0} 的全部作品', [selectedAuthorName])}
                aria-label={t('查看 {0} 的全部作品', [selectedAuthorName || String(selectedAuthorId)])}
                className="inline-block max-w-[9rem] align-bottom truncate rounded font-medium text-indigo-600 transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-400"
              >
                {selectedAuthorName || `#${selectedAuthorId}`}
              </button>
              <span aria-hidden="true">{' · '}</span>
            </>}
            {`#${selectedWork.id} · ${getAitagType(selectedWork)}`}
            <span aria-hidden="true">{' · '}</span>
            <a href={getAitagUrl(selectedWork)} target="_blank" rel="noreferrer" title={t("aitag 原页")} aria-label={t("aitag 原页")} className="whitespace-nowrap transition hover:text-indigo-600 dark:hover:text-indigo-400">aitag↗</a>
            <span aria-hidden="true">{' · '}</span>
            <a href={getPixivUrl(selectedWork)} target="_blank" rel="noreferrer" title={t("Pixiv 原页")} aria-label={t("Pixiv 原页")} className="whitespace-nowrap transition hover:text-indigo-600 dark:hover:text-indigo-400">Pixiv↗</a>
          </> : undefined}
          onBack={closeMobileDetail}
          onClose={closeMobileDetail}
          bodyRef={detailScrollRef}
          onBodyScroll={onDetailScrollRestore}
        >
          {!selectedWork ? (
            <div className="h-full flex items-center justify-center text-sm text-gray-400 text-center px-6">
              {t("选择作品")}</div>
          ) : isDetailLoading && !selectedDetail ? (
            <div className="h-full flex items-center justify-center"><InlineSpinner label={t("加载详情中…")} /></div>
          ) : selectedDetail ? (
            <div className="space-y-4">
              {selectedImages.map(({ image, favorite }, index) => {
                    const promptText = extractAitagPrompt(image);
                    const generationLabels = getAitagGenerationLabels(image);
                    const modelLabel = getAitagModelLabel(image);
                    const detailCardPlaceholder = index === 0 && selectedWork
                      ? getAitagCardCandidates(selectedWork, selectedDetail).map(candidate => findLoadedDisplayUrl(candidate)).find(Boolean) ?? undefined
                      : undefined;
                    const lightboxGallery = selectedImages.length > 1 ? selectedImages.map((entry, idx) => ({
                      src: buildAitagImageUrl(entry.image),
                      placeholderSrc: idx === 0 ? detailCardPlaceholder : undefined,
                      alt: t("AITAG 作品图片"),
                      filename: `aitag-${entry.image.work_id}-p${idx + 1}.png`,
                      favorite: entry.favorite,
                    })) : undefined;

                    return (
                      <div key={image.id || `${image.work_id}-${image.file_name}`} className="appearance-content appearance-card rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 overflow-hidden">
                        <PressRevealSurface touchActions="bar" className="appearance-media group relative">
                          <ViewableImage src={buildAitagImageUrl(image)} placeholderSrc={detailCardPlaceholder} alt={t("AITAG 作品图片")} filename={`aitag-${image.work_id}-p${index + 1}.png`} favorite={favorite} notify={notify} gallery={lightboxGallery} galleryIndex={index} className="w-full max-h-[62vh] object-contain bg-black/5 dark:bg-black/20" loading={index === 0 ? 'eager' : 'lazy'} />
                          <ImageShareOverlay imageUrl={getMobileOriginalUrl(buildAitagImageUrl(image))} filename={`aitag-${image.work_id}-p${index + 1}.png`} favorite={favorite} notify={notify} />
                        </PressRevealSurface>
                        <div className="appearance-group p-3 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1.5">
                              {generationLabels.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {generationLabels.map(label => (
                                    <span key={label} className="rounded bg-indigo-50 dark:bg-indigo-500/10 px-2 py-0.5 text-meta font-medium text-indigo-600 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-500/20">
                                      {t(label)}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <div className="text-xs text-gray-500 dark:text-gray-400 truncate" title={modelLabel || image.image_type}>
                                P{index + 1}{modelLabel ? ` · ${modelLabel}` : ''}
                              </div>
                            </div>
                            <div className="flex flex-none gap-1">
                              <IconButton label={t("保存到风格串")} tone="ghost" className="!text-emerald-600 dark:!text-emerald-400" disabled={savingImage !== null} aria-busy={savingImage === `${image.work_id}-${image.file_name}`} onClick={() => void saveAsArtistChain(image, index)}>{savingImage === `${image.work_id}-${image.file_name}` ? <LoaderCircle className="animate-spin" /> : <Layers />}</IconButton>
                              <IconButton label={t("导入实验室")} tone="ghost" disabled={importingImage !== null} aria-busy={importingImage === `${image.work_id}-${image.file_name}`} onClick={() => importToPlayground(image, index)}>{importingImage === `${image.work_id}-${image.file_name}` ? <LoaderCircle className="animate-spin" /> : <FlaskConical />}</IconButton>
                              <ToolbarPopover key={`${image.work_id}-${image.file_name}`} label="用作底图" title={t('用作底图')} icon={<ImagePlus />} iconOnly iconTone="ghost" disabled={!buildAitagImageUrl(image)} width={208}>
                                {close => <>{([['image-to-image', '图生图'], ['inpaint', '局部重绘'], ['outpaint', '扩图']] as const).map(([operation, label]) => <button key={operation} type="button" className={TOOLBAR_MENU_CLASS} onClick={() => { close(); sendBaseImage(image, operation); }}><ImagePlus />{t(label)}</button>)}</>}
                              </ToolbarPopover>
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-micro font-semibold text-gray-500 dark:text-gray-400">{t("提示词")}</span>
                              <div className="flex flex-none items-center gap-0.5">
                                <PromptLibraryCaptureButton text={promptText} compact />
                                {promptText && <IconButton label={t("复制提示词")} tone="ghost" className="!h-8 !w-8" onClick={() => void navigator.clipboard.writeText(promptText).then(() => notify(t('已复制提示词')), () => notify(t('无法复制，请手动选择文本'), 'error'))}><Copy /></IconButton>}
                              </div>
                            </div>
                            <div className="appearance-group text-xs font-mono text-gray-700 dark:text-gray-300 leading-relaxed bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded p-2 max-h-28 overflow-y-auto custom-scrollbar break-words">
                              {promptText || <span className="text-gray-400">{t("暂无提示词")}</span>}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              {selectedDetail.isPreviewOnly && (
                <div className="rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/30 px-3 py-2 text-xs">
                  <InlineSpinner label={t("已显示本地首图，正在加载完整作品组...")} className="text-xs" /></div>
              )}
            </div>
          ) : (
            <div className="text-sm text-gray-400">{t("详情加载失败")}</div>
          )}
        </DetailSidePanel>
      </div>
    </div>
  );
};

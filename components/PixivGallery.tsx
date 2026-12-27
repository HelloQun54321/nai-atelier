import { useGalleryFrostedCaption } from '../services/appearancePreferences';
import { t, useLanguage, getLanguage } from '../services/i18n';
import { useAlertDialogEffect } from './ConfirmDialog';
import React, { FormEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CircleUserRound,
  Clock,
  Copy,
  FileSearch,
  Filter,
  FlaskConical,
  Heart,
  ImagePlus,
  KeyRound,
  Layers,
  LogIn,
  LoaderCircle,
  RefreshCw,
  ScanSearch,
  Search,
  Sparkles,
  Unplug,
  X,
} from 'lucide-react';
import { db } from '../services/dbService';
import { IMPORT_SESSION_KEY, PendingImportData, parseNovelAIMetadata, type BaseImageImport } from '../services/metadataService';
import { mobileGalleryClassName, mobileGalleryStyle, useMobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { Inspiration, NAIParams, PromptChain, User, type ImageEditOperation } from '../types';
import { externalImageAnalysis, externalImageDrafts, type ExternalImageTags } from '../services/externalImageTags';
import { EmptyState, FilterPill, IconButton, MediaCardShell, PageSpinner, ToolbarButton, ToolbarSearch, WorkspaceChrome, WorkspaceToolbar } from './DesignSystem';
import { ToolbarCountBadge } from './ToolbarCountBadge';
import { DetailSidePanel, DetailImageStage, TagChipGroup } from './DetailPanel';
import { MobileOverflowMenu, useMobileHistoryLayer } from './MobileUI';
import { ExternalImageTools } from './ExternalImageTools';
import { ImageTaggerPanel } from './ImageTaggerPanel';
import { PromptLibraryCaptureButton } from './PromptLibraryAccess';
import { ToolbarPopover, TOOLBAR_MENU_CLASS } from './ToolbarPopover';
import { ShortestColumnMasonry, useMasonryColumnCount } from './ShortestColumnMasonry';
import { SmartImage } from './SmartImage';
import { createCardImagePrefetchController, findLoadedDisplayUrl } from '../services/imagePreload';
import { ImageShareOverlay } from './ImageShareActions';
import { getMobileOriginalUrl } from '../services/mobileImageCache';
import { PressRevealSurface } from './PressRevealSurface';
import { ImageLightbox } from './ImageLightbox';
import { useGallerySelectionAnchor } from './useGallerySelectionAnchor';
import { useGalleryLoadMore } from './useGalleryLoadMore';
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import {
  AitagImage,
  AitagWorkDetail,
  aitagService,
  buildAitagChainDescription,
  buildAitagImageUrl,
  extractAitagPrompt,
  getAitagGenerationLabels,
  getAitagMetadataText,
  getAitagModelBadgeLabel,
  getAitagModelLabel,
  matchAitagImageForPage,
} from '../services/aitagService';
import { normalizeChainTags } from '../services/chainTags';
import { useNavigateAfterSave } from '../services/externalSavePreference';
import { blobToDataUrl } from '../services/labWorkspace';
import {
  PixivConnectionStatus,
  PixivLoginError,
  PixivLoginState,
  PixivLoginStatus,
  PixivFeedMode,
  PixivFeedResult,
  PixivRankingSubMode,
  PixivIllust,
  buildPixivMediaUrl,
  buildPixivPreviewMediaUrl,
  getPixivCurrentPageUrl,
  isPixivAiIllust,
  pixivArtworkUrl,
  pixivPageCount,
  pixivService,
} from '../services/pixivService';
import { galleryHistoryService, GalleryHistoryItem } from '../services/galleryHistoryService';
import './PixivGallery.css';

interface PixivGalleryProps {
  active: boolean;
  selectionFocusEnabled?: boolean;
  currentUser: User;
  notify: (message: string, type?: 'success' | 'error') => void;
  onNavigateToPlayground: () => void;
  onCreateArtistChain?: (chain: PromptChain, options?: { openEditor?: boolean }) => Promise<void>;
  onNavigateToChains?: () => void;
  onRefreshInspiration?: () => void;
}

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

const feedTabs: { id: PixivFeedMode; label: string }[] = [
  { id: 'recommended', label: '推荐' },
  { id: 'following', label: '关注动态' },
  { id: 'bookmarks', label: '我的收藏' },
  { id: 'ranking', label: '排行榜' },
];

const rankingSubModes: { id: PixivRankingSubMode; label: string }[] = [
  { id: 'day_ai', label: 'AI 专榜' },
  { id: 'day', label: '日榜' },
  { id: 'week', label: '周榜' },
  { id: 'month', label: '月榜' },
  { id: 'week_original', label: '原创榜' },
  { id: 'week_rookie', label: '新人榜' },
  { id: 'day_male', label: '男性向' },
  { id: 'day_female', label: '女性向' },
];

const PIXIV_LOGIN_ACTIVE = new Set<PixivLoginState>(['starting', 'awaiting-user', 'exchanging']);
const PIXIV_LOGIN_TERMINAL = new Set<PixivLoginState>(['connected', 'failed', 'canceled', 'timed-out']);
const PIXIV_LOGIN_SESSION_KEY = 'pixiv-login-session-id';
const AITAG_METADATA_CACHE_LIMIT = 100;
const MAX_PIXIV_COVER_BYTES = 12 * 1024 * 1024;
const COVER_ERROR_RE = /封面|图片/;
const isActiveLoginState = (state?: PixivLoginState) => Boolean(state && PIXIV_LOGIN_ACTIVE.has(state));

const formatCount = (value: number) => new Intl.NumberFormat(getLanguage(), {
  notation: Math.abs(value) >= 10000 ? 'compact' : 'standard',
  maximumFractionDigits: 1,
}).format(value);

const formatAitagPageSummary = (pageIndex: number, image: AitagImage | null) => {
  const pageLabel = `P${pageIndex + 1}`;
  if (!image) return pageLabel;
  const badge = getAitagModelBadgeLabel(image);
  if (badge) {
    const modelText = !/^nai\b/i.test(badge) && /^nai/i.test(String(image.image_type || ''))
      ? `NAI ${badge}`
      : badge;
    return `${pageLabel} · ${modelText}`;
  }
  const fallback = getAitagModelLabel(image);
  return fallback ? `${pageLabel} · ${fallback}` : pageLabel;
};

/** 优先复用当前 Pixiv 页已加载图源转 data URL 保存封面，避免 Worker 直连 i.pximg.net 403 或额外下载 AITag 图床。 */
const resolvePixivChainCover = async (illust: PixivIllust, pageIndex: number, matchedImage: AitagImage): Promise<string | undefined> => {
  const candidates = Array.from(new Set([
    getMobileOriginalUrl(buildPixivMediaUrl(illust, pageIndex, 'original')),
    buildPixivPreviewMediaUrl(illust, pageIndex),
  ].filter(Boolean)));
  for (const url of candidates) {
    try {
      const response = await fetch(url, {
        cache: 'force-cache',
        credentials: 'same-origin',
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) continue;
      const blob = await response.blob();
      if (!blob.size || blob.size > MAX_PIXIV_COVER_BYTES) continue;
      if (!/^image\/(?:png|jpeg|webp)$/i.test(blob.type)) continue;
      return await blobToDataUrl(blob);
    } catch {
      // 尝试下一个可用图源
    }
  }
  return buildAitagImageUrl(matchedImage) || undefined;
};

const getPixivHistoryKey = (item: { id: string }) => item.id;
const getPixivIllustKey = (illust: PixivIllust) => illust.id;

export const PixivGallery: React.FC<PixivGalleryProps> = ({ active, selectionFocusEnabled = true, currentUser, notify, onNavigateToPlayground, onCreateArtistChain, onRefreshInspiration }) => {
  useLanguage();
  const imageDisplay = useMobileImageDisplayPreferences('pixiv');
  const scrollRef = useRef<HTMLDivElement>(null);
  const galleryContentRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<PixivConnectionStatus | null>(null);
  const [statusError, setStatusError] = useState('');
  const [refreshToken, setRefreshToken] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [mode, setMode] = useState<PixivFeedMode>('recommended');
  const [searchInput, setSearchInput] = useState('');
  const [rankingMode, setRankingMode] = useState<PixivRankingSubMode>('day_ai');
  const [rankingDate, setRankingDate] = useState('');
  const [searchSort, setSearchSort] = useState<'popular_desc' | 'date_desc' | 'date_asc'>('popular_desc');
  const [bookmarkThreshold, setBookmarkThreshold] = useState<string>('');
  const [showHistory, setShowHistory] = useState(false);
  const [historyItems, setHistoryItems] = useState<GalleryHistoryItem[]>([]);

  const [items, setItems] = useState<PixivIllust[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRelated, setSelectedRelated] = useState<PixivIllust | null>(null);
  const selectionAnchor = useGallerySelectionAnchor(scrollRef, galleryContentRef, selectedId, active, selectionFocusEnabled);
  const onScrollRestore = useKeepAliveScrollRestore(scrollRef, 'pixiv', { skipRestore: selectionAnchor.hasAnchor });
  const [selectedPage, setSelectedPage] = useState(0);
  const [zoomPage, setZoomPage] = useState<number | null>(null);
  const prefetchRef = useRef<ReturnType<typeof createCardImagePrefetchController> | null>(null);
  if (!prefetchRef.current) prefetchRef.current = createCardImagePrefetchController();
  useEffect(() => () => { prefetchRef.current?.cancel(); }, []);
  const [reverseOpen, setReverseOpen] = useState(false);
  const [navigateAfterSave] = useNavigateAfterSave();
  const [aitagDetail, setAitagDetail] = useState<AitagWorkDetail | null>(null);
  const [loadingAitag, setLoadingAitag] = useState(false);
  const [savingAitagChain, setSavingAitagChain] = useState(false);
  const savingAitagChainRef = useRef(false);
  const aitagMetadataCacheRef = useRef<Map<string, AitagWorkDetail | null>>(new Map());
  const aitagAbortRef = useRef<AbortController | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;
  useEffect(() => {
    setZoomPage(null);
    aitagAbortRef.current?.abort();
    aitagAbortRef.current = null;
    setLoadingAitag(false);
    setAitagDetail(null);
  }, [selectedId]);
  useEffect(() => () => {
    aitagAbortRef.current?.abort();
    aitagAbortRef.current = null;
  }, []);
  const [userContext, setUserContext] = useState<{ id: string; name: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [bookmarking, setBookmarking] = useState(false);
  const [relatedItems, setRelatedItems] = useState<PixivIllust[]>([]);
  const [loadingRelated, setLoadingRelated] = useState(false);
  const [relatedCursor, setRelatedCursor] = useState<string | null>(null);
  const [relatedError, setRelatedError] = useState('');
  const detailScrollRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (detailScrollRef.current) detailScrollRef.current.scrollTop = 0;
  }, [selectedId]);
  const relatedSentinelRef = useRef<HTMLDivElement>(null);
  const relatedInFlightRef = useRef(false);
  // "看了又看"加载代际：丢弃快速切换作品后晚到的旧响应
  const relatedLoadSeqRef = useRef(0);
  // 登录轮询的在途守卫与连续失败计数
  const loginPollInFlightRef = useRef(false);
  const loginPollFailureCountRef = useRef(0);
  const [error, setError] = useState('');
  useAlertDialogEffect(error || '', { title: t('加载失败') });
  const [loginSession, setLoginSession] = useState<PixivLoginStatus | null>(null);
  const [loginMessage, setLoginMessage] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [callbackUrl, setCallbackUrl] = useState('');
  const [lanMode, setLanMode] = useState(false);
  const loadedRef = useRef(false);
  const feedRequestRef = useRef(0);
  const loginSessionRef = useRef<PixivLoginStatus | null>(null);
  const loginPollRef = useRef<number | null>(null);

  const selected = useMemo(() => items.find(item => item.id === selectedId) || (selectedRelated?.id === selectedId ? selectedRelated : null), [items, selectedId, selectedRelated]);
  const closeMobileDetail = useMobileHistoryLayer(Boolean(selected), () => { selectionAnchor.preserveOnClose(); setSelectedId(null); }, 'pixiv-detail');
  const connected = Boolean(status?.connected);

  const refreshStatus = async () => {
    try {
      const next = await pixivService.status();
      setStatus(next);
      setStatusError('');
      if (next.connected && !loadedRef.current) void loadFeed('recommended', {});
    } catch (statusFailure) {
      setStatusError(statusFailure instanceof Error ? statusFailure.message : '无法读取 Pixiv 状态');
    }
  };

  const clearLoginPoll = () => {
    if (loginPollRef.current !== null) {
      window.clearInterval(loginPollRef.current);
      loginPollRef.current = null;
    }
  };

  const applyLoginSession = (next: PixivLoginStatus | null) => {
    loginSessionRef.current = next;
    setLoginSession(next);
    if (!next) return;
    if (next.state === 'connected') {
      window.sessionStorage.removeItem(PIXIV_LOGIN_SESSION_KEY);
      return;
    }
    if (PIXIV_LOGIN_TERMINAL.has(next.state)) {
      window.sessionStorage.removeItem(PIXIV_LOGIN_SESSION_KEY);
      clearLoginPoll();
      setLoginMessage(next.message || (next.state === 'canceled' ? '已取消登录' : next.state === 'timed-out' ? '登录超时，请重试' : '登录失败，请重试'));
    }
  };

  const pollLogin = async (sessionId: string) => {
    // 1 秒间隔的轮询加上在途守卫：上一次请求未返回前不叠加新请求
    if (loginPollInFlightRef.current) return;
    loginPollInFlightRef.current = true;
    try {
      const next = await pixivService.getPixivLoginStatus(sessionId);
      // 手动完成、取消或换会话后，旧轮询不能恢复已结束的登录状态。
      if (loginSessionRef.current?.id !== sessionId || !isActiveLoginState(loginSessionRef.current.state)) return;
      loginPollFailureCountRef.current = 0;
      if (next.state === 'connected') {
        clearLoginPoll();
        window.sessionStorage.removeItem(PIXIV_LOGIN_SESSION_KEY);
        loginSessionRef.current = null;
        setLoginSession(null);
        setLoginMessage('');
        loadedRef.current = false;
        setItems([]);
        setNextCursor(null);
        await refreshStatus();
        notify('Pixiv 登录成功');
      } else {
        applyLoginSession(next);
      }
    } catch (pollError) {
      if (loginSessionRef.current?.id !== sessionId || !isActiveLoginState(loginSessionRef.current.state)) return;
      // 网络抖动不应终止登录轮询：连续失败多次才停止并提示，避免卡死在"等待登录"
      loginPollFailureCountRef.current += 1;
      if (loginPollFailureCountRef.current >= 15) {
        clearLoginPoll();
        setLoginMessage(pollError instanceof Error ? pollError.message : '无法读取登录状态');
      }
    } finally {
      loginPollInFlightRef.current = false;
    }
  };

  const startLoginPolling = (sessionId: string) => {
    clearLoginPoll();
    loginPollRef.current = window.setInterval(() => {
      void pollLogin(sessionId);
    }, 1000);
  };

  const detectLanMode = async () => {
    try {
      const response = await fetch('/api/lan/status', { cache: 'no-store' });
      if (!response.ok) return;
      const result = await response.json() as { required?: boolean };
      setLanMode(result.required === true);
    } catch {
      // 本机访问时不需要局域网密码，保持默认
    }
  };

  const handleStartLogin = async () => {
    if (loginBusy || lanMode || isActiveLoginState(loginSessionRef.current?.state)) return;
    setLoginBusy(true);
    setLoginMessage('');
    setCallbackUrl('');
    try {
      const session = await pixivService.startPixivLogin();
      window.sessionStorage.setItem(PIXIV_LOGIN_SESSION_KEY, session.id);
      applyLoginSession(session);
      if (isActiveLoginState(session.state)) startLoginPolling(session.id);
    } catch (startError) {
      const code = (startError as PixivLoginError).code;
      if (code === 'PIXIV_CONNECT_LOCAL_ONLY') {
        setLanMode(true);
        setLoginMessage('请在电脑上登录，手机共用');
      } else {
        setLoginMessage(startError instanceof Error ? startError.message : '登录启动失败');
      }
    } finally {
      setLoginBusy(false);
    }
  };

  const handleCompleteLogin = async (event: FormEvent) => {
    event.preventDefault();
    const session = loginSessionRef.current;
    const value = callbackUrl.trim();
    if (!session || !value || loginBusy) return;
    setLoginBusy(true);
    setLoginMessage('');
    try {
      const completed = await pixivService.completePixivLogin(session.id, value);
      if (completed.state !== 'connected') {
        applyLoginSession(completed);
        return;
      }
      clearLoginPoll();
      window.sessionStorage.removeItem(PIXIV_LOGIN_SESSION_KEY);
      loginSessionRef.current = null;
      setLoginSession(null);
      setCallbackUrl('');
      loadedRef.current = false;
      setItems([]);
      setNextCursor(null);
      await refreshStatus();
      notify('Pixiv 登录成功');
    } catch (completeError) {
      setLoginMessage(completeError instanceof Error ? completeError.message : '无法完成 Pixiv 登录');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleCancelLogin = async () => {
    const session = loginSessionRef.current;
    if (!session || loginBusy) return;
    clearLoginPoll();
    setLoginMessage('');
    try {
      applyLoginSession(await pixivService.cancelPixivLogin(session.id));
    } catch (cancelError) {
      const code = (cancelError as PixivLoginError).code;
      if (code === 'PIXIV_CONNECT_LOCAL_ONLY') {
        setLanMode(true);
        setLoginMessage('请在电脑上登录，手机共用');
      } else {
        setLoginMessage(cancelError instanceof Error ? cancelError.message : '取消失败，请稍后重试');
      }
    }
  };

  useEffect(() => {
    if (active) {
      void refreshStatus();
      void detectLanMode();
      const savedId = window.sessionStorage.getItem(PIXIV_LOGIN_SESSION_KEY);
      if (savedId) {
        applyLoginSession({ id: savedId, state: 'awaiting-user', message: '正在等待登录…', expiresAt: Date.now() + 5 * 60 * 1000 });
        startLoginPolling(savedId);
      }
    } else {
      clearLoginPoll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  useEffect(() => () => { clearLoginPoll(); }, []);

  // 下一页 feed 投机预取：当前页稳定后用 nextCursor 后台请求下一页（网关对 feed
  // 响应自动预热缩略图，等于 JSON 和图片一起备好）；点"加载更多"/触底时直接消费。
  const nextFeedPrefetchRef = useRef<{ mode: PixivFeedMode; cursor: string; promise: Promise<PixivFeedResult<PixivIllust> | null> } | null>(null);

  const scheduleFeedPrefetch = (feedMode: PixivFeedMode, cursor: string | null | undefined, word: string, userId?: string) => {
    if (!cursor) return;
    const existing = nextFeedPrefetchRef.current;
    if (existing && existing.mode === feedMode && existing.cursor === cursor) return;
    const params: Record<string, string> = {};
    if (feedMode === 'search' && word) params.word = word;
    if (feedMode === 'user' && userId) params.user_id = userId;
    nextFeedPrefetchRef.current = {
      mode: feedMode,
      cursor,
      promise: pixivService.feed<PixivIllust>(feedMode, { cursor, params }).catch(() => null),
    };
  };

  const consumeFeedPrefetch = (feedMode: PixivFeedMode, cursor: string): Promise<PixivFeedResult<PixivIllust> | null> | null => {
    const prefetch = nextFeedPrefetchRef.current;
    if (!prefetch || prefetch.mode !== feedMode || prefetch.cursor !== cursor) return null;
    nextFeedPrefetchRef.current = null;
    return prefetch.promise;
  };

  const loadRelated = async (id: string, cursor?: string) => {
    if (cursor && relatedInFlightRef.current) return;
    const sequence = cursor ? relatedLoadSeqRef.current : ++relatedLoadSeqRef.current;
    relatedInFlightRef.current = true;
    setLoadingRelated(true);
    setRelatedError('');
    if (!cursor) { setRelatedItems([]); setRelatedCursor(null); }
    try {
      const result = await pixivService.feed('related', { cursor, params: { illust_id: id } });
      if (sequence !== relatedLoadSeqRef.current) return;
      setRelatedItems(previous => [...new Map((cursor ? [...previous, ...result.items] : result.items).map(item => [item.id, item])).values()]);
      setRelatedCursor(result.nextCursor);
    } catch (cause) {
      if (sequence === relatedLoadSeqRef.current) setRelatedError(cause instanceof Error ? cause.message : t('Pixiv 加载失败'));
    } finally {
      if (sequence === relatedLoadSeqRef.current) { relatedInFlightRef.current = false; setLoadingRelated(false); }
    }
  };

  // 记录足迹与加载相关作品
  useEffect(() => {
    if (selected) {
      galleryHistoryService.recordView({
        id: `pixiv:${selected.id}`,
        source: 'pixiv',
        sourceId: selected.id,
        title: selected.title || `Pixiv #${selected.id}`,
        artistName: selected.user?.name,
        artistId: selected.user?.id,
        previewUrl: buildPixivPreviewMediaUrl(selected, 0),
        sampleUrl: getPixivCurrentPageUrl(selected, 0),
        tags: selected.tags,
        width: selected.width,
        height: selected.height,
        bookmarks: selected.totalBookmarks,
        pageCount: pixivPageCount(selected),
        aiType: selected.aiType,
      });

      void loadRelated(selected.id);
    } else {
      ++relatedLoadSeqRef.current;
      relatedInFlightRef.current = false;
      setRelatedItems([]);
      setRelatedCursor(null);
      setRelatedError('');
      setLoadingRelated(false);
    }
  }, [selected]);

  const loadHistory = () => {
    const history = galleryHistoryService.getHistory('pixiv');
    setHistoryItems(history);
    setShowHistory(true);
  };

  const handleToggleBookmark = async (illust: PixivIllust) => {
    if (bookmarking) return;
    setBookmarking(true);
    const willBookmark = !illust.isBookmarked;
    try {
      if (willBookmark) {
        await pixivService.addBookmark(illust.id);
        notify('已收藏到 Pixiv 账号');
      } else {
        await pixivService.deleteBookmark(illust.id);
        notify('已从 Pixiv 收藏中移除');
      }
      setItems(prev => prev.map(item => (item.id === illust.id ? { ...item, isBookmarked: willBookmark } : item)));
    } catch (e: any) {
      const message = String(e?.message || '');
      // Pixiv 上游常见 400/404 原文（作品失效、收藏状态不同步等），转成可理解提示。
      const friendly = /invalid request/i.test(message)
        ? 'Pixiv 拒绝了该请求（作品可能已失效或状态已变化），请刷新后重试'
        : (message || '操作失败');
      notify(friendly, 'error');
    } finally {
      setBookmarking(false);
    }
  };

  const loadFeed = async (
    nextMode: PixivFeedMode,
    options: {
      cursor?: string;
      word?: string;
      user?: { id: string; name: string };
      ranking_mode?: PixivRankingSubMode;
      date?: string;
    } = {}
  ) => {
    setShowHistory(false);
    const requestId = ++feedRequestRef.current;
    if (options.cursor) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    setError('');
    try {
      const params: Record<string, string> = {};
      if (nextMode === 'search') {
        const rawWord = options.word || searchInput;
        params.word = bookmarkThreshold ? `${rawWord} ${bookmarkThreshold}`.trim() : rawWord;
        if (searchSort) params.sort = searchSort;
      }
      if (nextMode === 'user' && options.user) params.user_id = options.user.id;
      if (nextMode === 'ranking') {
        params.ranking_mode = options.ranking_mode || rankingMode;
        if (options.date !== undefined ? options.date : rankingDate) {
          params.date = options.date !== undefined ? options.date : rankingDate;
        }
      }

      // 命中投机预取（同模式同游标）直接消费；预取失败（null）回退正常请求
      const prefetched = options.cursor ? await consumeFeedPrefetch(nextMode, options.cursor) : null;
      const result = prefetched || await pixivService.feed(nextMode, { cursor: options.cursor, params });
      if (requestId !== feedRequestRef.current) return;
      setMode(nextMode);
      setItems(previous => (options.cursor ? [...previous, ...result.items] : result.items));
      setNextCursor(result.nextCursor);
      scheduleFeedPrefetch(nextMode, result.nextCursor, options.word || searchInput, options.user?.id);
      if (!options.cursor) setUserContext(options.user || null);
      loadedRef.current = true;
      if (!options.cursor) {
        setSelectedId(current => (result.items.some(item => item.id === current) ? current : null));
        requestAnimationFrame(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; });
      }
    } catch (loadError) {
      if (requestId !== feedRequestRef.current) return;
      const message = loadError instanceof Error ? loadError.message : 'Pixiv 加载失败';
      setError(message);
      notify(message, 'error');
    } finally {
      if (requestId === feedRequestRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  };

  const submitSearch = (event?: FormEvent) => {
    event?.preventDefault();
    const word = searchInput.trim();
    if (!word) {
      notify('请输入 Pixiv Tag', 'error');
      return;
    }
    void loadFeed('search', { word });
  };

  const switchTab = (tab: PixivFeedMode) => {
    nextFeedPrefetchRef.current = null;
    if (tab === mode && items.length && !showHistory) return;
    if (tab === 'search') {
      if (searchInput.trim()) void loadFeed('search', { word: searchInput.trim() });
      else {
        feedRequestRef.current += 1;
        setShowHistory(false);
        setMode('search');
        setItems([]);
        setNextCursor(null);
        setSelectedId(null);
        setUserContext(null);
        setLoading(false);
        setLoadingMore(false);
      }
      return;
    }
    void loadFeed(tab, {});
  };

  const loadMore = () => {
    if (!nextCursor || loading || loadingMore || showHistory) return;
    void loadFeed(mode, {
      cursor: nextCursor,
      ...(mode === 'search' ? { word: searchInput } : {}),
      ...(mode === 'ranking' ? { ranking_mode: rankingMode, date: rankingDate } : {}),
    });
  };

  // 滚动接近列表底部时自动加载下一页（追加模式无限滚动）；按钮保留作兜底。
  const autoLoadSentinelRef = useRef<HTMLDivElement>(null);
  useGalleryLoadMore(scrollRef, autoLoadSentinelRef, active && !showHistory && !loading && !loadingMore && !error && Boolean(nextCursor), loadMore, '1200px 0px', nextCursor || '');
  useGalleryLoadMore(detailScrollRef, relatedSentinelRef, active && Boolean(selected && relatedCursor) && !loadingRelated && !relatedError,
    () => { if (selected && relatedCursor) void loadRelated(selected.id, relatedCursor); }, '400px 0px', relatedCursor || '');

  const openAuthorWorks = (userId: string, userName: string) => {
    if (!userId) {
      notify('该历史记录未保存画师信息，无法直达作者全集', 'error');
      return;
    }
    void loadFeed('user', { user: { id: userId, name: userName } });
  };

  const openDetail = (illust: PixivIllust) => {
    selectionAnchor.prepareSelection(illust.id);
    setSelectedRelated(illust);
    setSelectedId(illust.id);
    setSelectedPage(0);
  };

  // 瀑布流（masonry 布局时）：图片按真实宽高比完整显示，最短列分配互相补齐。
  const masonryColumns = useMasonryColumnCount(imageDisplay, undefined, galleryContentRef, undefined, false, Boolean(selected));
  const getIllustRatio = (illust: PixivIllust) => {
    const ratio = Number(illust.width) / Math.max(1, Number(illust.height) || 1);
    return Number.isFinite(ratio) && ratio > 0 ? ratio : 0.75;
  };
  const frostedCaption = useGalleryFrostedCaption();
  const estimatePixivCardHeight = React.useCallback((illust: PixivIllust, columnWidth: number) => {
    const imageHeight = Math.max(1, columnWidth) / Math.max(0.1, getIllustRatio(illust));
    return imageHeight + (frostedCaption ? 2 : 36);
  }, [frostedCaption]);
  const estimatePixivHistoryHeight = React.useCallback((_item: unknown, columnWidth: number) => columnWidth * 1.5 + (frostedCaption ? 2 : 36), [frostedCaption]);
  const renderPixivCard = (illust: PixivIllust) => {
    const title = illust.title || `Pixiv #${illust.id}`;
    const pageCount = pixivPageCount(illust);
    const isAi = isPixivAiIllust(illust);
    const ratio = `${illust.width || 3} / ${illust.height || 4}`;
    // 缩略图源优先 medium（540px，保持真实比例）：卡片显示宽度约 320px，
    // medium 仍是缩小显示不损清晰度，而 large（~1200px master，单张 0.3-1.5MB）
    // 会让每张封面的上游流量放大 5-10 倍。square 档是方形裁切版，仅作最后回退。
    // 原图不在卡片上升级加载——点开详情才加载原图（详情页自带 preview→original 链）。
    const previewSrc = illust.urls.medium || illust.urls.large || illust.urls.thumb;
    const hoverPrefetchUrl = buildPixivPreviewMediaUrl(illust, 0);
    const pressPrefetchUrl = buildPixivMediaUrl(illust, 0, 'original');
    return <MediaCardShell pressReveal key={illust.id} data-gallery-work-id={illust.id} data-safe-mode-work="true" selected={selectedId === illust.id} className={`mobile-gallery-item gallery-image-card group relative flex-col ${selectionFocusEnabled && selectedId !== null && selectedId !== illust.id ? 'brightness-[.7]' : ''}`}>
      <button
        type="button"
        onPointerEnter={() => prefetchRef.current?.onPointerEnter(hoverPrefetchUrl)}
        onPointerLeave={() => prefetchRef.current?.onPointerLeave()}
        onPointerDown={() => prefetchRef.current?.onPointerDown(pressPrefetchUrl)}
        onClick={() => openDetail(illust)}
        className="gallery-card-visual block w-full text-left"
      >
        <div className="appearance-media mobile-gallery-frame relative aspect-[3/4] overflow-hidden bg-gray-200 dark:bg-gray-800" style={{ '--mobile-image-ratio': ratio } as React.CSSProperties}>
          <SmartImage
            src={previewSrc}
            alt={title}
          />
          {isAi && (
            <span
              data-pixiv-ai-badge="true"
              title={t("AI 作品")}
              className="pointer-events-none absolute left-2 top-2 z-10 rounded-md bg-indigo-600/90 px-1.5 py-0.5 text-mini font-bold leading-none tracking-wide text-white shadow-sm"
            >
              AI
            </span>
          )}
        </div>
        <div className="gallery-card-caption px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <p data-safe-mode-title="true" className="min-w-0 flex-1 truncate text-xs font-bold">{title}</p>
            {pageCount > 1 && <span className="gallery-card-meta flex-none text-micro tabular-nums text-gray-500">{t("{0}页", [pageCount])}</span>}
          </div>
        </div>
      </button>
      <ImageShareOverlay imageUrl={buildPixivMediaUrl(illust, 0, 'original')} filename={`pixiv-${illust.id}-p1.png`} favorite={collectionGroup(illust)} notify={notify} />
    </MediaCardShell>;
  };

  const renderHistoryCard = (item: GalleryHistoryItem) => {
    const pageCount = Math.max(1, Number(item.pageCount) || 1);
    const isAi = isPixivAiIllust({ aiType: item.aiType, tags: item.tags });
    return (
      <MediaCardShell pressReveal key={item.id} style={{ contentVisibility: 'visible' }} data-gallery-work-id={item.sourceId} selected={selectedId === String(item.sourceId)} className={`mobile-gallery-item gallery-image-card group relative flex-col ${selectionFocusEnabled && selectedId !== null && selectedId !== String(item.sourceId) ? 'brightness-[.7]' : ''}`}>
        <button
          type="button"
          onPointerEnter={() => prefetchRef.current?.onPointerEnter(item.previewUrl ? getMobileOriginalUrl(item.previewUrl) : '')}
          onPointerLeave={() => prefetchRef.current?.onPointerLeave()}
          onPointerDown={() => prefetchRef.current?.onPointerDown(item.sampleUrl ? getMobileOriginalUrl(item.sampleUrl) : '')}
          onClick={() => {
            const existing = items.find(p => p.id === String(item.sourceId));
            if (existing) {
              openDetail(existing);
            } else {
              const dummyIllust: PixivIllust = {
                id: String(item.sourceId),
                title: item.title,
                type: 'illust',
                caption: '',
                restrict: 0,
                xRestrict: 0,
                aiType: item.aiType,
                isBookmarked: false,
                tags: item.tags,
                pageCount: 1, // 修复 H1：足迹中仅记录单张预览图，页数对齐为 1 避免翻页器静默失效
                width: item.width || 800,
                height: item.height || 1200,
                totalBookmarks: item.bookmarks || 0,
                totalViews: 0,
                createDate: new Date(item.viewedAt).toISOString(),
                user: {
                  id: item.artistId || '',
                  name: item.artistName || '',
                  account: '',
                },
                urls: {
                  thumb: item.previewUrl,
                  medium: item.previewUrl,
                  large: item.previewUrl,
                  original: item.sampleUrl,
                },
                metaPages: item.sampleUrl ? [item.sampleUrl] : [],
              };
              setItems(prev => [dummyIllust, ...prev]);
              openDetail(dummyIllust);
            }
          }}
          className="gallery-card-visual block w-full text-left"
        >
          <div className="appearance-media mobile-gallery-frame relative aspect-[3/4] overflow-hidden bg-gray-200 dark:bg-gray-800">
            <SmartImage src={item.previewUrl} alt={item.title} />
            {isAi && (
              <span
                data-pixiv-ai-badge="true"
                title={t("AI 作品")}
                className="pointer-events-none absolute left-2 top-2 z-10 rounded-md bg-indigo-600/90 px-1.5 py-0.5 text-mini font-bold leading-none tracking-wide text-white shadow-sm"
              >
                AI
              </span>
            )}
          </div>
          <div className="gallery-card-caption px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <p className="min-w-0 flex-1 truncate text-xs font-bold">{item.title}</p>
              {pageCount > 1 && <span className="gallery-card-meta flex-none text-micro tabular-nums text-gray-500">{t("{0}页", [pageCount])}</span>}
            </div>
          </div>
        </button>
        {item.sampleUrl && <ImageShareOverlay imageUrl={getMobileOriginalUrl(item.sampleUrl)} filename={`pixiv-${item.sourceId}-p1.png`} favorite={{ imageUrl: item.sampleUrl, title: item.title, sourceType: 'pixiv', sourceId: String(item.sourceId), imageId: '0', sourceUrl: 'https://www.pixiv.net/artworks/' + encodeURIComponent(String(item.sourceId)) }} notify={notify} />}
      </MediaCardShell>
    );
  };

  const handleConnect = async (event: FormEvent) => {
    event.preventDefault();
    if (!refreshToken.trim()) {
      notify('请输入 Pixiv refresh token', 'error');
      return;
    }
    setConnecting(true);
    try {
      await pixivService.connect(refreshToken.trim());
      notify('Pixiv 已连接');
      loadedRef.current = false;
      setItems([]);
      setNextCursor(null);
      await refreshStatus();
    } catch (connectError) {
      notify(connectError instanceof Error ? connectError.message : '连接 Pixiv 失败', 'error');
    } finally {
      setRefreshToken('');
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    feedRequestRef.current += 1;
    nextFeedPrefetchRef.current = null;
    try {
      await pixivService.disconnect();
      setStatus(previous => (previous ? { ...previous, connected: false } : previous));
      setItems([]);
      setNextCursor(null);
      setSelectedId(null);
      setUserContext(null);
      setRefreshToken('');
      loadedRef.current = false;
      notify('已断开 Pixiv');
    } catch (disconnectError) {
      notify(disconnectError instanceof Error ? disconnectError.message : '断开 Pixiv 失败', 'error');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  const importToPlayground = (prompt: string) => {
    const pending: PendingImportData = {
      prompt,
      negativePrompt: '',
      params: defaultParams,
      mode: 'append-prompt',
    };
    sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify(pending));
    notify('反推 Tag 已追加到实验室');
    onNavigateToPlayground();
  };

  /** 把当前页原图作为底图送进实验室，与 AITag／法典详情保持同一套入口。 */
  const sendBaseImage = (operation: ImageEditOperation) => {
    if (!selected) return;
    try {
      const payload: BaseImageImport = { mode: 'base-image', imageEditOperation: operation, baseImageUrl: getMobileOriginalUrl(buildPixivMediaUrl(selected, selectedPage, 'original')) };
      sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify(payload));
      onNavigateToPlayground();
    } catch (error) {
      notify(error instanceof Error ? error.message : t('导入失败'), 'error');
    }
  };

  const selectedIsAi = useMemo(() => isPixivAiIllust(selected), [selected]);
  const matchedAitagImage = useMemo(
    () => (aitagDetail ? matchAitagImageForPage(aitagDetail.images, selectedPage) : null),
    [aitagDetail, selectedPage],
  );
  const aitagMetadataText = useMemo(
    () => (matchedAitagImage ? getAitagMetadataText(matchedAitagImage).trim() : ''),
    [matchedAitagImage],
  );
  const aitagPromptText = useMemo(
    () => (matchedAitagImage ? extractAitagPrompt(matchedAitagImage) : ''),
    [matchedAitagImage],
  );
  const aitagModelFullLabel = useMemo(
    () => (matchedAitagImage ? getAitagModelLabel(matchedAitagImage) : ''),
    [matchedAitagImage],
  );
  const aitagPageSummary = useMemo(
    () => formatAitagPageSummary(selectedPage, matchedAitagImage),
    [selectedPage, matchedAitagImage],
  );

  const rememberAitagMetadata = (workId: string, value: AitagWorkDetail | null) => {
    const cache = aitagMetadataCacheRef.current;
    if (cache.has(workId)) cache.delete(workId);
    cache.set(workId, value);
    while (cache.size > AITAG_METADATA_CACHE_LIMIT) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
    }
  };

  /** 手动按需查询 AITag 元数据（仅单次只读 JSON，不做后台自动轮询，切作品自动取消）。 */
  const handleQueryAitagMetadata = async (illust: PixivIllust) => {
    if (loadingAitag) return;
    if (aitagDetail) {
      setAitagDetail(null);
      return;
    }
    const workId = String(illust.id || '').trim();
    if (!workId) return;

    const cache = aitagMetadataCacheRef.current;
    if (cache.has(workId)) {
      const cached = cache.get(workId) ?? null;
      if (cached) {
        setAitagDetail(cached);
      } else {
        notify(t('AITag 未收录该作品'));
      }
      return;
    }

    aitagAbortRef.current?.abort();
    const controller = new AbortController();
    aitagAbortRef.current = controller;
    setLoadingAitag(true);
    try {
      const result = await aitagService.getWorkMetadata(workId, { signal: controller.signal });
      if (controller.signal.aborted || selectedIdRef.current !== illust.id) return;
      if (result.found && result.detail && result.detail.images.length > 0) {
        rememberAitagMetadata(workId, result.detail);
        setAitagDetail(result.detail);
      } else {
        rememberAitagMetadata(workId, null);
        setAitagDetail(null);
        notify(t('AITag 未收录该作品'));
      }
    } catch (cause) {
      if (controller.signal.aborted || (cause instanceof Error && cause.name === 'AbortError')) return;
      if (selectedIdRef.current !== illust.id) return;
      setAitagDetail(null);
      const message = cause instanceof Error ? cause.message : t('未知错误');
      notify(t('查询 AITag 提示词失败：{0}', [message]), 'error');
    } finally {
      if (aitagAbortRef.current === controller) {
        aitagAbortRef.current = null;
        setLoadingAitag(false);
      }
    }
  };

  /** 与 AITag 详情页同源：完整恢复正负词、角色、模型、Seed 与参数进文生图。 */
  const importAitagToPlayground = () => {
    if (!matchedAitagImage) return;
    try {
      const metadataText = getAitagMetadataText(matchedAitagImage);
      if (!metadataText.trim()) throw new Error(t('没有可导入的图片元数据'));
      const importData = parseNovelAIMetadata(metadataText, defaultParams);
      sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify({
        ...importData,
        mode: 'prompt-fragments',
        fullMetadata: true,
        targetMode: 'text-to-image',
      }));
      notify(t('参数已导入实验室，正在跳转...'));
      onNavigateToPlayground();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : t('导入失败'), 'error');
    }
  };

  /** 与 AITag 详情页同源：保存到风格串，封面优先复用当前 Pixiv 页已加载图源。 */
  const saveAitagAsArtistChain = async () => {
    if (!selected || !matchedAitagImage || !onCreateArtistChain || savingAitagChainRef.current || currentUser.role === 'guest') return;
    const openEditor = navigateAfterSave;
    savingAitagChainRef.current = true;
    setSavingAitagChain(true);
    try {
      const metadataText = getAitagMetadataText(matchedAitagImage);
      if (!metadataText.trim()) throw new Error(t('没有可导入的图片元数据'));
      const importData = parseNovelAIMetadata(metadataText, defaultParams);
      const generationLabels = getAitagGenerationLabels(matchedAitagImage);
      const referenceTags = [
        ...(generationLabels.includes('精准参考 (Precise Reference)') ? ['精准参考'] : []),
        ...(generationLabels.includes('氛围参考 (Vibe Transfer)') ? ['氛围参考'] : []),
      ];
      const previewImage = await resolvePixivChainCover(selected, selectedPage, matchedAitagImage);
      const now = Date.now();
      const chain: PromptChain = {
        id: `aitag-${selected.id}-${matchedAitagImage.file_name}`,
        userId: currentUser.id,
        username: currentUser.username,
        type: 'style',
        name: `${selected.title?.trim() || aitagDetail?.work?.title?.trim() || `Pixiv #${selected.id}`} P${selectedPage + 1}`,
        description: buildAitagChainDescription(selected.id),
        tags: normalizeChainTags(referenceTags),
        previewImage,
        basePrompt: importData.prompt,
        negativePrompt: importData.negativePrompt,
        modules: [],
        params: importData.params,
        variableValues: { subject: '' },
        createdAt: now,
        updatedAt: now,
      };
      try {
        await onCreateArtistChain(chain, { openEditor });
        notify(t('已保存到风格串'));
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : '';
        if (!chain.previewImage || !COVER_ERROR_RE.test(message)) throw cause;
        await onCreateArtistChain({ ...chain, previewImage: undefined }, { openEditor });
        notify(t('封面未能保存，已只保存提示词到风格串'));
      }
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : t('保存失败'), 'error');
    } finally {
      savingAitagChainRef.current = false;
      setSavingAitagChain(false);
    }
  };

  const collectionImage = (illust: PixivIllust, page: number) => {    const reverse = externalImageDrafts.get('pixiv:' + illust.id + ':' + page);
    return { imageUrl: getPixivCurrentPageUrl(illust, page), sourceType: 'pixiv' as const, sourceId: illust.id, imageId: String(page), sourceUrl: pixivArtworkUrl(illust), title: illust.title + (pixivPageCount(illust) > 1 ? ' · ' + (page + 1) : ''), prompt: reverse?.prompt || '', analysis: externalImageAnalysis(illust.tags, page, reverse) };
  };
  const collectionGroup = (illust: PixivIllust) => ({ ...collectionImage(illust, 0), groupSize: pixivPageCount(illust), getGroup: async () => Array.from({ length: pixivPageCount(illust) }, (_, page) => collectionImage(illust, page)) });

  const saveReverseTags = async (illust: PixivIllust, page: number, reverse?: ExternalImageTags, existing?: Inspiration): Promise<Inspiration> => {
    if (!existing) throw new Error('请先收藏这张图片');
    const updates = { analysis: externalImageAnalysis(illust.tags, page, reverse, existing), ...(reverse ? { prompt: reverse.prompt } : {}) };
    await db.updateInspiration(existing.id, updates);
    onRefreshInspiration?.(); notify('已更新收藏库，原站与反推 Tag 分别保留');
    return { ...existing, ...updates };
  };
  const currentPageCount = selected ? pixivPageCount(selected) : 1;
  const selectedCardPreviewSrc = selected ? (selected.urls.medium || selected.urls.large || selected.urls.thumb) : '';
  const selectedDetailPlaceholder = selected && selectedPage === 0
    ? (findLoadedDisplayUrl(selectedCardPreviewSrc) ?? undefined)
    : undefined;
  const zoomPlaceholder = selected && zoomPage !== null
    ? (findLoadedDisplayUrl(buildPixivPreviewMediaUrl(selected, zoomPage))
      ?? (zoomPage === 0 ? findLoadedDisplayUrl(selectedCardPreviewSrc) : null)
      ?? undefined)
    : undefined;
  const zoomPreloadSrcs = selected && zoomPage !== null && currentPageCount > 1
    ? [zoomPage - 1, zoomPage + 1]
        .filter(pageIdx => pageIdx >= 0 && pageIdx < currentPageCount)
        .map(pageIdx => buildPixivMediaUrl(selected, pageIdx, 'original'))
    : undefined;
  const headerText = mode === 'user' && userContext
    ? `画师：${userContext.name}`
    : mode === 'search'
      ? `搜索：${searchInput || 'Pixiv'}`
      : feedTabs.find(tab => tab.id === mode)?.label || 'Pixiv';

  if (!connected) {
    const activeLogin = loginSession && isActiveLoginState(loginSession.state) ? loginSession : null;
    const waiting = Boolean(activeLogin) || loginBusy;
    return (
      <div className="workspace-canvas flex min-h-0 flex-1 flex-col bg-gray-50 dark:bg-gray-900">
        <WorkspaceChrome>
        <WorkspaceToolbar>
          <div className="flex min-w-0 flex-1 items-center gap-2 text-sm font-bold text-gray-700 dark:text-gray-200">{t("Pixiv 图库")}</div>
          <MobileOverflowMenu />
        </WorkspaceToolbar>
        </WorkspaceChrome>
        <div className="workspace-scroll-viewport flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto p-6">
          <div className="appearance-group w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-gray-900">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
              <KeyRound className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mb-4 text-center text-base font-black text-gray-800 dark:text-gray-100">{t("Pixiv 图库")}</h2>

            {lanMode ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-meta leading-relaxed text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">{t("请在电脑上登录，手机共用")}</div>
            ) : (
              <ToolbarButton type="button" tone="primary" className="h-12 w-full text-base" disabled={waiting} onClick={() => void handleStartLogin()}>
                {waiting ? <><RefreshCw className="animate-spin" />{t("等待完成…")}</> : <><LogIn />{t("在默认浏览器登录")}</>}
              </ToolbarButton>
            )}

            {activeLogin && (
              <div className="mt-3 space-y-2">
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-meta leading-relaxed text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-300">
                  {t(activeLogin.message) || t("请在默认浏览器完成登录")}
                </div>
                <form onSubmit={handleCompleteLogin} className="space-y-2">
                  <input
                    type="text"
                    autoComplete="off"
                    value={callbackUrl}
                    onChange={event => setCallbackUrl(event.target.value)}
                    placeholder={t("备用：粘贴官方 callback 地址")}
                    aria-label={t("Pixiv 登录完成地址")}
                    className="h-10 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 text-xs text-gray-900 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/10 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:focus:border-indigo-500 dark:focus:bg-gray-900"
                  />
                  <ToolbarButton type="submit" tone="primary" className="w-full" disabled={!callbackUrl.trim() || loginBusy}><LogIn />{t("完成连接")}</ToolbarButton>
                </form>
                <ToolbarButton type="button" tone="danger" className="w-full" disabled={loginBusy} onClick={() => void handleCancelLogin()}><X />{t("取消登录")}</ToolbarButton>
              </div>
            )}

            {loginMessage && <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-meta leading-relaxed text-red-600 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{loginMessage}</div>}
            {statusError && <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-meta leading-relaxed text-red-600 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{statusError}</div>}

            <details className="mt-4 rounded-xl border border-gray-200 dark:border-gray-700">
              <summary className="cursor-pointer select-none rounded-xl px-3 py-2 text-meta font-bold text-gray-500 hover:text-indigo-600 dark:text-gray-400">{t("高级：手动连接")}</summary>
              <form onSubmit={handleConnect} className="border-t border-gray-100 p-3 dark:border-gray-800">
                <label className="mb-1 block text-meta font-bold text-gray-500 dark:text-gray-400" htmlFor="pixiv-refresh-token">Refresh token</label>
                <input
                  id="pixiv-refresh-token"
                  type="password"
                  autoComplete="off"
                  value={refreshToken}
                  onChange={event => setRefreshToken(event.target.value)}
                  placeholder={t("粘贴 refresh token")}
                  className="h-10 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/10 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:focus:border-indigo-500 dark:focus:bg-gray-900"
                />
                <ToolbarButton type="submit" tone="primary" disabled={connecting} className="mt-3 w-full"><KeyRound />{connecting ? t("连接中…") : t("连接")}</ToolbarButton>
              </form>
            </details>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="workspace-canvas flex min-h-0 flex-1 flex-col bg-gray-50 dark:bg-gray-900">
      <WorkspaceChrome>
      <WorkspaceToolbar className="pixiv-toolbar" scrollable={false}>
        <div className="pixiv-toolbar-primary">
        {/* 计数徽标必须在主行内部：pixiv-toolbar 是纵向布局，放在外层会独占一整行把顶栏撑高。 */}
        <ToolbarCountBadge total={showHistory ? historyItems.length : items.length} />
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <form onSubmit={submitSearch} className="flex min-w-0 flex-1 items-center">
            <ToolbarSearch
              value={searchInput}
              onChange={event => setSearchInput(event.target.value)}
              placeholder={t("Pixiv Tag 搜索，回车直接检索")}
              aria-label={t("搜索 Pixiv")}
              containerClassName="min-w-0 flex-1 md:max-w-none"
            />
          </form>
          <div className="pixiv-feed-nav hidden min-w-0 items-center gap-1.5 overflow-x-auto md:flex">
            {feedTabs.map(tab => {
              const active = !showHistory && mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (showHistory) {
                      setShowHistory(false);
                      void loadFeed(tab.id, {});
                    } else {
                      switchTab(tab.id);
                    }
                  }}
                  aria-pressed={active}
                  className={`h-10 flex-none whitespace-nowrap rounded-xl border px-3 text-sm font-semibold transition-colors ${
                    active
                      ? 'border-indigo-600 bg-indigo-700 text-white shadow-sm dark:border-indigo-400/25 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90'
                      : 'appearance-group border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-gray-700 dark:hover:text-white'
                  }`}
                >
                  {t(tab.label)}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => (showHistory ? (setShowHistory(false), void loadFeed('recommended', {})) : loadHistory())}
              aria-pressed={showHistory}
              className={`h-10 flex-none whitespace-nowrap rounded-xl border px-3 text-sm font-semibold transition-colors ${
                showHistory
                  ? 'border-indigo-600 bg-indigo-700 text-white shadow-sm dark:border-indigo-400/25 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90'
                  : 'appearance-group border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-gray-700 dark:hover:text-white'
              }`}
            >
              {t("足迹")}</button>
            {userContext && (
              <button
                type="button"
                onClick={() => void loadFeed('recommended', {})}
                className="appearance-group h-10 flex-none whitespace-nowrap rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-indigo-600 hover:bg-indigo-50 dark:border-gray-800 dark:bg-gray-900 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
              >
                {t("返回推荐")}</button>
            )}
          </div>
        </div>
        <ToolbarPopover label={t("账户")} title={t("Pixiv 账户")} icon={<CircleUserRound />} width={280}>
          {close => <button type="button" onClick={() => { close(); void handleDisconnect(); }} className={TOOLBAR_MENU_CLASS + ' !text-red-600 dark:!text-red-400'}><Unplug />{t("断开 Pixiv 连接")}</button>}
        </ToolbarPopover>
        <MobileOverflowMenu />
        </div>

      {/* 移动端独立导航行（搜索与操作按钮保持首行，导航 Tab 单行横向滚动） */}
      <div className="pixiv-mobile-nav flex min-w-0 items-center gap-1.5 overflow-x-auto md:hidden">
        {feedTabs.map(tab => {
          const active = !showHistory && mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (showHistory) {
                  setShowHistory(false);
                  void loadFeed(tab.id, {});
                } else {
                  switchTab(tab.id);
                }
              }}
              aria-pressed={active}
              className={`h-9 flex-none whitespace-nowrap rounded-lg border px-2.5 text-meta font-semibold transition-colors ${
                active
                  ? 'border-indigo-600 bg-indigo-700 text-white shadow-sm dark:border-indigo-400/25 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90'
                  : 'appearance-group border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-gray-700 dark:hover:text-white'
              }`}
            >
              {t(tab.label)}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => (showHistory ? (setShowHistory(false), void loadFeed('recommended', {})) : loadHistory())}
          aria-pressed={showHistory}
          className={`h-9 flex-none whitespace-nowrap rounded-lg border px-2.5 text-meta font-semibold transition-colors ${
            showHistory
              ? 'border-indigo-600 bg-indigo-700 text-white shadow-sm dark:border-indigo-400/25 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90'
              : 'appearance-group border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-gray-700 dark:hover:text-white'
          }`}
        >
          {t("足迹")}</button>
        {userContext && (
          <button
            type="button"
            onClick={() => void loadFeed('recommended', {})}
            className="appearance-group h-9 flex-none whitespace-nowrap rounded-lg border border-gray-200 bg-white px-2.5 text-meta font-bold text-indigo-600 hover:bg-indigo-50 dark:border-gray-800 dark:bg-gray-900 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
          >
            {t("返回推荐")}</button>
        )}
      </div>

      {/* 排行榜二级工具栏（子模式 + 历史日期穿越） */}
      {mode === 'ranking' && !showHistory && (
        <div className="pixiv-subnav pixiv-ranking-controls">
          <div className="pixiv-ranking-modes">
            {rankingSubModes.map(sub => (
              <FilterPill
                key={sub.id}
                className="pixiv-filter-pill"
                active={rankingMode === sub.id}
                onClick={() => {
                  setRankingMode(sub.id);
                  void loadFeed('ranking', { ranking_mode: sub.id, date: rankingDate });
                }}
              >
                {t(sub.label)}
              </FilterPill>
            ))}
          </div>

          <div className="pixiv-ranking-date text-gray-500 dark:text-gray-400">
            <input
              type="date"
              aria-label={t("历史日期:")}
              title={t("历史日期:")}
              value={rankingDate}
              onChange={e => {
                setRankingDate(e.target.value);
                void loadFeed('ranking', { ranking_mode: rankingMode, date: e.target.value });
              }}
              className="pixiv-date-input rounded-lg border border-gray-200 bg-transparent px-2 text-xs text-gray-800 dark:border-gray-700 dark:text-gray-200"
            />
            {rankingDate && (
              <button
                type="button"
                aria-label={t("恢复默认")}
                onClick={() => {
                  setRankingDate('');
                  void loadFeed('ranking', { ranking_mode: rankingMode, date: '' });
                }}
                className="pixiv-date-reset whitespace-nowrap rounded-lg px-2 text-xs text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
              >
                {t("恢复默认")}</button>
            )}
          </div>
        </div>
      )}

      {/* 搜索二级筛选栏 */}
      {mode === 'search' && !showHistory && (
        <div className="pixiv-subnav pixiv-search-controls">
          <span className="flex shrink-0 items-center gap-1 font-semibold text-gray-500 dark:text-gray-400">
            <Filter className="size-3.5 text-indigo-500" />{t("排序:")}</span>
          {[
            { id: 'popular_desc', label: '热门度' },
            { id: 'date_desc', label: '最新' },
            { id: 'date_asc', label: '最早' },
          ].map(opt => (
            <FilterPill
              key={opt.id}
              className="pixiv-filter-pill"
              active={searchSort === opt.id}
              onClick={() => {
                setSearchSort(opt.id as any);
                if (searchInput.trim()) void loadFeed('search', { word: searchInput.trim() });
              }}
            >
              {t(opt.label)}
            </FilterPill>
          ))}

          <span aria-hidden="true" className="mx-1 h-3.5 w-px shrink-0 bg-gray-200 dark:bg-gray-700" />

          <span className="shrink-0 font-semibold text-gray-500 dark:text-gray-400">{t("收藏门槛:")}</span>
          {[
            { id: '', label: '不限' },
            { id: '10000users入り', label: '10000+ 收藏' },
            { id: '5000users入り', label: '5000+ 收藏' },
            { id: '1000users入り', label: '1000+ 收藏' },
          ].map(opt => (
            <FilterPill
              key={opt.id}
              className="pixiv-filter-pill"
              active={bookmarkThreshold === opt.id}
              onClick={() => {
                setBookmarkThreshold(opt.id);
                if (searchInput.trim()) void loadFeed('search', { word: searchInput.trim() });
              }}
            >
              {t(opt.label)}
            </FilterPill>
          ))}
        </div>
      )}
      </WorkspaceToolbar>
      </WorkspaceChrome>
      <div className={`aitag-split relative grid min-h-0 flex-1 grid-cols-1 ${selected ? 'lg:grid-cols-[minmax(0,1fr)_460px]' : ''}`}>
        <main ref={scrollRef} onScroll={() => { selectionAnchor.onScroll(); onScrollRestore(); }} className={`${selected ? 'hidden lg:block' : 'block'} workspace-scroll-viewport min-h-0 overflow-x-hidden overflow-y-auto p-3 md:p-5`}>
          <div ref={galleryContentRef}>
          {showHistory ? (
            <div className="mb-3 flex items-center justify-between text-xs text-gray-500">
              <span className="font-bold text-gray-700 dark:text-gray-200">{t("本地 Pixiv 浏览足迹 ({0} 条)", [historyItems.length])}</span>
              <button
                type="button"
                onClick={() => {
                  galleryHistoryService.clear('pixiv');
                  setHistoryItems([]);
                  setSelectedId(null);
                }}
                className="text-red-500 hover:underline"
              >
                {t("清空足迹")}</button>
            </div>
          ) : (
            <div className="mb-3 flex items-center justify-between text-xs text-gray-500">
              <span>{headerText}</span>
              <span>{t("{0} 件作品{1}", [items.length, nextCursor ? t(" · 可加载更多") : ''])}</span>
            </div>
          )}

          {showHistory ? (
            historyItems.length ? (
              imageDisplay.layout === 'masonry' ? (
                <ShortestColumnMasonry
                  stableColumns
                  items={historyItems}
                  columns={masonryColumns}
                  getItemKey={getPixivHistoryKey}
                  estimateItemHeight={estimatePixivHistoryHeight}
                  renderItem={renderHistoryCard}
                />
              ) : (
                <div className={`${mobileGalleryClassName(imageDisplay)} workspace-card-grid`} style={mobileGalleryStyle(imageDisplay, masonryColumns)}>
                  {historyItems.map(renderHistoryCard)}
                </div>
              )
            ) : (
              <EmptyState className="min-h-72 py-10" icon={<Clock className="h-8 w-8" />} title={t("暂无 Pixiv 浏览足迹")} />
            )
          ) : loading && !items.length ? (
            <PageSpinner />
          ) : items.length ? (
            imageDisplay.layout === 'masonry' ? (
              <ShortestColumnMasonry
                stableColumns
                items={items}
                columns={masonryColumns}
                getItemKey={getPixivIllustKey}
                estimateItemHeight={estimatePixivCardHeight}
                renderItem={renderPixivCard}
              />
            ) : (
              <div className={`${mobileGalleryClassName(imageDisplay)} workspace-card-grid`} style={mobileGalleryStyle(imageDisplay, masonryColumns)}>
                {items.map(renderPixivCard)}
              </div>
            )
          ) : !loading && (
            <EmptyState className="min-h-72 py-10" icon={<Search className="h-8 w-8" />} title={t("没有找到作品")} />
          )}

          {!showHistory && nextCursor && (
            <div className="mt-5 flex items-center justify-center gap-3 pb-4">
              <ToolbarButton disabled={loading || loadingMore} onClick={() => void loadMore()}>
                <RefreshCw className={loadingMore ? 'animate-spin' : ''} />{t("加载更多")}</ToolbarButton>
              <div ref={autoLoadSentinelRef} className="h-4 w-full max-w-40" aria-hidden="true" />
            </div>
          )}
          {!showHistory && mode === 'ranking' && loadedRef.current && !loading && !loadingMore && !error && items.length > 0 && nextCursor === null && (
            <p className="mt-5 pb-4 text-center text-meta text-gray-400 dark:text-gray-500">
              {t('本期榜单已加载完，共 {0} 件作品', [formatCount(items.length)])}
            </p>
          )}
          </div>
        </main>

        <DetailSidePanel
          open={Boolean(selected)}
          bodyRef={detailScrollRef}
          title={selected ? selected.title : t("作品详情")}
          sensitiveTitle
          subInfo={selected ? t("Pixiv #{0} · {1}×{2} · {3}页", [selected.id, selected.width, selected.height, currentPageCount]) : undefined}
          sourceUrl={selected ? pixivArtworkUrl(selected) : undefined}
          onBack={closeMobileDetail}
          onClose={() => { selectionAnchor.preserveOnClose(); setSelectedId(null); }}
        >
          {selected ? (
            <div className="space-y-4">
              <DetailImageStage
                pressResetKey={`${selected.id}:${selectedPage}`}
                pager={{
                  page: selectedPage,
                  count: currentPageCount,
                  onPrev: () => setSelectedPage(value => Math.max(0, value - 1)),
                  onNext: () => setSelectedPage(value => Math.min(currentPageCount - 1, value + 1)),
                }}
              >
                <button type="button" className="block w-full cursor-zoom-in" aria-label={t("放大查看 Pixiv 图片")} onClick={() => setZoomPage(selectedPage)}><SmartImage
                  eager
                  src={buildPixivPreviewMediaUrl(selected, selectedPage)}
                  placeholderSrc={selectedDetailPlaceholder}
                  upgradeSrc={buildPixivMediaUrl(selected, selectedPage, 'original')}
                  upgradeVariant="original"
                  alt={t("{0} 第 {1} 页", [selected.title, selectedPage + 1])}
                  className="max-h-[62vh] w-full object-contain"
                /></button>
                <ImageShareOverlay imageUrl={buildPixivMediaUrl(selected, selectedPage, 'original')} filename={`pixiv-${selected.id}-p${selectedPage + 1}.png`} favorite={collectionImage(selected, selectedPage)} notify={notify} />
              </DetailImageStage>
              {zoomPage !== null && <ImageLightbox src={buildPixivMediaUrl(selected, zoomPage, 'original')} placeholderSrc={zoomPlaceholder} preloadSrcs={zoomPreloadSrcs} alt={t("{0} 第 {1} 页", [selected.title, zoomPage + 1])} filename={`pixiv-${selected.id}-p${zoomPage + 1}.png`} favorite={collectionImage(selected, zoomPage)} notify={notify} onClose={() => setZoomPage(null)} pager={{ index: zoomPage, count: currentPageCount, onChange: next => { setZoomPage(next); setSelectedPage(next); } }} />}
              {selected.type === 'ugoira' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-meta text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                  {t("动图首帧 · 在 Pixiv 查看动画")}</div>
              )}
              <ExternalImageTools key={`pixiv:${selected.id}:${selectedPage}`} source="pixiv"
                sourcePrompt={selected.tags.join(', ')} onImport={importToPlayground} notify={notify}
                leading={<>
                  <span className="flex-none text-meta text-gray-500">♥ {formatCount(selected.totalBookmarks)}</span>
                  <span className="flex-none text-meta text-gray-500">{t("浏览 {0}", [formatCount(selected.totalViews)])}</span>
                  <button type="button" aria-label={t("查看 {0} 的作者全集", [selected.user.name])} title={t("查看 {0} 的作者全集", [selected.user.name])} onClick={() => openAuthorWorks(selected.user.id, selected.user.name)} className="min-h-10 min-w-0 truncate rounded text-meta font-semibold text-indigo-600 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-400 lg:min-h-0">{selected.user.name}</button>
                </>}
                trailingAction={<>
                  <IconButton
                    label={bookmarking ? t("正在同步 Pixiv 收藏") : selected.isBookmarked ? t("取消 Pixiv 收藏") : t("收藏到 Pixiv")}
                    aria-pressed={Boolean(selected.isBookmarked)}
                    aria-busy={bookmarking}
                    tone="ghost"
                    className={selected.isBookmarked ? '!text-rose-600 dark:!text-rose-400' : ''}
                    disabled={bookmarking}
                    onClick={() => void handleToggleBookmark(selected)}
                  >
                    {bookmarking ? <LoaderCircle className="animate-spin" /> : <span className="relative inline-flex h-5 w-5 items-center justify-center"><Heart className={selected.isBookmarked ? 'fill-current' : ''} /><span aria-hidden="true" className="absolute -bottom-1 -right-1 rounded bg-white px-0.5 text-mini font-black leading-3 text-blue-600 dark:bg-gray-900">P</span></span>}
                  </IconButton>
                  <ToolbarPopover label="用作底图" title={t('用作底图')} icon={<ImagePlus />} iconOnly iconTone="ghost" width={208} disabled={!selected}>
                    {close => <>{([['image-to-image', '图生图'], ['inpaint', '局部重绘'], ['outpaint', '扩图']] as const).map(([operation, label]) => <button key={operation} type="button" className={TOOLBAR_MENU_CLASS} onClick={() => { close(); sendBaseImage(operation); }}><ImagePlus />{t(label)}</button>)}</>}
                  </ToolbarPopover>
                  <IconButton label={t("反推 Tag")} title={t("用本地模型反推这张图的 Tag")} tone="ghost" onClick={() => setReverseOpen(true)}><ScanSearch /></IconButton>
                  {selectedIsAi && (
                    <IconButton
                      label={aitagDetail ? t("收起 AITag 提示词") : t("查询 AITag 原始提示词")}
                      title={aitagDetail ? t("收起 AITag 提示词") : t("查询 AITag 原始提示词")}
                      tone="ghost"
                      aria-pressed={Boolean(aitagDetail)}
                      aria-busy={loadingAitag}
                      disabled={loadingAitag}
                      className={aitagDetail ? '!text-indigo-600 dark:!text-indigo-400' : ''}
                      onClick={() => void handleQueryAitagMetadata(selected)}
                    >
                      {loadingAitag ? <LoaderCircle className="animate-spin" /> : <FileSearch />}
                    </IconButton>
                  )}
                </>}
                between={aitagDetail ? (
                  <section aria-label={t("AITag 提示词")} className="space-y-2.5 border-t border-gray-200 pt-3 dark:border-gray-800">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <h3 className="text-xs font-black text-gray-800 dark:text-gray-100">{t("AITag 提示词")}</h3>
                        <span className="truncate text-meta text-gray-500 dark:text-gray-400" title={aitagModelFullLabel || undefined}>
                          {aitagPageSummary}
                        </span>
                      </div>
                      <div className="flex flex-none items-center gap-1">
                        {matchedAitagImage && <PromptLibraryCaptureButton text={aitagPromptText} compact />}
                        {matchedAitagImage && aitagPromptText && (
                          <IconButton
                            label={t("复制提示词")}
                            tone="ghost"
                            className="!h-8 !w-8"
                            onClick={() => void navigator.clipboard.writeText(aitagPromptText).then(() => notify(t('已复制提示词')), () => notify(t('无法复制，请手动选择文本'), 'error'))}
                          >
                            <Copy />
                          </IconButton>
                        )}
                        <IconButton
                          label={t("保存到风格串")}
                          tone="ghost"
                          className="!text-emerald-600 dark:!text-emerald-400"
                          disabled={!aitagMetadataText || savingAitagChain || !onCreateArtistChain || currentUser.role === 'guest'}
                          aria-busy={savingAitagChain}
                          onClick={() => void saveAitagAsArtistChain()}
                        >
                          {savingAitagChain ? <LoaderCircle className="animate-spin" /> : <Layers />}
                        </IconButton>
                        <IconButton
                          label={t("导入实验室")}
                          tone="ghost"
                          disabled={!aitagMetadataText}
                          onClick={importAitagToPlayground}
                        >
                          <FlaskConical />
                        </IconButton>
                      </div>
                    </div>
                    {matchedAitagImage ? (
                      <div className="appearance-group text-xs font-mono text-gray-700 dark:text-gray-300 leading-relaxed bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded p-2 max-h-28 overflow-y-auto custom-scrollbar break-words">
                        {aitagPromptText || <span className="text-gray-400">{t("暂无提示词")}</span>}
                      </div>
                    ) : (
                      <div className="appearance-group text-xs text-gray-400 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded p-2">
                        {t("AITag 未收录第 {0} 页的提示词", [selectedPage + 1])}
                      </div>
                    )}
                  </section>
                ) : null}
                sourceTags={selected.tags.length > 0 ? (
                  <TagChipGroup
                    chips={selected.tags.map(tag => ({
                      label: tag,
                      onClick: () => {
                        setSearchInput(tag);
                        void loadFeed('search', { word: tag });
                      },
                    }))}
                  />
              ) : null} />
              {reverseOpen && <ImageTaggerPanel contextual open onClose={() => setReverseOpen(false)} notify={notify}
                imageUrl={buildPixivMediaUrl(selected, selectedPage, 'original')} />}

              {/* 相关作品推荐（看了又看） */}
              <section className="border-t border-gray-200 pt-3 dark:border-gray-800">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-black text-gray-700 dark:text-gray-200">
                    <Sparkles className="size-3.5 text-amber-500" />
                    {t("相关作品推荐")}</h3>
                  {loadingRelated && <span className="text-micro text-gray-400">{t("正在寻找相似作品…")}</span>}
                </div>
                {relatedItems.length > 0 ? (
                  <div className="workspace-card-grid grid grid-cols-3 gap-2">
                    {relatedItems.map(rel => {
                      const relPageCount = pixivPageCount(rel);
                      const relIsAi = isPixivAiIllust(rel);
                      return (
                        <PressRevealSurface
                          key={rel.id}
                          className="appearance-media group relative aspect-[3/4] overflow-hidden rounded-lg border border-gray-200 bg-gray-100 dark:border-gray-700 dark:bg-gray-800 hover:border-indigo-500"
                        >
                          <button
                            type="button"
                            onPointerEnter={() => prefetchRef.current?.onPointerEnter(buildPixivPreviewMediaUrl(rel, 0))}
                            onPointerLeave={() => prefetchRef.current?.onPointerLeave()}
                            onPointerDown={() => prefetchRef.current?.onPointerDown(buildPixivMediaUrl(rel, 0, 'original'))}
                            onClick={() => openDetail(rel)}
                            className="h-full w-full"
                            aria-label={t("查看相关作品 {0}", [rel.title])}
                          >
                            <SmartImage
                              src={rel.urls.medium || rel.urls.large || rel.urls.thumb || getPixivCurrentPageUrl(rel, 0)}
                              alt={rel.title}
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                            {relIsAi && (
                              <span
                                data-pixiv-ai-badge="true"
                                title={t("AI 作品")}
                                className="pointer-events-none absolute left-1.5 top-1.5 z-10 rounded bg-indigo-600/90 px-1 py-0.5 text-mini font-bold leading-none text-white shadow-sm"
                              >
                                AI
                              </span>
                            )}
                            <div data-image-action-caption className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/80 to-transparent p-1 text-left text-mini text-white">
                              <p className="min-w-0 flex-1 truncate font-semibold">{rel.title}</p>
                              {relPageCount > 1 && <span className="flex-none opacity-85 tabular-nums">{t("{0}页", [relPageCount])}</span>}
                            </div>
                          </button>
                          <ImageShareOverlay imageUrl={buildPixivMediaUrl(rel, 0, 'original')} filename={`pixiv-${rel.id}-p1.png`} favorite={collectionGroup(rel)} notify={notify} />
                        </PressRevealSurface>
                      );
                    })}
                  </div>
                ) : !loadingRelated && !relatedError && (
                  <p className="text-center text-meta text-gray-400">{t("暂无相关推荐")}</p>
                )}
                {relatedError && <p role="alert" className="py-2 text-xs text-red-500">{relatedError} <ToolbarButton onClick={() => { if (selected) void loadRelated(selected.id, relatedCursor || undefined); }}>{t('重试')}</ToolbarButton></p>}
                {relatedCursor && <div ref={relatedSentinelRef} className="h-4" aria-hidden="true" />}
              </section>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center px-8 text-center text-sm text-gray-400">
              {t("选择作品")}</div>
          )}
        </DetailSidePanel>
      </div>
    </div>
  );
};

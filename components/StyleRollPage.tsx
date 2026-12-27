import { confirmationCostScope } from '../services/dailyConfirmation';
import { flushSync } from 'react-dom';
import { copyTagText } from '../services/externalImageTags';
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, Ban, ChevronDown, ChevronLeft, ChevronRight, Copy, CopyPlus, Download, Heart, HeartOff, Layers, Dice5, FlaskConical, ImagePlus, ListChecks, LoaderCircle, PanelLeft, Pin, Plus, Save, SlidersHorizontal, Square, Trash2, Users, X } from 'lucide-react';
import type { LocalGenItem, PromptChain } from '../types';
import { MobileBottomSheet, MobileOverflowMenu } from './MobileUI';
import { getLanguage, t, useLanguage } from '../services/i18n';
import { formatGenerationDuration, readGenerationDurationMs } from '../services/generationDuration';
import { collectPrunableRollCandidateIds, createDefaultRollTemplate, DEFAULT_NEW_ROLL_RULES, DEFAULT_ROLL_RULES, formatRollStyle, getRollArtistRange, getRollPinnedArtists, makePinnedRollRecordName, nextRollRecordName, normalizeRollAutoPruneKeepRounds, removeRollCandidates, ROLL_MAX_ARTISTS, rollCandidateToChain, rollExperimentSummary, rollSourceId, type RollAutoPruneKeepRounds, type RollChainArtistSource, type RollCandidate, type RollExperiment, type RollExperimentSummary, type RollRepeatCooldown, type RollRules, type RollSourceWeightMode } from '../services/styleRoll';
import { currentRollRound } from '../services/styleRollWorkflow';
import { appendRollRound, recentRollArtistCounts } from '../services/styleRollCore.mjs';
import { useRollPool } from './roll/useRollPool';
import { getRollSeries, nextRollSeriesStep, ROLL_SERIES_STOP_LABELS, rollSeriesWouldOverflow, stopRollSeries, type RollSeriesStopReason } from '../services/styleRollSeries';
import { rollBatchView, rollFavoriteMatches, rollPendingCandidates, rollWorkspaceCandidates, type RollBatch } from '../services/styleRollWorkspace';
import { ARTIST_SAMPLES_CHANGED, getArtistSampleLibrary, normalizeArtistSampleTag } from '../services/artistSamples';
import { loadArtistSampleUrls } from '../services/artistSampleUrls';
import { getSampledArtistTags } from '../services/artistSampleDrafts';
import type { ArtistDictionaryEntry } from '../services/tagDictionary';
import { getAgentRollSession, stopAgentRoll, subscribeAgentRoll } from '../services/agentRollSession';
import { subscribeWorkspaceSync } from '../services/workspaceSync';
import { loadRollBlocklist, loadRollExperiment, loadRollExperiments, loadRollHistory, ROLL_BLOCKLIST_CHANGED, rollCandidateImages, saveRollBlocklist, saveRollExperiment, deleteRollExperiment } from '../services/styleRollApi';
import { normalizeRollArtistKey } from '../services/styleRollSeed';
import { applyForceFreeResolution, OPUS_FREE_PIXEL_LIMIT } from '../services/aspectRatio';
import { beginRollGeneration, readRollApiKey } from '../services/styleRollGeneration';
import { api, notifyLanAccessRequired, parseErrorResponse } from '../services/api';
import { parseHttpError } from '../services/httpErrors.mjs';
import { applyEstimatorRuntime, estimateV45GenerationCost, formatGenerationCostLabel, useAnlasBudget } from '../services/anlasBudget';
import { getPoolMaxOpusPercent, prepareGenerationWithPool, reportPoolKeyCooldown } from '../services/naiKeyPool';
import { isActiveOpusSubscription, useNovelaiUsage } from '../services/naiUsage';
import { useNaiRuntime } from '../services/naiRuntime';
import { getRuntimeNaiModelInfo } from '../services/naiModels';
import { approveGenerationSeries, clearInterruptedGenerationSeries, getGenerationSeriesSession, listInterruptedGenerationSeries, restoreGenerationSeriesSessions, stopGenerationSeriesSession, subscribeGenerationSeries, type GenerationSeriesSession } from '../services/generationSeries';
import { getGenerationQueue, setGenerationInterval, setGenerationQueuePaused } from '../services/generationTask';
import { DEFAULT_GENERATION_INTERVAL_JITTER_PERCENT, DEFAULT_GENERATION_INTERVAL_SECONDS, validateGenerationInterval, validateGenerationIntervalJitter } from '../worker/generationTasks.mjs';
import { localHistory } from '../services/localHistory';
import { IMPORT_SESSION_KEY } from '../services/metadataService';
import { createUuid } from '../services/id';
import { useAlertDialog, useConfirmDialog } from './ConfirmDialog';
import { GenerationOptionsButton, GenerationOptionsPopover } from './GenerationOptions';
import { GenerationKeySelect } from './GenerationKeySelect';
import { useGenerationKeySelection } from './useGenerationKeySelection';
import { EmptyState, IconButton, PageSpinner, ToolbarButton, ToolbarSearch, WorkspaceChrome, WorkspaceToolbar } from './DesignSystem';
import { TOOLBAR_FIELD_CLASS } from './ToolbarPopover';
import { SelectionActionMenu } from './SelectionActionMenu';
import { ToolbarCountBadge } from './ToolbarCountBadge';
import { SmartImage } from './SmartImage';
import { ImageLightbox } from './ImageLightbox';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { ImageShareActions } from './ImageShareActions';
import { ImageCardActions } from './ImageCardActions';
import { PressRevealSurface } from './PressRevealSurface';
import { MobileDetailView } from './MobileUI';
import { DetailSidePanel } from './DetailPanel';
import { StyleRollSetup } from './roll/StyleRollSetup';
import { normalizeArtistUsageKey } from '../services/artistParticipation';
import { StyleRollChainArtistDialog } from './roll/StyleRollChainArtistDialog';
import { StyleRollArtistDialog } from './roll/StyleRollArtistDialog';
import { StyleRollRuleFields } from './roll/StyleRollRuleFields';
import { clearArtistPreference, collectionRevision, collectionSnapshot, collectionTargetActive, ensureCollection, subscribeCollection, toggleArtistPreference } from '../services/collectionFavorites';
import { StyleRollGallery } from './roll/StyleRollGallery';
import { RollRecordNavigation } from './roll/RollRecordNavigation';
import { beginSidebarTransition, endSidebarTransition } from '../services/sidebarTransition';
import { useGallerySelectionAnchor } from './useGallerySelectionAnchor';
import { useCloudQueueStatus } from './CloudQueueStatus';
import { isCloudQueueTaskActive } from '../services/cloudQueue';
import { isRealCloudQueueWaiting, resolveGenerationStatus } from '../services/generationStatus';
import { useMobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { useMasonryColumnCount } from './ShortestColumnMasonry';
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import {
  ReadingBookmarkEntry,
  toggleCardReadingBookmark,
  useReadingBookmarks,
} from '../services/readingBookmarks';
import { useReadingBookmarkTracker } from './useReadingBookmarkTracker';
import { ReadingBookmarkButton } from './ReadingBookmarkButton';
import { batchDownloadImages, notifyBatchExportResult, type BatchDownloadProgress } from '../services/batchImageDownload';
import type { NotifyFn } from './Layout';

interface Props {
  active: boolean; chains: PromptChain[]; enforceFreeStepLimit: boolean; generationStreamPreview: boolean; selectionFocusEnabled?: boolean;
  /** 与实验室共用的全局「强制清空种子」：打开后 Roll 的生成配置也按随机种子提交。 */
  forceEmptySeed?: boolean;
  onForceEmptySeedChange?: (enabled: boolean) => void;
  forceFreeResolution?: boolean;
  onForceFreeResolutionChange?: (enabled: boolean) => void;
  continuousGenerationEnabled?: boolean;
  notify: NotifyFn;
  onSaveChain: (chain: PromptChain) => Promise<PromptChain>;
  onOpenChain: (id: string) => void;
  onNavigateToPlayground: () => void;
  onOpenArtistLibrary?: (name?: string) => void;
  initialPinned?: { tags: string[]; token: number } | null;
}
/** 画师库带入的固定画师只消费一次；页面被保活淘汰后重建也不重复建记录。 */
const consumedPinnedTokens = new Set<number>();
/** 一次出图的结果：连续 Roll 据此决定进入下一轮还是停下。 */
type RollGenerateOutcome = { ok: true } | { ok: false; reason: 'skipped' | 'error' | 'cancelled' | 'declined' | 'record_full' | 'opus_limit'; error?: string };

/** 候选里的画师收藏按钮：收藏的就是画师库里的同一条记录（收藏库 sourceType='artist'）。 */
const ArtistFavoriteButton: React.FC<{ tag: string; sampleUrl?: string }> = ({ tag, sampleUrl }) => {
  useLanguage();
  const [favorite, setFavorite] = useState(false);
  const [busy, setBusy] = useState(false);
  const sync = () => setFavorite(collectionSnapshot().some(item => item.sourceType === 'artist' && !item.archived && item.sourceId && normalizeRollArtistKey(item.sourceId) === normalizeRollArtistKey(tag)));
  useEffect(() => {
    ensureCollection().then(sync).catch(() => undefined);
    return subscribeCollection(sync);
  }, [tag]);
  return <button type="button" aria-label={t(favorite ? '取消收藏画师 {0}' : '收藏画师 {0}', [tag])} title={t(favorite ? '取消收藏画师 {0}' : '收藏画师 {0}', [tag])} aria-pressed={favorite} disabled={busy}
    onClick={async () => {
      if (busy) return;
      setBusy(true);
      // 无样张只收藏 Tag，空封面与画师库一致，不写入假图片地址。
      try { setFavorite(await toggleArtistPreference(tag, sampleUrl || '')); }
      catch { /* 收藏失败保持原状，不打断候选浏览 */ }
      finally { setBusy(false); }
    }}
    className={`mobile-touch flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition disabled:opacity-50 ${favorite ? 'bg-rose-50 text-rose-500 dark:bg-rose-950/50 dark:text-rose-400' : 'text-gray-400 hover:bg-gray-100 hover:text-rose-400 dark:text-gray-500 dark:hover:bg-gray-800'}`}>
    <Heart aria-hidden="true" className={`h-3.5 w-3.5 ${favorite ? 'fill-current' : ''}`} />
  </button>;
};

export const StyleRollPage: React.FC<Props> = ({ active, chains, enforceFreeStepLimit, generationStreamPreview, forceEmptySeed = false, onForceEmptySeedChange, forceFreeResolution = false, onForceFreeResolutionChange, selectionFocusEnabled = true, continuousGenerationEnabled = true, notify, onSaveChain, onOpenChain, onNavigateToPlayground, onOpenArtistLibrary, initialPinned }) => {
  useLanguage();
  const confirm = useConfirmDialog();
  const alertDialog = useAlertDialog();
  const { keyControl, selectedKeyEntry, keyPool, effectiveApiKey, perUseChannel: perUseNaiChannel } = useGenerationKeySelection(readRollApiKey());
  const manualKey = selectedKeyEntry?.key.trim();
  const runtime = useNaiRuntime(); applyEstimatorRuntime(runtime);
  const subscription = useNovelaiUsage(manualKey, { perUse: perUseNaiChannel });
  const budget = useAnlasBudget(manualKey, { perUse: perUseNaiChannel });
  // 列表只保存摘要；当前记录完整加载后放进 experiment，避免每次进页面搬运全部候选与轮次。
  const [experiments, setExperiments] = useState<RollExperimentSummary[]>([]), [experimentId, setExperimentId] = useState('');
  const [experiment, setExperiment] = useState<RollExperiment | undefined>(), [detailId, setDetailId] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setErrorState] = useState('');
  // 生成失败不占用顶部横幅：Roll 常驻小框承担出图过程、结果与失败回执。
  const [generationError, setGenerationError] = useState<{ experimentId: string; message: string; tone: 'error' | 'warning' } | null>(null);
  const setError = useCallback((message: string, source: 'request' | 'generation' = 'request') => {
    // 带换行的消息是「汇总 + 逐条失败详情」，不再按单条 HTTP 错误解析。
    const text = message ? (message.includes('\n') ? message : parseHttpError(message).message) : '';
    if (source === 'generation') setGenerationError(text ? { experimentId, message: text, tone: 'error' } : null);
    else setErrorState(text);
  }, [experimentId]);
  // 请求错误不再顶成一条横幅：交给一次性弹窗，关掉即结束。
  useEffect(() => {
    if (!error) return;
    setErrorState('');
    alertDialog(error);
  }, [error, alertDialog]);
  const [library, setLibrary] = useState<string[]>([]), [libraryLoading, setLibraryLoading] = useState(true), [libraryError, setLibraryError] = useState('');
  const [libraryEntries, setLibraryEntries] = useState<ArtistDictionaryEntry[]>([]);
  const [sampleUrls, setSampleUrls] = useState<Map<string, string>>(new Map());
  const [history, setHistory] = useState<LocalGenItem[]>([]), [historyLoading, setHistoryLoading] = useState(false);
  const [historyReadyId, setHistoryReadyId] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [customCount, setCustomCount] = useState<number | null>(null);
  const [roundRules, setRoundRules] = useState<RollRules>({ ...DEFAULT_NEW_ROLL_RULES });
  const [artistDialogOpen, setArtistDialogOpen] = useState(false);
  const [chainTarget, setChainTarget] = useState<string | null>(null);
  const knownArtists = useMemo(() => new Set(chainTarget === null ? [] : libraryEntries.map(artist => normalizeArtistUsageKey(artist.name))), [libraryEntries, chainTarget]);
  useEffect(() => { setChainTarget(null); }, [active, experimentId]);
  const [artistOverrides, setArtistOverrides] = useState<RollExperiment['artists']>([]);
  const [query, setQuery] = useState('');
  const [selecting, setSelecting] = useState(false), [selectedIds, setSelectedIds] = useState(new Set<string>());
  const [savingCandidateId, setSavingCandidateId] = useState<string | null>(null);
  // 画风记录：桌面用可折叠左栏（与其他资料页同构），手机用底部面板承载同一份列表。
  const [recordsExpanded, setRecordsExpanded] = useState(() => { try { return localStorage.getItem('nai-roll-records-expanded') === 'true'; } catch { return false; } });
  const [mobileRecordMenuOpen, setMobileRecordMenuOpen] = useState(false);
  const [settingsAnchor, setSettingsAnchor] = useState<'toolbar' | 'first-round' | null>(null);
  const firstRoundRef = useRef<HTMLDivElement>(null);
  const settingsOpen = settingsAnchor !== null;
  const [prefsExpanded, setPrefsExpanded] = useState(false);
  const [diversityExpanded, setDiversityExpanded] = useState(false);
  const [intervalExpanded, setIntervalExpanded] = useState(false);
  const [pruneExpanded, setPruneExpanded] = useState(false);
  // 再 Roll 时自动清理旧轮未保留项（0=关闭，1=清上一轮，2/3=留最近 N 轮）；仅本端保存、默认关闭。
  const [autoPruneKeepRounds, setAutoPruneKeepRounds] = useState<RollAutoPruneKeepRounds>(() => {
    try { return normalizeRollAutoPruneKeepRounds(localStorage.getItem('nai-roll-auto-prune-keep-rounds')); } catch { return 0; }
  });
  const updateAutoPruneKeepRounds = (next: RollAutoPruneKeepRounds) => {
    setAutoPruneKeepRounds(next);
    try { localStorage.setItem('nai-roll-auto-prune-keep-rounds', String(next)); } catch { /* 本端偏好不可写时保留本次会话状态。 */ }
  };
  const [preferredSliderMax, setPreferredSliderMax] = useState(() => Math.max(100, DEFAULT_ROLL_RULES.preferredMultiplier ?? 1));
  useEffect(() => {
    const multiplier = roundRules.preferredMultiplier ?? 1;
    if (Number.isFinite(multiplier)) setPreferredSliderMax(max => Math.max(max, multiplier));
  }, [roundRules.preferredMultiplier]);
  const toggleRecords = () => {
    if (!isMobile) beginSidebarTransition(240);
    setRecordsExpanded(current => {
      const next = !current;
      try { localStorage.setItem('nai-roll-records-expanded', String(next)); } catch { /* 本端偏好不可写时仍可展开。 */ }
      return next;
    });
  };
  const currentRecordName = experiment?.name || experiments.find(item => item.id === experimentId)?.name || '';
  const [savingProgress, setSavingProgress] = useState<{ completed: number; total: number } | null>(null);
  const [saveFailures, setSaveFailures] = useState<{ experimentId: string; ids: string[]; unprocessed: number; needsReload: boolean; messages: string[] } | null>(null);
  const [setup, setSetup] = useState<RollExperiment | null>(null), [lightbox, setLightbox] = useState<LocalGenItem | null>(null);
  useEffect(() => { if (setup) setChainTarget(null); }, [setup]);
  const [session, setSession] = useState<GenerationSeriesSession | null>(null), [preparing, setPreparing] = useState(false);
  const [batch, setBatch] = useState<RollBatch>();
  const [restoring, setRestoring] = useState(true);
  // 生成间隔与随机浮动画按 Key 保存，和实验室生成条共用同一份队列偏好。
  const [queueInterval, setQueueInterval] = useState<{ seconds: number; jitterPercent: number } | null>(null);
  const [intervalPending, setIntervalPending] = useState(false);
  const [intervalDraft, setIntervalDraft] = useState(DEFAULT_GENERATION_INTERVAL_SECONDS.toFixed(1));
  const [pinnedArtists, setPinnedArtists] = useState<string[]>([]);
  const [chainArtistSource, setChainArtistSource] = useState<RollChainArtistSource | undefined>();
  const [blocklist, setBlocklist] = useState<string[]>([]);
  const [blocklistState, setBlocklistState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [sampleError, setSampleError] = useState(false);
  const blocklistSequence = useRef(0);
  const draftRecordId = useRef('');
  const latestRecord = useRef(experiment);
  latestRecord.current = experiment;
  const [sampledOnly, setSampledOnly] = useState(false);
  const [sampledTags, setSampledTags] = useState<Set<string> | null>(null);
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 767px)').matches);
  const busyRef = useRef(false), generatingRef = useRef(false), selectedExperimentRef = useRef(experimentId), historySequence = useRef(0);
  const loadingRef = useRef(true), loadSequence = useRef(0), detailSequence = useRef(0);
  const librarySequence = useRef(0);
  const savedChains = useRef(new Map<string, PromptChain>()), mounted = useRef(true);
  const savedCovers = useRef(new Map<string, string>());
  const saveView = JSON.stringify([active, experimentId, query, selecting]);
  const saveViewRef = useRef(saveView); saveViewRef.current = saveView;
  const sampleLoaded = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // 本轮默认张数自适应当前图库列数（一次满一行）；玩家手动改过张数后尊重手动设定。
  const rollDisplay = useMobileImageDisplayPreferences('roll');
  const requestedRollColumns = useMasonryColumnCount(rollDisplay, undefined, scrollRef, 220, false, Boolean(selectedId));
  const rollColumns = Math.max(1, Math.min(24, rollDisplay.desktopColumns === 'auto' ? Math.min(4, requestedRollColumns) : requestedRollColumns));
  const count = customCount ?? rollColumns;
  const setCount = useCallback((next: number) => setCustomCount(Math.min(24, Math.max(1, Math.trunc(next)))), []);
  const selectionAnchor = useGallerySelectionAnchor(scrollRef, scrollRef, selectedId || null, active, selectionFocusEnabled);
  const rememberScroll = useKeepAliveScrollRestore(scrollRef, `roll:${experimentId}`, {
    skipRestore: selectionAnchor.hasAnchor,
    resetKey: query,
    onReset: selectionAnchor.clearAnchor,
  });
  selectedExperimentRef.current = experimentId;
  const excludedArtistTags = useMemo(() => artistOverrides.filter(artist => artist.excluded).map(artist => artist.tag), [artistOverrides]);
  const chineseNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const entry of libraryEntries) if (entry.chinese) names.set(normalizeArtistSampleTag(entry.name), entry.chinese);
    return names;
  }, [libraryEntries]);
  const roundNumbers = useMemo(() => {
    const map = new Map<string, number>();
    experiment?.rounds.forEach((item, index) => item.candidateIds.forEach(id => { if (!map.has(id)) map.set(id, index + 1); }));
    return map;
  }, [experiment]);
  const selected = experiment?.candidates.find(item => item.id === selectedId);
  const images = useMemo(() => experiment ? rollCandidateImages(experiment, history) : new Map<string, LocalGenItem>(), [experiment, history]);
  // 与卡片爱心共用收藏库判定，收藏或取消后多选即时跟随。
  const collectionVersion = useSyncExternalStore(subscribeCollection, collectionRevision, collectionRevision);
  const [collectionSettled, setCollectionSettled] = useState(false), [collectionError, setCollectionError] = useState(false);
  const loadFavorites = useCallback(async () => {
    setCollectionSettled(false); setCollectionError(false);
    try { await ensureCollection(); if (mounted.current) setCollectionSettled(true); }
    catch { if (mounted.current) setCollectionError(true); }
  }, []);
  useEffect(() => { if (active) void loadFavorites(); }, [active, loadFavorites]);
  const favoriteIds = useMemo(() => new Set([...images].filter(([, item]) => collectionTargetActive({ imageUrl: item.imageUrl, sourceType: 'history', sourceId: item.id })).map(([id]) => id)), [images, collectionVersion]);
  const round = experiment && currentRollRound(experiment);
  const currentSession = session && experiment && session.scope === rollSourceId(experiment.id) ? session : null;
  const batchView = useMemo(() => {
    if (!experiment) return undefined;
    const ids = currentSession?.meta?.candidateIds;
    // 老会话只记录轮次，没有候选列表时仍可按原轮次继续。
    const legacyRound = currentSession && experiment.rounds.find(item => item.id === currentSession.meta?.roundId);
    const legacyIds = legacyRound?.candidateIds ?? round?.candidateIds ?? experiment.candidates.map(candidate => candidate.id);
    const activeBatch = currentSession
      ? { experimentId, candidateIds: Array.isArray(ids) ? ids : legacyIds, completed: Array.isArray(ids) ? currentSession.progress.current : 0 }
      : batch;
    return rollBatchView(experiment, images, activeBatch);
  }, [experiment, experimentId, images, currentSession, round, batch]);
  const selectedImage = selected && images.get(selected.id);
  const historyReady = Boolean(experiment && historyReadyId === experiment.id);
  const cost = experiment ? estimateV45GenerationCost(experiment.template.params, isActiveOpusSubscription(subscription.info), subscription.info?.usage?.isNegative ?? true) : 0;
  const costLabel = !perUseNaiChannel && !subscription.info ? t(subscription.loading ? '费用确认中…' : '费用未知')
    : t(formatGenerationCostLabel(cost, experiment?.template.params.model, perUseNaiChannel));
  const visible = useMemo(() => experiment ? rollWorkspaceCandidates(experiment, images, { filter: 'all', roundId: '', query, sort: 'new' }, chineseNames, favoriteIds) : [], [experiment, images, query, chineseNames, favoriteIds]);

  interface RollBookmarkState {
    experimentId: string;
    query: string;
  }
  const { manual: manualRollBookmarks } = useReadingBookmarks<RollBookmarkState>('roll');
  const bookmarkedCandidateIds = useMemo(() => new Set(manualRollBookmarks.map(entry => entry.anchorId)), [manualRollBookmarks]);

  const buildRollBookmarkDraft = useCallback((candidate: RollCandidate) => {
    if (!experiment) return null;
    const candidateIndex = experiment.candidates.findIndex(item => item.id === candidate.id) + 1;
    const topArtists = candidate.tags.slice(0, 2).map(entry => entry.tag).join(', ');
    const label = topArtists ? `#${candidateIndex} · ${topArtists}` : t('候选 {0}', [candidateIndex]);
    const summaryParts: string[] = [experiment.name];
    if (query.trim()) summaryParts.push(`“${query.trim()}”`);
    return {
      label,
      anchorId: candidate.id,
      previewImage: images.get(candidate.id)?.imageUrl || undefined,
      summary: summaryParts.join(' · '),
      state: {
        experimentId: experiment.id,
        query,
      } as RollBookmarkState,
    };
  }, [experiment, images, query]);

  const bookmarkTracker = useReadingBookmarkTracker<RollBookmarkState>({
    scope: 'roll',
    scrollRef,
    selector: '[data-gallery-work-id]',
    readId: element => element.dataset.galleryWorkId,
    enabled: Boolean(experiment && visible.length > 0 && !loading && !detailLoading),
    resolveDraft: anchorId => {
      const target = visible.find(candidate => candidate.id === anchorId);
      return target ? buildRollBookmarkDraft(target) : null;
    },
  });

  const handleToggleCandidateBookmark = useCallback((candidate: RollCandidate) => {
    const draft = buildRollBookmarkDraft(candidate);
    if (!draft) return;
    const res = toggleCardReadingBookmark('roll', draft);
    notify(res.added ? t('已加入书签') : t('已移除书签'));
  }, [buildRollBookmarkDraft, notify]);

  const [pendingBookmarkJump, setPendingBookmarkJump] = useState<{ experimentId: string; anchorId: string; token: number } | null>(null);
  const jumpToRollBookmark = useCallback((entry: ReadingBookmarkEntry<RollBookmarkState>) => {
    const targetExpId = typeof entry.state?.experimentId === 'string' ? entry.state.experimentId : '';
    const targetQuery = typeof entry.state?.query === 'string' ? entry.state.query : '';
    if (targetExpId && !experiments.some(item => item.id === targetExpId && !item.archived)) {
      notify(t('书签指向的 Roll 记录已不存在'), 'error');
      return;
    }
    bookmarkTracker.suppressAutoTrack(1400);
    setSelecting(false);
    setSelectedIds(new Set());
    setSelectedId('');
    setQuery(targetQuery);
    if (targetExpId && targetExpId !== experimentId) {
      setExperimentId(targetExpId);
    }
    setPendingBookmarkJump({ experimentId: targetExpId || experimentId, anchorId: entry.anchorId, token: Date.now() });
  }, [bookmarkTracker, experimentId, experiments, notify]);

  useEffect(() => {
    if (!pendingBookmarkJump) return;
    if (loading || detailLoading) return;
    if (!experiment || (pendingBookmarkJump.experimentId && experiment.id !== pendingBookmarkJump.experimentId)) return;
    const anchorId = pendingBookmarkJump.anchorId;
    if (!visible.some(candidate => candidate.id === anchorId)) {
      setPendingBookmarkJump(null);
      notify(t('书签指向的候选已不存在或被当前筛选隐藏'), 'error');
      return;
    }
    setPendingBookmarkJump(null);
    bookmarkTracker.scheduleJumpScroll(anchorId);
  }, [pendingBookmarkJump, loading, detailLoading, experiment, visible, notify, bookmarkTracker]);
  const chosen = visible.filter(candidate => selectedIds.has(candidate.id));
  const visibleFavorited = historyReady && collectionSettled ? visible.filter(candidate => rollFavoriteMatches(candidate, images, favoriteIds, true)) : [];
  const visibleUnfavorited = historyReady && collectionSettled ? visible.filter(candidate => rollFavoriteMatches(candidate, images, favoriteIds, false)) : [];
  const prunableCandidateIds = useMemo(
    () => experiment && historyReady && collectionSettled ? collectPrunableRollCandidateIds(experiment, favoriteIds, 0) : [],
    [experiment, historyReady, collectionSettled, favoriteIds],
  );
  useEffect(() => { if (!busy) setSelectedIds(current => { const next = new Set([...current].filter(id => visible.some(candidate => candidate.id === id))); return next.size === current.size ? current : next; }); }, [visible, busy]);
  useEffect(() => {
    if (selectedId && !visible.some(candidate => candidate.id === selectedId)) {
      setSelectedId('');
      selectionAnchor.clearAnchor();
    }
  }, [visible, selectedId]);
  useEffect(() => { setSaveFailures(null); setSavingProgress(null); }, [active, experimentId]);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { const media = window.matchMedia('(max-width: 767px)'); const changed = () => setIsMobile(media.matches); media.addEventListener('change', changed); return () => media.removeEventListener('change', changed); }, []);
  const reload = useCallback(async () => {
    const sequence = ++loadSequence.current; loadingRef.current = true;
    setLoading(true); setError('');
    try { const values = await loadRollExperiments(); if (!mounted.current || sequence !== loadSequence.current) return; setExperiments(values); setDetailId(''); setExperimentId(current => values.some(value => value.id === current && !value.archived) ? current : values.find(value => !value.archived)?.id || ''); }
    catch (cause) { if (mounted.current && sequence === loadSequence.current) setError((cause as Error).message); }
    finally { if (mounted.current && sequence === loadSequence.current) { loadingRef.current = false; setLoading(false); } }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  // 摘要选中后再读完整记录：列表不再搬运模板、候选与轮次，切记录只有这一条请求。
  useEffect(() => {
    if (!active) return;
    if (!experimentId) { setExperiment(undefined); setDetailId(''); setDetailLoading(false); return; }
    if (detailId === experimentId) return;
    const sequence = ++detailSequence.current;
    let stale = false;
    setDetailLoading(true);
    setExperiment(previous => previous?.id === experimentId ? previous : undefined);
    void loadRollExperiment(experimentId)
      .then(full => {
        if (stale || !mounted.current || sequence !== detailSequence.current) return;
        const previous = latestRecord.current;
        if (previous?.id === full.id) {
          if (previous.revision > full.revision) { setDetailId(previous.id); return; }
          // 同一记录被助手或别的窗口更新时，只跟随没有本地改动的设置。
          const unchanged = <T,>(before: T, after: T) => (draft: T) =>
            JSON.stringify(draft) === JSON.stringify(before) ? after : draft;
          setRoundRules(unchanged({ ...previous.rules, ...getRollArtistRange(previous) }, { ...full.rules, ...getRollArtistRange(full) }));
          setArtistOverrides(unchanged(previous.artists, full.artists));
          setPinnedArtists(unchanged(getRollPinnedArtists(previous), getRollPinnedArtists(full)));
          setChainArtistSource(unchanged(previous.chainArtistSource, full.chainArtistSource));
          setSampledOnly(unchanged(previous.sampledOnly ?? false, full.sampledOnly ?? false));
        }
        setExperiment(full); setDetailId(full.id);
      })
      .catch(cause => { if (!stale && mounted.current && sequence === detailSequence.current) setError((cause as Error).message); })
      .finally(() => { if (!stale && mounted.current && sequence === detailSequence.current) setDetailLoading(false); });
    return () => { stale = true; };
  }, [active, experimentId, detailId, setError]);
  const reloadLibrary = useCallback(async () => {
    const sequence = ++librarySequence.current;
    setLibraryLoading(true); setLibraryError('');
    try {
      const artists = await getArtistSampleLibrary();
      if (!artists.length) throw new Error('画师词库为空，请在画师库中检查词库资源');
      if (mounted.current && sequence === librarySequence.current) { setLibrary(artists.map(artist => artist.name)); setLibraryEntries(artists); }
    }
    catch (cause) { if (mounted.current && sequence === librarySequence.current) setLibraryError((cause as Error).message); }
    finally { if (mounted.current && sequence === librarySequence.current) setLibraryLoading(false); }
  }, []);
  useEffect(() => { if (active) void reloadLibrary(); }, [active, reloadLibrary]);
  // 词库读取失败不再顶成一条常驻提示：弹一次窗，附带就地重新加载。
  const needsLibrary = !chainArtistSource && pinnedArtists.length < roundRules.maxArtists;
  const libraryRequired = needsLibrary && !loading && draftRecordId.current === experimentId;
  const promptedLibraryError = useRef('');
  useEffect(() => {
    if (!libraryRequired || !libraryError || promptedLibraryError.current === libraryError) return;
    promptedLibraryError.current = libraryError;
    alertDialog(t(libraryError), { title: t('画师词库不可用'), action: { label: t('重新加载'), onClick: () => void reloadLibrary() } });
  }, [libraryRequired, libraryError, alertDialog, reloadLibrary]);
  const refreshHistory = useCallback(async (id: string) => {
    const sequence = ++historySequence.current;
    if (!id) { setHistory([]); return; }
    setHistoryLoading(true); setHistoryReadyId('');
    try { const values = await loadRollHistory(id); if (mounted.current && selectedExperimentRef.current === id && sequence === historySequence.current) { setHistory(values); setHistoryReadyId(id); return values; } }
    catch (cause) { if (mounted.current && selectedExperimentRef.current === id && sequence === historySequence.current) setError((cause as Error).message); }
    finally { if (mounted.current && sequence === historySequence.current) setHistoryLoading(false); }
  }, []);
  useEffect(() => { setHistory([]); setSelectedId(''); setSelectedIds(new Set()); setSelecting(false); setQuery(''); }, [experimentId]);
  // 保存成图、重命名和删候选都会换掉记录对象。只有明确换记录或保存配置时才能覆盖下一轮草稿。
  const fillDraft = useCallback((record?: RollExperiment) => {
    draftRecordId.current = record?.id ?? '';
    setRoundRules(record ? { ...record.rules, ...getRollArtistRange(record) } : { ...DEFAULT_NEW_ROLL_RULES });
    setArtistOverrides(record?.artists ?? []);
    setPinnedArtists(record ? getRollPinnedArtists(record) : []);
    setChainArtistSource(record?.chainArtistSource);
    setSampledOnly(record?.sampledOnly ?? false);
  }, []);
  useEffect(() => {
    if (draftRecordId.current === experimentId || (experimentId && experiment?.id !== experimentId)) return;
    fillDraft(experimentId ? experiment : undefined);
  }, [experimentId, experiment, fillDraft]);
  const [sampleRetry, setSampleRetry] = useState(0);
  const reloadSamples = useCallback(() => {
    sampleLoaded.current = false;
    setSampledTags(null); setSampleError(false); setSampleRetry(value => value + 1);
  }, []);
  useEffect(() => {
    const changed = () => { reloadSamples(); if (active) void reloadLibrary(); };
    window.addEventListener(ARTIST_SAMPLES_CHANGED, changed);
    return () => window.removeEventListener(ARTIST_SAMPLES_CHANGED, changed);
  }, [active, reloadLibrary, reloadSamples]);
  useEffect(() => {
    if (!active) return;
    let current = true;
    setSampledTags(null); setSampleError(false);
    void getSampledArtistTags().then(tags => { if (current) setSampledTags(tags); }).catch(() => { if (current) setSampleError(true); });
    return () => { current = false; };
  }, [active, sampleRetry]);
  const reloadBlocklist = useCallback(async (removeBlockedPins = false) => {
    const sequence = ++blocklistSequence.current;
    setBlocklistState('loading');
    try {
      const tags = await loadRollBlocklist();
      if (mounted.current && sequence === blocklistSequence.current) {
        const blocked = new Set(tags.map(normalizeRollArtistKey));
        setBlocklist(tags); setBlocklistState('ready');
        if (removeBlockedPins) setPinnedArtists(current => current.filter(tag => !blocked.has(normalizeRollArtistKey(tag))));
      }
    } catch {
      if (mounted.current && sequence === blocklistSequence.current) setBlocklistState('failed');
    }
  }, []);
  useEffect(() => {
    const changed = (event: Event) => {
      const tags = (event as CustomEvent<string[] | undefined>).detail;
      if (!Array.isArray(tags)) { void reloadBlocklist(true); return; }
      ++blocklistSequence.current;
      const keys = new Set(tags.map(normalizeRollArtistKey));
      setBlocklist(tags); setBlocklistState('ready');
      setPinnedArtists(current => current.filter(tag => !keys.has(normalizeRollArtistKey(tag))));
    };
    window.addEventListener(ROLL_BLOCKLIST_CHANGED, changed);
    if (active) void reloadBlocklist();
    return () => { ++blocklistSequence.current; window.removeEventListener(ROLL_BLOCKLIST_CHANGED, changed); };
  }, [active, reloadBlocklist]);
  // 外部修改只刷新已保存的记录。正在编辑的下一轮草稿仍由用户控制。
  useEffect(() => {
    const onChange = (event: Event) => {
      const { resource, action } = (event as CustomEvent).detail || {};
      if (resource === 'style_roll' || action === 'delete_roll_experiment') void reload();
      if ((resource === 'history' || action === 'finish_roll_series') && active && selectedExperimentRef.current) void refreshHistory(selectedExperimentRef.current);
    };
    window.addEventListener('nai-project-data-changed', onChange);
    const unsubscribe = subscribeWorkspaceSync('style-roll', () => {
      void reload();
      if (active && selectedExperimentRef.current) void refreshHistory(selectedExperimentRef.current);
    });
    return () => { window.removeEventListener('nai-project-data-changed', onChange); unsubscribe(); };
  }, [active, reload, refreshHistory]);
  const agentRoll = useSyncExternalStore(subscribeAgentRoll, getAgentRollSession, getAgentRollSession);
  const agentRevision = agentRoll?.revision;
  const agentGenerated = agentRoll?.generatedCount;
  useEffect(() => {
    if (agentRevision !== undefined && active) void reload();
  }, [active, agentRevision, reload]);
  useEffect(() => {
    if (active && agentGenerated && selectedExperimentRef.current) void refreshHistory(selectedExperimentRef.current);
  }, [active, agentGenerated, refreshHistory]);
  useEffect(() => { if (active && experimentId) void refreshHistory(experimentId); }, [active, experimentId, refreshHistory]);
  useEffect(() => localHistory.subscribe(() => { if (selectedExperimentRef.current) void refreshHistory(selectedExperimentRef.current); }), [refreshHistory]);
  useEffect(() => {
    const isSameSession = (prev: GenerationSeriesSession | null, next: GenerationSeriesSession | null, includeLive: boolean) => {
      if (prev === next) return true;
      if (!prev || !next) return false;
      const sameIdentity = prev.scope === next.scope
        && prev.token === next.token
        && prev.key === next.key
        && prev.state === next.state
        && prev.stopped === next.stopped
        && prev.queued === next.queued;
      if (!includeLive) return sameIdentity;
      return sameIdentity
        && prev.stage === next.stage
        && prev.steps === next.steps
        && prev.count === next.count
        && prev.previewVersion === next.previewVersion
        && prev.preview?.image === next.preview?.image
        && prev.preview?.step === next.preview?.step
        && prev.progress.current === next.progress.current
        && prev.progress.total === next.progress.total
        && prev.progress.stopping === next.progress.stopping
        && prev.progress.position === next.progress.position
        && prev.historyIds?.length === next.historyIds?.length
        && prev.cloudQueueTaskId === next.cloudQueueTaskId
        && prev.connectionError === next.connectionError
        && prev.accountingFailed === next.accountingFailed
        && prev.accountingError === next.accountingError
        && prev.cleanupError === next.cleanupError
        && prev.awaiting?.cost === next.awaiting?.cost
        && prev.awaiting?.completedCount === next.awaiting?.completedCount
        && prev.awaiting?.requestedCount === next.awaiting?.requestedCount;
    };
    const update = () => {
      const found = getGenerationSeriesSession(rollSourceId(experimentId)) ?? experiments.map(item => getGenerationSeriesSession(rollSourceId(item.id))).find(Boolean) ?? null;
      // 后台保活时只跟踪会话启停与状态，忽略流式预览帧；切回前台再同步完整快照。
      setSession(prev => (isSameSession(prev, found, active) ? prev : (found ? { ...found } : null)));
    };
    update(); return subscribeGenerationSeries(update);
  }, [active, experiments, experimentId]);
  const sessionKeyId = session?.meta?.keyId;
  const selectKey = keyControl.onSelectKeyId;
  useEffect(() => {
    if (sessionKeyId && sessionKeyId !== keyControl.selectedKeyId && keyControl.keyOptions.some(entry => entry.id === sessionKeyId)) selectKey(sessionKeyId);
  }, [sessionKeyId, selectKey, keyControl.selectedKeyId, keyControl.keyOptions]);
  const matchesSessionKey = (task: GenerationSeriesSession) => task.meta?.keyId
    ? task.meta.keyId === selectedKeyEntry?.id && task.key === manualKey
    : task.key === readRollApiKey();
  // 重新打开页面先接回可恢复会话：任务还在就恢复小框，服务已重启则留下中断记录。
  useEffect(() => {
    if (!active) return;
    let stale = false;
    setRestoring(true);
    void restoreGenerationSeriesSessions().finally(() => { if (!stale) setRestoring(false); });
    return () => { stale = true; };
  }, [active]);
  useEffect(() => {
    if (!active || restoring || !experimentId) return;
    const interrupted = listInterruptedGenerationSeries().filter(item => item.scope === rollSourceId(experimentId)).at(-1);
    const ids = interrupted?.meta?.candidateIds;
    if (Array.isArray(ids) && ids.length) setBatch({ experimentId, candidateIds: ids });
  }, [active, experimentId, restoring]);
  useEffect(() => {
    const ids = currentSession?.meta?.candidateIds;
    if (currentSession && !generatingRef.current && Array.isArray(ids)) setBatch({ experimentId, candidateIds: ids, completed: currentSession.progress.current });
  }, [experimentId, currentSession?.token, currentSession?.progress.current, currentSession?.meta?.candidateIds]);

  const store = async (next: RollExperiment, options: { updateDetail?: boolean } = {}) => {
    const saved = await saveRollExperiment({ ...next, rules: { ...next.rules, ...getRollArtistRange(next) }, drawPlan: undefined, pinnedArtists: getRollPinnedArtists(next) });
    if (mounted.current) {
      if (options.updateDetail !== false) { latestRecord.current = saved; setExperiment(saved); setDetailId(saved.id); setDetailLoading(false); }
      setExperiments(current => [rollExperimentSummary(saved), ...current.filter(item => item.id !== saved.id)].sort((a, b) => b.updatedAt - a.updatedAt));
    }
    return saved;
  };
  // 生成失败回执同时落在候选卡占位区（就地重试）和一次性弹窗（不再占用顶部横幅）。
  const reportGeneration = useCallback((message: string, tone: 'error' | 'warning' = 'error') => {
    if (!mounted.current) return;
    const text = t(parseHttpError(message).message);
    setGenerationError({ experimentId: selectedExperimentRef.current, message: text, tone });
    // 连续 Roll 失败即停并汇总提示一次，不在无人值守时逐轮叠弹窗。
    if (!getRollSeries().running) alertDialog(text);
  }, [alertDialog]);
  const perform = async (action: () => Promise<void>, source: 'request' | 'generation' = 'request') => {
    if (busyRef.current || loadingRef.current) return;
    busyRef.current = true; setBusy(true);
    if (source === 'generation') setGenerationError(null); else setErrorState('');
    try { await action(); }
    catch (cause) {
      if (!mounted.current) return;
      // 一律用弹窗报错；生成过程失败同时落在候选卡占位区，方便就地重试。
      // 请求类错误交给 error 状态的 effect 弹窗，这里不重复弹。
      if (source === 'generation' && session) reportGeneration((cause as Error).message);
      else setError((cause as Error).message);
    }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };
  const updateBlocklist = async (tags: string[]) => {
    if (blocklistState !== 'ready') throw new Error(t('屏蔽画师列表读取失败'));
    setBlocklist(await saveRollBlocklist(tags));
  };
  const openFromSettings = (close: () => void, open: () => void) => {
    // 手机先退出设置的历史层，再打开画师／配置窗口，避免返回事件连带关闭新弹窗。
    const returned = window.history.state?.__naiMobileLayer?.startsWith('sheet-')
      ? new Promise<void>(resolve => window.addEventListener('popstate', () => resolve(), { once: true })) : null;
    flushSync(close);
    if (returned) void returned.then(() => { if (mounted.current) open(); }); else open();
  };
  const makeExperiment = () => {
    const now = Date.now();
    const template = createDefaultRollTemplate(runtime);
    const existingNames = [...experiments.map(item => item.name), ...(experiment ? [experiment.name] : [])];
    const rules: RollRules = {
      ...roundRules,
      sourceWeightMode: roundRules.sourceWeightMode ?? DEFAULT_NEW_ROLL_RULES.sourceWeightMode,
      repeatCooldown: roundRules.repeatCooldown ?? DEFAULT_NEW_ROLL_RULES.repeatCooldown,
      dedupeByArtists: roundRules.dedupeByArtists ?? DEFAULT_NEW_ROLL_RULES.dedupeByArtists,
    };
    const next: RollExperiment = {
      version: 1, id: createUuid(), name: nextRollRecordName(existingNames), revision: 0, createdAt: now, updatedAt: now,
      artists: structuredClone(artistOverrides), rules, sampledOnly, chainArtistSource,
      template,
      candidates: [], rounds: [], pinnedArtists: [...pinnedArtists],
    };
    return next;
  };
  const needsFavorites = Boolean(roundRules.preferredOnly || roundRules.preferredMinArtists || (roundRules.preferredMultiplier ?? 1) !== 1);
  const preferredTags = useMemo(() => needsFavorites && collectionSettled
    ? collectionSnapshot().filter(item => item.sourceType === 'artist' && !item.archived && item.sourceId).map(item => item.sourceId!) : [],
    [needsFavorites, collectionSettled, collectionVersion]);
  const availableSamples = sampledOnly ? sampledTags : null;
  const poolInput = useMemo(() => {
    if (blocklistState !== 'ready' || (needsFavorites && !collectionSettled) || (sampledOnly && !availableSamples) ||
      (needsLibrary && (libraryLoading || libraryError || !library.length)) || (!experiment && experimentId)) return null;
    const source = { ...(experiment || makeExperiment()), artists: artistOverrides, drawPlan: undefined,
      pinnedArtists, chainArtistSource, rules: roundRules, sampledOnly };
    return { experiment: source, library: needsLibrary ? library : [],
      options: { blockedTags: blocklist, preferredTags, sampledOnly, sampledTags: availableSamples ?? undefined } };
  }, [blocklistState, blocklist, needsLibrary, needsFavorites, collectionSettled, preferredTags, sampledOnly, availableSamples, library, libraryLoading,
    libraryError, experiment, experimentId, artistOverrides, pinnedArtists, chainArtistSource, roundRules, runtime]);
  const currentPoolInput = useRef(poolInput);
  currentPoolInput.current = poolInput;
  const pool = useRollPool(poolInput);
  const actualCount = pool ? Math.min(count, pool.summary.possible) : 0;
  // 详情首次打开时读取画师样张；没有样张时保持文字标签，不阻塞候选浏览。
  useEffect(() => {
    if (!active || !selectedId || sampleLoaded.current) return;
    let current = true;
    void loadArtistSampleUrls().then(urls => {
      if (current && mounted.current) { sampleLoaded.current = true; setSampleUrls(urls); }
    }).catch(() => {});
    return () => { current = false; };
  }, [active, selectedId, sampleRetry]);
  // 画师库「在 Roll 中固定」：新建记录并预置固定画师，不覆盖当前记录。
  useEffect(() => {
    if (!initialPinned || consumedPinnedTokens.has(initialPinned.token)) return;
    consumedPinnedTokens.add(initialPinned.token);
    void (async () => {
      try {
        const draft = makeExperiment();
        const tags = initialPinned.tags.slice(0, ROLL_MAX_ARTISTS);
        const existingNames = [...experiments.map(item => item.name), ...(experiment ? [experiment.name] : [])];
        draft.name = makePinnedRollRecordName(tags, existingNames, (lead, total) => t('{0} 等 {1} 位', [lead, total]));
        draft.pinnedArtists = tags;
        const size = Math.min(ROLL_MAX_ARTISTS, Math.max(1, tags.length));
        draft.rules = { ...draft.rules, minArtists: size, maxArtists: size, preferredMinArtists: 0 };
        const saved = await store(draft);
        selectedExperimentRef.current = saved.id;
        setExperimentId(saved.id); setPinnedArtists(tags);
        setSelectedId(''); setSelectedIds(new Set()); setSelecting(false); setQuery('');
        notify(t('已新建画风记录并固定 {0} 位画师', [tags.length]), 'success');
      } catch (cause) { if (mounted.current) setError((cause as Error).message); }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPinned?.token]);
  // 只有整批成功、历史可见且本轮仍是当前轮时才执行自动清理。清理失败不能把成功出图变为重试。
  const pruneAfterSuccess = async (saved: RollExperiment, rows: LocalGenItem[]) => {
    const latest = latestRecord.current;
    if (!mounted.current || !autoPruneKeepRounds || !collectionSettled || !latest || latest.id !== saved.id ||
      selectedExperimentRef.current !== saved.id || currentRollRound(latest)?.id !== currentRollRound(saved)?.id || busyRef.current) return;
    const refreshed = rollCandidateImages(latest, rows);
    const protectedIds = new Set(favoriteIds);
    for (const [id, image] of refreshed) {
      if (collectionTargetActive({ imageUrl: image.imageUrl, sourceType: 'history', sourceId: image.id })) protectedIds.add(id);
    }
    const ids = collectPrunableRollCandidateIds(latest, protectedIds, autoPruneKeepRounds);
    if (!ids.length) return;
    busyRef.current = true; setBusy(true);
    try { await store({ ...removeRollCandidates(latest, ids), recentArtistCounts: recentRollArtistCounts(latest) }); }
    catch { notify(t('本轮已生成，旧轮清理失败'), 'error'); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };
  const generate = async (candidates: RollCandidate[] = selected ? [selected] : [], target = experiment,
    options: { skipConfirmation?: boolean; newRound?: 'manual' | 'series'; blocklistVersion?: number } = {}): Promise<RollGenerateOutcome> => {
    if (restoring || getAgentRollSession() || !target || target.archived || !candidates.length || candidates.some(candidate => candidate.archived || images.has(candidate.id)) || loadingRef.current || generatingRef.current || session || (target.id === experiment?.id && (historyLoading || !historyReady))) return { ok: false, reason: 'skipped' };
    if (!continuousGenerationEnabled && candidates.length > 1) { const message = t('连续生成已关闭，请开启后生成本轮'); reportGeneration(message); return { ok: false, reason: 'error', error: message }; }
    const candidateIds = candidates.map(candidate => candidate.id);
    const submitted = { experimentId: target.id, candidateIds };
    let persisted = !options.newRound;
    generatingRef.current = true; setPreparing(true); setGenerationError(null);
    if (persisted) setBatch(submitted);
    const reportError = (message: string, tone: 'error' | 'warning' = 'error') => {
      const text = t(parseHttpError(message).message);
      if (!mounted.current) return text;
      if (persisted && selectedExperimentRef.current === target.id) setGenerationError({ experimentId: target.id, message: text, tone });
      else if (persisted) notify(t('画风记录 {0}：{1}', [target.name, text]), 'error');
      // 出图回执里的错误与警告同样用一次弹窗说清楚，候选卡占位区仍保留就地重试；连续 Roll 停下后统一提示一次。
      if (!getRollSeries().running) alertDialog(text);
      return text;
    };
    try {
      let key = manualKey || readRollApiKey();
      let activeSub = subscription.info;
      const poolCheck = manualKey ? { pooled: false as const } : await prepareGenerationWithPool({
        model: target.template.params.model,
        estimatedCostWithOpus: estimateV45GenerationCost(target.template.params, true, false),
        minPercent: getRollSeries().running ? getRollSeries().stopAtPercent : 0,
      });
      if (poolCheck.pooled) {
        if (!poolCheck.ok) {
          const text = reportError(poolCheck.message);
          return { ok: false, reason: poolCheck.code === 'pool_exhausted' && getRollSeries().running ? 'opus_limit' : 'error', error: text };
        }
        key = poolCheck.key;
        activeSub = poolCheck.info;
      } else {
        void subscription.refreshIfStale();
      }
      if (!key) { const message = t('请先在“全局设置”中配置 NovelAI API Key'); reportError(message); return { ok: false, reason: 'error', error: message }; }
      const effectiveRollParams = applyForceFreeResolution(target.template.params, forceFreeResolution, runtime.freeMaxArea || OPUS_FREE_PIXEL_LIMIT);
      const eachCost = perUseNaiChannel && !poolCheck.pooled ? 0 : estimateV45GenerationCost(effectiveRollParams, isActiveOpusSubscription(activeSub), activeSub?.usage?.isNegative ?? true), totalCost = eachCost * candidates.length;
      if (totalCost > 0 && !options.skipConfirmation && !await confirm({ rememberKey: 'roll.generate', rememberScope: confirmationCostScope(key, eachCost, candidates.length, budget.remaining, effectiveRollParams.model), title: budget.remaining <= 0 ? 'Anlas 预算已用尽' : '确认生成图片',
        message: t('本轮生成 {0} 张，预计共消耗 {1} Anlas。本地剩余预算：{2}。', [candidates.length, totalCost, budget.remaining]),
        confirmLabel: t('消耗 {0} 点并生成', [totalCost]), ...(totalCost > budget.remaining ? { tone: 'danger' as const } : {}) })) {
        setBatch(batch);
        return { ok: false, reason: 'declined' };
      }
      if (!mounted.current || selectedExperimentRef.current !== experimentId || getAgentRollSession()) return { ok: false, reason: 'cancelled' };
      const verifyBlocklist = () => {
        if (options.newRound && options.blocklistVersion !== blocklistSequence.current) throw new Error(t('屏蔽名单已更新，请重新抽取'));
      };
      verifyBlocklist();
      if (options.newRound && currentPoolInput.current !== poolInput) throw new Error(t('抽取条件已更新，请重新抽取'));
      // 费用确认前只在内存中抽取。先保留新旧配方，后端拒绝或网络中断都不会丢失上一轮。
      const record = options.newRound ? await store(target) : target;
      if (options.newRound) {
        persisted = true;
        if (!mounted.current || selectedExperimentRef.current !== experimentId || getAgentRollSession()) return { ok: false, reason: 'cancelled' };
        selectedExperimentRef.current = record.id;
        setExperimentId(record.id); setSelectedId(''); setSelectedIds(new Set()); setSelecting(false); setQuery('');
        setBatch(submitted); selectionAnchor.clearAnchor(); scrollRef.current?.scrollTo?.({ top: 0 });
        verifyBlocklist();
      }
      const sourceRound = record.rounds.find(item => candidateIds.every(id => item.candidateIds.includes(id)));
      const started = await beginRollGeneration(record, candidates.length === 1 ? candidates[0] : candidates, key, eachCost, generationStreamPreview && getRuntimeNaiModelInfo(effectiveRollParams.model, runtime).supportsStreamedResponses, sourceRound?.id, forceEmptySeed, forceFreeResolution, selectedKeyEntry?.id);
      const receipt = await started.settle;
      if (mounted.current) setBatch(receipt.success ? undefined : { ...submitted, completed: receipt.completedCount ?? started.session.progress?.current ?? 0 });
      if (receipt.success) {
        for (const interrupted of listInterruptedGenerationSeries()) {
          if (interrupted.scope === rollSourceId(target.id) && interrupted.meta?.candidateIds?.every(id => candidateIds.includes(id) || images.has(id))) clearInterruptedGenerationSeries(interrupted.token);
        }
      }
      if (!receipt.success && receipt.outcome !== 'cancelled' && /429|502|503|限流|并发|超时/.test(String(receipt.error || ''))) {
        reportPoolKeyCooldown(key);
      }
      const warnings: string[] = [];
      if (started.session.accountingFailed) warnings.push(t('图片已保存，但本地记账异常，请核对额度后再继续') + (started.session.accountingError ? `：${started.session.accountingError}` : ''));
      if (started.session.cleanupError) warnings.push(t('后台任务清理异常：{0}', [started.session.cleanupError]));
      let outcome: RollGenerateOutcome = { ok: true };
      // 记账或清理异常也要停下连续 Roll：已出的图保住，但不能在额度不明时继续消耗。
      if (warnings.length) outcome = { ok: false, reason: 'error', error: reportError(warnings.join('；'), 'warning') };
      else if (receipt.outcome === 'cancelled') outcome = { ok: false, reason: 'cancelled' };
      else if (!receipt.success) outcome = { ok: false, reason: receipt.code === 'pool_exhausted' && getRollSeries().running ? 'opus_limit' : 'error', error: reportError(receipt.error || t('生成失败')) };
      if (mounted.current && selectedExperimentRef.current === target.id) {
        const saved = started.session.lastSavedItem;
        if (saved) setHistory(current => [...current.filter(item => item.id !== saved.id), saved]);
        const rows = await refreshHistory(target.id);
        if (outcome.ok && rows && options.newRound === 'manual') await pruneAfterSuccess(record, rows);
      }
      return outcome;
    } catch (cause) { return { ok: false, reason: 'error', error: reportError((cause as Error).message) }; }
    finally { generatingRef.current = false; if (mounted.current) setPreparing(false); }
  };
  const approve = () => void perform(async () => {
    if (!session?.awaiting) return;
    const current = getGenerationSeriesSession(session.scope); if (!current?.awaiting || current.token !== session.token) return;
    const nextCost = current.awaiting.cost;
    const remaining = current.awaiting.requestedCount - current.awaiting.completedCount;
    if (!await confirm({ rememberKey: 'roll.cost-increase', rememberScope: confirmationCostScope(current.key, nextCost, remaining, budget.remaining), title: '后台任务费用已变化', message: t('本轮剩余 {0} 张，当前每张预计 {1} Anlas，共 {2} Anlas。本地剩余预算：{3}。', [remaining, nextCost, nextCost * remaining, budget.remaining]), confirmLabel: t('消耗 {0} 点并生成', [nextCost * remaining]), tone: 'danger' })) { stopGenerationSeriesSession(current); return; }
    if (!matchesSessionKey(current)) throw new Error('NovelAI Key 已变化，请重新发起生成');
    await approveGenerationSeries(current, nextCost);
  }, 'generation');
  /** 用清理前的记录计算去重与近期降权，确认通过后再落库。 */
  const createRound = async () => {
    if (!pool || !poolInput) throw new Error(t('正在读取画师状态…'));
    const blocklistVersion = blocklistSequence.current;
    const candidates = await pool.draw(count);
    if (blocklistVersion !== blocklistSequence.current) throw new Error(t('屏蔽名单已更新，请重新抽取'));
    let source = poolInput.experiment;
    if (round && !round.closedAt) source = { ...source, rounds: source.rounds.map(item => item.id === round.id ? { ...item, closedAt: Date.now() } : item) };
    const next = appendRollRound(source, candidates, sampledOnly, createUuid);
    return { next, blocklistVersion, candidates };
  };
  const runRound = () => void perform(async () => {
    if (session || generatingRef.current || getAgentRollSession()) return;
    if (experiment && (!historyReady || historyLoading)) throw new Error('历史暂不可用，请重新加载后再生成。');
    if (!continuousGenerationEnabled && actualCount > 1) throw new Error('连续生成已关闭，请开启后生成本轮');
    const { next, candidates, blocklistVersion } = await createRound();
    void generate(candidates, next, { newRound: 'manual', blocklistVersion });
  }, 'generation');
  /**
   * 连续 Roll 的一轮：抽取并等本批出图结束，把结果交回循环判断。
   * 尚未抽取时遇到忙碌只等待；一旦落了候选，生成未能发起也按失败停下，避免无人值守时攒下空轮。
   */
  const runSeriesRound = async (): Promise<RollGenerateOutcome> => {
    if (busyRef.current || loadingRef.current || generatingRef.current || session || getAgentRollSession() || !experiment || !historyReady || historyLoading) return { ok: false, reason: 'skipped' };
    if (!continuousGenerationEnabled) return { ok: false, reason: 'error', error: t('连续生成已关闭，无法连续 Roll') };
    if (!pool && !loadFailure) return { ok: false, reason: 'skipped' };
    if (loadFailure) return { ok: false, reason: 'error', error: loadFailure };
    if (rollSeriesWouldOverflow(experiment, actualCount)) return { ok: false, reason: 'record_full' };
    busyRef.current = true; setBusy(true);
    let created: Awaited<ReturnType<typeof createRound>>;
    try { created = await createRound(); }
    catch (cause) { return { ok: false, reason: 'error', error: t(parseHttpError((cause as Error).message).message) }; }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
    const outcome = await generate(created.candidates, created.next, { newRound: 'series', blocklistVersion: created.blocklistVersion, skipConfirmation: getRollSeries().skipConfirmation });
    return !outcome.ok && outcome.reason === 'skipped' ? { ok: false, reason: 'error', error: t('本轮候选已抽取，但生成未能发起') } : outcome;
  };
  const runSeriesRoundRef = useRef(runSeriesRound);
  runSeriesRoundRef.current = runSeriesRound;
  const notifyRef = useRef(notify);
  notifyRef.current = notify;
  // Opus 百分比与官方点数与侧栏同源；池模式下取全池可用最高百分比，任一未知都不当作已达标。
  const poolMaxOpus = !manualKey && keyPool.config.enabled ? getPoolMaxOpusPercent() : null;
  const seriesOpusPercent = poolMaxOpus !== null
    ? poolMaxOpus
    : (subscription.info?.usage && Number.isFinite(Number(subscription.info.usage.percent)) ? Number(subscription.info.usage.percent) : null);
  const seriesAccountPoints = (() => {
    const balance = subscription.info?.trainingStepsLeft;
    return balance && Number.isFinite(balance.fixedTrainingStepsLeft) && Number.isFinite(balance.purchasedTrainingSteps)
      ? balance.fixedTrainingStepsLeft + balance.purchasedTrainingSteps : null;
  })();
  const seriesSignals = { busy: Boolean(agentRoll || session || preparing || busy || loading || detailLoading || historyLoading || !historyReady), experimentId, opusPercent: seriesOpusPercent, points: seriesAccountPoints };
  const seriesSignalRef = useRef(seriesSignals);
  seriesSignalRef.current = seriesSignals;
  // 连续 Roll：页面打开期间逐轮推进，不占助手回复轮次；每轮等本批结束再进入下一轮，任何失败都停下并提示一次。
  useEffect(() => {
    const finish = (reason: RollSeriesStopReason, error = '') => {
      if (!stopRollSeries(reason, error) || !mounted.current) return;
      const label = t(ROLL_SERIES_STOP_LABELS[reason]);
      const ended = ['max_rounds', 'opus_limit', 'points_limit'].includes(reason);
      notifyRef.current(t('连续 Roll 已停止：{0}', [error ? `${label}（${error}）` : label]), ended ? 'success' : 'error');
    };
    const timer = window.setInterval(() => {
      const series = getRollSeries(), step = nextRollSeriesStep(series, seriesSignalRef.current);
      if (step.action === 'stop') { finish(step.reason); return; }
      if (step.action !== 'run') return;
      const runId = series.runId;
      series.inFlight = true; series.lastRoundAt = Date.now();
      void runSeriesRoundRef.current()
        .then(outcome => {
          if (!series.running || series.runId !== runId) return;
          if (outcome.ok) { series.rounds += 1; series.lastProgressAt = Date.now(); }
          else if (outcome.reason !== 'skipped') finish(outcome.reason, outcome.error);
        })
        .catch(cause => { if (series.runId === runId) finish('error', (cause as Error).message); })
        .finally(() => { if (series.runId === runId) series.inFlight = false; });
    }, 2000);
    // 循环属于这个页面：页面卸载或关闭即停，并留下原因；刷新后不续跑。
    const closed = () => { stopRollSeries('page_closed'); };
    window.addEventListener('pagehide', closed);
    return () => { window.clearInterval(timer); window.removeEventListener('pagehide', closed); closed(); };
  }, []);
  const generatePending = (ids?: string[]) => void perform(async () => {
    if (!experiment || !historyReady || historyLoading || session || generatingRef.current || getAgentRollSession()) return;
    const pending = rollPendingCandidates(experiment, images, ids).slice(0, continuousGenerationEnabled ? 24 : 1);
    if (!pending.length) return;
    setSelectedId(''); setSelecting(false); setSelectedIds(new Set()); void generate(pending, experiment);
  }, 'generation');
  const resume = () => void perform(async () => {
    if (!session || session.state !== 'paused' || getGenerationSeriesSession(session.scope)?.token !== session.token) return;
    if (!matchesSessionKey(session)) throw new Error('NovelAI Key 已变化，请重新发起生成');
    await setGenerationQueuePaused(session.key, false);
  }, 'generation');
  const cancelSession = () => {
    if (!currentSession) return;
    const current = getGenerationSeriesSession(currentSession.scope);
    if (current && current.token === currentSession.token) stopGenerationSeriesSession(current);
  };
  const intervalSeconds = queueInterval?.seconds ?? DEFAULT_GENERATION_INTERVAL_SECONDS;
  const intervalJitter = queueInterval?.jitterPercent ?? DEFAULT_GENERATION_INTERVAL_JITTER_PERCENT;
  // 每次切换密钥重读该账户的队列偏好，丢弃旧账户迟到的读取结果。
  const intervalRead = useRef(0);
  useEffect(() => {
    if (!settingsOpen) return;
    const ticket = ++intervalRead.current;
    setQueueInterval(null);
    setIntervalDraft(DEFAULT_GENERATION_INTERVAL_SECONDS.toFixed(1));
    if (!effectiveApiKey) return;
    void getGenerationQueue(effectiveApiKey).then(next => {
      if (!mounted.current || ticket !== intervalRead.current) return;
      const seconds = next.intervalSeconds ?? DEFAULT_GENERATION_INTERVAL_SECONDS;
      const jitterPercent = next.intervalJitterPercent ?? DEFAULT_GENERATION_INTERVAL_JITTER_PERCENT;
      setQueueInterval({ seconds, jitterPercent });
      setIntervalDraft(seconds.toFixed(1));
    }).catch(() => { /* 读取失败保留默认值，仍可修改其他设置。 */ });
    return () => { intervalRead.current++; };
  }, [settingsOpen, effectiveApiKey]);
  const changeInterval = async (seconds: number, jitterPercent?: number) => {
    const key = effectiveApiKey;
    if (!key || intervalPending) { if (!key) notify(t('请先在“全局设置”中配置 NovelAI API Key'), 'error'); return; }
    const ticket = ++intervalRead.current;
    setIntervalPending(true);
    try {
      const next = await setGenerationInterval(key, seconds, jitterPercent);
      if (!mounted.current || ticket !== intervalRead.current) return;
      const nextSeconds = typeof next.intervalSeconds === 'number' ? next.intervalSeconds : seconds;
      const nextJitter = typeof next.intervalJitterPercent === 'number' ? next.intervalJitterPercent : (jitterPercent ?? intervalJitter);
      setQueueInterval({ seconds: nextSeconds, jitterPercent: nextJitter });
      setIntervalDraft(nextSeconds.toFixed(1));
    } catch (cause) { if (mounted.current) notify((cause as Error).message, 'error'); }
    finally { if (mounted.current) setIntervalPending(false); }
  };
  const commitInterval = () => {
    const text = intervalDraft.trim();
    if (!text) { setIntervalDraft(intervalSeconds.toFixed(1)); return; }
    try {
      const next = validateGenerationInterval(Number(text));
      setIntervalDraft(next.toFixed(1));
      if (next !== intervalSeconds) void changeInterval(next);
    } catch { setIntervalDraft(intervalSeconds.toFixed(1)); }
  };
  const persistCandidate = async (target: RollExperiment, id: string) => {
    const candidate = target.candidates.find(item => item.id === id); if (!candidate) return target;
    const image = images.get(id);
    let saved = savedChains.current.get(`${target.id}:${id}`) || chains.find(chain => chain.id === candidate.savedChainId);
    if (!saved) {
      const chain = rollCandidateToChain(target, candidate);
      if (image) {
        const coverKey = JSON.stringify([target.id, id, image.id, image.imageUrl]);
        let cover = savedCovers.current.get(coverKey);
        if (!cover) {
          const response = await fetch(image.imageUrl); notifyLanAccessRequired(response);
          if (!response.ok) throw await parseErrorResponse(response);
          const blob = await response.blob();
          if (!blob.type.startsWith('image/')) throw new Error('当前预览内容不是有效图片');
          cover = (await api.uploadFile(new File([blob], 'roll-cover.png', { type: blob.type }), 'covers')).url;
          if (typeof cover !== 'string' || !cover.trim()) throw new Error(t('上传失败'));
          savedCovers.current.set(coverKey, cover);
        }
        chain.previewImage = cover;
        chain.coverHistoryId = image.id;
        chain.basePrompt = image.prompt; chain.negativePrompt = image.negativePrompt ?? ''; chain.params = structuredClone(image.params);
      }
      saved = await onSaveChain(chain); savedChains.current.set(`${target.id}:${id}`, saved);
    }
    return store({ ...target, candidates: target.candidates.map(item => item.id === id ? { ...item, savedChainId: saved!.id } : item) });
  };
  const saveCandidate = (id = selectedId) => void perform(async () => {
    if (!experiment) return;
    if (!images.has(id)) throw new Error(t('生成图片后再保存为风格串'));
    setSavingCandidateId(id);
    try {
      await persistCandidate(experiment, id);
      notify('已保存到风格串');
    } finally {
      setSavingCandidateId(current => current === id ? null : current);
    }
  });
  // 弹窗里保存的「重试」动作要用最新一次渲染的 saveChosen，避免拿着旧记录状态重试。
  const saveChosenRef = useRef<(retry?: boolean) => void>(() => {});
  const saveChosen = (retry = false) => void perform(async () => {
    if (!experiment || !historyReady) return;
    const ordered = retry && saveFailures?.experimentId === experiment.id ? saveFailures.ids.flatMap(id => experiment.candidates.find(candidate => candidate.id === id) ?? []) : chosen;
    const items = ordered.filter(candidate => images.has(candidate.id) && !candidate.archived && !candidate.savedChainId);
    const context = saveView;
    const currentView = () => mounted.current && saveViewRef.current === context;
    const currentRecord = () => mounted.current && selectedExperimentRef.current === experiment.id;
    let next = experiment;
    if (retry && saveFailures?.needsReload) {
      try {
        const refreshed = await loadRollExperiment(experiment.id);
        if (refreshed.archived) throw new Error(t('画风记录暂不可用'));
        next = refreshed;
        if (mounted.current) { setExperiment(refreshed); setDetailId(refreshed.id); setExperiments(current => [rollExperimentSummary(refreshed), ...current.filter(record => record.id !== refreshed.id)]); }
      } catch { if (currentRecord()) setError(t('暂时无法确认保存结果，已暂停后续项目')); return; }
    }
    const failed: string[] = [], unprocessed: string[] = [], messages: string[] = [];
    let needsReload = false;
    let successful = 0;
    setSaveFailures(null);
    if (currentView()) setSelectedIds(new Set(items.map(candidate => candidate.id)));
    setSavingProgress({ completed: 0, total: items.length });
    try {
      for (const [index, candidate] of items.entries()) {
        const latest = next.candidates.find(item => item.id === candidate.id);
        if (!latest || latest.archived) continue;
        let saved = Boolean(latest.savedChainId);
        try { if (!saved) next = await persistCandidate(next, candidate.id); saved = true; }
        catch (cause) {
          const message = parseHttpError((cause as Error).message).message;
          if (savedChains.current.has(`${next.id}:${candidate.id}`)) {
            // 关联失败后先核对服务端修订，再处理下一项，不能拿旧版本覆盖其他已保存关联。
            try {
              const refreshed = await loadRollExperiment(next.id);
              if (refreshed.archived) throw new Error(t('画风记录暂不可用'));
              next = refreshed;
              if (mounted.current) { setExperiment(refreshed); setDetailId(refreshed.id); setExperiments(current => [rollExperimentSummary(refreshed), ...current.filter(record => record.id !== refreshed.id)]); }
              saved = Boolean(refreshed.candidates.find(item => item.id === candidate.id)?.savedChainId);
            } catch {
              failed.push(candidate.id); unprocessed.push(...items.slice(index + 1).map(item => item.id));
              needsReload = true;
              messages.push(`#${experiment.candidates.indexOf(candidate) + 1}：${message}`, t('暂时无法确认保存结果，已暂停后续项目'));
              break;
            }
          }
          if (!saved) { failed.push(candidate.id); messages.push(`#${experiment.candidates.indexOf(candidate) + 1}：${message}`); }
        }
        if (saved) successful++;
        if (currentView()) setSavingProgress({ completed: index + 1, total: items.length });
      }
      if (currentRecord()) {
        const remainingIds = [...failed, ...unprocessed];
        if (currentView()) setSelectedIds(new Set(remainingIds));
        setSaveFailures(remainingIds.length ? { experimentId: experiment.id, ids: remainingIds, unprocessed: unprocessed.length, needsReload, messages } : null);
        if (remainingIds.length) alertDialog([t('已保存 {0} 个候选，{1} 个失败，{2} 个未处理', [successful, failed.length, unprocessed.length]), ...messages].join('\n'), {
          title: t('保存未完成'),
          action: { label: t(unprocessed.length ? '重试待保存项' : '重试失败项'), onClick: () => saveChosenRef.current(true) },
        });
        else notify(t('已保存 {0} 个候选', [successful]), 'success');
      }
    } finally { if (mounted.current) setSavingProgress(null); }
  });
  saveChosenRef.current = saveChosen;
  /** 丢弃就是彻底删除：没有回收站，也没有还原，所以每次都要二次确认。 */
  const deleteCandidates = (ids: string[]) => void perform(async () => {
    if (!experiment || generatingRef.current || getGenerationSeriesSession(rollSourceId(experiment.id))) return;
    const targets = experiment.candidates.filter(candidate => ids.includes(candidate.id));
    if (!targets.length) return;
    const label = targets.length === 1 ? `候选 ${experiment.candidates.indexOf(targets[0]) + 1}` : `${targets.length} 个候选`;
    if (!await confirm({ title: '删除候选', message: t('将永久删除 {0}；已生成的历史图片与已保存的风格串仍保留，删除后不能还原。', [label]), confirmLabel: t('删除'), tone: 'danger' })) return;
    const next = removeRollCandidates(experiment, targets.map(candidate => candidate.id));
    await store(next);
    setSelectedIds(new Set()); setSelectedId('');
    notify(t('已删除 {0}', [label]), 'success');
  });
  /** 手动一键清理当前记录内既未收藏也未保存为风格串的候选（历史原图保留）。 */
  const pruneUnkeptCandidates = () => void perform(async () => {
    if (!experiment || !historyReady || !collectionSettled || session || generatingRef.current) return;
    const ids = collectPrunableRollCandidateIds(experiment, favoriteIds, 0);
    if (!ids.length) return;
    if (!await confirm({
      title: '清理未保留候选',
      message: t('将移除本记录中 {0} 个未收藏且未保存为风格串的候选；已生成的历史图片与已保存的风格串仍保留。', [ids.length]),
      confirmLabel: t('清理'),
      tone: 'danger',
    })) return;
    const remaining = ids.filter(id => {
      const image = images.get(id);
      return !image || !collectionTargetActive({ imageUrl: image.imageUrl, sourceType: 'history', sourceId: image.id });
    });
    if (!remaining.length) return;
    const next = removeRollCandidates(experiment, remaining);
    await store(next);
    setSelectedIds(new Set());
    if (selectedId && remaining.includes(selectedId)) setSelectedId('');
    notify(t('已清理 {0} 个未保留候选', [remaining.length]), 'success');
  });
  // 归档候选只来自更早的丢弃方式；现在「丢弃」就是直接删除，容量立即回到记录上，不再有可永久清理的归档项。
  // 记录删除与候选一致：二次确认后彻底移除，不保留回收站；历史原图与已保存的风格串独立保存。
  const deleteRecord = (id: string) => void perform(async () => {
    if (getGenerationSeriesSession(rollSourceId(id)) || generatingRef.current) return;
    const summary = experiments.find(item => item.id === id);
    if (!summary) return;
    if (!await confirm({ title: '删除记录', message: t('将永久删除画风记录「{0}」，其中的 {1} 轮与 {2} 个候选配方一并移除；已生成的历史图片与已保存的风格串保留，删除后不能还原。', [summary.name, summary.rounds, summary.candidates]), confirmLabel: t('删除记录'), tone: 'danger' })) return;
    await deleteRollExperiment(id, summary.revision);
    if (!mounted.current) return;
    setExperiments(current => current.filter(item => item.id !== id));
    if (id === experimentId) setExperimentId(experiments.find(item => item.id !== id && !item.archived)?.id || '');
    notify(t('已删除画风记录「{0}」', [summary.name]), 'success');
  });
  /** 批量删除选中的 Roll 记录：一次二次确认，自动跳过正在生成的记录，历史原图与已保存风格串保留。 */
  const deleteRecords = async (ids: string[]): Promise<boolean> => {
    if (busyRef.current || loadingRef.current) return false;
    const idSet = new Set(ids);
    const targets = experiments.filter(item => !item.archived && idSet.has(item.id) && !getGenerationSeriesSession(rollSourceId(item.id)));
    if (!targets.length || generatingRef.current) return false;
    if (!await confirm({
      title: '批量删除记录',
      message: t('将永久删除选中的 {0} 条 Roll 记录，其中的轮次与候选配方一并移除；已生成的历史图片与已保存的风格串保留，删除后不能还原。', [targets.length]),
      confirmLabel: t('删除 {0} 条', [targets.length]),
      tone: 'danger',
    })) return false;
    busyRef.current = true; setBusy(true);
    const removedIds = new Set<string>();
    const failed: string[] = [];
    try {
      for (const item of targets) {
        try {
          await deleteRollExperiment(item.id, item.revision);
          removedIds.add(item.id);
        } catch {
          failed.push(item.name);
        }
      }
      if (!mounted.current) return removedIds.size > 0;
      if (removedIds.size > 0) {
        setExperiments(current => current.filter(item => !removedIds.has(item.id)));
        if (removedIds.has(experimentId)) {
          setExperimentId(experiments.find(item => !item.archived && !removedIds.has(item.id))?.id || '');
        }
      }
      notify(
        failed.length
          ? t('已删除 {0} 条，{1} 条失败：{2}', [removedIds.size, failed.length, failed.join('、')])
          : t('已删除 {0} 条 Roll 记录', [removedIds.size]),
        failed.length ? 'error' : 'success',
      );
      return removedIds.size > 0;
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  /** 旧版本把删除做成回收站；这里只提供一次性清理出口，清完就没有这个状态了。 */
  const purgeArchived = () => void perform(async () => {
    const targets = experiments.filter(item => item.archived);
    if (!targets.length) return;
    if (!await confirm({ title: '清理旧记录', message: t('将永久删除 {0} 条在旧版回收站里标记删除的记录，不能还原。', [targets.length]), confirmLabel: t('清理'), tone: 'danger' })) return;
    const failed: string[] = [];
    for (const item of targets) { try { await deleteRollExperiment(item.id, item.revision); } catch { failed.push(item.name); } }
    await reload();
    notify(failed.length ? t('已清理 {0} 条，{1} 条失败：{2}', [targets.length - failed.length, failed.length, failed.join('、')]) : t('已清理 {0} 条旧记录', [targets.length]), failed.length ? 'error' : 'success');
  });
  /** 记录导航里的重命名：当前记录直接用内存副本，其他记录先按 ID 补读完整内容再保存。 */
  const renameRecord = (id: string, name: string) => void perform(async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const target = experiment?.id === id ? experiment : await loadRollExperiment(id);
    if (target.name === trimmed) return;
    await store({ ...target, name: trimmed }, { updateDetail: selectedExperimentRef.current === target.id });
  });
  /** 新建记录：直接建好并切过去，沿用当前抽取规则与默认生成模板，不再先弹配置大窗。 */
  const createRecord = () => void perform(async () => {
    const saved = await store(makeExperiment());
    selectedExperimentRef.current = saved.id;
    setExperimentId(saved.id);
    setSelectedId(''); setSelectedIds(new Set()); setSelecting(false); setQuery('');
  });
  const sendToLab = () => {
    if (!experiment || !selected) return;
    const chain = rollCandidateToChain(experiment, selected);
    sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify({ mode: 'prompt-fragments', targetMode: 'text-to-image', fullMetadata: true, replace: true,
      prompt: selectedImage?.prompt ?? chain.basePrompt, negativePrompt: selectedImage?.negativePrompt ?? chain.negativePrompt,
      params: selectedImage?.params ?? chain.params, importSettings: true, importSeed: true, importModel: true }));
    onNavigateToPlayground();
  };
  const createPinnedRecord = (candidate: RollCandidate) => void perform(async () => {
    if (!experiment) return;
    const draft = makeExperiment();
    draft.template = structuredClone(experiment.template);
    const pinned = candidate.tags.map(tag => tag.tag);
    const existingNames = [...experiments.map(item => item.name), experiment.name];
    draft.name = makePinnedRollRecordName(pinned, existingNames, (lead, total) => t('{0} 等 {1} 位', [lead, total]));
    draft.pinnedArtists = pinned;
    draft.rules = { ...draft.rules, minArtists: pinned.length, maxArtists: pinned.length, preferredMinArtists: 0 };
    const saved = await store(draft);
    selectedExperimentRef.current = saved.id;
    setExperimentId(saved.id);
    setPinnedArtists(pinned);
    setSelectedId(''); setSelectedIds(new Set()); setSelecting(false); setQuery('');
    notify(t('已新建记录，之后每轮只随机权重'), 'success');
  });
  const [detailBlockBusy, setDetailBlockBusy] = useState<string | null>(null);
  const pinnedArtistKeys = useMemo(() => new Set(pinnedArtists.map(normalizeRollArtistKey)), [pinnedArtists]);
  const blockedArtistKeys = useMemo(() => new Set([...blocklist, ...excludedArtistTags].map(normalizeRollArtistKey)), [blocklist, excludedArtistTags]);
  const toggleDetailPin = (tag: string) => {
    const key = normalizeRollArtistKey(tag);
    if (pinnedArtistKeys.has(key)) {
      setPinnedArtists(current => current.filter(value => normalizeRollArtistKey(value) !== key));
      notify(t('已取消固定画师：{0}', [tag]), 'success');
      return;
    }
    if (blockedArtistKeys.has(key)) {
      notify(t('画师已被屏蔽或排除：{0}', [tag]), 'error');
      return;
    }
    if (pinnedArtists.length >= roundRules.maxArtists) {
      notify(t('最多可添加 {0} 位画师', [roundRules.maxArtists]), 'error');
      return;
    }
    setPinnedArtists(current => [...current, tag]);
    notify(t('已固定画师：{0}（下一轮生效）', [tag]), 'success');
  };
  const toggleDetailBlock = async (tag: string) => {
    if (detailBlockBusy) return;
    const key = normalizeRollArtistKey(tag);
    const activeBlock = blockedArtistKeys.has(key);
    setDetailBlockBusy(key);
    try {
      await updateBlocklist(activeBlock ? blocklist.filter(value => normalizeRollArtistKey(value) !== key) : [...blocklist, tag]);
      if (activeBlock) {
        setArtistOverrides(current => current.map(artist => normalizeRollArtistKey(artist.tag) === key ? { ...artist, excluded: false } : artist));
        notify(t('已取消屏蔽画师：{0}', [tag]), 'success');
      } else {
        setPinnedArtists(current => current.filter(value => normalizeRollArtistKey(value) !== key));
        await clearArtistPreference(tag).catch(() => {});
        notify(t('已屏蔽画师：{0}（下一轮不再抽取）', [tag]), 'success');
      }
    } catch (cause) {
      notify((cause as Error).message, 'error');
    } finally {
      if (mounted.current) setDetailBlockBusy(null);
    }
  };
  const openGenerationSetup = () => setSetup({ ...(experiment || makeExperiment()), drawPlan: undefined, artists: artistOverrides,
    pinnedArtists, chainArtistSource, rules: roundRules, sampledOnly });
  const working = Boolean(session || preparing || restoring || agentRoll), frozen = busy || loading || detailLoading;
  const stopAction = currentSession ? <ToolbarButton aria-label={t('停止生成')} title={t('停止生成')} tone="danger" disabled={currentSession.progress.stopping}
    className="mobile-touch !px-2.5 tabular-nums md:!px-3" onClick={cancelSession}>
    {currentSession.progress.stopping ? <LoaderCircle className="animate-spin" /> : <Square className="h-3.5 w-3.5 fill-current" />}
    {Math.min(currentSession.progress.current + 1, currentSession.progress.total)}/{currentSession.progress.total}
  </ToolbarButton> : agentRoll && <ToolbarButton aria-label={t('停止连续 Roll')} title={t('停止连续 Roll')} tone="danger" disabled={!agentRoll.running}
    className="mobile-touch !px-2.5 tabular-nums md:!px-3" onClick={stopAgentRoll}>
    {!agentRoll.running ? <LoaderCircle className="animate-spin" /> : <Square className="h-3.5 w-3.5 fill-current" />}
    {Math.min(agentRoll.rounds + 1, agentRoll.maxRounds)}/{agentRoll.maxRounds}
  </ToolbarButton>;
  const rollKeyControl = { ...keyControl, keySelectorDisabled: working || intervalPending || getRollSeries().running };
  const selectedSavedChain = selected?.savedChainId && chains.some(chain => chain.id === selected.savedChainId);
  const selectedRoundNo = selected ? roundNumbers.get(selected.id) : undefined;
  const selectedParams = selectedImage?.params ?? experiment?.template.params;
  const selectedModelLabel = selectedParams?.model ? getRuntimeNaiModelInfo(selectedParams.model, runtime).label : '';
  const detailIndex = visible.findIndex(candidate => candidate.id === selectedId);
  /** 详情页的主动作收进标题栏，统一用透明底线条图标；已保存的条目用品牌色前景区分。 */
  const detailActions = selected ? <>
    <IconButton label={t(selectedSavedChain ? '打开风格串' : selectedImage ? '存为风格串' : '生成后可保存')} tone="ghost" className={selectedSavedChain ? '!text-indigo-600 dark:!text-indigo-400' : '!text-emerald-600 dark:!text-emerald-400'} disabled={busy || loading || (!selectedImage && !selectedSavedChain)} onClick={selectedSavedChain ? () => onOpenChain(selected.savedChainId!) : selectedImage ? () => saveCandidate() : undefined}><Save /></IconButton>
    <IconButton label={t('复制画风')} tone="ghost" onClick={() => void copyTagText(formatRollStyle(selected.tags))
      .then(() => notify(t('已复制提示词'), 'success'))
      .catch(() => notify(t('复制失败，请检查浏览器剪贴板权限'), 'error'))}><Copy /></IconButton>
    <IconButton label={t('送往实验室')} tone="ghost" disabled={busy} onClick={() => { try { sendToLab(); } catch (cause) { setError((cause as Error).message); } }}><FlaskConical /></IconButton>
    <IconButton label={t('新建记录 · 固定这些画师')} tone="ghost" disabled={busy || loading || selected.archived} onClick={() => createPinnedRecord(selected)}><CopyPlus /></IconButton>
  </> : null;
  const detail = experiment && selected ? <div className="space-y-4 p-4">
    {selectedImage ? <PressRevealSurface touchActions="bar" className="appearance-group group relative overflow-hidden rounded-lg bg-gray-100 dark:bg-gray-950" data-safe-mode-work="true">
      <button className="block w-full" type="button" aria-label={t('放大图片')} onClick={() => setLightbox(selectedImage)}><SmartImage src={selectedImage.imageUrl} alt={t('候选 {0}', [experiment.candidates.indexOf(selected) + 1])} eager className="h-auto w-full object-contain" containerClassName="w-full" /></button>
      {formatGenerationDuration(readGenerationDurationMs(selectedImage)) && <div data-image-preview-footer className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded bg-black/60 px-2.5 py-0.5 text-xs tabular-nums text-white">{formatGenerationDuration(readGenerationDurationMs(selectedImage))}</div>}
      {detailIndex > 0 && <button type="button" data-image-preview-navigation aria-label={t('上一张')} title={t('上一张')} onClick={() => setSelectedId(visible[detailIndex - 1].id)} className="nai-float-btn hover-reveal-lg mobile-size-locked absolute left-3 top-1/2 z-20 flex -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/70"><ChevronLeft className="h-7 w-7" /></button>}
      {detailIndex >= 0 && detailIndex < visible.length - 1 && <button type="button" data-image-preview-navigation aria-label={t('下一张')} title={t('下一张')} onClick={() => setSelectedId(visible[detailIndex + 1].id)} className="nai-float-btn hover-reveal-lg mobile-size-locked absolute right-3 top-1/2 z-20 flex -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/70"><ChevronRight className="h-7 w-7" /></button>}
      <ImageCardActions><ImageShareActions imageUrl={selectedImage.imageUrl} filename={`roll-${selectedImage.id}.png`} generationData={selectedImage} favorite={{ imageUrl: selectedImage.imageUrl, sourceType: 'history', sourceId: selectedImage.id }} notify={notify} variant="card" /></ImageCardActions>
    </PressRevealSurface> : <div className="flex min-h-36 items-center justify-center rounded-lg border border-dashed border-gray-300 text-gray-400 dark:border-gray-700"><ImagePlus className="h-8 w-8" /></div>}
    <div aria-label={t('候选生成信息')} className="flex flex-wrap items-center gap-1.5 text-micro tabular-nums text-gray-500 dark:text-gray-400">
      {selectedRoundNo ? <span className="rounded-md bg-gray-100 px-2 py-0.5 font-mono font-semibold text-gray-700 dark:bg-gray-800 dark:text-gray-200">R{selectedRoundNo}</span> : null}
      {selectedModelLabel && <span className="rounded-md bg-gray-100 px-2 py-0.5 font-medium text-gray-700 dark:bg-gray-800 dark:text-gray-200">{selectedModelLabel}</span>}
      {selectedParams?.width && selectedParams?.height && <span className="rounded-md bg-gray-100 px-2 py-0.5 dark:bg-gray-800">{selectedParams.width}×{selectedParams.height}</span>}
      {selectedImage?.params.seed !== undefined && selectedImage.params.seed !== null && <span className="rounded-md bg-gray-100 px-2 py-0.5 font-mono dark:bg-gray-800">Seed {selectedImage.params.seed}</span>}
      {selectedSavedChain && <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{t('已保存')}</span>}
    </div>
    <div className="appearance-group rounded-xl border border-gray-100 bg-gray-50/70 p-3.5 space-y-2.5 dark:border-gray-800/80 dark:bg-gray-900/40 shadow-inner">
      <div className="flex items-center justify-between text-xs font-semibold text-gray-500 dark:text-gray-400">
        <span>{t('画师与权重')}</span>
        <span className="font-mono text-xs">{selected.tags.length} {t('位画师')}</span>
      </div>
      <div className="space-y-2.5">{selected.tags.map(entry => {
        const sampleUrl = sampleUrls.get(normalizeArtistSampleTag(entry.tag));
        const chinese = chineseNames.get(normalizeArtistSampleTag(entry.tag));
        const artistKey = normalizeRollArtistKey(entry.tag);
        const isPinned = pinnedArtistKeys.has(artistKey);
        const isBlocked = blockedArtistKeys.has(artistKey);
        return <div key={entry.tag} className="flex min-w-0 items-center gap-2.5 text-sm">
          <button type="button" disabled={!onOpenArtistLibrary} onClick={() => onOpenArtistLibrary?.(entry.tag)} title={onOpenArtistLibrary ? t('在画师库查看 {0}', [entry.tag]) : undefined} className="shrink-0 disabled:cursor-default">
            {sampleUrl ? <SmartImage src={sampleUrl} alt="" thumbnailVariant="thumb-160" containerClassName="relative h-11 w-11 overflow-hidden rounded-xl" className="h-full w-full object-cover" previewTransform={sampleUrl.startsWith('/api/artist-samples/image?') ? 'artist-sample-padding-v2' : undefined} /> : <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gray-200 text-sm font-bold text-gray-600 dark:bg-gray-700 dark:text-gray-200">{entry.tag.slice(0, 1)}</span>}
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <button type="button" disabled={!onOpenArtistLibrary} onClick={() => onOpenArtistLibrary?.(entry.tag)} title={onOpenArtistLibrary ? t('在画师库查看 {0}', [entry.tag]) : entry.tag} className={`min-w-0 truncate text-left text-xs font-medium disabled:cursor-default ${isBlocked ? 'text-gray-400 line-through dark:text-gray-500' : 'text-gray-800 dark:text-gray-200'}`}>{entry.tag}</button>
              <div className="flex flex-none items-center gap-1.5"><span className="h-1.5 w-12 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800"><span className="block h-full rounded-full bg-[var(--nai-accent)]" style={{ width: `${Math.min(100, Math.max(5, (entry.weight / 3) * 100))}%` }} /></span><span className="w-6 text-right font-mono text-xs font-semibold tabular-nums text-gray-600 dark:text-gray-300">{entry.weight.toFixed(1)}</span></div>
            </div>
            <div className="mt-0.5 flex min-w-0 items-center justify-between gap-1">
              <span className="min-w-0 truncate text-micro text-gray-400" title={chinese || undefined}>{chinese || ''}</span>
              <div className="flex flex-none items-center gap-0.5">
                <ArtistFavoriteButton tag={entry.tag} sampleUrl={sampleUrl} />
                <button type="button" aria-label={t(isPinned ? '取消固定画师 {0}' : '固定画师 {0}', [entry.tag])} title={t(isPinned ? '取消固定（下一轮不锁定）' : '固定到下一轮')} aria-pressed={isPinned} disabled={busy || (isBlocked && !isPinned) || blocklistState !== 'ready'} onClick={() => toggleDetailPin(entry.tag)} className={`mobile-touch flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition disabled:opacity-40 ${isPinned ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300' : 'text-gray-400 hover:bg-gray-100 hover:text-indigo-500 dark:text-gray-500 dark:hover:bg-gray-800'}`}><Pin aria-hidden="true" className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`} /></button>
                <button type="button" aria-label={t(isBlocked ? '取消屏蔽画师 {0}' : '屏蔽画师 {0}', [entry.tag])} title={t(isBlocked ? '取消屏蔽画师' : '屏蔽画师（下一轮不再抽取）')} aria-pressed={isBlocked} disabled={busy || detailBlockBusy !== null || blocklistState !== 'ready'} onClick={() => void toggleDetailBlock(entry.tag)} className={`mobile-touch flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition disabled:opacity-40 ${isBlocked ? 'bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400' : 'text-gray-400 hover:bg-gray-100 hover:text-red-500 dark:text-gray-500 dark:hover:bg-gray-800'}`}><Ban aria-hidden="true" className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          </div>
        </div>;
      })}</div>
    </div>
    {!selectedImage && <div className="flex items-stretch gap-2">
      {stopAction && isMobile ? stopAction : <ToolbarButton tone="primary" className="!h-11 min-w-0 flex-1" disabled={busy || loading || working || historyLoading || !historyReady || selected.archived} onClick={() => void generate()}>
        {preparing ? <LoaderCircle className="animate-spin" /> : <ImagePlus />}{t('生成图片')} · {costLabel}
      </ToolbarButton>}
      <GenerationOptionsButton label="提示词与生成设置" disabled={frozen || working} onClick={openGenerationSetup} />
    </div>}
    {!historyLoading && !historyReady && <p className="text-xs text-amber-600 dark:text-amber-400">{t('历史暂不可用，请重新加载后再生成。')}</p>}
  </div> : null;

  const roundPending = experiment ? rollPendingCandidates(experiment, images) : [];
  const pending = batchView?.pending ?? [];
  const submittedIds = currentSession?.meta?.candidateIds;
  const nextPendingId = currentSession && Array.isArray(submittedIds) ? submittedIds[currentSession.progress.current] : batchView?.nextId;
  const previewCandidateId = currentSession && !currentSession.awaiting && currentSession.state !== 'paused'
    ? nextPendingId : undefined;
  const livePreview = (generationStreamPreview || currentSession?.state === 'saving') && currentSession?.preview?.image && previewCandidateId
    ? { id: previewCandidateId, image: currentSession.preview.image }
    : null;
  const cloudQueue = useCloudQueueStatus();
  const activeCloudQueue = working && cloudQueue && isCloudQueueTaskActive(cloudQueue) && (!session?.cloudQueueTaskId || cloudQueue.taskId === session.cloudQueueTaskId) ? cloudQueue : null;
  const effectiveGenerationState = session?.awaiting ? 'awaiting_confirmation' : (session?.state ?? (preparing ? 'preparing' : undefined));
  const activeStatus = working ? resolveGenerationStatus({
    occupied: true,
    generationState: effectiveGenerationState,
    generationStage: session?.stage,
    generationProgress: session?.preview?.step ? { step: session.preview.step, total: session.steps } : null,
    series: session?.progress ?? null,
    cloudQueue: activeCloudQueue,
    paused: session?.state === 'paused',
  }) : null;
  const generatingCandidateId = previewCandidateId ?? (preparing && !session && batch?.experimentId === experimentId ? nextPendingId : undefined);
  // 0.1s 实时生成秒表下沉至当前生成中卡片的独立叶子组件，避免 10Hz 整页与全图库重渲染。
  const isGeneratingLive = Boolean(
    working && session && !session.awaiting && !session.progress?.stopping
    && session.state !== 'paused' && session.state !== 'saving'
    && !isRealCloudQueueWaiting(activeCloudQueue)
    && session.state === 'generating',
  );
  const liveTimerResetKey = `${generatingCandidateId ?? ''}:${session?.progress.current ?? 0}`;
  const [bulkDownloadProgress, setBulkDownloadProgress] = useState<BatchDownloadProgress | null>(null);
  const bulkDownloadAbortRef = useRef<AbortController | null>(null);
  const pendingBatchCount = continuousGenerationEnabled ? Math.min(24, pending.length) : Math.min(1, pending.length);
  const selectedPending = experiment ? rollPendingCandidates(experiment, images, chosen.map(candidate => candidate.id)) : [];
  const saveable = chosen.filter(candidate => images.has(candidate.id) && !candidate.archived && !candidate.savedChainId);
  const downloadableCandidates = chosen.filter(candidate => images.has(candidate.id));
  const downloadChosen = async () => {
    if (bulkDownloadAbortRef.current || !downloadableCandidates.length) return;
    const controller = new AbortController();
    bulkDownloadAbortRef.current = controller;
    setBulkDownloadProgress({ completed: 0, total: downloadableCandidates.length, exported: 0, skipped: 0, failed: 0, partCount: 0 });
    try {
      const batchItems = downloadableCandidates.flatMap(candidate => {
        const item = images.get(candidate.id);
        if (!item) return [];
        return [{
          id: item.id,
          imageUrl: item.imageUrl,
          filename: `roll-${item.id}.png`,
          createdAt: item.createdAt,
          generationData: { prompt: item.prompt, negativePrompt: item.negativePrompt, params: item.params },
        }];
      });
      const result = await batchDownloadImages(batchItems, {
        archivePrefix: 'NAI-Roll导出',
        category: 'images-roll',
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
  const hasAnyPendingInRecord = Boolean(experiment && experiment.candidates.some(candidate => !candidate.archived && !images.has(candidate.id)));
  const loadFailure = blocklistState === 'failed' ? t('屏蔽画师列表读取失败')
    : sampledOnly && sampleError ? t('样张读取失败') : needsFavorites && collectionError ? t('收藏读取失败')
    : needsLibrary && libraryError ? t('画师词库不可用') : '';
  const retryLoad = () => {
    if (blocklistState === 'failed') void reloadBlocklist();
    else if (sampledOnly && sampleError) reloadSamples();
    else if (needsFavorites && collectionError) void loadFavorites();
    else void reloadLibrary();
  };
  const reason = loadFailure || (experiment && !historyLoading && !historyReady ? t('历史暂不可用，请重新加载后再生成。') :
    sampledOnly && availableSamples?.size === 0 && pinnedArtists.length < roundRules.maxArtists ? t('没有可用的画师样张') :
    pool?.summary.error ? t(pool.summary.error) : !continuousGenerationEnabled && actualCount > 1 ? t('连续生成已关闭，请开启后生成本轮') : '');
  const partial = actualCount > 0 && actualCount < count;
  const countHint = partial ? t('仅剩 {0} 组，本轮生成 {0} 张', [actualCount]) : '';
  const canStart = !frozen && !working && Boolean(pool) && !reason && (!experiment || historyReady);
  const actionTitle = reason || countHint || (actualCount ? t('本轮将生成 {0} 张，点击后确认费用', [actualCount]) : t('正在读取画师状态…'));
  const countLabel = actualCount ? <span className="tabular-nums">×{actualCount}</span> : null;
  const firstRoundAction = <div className="flex flex-col items-center gap-2">
    <div className="flex items-stretch justify-center gap-2">
      <ToolbarButton tone="primary" disabled={!canStart} title={actionTitle} onClick={runRound}><Dice5 />{t('开始第一轮')}{countLabel}</ToolbarButton>
      <div ref={firstRoundRef} className="flex">
        <GenerationOptionsButton compact expanded={settingsAnchor === 'first-round'} disabled={frozen || working} onClick={() => setSettingsAnchor('first-round')} />
      </div>
    </div>
    {!settingsOpen && (reason || countHint) && <span className="text-xs text-amber-700 dark:text-amber-400">{reason || countHint}</span>}
  </div>;
  return <div ref={rootRef} className="workspace-canvas flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-gray-50 text-gray-900 dark:bg-gray-900 dark:text-gray-100" data-roll-page="true">
    <WorkspaceChrome>
<WorkspaceToolbar>
        {/* 左侧：Roll 列表开关；用侧栏图标区分于右侧生图按钮，桌面开合左栏，手机打开底部面板。 */}
        {isMobile
          ? <ToolbarButton className="mobile-browse-action mobile-touch !px-2.5" aria-label={t('切换画风记录')} title={[t('Roll 列表'), currentRecordName].filter(Boolean).join(' · ')} aria-haspopup="dialog" aria-expanded={mobileRecordMenuOpen} active={mobileRecordMenuOpen} disabled={frozen || preparing} onClick={() => setMobileRecordMenuOpen(true)}>
            <PanelLeft className="h-4 w-4" />
          </ToolbarButton>
          : <ToolbarButton active={recordsExpanded} className="!min-w-0 !max-w-36 !justify-start !px-3 sm:!max-w-48 lg:!max-w-64" aria-label={t('切换画风记录')} title={[t('Roll 列表'), currentRecordName].filter(Boolean).join(' · ')} aria-expanded={recordsExpanded} disabled={frozen || preparing} onClick={toggleRecords}>
            <PanelLeft className="h-4 w-4" /><span className="min-w-0 truncate">{currentRecordName || t('Roll 列表')}</span>
          </ToolbarButton>}

        {/* 中间：以搜索框为界，左侧记录切换、右侧管理与执行操作。 */}
        <ReadingBookmarkButton<RollBookmarkState>
          scope="roll"
          disabled={loading}
          onCaptureCurrent={() => bookmarkTracker.captureCurrentDraft()}
          onJump={jumpToRollBookmark}
          notify={notify}
        />
        <ToolbarSearch value={query} trailing={experiment && <ToolbarCountBadge inline total={round && roundPending.length > 0 ? round.candidateIds.length : visible.length} loaded={round && roundPending.length > 0 ? round.candidateIds.filter(id => images.has(id)).length : undefined} />} onChange={event => { setQuery(event.target.value); setSelectedId(''); selectionAnchor.clearAnchor(); }} aria-label={t('搜索画师、中文名或编号')} placeholder={t('搜索画师、中文名或编号')} containerClassName="min-w-0 flex-1 !max-w-none md:!max-w-none" disabled={!experiment} />

        {/* 右侧集群：多选（激活时原位弹出小菜单）、主 CTA、设置与更多。 */}
        <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
          {selecting ? (
            <SelectionActionMenu
              selectedCount={chosen.length}
              countLabel={t('已选 {0} 个候选', [chosen.length])}
              progressLabel={savingProgress ? `${savingProgress.completed}/${savingProgress.total}` : bulkDownloadProgress ? `${bulkDownloadProgress.completed}/${bulkDownloadProgress.total}` : undefined}
              busy={frozen || Boolean(bulkDownloadProgress)}
              onSelectAll={() => setSelectedIds(new Set(visible.map(candidate => candidate.id)))}
              onInvert={() => setSelectedIds(new Set(visible.filter(candidate => !selectedIds.has(candidate.id)).map(candidate => candidate.id)))}
              onClear={() => setSelectedIds(new Set())}
              onExit={() => { setSelecting(false); setSelectedIds(new Set()); }}
              quickSelects={[
                {
                  label: '已收藏',
                  ariaLabel: '选择已收藏图片',
                  icon: <Heart />,
                  count: visibleFavorited.length,
                  disabled: !visibleFavorited.length,
                  onClick: () => setSelectedIds(new Set(visibleFavorited.map(candidate => candidate.id))),
                },
                {
                  label: '未收藏',
                  ariaLabel: '选择未收藏图片',
                  icon: <HeartOff />,
                  count: visibleUnfavorited.length,
                  disabled: !visibleUnfavorited.length,
                  onClick: () => setSelectedIds(new Set(visibleUnfavorited.map(candidate => candidate.id))),
                },
              ]}
              actions={[
                {
                  label: '保存',
                  ariaLabel: '保存所选',
                  icon: <Save />,
                  disabled: frozen || Boolean(bulkDownloadProgress) || !historyReady || !saveable.length,
                  onClick: () => saveChosen(),
                },
                {
                  label: bulkDownloadProgress ? '停止下载' : '下载',
                  ariaLabel: bulkDownloadProgress ? '停止下载' : '下载所选',
                  icon: bulkDownloadProgress ? <LoaderCircle className="animate-spin" /> : <Download />,
                  badge: bulkDownloadProgress ? `${bulkDownloadProgress.completed}/${bulkDownloadProgress.total}` : undefined,
                  disabled: frozen || (!bulkDownloadProgress && (!historyReady || !downloadableCandidates.length)),
                  onClick: () => bulkDownloadProgress ? bulkDownloadAbortRef.current?.abort() : void downloadChosen(),
                },
                ...(hasAnyPendingInRecord ? [{
                  label: '生成',
                  ariaLabel: selectedPending.length ? `${t('生成所选')} · ${Math.min(selectedPending.length, continuousGenerationEnabled ? 24 : 1)}` : t('生成所选'),
                  title: selectedPending.length && !continuousGenerationEnabled && selectedPending.length > 1 ? t('连续生成已关闭，本次只生成 1 张，剩余 {0} 张', [selectedPending.length]) : t('生成所选'),
                  icon: <ImagePlus />,
                  badge: selectedPending.length ? Math.min(selectedPending.length, continuousGenerationEnabled ? 24 : 1) : undefined,
                  disabled: frozen || Boolean(bulkDownloadProgress) || working || !historyReady || !selectedPending.length,
                  onClick: () => generatePending(selectedPending.map(candidate => candidate.id)),
                  generationOptions: { label: '提示词与生成设置', onClick: openGenerationSetup, disabled: frozen || working },
                }] : []),
                {
                  label: '删除',
                  ariaLabel: '删除所选',
                  icon: <Trash2 />,
                  tone: 'danger',
                  disabled: frozen || working || Boolean(bulkDownloadProgress) || !chosen.length,
                  onClick: () => deleteCandidates(chosen.map(candidate => candidate.id)),
                },
              ]}
            />
          ) : (
            <ToolbarButton className="max-md:hidden xl:min-w-[92px]" aria-label={t('批量选择候选')} title={t('多选')} disabled={frozen || !experiment || !visible.length} onClick={() => { setSelectedId(''); setSelecting(true); setSelectedIds(new Set()); }}><ListChecks /><span className="toolbar-responsive-label hidden xl:inline">{t('多选')}</span></ToolbarButton>
          )}
          {stopAction || <ToolbarButton aria-label={t(experiment ? '再 Roll 一轮' : '开始 Roll')} title={actionTitle} aria-description={actionTitle}
            tone="primary" disabled={!canStart} className="mobile-touch !gap-1 !px-2 font-bold shadow-sm transition-transform active:scale-95 md:!px-3" onClick={runRound}>
            {reason ? <AlertTriangle className="h-4 w-4" /> : !pool || preparing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Dice5 className="h-4 w-4" />}
            <span className="toolbar-responsive-label hidden md:inline">Roll</span>{countLabel}
          </ToolbarButton>}
          <GenerationOptionsPopover label={isMobile ? 'Roll 串设置' : '设置'} compactButton disabled={frozen || working} width={360}
            anchorOverride={settingsAnchor === 'first-round' ? firstRoundRef : undefined}
            above="auto" open={settingsOpen} onOpenChange={open => {
              setSettingsAnchor(open ? 'toolbar' : null);
              if (!open) { setPrefsExpanded(false); setDiversityExpanded(false); setIntervalExpanded(false); setPruneExpanded(false); }
            }}>
            {close => {
              const preferredMultiplier = roundRules.preferredMultiplier ?? 1;
              const prefParts: string[] = [];
              if (roundRules.preferredOnly) prefParts.push(t('仅收藏'));
              else {
                if (preferredMultiplier > 1) prefParts.push(t('偏好 {0}×', [preferredMultiplier]));
                if ((roundRules.preferredMinArtists ?? 0) > 0) prefParts.push(t('保底 {0} 人', [roundRules.preferredMinArtists ?? 0]));
              }
              if (sampledOnly) prefParts.push(t('仅样张'));
              const prefSummary = prefParts.length ? prefParts.join(' · ') : t('默认随机');
              const sourceWeightMode: RollSourceWeightMode = roundRules.sourceWeightMode ?? 'linear';
              const repeatCooldown: RollRepeatCooldown = roundRules.repeatCooldown ?? 'off';
              const dedupeByArtists = roundRules.dedupeByArtists === true;
              const sourceWeightOptions: { value: RollSourceWeightMode; label: string }[] = [
                { value: 'uniform', label: t('关闭') },
                { value: 'balanced', label: t('轻度') },
                { value: 'linear', label: t('按次数') },
              ];
              const cooldownOptions: { value: RollRepeatCooldown; label: string }[] = [
                { value: 'off', label: t('关闭') },
                { value: 'round', label: t('本轮内') },
                { value: 'recent', label: t('近 2 轮') },
              ];
              const diversityParts: string[] = [];
              if (chainArtistSource && sourceWeightMode !== 'uniform') {
                diversityParts.push(sourceWeightMode === 'balanced' ? t('轻度加权') : t('按次数加权'));
              }
              if (repeatCooldown !== 'off') {
                diversityParts.push(cooldownOptions.find(option => option.value === repeatCooldown)?.label ?? '');
              }
              if (dedupeByArtists) diversityParts.push(t('组合去重'));
              const diversitySummary = diversityParts.filter(Boolean).length ? diversityParts.filter(Boolean).join(' · ') : t('关闭');
              const intervalSummary = intervalSeconds > 0
                ? `${t('{0} 秒', [intervalSeconds.toFixed(1)])}${intervalJitter > 0 ? ` · ${t('±{0}%', [intervalJitter])}` : ''}`
                : t('无等待');
              const pruneSummary = autoPruneKeepRounds === 0 ? t('关闭')
                : autoPruneKeepRounds === 1 ? t('清上一轮')
                : t('留最近 {0} 轮', [autoPruneKeepRounds]);
              const pruneOptions: { value: RollAutoPruneKeepRounds; label: string }[] = [
                { value: 0, label: t('关闭') },
                { value: 1, label: t('清上一轮') },
                { value: 2, label: t('留 2 轮') },
                { value: 3, label: t('留 3 轮') },
              ];
              const collapseRowClass = 'mobile-touch -mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-gray-100 dark:hover:bg-gray-800';
              const menuRowClass = 'mobile-touch -mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-gray-800 transition-colors hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-800 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0';
              return <div className="space-y-3">
              <GenerationKeySelect {...rollKeyControl} />
              <div role="status" className="space-y-1 text-xs tabular-nums">
                {pool && <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-gray-500 dark:text-gray-400">
                  <span>{chainArtistSource ? t('已选 {0} 串', [chainArtistSource.chainIds.length]) : t('画师库')}</span>
                  <span>{t('可用 {0} 位', [pool.summary.available.toLocaleString(getLanguage())])}</span>
                  <span>{t('固定 {0} 位', [pool.summary.fixed])}</span>
                </div>}
                {(reason || countHint || !pool) && <div className="flex items-center justify-between gap-2 text-amber-700 dark:text-amber-400">
                  <span>{reason || countHint || t('正在读取画师状态…')}</span>
                  {loadFailure && <ToolbarButton onClick={retryLoad}>{t('重新加载')}</ToolbarButton>}
                </div>}
              </div>
              <section className="space-y-2.5">
                <label className="grid grid-cols-[6.25rem_minmax(0,1fr)] items-center gap-2.5 text-xs font-semibold text-gray-700 dark:text-gray-200"><span>{t('本轮张数')}</span><input type="number" aria-label={t('本轮生成张数')} className={`${TOOLBAR_FIELD_CLASS} !mt-0 !h-9 text-center tabular-nums`} min={1} max={24} value={count} onChange={event => setCount(Math.min(24, Math.max(1, Number(event.target.value) || 1)))} /></label>
                <StyleRollRuleFields rules={roundRules} onChange={setRoundRules} disabled={frozen} />
              </section>
              <section className="space-y-1 border-t border-gray-200/80 pt-2 dark:border-gray-800/80">
                <div>
                  <button type="button" aria-expanded={prefsExpanded} onClick={() => setPrefsExpanded(value => !value)} className={collapseRowClass}>
                    <span className="font-semibold text-gray-700 dark:text-gray-200">{t('偏好与画师范围')}</span>
                    <span className="ml-auto truncate text-micro tabular-nums text-gray-500 dark:text-gray-400">{prefSummary}</span>
                    <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform ${prefsExpanded ? 'rotate-180' : ''}`} />
                  </button>
                  {prefsExpanded && <div className="mt-1.5 space-y-2.5 rounded-xl bg-gray-50/80 p-2.5 dark:bg-gray-800/40">
                    <label className="mobile-touch flex min-w-0 items-center gap-2 text-xs font-medium text-gray-800 dark:text-gray-100">
                      <input type="checkbox" className="h-4 w-4 shrink-0 accent-indigo-600" disabled={frozen} checked={roundRules.preferredOnly ?? false} onChange={event => setRoundRules({ ...roundRules, preferredOnly: event.target.checked })} />
                      <span>{t('只抽取收藏画师')}</span>
                    </label>
                    <fieldset disabled={frozen || (roundRules.preferredOnly ?? false)} className={`min-w-0 space-y-2.5 ${roundRules.preferredOnly ? 'opacity-50' : ''}`}>
                      <div>
                        <label className="grid grid-cols-[6.25rem_minmax(0,1fr)] items-center gap-2.5 text-xs font-semibold text-gray-700 dark:text-gray-200">
                          <span>{t('偏好抽中倍率')}</span>
                          <span className="relative flex min-w-0 items-center">
                            <input aria-label={t('偏好抽中倍率')} className={`${TOOLBAR_FIELD_CLASS} !mt-0 !h-9 min-w-0 flex-1 pr-6 text-center tabular-nums`} type="number" min={1} step={0.1} value={preferredMultiplier} onChange={event => setRoundRules({ ...roundRules, preferredMultiplier: Number(event.target.value) })} />
                            <span aria-hidden="true" className="pointer-events-none absolute right-2.5 text-xs font-normal text-gray-400">×</span>
                          </span>
                        </label>
                        <input type="range" aria-label={t('偏好抽中倍率滑条')} min={1} max={preferredSliderMax} step={0.1} value={preferredMultiplier} onChange={event => setRoundRules({ ...roundRules, preferredMultiplier: Number(event.target.value) })} className="mobile-touch mt-1 block w-full accent-[var(--nai-accent)]" />
                      </div>
                      <label className="grid grid-cols-[6.25rem_minmax(0,1fr)] items-center gap-2.5 text-xs font-semibold text-gray-700 dark:text-gray-200">
                        <span>{t('每串偏好保底人数')}</span>
                        <span className="relative flex min-w-0 items-center">
                          <input aria-label={t('每串偏好保底人数')} className={`${TOOLBAR_FIELD_CLASS} !mt-0 !h-9 min-w-0 flex-1 pr-7 text-center tabular-nums`} type="number" min={0} max={roundRules.maxArtists} step={1} value={roundRules.preferredMinArtists ?? 0} onChange={event => setRoundRules({ ...roundRules, preferredMinArtists: Number(event.target.value) })} />
                          <span aria-hidden="true" className="pointer-events-none absolute right-2.5 text-xs font-normal text-gray-400">{t('人')}</span>
                        </span>
                      </label>
                    </fieldset>
                    <label className="mobile-touch flex min-w-0 items-center gap-2 text-xs font-medium text-gray-800 dark:text-gray-100">
                      <input type="checkbox" className="h-4 w-4 shrink-0 accent-indigo-600" disabled={frozen} checked={sampledOnly} onChange={event => setSampledOnly(event.target.checked)} />
                      <span>{t('只从有样张的画师中抽取')}</span>
                    </label>
                  </div>}
                </div>
                <div>
                  <button type="button" aria-expanded={diversityExpanded} onClick={() => setDiversityExpanded(value => !value)} className={collapseRowClass}>
                    <span className="font-semibold text-gray-700 dark:text-gray-200">{t('防重复')}</span>
                    <span className="ml-auto truncate text-micro tabular-nums text-gray-500 dark:text-gray-400">{diversitySummary}</span>
                    <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform ${diversityExpanded ? 'rotate-180' : ''}`} />
                  </button>
                  {diversityExpanded && <div className="mt-1.5 space-y-2.5 rounded-xl bg-gray-50/80 p-2.5 dark:bg-gray-800/40">
                    {chainArtistSource && <fieldset disabled={frozen} className="space-y-1.5">
                      <span className="block text-xs font-semibold text-gray-700 dark:text-gray-200">{t('热门画师加权')}</span>
                      <div role="group" aria-label={t('热门画师加权')} className="grid grid-cols-3 gap-1">
                        {sourceWeightOptions.map(option => {
                          const activeOption = sourceWeightMode === option.value;
                          return <button key={option.value} type="button" aria-pressed={activeOption} onClick={() => setRoundRules({ ...roundRules, sourceWeightMode: option.value })}
                            className={`mobile-touch rounded-lg border px-1.5 py-1.5 text-center text-micro font-medium transition-colors ${activeOption ? 'border-[var(--nai-accent)] bg-[var(--nai-accent)]/12 text-[var(--nai-accent)] font-semibold' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800'}`}>
                            {option.label}
                          </button>;
                        })}
                      </div>
                    </fieldset>}
                    <fieldset disabled={frozen} className="space-y-1.5">
                      <span className="block text-xs font-semibold text-gray-700 dark:text-gray-200">{t('避开近期画师')}</span>
                      <div role="group" aria-label={t('避开近期画师')} className="grid grid-cols-3 gap-1">
                        {cooldownOptions.map(option => {
                          const activeOption = repeatCooldown === option.value;
                          return <button key={option.value} type="button" aria-pressed={activeOption} onClick={() => setRoundRules({ ...roundRules, repeatCooldown: option.value })}
                            className={`mobile-touch rounded-lg border px-1.5 py-1.5 text-center text-micro font-medium transition-colors ${activeOption ? 'border-[var(--nai-accent)] bg-[var(--nai-accent)]/12 text-[var(--nai-accent)] font-semibold' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800'}`}>
                            {option.label}
                          </button>;
                        })}
                      </div>
                    </fieldset>
                    <label className="mobile-touch flex min-w-0 items-center gap-2 text-xs font-medium text-gray-800 dark:text-gray-100">
                      <input type="checkbox" className="h-4 w-4 shrink-0 accent-indigo-600" disabled={frozen} checked={dedupeByArtists} onChange={event => setRoundRules({ ...roundRules, dedupeByArtists: event.target.checked })} />
                      <span>{t('不重复相同画师组合')}</span>
                    </label>
                  </div>}
                </div>
                {continuousGenerationEnabled && <div>
                  <button type="button" aria-expanded={intervalExpanded} onClick={() => setIntervalExpanded(value => !value)} className={collapseRowClass}>
                    <span className="font-semibold text-gray-700 dark:text-gray-200">{t('生成间隔')}</span>
                    <span className="ml-auto truncate text-micro tabular-nums text-gray-500 dark:text-gray-400">{intervalSummary}</span>
                    <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform ${intervalExpanded ? 'rotate-180' : ''}`} />
                  </button>
                  {intervalExpanded && <div className="mt-1.5 space-y-2.5 rounded-xl bg-gray-50/80 p-2.5 dark:bg-gray-800/40">
                    <label className="grid grid-cols-[6.25rem_minmax(0,1fr)] items-center gap-2.5 text-xs font-semibold text-gray-700 dark:text-gray-200" title={t('每张图片保存后等待；0 秒不额外等待')}>
                      <span>{t('生成间隔')}</span>
                      <span className="relative flex min-w-0 items-center">
                        <input type="number" aria-label={t('生成间隔')} min={0} max={3600} step={0.1} inputMode="decimal" value={intervalDraft} disabled={intervalPending}
                          onChange={event => setIntervalDraft(event.target.value)} onBlur={commitInterval}
                          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }}
                          className={`${TOOLBAR_FIELD_CLASS} !mt-0 !h-9 min-w-0 flex-1 pr-7 text-center tabular-nums`} />
                        <span aria-hidden="true" className="pointer-events-none absolute right-2.5 text-xs font-normal text-gray-400">{t('秒')}</span>
                      </span>
                    </label>
                    <label className="grid grid-cols-[6.25rem_minmax(0,1fr)] items-center gap-2.5 text-xs font-semibold text-gray-700 dark:text-gray-200">
                      <span>{t('随机浮动')}</span>
                      <select aria-label={t('间隔随机浮动幅度')} value={intervalJitter} disabled={intervalPending}
                        onChange={event => { const next = validateGenerationIntervalJitter(Number(event.target.value)); if (next !== intervalJitter) void changeInterval(intervalSeconds, next); }}
                        className={`${TOOLBAR_FIELD_CLASS} !mt-0 !h-9`}>
                        <option value={0}>{t('关闭（固定间隔）')}</option>
                        {[10, 20, 30, 50].map(percent => <option key={percent} value={percent}>{t('±{0}%', [percent])}</option>)}
                      </select>
                    </label>
                  </div>}
                </div>}
                <div>
                  <button type="button" aria-expanded={pruneExpanded} onClick={() => setPruneExpanded(value => !value)} className={collapseRowClass}>
                    <span className="font-semibold text-gray-700 dark:text-gray-200">{t('旧轮清理')}</span>
                    <span className="ml-auto truncate text-micro tabular-nums text-gray-500 dark:text-gray-400">{pruneSummary}</span>
                    <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform ${pruneExpanded ? 'rotate-180' : ''}`} />
                  </button>
                  {pruneExpanded && <div className="mt-1.5 space-y-2.5 rounded-xl bg-gray-50/80 p-2.5 dark:bg-gray-800/40">
                    <div role="group" aria-label={t('再 Roll 自动清理')} className="grid grid-cols-4 gap-1">
                      {pruneOptions.map(option => {
                        const activeOption = autoPruneKeepRounds === option.value;
                        return <button key={option.value} type="button" aria-pressed={activeOption} onClick={() => updateAutoPruneKeepRounds(option.value)}
                          className={`mobile-touch rounded-lg border px-1.5 py-1.5 text-center text-micro font-medium transition-colors ${activeOption ? 'border-[var(--nai-accent)] bg-[var(--nai-accent)]/12 text-[var(--nai-accent)] font-semibold' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800'}`}>
                          {option.label}
                        </button>;
                      })}
                    </div>
                    <button type="button" disabled={frozen || working || !experiment || !historyReady || !collectionSettled || prunableCandidateIds.length === 0}
                      onClick={() => openFromSettings(close, () => pruneUnkeptCandidates())}
                      className="mobile-touch flex w-full items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-45 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-red-500/50 dark:hover:bg-red-950/50 dark:hover:text-red-300">
                      <Trash2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('立即清理未保留项（{0}）', [prunableCandidateIds.length])}</span>
                    </button>
                  </div>}
                </div>
              </section>
              <section className="space-y-0.5 border-t border-gray-200/80 pt-2 dark:border-gray-800/80">
                <button type="button" className={menuRowClass} onClick={() => openFromSettings(close, openGenerationSetup)}>
                  <SlidersHorizontal className="text-gray-500 dark:text-gray-400" />
                  <span>{t('提示词与生成设置')}</span>
                  <ChevronRight className="ml-auto !h-3.5 !w-3.5 text-gray-400" />
                </button>
                <button type="button" className={menuRowClass} disabled={blocklistState !== 'ready'} onClick={() => openFromSettings(close, () => setArtistDialogOpen(true))}>
                  <Users className="text-gray-500 dark:text-gray-400" />
                  <span>{t('管理画师与偏好')}</span>
                  <ChevronRight className="ml-auto !h-3.5 !w-3.5 text-gray-400" />
                </button>
                <button type="button" className={menuRowClass} onClick={() => openFromSettings(close, () => setChainTarget(experimentId))}>
                  <Layers className="text-gray-500 dark:text-gray-400" />
                  <span>{t('从风格串提取')}</span>
                  <ChevronRight className="ml-auto !h-3.5 !w-3.5 text-gray-400" />
                </button>
              </section>
            </div>;
            }}
          </GenerationOptionsPopover>
          <MobileOverflowMenu items={[
            ...(!selecting ? [{ label: '批量选择候选', icon: <ListChecks />, disabled: frozen || !experiment || !visible.length, onClick: () => { setSelectedId(''); setSelecting(true); setSelectedIds(new Set()); } }] : []),
            { label: chainArtistSource ? `已选 ${chainArtistSource.chainIds.length} 串` : '从风格串提取', icon: <Layers />, disabled: frozen || working || libraryLoading, onClick: () => setChainTarget(experimentId) },
          ]} />
        </div>
    </WorkspaceToolbar>
    </WorkspaceChrome>
    <div className="flex min-h-0 min-w-0 flex-1">
      {!isMobile && (
        <aside
          aria-label={t('Roll 记录')}
          aria-hidden={!recordsExpanded || undefined}
          inert={!recordsExpanded || undefined}
          data-expanded={recordsExpanded ? 'true' : 'false'}
          onTransitionEnd={event => {
            if (event.target === event.currentTarget && event.propertyName === 'width') endSidebarTransition();
          }}
          className="workspace-fixed-pane workspace-category-navigation workspace-category-drawer appearance-panel hidden min-h-0 w-52 flex-none overflow-hidden border-r border-gray-200 dark:border-gray-800 md:flex md:flex-col"
        >
          <div className="workspace-category-drawer__inner flex h-full min-h-0 w-52 flex-col p-3">
            <RollRecordNavigation records={experiments} selectedId={experimentId} generatingRecordId={session ? experiments.find(item => rollSourceId(item.id) === session.scope)?.id : undefined} busy={frozen || preparing} loading={loading}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
              onSelect={id => setExperimentId(id)} onCreate={createRecord}
              onRename={(id, name) => renameRecord(id, name)} onDelete={deleteRecord} onDeleteMany={deleteRecords} onPurgeArchived={purgeArchived} />
          </div>
        </aside>
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
    {(loading || detailLoading) && !experiment ? <PageSpinner className="workspace-scroll-viewport overflow-y-auto" /> : !experiment ? <EmptyState className="workspace-scroll-viewport flex-1 overflow-y-auto p-6" icon={<Dice5 className="h-8 w-8" />} title={t('Roll 出你的画风')} hint={libraryLoading ? t('正在读取画师词库…') : libraryError || undefined} action={firstRoundAction} />
      : <div className={`aitag-split relative grid min-h-0 flex-1 grid-cols-1 ${!isMobile && selected ? 'lg:grid-cols-[minmax(0,1fr)_460px]' : ''}`}>
        <StyleRollGallery experiment={experiment} candidates={visible} images={images} favoriteIds={favoriteIds} bookmarkedIds={bookmarkedCandidateIds} onToggleBookmark={handleToggleCandidateBookmark} columns={rollColumns} preview={livePreview} positions={batchView?.positions} pendingBatchCount={pendingBatchCount} generationState={{ generatingId: generatingCandidateId, nextId: nextPendingId, running: Boolean(currentSession || generatingCandidateId), locked: working, paused: session?.state === 'paused', awaiting: Boolean(session?.awaiting), saving: session?.state === 'saving', stopping: Boolean(session?.progress?.stopping), status: activeStatus, liveTimerActive: isGeneratingLive, liveTimerResetKey, error: generationError && generationError.experimentId === experiment.id ? generationError : null }} onGenerate={id => { const candidate = experiment.candidates.find(item => item.id === id); if (candidate) void generate([candidate], experiment); }} onGeneratePending={() => generatePending(pending.map(candidate => candidate.id))} onResume={resume} onCancel={currentSession ? cancelSession : undefined} onApprove={approve} historyReady={historyReady} historyLoading={historyLoading} selectedId={selectedId} selectionFocusEnabled={selectionFocusEnabled} selecting={selecting} selectedIds={selectedIds} onSelect={id => { if (id) bookmarkTracker.recordExplicitAnchor(id); setSelectedId(id); }} onToggle={id => setSelectedIds(current => { const next = new Set(current); next.has(id) ? next.delete(id) : next.add(id); return next; })} onSave={id => saveCandidate(id)} onArchive={id => deleteCandidates([id])} busy={frozen} savingCandidateId={savingCandidateId} emptyState={(() => {
          const hasAnyCandidates = experiment.candidates.some(candidate => !candidate.archived);
          if (!hasAnyCandidates) return { title: t('还没有 Roll 候选'), action: firstRoundAction };
          const hasQuery = Boolean(query.trim());
          return { title: t('暂无匹配候选'), action: hasQuery && <ToolbarButton onClick={() => setQuery('')}>{t('清空搜索')}</ToolbarButton> };
        })()} scrollRef={scrollRef} onScroll={() => { selectionAnchor.onScroll(); rememberScroll(); bookmarkTracker.onScrollTrack(); }} notify={notify} />
        {!isMobile && selected && (
          <DetailSidePanel
            open
            title={t('候选 {0}', [experiment.candidates.indexOf(selected) + 1])}
            headerActions={detailActions}
            closeLabel="关闭候选详情"
            onClose={() => setSelectedId('')}
            onBack={() => setSelectedId('')}
          >
            {detail}
          </DetailSidePanel>
        )}
      </div>}
      </div>
    </div>
    {isMobile && <ImagePreviewPortal><MobileBottomSheet open={mobileRecordMenuOpen} title={t('Roll 列表')} onClose={() => setMobileRecordMenuOpen(false)}>
      <RollRecordNavigation records={experiments} selectedId={experimentId} generatingRecordId={session ? experiments.find(item => rollSourceId(item.id) === session.scope)?.id : undefined} mobile busy={frozen || preparing} loading={loading} className="flex min-h-0 flex-col"
        onSelect={id => { setExperimentId(id); setMobileRecordMenuOpen(false); }}
        onCreate={() => { setMobileRecordMenuOpen(false); createRecord(); }}
        onRename={(id, name) => renameRecord(id, name)} onDelete={deleteRecord} onDeleteMany={deleteRecords} onPurgeArchived={purgeArchived} />
    </MobileBottomSheet></ImagePreviewPortal>}
    {experiment && isMobile && <ImagePreviewPortal><MobileDetailView open={Boolean(selected)} title={t('候选 {0}', [experiment.candidates.findIndex(candidate => candidate.id === selectedId) + 1])} onClose={() => setSelectedId('')} actions={detailActions}>{detail}</MobileDetailView></ImagePreviewPortal>}
    {active && chainTarget !== null && chainTarget === experimentId && !setup && <StyleRollChainArtistDialog knownArtists={knownArtists} source={chainArtistSource} blocked={[...blocklist, ...excludedArtistTags]} onConfirm={source => { if (active && !frozen && !working && chainTarget === experimentId) setChainArtistSource(source); }} onClose={() => setChainTarget(null)} />}
    {setup && <StyleRollSetup key={setup.id} initial={setup} keyControl={rollKeyControl} enforceFreeStepLimit={enforceFreeStepLimit} forceEmptySeed={forceEmptySeed} onForceEmptySeedChange={onForceEmptySeedChange} forceFreeResolution={forceFreeResolution} onForceFreeResolutionChange={onForceFreeResolutionChange} onClose={() => setSetup(null)} onSave={async value => { const saved = await store(value); fillDraft(saved); if (experimentId !== saved.id) setExperimentId(saved.id); }} />}
    {artistDialogOpen && blocklistState === 'ready' && <StyleRollArtistDialog enforceFreeStepLimit={enforceFreeStepLimit} library={libraryEntries} loading={libraryLoading} libraryError={libraryError} pinned={pinnedArtists} onPinnedChange={setPinnedArtists} blocked={blocklist} onBlockedChange={updateBlocklist} excluded={excludedArtistTags} onExcludedChange={tags => setArtistOverrides(current => current.map(artist => ({ ...artist, excluded: tags.includes(artist.tag) })))} rules={roundRules} onClose={() => setArtistDialogOpen(false)} />}
    {lightbox && <ImageLightbox src={lightbox.imageUrl} generationData={lightbox} favorite={{ imageUrl: lightbox.imageUrl, sourceType: 'history', sourceId: lightbox.id }} notify={notify} onClose={() => setLightbox(null)}>
      {formatGenerationDuration(readGenerationDurationMs(lightbox)) && <div data-image-preview-footer className="pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 rounded bg-black/60 px-3 py-1.5 text-xs tabular-nums text-white">{new Date(lightbox.createdAt).toLocaleString(getLanguage())} · {formatGenerationDuration(readGenerationDurationMs(lightbox))}</div>}
    </ImageLightbox>}
  </div>;
};

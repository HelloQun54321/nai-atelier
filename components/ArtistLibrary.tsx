/**
 * [INPUT]: 读取画师目录、分组与样张索引。
 * [OUTPUT]: 渲染画师筛选结果并预取可见样张。
 * [POS]: 工作区画师库，按筛选条件缓存列表。
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { drawLibraryIndices } from '../services/libraryRandom';
import { useGalleryFrostedCaption } from '../services/appearancePreferences';
import { clearArtistPreference, collectionSnapshot, ensureCollection, subscribeCollection } from '../services/collectionFavorites';
import { localHistory } from '../services/localHistory';
import { loadRollBlocklist, ROLL_BLOCKLIST_CHANGED, saveRollBlocklist } from '../services/styleRollApi';
import { normalizeRollArtistKey } from '../services/styleRollSeed';
import { artistUsageCount, compareArtistUsage, getArtistUsage, isArtistUsageSort, matchesArtistUsage, type ArtistBrowseSort, type ArtistUsageFilter, type ArtistUsageIndex } from '../services/artistUsage';
import { t, useLanguage, getLanguage } from '../services/i18n';
import { PressRevealSurface } from './PressRevealSurface';
import { useImageRatios } from './useImageRatios';
import { appearanceScrollBehavior } from '../services/appearancePreferences';

import React, { useContext, useDeferredValue, useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { compareLibraryTags, matchesArtistSearch, parseArtistSearchTerms } from '../services/tagLibrary';
import { IMPORT_SESSION_KEY } from '../services/metadataService';
import { TagSelectionBar } from './TagSelectionBar';
import { ArtistDictionaryEntry, ArtistDictionarySort, getArtistDictionaryPage } from '../services/tagDictionary';
import { mobileGalleryClassName, mobileGalleryStyle, useMobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { ShortestColumnMasonry, useMasonryColumnCount } from './ShortestColumnMasonry';
import { Check, Dice5, Heart, LoaderCircle, Settings2 } from 'lucide-react';
import { InlineSpinner, PageSpinner, SegmentedControl, ToolbarButton, ToolbarSearch, WorkspacePageState, WorkspaceChrome, WorkspaceToolbar } from './DesignSystem';
import { MobileOverflowMenu } from './MobileUI';
import { FilterPanelFooter, FilterToggleButton, TOOLBAR_FIELD_CLASS, TOOLBAR_LABEL_CLASS, ToolbarPopover } from './ToolbarPopover';
import { ToolbarCountBadge } from './ToolbarCountBadge';
import { useArtistSampleActions, ArtistSampleGenerationStatus } from './useArtistSampleActions';
import { indexArtistSampleGallery } from '../services/artistSampleGallery';
import { ArtistSampleCover } from './ArtistSampleCover';
import { ARTIST_SAMPLES_CHANGED, getArtistSampleCatalog, getArtistSampleDictionary, getArtistSampleStatus, mergeArtistSampleDictionary, isArtistOwnSampleForPack, isArtistSampleSourceForPack, normalizeArtistSampleTag, type ArtistOwnSample, type ArtistSampleCatalog, type ArtistSamplePack, type ArtistSampleRemoval, type ArtistSampleStatus } from '../services/artistSamples';
import { getArtistSampleData, validateArtistSampleTemplate, type ArtistSampleData } from '../services/artistSampleDrafts';
import { ImageActivityContext } from './SmartImage';
import { useGallerySelectionAnchor } from './useGallerySelectionAnchor';
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import { useGalleryLoadMore } from './useGalleryLoadMore';

import { artistSampleGenerationBusy, artistSampleGenerationRevision, getArtistSampleGeneration, getGeneratedArtistSamples, type ArtistSampleGeneration, subscribeArtistSampleGeneration } from '../services/artistSampleGeneration';
import { useCatalogGroupBrowser } from './CatalogGroups';

interface CartItem {
    name: string;
}

interface ArtistLibraryProps {
    selectionFocusEnabled?: boolean;
    enforceFreeStepLimit?: boolean;
    notify: (msg: string, type?: 'success' | 'error') => void;
    onNavigateToPlayground?: () => void;
    onOpenRoll?: (tags: string[]) => void;
    /** 从 Roll 详情跳转时带入画师名，复用现有搜索。 */
    initialSearch?: { query: string; token: number } | null;
}

type ArtistGachaMode = 'mixed' | 'uniform' | 'popular';
type ArtistStatusFilter = 'all' | 'blocked';
type ArtistStatusLoad = 'loading' | 'ready' | 'error';
type ArtistLibrarySort = ArtistBrowseSort;
type ArtistUsageState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; index: ArtistUsageIndex };
const dictionarySort = (sort: ArtistLibrarySort): ArtistDictionarySort => isArtistUsageSort(sort) ? 'popular' : sort;
const SAMPLE_PACKS = ['v45', 'v5'] as const;

const ONLY_SAMPLES_KEY = 'nai_artist_only_samples';
const EXCLUDE_FAVORITES_KEY = 'nai_artist_gacha_exclude_favorites';
const EXCLUDE_BLOCKED_KEY = 'nai_artist_gacha_exclude_blocked';
const readOnlySamples = () => localStorage.getItem(ONLY_SAMPLES_KEY) !== 'false';

const getArtistItemKey = (artist: ArtistDictionaryEntry) => artist.name;
const EMPTY_OWN_SAMPLES: ArtistOwnSample[] = [];

/** 画师卡片（React.memo）：稳定回调与常量空数组，让内层 ArtistSampleCover 真正命中 memo。 */
const ArtistCard = React.memo(function ArtistCard({
  artist,
  effectivePack,
  isSelected,
  dimmed,
  measuredRatio,
  preferred,
  blocked,
  blockPending,
  busy,
  generation,
  revision,
  hasPackSample,
  packTag,
  sampleStatusText,
  ownSamples,
  removedSamples,
  masonry,
  dragEnabled,
  chainUsage,
  imageUsage,
  usageLoading,
  hasUsageIndex,
  notify,
  onToggleCart,
  onPackChange,
  onBlock,
  onDeleteSample,
  onSupplement,
  onImageLoad,
  onManageGeneration,
  onDragStart,
  onDragEnd,
}: {
  artist: ArtistDictionaryEntry;
  effectivePack: ArtistSamplePack;
  isSelected: boolean;
  dimmed: boolean;
  measuredRatio?: number;
  preferred: boolean;
  blocked: boolean;
  blockPending: boolean;
  busy: boolean;
  generation?: ArtistSampleGeneration;
  revision: string;
  hasPackSample: boolean;
  packTag?: string;
  sampleStatusText?: string;
  ownSamples: ArtistOwnSample[];
  removedSamples?: ArtistSampleRemoval[];
  masonry: boolean;
  dragEnabled: boolean;
  chainUsage: number;
  imageUsage: number;
  usageLoading: boolean;
  hasUsageIndex: boolean;
  notify: (msg: string, type?: 'success' | 'error') => void;
  onToggleCart: (name: string) => void;
  onPackChange: (name: string, pack: ArtistSamplePack) => void;
  onBlock: (name: string) => Promise<void>;
  onDeleteSample: (removal: ArtistSampleRemoval) => Promise<void>;
  onSupplement: (tag: string, pack: ArtistSamplePack, regenerate?: boolean) => void;
  onImageLoad: (ratioKey: string, width: number, height: number) => void;
  onManageGeneration: (tag: string, pack: ArtistSamplePack, action: 'approve' | 'resume') => Promise<void>;
  onDragStart: (event: React.DragEvent<HTMLElement>, key: string) => void;
  onDragEnd: () => void;
}) {
  const ratioKey = `${effectivePack}:${artist.name}`;
  const handleBlock = useCallback(() => onBlock(artist.name), [onBlock, artist.name]);
  const handlePackChange = useCallback((pack: ArtistSamplePack) => onPackChange(artist.name, pack), [onPackChange, artist.name]);
  const handleSupplement = useCallback(() => onSupplement(artist.name, effectivePack), [onSupplement, artist.name, effectivePack]);
  const handleGenerate = useCallback(() => onSupplement(artist.name, effectivePack, true), [onSupplement, artist.name, effectivePack]);
  const handleImageLoad = useCallback((width: number, height: number) => onImageLoad(ratioKey, width, height), [onImageLoad, ratioKey]);
  const usageLabel = hasUsageIndex
    ? t('收录 {0} 串 · 生成 {1} 张', [chainUsage, imageUsage])
    : t('收录 — 串 · 生成 — 张');

  return (
    <PressRevealSurface
      draggable={dragEnabled}
      onDragStart={event => onDragStart(event, 'artist:' + artist.name)}
      onDragEnd={onDragEnd}
      pressResetKey={effectivePack}
      data-gallery-work-id={artist.name}
      data-safe-mode-work="true"
      role="button"
      aria-label={t('选择画师：{0}', [artist.name])}
      aria-pressed={isSelected}
      tabIndex={0}
      className={`appearance-group mobile-gallery-item gallery-image-card gallery-card-visual group relative flex-col bg-white dark:bg-gray-800 rounded-lg overflow-hidden border transition-[filter,box-shadow,border-color] duration-150 cursor-pointer ${dimmed ? 'brightness-[.7]' : ''} ${isSelected ? 'border-indigo-500 ring-2 ring-indigo-500' : 'border-gray-200 dark:border-gray-700 hover:border-indigo-500'}`}
      onClick={() => onToggleCart(artist.name)}
      onKeyDown={event => {
        if (event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        onToggleCart(artist.name);
      }}
    >
      <div className="appearance-media mobile-gallery-frame md:aspect-[2/3] relative overflow-hidden bg-gray-200 dark:bg-gray-900" style={{ '--mobile-image-ratio': measuredRatio ? `${Math.round(measuredRatio * 1000)} / 1000` : '2 / 3' } as React.CSSProperties}>
        <ArtistSampleCover
          generation={generation}
          pending={busy}
          preferred={preferred}
          blocked={blocked}
          blockPending={blockPending}
          onBlock={handleBlock}
          tag={artist.name}
          pack={effectivePack}
          onPackChange={handlePackChange}
          revision={revision}
          hasPackSample={hasPackSample}
          packTag={packTag}
          sampleStatusText={sampleStatusText}
          ownSamples={ownSamples}
          removedSamples={removedSamples}
          onDelete={onDeleteSample}
          alt={artist.chinese || artist.name}
          onSupplement={handleSupplement}
          onGenerate={handleGenerate}
          imageClassName={masonry ? 'h-full w-full object-contain' : undefined}
          notify={notify}
          onImageLoad={handleImageLoad}
        />
        {isSelected && (
          <div className="absolute inset-0 border-4 border-indigo-500/80 pointer-events-none" />
        )}
      </div>
      <div className="gallery-card-caption p-2 md:p-3 bg-white dark:bg-gray-800 text-center border-t border-gray-100 dark:border-gray-700">
        <div data-safe-mode-title="true" title={artist.name} className={`text-xs md:text-sm font-bold truncate ${isSelected ? 'text-indigo-600' : 'text-gray-700 dark:text-gray-300'}`}>{isSelected && <Check aria-hidden="true" className="mr-1 inline h-3 w-3" strokeWidth={4} />}{artist.name}</div>
        {artist.chinese && <div data-safe-mode-title="true" className="mt-0.5 truncate text-micro text-gray-400" title={artist.chinese}>{artist.chinese}</div>}
        {artist.postCountKnown !== false && Number.isFinite(artist.postCount) && <div className="gallery-card-meta mt-0.5 text-micro font-mono text-gray-500" title={t('Danbooru 关联作品数')}>{t('作品 {0}', [artist.postCount.toLocaleString(getLanguage())])}</div>}
        <div className="gallery-card-meta mt-0.5 truncate text-micro tabular-nums text-gray-500" title={hasUsageIndex ? usageLabel : usageLoading ? t('正在统计画师使用…') : undefined}>
          {usageLabel}
        </div>
      </div>
      <ArtistSampleGenerationStatus tag={artist.name} pack={effectivePack} generation={generation} busy={busy} hasOwnSamples={ownSamples.length > 0} supplementSample={onSupplement} manageGeneration={onManageGeneration} />
    </PressRevealSurface>
  );
});

export const ArtistLibrary: React.FC<ArtistLibraryProps> = ({ notify, onNavigateToPlayground, onOpenRoll, initialSearch, selectionFocusEnabled = true, enforceFreeStepLimit = true }) => {
  useLanguage();
    useSyncExternalStore(subscribeArtistSampleGeneration, artistSampleGenerationRevision);
    const [samplePack, setSamplePack] = useState<ArtistSamplePack>(() => localStorage.getItem('nai_artist_sample_pack') === 'v5' ? 'v5' : 'v45');
  // 手机：画师库设置收进「更多」，用受控开关打开同一个面板。
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
    const [cardPacks, setCardPacks] = useState<Partial<Record<string, ArtistSamplePack>>>({});
    const [blockedArtists, setBlockedArtists] = useState<string[]>([]);
    const blockedChangesRef = useRef({ revision: 0, tags: [] as string[] });
    const [blockedStatus, setBlockedStatus] = useState<ArtistStatusLoad>('loading');
    const [blockedRetry, setBlockedRetry] = useState(0);
    const [blockSaving, setBlockSaving] = useState(false);
    const blockSavingRef = useRef(false);
    const blockedKeys = useMemo(() => new Set(blockedArtists.map(normalizeRollArtistKey)), [blockedArtists]);
    const toggleBlockedArtist = async (tag: string) => {
        if (blockSavingRef.current) return;
        blockSavingRef.current = true; setBlockSaving(true);
        try {
            const current = await loadRollBlocklist(), key = normalizeRollArtistKey(tag);
            const blocked = current.some(value => normalizeRollArtistKey(value) === key);
            const next = blocked ? current.filter(value => normalizeRollArtistKey(value) !== key) : [...current, tag];
            setBlockedArtists(await saveRollBlocklist(next));
            // 屏蔽即取代偏好：先落地屏蔽名单，再取消这条收藏；取消屏蔽不反向恢复收藏。
            if (!blocked) await clearArtistPreference(tag).catch(() => { /* 收藏取消失败不撤销已生效的屏蔽，界面会如实显示爱心状态。 */ });
            // 图标本身不随状态变色，写入结果必须用一句话讲清楚，否则同一下点击既可能是“屏蔽”也可能是“取消屏蔽”。
            notify(t(blocked ? '已取消屏蔽画师：{0}' : '已屏蔽画师：{0}', [tag]), 'success');
        } finally { blockSavingRef.current = false; setBlockSaving(false); }
    };
    const [onlySamples, setOnlySamples] = useState(readOnlySamples);
    const updateOnlySamples = (value: boolean) => { setOnlySamples(value); try { localStorage.setItem(ONLY_SAMPLES_KEY, String(value)); } catch { /* 存储不可用时仍保留本次选择。 */ } };
    const [sampleStatus, setSampleStatus] = useState<ArtistSampleStatus | null>(null);
    const [sampleCatalogs, setSampleCatalogs] = useState<Partial<Record<ArtistSamplePack, ArtistSampleCatalog>>>({});
    const [catalogErrors, setCatalogErrors] = useState<Partial<Record<ArtistSamplePack, string>>>({});
    const [sampleData, setSampleData] = useState<ArtistSampleData>({ templates: {}, samples: [] });
    const [sampleDictionary, setSampleDictionary] = useState<ArtistDictionaryEntry[]>([]);
    const [sampleLoading, setSampleLoading] = useState(true);
    const [sampleError, setSampleError] = useState('');
    const [sampleRefresh, setSampleRefresh] = useState(0);
    const [sampleLimit, setSampleLimit] = useState(100);
    const getSampleStatusText = (pack: ArtistSamplePack) => {
      const currentPackStatus = sampleStatus?.packs.find(item => item.id === pack);
      const download = currentPackStatus?.download;
      const downloadPercent = download && download.totalBytes > 0 ? Math.min(100, Math.round(download.receivedBytes / download.totalBytes * 100)) : 0;
      return sampleError || catalogErrors[pack] || (sampleLoading && (!currentPackStatus || (currentPackStatus.phase === 'ready' && isArtistSampleSourceForPack(pack, currentPackStatus) && !sampleCatalogs[pack])) ? t('正在读取样张…')
        : download?.stage === 'downloading' ? t('图包下载中：{0}%', [downloadPercent])
        : download?.stage === 'verifying' ? t('正在校验图包…')
        : download?.stage === 'paused' ? t('图包下载已暂停：{0}%', [downloadPercent])
        : download?.stage === 'error' ? `${t('图包下载失败')}${download.error ? `：${download.error}` : ''}`
        : currentPackStatus?.phase === 'indexing' ? t('样张索引中：{0}%', [Math.round(currentPackStatus.progress)])
        : currentPackStatus?.phase === 'error' ? currentPackStatus.error || t('样张索引异常')
        : currentPackStatus?.phase === 'ready' && !isArtistSampleSourceForPack(pack, currentPackStatus) ? t('当前图包未确认为 V5 Full，原文件已保留')
        : currentPackStatus?.phase === 'ready' ? t('已读取 {0} 个样张 Tag', [currentPackStatus.count])
        : t('该模型尚未配置样张图包'));
    };
    const currentPackStatus = sampleStatus?.packs.find(pack => pack.id === samplePack);
    const download = currentPackStatus?.download;
    const sampleStatusText = getSampleStatusText(samplePack);
    const currentSampleError = sampleError || catalogErrors[samplePack];
    const generatedSamples = getGeneratedArtistSamples();
    const hasLegacyV5Samples = [...sampleData.samples, ...generatedSamples].some(sample => sample.pack === 'v5' && sample.params?.model?.startsWith('nai-diffusion-5-curated'));
    const libraryDictionary = useMemo(() => mergeArtistSampleDictionary(sampleDictionary, SAMPLE_PACKS.flatMap(pack => sampleCatalogs[pack]?.tags || [])), [sampleDictionary, sampleCatalogs]);
    const packOnlyArtists = useMemo(() => {
        const names = new Set(sampleDictionary.map(entry => entry.name));
        return libraryDictionary.filter(entry => !names.has(entry.name));
    }, [sampleDictionary, libraryDictionary]);
    const samplesByPack = useMemo(() => indexArtistSampleGallery(libraryDictionary, sampleData, sampleCatalogs, generatedSamples), [sampleData, libraryDictionary, sampleCatalogs, generatedSamples]);
    const sampledArtists = useMemo(() => [...new Map([...samplesByPack[samplePack].packed, ...samplesByPack[samplePack].ownArtists].map(entry => [entry.name, entry])).values()], [samplesByPack, samplePack]);
    const imageDisplay = useMobileImageDisplayPreferences('artists');
    // 瀑布流（masonry 布局时）：封面按真实宽高比完整显示，最短列分配互相补齐。
    const [artistRatios, updateImageRatio] = useImageRatios('artist');
    const frostedCaption = useGalleryFrostedCaption();
    const artistRatiosRef = useRef(artistRatios);
    artistRatiosRef.current = artistRatios;
    const cardPacksRef = useRef(cardPacks);
    cardPacksRef.current = cardPacks;
    const estimateArtistCardHeight = React.useCallback((artist: ArtistDictionaryEntry, columnWidth: number) => {
      const ratio = artistRatiosRef.current[`${cardPacksRef.current[artist.name] || samplePack}:${artist.name}`] || 2 / 3;
      const imageHeight = Math.max(1, columnWidth) / Math.max(0.1, ratio);
      return imageHeight + (frostedCaption ? 2 : 92);
    }, [frostedCaption, samplePack]);
    const ownSamplesByPack = useMemo(() => {
      const result: Record<ArtistSamplePack, Map<string, ArtistOwnSample[]>> = { v45: new Map(), v5: new Map() };
      for (const pack of SAMPLE_PACKS) {
        const samples = samplesByPack[pack];
        const byName = new Map<string, ArtistOwnSample[]>();
        for (const sample of samples.own) {
          const direct = byName.get(sample.tag) || [];
          direct.push(sample);
          byName.set(sample.tag, direct);
        }
        result[pack] = byName;
      }
      return result;
    }, [samplesByPack]);
    const artistCardActionsRef = useRef<{
      toggleCart: (name: string) => void;
      packChange: (name: string, pack: ArtistSamplePack) => void;
      block: (name: string) => Promise<void>;
      dragProps: (key: string) => React.HTMLAttributes<HTMLElement>;
    }>({
      toggleCart: () => {},
      packChange: () => {},
      block: async () => {},
      dragProps: () => ({}),
    });
    const handleArtistToggleCart = useCallback((name: string) => artistCardActionsRef.current.toggleCart(name), []);
    const handleArtistPackChange = useCallback((name: string, pack: ArtistSamplePack) => artistCardActionsRef.current.packChange(name, pack), []);
    const handleArtistBlock = useCallback((name: string) => artistCardActionsRef.current.block(name), []);
    const handleArtistDragStart = useCallback((event: React.DragEvent<HTMLElement>, key: string) => {
      artistCardActionsRef.current.dragProps(key).onDragStart?.(event);
    }, []);
    const handleArtistDragEnd = useCallback(() => {
      artistCardActionsRef.current.dragProps('').onDragEnd?.({} as React.DragEvent<HTMLElement>);
    }, []);
    const renderArtistCard = (artist: ArtistDictionaryEntry) => {
      const isSelected = cartNames.has(artist.name);
      const effectivePack = cardPacks[artist.name] || samplePack;
      const samples = samplesByPack[effectivePack];
      const ownSamples = samples.ownNames.has(artist.name)
        ? (ownSamplesByPack[effectivePack].get(artist.name) ?? samples.own.filter(sample => sample.tag === artist.name || (!samples.ownTags.has(artist.name) && normalizeArtistSampleTag(sample.tag) === normalizeArtistSampleTag(artist.name))))
        : EMPTY_OWN_SAMPLES;
      const ratioKey = `${effectivePack}:${artist.name}`;
      const generation = getArtistSampleGeneration(artist.name, effectivePack);
      const busy = artistSampleGenerationBusy(generation) || requestingTarget === ratioKey;
      const normalizedKey = normalizeRollArtistKey(artist.name);
      const dragEnabled = Boolean(groups.cardDragProps('artist:' + artist.name).draggable);

      return (
        <ArtistCard
          key={artist.name}
          artist={artist}
          effectivePack={effectivePack}
          isSelected={isSelected}
          dimmed={selectionFocusEnabled && cartNames.size > 0 && !isSelected}
          measuredRatio={artistRatios[ratioKey]}
          preferred={favoriteKeys.has(normalizedKey)}
          blocked={blockedKeys.has(normalizedKey)}
          blockPending={blockSaving}
          busy={busy}
          generation={generation}
          revision={sampleCatalogs[effectivePack]?.revision || ''}
          hasPackSample={samples.packedNames.has(artist.name)}
          packTag={samples.packTagNames.has(artist.name) ? artist.name : samples.normalizedPackTags.get(normalizeArtistSampleTag(artist.name))}
          sampleStatusText={onlySamples && !sampleCatalogs[effectivePack] ? getSampleStatusText(effectivePack) : undefined}
          ownSamples={ownSamples}
          removedSamples={sampleData.removedSamples}
          masonry={imageDisplay.layout === 'masonry'}
          dragEnabled={dragEnabled}
          chainUsage={usageIndex ? artistUsageCount(artist.name, usageIndex, 'chains') : 0}
          imageUsage={usageIndex ? artistUsageCount(artist.name, usageIndex, 'images') : 0}
          usageLoading={usageState.status === 'loading'}
          hasUsageIndex={Boolean(usageIndex)}
          notify={notify}
          onToggleCart={handleArtistToggleCart}
          onPackChange={handleArtistPackChange}
          onBlock={handleArtistBlock}
          onDeleteSample={removeSample}
          onSupplement={supplementSample}
          onImageLoad={updateImageRatio}
          onManageGeneration={manageGeneration}
          onDragStart={handleArtistDragStart}
          onDragEnd={handleArtistDragEnd}
        />
      );
    };

    const [searchTerm, setSearchTerm] = useState('');
    const deferredSearchTerm = useDeferredValue(searchTerm);
    const searchTerms = useMemo(() => parseArtistSearchTerms(deferredSearchTerm), [deferredSearchTerm]);
    const hasSearch = searchTerms.length > 0;
    const [cart, setCart] = useState<CartItem[]>([]);
    const cartNames = useMemo(() => new Set(cart.map(item => item.name)), [cart]);
    const [favorites, setFavorites] = useState<Set<string>>(new Set());
    const [preferredStatus, setPreferredStatus] = useState<ArtistStatusLoad>('loading');
    const [preferredRetry, setPreferredRetry] = useState(0);
    const favoriteKeys = useMemo(() => new Set([...favorites].map(normalizeRollArtistKey)), [favorites]);
    const [statusFilter, setStatusFilter] = useState<ArtistStatusFilter>('all');
    const [favOnly, setFavOnly] = useState(false);
    const statusBrowse = statusFilter !== 'all';
    const catalogKeys = useMemo(() => sampleLoading || sampleError || Object.values(catalogErrors).some(Boolean)
        ? undefined : [...new Set(libraryDictionary.map(entry => 'artist:' + entry.name))], [sampleLoading, sampleError, catalogErrors, libraryDictionary]);
    const groups = useCatalogGroupBrowser('artist', cart.map(item => 'artist:' + item.name), notify, 'artist', catalogKeys, {
        navigationHeader: <label className="mb-3 block text-xs font-semibold text-gray-500 dark:text-gray-400">{t('画师范围')}
            <select aria-label={t('画师范围')} value={statusFilter} onChange={event => changeStatus(event.target.value as ArtistStatusFilter)} className={`${TOOLBAR_FIELD_CLASS} mt-1 w-full`}>
                <option value="all">{t('全部画师')}</option><option value="blocked">{t('已屏蔽')}</option>
            </select>
        </label>,
        activeFilterLabel: statusBrowse ? t('已屏蔽') : undefined,
    });
    const favoriteBrowse = favOnly;
    const groupBrowse = groups.activeGroup !== '*';
    const matchesFavoriteArtist = useCallback((name: string) => !favoriteBrowse || favoriteKeys.has(normalizeRollArtistKey(name)), [favoriteBrowse, favoriteKeys]);
    const gachaPool = useMemo(() => sampledArtists.filter(entry => (!groupBrowse || groups.ready && !groups.error && groups.matches('artist:' + entry.name)) && matchesFavoriteArtist(entry.name))
        .sort((left, right) => compareLibraryTags(left, right, 'popular')), [sampledArtists, groupBrowse, groups.ready, groups.error, groups.matches, matchesFavoriteArtist]);
    const [focusedName, setFocusedName] = useState<string | null>(null);
    const favoriteStatusPending = favoriteBrowse && preferredStatus !== 'ready';
    const statusLoad = favoriteStatusPending ? preferredStatus : blockedStatus;
    const statusReady = (!favoriteBrowse || preferredStatus === 'ready') && (!statusBrowse || blockedStatus === 'ready');
    const matchesStatus = useCallback((name: string) => statusFilter === 'all' || blockedKeys.has(normalizeRollArtistKey(name)), [statusFilter, blockedKeys]);
    const [usePrefix, setUsePrefix] = useState(true);
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const agentRootRef = useRef<HTMLDivElement>(null);
    const active = useContext(ImageActivityContext);
    const { requesting, requestingTarget, removeSample, supplementSample, manageGeneration, setSampleSettings, settingsDialog } = useArtistSampleActions({ active, data: sampleData, setData: setSampleData, notify, enforceFreeStepLimit });
    const activeRef = useRef(active); activeRef.current = active;
    useEffect(() => { activeRef.current = active; return () => { activeRef.current = false; }; }, [active]);
    const [usageState, setUsageState] = useState<ArtistUsageState>({ status: 'loading' });
    const usageIndexRef = useRef<ArtistUsageIndex | null>(null);
    const usageIndex = usageState.status === 'ready' ? usageState.index : usageIndexRef.current;
    const [usageRetry, setUsageRetry] = useState(0);
    useEffect(() => {
        if (!active) return;
        const controller = new AbortController();
        let current = true;
        setUsageState({ status: 'loading' });
        void getArtistUsage(controller.signal).then(index => {
            if (current) { usageIndexRef.current = index; setUsageState({ status: 'ready', index }); }
        }).catch(() => {
            if (current && !controller.signal.aborted) setUsageState({ status: 'error' });
        });
        return () => { current = false; controller.abort(); };
    }, [active, usageRetry]);
    useEffect(() => active ? localHistory.subscribe(() => setUsageRetry(current => current + 1)) : undefined, [active]);
    useEffect(() => {
        let cancelled = false;
        const changed = (event: Event) => {
            const tags = (event as CustomEvent<string[]>).detail;
            blockedChangesRef.current = { revision: blockedChangesRef.current.revision + 1, tags };
            cancelled = true; setBlockedArtists(tags); setBlockedStatus('ready');
        };
        window.addEventListener(ROLL_BLOCKLIST_CHANGED, changed);
        if (active) {
            setBlockedStatus('loading');
            void loadRollBlocklist().then(tags => { if (!cancelled) { setBlockedArtists(tags); setBlockedStatus('ready'); } }).catch(error => { if (!cancelled) { setBlockedStatus('error'); notify(error.message, 'error'); } });
        }
        return () => { cancelled = true; window.removeEventListener(ROLL_BLOCKLIST_CHANGED, changed); };
    }, [active, notify, blockedRetry]);
    const librarySettingsRef = useRef<HTMLDivElement>(null);
    const openTemplateSettings = (pack: ArtistSamplePack, close: () => void) => {
        // 手机面板先退回其历史层，再开配置，避免返回事件把新窗口一起关闭。
        const returned = window.history.state?.__naiMobileLayer?.startsWith('sheet-')
            ? new Promise<void>(resolve => window.addEventListener('popstate', () => resolve(), { once: true })) : null;
        flushSync(close);
        const open = () => {
            if (!activeRef.current) return;
            librarySettingsRef.current?.querySelector<HTMLButtonElement>('button[aria-haspopup]')?.focus({ preventScroll: true });
            setSampleSettings({ pack, generateAfterSave: false });
        };
        if (returned) void returned.then(open); else open();
    };
    const openSampleSettings = () => window.dispatchEvent(new CustomEvent('nai-open-global-settings', { detail: { section: 'resources' } }));
    useEffect(() => {
        const changed = () => setSampleRefresh(current => current + 1);
        window.addEventListener(ARTIST_SAMPLES_CHANGED, changed);
        return () => window.removeEventListener(ARTIST_SAMPLES_CHANGED, changed);
    }, []);
    useEffect(() => {
        if (!active) return;
        let cancelled = false;
        setSampleLoading(true); setSampleError(''); setCatalogErrors({});
        void Promise.all([getArtistSampleStatus(), getArtistSampleData(), getArtistSampleDictionary()]).then(async ([status, data, dictionary]) => {
            if (cancelled) return;
            setSampleStatus(status); setSampleData(current => ({ ...data, removedSamples: [...new Map([...(current.removedSamples || []), ...(data.removedSamples || [])].map(removal => [JSON.stringify(removal), removal])).values()] })); setSampleDictionary(dictionary);
            // 当前包尚未配置、也没有任何自建样张时先展示完整目录；下载／索引进行中仍保留样张视图和真实进度。
            if (localStorage.getItem(ONLY_SAMPLES_KEY) === null && !data.samples.some(sample => sample.pack === 'v45' || isArtistOwnSampleForPack(sample)) && status.packs.every(pack => (pack.phase === 'unconfigured' || !isArtistSampleSourceForPack(pack.id, pack)) && (!pack.download || pack.download.stage === 'missing'))) setOnlySamples(false);
            // 新状态确认失效时立即清掉旧目录；两包独立就绪，不让另一包失败阻塞当前卡片。
            setSampleCatalogs(previous => Object.fromEntries(Object.entries(previous).filter(([id, catalog]) => status.packs.some(pack => pack.id === id && pack.phase === 'ready' && pack.revision === catalog.revision && isArtistSampleSourceForPack(pack.id, pack) && isArtistSampleSourceForPack(pack.id, catalog)))));
            await Promise.all(SAMPLE_PACKS.map(async pack => {
                const packStatus = status.packs.find(item => item.id === pack);
                if (packStatus?.phase !== 'ready' || !isArtistSampleSourceForPack(pack, packStatus)) return;
                try {
                    const catalog = await getArtistSampleCatalog(pack);
                    if (!isArtistSampleSourceForPack(pack, catalog)) throw new Error(t('当前图包未确认为 V5 Full，原文件已保留'));
                    if (!cancelled) setSampleCatalogs(previous => ({ ...previous, [pack]: catalog }));
                } catch (error) {
                    if (cancelled) return;
                    setSampleCatalogs(previous => { const next = { ...previous }; delete next[pack]; return next; });
                    setCatalogErrors(previous => ({ ...previous, [pack]: error instanceof Error ? error.message : t('样张读取失败') }));
                }
            }));
        }).catch(error => { if (!cancelled) setSampleError(error instanceof Error ? error.message : t('样张读取失败')); })
            .finally(() => { if (!cancelled) setSampleLoading(false); });
        return () => { cancelled = true; };
    }, [active, sampleRefresh]);
    useEffect(() => {
        if (!active || !sampleStatus?.packs.some(pack => pack.phase === 'indexing' || ['downloading', 'verifying'].includes(pack.download?.stage || ''))) return;
        const timer = window.setInterval(() => setSampleRefresh(current => current + 1), 2000);
        return () => window.clearInterval(timer);
    }, [active, sampleStatus]);
    const selectionAnchor = useGallerySelectionAnchor(scrollContainerRef, scrollContainerRef, cart.some(item => item.name === focusedName) ? focusedName : null, active, selectionFocusEnabled);
    const [loadedCatalogArtists, setLoadedCatalogArtists] = useState<ArtistDictionaryEntry[]>([]);
    const [catalogSearchResults, setCatalogSearchResults] = useState<ArtistDictionaryEntry[]>([]);
    const [artistCatalogCount, setArtistCatalogCount] = useState(0);
    const [catalogPageLoading, setCatalogPageLoading] = useState(true);
    const [catalogSearchLoading, setCatalogSearchLoading] = useState(false);
    const [catalogPageReady, setCatalogPageReady] = useState(false);
    const [isLoadingMoreCatalog, setIsLoadingMoreCatalog] = useState(false);
    const [hasMoreCatalog, setHasMoreCatalog] = useState(false);
    const [catalogError, setCatalogError] = useState('');
    const [catalogRetry, setCatalogRetry] = useState(0);
    const [searchError, setSearchError] = useState('');
    const [searchRetry, setSearchRetry] = useState(0);
    const [loadMoreError, setLoadMoreError] = useState('');
    const [artistSort, setArtistSort] = useState<ArtistLibrarySort>(() => {
        const saved = localStorage.getItem('nai_artist_sort');
        return saved === 'least' || saved === 'name-asc' || saved === 'name-desc' || isArtistUsageSort(saved || '') ? saved as ArtistLibrarySort : 'popular';
    });
    const [chainUsageFilter, setChainUsageFilter] = useState<ArtistUsageFilter>('all');
    const [imageUsageFilter, setImageUsageFilter] = useState<ArtistUsageFilter>('all');
    const serverArtistSort = dictionarySort(artistSort);
    const statsSortReady = usageState.status === 'ready' && libraryDictionary.length > 0;
    const usageFiltersActive = chainUsageFilter !== 'all' || imageUsageFilter !== 'all';
    const localUsageBrowse = isArtistUsageSort(artistSort) || usageFiltersActive;
    const localCatalogBrowse = localUsageBrowse || groupBrowse || statusBrowse || favoriteBrowse;
    const isCatalogLoading = !onlySamples && !localCatalogBrowse && (hasSearch ? catalogSearchLoading : catalogPageLoading);
    const resultKey = JSON.stringify([deferredSearchTerm, onlySamples, statusFilter, favOnly, artistSort, chainUsageFilter, imageUsageFilter, samplePack, groups.activeGroup]);
    const onScrollRestore = useKeepAliveScrollRestore(scrollContainerRef, 'library', { skipRestore: selectionAnchor.hasAnchor, resetKey: resultKey, onReset: selectionAnchor.clearAnchor });
    const catalogSearchRequestRef = useRef(0);
    const catalogSentinelRef = useRef<HTMLDivElement>(null);
    const nextCatalogPageRef = useRef(0);
    const catalogPageCountRef = useRef(0);
    const catalogPageLoadingRef = useRef(false);
    const catalogLoadGenerationRef = useRef(0);
    const artistSortRef = useRef<ArtistDictionarySort>(serverArtistSort);

    // 抽卡偏好
    const [gachaCount, setGachaCount] = useState<6 | 12 | 24>(() => {
        const saved = Number(localStorage.getItem('nai_artist_gacha_count'));
        return saved === 6 || saved === 24 ? saved : 12;
    });
    const [gachaMode, setGachaMode] = useState<ArtistGachaMode>(() => {
        const saved = localStorage.getItem('nai_artist_gacha_mode');
        return saved === 'uniform' || saved === 'popular' ? saved : 'mixed';
    });
    const [excludeFavorites, setExcludeFavorites] = useState(() => { try { return localStorage.getItem(EXCLUDE_FAVORITES_KEY) === 'true'; } catch { return false; } });
    const [excludeBlocked, setExcludeBlocked] = useState(() => { try { return localStorage.getItem(EXCLUDE_BLOCKED_KEY) === 'true'; } catch { return false; } });
    const [gachaArtists, setGachaArtists] = useState<ArtistDictionaryEntry[] | null>(null);
    const [isGachaLoading, setIsGachaLoading] = useState(false);
    const usageSortedArtists = useMemo(() => {
        if (gachaArtists || !localCatalogBrowse || !libraryDictionary.length) return null;
        if (groupBrowse && (!groups.ready || groups.error)) return [];
        const sampledNames = onlySamples ? new Set(sampledArtists.map(entry => entry.name)) : null;
        return libraryDictionary.filter(entry => (!groupBrowse || groups.matches('artist:' + entry.name)) && (!sampledNames || sampledNames.has(entry.name)) &&
            matchesFavoriteArtist(entry.name) &&
            matchesStatus(entry.name) &&
            matchesArtistSearch(entry, searchTerms) &&
            (!usageFiltersActive || !usageIndex || matchesArtistUsage(entry.name, usageIndex, chainUsageFilter, imageUsageFilter)))
            .slice().sort((left, right) => usageIndex
                ? compareArtistUsage(left, right, artistSort, usageIndex)
                : compareLibraryTags(left, right, dictionarySort(artistSort)));
    }, [artistSort, libraryDictionary, onlySamples, gachaArtists, sampledArtists, searchTerms, matchesFavoriteArtist, matchesStatus, usageIndex, localCatalogBrowse, usageFiltersActive, chainUsageFilter, imageUsageFilter, groupBrowse, groups.ready, groups.error, groups.matches]);
    const recentGachaIndicesRef = useRef<number[][]>([]);
    const catalogScrollTopRef = useRef(0);
    const gachaGenerationRef = useRef(0);
    const leaveGacha = useCallback((keepFocus = false) => {
        gachaGenerationRef.current++;
        if (!keepFocus) setFocusedName(null);
        setGachaArtists(null);
        setIsGachaLoading(false);
    }, []);
    const changeStatus = (value: ArtistStatusFilter) => {
        setStatusFilter(value); leaveGacha(); setSampleLimit(100);
        scrollContainerRef.current?.scrollTo?.({ top: 0 });
    };
    const previousGroupRef = useRef(groups.activeGroup);
    useEffect(() => {
        if (previousGroupRef.current === groups.activeGroup) return;
        previousGroupRef.current = groups.activeGroup;
        leaveGacha(); setSampleLimit(100); recentGachaIndicesRef.current = [];
        scrollContainerRef.current?.scrollTo?.({ top: 0 });
    }, [groups.activeGroup, leaveGacha]);
    // 从 Roll 详情带回画师名：沿用现有搜索，不额外维护第二套筛选状态。
    useEffect(() => {
        if (!initialSearch) return;
        setSearchTerm(initialSearch.query);
        setStatusFilter('all');
        leaveGacha();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialSearch?.token]);
    useEffect(() => () => { gachaGenerationRef.current++; }, []);

    // View Settings
    const gridCols = useMasonryColumnCount(imageDisplay, undefined, scrollContainerRef);
    useEffect(() => {
        const savedPrefix = localStorage.getItem('nai_use_prefix');
        if (savedPrefix !== null) setUsePrefix(savedPrefix === 'true');
    }, []);

    const loadNextCatalogPage = useCallback(async () => {
        if (catalogPageLoadingRef.current || nextCatalogPageRef.current >= catalogPageCountRef.current) return;
        const generation = catalogLoadGenerationRef.current;
        catalogPageLoadingRef.current = true;
        setIsLoadingMoreCatalog(true);
        setLoadMoreError('');
        try {
            const result = await getArtistDictionaryPage(nextCatalogPageRef.current, artistSortRef.current);
            if (generation !== catalogLoadGenerationRef.current) return;
            setLoadedCatalogArtists(previous => [...previous, ...result.entries]);
            nextCatalogPageRef.current = result.page + 1;
            setHasMoreCatalog(nextCatalogPageRef.current < result.pageCount);
        } catch (error) {
            console.warn('Unable to load more artist tags:', error);
            if (generation === catalogLoadGenerationRef.current) setLoadMoreError(t('加载更多画师失败，请重试'));
        } finally {
            if (generation === catalogLoadGenerationRef.current) {
                catalogPageLoadingRef.current = false;
                setIsLoadingMoreCatalog(false);
            }
        }
    }, []);

    useEffect(() => {
        artistSortRef.current = serverArtistSort;
        localStorage.setItem('nai_artist_sort', artistSort);
        setSampleLimit(100);
        if (localCatalogBrowse) {
            catalogLoadGenerationRef.current++;
            catalogPageLoadingRef.current = false;
            setCatalogPageLoading(false);
            setIsLoadingMoreCatalog(false);
            setHasMoreCatalog(false);
            setCatalogError('');
            setLoadMoreError('');
            return;
        }
        const generation = ++catalogLoadGenerationRef.current;
        catalogPageLoadingRef.current = true;
        nextCatalogPageRef.current = 0;
        catalogPageCountRef.current = 0;
        setHasMoreCatalog(false);
        setCatalogPageLoading(true);
        setIsLoadingMoreCatalog(false);
        setCatalogError('');
        setLoadMoreError('');
        let cancelled = false;
        getArtistDictionaryPage(0, serverArtistSort)
            .then(result => {
                if (cancelled || generation !== catalogLoadGenerationRef.current) return;
                setLoadedCatalogArtists(result.entries);
                setCatalogPageReady(true);
                setArtistCatalogCount(result.total);
                nextCatalogPageRef.current = 1;
                catalogPageCountRef.current = result.pageCount;
                setHasMoreCatalog(result.pageCount > 1);
            })
            .catch(error => {
                console.warn('Artist tag catalog is unavailable:', error);
                if (cancelled || generation !== catalogLoadGenerationRef.current) return;
                const message = t('画师目录不可用');
                setCatalogError(message);
                notify(message, 'error');
            })
            .finally(() => {
                if (!cancelled && generation === catalogLoadGenerationRef.current) {
                    catalogPageLoadingRef.current = false;
                    setCatalogPageLoading(false);
                }
            });
        return () => { cancelled = true; };
    }, [artistSort, serverArtistSort, catalogRetry, localCatalogBrowse]);

    useEffect(() => {
        if (localCatalogBrowse) {
            catalogSearchRequestRef.current++;
            setCatalogSearchResults([]);
            setSearchError('');
            setCatalogSearchLoading(false);
            return;
        }
        const terms = onlySamples ? [] : searchTerms;
        const requestId = ++catalogSearchRequestRef.current;
        if (!terms.length) {
            setCatalogSearchResults([]);
            setSearchError('');
            // 清空搜索词时必须复位 loading：在途请求的 finally 会被上面递增的代际守卫拦下，不复位就永久转圈
            setCatalogSearchLoading(false);
            return;
        }

        setCatalogSearchLoading(true);
        setSearchError('');
        const timer = window.setTimeout(() => {
            getArtistSampleDictionary()
                .then(entries => {
                    if (requestId === catalogSearchRequestRef.current) setCatalogSearchResults([...new Map(entries.filter(entry => matchesArtistSearch(entry, terms)).map(entry => [entry.name, entry])).values()]
                        .sort((left, right) => compareLibraryTags(left, right, serverArtistSort)));
                })
                .catch(error => {
                    if (requestId === catalogSearchRequestRef.current) {
                        setCatalogSearchResults([]);
                        setSearchError(t('搜索画师失败，请稍后重试'));
                    }
                    console.warn('Artist tag search failed:', error);
                })
                .finally(() => {
                    if (requestId === catalogSearchRequestRef.current) setCatalogSearchLoading(false);
                });
        }, 180);
        return () => window.clearTimeout(timer);
    }, [artistSort, serverArtistSort, searchTerms, onlySamples, searchRetry, localCatalogBrowse]);

    // 词库仍按页读取，只将已缓存的图包独有名单并入当前页；不为目录浏览再请求全量词库。
    const catalogWithPackArtists = useMemo(() => [...loadedCatalogArtists, ...packOnlyArtists].sort((left, right) => compareLibraryTags(left, right, serverArtistSort)), [loadedCatalogArtists, packOnlyArtists, serverArtistSort]);
    const catalogDisplayLimit = Math.max(sampleLimit, loadedCatalogArtists.length);
    const visibleCatalogArtists = useMemo(() => catalogWithPackArtists.slice(0, catalogDisplayLimit), [catalogWithPackArtists, catalogDisplayLimit]);
    const hasMoreUnionCatalog = hasMoreCatalog || catalogWithPackArtists.length > catalogDisplayLimit;

    useEffect(() => {
        let cancelled = false;
        const sync = () => {
            setFavorites(new Set(collectionSnapshot().filter(item => item.sourceType === 'artist' && !item.archived && item.sourceId).map(item => item.sourceId!)));
            setPreferredStatus('ready');
        };
        const unsubscribe = subscribeCollection(() => { cancelled = true; sync(); });
        setPreferredStatus('loading');
        void ensureCollection().then(() => { if (!cancelled) sync(); }).catch(() => { if (!cancelled) setPreferredStatus('error'); });
        return () => { cancelled = true; unsubscribe(); };
    }, [preferredRetry]);

    const toggleCart = (name: string, e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        if (cartNames.has(name)) {
            setCart(cart.filter(i => i.name !== name));
        } else {
            setFocusedName(name);
            setCart([...cart, { name }]);
        }
    };

    artistCardActionsRef.current = {
        toggleCart,
        packChange: (name, pack) => setCardPacks(previous => ({ ...previous, [name]: pack })),
        block: toggleBlockedArtist,
        dragProps: groups.cardDragProps,
    };

    const formatTag = (item: CartItem) => (usePrefix ? 'artist:' : '') + item.name;

    const copyCart = async () => {
        try {
            await navigator.clipboard.writeText(cart.map(formatTag).join(', '));
            notify('画师 Tag 已复制');
        } catch {
            notify('复制失败，请检查浏览器剪贴板权限', 'error');
        }
    };

    const importCartToPlayground = () => {
        if (cart.length === 0) return;
        const str = cart.map(formatTag).join(', ');
        sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify({
            prompt: str,
            negativePrompt: '',
            mode: 'append-prompt',
        }));
        setCart([]);
        notify(`已把 ${cart.length} 位画师 Tag 送往实验室`);
        onNavigateToPlayground?.();
    };

    const matchedArtists = useMemo(() => {
        if (gachaArtists) {
            const sorted = gachaArtists.slice().sort((left, right) => usageIndex
                ? compareArtistUsage(left, right, artistSort, usageIndex)
                : compareLibraryTags(left, right, dictionarySort(artistSort)));
            return sorted.filter(artist => {
                if (groupBrowse && (!groups.ready || groups.error || !groups.matches('artist:' + artist.name))) return false;
                return matchesFavoriteArtist(artist.name) && matchesStatus(artist.name) && matchesArtistSearch(artist, searchTerms);
            });
        }
        // usageSortedArtists 已在单次遍历内完成分组、样张、收藏、状态、搜索及使用量排序，避免重复过滤与排序。
        if (usageSortedArtists) return usageSortedArtists;
        if (groupBrowse) return [];
        if (onlySamples) return sampledArtists
            .filter(entry => matchesFavoriteArtist(entry.name) && matchesStatus(entry.name) && matchesArtistSearch(entry, searchTerms))
            .sort((left, right) => compareLibraryTags(left, right, dictionarySort(artistSort)));
        const source = hasSearch
            ? [...new Map([...catalogSearchResults, ...packOnlyArtists.filter(entry => matchesArtistSearch(entry, searchTerms))].map(entry => [entry.name, entry])).values()]
                .sort((left, right) => compareLibraryTags(left, right, dictionarySort(artistSort)))
            : visibleCatalogArtists;
        return source.filter(artist => matchesFavoriteArtist(artist.name) && matchesStatus(artist.name));
    }, [gachaArtists, usageIndex, artistSort, usageSortedArtists, groupBrowse, groups.ready, groups.error, groups.matches, onlySamples, sampledArtists, hasSearch, catalogSearchResults, packOnlyArtists, visibleCatalogArtists, matchesFavoriteArtist, matchesStatus, searchTerms]);
    const localPagination = localCatalogBrowse || onlySamples || hasSearch;
    const filteredArtists = useMemo(() => !statusReady ? [] : !gachaArtists && localPagination ? matchedArtists.slice(0, sampleLimit) : matchedArtists, [matchedArtists, statusReady, gachaArtists, localPagination, sampleLimit]);
    const hasMoreVisible = localPagination ? matchedArtists.length > sampleLimit : hasMoreUnionCatalog;
    const loadMore = () => { if (localPagination) setSampleLimit(current => current + 100); else if (hasMoreCatalog) void loadNextCatalogPage(); else setSampleLimit(current => Math.max(current, loadedCatalogArtists.length) + 100); };
    useGalleryLoadMore(scrollContainerRef, catalogSentinelRef, !gachaArtists && statusReady && (!localCatalogBrowse || !sampleLoading && !sampleError) && hasMoreVisible && !loadMoreError && !isCatalogLoading && !isLoadingMoreCatalog && !searchError, loadMore, '800px 0px', localPagination ? sampleLimit : nextCatalogPageRef.current + ':' + catalogDisplayLimit);
    useEffect(() => { setSampleLimit(100); }, [searchTerm]);

    // 抽卡只读取本地 Tag 目录，不触发生图。

    const drawGacha = async () => {
        if (groupBrowse && (!groups.ready || groups.error)) return;
        const pool = gachaPool;
        const total = pool.length;
        if (total <= 0 || isGachaLoading) return;
        if (!gachaArtists) catalogScrollTopRef.current = scrollContainerRef.current?.scrollTop || 0;

        const generation = ++gachaGenerationRef.current;
        setIsGachaLoading(true);

        try {
            let excluded: Set<number> | undefined;
            if (excludeFavorites || excludeBlocked) {
                const blockedRevision = blockedChangesRef.current.revision;
                const [, loadedBlocked] = await Promise.all([excludeFavorites ? ensureCollection() : undefined, excludeBlocked ? loadRollBlocklist() : []]);
                if (generation !== gachaGenerationRef.current) return;
                const blocked = excludeBlocked && blockedChangesRef.current.revision !== blockedRevision ? blockedChangesRef.current.tags : loadedBlocked;
                const preferredKeys = new Set(excludeFavorites ? collectionSnapshot().filter(item => item.sourceType === 'artist' && !item.archived && item.sourceId).map(item => normalizeRollArtistKey(item.sourceId!)) : []);
                const blockedKeys = new Set(blocked.map(normalizeRollArtistKey));
                excluded = new Set(pool.flatMap((artist, index) => preferredKeys.has(normalizeRollArtistKey(artist.name)) || blockedKeys.has(normalizeRollArtistKey(artist.name)) ? [index] : []));
            }
            const indices = drawLibraryIndices(total, gachaCount, gachaMode, recentGachaIndicesRef.current, excluded);
            if (!indices.length) {
                notify('排除后没有可抽取的画师，请调整抽取设置', 'error');
                return;
            }
            const artists = indices.map(index => pool[index]);
            if (generation !== gachaGenerationRef.current) return;
            setFocusedName(null);
            setSearchTerm('');
            setStatusFilter('all');
            setChainUsageFilter('all');
            setImageUsageFilter('all');
            try {
                localStorage.setItem('nai_artist_gacha_mode', gachaMode);
                localStorage.setItem('nai_artist_gacha_count', String(gachaCount));
            } catch { /* 存储不可用时仍保留本次选择。 */ }
            setGachaArtists(artists);
            recentGachaIndicesRef.current = [...recentGachaIndicesRef.current, indices].slice(-5);
            scrollContainerRef.current?.scrollTo({ top: 0, behavior: appearanceScrollBehavior() });
        } catch (error) {
            if (generation !== gachaGenerationRef.current) return;
            console.warn('Artist gacha failed:', error);
            notify(error instanceof Error ? error.message : '随机选择画师失败，请稍后重试', 'error');
        } finally {
            if (generation === gachaGenerationRef.current) setIsGachaLoading(false);
        }
    };

    const returnToCatalog = () => {
        setSearchTerm('');
        leaveGacha();
        requestAnimationFrame(() => scrollContainerRef.current?.scrollTo({ top: catalogScrollTopRef.current }));
    };

    return (
        <div ref={agentRootRef} className="workspace-canvas flex-1 flex flex-col h-full bg-gray-50 dark:bg-gray-900 overflow-hidden relative">

            {/* --- Controls Header --- */}
            <WorkspaceChrome>
<WorkspaceToolbar>
                {groups.toolbar}
                <ToolbarPopover title={t("筛选画师")} width={320} count={Number(favOnly) + Number(artistSort !== 'popular') + Number(!onlySamples) + Number(chainUsageFilter !== 'all') + Number(imageUsageFilter !== 'all')}>
                    {close => <div className="space-y-3.5">
                        <div className="grid grid-cols-2 gap-2">
                            <FilterToggleButton active={favOnly} tone="rose" icon={<Heart className={favOnly ? 'fill-current' : ''} />} onClick={() => { setFavOnly(value => !value); setSampleLimit(100); leaveGacha(); }}>{t('只看收藏')}</FilterToggleButton>
                            <FilterToggleButton active={onlySamples} onClick={() => { updateOnlySamples(!onlySamples); leaveGacha(); }}>{t('只看有样张')}</FilterToggleButton>
                        </div>
                        <div className="space-y-1.5">
                            <span className={TOOLBAR_LABEL_CLASS}>{t('画师样张模型')}</span>
                            <SegmentedControl
                                mode="buttons"
                                ariaLabel={t('画师样张模型')}
                                value={samplePack}
                                onChange={pack => { setCardPacks({}); if (pack === samplePack) return; setSamplePack(pack); localStorage.setItem('nai_artist_sample_pack', pack); recentGachaIndicesRef.current = []; leaveGacha(true); }}
                                className="w-full [&>button]:flex-1"
                                options={[
                                    { value: 'v45', label: 'V4.5' },
                                    { value: 'v5', label: 'V5 Full' },
                                ]}
                            />
                            <p role="status" className={`text-xs ${currentSampleError || download?.stage === 'error' || currentPackStatus?.phase === 'error' ? 'text-red-500' : 'text-gray-500'}`}>{sampleStatusText}{samplePack === 'v5' && hasLegacyV5Samples && <span className="block">{t('已忽略旧 Curated 样张')}</span>}</p>
                        </div>
                        {usageState.status === 'loading' && <InlineSpinner label={t('正在统计画师使用…')} className="text-xs" />}
                        {usageState.status === 'error' && <p role="alert" className="flex items-center justify-between gap-2 text-xs text-red-500">{t('画师使用统计暂不可用')}<button type="button" className="shrink-0 underline" onClick={() => setUsageRetry(current => current + 1)}>{t('重试统计')}</button></p>}
                        <label className={TOOLBAR_LABEL_CLASS}>{t("排序")}<select aria-label={t("画师排序")} value={artistSort} onChange={event => { setArtistSort(event.target.value as ArtistLibrarySort); leaveGacha(); }} className={TOOLBAR_FIELD_CLASS}>
                            <option value="popular">{hasSearch ? t("相关性优先 · 热度高") : t("热度从高到低")}</option><option value="least">{hasSearch ? t("相关性优先 · 热度低") : t("热度从低到高")}</option><option value="name-asc">{t("名称 A → Z")}</option><option value="name-desc">{t("名称 Z → A")}</option>
                            <option value="usage-chains" disabled={!statsSortReady}>{t('收录串数从高到低')}</option><option value="usage-chains-asc" disabled={!statsSortReady}>{t('收录串数从低到高')}</option><option value="usage-images" disabled={!statsSortReady}>{t('生成图片数从高到低')}</option><option value="usage-images-asc" disabled={!statsSortReady}>{t('生成图片数从低到高')}</option>
                        </select></label>
                        <div className="grid grid-cols-2 gap-3">
                            <label className={TOOLBAR_LABEL_CLASS}>{t('风格串收录')}<select aria-label={t('风格串收录')} value={chainUsageFilter} disabled={!statsSortReady} onChange={event => { setChainUsageFilter(event.target.value as ArtistUsageFilter); setSampleLimit(100); leaveGacha(); }} className={TOOLBAR_FIELD_CLASS}><option value="all">{t('全部')}</option><option value="used">{t('已收录')}</option><option value="unused">{t('未收录')}</option></select></label>
                            <label className={TOOLBAR_LABEL_CLASS}>{t('图片生成')}<select aria-label={t('图片生成')} value={imageUsageFilter} disabled={!statsSortReady} onChange={event => { setImageUsageFilter(event.target.value as ArtistUsageFilter); setSampleLimit(100); leaveGacha(); }} className={TOOLBAR_FIELD_CLASS}><option value="all">{t('全部')}</option><option value="used">{t('已生成')}</option><option value="unused">{t('未生成')}</option></select></label>
                        </div>
                        <FilterPanelFooter onReset={() => { setFavOnly(false); setArtistSort('popular'); setChainUsageFilter('all'); setImageUsageFilter('all'); setStatusFilter('all'); updateOnlySamples(true); setSampleLimit(100); leaveGacha(); }}>
                            {gachaArtists && <button type="button" onClick={() => { returnToCatalog(); close(); }} className="text-xs font-semibold text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white">{t("返回完整目录")}</button>}
                        </FilterPanelFooter>
                    </div>}
                </ToolbarPopover>
                <ToolbarSearch value={searchTerm} loading={isCatalogLoading} trailing={statusReady && (!localCatalogBrowse || !sampleLoading && !sampleError) && (!groupBrowse || groups.ready && !groups.error) && !isCatalogLoading && !catalogError && !searchError && !(onlySamples && currentSampleError) && ((!onlySamples && !gachaArtists) || !sampleLoading) && <ToolbarCountBadge inline total={gachaArtists ? undefined : hasSearch || onlySamples || localCatalogBrowse ? matchedArtists.length : hasMoreUnionCatalog ? undefined : artistCatalogCount + packOnlyArtists.length} loaded={gachaArtists ? filteredArtists.length : localCatalogBrowse && !(groupBrowse || usageFiltersActive || statusBrowse || favoriteBrowse) ? visibleCatalogArtists.length : filteredArtists.length} />} onChange={event => { setSearchTerm(event.target.value); leaveGacha(); }} placeholder={t("搜索画师，多个词用逗号分隔")} containerClassName="min-w-0 flex-1 md:max-w-none!" />
                <ToolbarButton aria-label={gachaArtists ? t("再选一批") : t("随机选画师")} title={gachaPool.length ? undefined : t(groupBrowse ? '没有匹配的画师样张' : '先下载样张图包或生成样张')} onClick={() => void drawGacha()} disabled={isGachaLoading || gachaPool.length <= 0} className="mobile-touch max-md:hidden" tone="neutral">
                        {isGachaLoading ? <LoaderCircle className="animate-spin" /> : <Dice5 />}<span className="toolbar-responsive-label hidden md:inline">{gachaArtists ? t("再选一批") : t("随机选画师")}</span>
                </ToolbarButton>
                <div ref={librarySettingsRef} className="flex flex-none items-center max-md:hidden">
                    <ToolbarPopover label={t('画师库设置')} title={t('画师库设置')} icon={<Settings2 />} iconOnly iconTone="ghost" open={mobileSettingsOpen} onOpenChange={setMobileSettingsOpen} width={320}>
                      {close => <div className="space-y-4"><div className="grid grid-cols-2 gap-3">
                            <label className="text-sm font-semibold dark:text-white">{t("随机方式")}<select value={gachaMode} onChange={event => setGachaMode(event.target.value as ArtistGachaMode)} className={TOOLBAR_FIELD_CLASS}><option value="mixed">{t("惊喜混合")}</option><option value="uniform">{t("完全随机")}</option><option value="popular">{t("热门画师")}</option></select></label>
                            <label className="text-sm font-semibold dark:text-white">{t("数量")}<select value={gachaCount} onChange={event => setGachaCount(Number(event.target.value) as 6 | 12 | 24)} className={TOOLBAR_FIELD_CLASS}><option value={6}>{t("6 位")}</option><option value={12}>{t("12 位")}</option><option value={24}>{t("24 位")}</option></select></label>
                        </div><div className="space-y-2">
                            <label className="mobile-touch flex items-center gap-2 text-sm dark:text-white"><input type="checkbox" checked={excludeFavorites} onChange={event => { setExcludeFavorites(event.target.checked); try { localStorage.setItem(EXCLUDE_FAVORITES_KEY, String(event.target.checked)); } catch { /* 存储不可用时仍保留本次选择。 */ } }} />{t('抽取时排除已偏好画师')}</label>
                            <label className="mobile-touch flex items-center gap-2 text-sm dark:text-white"><input type="checkbox" checked={excludeBlocked} onChange={event => { setExcludeBlocked(event.target.checked); try { localStorage.setItem(EXCLUDE_BLOCKED_KEY, String(event.target.checked)); } catch { /* 存储不可用时仍保留本次选择。 */ } }} />{t('抽取时排除已屏蔽画师')}</label>
                        </div><div className="border-t border-gray-200 pt-3 dark:border-gray-700"><p className="mb-2 text-xs font-semibold text-gray-500 dark:text-gray-400">{t('补图生成设置')}</p><div className="grid grid-cols-2 gap-2">{SAMPLE_PACKS.map(pack => <button key={pack} type="button" aria-label={t('{0} 补图生成设置', [pack === 'v45' ? 'V4.5' : 'V5 Full'])} onClick={() => openTemplateSettings(pack, close)} className="appearance-group mobile-touch min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-xs font-semibold text-gray-700 hover:border-indigo-400 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:border-indigo-500 dark:hover:text-indigo-300">{pack === 'v45' ? 'V4.5' : 'V5 Full'}</button>)}</div></div></div>}
                    </ToolbarPopover>
                </div>
                {/* 手机顶栏只留分组、筛选、搜索与「更多」；样张模型已收进筛选面板，抽选与画师库设置收进菜单。 */}
                <MobileOverflowMenu className="md:hidden" items={[
                    { label: gachaArtists ? '再选一批' : '随机选画师', icon: <Dice5 />, onClick: () => void drawGacha(), disabled: isGachaLoading || gachaPool.length <= 0 },
                    { label: '画师库设置', icon: <Settings2 />, onClick: () => setMobileSettingsOpen(true) },
                ]} />
            </WorkspaceToolbar>

            {/* --- Main Content Area --- */}
            </WorkspaceChrome>
            <div data-workspace-body className="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row">
            {groups.navigation}
            <div ref={scrollContainerRef} onScroll={() => { selectionAnchor.onScroll(); onScrollRestore(); }} className="workspace-canvas workspace-scroll-viewport min-w-0 flex-1 overflow-y-auto p-4 md:p-6 pb-40 bg-gray-50 dark:bg-gray-900 scroll-smooth relative">
                {(groupBrowse || statusBrowse || favoriteBrowse) && !gachaArtists && <>
                    {!statusReady ? statusLoad === 'error'
                        ? <div role="alert" className="py-4 text-sm text-red-500">{t('画师状态读取失败')}<button type="button" className="mobile-touch ml-2 underline" onClick={() => favoriteStatusPending ? setPreferredRetry(current => current + 1) : setBlockedRetry(current => current + 1)}>{t('重新加载')}</button></div>
                        : <PageSpinner />
                        : (groupBrowse && groups.error) || (onlySamples ? currentSampleError : sampleError) ? <div role="alert" className="py-4 text-sm text-red-500">{t(groupBrowse && groups.error || (onlySamples ? currentSampleError : sampleError))}<button type="button" className="mobile-touch ml-2 underline" onClick={() => { if (groupBrowse && groups.error) void groups.reload(); else setSampleRefresh(current => current + 1); }}>{t('重试')}</button></div>
                        : groupBrowse && !groups.ready || sampleLoading ? (filteredArtists.length ? <InlineSpinner className="w-full py-4" /> : <PageSpinner />)
                        : !filteredArtists.length ? <WorkspacePageState role="status" className="py-12 text-center text-sm text-gray-400">{t('没有匹配的画师')}{onlySamples && <button type="button" className="mobile-touch ml-2 rounded border border-gray-300 px-2 py-1 dark:border-gray-700" onClick={() => updateOnlySamples(false)}>{t('浏览全部画师')}</button>}</WorkspacePageState> : null}
                </>}
                {!groupBrowse && !statusBrowse && !favoriteBrowse && onlySamples && !filteredArtists.length && <WorkspacePageState role="status" className="py-12 text-center text-sm text-gray-400">
                    {sampleLoading ? <PageSpinner /> : <>
                    {currentSampleError ? sampleStatusText : usageFiltersActive ? t('没有匹配的画师') : currentPackStatus?.phase === 'ready' && isArtistSampleSourceForPack(samplePack, currentPackStatus) && (!download || ['missing', 'ready'].includes(download.stage)) ? t('没有匹配的画师样张') : sampleStatusText}
                    {currentSampleError && <button type="button" className="mobile-touch ml-2 rounded border border-gray-300 px-2 py-1 dark:border-gray-700" onClick={() => setSampleRefresh(current => current + 1)}>{t('重试')}</button>}
                    {hasSearch && <button type="button" className="mobile-touch ml-2 rounded border border-gray-300 px-2 py-1 dark:border-gray-700" onClick={() => updateOnlySamples(false)}>{t('在全部画师中搜索')}</button>}
                    {!hasSearch && <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                        <button type="button" className="mobile-touch rounded border border-gray-300 px-2 py-1 dark:border-gray-700" onClick={openSampleSettings}>{t('下载样张图包')}</button>
                        <button type="button" className="mobile-touch rounded border border-gray-300 px-2 py-1 dark:border-gray-700" onClick={() => updateOnlySamples(false)}>{t('浏览全部画师')}</button>
                    </div>}
                    </>}
                </WorkspacePageState>}
                {!groupBrowse && !statusBrowse && !favoriteBrowse && !onlySamples && (isCatalogLoading || localCatalogBrowse && sampleLoading) && (filteredArtists.length ? <InlineSpinner className="w-full py-4" /> : <PageSpinner />)}
                {!groupBrowse && !statusBrowse && !favoriteBrowse && !onlySamples && filteredArtists.length > 0 && (searchError || catalogError) && <p role="alert" className="py-4 text-sm text-red-500">{searchError || catalogError}<button type="button" className="mobile-touch ml-2 underline" onClick={() => searchError ? setSearchRetry(current => current + 1) : setCatalogRetry(current => current + 1)}>{t('重试')}</button></p>}
                {!groupBrowse && !statusBrowse && !favoriteBrowse && !onlySamples && !filteredArtists.length && !isCatalogLoading && !(localCatalogBrowse && sampleLoading) && <WorkspacePageState role="status" className="py-12 text-center text-sm text-gray-400">
                    {searchError || catalogError ? <>
                        {searchError || catalogError}
                        <button type="button" className="mobile-touch ml-2 rounded border border-gray-300 px-2 py-1 dark:border-gray-700" onClick={() => searchError ? setSearchRetry(current => current + 1) : setCatalogRetry(current => current + 1)}>{t('重试')}</button>
                        {!searchError && catalogError && <button type="button" className="mobile-touch ml-2 rounded border border-gray-300 px-2 py-1 dark:border-gray-700" onClick={openSampleSettings}>{t('打开设置')}</button>}
                    </> : hasSearch ? <>
                        {t('没有匹配的画师')}
                        <button type="button" className="mobile-touch ml-2 rounded border border-gray-300 px-2 py-1 dark:border-gray-700" onClick={() => setSearchTerm('')}>{t('清除搜索')}</button>
                    </> : usageFiltersActive || localCatalogBrowse || catalogPageReady ? t('没有匹配的画师') : <>
                        {t('画师目录不可用')}
                        <button type="button" className="mobile-touch ml-2 rounded border border-gray-300 px-2 py-1 dark:border-gray-700" onClick={openSampleSettings}>{t('打开设置')}</button>
                    </>}
                </WorkspacePageState>}
                {imageDisplay.layout === 'masonry' ? (
                    <ShortestColumnMasonry<ArtistDictionaryEntry>
                        resetKey={resultKey}
                        stableColumns
                        items={filteredArtists}
                        columns={gridCols}
                        getItemKey={getArtistItemKey}
                        estimateItemHeight={estimateArtistCardHeight}
                        renderItem={renderArtistCard}
                    />
                ) : (
                    <div
                        className={`${mobileGalleryClassName(imageDisplay)} workspace-card-grid workspace-artist-grid`}
                        style={mobileGalleryStyle(imageDisplay, gridCols)}
                    >
                        {filteredArtists.map(renderArtistCard)}
                    </div>
                )}


                {gachaArtists && (
                    <div className="flex min-h-20 items-center justify-center py-6 text-sm text-gray-400">
                        <ToolbarButton onClick={returnToCatalog}>{t('返回完整目录')}</ToolbarButton>
                    </div>
                )}
                {!gachaArtists && statusReady && (!localCatalogBrowse || !sampleLoading && !sampleError) && (
                    <div ref={catalogSentinelRef} className="flex min-h-20 items-center justify-center py-6 text-sm text-gray-400">
                        {isLoadingMoreCatalog ? (
                            <InlineSpinner label={t("正在加载更多画师…")} />
                        ) : loadMoreError ? (
                            <span role="alert" className="flex items-center gap-2">{loadMoreError}<button type="button" onClick={loadMore} className="rounded-full border border-gray-300 px-3 py-1 hover:border-indigo-400 hover:text-indigo-500 dark:border-gray-700">{t('重试')}</button></span>
                        ) : hasMoreVisible ? (
                            <button type="button" onClick={loadMore} className="rounded-full border border-gray-300 px-4 py-2 hover:border-indigo-400 hover:text-indigo-500 dark:border-gray-700">{t("加载更多")}</button>
                        ) : (onlySamples ? sampledArtists.length : artistCatalogCount) > 0 ? (
                            <span>{t("已加载完整画师目录")}</span>
                        ) : null}
                    </div>
                )}
            </div>
            </div>

            {settingsDialog}

            <TagSelectionBar count={cart.length} unit={t("位画师")} onClear={() => setCart([])} onGroup={groups.openAssignDialog} groupDisabled={!groups.canAssign} onCopy={copyCart} onImport={onNavigateToPlayground ? importCartToPlayground : undefined} onSendToRoll={onOpenRoll ? () => { const tags = cart.map(item => item.name); setCart([]); onOpenRoll(tags); } : undefined} />

        </div>
    );
};

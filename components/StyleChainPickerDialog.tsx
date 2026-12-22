import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, EyeOff, Folder, Heart, Image as ImageIcon, Layers, LoaderCircle, Shuffle, Sparkles, Tag, User, X } from 'lucide-react';
import type { PromptChain } from '../types';
import { t, useLanguage } from '../services/i18n';
import { getCustomChainTags } from '../services/chainTags';
import { getChainFolderIds } from '../services/chainFolders';
import { useChainFolders } from '../services/useChainFolders';
import { chainReferenceSummary } from '../services/chainReferenceBadges';
import { collectionSnapshot, ensureCollection, readLegacyFavoriteIds, subscribeCollection } from '../services/collectionFavorites';
import { getDirectoryDescendantIds } from '../services/directoryTree.mjs';
import { DEFAULT_NAI_MODEL, getNaiModelDisplayLabel, getSelectableNaiModels } from '../services/naiModels';
import { useNaiRuntime } from '../services/naiRuntime';
import { useGalleryFrostedCaption } from '../services/appearancePreferences';
import { mobileGalleryClassName, mobileGalleryStyle, useMobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { isPlaygroundChainId } from '../services/workspaceTabs';
import { createUuid } from '../services/id';
import { CloseButton, EmptyState, ToolbarButton, ToolbarSearch, isUntestedChain } from './DesignSystem';
import { DirectoryTreeNavigation } from './DirectoryTreeNavigation';
import { GalleryModelBadge } from './GalleryModelBadge';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { useMobileHistoryLayer } from './MobileUI';
import { usePromptLibrary } from './PromptLibraryAccess';
import { ShortestColumnMasonry, useMasonryColumnCount } from './ShortestColumnMasonry';
import { SmartImage } from './SmartImage';
import { ToolbarCountBadge } from './ToolbarCountBadge';
import { FilterPanelFooter, FilterToggleButton, TOOLBAR_FIELD_CLASS, TOOLBAR_LABEL_CLASS, ToolbarPopover } from './ToolbarPopover';
import { useGalleryLoadMore } from './useGalleryLoadMore';
import { useImageRatios } from './useImageRatios';
import { isTopmostModal, useModalA11y } from './useModalA11y';

type StyleSortOption = 'updated_desc' | 'updated_asc' | 'created_desc' | 'created_asc' | 'name_asc' | 'name_desc' | 'random';

const PICKER_BATCH_SIZE = 60;
const getPickerChainKey = (chain: PromptChain) => chain.id;

const buildSearchText = (chain: PromptChain): string => (
  [
    chain.name,
    chain.description,
    chain.basePrompt,
    chain.negativePrompt,
    ...(chain.tags || []),
  ]
    .filter(Boolean)
    .join('\n')
    .toLocaleLowerCase()
);

const shuffleSeeded = (items: PromptChain[], seed: string): Map<string, number> => {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const scored = items.map(item => {
    let h = hash;
    const key = item.id;
    for (let i = 0; i < key.length; i += 1) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return { id: item.id, score: h >>> 0 };
  });
  scored.sort((a, b) => a.score - b.score);
  return new Map(scored.map((entry, idx) => [entry.id, idx]));
};

export interface StyleChainPickerDialogProps {
  open: boolean;
  title?: string;
  /** 可选传入风格串集合；不传时自动读取全局 PromptLibraryContext.chains。 */
  chains?: PromptChain[];
  selectedId?: string;
  currentChainId?: string;
  busy?: boolean;
  zIndex?: number;
  leadingAction?: React.ReactNode;
  onSelect: (chain: PromptChain) => void | Promise<void>;
  onClose: () => void;
}

/** 全站统一的风格串选择弹窗：仅在打开时挂载内容，确保瀑布流、自动加载与列宽测量首帧即拿到真实 DOM。 */
export const StyleChainPickerDialog: React.FC<StyleChainPickerDialogProps> = props => (
  props.open ? <StyleChainPickerDialogContent {...props} /> : null
);

const StyleChainPickerDialogContent: React.FC<StyleChainPickerDialogProps> = ({
  open,
  title = '选择风格串',
  chains: suppliedChains,
  selectedId,
  currentChainId,
  busy = false,
  zIndex = 1380,
  leadingAction,
  onSelect,
  onClose,
}) => {
  useLanguage();
  const library = usePromptLibrary();
  const runtime = useNaiRuntime();
  const imageDisplay = useMobileImageDisplayPreferences();
  const frosted = useGalleryFrostedCaption();
  const allChains = suppliedChains ?? library?.chains ?? [];
  const folderStore = useChainFolders(open);
  const dialogRef = useModalA11y<HTMLDivElement>(open);
  const scrollRef = useRef<HTMLDivElement>(null);
  const loadSentinelRef = useRef<HTMLDivElement>(null);

  const [foldersExpanded, setFoldersExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string>('*');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [coverFilter, setCoverFilter] = useState<'all' | 'with' | 'without'>('all');
  const [vibesOnly, setVibesOnly] = useState(false);
  const [characterRefsOnly, setCharacterRefsOnly] = useState(false);
  const [untestedOnly, setUntestedOnly] = useState(false);
  const [selectedModel, setSelectedModel] = useState('');
  const [selectedTags, setSelectedTags] = useState<Set<string>>(() => new Set());
  const [tagSearch, setTagSearch] = useState('');
  const [sortOption, setSortOption] = useState<StyleSortOption>('updated_desc');
  const [randomOrder, setRandomOrder] = useState<Map<string, number>>(() => new Map());
  const [randomSeed, setRandomSeed] = useState('');
  const [visibleCount, setVisibleCount] = useState(PICKER_BATCH_SIZE);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const legacyFavRef = useRef<Set<string>>(new Set());
  const [imageRatios, reportImageRatio] = useImageRatios('style-chain-picker');
  const ratiosRef = useRef(imageRatios);
  ratiosRef.current = imageRatios;

  const isWorking = busy || Boolean(pendingId);

  useMobileHistoryLayer(open, () => {
    if (isWorking) return false;
    onClose();
    return true;
  }, 'style-chain-picker');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || isWorking || !isTopmostModal(dialogRef.current)) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialogRef, isWorking, onClose, open]);

  // 每次打开时同步收藏快照
  useEffect(() => {
    if (!open) return;
    try {
      legacyFavRef.current = readLegacyFavoriteIds('nai_chain_favs');
    } catch {
      legacyFavRef.current = new Set();
    }
    const syncFavorites = () => {
      const next = new Set(legacyFavRef.current);
      const savedBySource = new Set<string>();
      const savedLegacyUrls = new Set<string>();
      for (const item of collectionSnapshot()) {
        if (item.archived) continue;
        if (item.sourceId && item.sourceType) savedBySource.add(`${item.sourceType}:${item.sourceId}`);
        else if (!item.sourceId) {
          if (item.imageUrl) savedLegacyUrls.add(item.imageUrl);
          if (typeof item.analysis?.collectionOriginalUrl === 'string' && item.analysis.collectionOriginalUrl) {
            savedLegacyUrls.add(item.analysis.collectionOriginalUrl);
          }
        }
      }
      for (const chain of allChains) {
        const key = `${chain.type === 'character' ? 'character' : 'chain'}:${chain.id}`;
        if (savedBySource.has(key) || (chain.previewImage && savedLegacyUrls.has(chain.previewImage))) next.add(chain.id);
        else if (chain.previewImage) next.delete(chain.id);
      }
      setFavorites(next);
    };
    let cancelled = false;
    const unsubscribe = subscribeCollection(syncFavorites);
    syncFavorites();
    void ensureCollection().then(() => { if (!cancelled) syncFavorites(); }).catch(() => {});
    return () => { cancelled = true; unsubscribe(); };
  }, [open, allChains]);

  const styleChains = useMemo(
    () => allChains.filter(chain => (chain.type || 'style') === 'style' && !isPlaygroundChainId(chain.id)),
    [allChains],
  );

  const metaById = useMemo(() => {
    const map = new Map<string, {
      searchText: string;
      customTags: string[];
      customTagSet: Set<string>;
      folderIds: string[];
      model: string;
      vibes: number;
      characterRefs: number;
      untested: boolean;
    }>();
    for (const chain of styleChains) {
      const customTags = getCustomChainTags(chain.tags);
      const refs = chainReferenceSummary(chain);
      map.set(chain.id, {
        searchText: buildSearchText(chain),
        customTags,
        customTagSet: new Set(customTags),
        folderIds: folderStore.ready ? getChainFolderIds(folderStore.state, chain.id) : [],
        model: chain.params?.model || DEFAULT_NAI_MODEL,
        vibes: refs.vibes,
        characterRefs: refs.characterReferences,
        untested: isUntestedChain(chain),
      });
    }
    return map;
  }, [styleChains, folderStore.ready, folderStore.state]);

  const folderNodes = useMemo(() => {
    if (!folderStore.ready || folderStore.error) return [];
    return folderStore.state.folders.map(folder => ({ id: folder.id, name: folder.name, parentId: folder.parentId ?? null }));
  }, [folderStore.ready, folderStore.error, folderStore.state.folders]);

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let unclassified = 0;
    for (const folder of folderNodes) counts.set(folder.id, 0);
    for (const chain of styleChains) {
      const ids = metaById.get(chain.id)?.folderIds || [];
      if (!ids.length) {
        unclassified += 1;
        continue;
      }
      const matched = new Set<string>();
      for (const folder of folderNodes) {
        const descendants = getDirectoryDescendantIds(folderNodes, folder.id);
        if (ids.some(id => descendants.has(id))) matched.add(folder.id);
      }
      for (const id of matched) counts.set(id, (counts.get(id) || 0) + 1);
    }
    return { total: styleChains.length, unclassified, counts };
  }, [folderNodes, styleChains, metaById]);

  const selectedFolderLabel = useMemo(() => {
    if (selectedFolder === '*') return t('全部');
    if (selectedFolder === '') return t('未归类');
    return folderNodes.find(folder => folder.id === selectedFolder)?.name || t('文件夹');
  }, [selectedFolder, folderNodes]);

  const matchingFolderIds = useMemo(() => {
    if (!selectedFolder || selectedFolder === '*' || selectedFolder === '') return new Set<string>();
    return getDirectoryDescendantIds(folderNodes, selectedFolder);
  }, [folderNodes, selectedFolder]);

  const modelOptions = useMemo(() => getSelectableNaiModels(runtime), [runtime]);

  const tagOptions = useMemo(() => {
    const set = new Set<string>();
    metaById.forEach(meta => meta.customTags.forEach(tag => set.add(tag)));
    return [...set].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }, [metaById]);

  const visibleTagOptions = useMemo(() => {
    const keyword = tagSearch.trim().toLocaleLowerCase();
    return tagOptions.filter(tag => tagOptions.length <= 10 || tag.toLocaleLowerCase().includes(keyword));
  }, [tagOptions, tagSearch]);

  const filteredChains = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase();
    const requiredTags = selectedTags.size > 0 ? [...selectedTags] : null;
    const matched = styleChains.filter(chain => {
      const meta = metaById.get(chain.id);
      if (!meta) return false;
      if (keyword && !meta.searchText.includes(keyword)) return false;
      if (favoritesOnly && !favorites.has(chain.id)) return false;
      if (coverFilter === 'with' && !chain.previewImage) return false;
      if (coverFilter === 'without' && Boolean(chain.previewImage)) return false;
      if (vibesOnly && meta.vibes <= 0) return false;
      if (characterRefsOnly && meta.characterRefs <= 0) return false;
      if (untestedOnly && !meta.untested) return false;
      if (selectedModel && meta.model !== selectedModel) return false;
      if (selectedFolder !== '*' && folderNodes.length > 0) {
        if (selectedFolder === '') {
          if (meta.folderIds.length > 0) return false;
        } else if (!meta.folderIds.some(id => matchingFolderIds.has(id))) {
          return false;
        }
      }
      if (requiredTags && !requiredTags.every(tag => meta.customTagSet.has(tag))) return false;
      return true;
    });
    return matched.sort((a, b) => {
      if (sortOption === 'random') {
        const ra = randomOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER;
        const rb = randomOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER;
        return ra - rb;
      }
      const ca = a.createdAt || 0;
      const cb = b.createdAt || 0;
      const ua = a.updatedAt || ca;
      const ub = b.updatedAt || cb;
      switch (sortOption) {
        case 'created_asc': return ca - cb;
        case 'created_desc': return cb - ca;
        case 'updated_asc': return ua - ub;
        case 'name_asc': return a.name.localeCompare(b.name, 'zh-CN');
        case 'name_desc': return b.name.localeCompare(a.name, 'zh-CN');
        default: return ub - ua;
      }
    });
  }, [
    styleChains, metaById, query, favoritesOnly, favorites, coverFilter,
    vibesOnly, characterRefsOnly, untestedOnly, selectedModel,
    selectedFolder, folderNodes.length, matchingFolderIds,
    selectedTags, sortOption, randomOrder,
  ]);

  const resultKey = useMemo(() => JSON.stringify([
    query, selectedFolder, favoritesOnly, coverFilter, vibesOnly,
    characterRefsOnly, untestedOnly, selectedModel, [...selectedTags].sort(),
    sortOption, sortOption === 'random' ? randomSeed : '',
  ]), [
    query, selectedFolder, favoritesOnly, coverFilter, vibesOnly,
    characterRefsOnly, untestedOnly, selectedModel, selectedTags, sortOption, randomSeed,
  ]);

  useEffect(() => {
    setVisibleCount(PICKER_BATCH_SIZE);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [resultKey, open]);

  const visibleChains = useMemo(() => filteredChains.slice(0, visibleCount), [filteredChains, visibleCount]);
  // 严格跟随全局桌面/手机列数设置，仅在弹窗容器过窄时按 180px 最小卡宽收拢。
  const masonryColumns = useMasonryColumnCount(imageDisplay, undefined, scrollRef, 180, true);
  const loadMoreLockRef = useRef(false);
  const loadMore = useCallback(() => {
    if (loadMoreLockRef.current) return;
    loadMoreLockRef.current = true;
    setVisibleCount(count => (count >= filteredChains.length ? count : Math.min(filteredChains.length, count + PICKER_BATCH_SIZE)));
    requestAnimationFrame(() => { loadMoreLockRef.current = false; });
  }, [filteredChains.length]);

  useGalleryLoadMore(
    scrollRef,
    loadSentinelRef,
    visibleCount < filteredChains.length,
    loadMore,
    '600px 0px',
    visibleCount,
  );

  // 首屏高度不足以产生滚动条时自动续载下一批（防止高屏/少列下卡在按钮）。
  useEffect(() => {
    if (visibleCount >= filteredChains.length) return;
    const el = scrollRef.current;
    if (!el) return;
    const timer = window.setTimeout(() => {
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 400) loadMore();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [visibleCount, filteredChains.length, masonryColumns, loadMore]);

  const estimateCardHeight = useCallback(
    (chain: PromptChain, columnWidth: number) => {
      const ratio = ratiosRef.current[chain.id] || (chain.previewImage ? 2 / 3 : 1);
      return Math.max(1, columnWidth) / Math.max(0.1, ratio) + (frosted ? 2 : 50);
    },
    [frosted],
  );

  const filterCount = Number(favoritesOnly)
    + Number(coverFilter !== 'all')
    + Number(vibesOnly)
    + Number(characterRefsOnly)
    + Number(untestedOnly)
    + Number(Boolean(selectedModel))
    + selectedTags.size;
  const hasAnyFilter = filterCount > 0 || Boolean(query.trim()) || selectedFolder !== '*' || sortOption !== 'updated_desc';

  const resetFilters = () => {
    setQuery('');
    setSelectedFolder('*');
    setFavoritesOnly(false);
    setCoverFilter('all');
    setVibesOnly(false);
    setCharacterRefsOnly(false);
    setUntestedOnly(false);
    setSelectedModel('');
    setSelectedTags(new Set());
    setTagSearch('');
    setSortOption('updated_desc');
  };

  const toggleTag = (tag: string) => {
    setSelectedTags(previous => {
      const next = new Set(previous);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  };

  const triggerRandomSort = () => {
    const seed = createUuid();
    setRandomSeed(seed);
    setRandomOrder(shuffleSeeded(styleChains, seed));
    setSortOption('random');
  };

  const handleChoose = useCallback(async (chain: PromptChain) => {
    if (isWorking) return;
    setPendingId(chain.id);
    try {
      await onSelect(chain);
    } finally {
      setPendingId(null);
    }
  }, [isWorking, onSelect]);

  const renderCard = useCallback((chain: PromptChain) => {
    const isCurrent = chain.id === currentChainId;
    const isSelected = chain.id === selectedId || isCurrent;
    const isPending = chain.id === pendingId;
    const isFav = favorites.has(chain.id);
    const meta = metaById.get(chain.id);
    const ratio = imageRatios[chain.id] || (chain.previewImage ? 2 / 3 : 1);
    return (
      <div
        key={chain.id}
        role="button"
        tabIndex={0}
        aria-label={t('选择风格串：{0}', [chain.name])}
        aria-pressed={isSelected}
        aria-disabled={isWorking || isCurrent}
        onClick={() => { if (!isCurrent) void handleChoose(chain); }}
        onKeyDown={event => {
          if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            if (!isCurrent) void handleChoose(chain);
          }
        }}
        data-safe-mode-work="true"
        className={`appearance-group mobile-gallery-item gallery-image-card group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left transition-[border-color,box-shadow,transform] duration-200 hover:border-indigo-500 hover:shadow-xl hover:shadow-indigo-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-800/80 dark:bg-gray-850 dark:hover:border-indigo-500/50 ${isSelected ? '!border-indigo-500 ring-2 ring-indigo-500/20' : ''} ${isCurrent ? '!cursor-default opacity-65' : ''}`}
      >
        {/* 严格复用全局 gallery-card-visual / gallery-card-caption 结构，自动适配全局磨砂叠层。 */}
        <div className="gallery-card-visual relative flex min-w-0 flex-1 flex-col">
          <div
            className="appearance-media mobile-gallery-frame relative flex items-center justify-center overflow-hidden border-b border-gray-200 bg-gray-200 dark:border-gray-700 dark:bg-gray-900 md:aspect-square"
            style={{ '--mobile-image-ratio': String(ratio) } as React.CSSProperties}
          >
            {chain.previewImage ? (
              <SmartImage
                src={chain.previewImage}
                alt={chain.name}
                thumbnailVariant="thumb-480"
                className="h-full w-full object-contain"
                containerClassName="h-full w-full"
                onLoad={event => {
                  const img = event.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    reportImageRatio(chain.id, img.naturalWidth, img.naturalHeight);
                  }
                }}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center p-3 text-center text-gray-400 dark:text-gray-600">
                <p className="line-clamp-4 break-words font-mono text-micro leading-relaxed">
                  {(chain.basePrompt || '').trim() || t('暂无提示词')}
                </p>
              </div>
            )}
            {isFav && (
              <span aria-label={t('已收藏')} className="absolute left-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-rose-400 backdrop-blur-xs">
                <Heart className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              </span>
            )}
            {(isSelected || isPending) && (
              <span className="absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-white shadow">
                {isPending ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              </span>
            )}
          </div>
          <div className="gallery-card-caption flex h-12 flex-col justify-center px-3">
            {(meta?.untested || (meta && (meta.characterRefs > 0 || meta.vibes > 0)) || isCurrent) && (
              <div className="mb-0.5 flex w-fit max-w-full items-center gap-1">
                {meta?.untested && (
                  <span
                    role="img"
                    title={t('待实测')}
                    aria-label={t('待实测')}
                    className="gallery-chain-status inline-flex h-5 w-5 shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-amber-200/80 bg-amber-100 text-amber-700 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-300"
                  >
                    <EyeOff aria-hidden="true" className="h-3 w-3 shrink-0" />
                  </span>
                )}
                {meta?.model && <GalleryModelBadge model={meta.model} className="whitespace-nowrap shrink-0" />}
                {isCurrent && (
                  <span className="rounded-full bg-indigo-100 px-1.5 py-px text-micro font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200">
                    {t('当前')}
                  </span>
                )}
              </div>
            )}
            <p className="truncate text-xs font-semibold text-gray-800 dark:text-gray-100">{chain.name}</p>
          </div>
        </div>
      </div>
    );
  }, [currentChainId, selectedId, pendingId, favorites, metaById, imageRatios, isWorking, handleChoose, reportImageRatio]);

  return (
    <ImagePreviewPortal>
      <div
        style={{ zIndex }}
        className="ui-backdrop-enter fixed inset-0 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        onMouseDown={event => {
          if (event.target === event.currentTarget && !isWorking && isTopmostModal(dialogRef.current)) onClose();
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t(title)}
          className="appearance-panel ui-modal-enter flex h-[min(86dvh,780px)] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900 sm:rounded-2xl"
          onMouseDown={event => event.stopPropagation()}
        >
          {/* 顶栏 */}
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
            <div className="flex min-w-0 items-center gap-2">
              <Layers className="h-4 w-4 shrink-0 text-indigo-500" aria-hidden="true" />
              <h3 className="truncate text-sm font-semibold text-gray-900 dark:text-white">{t(title)}</h3>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {leadingAction}
              <CloseButton onClick={() => { if (!isWorking) onClose(); }} label={t('关闭')} />
            </div>
          </header>

          {/* 工具栏：与风格串主页一致（左侧文件夹按钮 + 筛选 + 搜索 + 随机） */}
          <div className="flex shrink-0 items-center gap-2 border-b border-gray-100 px-3 py-2.5 dark:border-gray-800/80 sm:px-4">
            <ToolbarButton
              aria-label={t(foldersExpanded ? '收起文件夹' : '展开文件夹')}
              title={[t(foldersExpanded ? '收起文件夹' : '展开文件夹'), selectedFolderLabel].join(' · ')}
              aria-expanded={foldersExpanded}
              active={foldersExpanded || selectedFolder !== '*'}
              onClick={() => setFoldersExpanded(v => !v)}
              className="mobile-touch shrink-0 !px-2.5 md:!px-3"
            >
              <Folder className="h-4 w-4 shrink-0" />
              <span className="hidden max-w-24 truncate md:inline">{selectedFolderLabel}</span>
            </ToolbarButton>

            <ToolbarPopover
              label="筛选"
              title={t('筛选风格串')}
              width={340}
              count={filterCount}
              active={filterCount > 0 || sortOption !== 'updated_desc'}
              zIndex={zIndex + 20}
            >
              {() => (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <FilterToggleButton active={favoritesOnly} tone="rose" icon={<Heart className={favoritesOnly ? 'fill-current' : ''} />} onClick={() => setFavoritesOnly(v => !v)}>
                      {t('只看收藏')}
                    </FilterToggleButton>
                    <FilterToggleButton active={untestedOnly} tone="amber" icon={<Sparkles />} onClick={() => setUntestedOnly(v => !v)}>
                      {t('待实测')}
                    </FilterToggleButton>
                    <FilterToggleButton active={vibesOnly} icon={<ImageIcon />} onClick={() => setVibesOnly(v => !v)}>
                      {t('含氛围参考')}
                    </FilterToggleButton>
                    <FilterToggleButton active={characterRefsOnly} icon={<User />} onClick={() => setCharacterRefsOnly(v => !v)}>
                      {t('含角色参考')}
                    </FilterToggleButton>
                  </div>
                  <div>
                    <span className={TOOLBAR_LABEL_CLASS}>{t('封面')}</span>
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5" role="group" aria-label={t('封面')}>
                      <FilterToggleButton active={coverFilter === 'all'} onClick={() => setCoverFilter('all')}>{t('全部')}</FilterToggleButton>
                      <FilterToggleButton active={coverFilter === 'with'} onClick={() => setCoverFilter('with')}>{t('有封面')}</FilterToggleButton>
                      <FilterToggleButton active={coverFilter === 'without'} onClick={() => setCoverFilter('without')}>{t('无封面')}</FilterToggleButton>
                    </div>
                  </div>
                  <label className={TOOLBAR_LABEL_CLASS}>
                    {t('模型')}
                    <select aria-label={t('模型')} value={selectedModel} onChange={event => setSelectedModel(event.target.value)} className={TOOLBAR_FIELD_CLASS}>
                      <option value="">{t('全部模型')}</option>
                      {modelOptions.map(model => (
                        <option key={model.id} value={model.id}>{model.label || model.id}</option>
                      ))}
                    </select>
                  </label>
                  {tagOptions.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className={TOOLBAR_LABEL_CLASS}>
                          <Tag className="mr-1 inline h-3 w-3" aria-hidden="true" />
                          {t('标签')}
                        </span>
                        {selectedTags.size > 0 && (
                          <button type="button" onClick={() => setSelectedTags(new Set())} className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                            {t('清空')}
                          </button>
                        )}
                      </div>
                      {tagOptions.length > 10 && (
                        <input
                          type="search"
                          value={tagSearch}
                          onChange={event => setTagSearch(event.target.value)}
                          placeholder={t('筛选标签…')}
                          className={`${TOOLBAR_FIELD_CLASS} !py-1 text-xs`}
                        />
                      )}
                      <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                        {visibleTagOptions.map(tag => {
                          const active = selectedTags.has(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleTag(tag)}
                              className={`mobile-touch rounded-full border px-2.5 py-0.5 text-xs transition-colors ${active
                                ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200'
                                : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:text-gray-300'}`}
                            >
                              {tag}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <label className={TOOLBAR_LABEL_CLASS}>
                    {t('排序')}
                    <select
                      aria-label={t('排序')}
                      value={sortOption}
                      onChange={event => {
                        const next = event.target.value as StyleSortOption;
                        if (next === 'random') triggerRandomSort();
                        else setSortOption(next);
                      }}
                      className={TOOLBAR_FIELD_CLASS}
                    >
                      <option value="updated_desc">{t('最近更新')}</option>
                      <option value="updated_asc">{t('最早更新')}</option>
                      <option value="created_desc">{t('最近创建')}</option>
                      <option value="created_asc">{t('最早创建')}</option>
                      <option value="name_asc">{t('名称 A-Z')}</option>
                      <option value="name_desc">{t('名称 Z-A')}</option>
                      <option value="random">{t('随机浏览')}</option>
                    </select>
                  </label>
                  <FilterPanelFooter onReset={resetFilters} />
                </div>
              )}
            </ToolbarPopover>

            <ToolbarSearch
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={t('搜索名称、标签、备注或提示词…')}
              aria-label={t('搜索风格串')}
              trailing={<ToolbarCountBadge inline total={styleChains.length} loaded={filteredChains.length} />}
              containerClassName="min-w-0 flex-1 !max-w-none"
            />

            <ToolbarButton
              aria-label={t('随机排序')}
              title={t('随机排序')}
              active={sortOption === 'random'}
              onClick={triggerRandomSort}
              className="shrink-0 !px-2.5"
            >
              <Shuffle className="h-4 w-4" />
            </ToolbarButton>
          </div>

          {/* 主体：左侧复用全站 DirectoryTreeNavigation 抽屉，右侧复用全站瀑布流 / 网格 */}
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <DirectoryTreeNavigation
              label={t('文件夹')}
              title={t('文件夹')}
              className="!mt-0"
              nodes={folderNodes}
              selectedId={selectedFolder}
              onSelect={id => setSelectedFolder(id)}
              expanded={foldersExpanded}
              widthClassName="md:w-56"
              preferenceKey="nai-style-chain-picker-folder-branches"
              counts={folderCounts.counts}
              totalCount={folderCounts.total}
              unclassifiedCount={folderCounts.unclassified}
              onRequestClose={() => setFoldersExpanded(false)}
            />
            <div
              ref={scrollRef}
              onScroll={event => {
                if (visibleCount >= filteredChains.length) return;
                const el = event.currentTarget;
                if (el.scrollHeight - el.scrollTop - el.clientHeight < 600) loadMore();
              }}
              className="workspace-scroll-viewport min-h-0 min-w-0 flex-1 overflow-y-auto p-3 md:p-4"
            >
              {styleChains.length === 0 ? (
                <EmptyState
                  className="min-h-60"
                  icon={<Layers aria-hidden="true" />}
                  title={t('暂无风格串')}
                />
              ) : filteredChains.length === 0 ? (
                <EmptyState
                  className="min-h-60"
                  icon={<Layers aria-hidden="true" />}
                  title={t('没有匹配的风格串')}
                  action={hasAnyFilter ? <ToolbarButton onClick={resetFilters}>{t('清除筛选')}</ToolbarButton> : undefined}
                />
              ) : imageDisplay.layout === 'masonry' ? (
                <>
                  <ShortestColumnMasonry
                    resetKey={resultKey}
                    stableColumns
                    items={visibleChains}
                    columns={masonryColumns}
                    getItemKey={getPickerChainKey}
                    estimateItemHeight={estimateCardHeight}
                    renderItem={renderCard}
                  />
                  {visibleCount < filteredChains.length && (
                    <div className="flex justify-center py-6">
                      <ToolbarButton onClick={() => setVisibleCount(count => count + PICKER_BATCH_SIZE)}>
                        {t('加载更多（{0}）', [filteredChains.length - visibleCount])}
                      </ToolbarButton>
                      <div ref={loadSentinelRef} className="h-4 w-full max-w-40" aria-hidden="true" />
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className={`${mobileGalleryClassName(imageDisplay)} workspace-card-grid workspace-chain-grid`} style={mobileGalleryStyle(imageDisplay, masonryColumns)}>
                    {visibleChains.map(renderCard)}
                  </div>
                  {visibleCount < filteredChains.length && (
                    <div className="flex justify-center py-6">
                      <ToolbarButton onClick={() => setVisibleCount(count => count + PICKER_BATCH_SIZE)}>
                        {t('加载更多（{0}）', [filteredChains.length - visibleCount])}
                      </ToolbarButton>
                      <div ref={loadSentinelRef} className="h-4 w-full max-w-40" aria-hidden="true" />
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </ImagePreviewPortal>
  );
};

/** 统一触发条：展示已选风格串缩略图与名称，点击弹出 StyleChainPickerDialog。 */
export const StyleChainPickerField: React.FC<{
  selectedChain?: PromptChain | null;
  placeholder?: string;
  title?: string;
  chains?: PromptChain[];
  disabled?: boolean;
  zIndex?: number;
  className?: string;
  onSelect: (chain: PromptChain) => void | Promise<void>;
  onClear?: () => void;
}> = ({
  selectedChain,
  placeholder = '从风格串选择…',
  title = '选择风格串',
  chains,
  disabled = false,
  zIndex = 1380,
  className = '',
  onSelect,
  onClear,
}) => {
  useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className={`flex min-w-0 items-start rounded-xl border border-gray-200 bg-white transition hover:border-indigo-300 dark:border-gray-700 dark:bg-gray-950 dark:hover:border-indigo-500 ${className}`}>
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-label={t(title)}
          onClick={() => setOpen(true)}
          className={`mobile-touch flex min-h-9 min-w-0 flex-1 items-center gap-2.5 px-2.5 text-left text-xs text-gray-800 disabled:opacity-50 dark:text-gray-100 ${selectedChain ? 'py-2' : 'py-1.5'}`}
        >
          {selectedChain ? (
            selectedChain.previewImage ? (
              <SmartImage
                src={selectedChain.previewImage}
                alt=""
                thumbnailVariant="thumb-480"
                className="h-full w-full object-cover"
                containerClassName="h-12 w-9 shrink-0 overflow-hidden rounded-md border border-gray-200/90 bg-gray-100 dark:border-gray-700 dark:bg-gray-900"
              />
            ) : (
              <span
                className="flex h-12 w-9 shrink-0 items-center justify-center rounded-md border border-gray-200/90 bg-gray-100 text-gray-400 dark:border-gray-700 dark:bg-gray-900"
                aria-hidden="true"
              >
                <Layers className="h-4 w-4 shrink-0" />
              </span>
            )
          ) : (
            <Layers className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
          )}
          {selectedChain ? (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium text-gray-800 dark:text-gray-100" title={selectedChain.name}>
                {selectedChain.name}
              </span>
              {selectedChain.params?.model?.trim() && (
                <span className="mt-0.5 block truncate text-micro text-gray-400 dark:text-gray-500">
                  {getNaiModelDisplayLabel(selectedChain.params.model)}
                </span>
              )}
            </span>
          ) : (
            <span className="min-w-0 flex-1 truncate text-gray-400 dark:text-gray-500">{t(placeholder)}</span>
          )}
        </button>
        {selectedChain && onClear && (
          <button
            type="button"
            disabled={disabled}
            aria-label={t('清除所选风格串')}
            title={t('清除')}
            onClick={onClear}
            className="mr-1 mt-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
      <StyleChainPickerDialog
        open={open}
        title={title}
        chains={chains}
        selectedId={selectedChain?.id}
        zIndex={zIndex}
        onSelect={async chain => {
          await onSelect(chain);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
};

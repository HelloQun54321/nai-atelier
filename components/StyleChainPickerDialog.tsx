import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Folder, Heart, Image as ImageIcon, Layers, LoaderCircle, Shuffle, Sparkles, Tag, User, X } from 'lucide-react';
import type { PromptChain } from '../types';
import { t, useLanguage } from '../services/i18n';
import { getCustomChainTags } from '../services/chainTags';
import { getChainFolderIds } from '../services/chainFolders';
import { useChainFolders } from '../services/useChainFolders';
import { chainReferenceSummary } from '../services/chainReferenceBadges';
import { collectionSnapshot, ensureCollection, readLegacyFavoriteIds, subscribeCollection } from '../services/collectionFavorites';
import { getDirectoryDescendantIds } from '../services/directoryTree.mjs';
import { DEFAULT_NAI_MODEL, getSelectableNaiModels } from '../services/naiModels';
import { useNaiRuntime } from '../services/naiRuntime';
import { isPlaygroundChainId } from '../services/workspaceTabs';
import { createUuid } from '../services/id';
import { CloseButton, EmptyState, ToolbarButton, ToolbarSearch, isUntestedChain } from './DesignSystem';
import { GalleryModelBadge } from './GalleryModelBadge';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { useMobileHistoryLayer } from './MobileUI';
import { usePromptLibrary } from './PromptLibraryAccess';
import { SmartImage } from './SmartImage';
import { ToolbarCountBadge } from './ToolbarCountBadge';
import { FilterPanelFooter, FilterToggleButton, TOOLBAR_FIELD_CLASS, TOOLBAR_LABEL_CLASS, ToolbarPopover } from './ToolbarPopover';
import { isTopmostModal, useModalA11y } from './useModalA11y';

type StyleSortOption = 'updated_desc' | 'updated_asc' | 'created_desc' | 'created_asc' | 'name_asc' | 'name_desc' | 'random';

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
  /** 弹窗内可选顶部附加项（例如「新建风格串」快捷入口）。 */
  leadingAction?: React.ReactNode;
  onSelect: (chain: PromptChain) => void | Promise<void>;
  onClose: () => void;
}

/** 全站统一的风格串选择弹窗：带缩略图网格 + 搜索 + 文件夹/收藏/封面/模型/参考图/未实测/标签/排序完整筛选。 */
export const StyleChainPickerDialog: React.FC<StyleChainPickerDialogProps> = ({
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
  const allChains = suppliedChains ?? library?.chains ?? [];
  const folderStore = useChainFolders(open);
  const dialogRef = useModalA11y<HTMLDivElement>(open);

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
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const legacyFavRef = useRef<Set<string>>(new Set());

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

  const folderOptions = useMemo(() => {
    if (!folderStore.ready || folderStore.error) return [];
    return folderStore.state.folders;
  }, [folderStore.ready, folderStore.error, folderStore.state.folders]);

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let unclassified = 0;
    const nodeList = folderOptions.map(folder => ({ id: folder.id, name: folder.name, parentId: folder.parentId ?? null }));
    for (const folder of folderOptions) counts.set(folder.id, 0);
    for (const chain of styleChains) {
      const ids = metaById.get(chain.id)?.folderIds || [];
      if (!ids.length) {
        unclassified += 1;
        continue;
      }
      for (const folder of folderOptions) {
        const descendants = getDirectoryDescendantIds(nodeList, folder.id);
        if (ids.some(id => descendants.has(id))) {
          counts.set(folder.id, (counts.get(folder.id) || 0) + 1);
        }
      }
    }
    return { total: styleChains.length, unclassified, counts };
  }, [folderOptions, styleChains, metaById]);

  const matchingFolderIds = useMemo(() => {
    if (!selectedFolder || selectedFolder === '*' || selectedFolder === '') return new Set<string>();
    const nodeList = folderOptions.map(folder => ({ id: folder.id, name: folder.name, parentId: folder.parentId ?? null }));
    return getDirectoryDescendantIds(nodeList, selectedFolder);
  }, [folderOptions, selectedFolder]);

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
      if (selectedFolder !== '*' && folderOptions.length > 0) {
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
    selectedFolder, folderOptions.length, matchingFolderIds,
    selectedTags, sortOption, randomOrder,
  ]);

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
    setRandomOrder(shuffleSeeded(styleChains, createUuid()));
    setSortOption('random');
  };

  const handleChoose = async (chain: PromptChain) => {
    if (isWorking) return;
    setPendingId(chain.id);
    try {
      await onSelect(chain);
    } finally {
      setPendingId(null);
    }
  };

  if (!open) return null;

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

          {/* 搜索 + 筛选栏 */}
          <div className="shrink-0 space-y-2 border-b border-gray-100 px-4 py-2.5 dark:border-gray-800/80">
            <div className="flex items-center gap-2">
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

            {/* 文件夹快捷筛选胶囊行 */}
            {folderOptions.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]" role="tablist" aria-label={t('文件夹筛选')}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedFolder === '*'}
                  onClick={() => setSelectedFolder('*')}
                  className={`mobile-touch inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${selectedFolder === '*'
                    ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700 dark:border-indigo-400/70 dark:bg-indigo-950/60 dark:text-indigo-200'
                    : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:text-gray-300'}`}
                >
                  <span>{t('全部')}</span>
                  <span className="tabular-nums opacity-65">{folderCounts.total}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedFolder === ''}
                  onClick={() => setSelectedFolder('')}
                  className={`mobile-touch inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${selectedFolder === ''
                    ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700 dark:border-indigo-400/70 dark:bg-indigo-950/60 dark:text-indigo-200'
                    : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:text-gray-300'}`}
                >
                  <span>{t('未归类')}</span>
                  <span className="tabular-nums opacity-65">{folderCounts.unclassified}</span>
                </button>
                {folderOptions.map(folder => {
                  const active = selectedFolder === folder.id;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedFolder(folder.id)}
                      className={`mobile-touch inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${active
                        ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700 dark:border-indigo-400/70 dark:bg-indigo-950/60 dark:text-indigo-200'
                        : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:text-gray-300'}`}
                    >
                      <Folder className="h-3 w-3 opacity-70" aria-hidden="true" />
                      <span>{folder.name}</span>
                      <span className="tabular-nums opacity-65">{folderCounts.counts.get(folder.id) || 0}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 缩略图网格 */}
          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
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
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {filteredChains.map(chain => {
                  const isCurrent = chain.id === currentChainId;
                  const isSelected = chain.id === selectedId || isCurrent;
                  const isPending = chain.id === pendingId;
                  const isFav = favorites.has(chain.id);
                  const meta = metaById.get(chain.id);
                  return (
                    <button
                      key={chain.id}
                      type="button"
                      disabled={isWorking || isCurrent}
                      aria-pressed={isSelected}
                      onClick={() => { void handleChoose(chain); }}
                      className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition ${isSelected
                        ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                        : 'border-gray-200 hover:border-indigo-300 dark:border-gray-800 dark:hover:border-indigo-500/70'} ${isCurrent ? 'opacity-65' : ''}`}
                    >
                      <div className="relative aspect-[2/3] w-full overflow-hidden bg-gray-100 dark:bg-gray-800/80">
                        {chain.previewImage ? (
                          <SmartImage
                            src={chain.previewImage}
                            alt={chain.name}
                            thumbnailVariant="thumb-480"
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                            containerClassName="h-full w-full"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center p-2.5 text-center">
                            <p className="line-clamp-5 break-words font-mono text-micro leading-relaxed text-gray-500 dark:text-gray-400">
                              {(chain.basePrompt || '').trim() || t('暂无提示词')}
                            </p>
                          </div>
                        )}
                        {isFav && (
                          <span aria-label={t('已收藏')} className="absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-rose-400 backdrop-blur-xs">
                            <Heart className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          </span>
                        )}
                        {(isSelected || isPending) && (
                          <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-white shadow">
                            {isPending ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1 bg-white p-2 dark:bg-gray-900">
                        <p className="truncate text-xs font-semibold text-gray-900 dark:text-gray-100">{chain.name}</p>
                        <div className="flex min-w-0 flex-wrap items-center gap-1">
                          {meta?.model && <GalleryModelBadge model={meta.model} />}
                          {meta && meta.vibes > 0 && (
                            <span className="rounded bg-gray-100 px-1 py-0.5 text-[10px] text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                              V {meta.vibes}
                            </span>
                          )}
                          {meta && meta.characterRefs > 0 && (
                            <span className="rounded bg-gray-100 px-1 py-0.5 text-[10px] text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                              R {meta.characterRefs}
                            </span>
                          )}
                          {isCurrent && (
                            <span className="ml-auto text-[10px] font-medium text-indigo-600 dark:text-indigo-300">{t('当前')}</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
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
      <div className={`flex min-w-0 items-center rounded-xl border border-gray-200 bg-white transition hover:border-indigo-300 dark:border-gray-700 dark:bg-gray-950 dark:hover:border-indigo-500 ${className}`}>
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-label={t(title)}
          onClick={() => setOpen(true)}
          className="mobile-touch flex min-h-9 min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-xs text-gray-800 disabled:opacity-50 dark:text-gray-100"
        >
          {selectedChain?.previewImage ? (
            <SmartImage
              src={selectedChain.previewImage}
              alt=""
              thumbnailVariant="thumb-480"
              className="h-6 w-6 rounded object-cover"
              containerClassName="h-6 w-6 shrink-0 overflow-hidden rounded"
            />
          ) : (
            <Layers className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
          )}
          <span className={`min-w-0 flex-1 truncate ${selectedChain ? 'font-medium' : 'text-gray-400 dark:text-gray-500'}`}>
            {selectedChain ? selectedChain.name : t(placeholder)}
          </span>
        </button>
        {selectedChain && onClear && (
          <button
            type="button"
            disabled={disabled}
            aria-label={t('清除所选风格串')}
            title={t('清除')}
            onClick={onClear}
            className="mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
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

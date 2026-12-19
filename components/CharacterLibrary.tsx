import { useGalleryFrostedCaption } from '../services/appearancePreferences';
import { collectionSnapshot, collectionTargetActive, ensureCollection, readLegacyFavoriteIds, subscribeCollection, toggleCollectionTarget } from '../services/collectionFavorites';
import { t, useLanguage, getLanguage } from '../services/i18n';
import { PressRevealSurface } from './PressRevealSurface';
import { ViewableImage } from './ImageLightbox';
import { useImageRatios } from './useImageRatios';
import { appearanceScrollBehavior } from '../services/appearancePreferences';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { NAIParams, PromptChain } from '../types';
import { compilePrompt } from '../services/promptUtils';
import { characterSlotFromLibraryChain } from '../services/promptLibraryEntries';
import { compareLibraryTags } from '../services/tagLibrary';
import { drawLibraryIndices } from '../services/libraryRandom';
import { IMPORT_SESSION_KEY } from '../services/metadataService';
import {
  CharacterDictionaryEntry,
  normalizeTagQuery,
  CharacterDictionarySort,
  getCharacterDictionaryEntriesAt,
  searchCharacterDictionary,
  getCharacterDictionaryEntries,
  filterCharacterDictionaryEntries,
  getCharacterDictionaryPage,
} from '../services/tagDictionary';
import { useConfirmDialog } from './ConfirmDialog';
import { ImageActivityContext, SmartImage } from './SmartImage';
import { MobileOverflowMenu } from './MobileUI';
import { DetailImageStage, DetailSidePanel } from './DetailPanel';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { IMAGE_CARD_ACTION_CLASS, IMAGE_CARD_ACTION_TONE, ImageShareActions, ImageShareOverlay } from './ImageShareActions';
import { ImageCardActions } from './ImageCardActions';
import { getMobileOriginalUrl } from '../services/mobileImageCache';
import { mobileGalleryClassName, mobileGalleryStyle, useMobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { ShortestColumnMasonry, useMasonryColumnCount } from './ShortestColumnMasonry';
import { Check, ChevronDown, CircleUserRound, Copy, Dice5, FlaskConical, Heart, LoaderCircle, Pencil, Plus, Settings2, Tag, Trash2, UserRound } from 'lucide-react';
import { CloseButton, InlineSpinner, PageSpinner, ToolbarButton, ToolbarLink, ToolbarSearch, WorkspaceChrome, WorkspaceToolbar, EmptyState } from './DesignSystem';
import { useModalA11y } from './useModalA11y';
import { FilterPanelFooter, FilterToggleButton, TOOLBAR_FIELD_CLASS, TOOLBAR_LABEL_CLASS, ToolbarPopover } from './ToolbarPopover';
import { ToolbarCountBadge } from './ToolbarCountBadge';
import { DanbooruCover } from './DanbooruCover';
import { TagSelectionBar } from './TagSelectionBar';
import { useGallerySelectionAnchor } from './useGallerySelectionAnchor';
import { useRestoreListAnchor } from './useRestoreListAnchor';
import { useGalleryLoadMore } from './useGalleryLoadMore';
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import { useCatalogGroupBrowser } from './CatalogGroups';
import { buildCharacterVariantIndex, groupCharacterVariantKeys, resolveCharacterVariantMembershipKeys, characterVariantFavoriteTarget, type CharacterVariantFavorite } from '../services/characterVariants';
import { createUuid } from '../services/id';
import { ChainInfoModal, type ChainInfoUpdate, UpdateChainInfo } from './chain/ChainInfoModal';

const CATALOG_MARKER = '__character_catalog__';
const getDanbooruPostsUrl = (tagName: string) =>
  `https://danbooru.donmai.us/posts?tags=${encodeURIComponent(tagName.trim().replace(/\s+/g, '_'))}`;
const DEFAULT_PARAMS: NAIParams = {
  width: 832,
  height: 1216,
  steps: 28,
  scale: 5,
  sampler: 'k_euler_ancestral',
  seed: undefined,
  qualityToggle: true,
  ucPreset: 4,
  characters: [],
};

type CharacterTab = 'all' | 'catalog' | 'custom';
type GachaMode = 'mixed' | 'catalog' | 'custom';

interface CharacterCard {
  key: string;
  kind: 'catalog' | 'custom';
  name: string;
  tagName?: string;
  chinese?: string;
  postCount?: number;
  matchReason?: string;
  previewImage?: string;
  chain?: PromptChain;
}

interface CharacterCardGroup { id: string; representative: CharacterCard; members: CharacterCard[] }

interface CharacterLibraryProps {
  selectionFocusEnabled?: boolean;
  tagAssistEnabled?: boolean;
  onTagAssistEnabledChange?: (enabled: boolean) => void;
  chains: PromptChain[];
  chainsLoading?: boolean;
  chainsError?: string;
  onRetryChains?: () => void;
  onCreate: (name: string, description: string, type: 'character') => void;
  onSelect: (id: string) => void;
  onUpdateChain: UpdateChainInfo;
  onCreateCatalogOverride?: (data: Partial<PromptChain>, creationId: string) => Promise<string>;
  onDelete: (id: string) => Promise<void> | void;
  onNavigateToPlayground: () => void;
  notify: (message: string, type?: 'success' | 'error') => void;
  returnTargetId?: string;
}

const LazyImage = SmartImage;

const getCharacterGroupKey = (group: CharacterCardGroup) => group.id;

const compiledPromptCache = new WeakMap<PromptChain, string>();
const getCompiledChainPrompt = (chain: PromptChain): string => {
  let cached = compiledPromptCache.get(chain);
  if (cached === undefined) {
    cached = compilePrompt(chain, chain.variableValues?.subject || '');
    compiledPromptCache.set(chain, cached);
  }
  return cached;
};

/** 角色卡片（React.memo）：缓存提示词与变体收藏，配合稳定回调避免单卡操作触发全列表重渲染。 */
const CharacterLibraryCard = React.memo(function CharacterLibraryCard({
  card,
  familyId,
  familyCount,
  isExpanded,
  selected,
  dimmed,
  measuredRatio,
  masonry,
  dragEnabled,
  linkVariantFavorites,
  groupCatalogReady,
  favoriteVariants,
  promptText,
  notify,
  onToggleFamily,
  onToggleSelect,
  onOpenLightbox,
  onEditCatalog,
  onEditCustom,
  onDeleteCustom,
  onFavoriteChange,
  onCandidateChange,
  onImageLoad,
  onDragStart,
  onDragEnd,
}: {
  card: CharacterCard;
  familyId?: string;
  familyCount?: number;
  isExpanded: boolean;
  selected: boolean;
  dimmed: boolean;
  measuredRatio?: number;
  masonry: boolean;
  dragEnabled: boolean;
  linkVariantFavorites: boolean;
  groupCatalogReady: boolean;
  favoriteVariants?: CharacterVariantFavorite[];
  promptText: string;
  notify: (message: string, type?: 'success' | 'error') => void;
  onToggleFamily: (familyId: string) => void;
  onToggleSelect: (card: CharacterCard) => void;
  onOpenLightbox: (card: CharacterCard) => void;
  onEditCatalog: (card: CharacterCard) => void;
  onEditCustom: (chain: PromptChain) => void;
  onDeleteCustom: (card: CharacterCard) => void;
  onFavoriteChange: (card: CharacterCard) => void;
  onCandidateChange: (key: string, candidate: { id: number; sampleUrl: string; width?: number; height?: number } | null) => void;
  onImageLoad: (key: string, width: number, height: number) => void;
  onDragStart: (event: React.DragEvent<HTMLElement>, key: string) => void;
  onDragEnd: () => void;
}) {
  const handleCardCandidateChange = useCallback(
    (candidate: { id: number; sampleUrl: string; width?: number; height?: number } | null) => onCandidateChange(card.key, candidate),
    [onCandidateChange, card.key],
  );
  const handleCardImageLoad = useCallback(
    (width: number, height: number) => onImageLoad(card.key, width, height),
    [onImageLoad, card.key],
  );
  const handleCardFavoriteChange = useCallback(() => onFavoriteChange(card), [onFavoriteChange, card]);
  const handleCardEditCatalog = useCallback(() => onEditCatalog(card), [onEditCatalog, card]);
  const favoriteRecipe = useMemo(
    () => ({ prompt: promptText, negativePrompt: card.chain?.negativePrompt, params: card.chain?.params }),
    [promptText, card.chain?.negativePrompt, card.chain?.params],
  );
  const hasFamily = Boolean(familyId && familyCount);

  return (
    <PressRevealSurface
      as="article"
      draggable={dragEnabled}
      onDragStart={event => onDragStart(event, card.key)}
      onDragEnd={onDragEnd}
      data-gallery-work-id={card.key}
      data-safe-mode-work="true"
      data-return-item-id={card.kind === 'custom' ? card.chain?.id : undefined}
      role="button"
      aria-label={hasFamily ? t(isExpanded ? '收起角色变体：{0}' : '展开角色变体：{0}', [card.name]) : t('选择角色：{0}', [card.name])}
      aria-expanded={hasFamily ? isExpanded : undefined}
      tabIndex={0}
      onClick={() => (familyId ? onToggleFamily(familyId) : onToggleSelect(card))}
      onKeyDown={event => {
        if (event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        if (familyId) onToggleFamily(familyId);
        else onToggleSelect(card);
      }}
      aria-pressed={selected}
      className={`appearance-group mobile-gallery-item gallery-image-card gallery-card-visual group relative flex-col overflow-hidden rounded-2xl border bg-white transition-[filter,box-shadow,border-color] duration-150 cursor-pointer dark:bg-gray-850 ${dimmed ? 'brightness-[.7]' : ''} ${selected ? 'border-indigo-500 ring-2 ring-indigo-500/20' : 'border-gray-200 hover:border-indigo-400 dark:border-gray-800 dark:hover:border-indigo-600'}`}
    >
      <div className="appearance-media mobile-gallery-frame relative md:aspect-[2/3] overflow-hidden bg-gray-200 dark:bg-gray-900" style={{ '--mobile-image-ratio': measuredRatio ? `${Math.round(measuredRatio * 1000)} / 1000` : '2 / 3' } as React.CSSProperties}>
        {card.kind === 'catalog' && card.tagName ? (
          <DanbooruCover
            tag={card.tagName}
            kind="character"
            alt={card.name}
            fixedSrc={card.previewImage}
            showSourceBadge={false}
            imageClassName={masonry && !measuredRatio ? 'h-full w-full object-contain' : undefined}
            notify={notify}
            favoritePending={linkVariantFavorites && !groupCatalogReady}
            favoriteVariants={favoriteVariants}
            favoriteRecipe={favoriteRecipe}
            onEdit={handleCardEditCatalog}
            onFavoriteChange={handleCardFavoriteChange}
            onCandidateChange={handleCardCandidateChange}
            onImageLoad={handleCardImageLoad}
          />
        ) : card.previewImage ? (
          <button className="h-full w-full" onClick={event => { event.stopPropagation(); onOpenLightbox(card); }}>
            <LazyImage src={card.previewImage} alt={card.name} className={masonry && !measuredRatio ? 'h-full w-full object-contain' : undefined} onLoad={event => onImageLoad(card.key, event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)} />
          </button>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-2 text-center text-gray-400">
            {card.kind === 'catalog' ? <Tag className="h-8 w-8" /> : <UserRound className="h-8 w-8" />}
            <span className="mt-2 text-meta">{t('暂无封面')}</span>
          </div>
        )}
        {card.kind === 'custom' && card.chain && <>
          <div data-card-action="true" data-image-action-left className="hover-reveal-md absolute left-2 top-2 z-20">
            <button type="button" aria-label={t('删除这个自定义角色')} title={t('删除')} onClick={event => { event.stopPropagation(); onDeleteCustom(card); }} className={`${IMAGE_CARD_ACTION_CLASS} ${IMAGE_CARD_ACTION_TONE.delete} inline-flex items-center justify-center`}><Trash2 className="h-4 w-4" /></button>
          </div>
          <ImageCardActions>
            {card.previewImage && <ImageShareActions variant="card" className="flex-col" imageUrl={getMobileOriginalUrl(card.previewImage)} filename={`character-${card.name}.png`} notify={notify} favorite={{ imageUrl: card.previewImage, sourceType: 'character', sourceId: card.chain?.id || card.key, title: card.name, prompt: card.chain?.basePrompt, negativePrompt: card.chain?.negativePrompt, params: card.chain?.params }} />}
            <button type="button" aria-label={t('编辑自定义角色信息')} title={t('编辑信息')} onClick={event => { event.stopPropagation(); onEditCustom(card.chain!); }} className={`hover-reveal-md ${IMAGE_CARD_ACTION_CLASS} inline-flex shrink-0 items-center justify-center transition`}><Pencil className="h-4 w-4" /></button>
          </ImageCardActions>
        </>}
        {selected && (
          <div className="pointer-events-none absolute inset-0 z-10 border-4 border-indigo-500/80" />
        )}
      </div>
      <div className="gallery-card-caption p-3">
        <div className="flex items-center justify-between gap-1.5">
          <h2 data-safe-mode-title="true" className="truncate text-sm font-bold text-gray-900 dark:text-white" title={card.name}>{selected && <Check aria-hidden="true" className="mr-1 inline h-3 w-3 text-indigo-600 dark:text-indigo-400" strokeWidth={4} />}{hasFamily ? <button type="button" aria-label={t('选择角色：{0}', [card.name])} aria-pressed={selected} onClick={event => { event.stopPropagation(); onToggleSelect(card); }} className="max-w-full truncate text-left">{card.name}</button> : card.name}</h2>
          {card.kind === 'custom' ? (
            <span className="gallery-card-badge flex-none rounded bg-indigo-50 px-1.5 py-0.5 text-micro font-semibold text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">{t('自定义')}</span>
          ) : (
            <span className="gallery-card-badge flex-none rounded bg-gray-100 px-1.5 py-0.5 text-micro font-medium text-gray-500 dark:bg-gray-800 dark:text-gray-400">Danbooru</span>
          )}
        </div>
        {hasFamily && <div className="mt-1 flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-300">{t('{0} 种形态', [familyCount!])}<ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 ${isExpanded ? 'rotate-180' : ''}`} /></div>}
        {card.kind === 'catalog' ? <>
          <div data-safe-mode-title="true" className="mt-0.5 truncate font-mono text-micro text-gray-400" title={card.tagName}>{card.tagName}</div>
          <div className="gallery-card-meta mt-1 flex items-center justify-between gap-1 text-micro">
            <span className="text-gray-500">{t('作品 {0}', [(card.postCount || 0).toLocaleString(getLanguage())])}</span>
            {card.matchReason && <span className="gallery-card-badge truncate rounded bg-gray-100 px-1.5 py-0.5 text-gray-500 dark:bg-gray-700 dark:text-gray-300" title={t('匹配：{0}', [card.matchReason])}>{t('匹配：{0}', [card.matchReason])}</span>}
          </div>
        </> : (card.chain?.basePrompt || card.chain?.description) ? (
          <div className="gallery-card-meta mt-1 flex items-center justify-between gap-1.5 text-micro">
            <div className="truncate font-mono text-gray-400 dark:text-gray-500" title={card.chain?.basePrompt || card.chain?.description || ''}>
              {card.chain?.basePrompt || card.chain?.description}
            </div>
          </div>
        ) : null}
      </div>
    </PressRevealSurface>
  );
});

export const CharacterLibrary: React.FC<CharacterLibraryProps> = ({
  chains,
  chainsLoading = false,
  chainsError = '',
  onRetryChains,
  onCreate,
  onUpdateChain,
  onCreateCatalogOverride,
  onDelete,
  onNavigateToPlayground,
  notify,
  returnTargetId,
  selectionFocusEnabled = true,
  tagAssistEnabled = true,
  onTagAssistEnabledChange,
}) => {
  const language = useLanguage();
  const active = React.useContext(ImageActivityContext);
  const imageDisplay = useMobileImageDisplayPreferences('characters');
    // 瀑布流（masonry 布局时）：封面按真实宽高比完整显示，最短列分配互相补齐。
    const [cardRatios, updateImageRatio] = useImageRatios('character');
    const candidateRatioByCard = React.useRef(new Map<string, string>());
    const updateCandidateRatio = React.useCallback((key: string, candidate: { id: number; sampleUrl: string; width?: number; height?: number } | null) => {
      if (!candidate) { candidateRatioByCard.current.delete(key); return; }
      if (!(Number.isFinite(candidate.width) && candidate.width! > 0 && Number.isFinite(candidate.height) && candidate.height! > 0)) return;
      const identity = JSON.stringify([candidate.id, candidate.sampleUrl]);
      if (candidateRatioByCard.current.get(key) === identity) return;
      candidateRatioByCard.current.set(key, identity);
      updateImageRatio(key, candidate.width!, candidate.height!);
    }, [updateImageRatio]);
    const frostedCaption = useGalleryFrostedCaption();
    const cardRatiosRef = React.useRef(cardRatios);
    cardRatiosRef.current = cardRatios;
    const estimateCharacterCardHeight = React.useCallback((card: CharacterCard, columnWidth: number) => {
      const ratio = cardRatiosRef.current[card.key] || 2 / 3;
      const imageHeight = Math.max(1, columnWidth) / Math.max(0.1, ratio);
      return imageHeight + (frostedCaption ? 2 : 82);
    }, [frostedCaption]);
    const cardActionsRef = useRef<{
      toggleFamily: (id: string) => void;
      toggleSelect: (card: CharacterCard) => void;
      setLightbox: (card: CharacterCard | null) => void;
      editCatalog: (card: CharacterCard) => void;
      editCustom: (chain: PromptChain) => void;
      deleteCustom: (card: CharacterCard) => Promise<void>;
      favoriteChange: (card: CharacterCard) => void;
      dragProps: (key: string) => React.HTMLAttributes<HTMLElement>;
    }>({
      toggleFamily: () => {},
      toggleSelect: () => {},
      setLightbox: () => {},
      editCatalog: () => {},
      editCustom: () => {},
      deleteCustom: async () => {},
      favoriteChange: () => {},
      dragProps: () => ({}),
    });
    const handleCardToggleFamily = useCallback((id: string) => cardActionsRef.current.toggleFamily(id), []);
    const handleCardToggleSelect = useCallback((card: CharacterCard) => cardActionsRef.current.toggleSelect(card), []);
    const handleCardOpenLightbox = useCallback((card: CharacterCard) => cardActionsRef.current.setLightbox(card), []);
    const handleCardEditCatalog = useCallback((card: CharacterCard) => cardActionsRef.current.editCatalog(card), []);
    const handleCardEditCustom = useCallback((chain: PromptChain) => cardActionsRef.current.editCustom(chain), []);
    const handleCardDeleteCustom = useCallback((card: CharacterCard) => { void cardActionsRef.current.deleteCustom(card); }, []);
    const handleCardFavoriteChange = useCallback((card: CharacterCard) => cardActionsRef.current.favoriteChange(card), []);
    const handleCardDragStart = useCallback((event: React.DragEvent<HTMLElement>, key: string) => {
      cardActionsRef.current.dragProps(key).onDragStart?.(event);
    }, []);
    const handleCardDragEnd = useCallback((event: React.DragEvent<HTMLElement>) => {
      cardActionsRef.current.dragProps('').onDragEnd?.(event);
    }, []);
    const handleCardDragEndNoArg = useCallback(() => {
      handleCardDragEnd({} as React.DragEvent<HTMLElement>);
    }, [handleCardDragEnd]);
    const renderCharacterCard = (card: CharacterCard, family?: CharacterCardGroup) => {
      const selected = selectedKeys.has(card.key);
      const dragEnabled = Boolean(groups.cardDragProps(card.key).draggable);
      return (
        <CharacterLibraryCard
          key={card.key}
          card={card}
          familyId={family?.id}
          familyCount={family?.members.length}
          isExpanded={Boolean(family && expandedFamilies.has(family.id))}
          selected={selected}
          dimmed={selectionFocusEnabled && selectedKeys.size > 0 && !selected}
          measuredRatio={cardRatios[card.key]}
          masonry={imageDisplay.layout === 'masonry'}
          dragEnabled={dragEnabled}
          linkVariantFavorites={linkVariantFavorites}
          groupCatalogReady={groupCatalogReady}
          favoriteVariants={card.tagName ? favoriteVariantsByTag.get(card.tagName) : undefined}
          promptText={cardPromptText(card)}
          notify={notify}
          onToggleFamily={handleCardToggleFamily}
          onToggleSelect={handleCardToggleSelect}
          onOpenLightbox={handleCardOpenLightbox}
          onEditCatalog={handleCardEditCatalog}
          onEditCustom={handleCardEditCustom}
          onDeleteCustom={handleCardDeleteCustom}
          onFavoriteChange={handleCardFavoriteChange}
          onCandidateChange={updateCandidateRatio}
          onImageLoad={updateImageRatio}
          onDragStart={handleCardDragStart}
          onDragEnd={handleCardDragEndNoArg}
        />
      );
    };

  const confirmAction = useConfirmDialog();
  const [infoChain, setInfoChain] = useState<PromptChain | null>(null);
  const [infoCatalog, setInfoCatalog] = useState<{ tag: string; name: string } | undefined>();
  const catalogCreates = useRef(new Map<string, { creationId: string; data: Partial<PromptChain>; id?: string }>());
  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [sort, setSort] = useState<CharacterDictionarySort>(() => {
    const saved = localStorage.getItem('nai_character_sort');
    return saved === 'least' || saved === 'name-asc' || saved === 'name-desc' ? saved : 'popular';
  });
  const [loadedCatalog, setLoadedCatalog] = useState<CharacterDictionaryEntry[]>([]);
  const [searchResults, setSearchResults] = useState<CharacterDictionaryEntry[]>([]);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [pageCount, setPageCount] = useState(0);
  const [nextPage, setNextPage] = useState(0);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [searchLoading, setSearchLoading] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [searchError, setSearchError] = useState('');
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const legacyCustomFavorites = useRef(new Set<string>());
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      const next = readLegacyFavoriteIds('nai_character_favorites');
      readLegacyFavoriteIds('nai_chain_favs').forEach(id => next.add(`custom:${id}`));
      legacyCustomFavorites.current = new Set([...next].filter(id => id.startsWith('custom:')));
      return next;
    }
    catch { return new Set(); }
  });
  // 收藏条目的展示快照（名字/中文名/作品数）：词库是无限分页加载的，"只看收藏"若只在
  // 已加载子集里过滤，未加载页的收藏将永远不可见。收藏时把条目信息落一份快照，
  // 筛选时直接按收藏清单渲染，不再依赖"恰好加载到那一页"。
  const [favoriteDetails, setFavoriteDetails] = useState<Record<string, { name?: string; chinese?: string; postCount?: number }>>(() => {
    try { return JSON.parse(localStorage.getItem('nai_character_favorite_details') || '{}'); }
    catch { return {}; }
  });
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const groupKeys = useMemo(() => [...selectedKeys], [selectedKeys]);
  const [groupCatalog, setGroupCatalog] = useState<CharacterDictionaryEntry[]>([]);
  const [groupLoading, setGroupLoading] = useState(false);
  const [groupError, setGroupError] = useState(false);
  const [groupRetry, setGroupRetry] = useState(0);
  const [groupLimit, setGroupLimit] = useState(60);
  const [groupCatalogReady, setGroupCatalogReady] = useState(false);
  const [expandedFamilies, setExpandedFamilies] = useState(() => new Set<string>());
  const toggleFamily = (id: string) => setExpandedFamilies(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const [linkVariantFavorites, setLinkVariantFavorites] = useState(() => localStorage.getItem('nai_character_link_variant_favorites') !== 'false');
  const [collectionReady, setCollectionReady] = useState(false);
  const [variantBackfillBusy, setVariantBackfillBusy] = useState(false);
  const [variantBackfillError, setVariantBackfillError] = useState('');
  const [variantBackfillRetry, setVariantBackfillRetry] = useState(0);
  const backfillRunning = useRef(false), backfillAttempted = useRef(new Set<string>()), backfillFailed = useRef(new Set<string>());
  const backfillMounted = useRef(true);
  useEffect(() => { backfillMounted.current = true; return () => { backfillMounted.current = false; }; }, []);
  const variantIndex = useMemo(() => groupCatalogReady ? buildCharacterVariantIndex(groupCatalog) : new Map<string, readonly CharacterDictionaryEntry[]>(), [groupCatalogReady, groupCatalog]);
  const characterChains = useMemo(() => chains.filter(chain => chain.type === 'character'), [chains]);
  const catalogChains = useMemo(() => characterChains.filter(chain => chain.tags?.includes(CATALOG_MARKER)), [characterChains]);
  const customChains = useMemo(() => characterChains.filter(chain => !chain.tags?.includes(CATALOG_MARKER)), [characterChains]);
  const customCatalogKnown = !chainsLoading && !chainsError || customChains.length > 0;
  const catalogKeys = useMemo(() => groupCatalogReady && !groupLoading && !groupError && customCatalogKnown
    ? [...groupCatalog.map(entry => `catalog:${entry.name}`), ...customChains.map(chain => `custom:${chain.id}`)] : undefined,
  [groupCatalogReady, groupLoading, groupError, groupCatalog, customChains, customCatalogKnown]);
  const catalogSourceCount = useMemo(() => groupCatalogReady && !groupLoading && !groupError ? new Set(groupCatalog.map(entry => `catalog:${entry.name}`).filter(key => key.length <= 512 && /^catalog:[^\u0000-\u001f\u007f]+$/u.test(key) && key.slice(8).trim())).size : undefined, [groupCatalogReady, groupLoading, groupError, groupCatalog]);
  const customSourceCount = useMemo(() => customCatalogKnown ? new Set(customChains.map(chain => `custom:${chain.id}`).filter(key => key.length <= 512 && /^custom:[^\u0000-\u001f\u007f]+$/u.test(key) && key.slice(7).trim())).size : undefined, [customChains, customCatalogKnown]);
  const sourceGroups = useMemo(() => [
    { id: '#source:catalog', name: 'danbooru', matches: (key: string) => key.startsWith('catalog:'), count: catalogSourceCount },
    { id: '#source:custom', name: t('自定义'), matches: (key: string) => key.startsWith('custom:'), count: customSourceCount },
  ], [catalogSourceCount, customSourceCount, language]);
  const resolveMembershipKeys = useCallback((keys: readonly string[]) => {
    if (keys.some(key => key.startsWith('catalog:')) && (!groupCatalogReady || groupLoading || groupError)) {
      throw new Error(t(groupError ? '角色 Tag 目录加载失败，请重试' : '角色目录加载中，请稍后重试'));
    }
    return resolveCharacterVariantMembershipKeys(keys, variantIndex);
  }, [groupCatalogReady, groupLoading, groupError, variantIndex, language]);
  const groups = useCatalogGroupBrowser('character', groupKeys, notify, 'character', catalogKeys, { virtualGroups: sourceGroups, resolveMembershipKeys });
  // 手机：角色库设置收进「更多」，用受控开关从菜单打开同一个面板。
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const [showFavOnly, setShowFavOnly] = useState(false);
  const tab: CharacterTab = groups.activeGroup === '#source:catalog' ? 'catalog' : groups.activeGroup === '#source:custom' ? 'custom' : 'all';
  const customSource = tab === 'custom';
  const grouped = groups.activeGroup !== '*';
  const isLoading = customSource ? chainsLoading : !grouped && (searchTerm.trim() ? !groupCatalogReady && searchLoading : catalogLoading);
  const resultError = customSource ? chainsError : !grouped && (searchTerm.trim() ? !groupCatalogReady && searchError : catalogError);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [gachaMode, setGachaMode] = useState<GachaMode>(() => {
    const saved = localStorage.getItem('nai_character_gacha_mode');
    return saved === 'catalog' || saved === 'custom' ? saved : 'mixed';
  });
  const drawMode: GachaMode = tab === 'all' ? gachaMode : tab;
  const [gachaCount, setGachaCount] = useState<6 | 12 | 24>(() => {
    const saved = Number(localStorage.getItem('nai_character_gacha_count'));
    return saved === 6 || saved === 24 ? saved : 12;
  });
  const [gachaCards, setGachaCards] = useState<CharacterCard[] | null>(null);
  const [isGachaLoading, setIsGachaLoading] = useState(false);
  const persistedCatalog = useMemo(() => new Map(catalogChains.map(chain => [(chain.params._characterCatalogTag || chain.basePrompt).trim().toLowerCase(), chain])), [catalogChains]);
  const [lightboxCard, setLightbox] = useState<CharacterCard | null>(null);
  const lightboxChain = lightboxCard?.kind === 'catalog' ? persistedCatalog.get((lightboxCard.tagName || '').toLowerCase()) : customChains.find(chain => chain.id === lightboxCard?.chain?.id);
  const lightbox = lightboxChain && lightboxCard ? { ...lightboxCard, name: lightboxCard.kind === 'custom' ? lightboxChain.name : lightboxCard.name, previewImage: lightboxChain.previewImage, chain: lightboxChain } : lightboxCard;
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  // P2-17：新建角色模态的焦点管理（移入 / Tab 圈禁 / 关闭后归还）；
  // 移动详情层的焦点管理已内置在 MobileDetailView 内。
  const createDialogRef = useModalA11y<HTMLDivElement>(showCreate);
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridColumns = useMasonryColumnCount(imageDisplay, undefined, scrollRef, undefined, false, Boolean(lightbox));
  const sentinelRef = useRef<HTMLDivElement>(null);
  const catalogGenerationRef = useRef(0);
  const searchGenerationRef = useRef(0);
  const recentGachaRef = useRef<number[][]>([]);
  const gachaGenerationRef = useRef(0);
  const leaveGacha = useCallback(() => {
      gachaGenerationRef.current++;
      setFocusedKey(null);
      setGachaCards(null);
      setIsGachaLoading(false);
  }, []);
  useEffect(() => () => { gachaGenerationRef.current++; }, []);
  useEffect(() => { leaveGacha(); recentGachaRef.current = []; setGroupLimit(60); scrollRef.current?.scrollTo({ top: 0 }); }, [groups.activeGroup, leaveGacha]);
  useEffect(() => {
    if (groupCatalogReady) { setGroupLoading(false); return; }
    let current = true; setGroupLoading(true); setGroupError(false);
    void getCharacterDictionaryEntries().then(entries => { if (current) { setGroupCatalog(entries); setGroupCatalogReady(true); } })
      .catch(() => { if (current) { setGroupError(true); notify('角色 Tag 目录加载失败', 'error'); } })
      .finally(() => { if (current) setGroupLoading(false); });
    return () => { current = false; };
  }, [groupCatalogReady, groupRetry, notify]);
  useEffect(() => { setGroupLimit(60); }, [searchTerm, tab, showFavOnly, sort, groups.state]);
  const [loadMoreError, setLoadMoreError] = useState('');

  // 新建角色 / 图片灯箱等模态：Esc 关闭。新建表单内没有依赖 Esc 取消的中间状态，
  // 直接关闭即可；灯箱同理。
  useEffect(() => {
    if (!showCreate && !lightbox) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (showCreate) { setShowCreate(false); return; }
      setLightbox(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showCreate, lightbox]);

  const groupedCatalogPool = useMemo(() => groupCatalog.filter(entry => groups.matches(`catalog:${entry.name}`)).sort((a, b) => b.postCount - a.postCount || a.name.localeCompare(b.name)), [groupCatalog, groups.matches]);
  const groupedCustomPool = useMemo(() => customChains.filter(chain => groups.matches(`custom:${chain.id}`)), [customChains, groups.matches]);
  const drawCatalogTotal = grouped ? groupedCatalogPool.length : catalogTotal;
  const drawCustomChains = grouped ? groupedCustomPool : customChains;
  const drawReady = !grouped || groups.ready && !groups.error && (drawMode === 'custom' || groupCatalogReady && !groupLoading && !groupError);
  const drawAvailable = drawMode === 'custom' ? drawCustomChains.length : grouped && drawMode === 'mixed' ? drawCustomChains.length + drawCatalogTotal : drawCatalogTotal;
  const editCatalog = (card: CharacterCard) => {
    const tag = card.tagName!;
    const identity = { tag, name: card.name };
    setInfoCatalog(identity);
    setInfoChain(card.chain || { id: createUuid(), userId: '', type: 'character', name: card.name, description: '', tags: [CATALOG_MARKER], basePrompt: tag, negativePrompt: '', modules: [], params: { ...DEFAULT_PARAMS, _characterCatalogTag: tag }, variableValues: { subject: '' }, createdAt: 0, updatedAt: 0 });
    setLightbox(null);
  };
  const saveInfo = async (id: string, updates: ChainInfoUpdate) => {
    if (!infoCatalog || !infoChain) { await onUpdateChain(id, updates); return; }
    const tag = infoCatalog.tag;
    const existing = persistedCatalog.get(tag.toLowerCase());
    const patch = { ...updates, name: infoCatalog.name, basePrompt: tag, params: { ...(existing || infoChain).params, _characterCatalogTag: tag } };
    if (existing) { await onUpdateChain(existing.id, patch); return; }
    let pending = catalogCreates.current.get(tag);
    const data = { ...infoChain, ...patch, tags: [...new Set([...updates.tags, CATALOG_MARKER])] };
    if (!pending) { pending = { creationId: createUuid(), data }; catalogCreates.current.set(tag, pending); }
    if (!pending.id) {
      if (!onCreateCatalogOverride) throw new Error('角色保存不可用');
      pending.id = await onCreateCatalogOverride(pending.data, pending.creationId);
    }
    if (JSON.stringify(pending.data) !== JSON.stringify(data)) await onUpdateChain(pending.id, { ...patch, negativePrompt: data.negativePrompt, previewImage: data.previewImage || '', variableValues: data.variableValues });
  };


  useEffect(() => {
    localStorage.setItem('nai_character_sort', sort);
    const generation = ++catalogGenerationRef.current;
    setCatalogLoading(true);
    setCatalogError('');
    setNextPage(0);
    setPageCount(0);
    leaveGacha();
    getCharacterDictionaryPage(0, sort)
      .then(result => {
        if (generation !== catalogGenerationRef.current) return;
        setLoadedCatalog(result.entries);
        setCatalogTotal(result.total);
        setPageCount(result.pageCount);
        setNextPage(1);
      })
      .catch(error => {
        if (generation !== catalogGenerationRef.current) return;
        setCatalogError('角色 Tag 目录加载失败');
        console.warn('Character tag catalog is unavailable:', error);
        notify('角色 Tag 目录加载失败', 'error');
      })
      .finally(() => generation === catalogGenerationRef.current && setCatalogLoading(false));
  }, [sort, catalogRetry]);

  // 旧收藏没有展示快照：进入"只看收藏"时按名字向本地词库逐个检索补齐（串行 + 间隔，避免压垮词库读取）。
  // 检索不到的（可能已从词库下架）记一个仅含名字的快照，避免每次进入都重复检索。
  useEffect(() => {
    if (!showFavOnly || searchTerm.trim()) return;
    const missing = Array.from(favorites).filter(key => key.startsWith('catalog:') && !favoriteDetails[key]);
    if (!missing.length) return;
    let cancelled = false;
    void (async () => {
      for (const key of missing) {
        if (cancelled) return;
        const tagName = key.slice('catalog:'.length);
        try {
          const results = await searchCharacterDictionary(tagName, 5, sort);
          if (cancelled) return;
          const entry = results.find(item => item.name === tagName)
            ?? results.find(item => item.name.toLowerCase() === tagName.toLowerCase());
          setFavoriteDetails(previous => {
            if (previous[key] || cancelled) return previous;
            const next = {
              ...previous,
              [key]: entry
                ? { name: entry.name, chinese: entry.chinese, postCount: entry.postCount }
                : { name: tagName },
            };
            try { localStorage.setItem('nai_character_favorite_details', JSON.stringify(next)); } catch { /* 配额满时保留会话内状态 */ }
            return next;
          });
        } catch {
          return; // 词库检索失败：中止本轮，下次进入筛选时继续补
        }
        await new Promise(resolve => window.setTimeout(resolve, 120));
      }
    })();
    return () => { cancelled = true; };
  }, [showFavOnly, searchTerm, favorites, favoriteDetails, sort]);

  useEffect(() => {
    const query = searchTerm.trim();
    const generation = ++searchGenerationRef.current;
    if (grouped || !query) {
      setSearchResults([]);
      // 清空搜索词时必须复位 loading：在途请求的 finally 会被上面递增的代际守卫拦下，不复位就永久转圈
      setSearchLoading(false);
      setSearchError('');
      return;
    }
    setSearchLoading(true);
    setSearchError('');
    const timer = window.setTimeout(() => {
      getCharacterDictionaryEntries().then(entries => filterCharacterDictionaryEntries(entries, query, sort))
        .then(results => generation === searchGenerationRef.current && setSearchResults(results))
        .catch(error => { if (generation === searchGenerationRef.current) setSearchError('角色 Tag 目录加载失败'); console.warn('Character tag search failed:', error); })
        .finally(() => generation === searchGenerationRef.current && setSearchLoading(false));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [grouped, searchTerm, sort, catalogRetry]);

  const loadMore = useCallback(async () => {
    if (grouped || searchTerm.trim()) { setGroupLimit(value => value + 60); return; }
    if (isLoadingMore || nextPage >= pageCount || searchTerm.trim() || gachaCards) return;
    setLoadMoreError('');
    const generation = catalogGenerationRef.current;
    setIsLoadingMore(true);
    try {
      const result = await getCharacterDictionaryPage(nextPage, sort);
      if (generation !== catalogGenerationRef.current) return;
      setLoadedCatalog(previous => [...previous, ...result.entries]);
      setNextPage(result.page + 1);
    } catch (error) {
      if (generation !== catalogGenerationRef.current) return;
      // 失败也要对用户可见，而不是由哨兵在后台静默反复重试。
      setLoadMoreError('加载更多角色失败，请稍后重试');
      notify('加载更多角色失败，请稍后重试', 'error');
      console.warn('Character tag catalog loadMore failed:', error);
    } finally {
      if (generation === catalogGenerationRef.current) setIsLoadingMore(false);
    }
  }, [grouped, gachaCards, isLoadingMore, nextPage, pageCount, searchTerm, sort, notify]);


  const catalogToCard = useCallback((entry: CharacterDictionaryEntry): CharacterCard => {
    const chain = persistedCatalog.get(entry.name.toLowerCase());
    return {
      key: `catalog:${entry.name}`,
      kind: 'catalog',
      name: entry.chinese || entry.name,
      tagName: entry.name,
      chinese: entry.chinese,
      postCount: entry.postCount,
      matchReason: entry.matchReason,
      previewImage: chain?.previewImage,
      chain,
    };
  }, [persistedCatalog]);

  const customToCard = useCallback((chain: PromptChain): CharacterCard => ({
    key: `custom:${chain.id}`,
    kind: 'custom',
    name: chain.name,
    previewImage: chain.previewImage,
    chain,
  }), []);

  const ungroupedCards = useMemo(() => {
    if (gachaCards) return gachaCards.flatMap(card => {
      if (card.kind === 'catalog') {
        const chain = persistedCatalog.get((card.tagName || '').toLowerCase());
        return [{ ...card, chain, previewImage: chain?.previewImage }];
      }
      const current = customChains.find(chain => chain.id === card.chain?.id);
      return current ? [customToCard(current)] : [];
    });
    const query = deferredSearchTerm.trim().toLowerCase();
    // "只看收藏"（无搜索词时）以收藏清单为准渲染：词库是无限分页加载的，按"已加载子集"
    // 过滤会让未加载页的收藏永远显示不出来。自定义角色取本地链，词库角色取已加载条目 →
    // 收藏快照 → 按键名兜底（名称/封面来自本地已有角色链）。
    if (showFavOnly && !query) {
      const customByKey = new Map(customChains.map(chain => [`custom:${chain.id}`, customToCard(chain)]));
      const loadedByName = new Map([...loadedCatalog, ...groupedCatalogPool].map(entry => [entry.name, entry]));
      const cards: CharacterCard[] = [];
      for (const key of favorites) {
        if (key.startsWith('custom:')) {
          if (tab === 'catalog') continue;
          const customCard = customByKey.get(key);
          if (customCard) cards.push(customCard);
          continue;
        }
        if (!key.startsWith('catalog:')) continue;
        if (tab === 'custom') continue;
        const tagName = key.slice('catalog:'.length);
        const loaded = loadedByName.get(tagName);
        if (loaded) {
          cards.push(catalogToCard(loaded));
          continue;
        }
        const snapshot = favoriteDetails[key];
        const chain = persistedCatalog.get(tagName.toLowerCase());
        cards.push({
          key,
          kind: 'catalog',
          name: snapshot?.chinese || snapshot?.name || tagName,
          tagName,
          chinese: snapshot?.chinese,
          postCount: snapshot?.postCount,
          previewImage: chain?.previewImage,
          chain,
        });
      }
      return cards.sort((left, right) => compareLibraryTags(left, right, sort));
    }
    const catalog = (grouped || query && groupCatalogReady ? filterCharacterDictionaryEntries(groupedCatalogPool, deferredSearchTerm, sort) : query ? searchResults : loadedCatalog).map(catalogToCard);
    const custom = customChains
      .filter(chain => !query || chain.name.toLowerCase().includes(query) || chain.basePrompt.toLowerCase().includes(query))
      .map(customToCard)
      .sort((left, right) => compareLibraryTags(left, right, sort));
    let cards = tab === 'catalog' ? catalog : tab === 'custom' ? custom : [...custom, ...catalog];
    if (showFavOnly) cards = cards.filter(card => favorites.has(card.key));
    return cards;
  }, [grouped, groupedCatalogPool, catalogToCard, customChains, customToCard, favoriteDetails, favorites, gachaCards, loadedCatalog, persistedCatalog, searchResults, deferredSearchTerm, showFavOnly, sort, tab, groupCatalogReady]);
  const groupCards = useMemo(() => grouped && !groups.ready && !customSource ? [] : ungroupedCards.filter(card => groups.matches(card.key)), [grouped, groups.ready, customSource, ungroupedCards, groups.matches]);
  const cardGroups = useMemo((): CharacterCardGroup[] => {
    const eligible = new Map<string, CharacterCard>();
    if (!gachaCards && tab !== 'custom') {
      const candidates = new Map<string, CharacterDictionaryEntry>();
      for (const card of groupCards) {
        if (card.kind !== 'catalog' || !card.tagName) continue;
        for (const entry of variantIndex.get(normalizeTagQuery(card.tagName)) || []) {
          if (groups.matches('catalog:' + entry.name) && (!showFavOnly || favorites.has('catalog:' + entry.name))) candidates.set(entry.name, entry);
        }
      }
      for (const entry of filterCharacterDictionaryEntries([...candidates.values()], deferredSearchTerm, sort)) {
        const card = catalogToCard(entry); eligible.set(card.key, card);
      }
    }
    for (const card of groupCards) if (!eligible.has(card.key)) eligible.set(card.key, card);
    return groupCharacterVariantKeys(groupCards.map(card => card.key), variantIndex, new Set(eligible.keys())).map(group => ({
      id: group.id, representative: eligible.get(group.representativeKey)!, members: group.memberKeys.map(key => eligible.get(key)!),
    }));
  }, [gachaCards, tab, groups.matches, showFavOnly, favorites, deferredSearchTerm, sort, catalogToCard, groupCards, variantIndex]);
  const visibleGroups = (grouped || Boolean(deferredSearchTerm.trim())) && !gachaCards ? cardGroups.slice(0, groupLimit) : cardGroups;
  const localPagination = grouped || Boolean(deferredSearchTerm.trim());
  const hasMoreVisible = localPagination ? cardGroups.length > groupLimit : nextPage < pageCount;
  useGalleryLoadMore(scrollRef, sentinelRef, !gachaCards && hasMoreVisible && !loadMoreError && !isLoading && !isLoadingMore && !resultError, () => { void loadMore(); }, '800px', localPagination ? groupLimit : nextPage);
  useEffect(() => { setLoadMoreError(''); }, [sort, groups.activeGroup, searchTerm]);
  const visibleCards = visibleGroups.flatMap(group => expandedFamilies.has(group.id) ? group.members : [group.representative]);
  const renderCharacterGroup = (group: CharacterCardGroup) => group.members.length < 2 ? renderCharacterCard(group.representative) : <div key={group.id} data-character-family={group.id} role="group" aria-label={t('角色变体：{0}', [group.representative.name])} className="flex min-w-0 flex-col gap-4">
    {renderCharacterCard(group.representative, group)}
    {expandedFamilies.has(group.id) && <div data-character-variants={group.id} className="flex min-w-0 flex-col gap-4">{group.members.slice(1).map(card => renderCharacterCard(card))}</div>}
  </div>;
  const estimateCharacterGroupHeight = React.useCallback(
    (group: CharacterCardGroup, width: number) => (expandedFamilies.has(group.id) ? group.members : [group.representative]).reduce((height, card, index) => height + estimateCharacterCardHeight(card, width) + (index ? 16 : 0), 0),
    [expandedFamilies, estimateCharacterCardHeight],
  );
  const resultKey = JSON.stringify([searchTerm, tab, showFavOnly, sort, groups.activeGroup]);
  useRestoreListAnchor(scrollRef, returnTargetId, `${visibleCards.length}:${isLoading ? 1 : 0}`, resultKey);
  const selectionAnchor = useGallerySelectionAnchor(scrollRef, scrollRef, focusedKey && selectedKeys.has(focusedKey) ? focusedKey : null, React.useContext(ImageActivityContext), selectionFocusEnabled);
  const onScrollRestore = useKeepAliveScrollRestore(scrollRef, 'characters', { skipRestore: selectionAnchor.hasAnchor, resetKey: resultKey, onReset: selectionAnchor.clearAnchor });

  useEffect(() => {
    const catalogTagsById = new Map(catalogChains.map(chain => [chain.id, (chain.params._characterCatalogTag || chain.basePrompt).trim()]));
    const sync = () => setFavorites(previous => {
      const next = new Set(previous);
      const groups = new Map<string, boolean>();
      for (const item of collectionSnapshot()) {
        if (!["character"].includes(item.sourceType || '') || !item.sourceId) continue;
        const catalogTag = catalogTagsById.get(item.sourceId.startsWith('catalog:') ? item.sourceId.slice(8) : item.sourceId);
        const id = catalogTag ? 'catalog:' + catalogTag : item.sourceId!.startsWith('catalog:') || item.sourceId!.startsWith('custom:') ? item.sourceId! : customChains.some(chain => chain.id === item.sourceId) ? 'custom:' + item.sourceId : 'catalog:' + item.sourceId;
        groups.set(id, Boolean(groups.get(id) || !item.archived));
      }
      groups.forEach((active, id) => active ? next.add(id) : next.delete(id));
      for (const chain of customChains) {
        const key = `custom:${chain.id}`;
        const active = groups.has(key) ? groups.get(key)! : chain.previewImage ? collectionTargetActive({ imageUrl: chain.previewImage, sourceType: 'character', sourceId: chain.id }) : legacyCustomFavorites.current.has(key);
        if (active) next.add(key); else next.delete(key);
      }
      return next;
    });
    sync(); return subscribeCollection(sync);
  }, [customChains, catalogChains]);

  const toggleFavorite = (card: CharacterCard, active?: boolean) => {
    const wasFavorite = !(active ?? !favorites.has(card.key));
    setFavorites(previous => {
      const next = new Set(previous);
      if (wasFavorite) next.delete(card.key); else next.add(card.key);
      localStorage.setItem('nai_character_favorites', JSON.stringify([...next]));
      return next;
    });
    setFavoriteDetails(previous => {
      if (wasFavorite) {
        if (!(card.key in previous)) return previous;
        const next = { ...previous };
        delete next[card.key];
        try { localStorage.setItem('nai_character_favorite_details', JSON.stringify(next)); } catch { /* 配额满时保留会话内状态 */ }
        return next;
      }
      if (card.kind !== 'catalog' || !card.tagName) return previous;
      const next = { ...previous, [card.key]: { name: card.tagName, chinese: card.chinese, postCount: card.postCount } };
      try { localStorage.setItem('nai_character_favorite_details', JSON.stringify(next)); } catch { /* 配额满时保留会话内状态 */ }
      return next;
    });
  };

  /** 已保存角色取完整配方，尚无个人覆写的词库角色直接取原 Tag（按链对象 WeakMap 缓存）。 */
  const cardPromptText = useCallback((card: CharacterCard): string => (
    card.chain ? getCompiledChainPrompt(card.chain) : card.tagName || card.name
  ), []);

  // 按角色变体族缓存 favoriteVariants 数组，避免每次渲染对每张卡重建数组并重跑 compilePrompt。
  const favoriteVariantsByTag = useMemo(() => {
    const map = new Map<string, CharacterVariantFavorite[]>();
    if (!linkVariantFavorites || !variantIndex.size) return map;
    const builtByFamily = new Map<readonly CharacterDictionaryEntry[], CharacterVariantFavorite[]>();
    for (const family of variantIndex.values()) {
      if (family.length <= 1) continue;
      let built = builtByFamily.get(family);
      if (!built) {
        built = family.map(entry => {
          const chain = persistedCatalog.get(entry.name.toLowerCase());
          return {
            tag: entry.name,
            title: entry.chinese || entry.name,
            fixedSrc: chain?.previewImage,
            prompt: chain ? getCompiledChainPrompt(chain) : entry.name,
            negativePrompt: chain?.negativePrompt,
            params: chain?.params,
          };
        });
        builtByFamily.set(family, built);
      }
      for (const entry of family) {
        if (!map.has(entry.name)) map.set(entry.name, built);
      }
    }
    return map;
  }, [linkVariantFavorites, variantIndex, persistedCatalog]);

  const favoriteVariants = (card: CharacterCard): CharacterVariantFavorite[] | undefined => (
    card.tagName ? favoriteVariantsByTag.get(card.tagName) : undefined
  );

  const backfillLatest = useRef({ enabled: false, favorites, variantIndex, persistedCatalog });
  backfillLatest.current = { enabled: active && linkVariantFavorites, favorites, variantIndex, persistedCatalog };
  useEffect(() => {
    if (!active || collectionReady) return;
    let current = true;
    void ensureCollection().then(() => { if (current) setCollectionReady(true); })
      .catch(error => { if (current) setVariantBackfillError(error instanceof Error ? error.message : '读取收藏失败'); });
    return () => { current = false; };
  }, [active, collectionReady, variantBackfillRetry]);
  useEffect(() => {
    if (!active || !linkVariantFavorites || !groupCatalogReady || !collectionReady || backfillRunning.current) return;
    backfillRunning.current = true; setVariantBackfillBusy(true);
    void (async () => {
      while (backfillMounted.current && backfillLatest.current.enabled) {
        const latest = backfillLatest.current;
        let next: readonly CharacterDictionaryEntry[] | undefined;
        for (const key of latest.favorites) {
          if (!key.startsWith('catalog:')) continue;
          const family = latest.variantIndex.get(normalizeTagQuery(key.slice(8)));
          if (family && family.length > 1 && !backfillAttempted.current.has(family[0].name)) { next = family; break; }
        }
        if (!next) break;
        const familyKey = next[0].name;
        backfillAttempted.current.add(familyKey);
        const variants = next.map(entry => {
          const chain = latest.persistedCatalog.get(entry.name.toLowerCase());
          return { tag: entry.name, title: entry.chinese || entry.name, fixedSrc: chain?.previewImage, prompt: chain ? compilePrompt(chain, chain.variableValues?.subject || '') : entry.name, negativePrompt: chain?.negativePrompt, params: chain?.params };
        });
        try {
          await toggleCollectionTarget(characterVariantFavoriteTarget({ imageUrl: '', sourceType: 'character', sourceId: variants[0].tag, title: variants[0].title }, variants), true);
        } catch (error) {
          backfillFailed.current.add(familyKey);
          if (backfillMounted.current) setVariantBackfillError(error instanceof Error ? error.message : '补齐角色变体收藏失败');
        }
      }
    })().finally(() => { backfillRunning.current = false; if (backfillMounted.current) setVariantBackfillBusy(false); });
  }, [active, linkVariantFavorites, groupCatalogReady, collectionReady, favorites, variantIndex, persistedCatalog, variantBackfillRetry]);

  const copyCharacter = async (card: CharacterCard) => {
    await navigator.clipboard.writeText(cardPromptText(card));
    notify(card.chain ? '完整角色提示词已复制' : '角色 Tag 已复制');
  };

  const buildCharacterSlot = (card: CharacterCard) => {
    if (card.chain) {
      const slot = characterSlotFromLibraryChain(card.chain);
      return {
        ...slot,
        name: card.name || slot.name,
        x: 0.5,
        y: 0.5,
      };
    }
    return {
      name: card.name,
      prompt: cardPromptText(card),
      negativePrompt: '',
      x: 0.5,
      y: 0.5,
    };
  };

  /** 送往实验室独立角色槽（保留当前全局画风、参数与已锁定角色）。 */
  const sendToPlayground = (card: CharacterCard) => {
    const slot = buildCharacterSlot(card);
    sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify({
      mode: 'append-character',
      prompt: slot.prompt || cardPromptText(card),
      negativePrompt: slot.negativePrompt || '',
      params: {
        characters: [{ id: createUuid(), ...slot }],
      },
    }));
    onNavigateToPlayground();
  };

  /** 当前选中的卡片集合；key 与卡片 key 一致（catalog:tagName / custom:chainId），
   *  跨搜索/抽卡/切换 Tab 保持选中。 */
  const selectedCards = useMemo(() => {
    const cardMap = new Map<string, CharacterCard>();
    selectedKeys.forEach(key => {
      if (key.startsWith('catalog:')) {
        const tagName = key.slice('catalog:'.length);
        const chain = persistedCatalog.get(tagName.toLowerCase());
        cardMap.set(key, { key, kind: 'catalog', name: chain?.name || tagName, tagName, chain });
      } else if (key.startsWith('custom:')) {
        const id = key.slice('custom:'.length);
        const chain = customChains.find(candidate => candidate.id === id);
        if (chain) cardMap.set(key, { key, kind: 'custom', name: chain.name, previewImage: chain.previewImage, chain });
      }
    });
    return [...selectedKeys].map(k => cardMap.get(k)).filter((c): c is CharacterCard => Boolean(c));
  }, [customChains, persistedCatalog, selectedKeys]);

  const toggleSelect = (card: CharacterCard) => {
    if (!selectedKeys.has(card.key)) setFocusedKey(card.key);
    setSelectedKeys(previous => {
      const next = new Set(previous);
      if (next.has(card.key)) next.delete(card.key); else next.add(card.key);
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedKeys(new Set());
  };

  /** 批量复制：各角色按单卡语义取提示词，英文逗号拼接 */
  const copyAllSelected = async () => {
    if (selectedCards.length === 0) return;
    await navigator.clipboard.writeText(selectedCards.map(cardPromptText).join(', '));
    notify(`已复制 ${selectedCards.length} 个角色提示词`);
  };

  /** 选中角色送往独立槽位，默认交给 AI 构图且保留当前全局画风；手动站位在实验室设置。 */
  const importAllSelected = () => {
    if (selectedCards.length === 0) return;
    const count = selectedCards.length;
    const characters = selectedCards.map((card, idx) => ({
      id: `char-${Date.now()}-${idx}`,
      ...buildCharacterSlot(card),
    }));

    sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify({
      mode: 'append-character',
      prompt: '',
      negativePrompt: '',
      params: {
        characters,
        useCoords: false,
      },
    }));
    clearSelection();
    notify(`已把 ${count} 个角色分配至独立槽位送往实验室`);
    onNavigateToPlayground();
  };
  const drawGacha = async () => {
    if (!drawReady || isGachaLoading || (drawMode !== 'custom' && drawAvailable <= 0)) return;
    if (drawMode === 'custom' && drawCustomChains.length === 0) {
      notify('还没有自定义还原角色', 'error');
      return;
    }
    const generation = ++gachaGenerationRef.current;
    setFocusedKey(null);
    setIsGachaLoading(true);
    setSearchTerm('');
    localStorage.setItem('nai_character_gacha_mode', gachaMode);
    localStorage.setItem('nai_character_gacha_count', String(gachaCount));
    try {
      const customCards = [...drawCustomChains].sort(() => Math.random() - 0.5).slice(0, gachaCount).map(customToCard);
      let customTarget = drawMode === 'custom' ? gachaCount : drawMode === 'mixed' ? Math.min(customCards.length, Math.max(1, Math.round(gachaCount * 0.25))) : 0;
      const catalogTarget = Math.min(drawCatalogTotal, gachaCount - customTarget);
      if (grouped && drawMode === 'mixed') customTarget += Math.min(customCards.length - customTarget, gachaCount - customTarget - catalogTarget);
      const indices = drawLibraryIndices(drawCatalogTotal, catalogTarget, 'mixed', recentGachaRef.current);
      const entries = grouped ? indices.map(index => groupedCatalogPool[index]) : indices.length ? await getCharacterDictionaryEntriesAt(indices) : [];
      const cards = [...customCards.slice(0, customTarget), ...entries.map(catalogToCard)].sort(() => Math.random() - 0.5);
      if (generation !== gachaGenerationRef.current) return;
      setGachaCards(cards);
      recentGachaRef.current = [...recentGachaRef.current, indices].slice(-5);
      scrollRef.current?.scrollTo({ top: 0, behavior: appearanceScrollBehavior() });
    } catch (error) {
      if (generation !== gachaGenerationRef.current) return;
      console.warn('Character gacha failed:', error);
      notify('角色抽卡失败', 'error');
    } finally {
      if (generation === gachaGenerationRef.current) setIsGachaLoading(false);
    }
  };

  const deleteCustom = async (card: CharacterCard) => {
    if (card.kind !== 'custom' || !card.chain || !await confirmAction({
      rememberKey: 'character.delete',
      title: `删除“${card.name}”？`,
      message: '该自定义角色还原及其本地预览将被永久删除，此操作无法撤销。',
      confirmLabel: '确认删除',
      tone: 'danger',
    })) return;
    try {
      await onDelete(card.chain.id);
    } catch {
      notify('删除失败，请稍后重试', 'error');
      return;
    }
    setLightbox(current => current?.key === card.key ? null : current);
    setSelectedKeys(previous => {
      const next = new Set(previous);
      next.delete(card.key);
      return next;
    });
    notify('自定义角色已删除');
  };

  cardActionsRef.current = {
    toggleFamily,
    toggleSelect,
    setLightbox,
    editCatalog,
    editCustom: chain => { setInfoCatalog(undefined); setInfoChain(chain); },
    deleteCustom,
    favoriteChange: card => toggleFavorite(card, collectionSnapshot().some(item => item.sourceType === 'character' && item.sourceId === (card.tagName || card.chain?.id || card.key) && !item.archived)),
    dragProps: groups.cardDragProps,
  };

  const submitCreate = () => {
    const name = newName.trim();
    if (!name) return;
    onCreate(name, newDescription.trim(), 'character');
    setShowCreate(false);
    setNewName('');
    setNewDescription('');
  };

  return (
    <div className="workspace-canvas relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-gray-50 dark:bg-gray-900">
       {infoChain && <ChainInfoModal key={infoChain.id} chain={infoChain} tagAssistEnabled={tagAssistEnabled} onTagAssistEnabledChange={onTagAssistEnabledChange} catalogIdentity={infoCatalog} onSave={saveInfo} onClose={() => { setInfoChain(null); setInfoCatalog(undefined); }} notify={notify} />}
       <WorkspaceChrome>
<WorkspaceToolbar>
         {groups.toolbar}
         <ToolbarPopover title={t("筛选角色")} width={320} count={Number(showFavOnly) + Number(sort !== 'popular')}>
           {close => <div className="space-y-3.5">
             <FilterToggleButton active={showFavOnly} tone="rose" icon={<Heart className={showFavOnly ? 'fill-current' : ''} />} onClick={() => { setShowFavOnly(value => !value); leaveGacha(); }}>{t('只看收藏')}</FilterToggleButton>
             <label className={TOOLBAR_LABEL_CLASS}>{t("排序")}<select aria-label={t("角色排序")} value={sort} onChange={event => { setSort(event.target.value as CharacterDictionarySort); leaveGacha(); }} className={TOOLBAR_FIELD_CLASS}><option value="popular">{searchTerm.trim() ? t("相关性优先 · 热度高") : t("热度从高到低")}</option><option value="least">{searchTerm.trim() ? t("相关性优先 · 热度低") : t("热度从低到高")}</option><option value="name-asc">{t("名称 A → Z")}</option><option value="name-desc">{t("名称 Z → A")}</option></select></label>
             <FilterPanelFooter onReset={() => { setShowFavOnly(false); setSort('popular'); leaveGacha(); }} resetDisabled={!showFavOnly && sort === 'popular'}>
               {gachaCards && <button type="button" onClick={() => { leaveGacha(); close(); }} className="text-xs font-semibold text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white">{t("返回完整目录")}</button>}
             </FilterPanelFooter>
           </div>}
         </ToolbarPopover>
         <ToolbarSearch value={searchTerm} loading={!customSource && isLoading} trailing={(!showFavOnly || collectionReady) && (!isLoading && !resultError) && (!grouped || groups.ready && (customSource || groupCatalogReady && !groupError)) && (grouped || !(!searchTerm.trim() && !gachaCards && !showFavOnly && tab !== 'custom' && nextPage === 0)) && <ToolbarCountBadge inline total={!grouped && !showFavOnly && !searchTerm.trim() && !gachaCards ? catalogTotal + customChains.length : groupCards.length} loaded={visibleCards.length} />} onChange={event => { setSearchTerm(event.target.value); leaveGacha(); }} placeholder={t("搜索角色、作品或 Tag")} containerClassName="min-w-0 flex-1 md:max-w-none!" />
         <div className="flex flex-none items-center gap-2 max-md:hidden">
           <ToolbarButton aria-label={gachaCards ? t("再抽一批") : t("随机抽卡")} onClick={() => void drawGacha()} disabled={!drawReady || isGachaLoading || drawAvailable <= 0} className="mobile-touch" tone="neutral">{isGachaLoading ? <LoaderCircle className="animate-spin" /> : <Dice5 />}<span className="toolbar-responsive-label hidden md:inline">{gachaCards ? t("再抽一批") : t("随机抽卡")}</span></ToolbarButton>
           <ToolbarPopover label={t("角色库设置")} title={t("角色库设置")} icon={<Settings2 />} iconOnly iconTone="ghost" open={mobileSettingsOpen} onOpenChange={setMobileSettingsOpen} width={320}>
             <label className="mobile-touch mb-3 flex items-center gap-2 text-sm dark:text-white"><input type="checkbox" checked={linkVariantFavorites} onChange={event => { const enabled = event.target.checked; if (enabled) { backfillAttempted.current.clear(); backfillFailed.current.clear(); setVariantBackfillError(''); } setLinkVariantFavorites(enabled); localStorage.setItem('nai_character_link_variant_favorites', String(enabled)); }} />{t('同角色变体联动收藏')}</label>
             {/* 补齐提示占用固定高度槽位，提示以 absolute 叠在槽位内，出现/消失不推动下方抽卡设置 */}
             {linkVariantFavorites && variantBackfillBusy && <p role="status" className="sr-only">{t('正在补齐已有角色收藏…')}</p>}
             {(linkVariantFavorites || !collectionReady) && variantBackfillError && <div role="alert" className="mb-3 text-xs text-red-500">{t(variantBackfillError)}<button type="button" disabled={variantBackfillBusy} onClick={() => { for (const key of backfillFailed.current) backfillAttempted.current.delete(key); backfillFailed.current.clear(); setVariantBackfillError(''); setVariantBackfillRetry(value => value + 1); }}>{t('重试')}</button></div>}
             <div className="grid grid-cols-2 gap-3">
               <label className="text-sm font-semibold dark:text-white">{t("抽卡范围")}<select value={drawMode} disabled={tab !== 'all'} onChange={event => setGachaMode(event.target.value as GachaMode)} className={TOOLBAR_FIELD_CLASS}><option value="mixed">{t("Tag + 自定义")}</option><option value="catalog">{t("只抽角色 Tag")}</option><option value="custom">{t("只抽自定义")}</option></select></label>
               <label className="text-sm font-semibold dark:text-white">{t("数量")}<select value={gachaCount} onChange={event => setGachaCount(Number(event.target.value) as 6 | 12 | 24)} className={TOOLBAR_FIELD_CLASS}><option value={6}>{t("6 位")}</option><option value={12}>{t("12 位")}</option><option value={24}>{t("24 位")}</option></select></label>
             </div>
           </ToolbarPopover>
         </div>
         <ToolbarButton tone="primary" aria-label={t("新建自定义角色")} onClick={() => setShowCreate(true)} className="mobile-touch !px-2.5 md:!px-3"><Plus /><span className="toolbar-responsive-label hidden md:inline">{t("新建角色")}</span></ToolbarButton>
       {/* 手机顶栏只留搜索、筛选与新建；抽卡与角色库设置收进「更多」。 */}
          <MobileOverflowMenu className="md:hidden" items={[
            { label: gachaCards ? '再抽一批' : '随机抽卡', icon: <Dice5 />, onClick: () => void drawGacha(), disabled: !drawReady || isGachaLoading || drawAvailable <= 0 },
            { label: '角色库设置', icon: <Settings2 />, onClick: () => setMobileSettingsOpen(true) },
          ]} />
       </WorkspaceToolbar>

      </WorkspaceChrome>
      <div data-workspace-body className="flex min-h-0 flex-1 flex-col md:flex-row">{groups.navigation}
      <div className={`aitag-split relative grid min-h-0 min-w-0 flex-1 grid-cols-1 ${lightbox ? 'lg:grid-cols-[minmax(0,1fr)_460px]' : ''}`}>
      <div ref={scrollRef} onScroll={() => { selectionAnchor.onScroll(); onScrollRestore(); }} className={`${lightbox ? 'hidden lg:block' : 'block'} workspace-scroll-viewport relative min-w-0 overflow-y-auto p-4 pb-28 md:p-6 md:pb-24`}>
        {imageDisplay.layout === 'masonry' ? (
          <ShortestColumnMasonry<CharacterCardGroup>
            resetKey={resultKey}
            stableColumns
            items={visibleGroups}
            columns={gridColumns}
            getItemKey={getCharacterGroupKey}
            estimateItemHeight={estimateCharacterGroupHeight}
            renderItem={renderCharacterGroup}
          />
        ) : (
        <div className={`${mobileGalleryClassName(imageDisplay)} workspace-card-grid workspace-character-grid`} style={mobileGalleryStyle(imageDisplay, gridColumns)}>
          {visibleGroups.map(renderCharacterGroup)}
        </div>
        )}

        {gachaCards && (
          <div className="flex min-h-20 items-center justify-center py-6 text-sm text-gray-400">
            <ToolbarButton onClick={() => leaveGacha()}>{t('返回完整目录')}</ToolbarButton>
          </div>
        )}
        {!gachaCards && (
          <div ref={sentinelRef} className="flex min-h-20 items-center justify-center py-6 text-sm text-gray-400">
            {isLoadingMore ? <InlineSpinner label={t("正在加载更多角色…")} /> : loadMoreError ? <span role="alert">{t(loadMoreError)}<button type="button" onClick={() => void loadMore()}>{t("重试")}</button></span> : hasMoreVisible ? <button onClick={() => void loadMore()} className="rounded-full border border-gray-300 px-4 py-2 hover:border-indigo-400 hover:text-indigo-500 dark:border-gray-700">{t("加载更多")}</button> : catalogTotal ? t("已加载完整角色目录") : null}
          </div>
        )}
        {showFavOnly && !collectionReady && (variantBackfillError
          ? <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-500">{t(variantBackfillError)}<ToolbarButton onClick={() => { setVariantBackfillError(''); setVariantBackfillRetry(value => value + 1); }}>{t('重试')}</ToolbarButton></p>
          : visibleCards.length ? <InlineSpinner className="w-full py-2" /> : <PageSpinner />)}
        {/* 目录与分组常因同一词库缺失同时失败，合并为一行，重试同时重新读取两者。 */}
        {(resultError || !customSource && groupError) && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-500">{t(resultError || '角色 Tag 目录加载失败')}<ToolbarButton onClick={() => {
          if (resultError) { if (customSource) onRetryChains?.(); else setCatalogRetry(value => value + 1); }
          if (!customSource && groupError) setGroupRetry(value => value + 1);
        }}>{t('重试')}</ToolbarButton></p>}
        {isLoading && (customSource || !groupLoading) && (visibleCards.length ? <InlineSpinner className="w-full py-2" /> : <PageSpinner />)}
        {!customSource && !groupCatalogReady && !groupError && (visibleCards.length ? <InlineSpinner label={t('正在加载更多角色…')} className="w-full py-2" /> : <PageSpinner />)}
        {(!showFavOnly || collectionReady) && (!isLoading && !resultError) && (!grouped || groups.ready) && (customSource || groupCatalogReady && !groupError) && visibleCards.length === 0 && (
          <EmptyState
            title={t("没有找到符合条件的角色")}
            className="py-20"
            icon={<CircleUserRound aria-hidden="true" />}
          />
        )}
      </div>
      {lightbox && (
        <DetailSidePanel
          open
          title={lightbox.name || t("角色详情")}
          subInfo={lightbox.tagName}
          sensitiveTitle
          sourceUrl={lightbox.kind === 'catalog' && lightbox.tagName ? getDanbooruPostsUrl(lightbox.tagName) : undefined}
          onBack={() => setLightbox(null)}
          onClose={() => setLightbox(null)}
        >
          <div className="space-y-4">
            {lightbox.kind === 'catalog' && lightbox.tagName ? (
              <PressRevealSurface touchActions="bar" className="group relative overflow-hidden rounded-2xl bg-black/5 dark:bg-black/30" style={{ aspectRatio: cardRatios[lightbox.key] || 2 / 3 }}>
                <DanbooruCover tag={lightbox.tagName} kind="character" alt={lightbox.name} fixedSrc={lightbox.previewImage} showSourceBadge={false} imageClassName="w-full object-contain" notify={notify} onEdit={() => editCatalog(lightbox)} favoritePending={linkVariantFavorites && !groupCatalogReady} favoriteVariants={favoriteVariants(lightbox)} favoriteRecipe={{ prompt: cardPromptText(lightbox), negativePrompt: lightbox.chain?.negativePrompt, params: lightbox.chain?.params }} onFavoriteChange={() => toggleFavorite(lightbox, collectionSnapshot().some(item => item.sourceType === 'character' && item.sourceId === lightbox.tagName && !item.archived))} />
              </PressRevealSurface>
            ) : lightbox.previewImage ? (
              <DetailImageStage pressResetKey={lightbox.key}>
                <ViewableImage src={lightbox.previewImage} alt={lightbox.name} filename={`character-${lightbox.name}.png`} favorite={{ imageUrl: lightbox.previewImage, sourceType: 'character', sourceId: lightbox.chain?.id || lightbox.tagName || lightbox.key, title: lightbox.name, prompt: lightbox.chain?.basePrompt, negativePrompt: lightbox.chain?.negativePrompt, params: lightbox.chain?.params }} notify={notify} className="w-full max-h-[62vh] object-contain" data-safe-mode-ignore="true" />
                <ImageShareOverlay imageUrl={getMobileOriginalUrl(lightbox.previewImage)} filename={`character-${lightbox.name}.png`} favorite={{ imageUrl: lightbox.previewImage, sourceType: 'character', sourceId: lightbox.chain?.id || lightbox.tagName || lightbox.key, title: lightbox.name, prompt: lightbox.chain?.basePrompt, negativePrompt: lightbox.chain?.negativePrompt, params: lightbox.chain?.params }} notify={notify} />
              </DetailImageStage>
            ) : (
              <div className="flex aspect-[2/3] items-center justify-center rounded-2xl bg-black/5 text-sm text-gray-400 dark:bg-black/30">{t("暂无封面")}</div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <ToolbarButton tone="primary" className="mobile-touch flex-1 min-w-[8rem]" onClick={() => sendToPlayground(lightbox)}>
                <FlaskConical /><span>{t("导入实验室")}</span>
              </ToolbarButton>
              <ToolbarButton className="mobile-touch flex-1 min-w-[8rem]" onClick={() => void copyCharacter(lightbox)}>
                <Copy /><span>{t("复制角色提示词")}</span>
              </ToolbarButton>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {lightbox.kind === 'custom' ? (
                <ToolbarButton className="mobile-touch flex-1" onClick={() => { setInfoCatalog(undefined); setInfoChain(lightbox.chain!); setLightbox(null); }}>
                  <Pencil /><span>{t("编辑还原")}</span>
                </ToolbarButton>
              ) : (
                <>
                  <ToolbarButton className="mobile-touch flex-1" onClick={() => editCatalog(lightbox)}>
                    <Pencil /><span>{t("编辑角色信息")}</span>
                  </ToolbarButton>
                  <ToolbarLink href={getDanbooruPostsUrl(lightbox.tagName || '')} target="_blank" rel="noreferrer" className="mobile-touch">
                    Danbooru
                  </ToolbarLink>
                </>
              )}
            </div>
            {lightbox.chain?.description && (
              <p className="text-xs leading-relaxed text-gray-600 dark:text-gray-300">{lightbox.chain.description}</p>
            )}
            {lightbox.kind === 'custom' && (
              <div className="border-t border-gray-200 pt-3 dark:border-gray-800">
                <ToolbarButton tone="danger" className="mobile-touch w-full" onClick={() => void deleteCustom(lightbox)}>
                  <Trash2 /><span>{t("删除这个自定义角色")}</span>
                </ToolbarButton>
              </div>
            )}
          </div>
        </DetailSidePanel>
      )}
      </div>
      </div>
      <TagSelectionBar count={selectedCards.length} unit={t("个角色")} onClear={clearSelection} onGroup={groups.openAssignDialog} groupDisabled={!groups.canAssign} onCopy={copyAllSelected} onImport={importAllSelected} />

      {showCreate && (<ImagePreviewPortal>
        <div className="ui-backdrop-enter fixed inset-0 z-[1250] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setShowCreate(false)}>
          <div
            ref={createDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t("新建自定义还原角色")}
            className="appearance-panel ui-modal-enter w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-2xl dark:border-gray-800 dark:bg-gray-900"
            onClick={event => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">{t("新建自定义还原角色")}</h2>
              <CloseButton onClick={() => setShowCreate(false)} />
            </div>
            <input autoFocus value={newName} onChange={event => setNewName(event.target.value)} placeholder={t("角色名称，例如：穆宁雪")} className="mt-4 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-800 dark:bg-gray-900 dark:text-white" />
            <textarea value={newDescription} onChange={event => setNewDescription(event.target.value)} placeholder={t("简单描述（可选）")} className="mt-3 h-24 w-full resize-none rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-800 dark:bg-gray-900 dark:text-white" />
            <div className="mt-5 flex justify-end gap-2">
              <ToolbarButton onClick={() => setShowCreate(false)}>{t("取消")}</ToolbarButton>
              <ToolbarButton tone="primary" onClick={submitCreate} disabled={!newName.trim()}>{t("创建并编辑")}</ToolbarButton>
            </div>
          </div>
        </div>
      </ImagePreviewPortal>)}
    </div>
  );
};

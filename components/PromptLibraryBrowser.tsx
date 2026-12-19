import { promptLibraryHistoryImageUrl, type PromptLibraryPanelActions } from './PromptLibrary';
import {
  getEntryPurposes,
  getPromptPurposeCandidateStatus,
  normalizePromptPurposeId,
  PROMPT_PURPOSE_IDS,
  promptPurposeLabel,
  type PromptPurposeId,
} from '../services/promptPurposes.mjs';
import React, { useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, CopyPlus, FlaskConical, Folder, FolderCog, Heart, Image as ImageIcon, ImageOff, ImagePlus, Library, ListChecks, Pencil, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import type { LocalGenItem, PromptChain } from '../types';
import { t, useLanguage } from '../services/i18n';
import { getPromptCardBadges, getPromptCombinationInfo, getPromptEntryCopyText, isPromptLibraryCharacterProjection, librarySectionOf, promptLibraryEntryLabel } from '../services/promptLibraryEntries';
import { filterPromptBrowseEntries, normalizeBrowseText, promptBrowseEntries, promptBrowseSummary, type PromptBrowseScope } from '../services/promptLibraryBrowse';
import { EmptyState, IconButton, PageSpinner, ToolbarButton, ToolbarSearch } from './DesignSystem';
import { LibraryDialog, PromptLibraryReadStatus, usePromptLibrary, type PromptLibraryReadState } from './PromptLibraryAccess';
import { FilterPanelFooter, FilterToggleButton, TOOLBAR_FIELD_CLASS, TOOLBAR_LABEL_CLASS, ToolbarPopover } from './ToolbarPopover';
import { ToolbarOverflowMenu } from './ToolbarOverflowMenu';
import { SelectionActionMenu } from './SelectionActionMenu';
import { ToolbarCountBadge } from './ToolbarCountBadge';
import { PromptLibraryCard, PromptLibraryGallery } from './PromptLibraryCard';
import { useGallerySelectionAnchor } from './useGallerySelectionAnchor';
import { ImageActivityContext } from './SmartImage';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { HistoryImagePicker } from './HistoryImagePicker';
import { useMobileHistoryLayer } from './MobileUI';
import { bilingualOf } from '../services/contentRoll';
import { PromptLibraryCombinationDetail } from './PromptLibraryCombinationDetail';
import { PromptCombinationComposerDialog } from './PromptCombinationComposerDialog';
import { PromptLibraryDuplicatesDialog, PromptLibraryPackageDialog } from './PromptLibraryMaintenanceDialogs';
import { getCustomChainTags } from '../services/chainTags';
import { createDefaultPromptLibraryTree, getPromptLibraryDirectoryPath, getPromptLibraryEntryDirectoryIds, isPromptLibraryFragmentEntry, LEGACY_PROMPT_LIBRARY_DIRECTORY_IDS, selectPromptLibraryDirectoryEntries, type PromptLibraryTreeState } from '../services/promptLibraryTree.mjs';
import { PROMPT_LIBRARY_ENTRY_DRAG_TYPE, type PromptLibraryDirectorySelection } from './PromptLibraryDirectoryNavigation';
import { DirectoryTreeChecklist } from './DirectoryTreeChecklist';
import { getDirectoryDescendantIds } from '../services/directoryTree.mjs';
import { emptyPromptLibraryCategoryTree, projectPromptLibraryCategoryTree, promptLibraryCategoryLabel, type PromptLibraryCategoryTreeState } from '../services/promptLibraryCategoryTree';
import { PROMPT_LIBRARY_COMBINATION_DRAG_TYPE, type PromptLibraryCategorySelection } from './PromptLibraryCategoryNavigation';
import { PromptLibraryUnifiedNavigation } from './PromptLibraryUnifiedNavigation';
import { usePromptLibraryFavorites } from './usePromptLibraryFavorites';
import { usePromptLibraryCoverActions } from './usePromptLibraryCoverActions';
import type { PromptLibraryCoverGeneration } from '../services/promptLibraryCoverGeneration';
import { promptLibraryCoverContent, readLocalCoverImageFile } from '../services/promptLibraryCoverTemplate';
import { fetchPromptLibraryUsageSummary } from '../services/promptLibraryUsage';
import { useConfirmDialog } from './ConfirmDialog';
import {
  ReadingBookmarkEntry,
  toggleCardReadingBookmark,
  useReadingBookmarks,
} from '../services/readingBookmarks';
import { useReadingBookmarkTracker } from './useReadingBookmarkTracker';
import { ReadingBookmarkButton } from './ReadingBookmarkButton';

const VALID_SCOPES = ['items', 'saved'] as const;
const MEMORY_KEY = 'nai-prompt-library-browse';
const SCROLL_KEY = 'nai-prompt-library-browse-scroll';
const EXPANDED_KEY = 'nai-prompt-library-directories-expanded';
const CATEGORIES_EXPANDED_KEY = 'nai-prompt-library-combination-categories-expanded';

const readScroll = (): Partial<Record<PromptBrowseScope, number>> => {
  try {
    const value = JSON.parse(localStorage.getItem(SCROLL_KEY) || '{}');
    return Object.fromEntries(VALID_SCOPES.flatMap(key => Number.isFinite(value[key]) && value[key] >= 0 ? [[key, value[key]]] : []));
  } catch { return {}; }
};

export type PromptPurposeStatusFilter = 'all' | 'eligible' | 'unmarked' | 'mixed';

const normalizePurposeIds = (value: unknown): PromptPurposeId[] => {
  if (!Array.isArray(value)) return [];
  const normalized = new Set<string>();
  for (const id of value) {
    if (typeof id !== 'string') continue;
    const mapped = normalizePromptPurposeId(id);
    if ((PROMPT_PURPOSE_IDS as readonly string[]).includes(mapped)) normalized.add(mapped);
  }
  return PROMPT_PURPOSE_IDS.filter(id => normalized.has(id)) as PromptPurposeId[];
};

const normalizePurposeStatus = (value: unknown): PromptPurposeStatusFilter =>
  value === 'eligible' || value === 'unmarked' || value === 'mixed' ? value : 'all';

const readMemory = (directories: PromptLibraryTreeState): { scope: PromptBrowseScope; directoryIds: string[]; allDirectories: boolean; unclassified: boolean; favorites: boolean; combinationFavorites: boolean; combinationCategory: string | null; combinationUnclassified: boolean; purposes: PromptPurposeId[]; purposeStatus: PromptPurposeStatusFilter; sort: 'updated' | 'name' } => {
  try {
    const value = JSON.parse(localStorage.getItem(MEMORY_KEY) || '{}');
    const scope = VALID_SCOPES.includes(value.scope) ? value.scope : 'items';
    const candidateLegacyId = Object.hasOwn(LEGACY_PROMPT_LIBRARY_DIRECTORY_IDS, value.kind) ? LEGACY_PROMPT_LIBRARY_DIRECTORY_IDS[value.kind as keyof typeof LEGACY_PROMPT_LIBRARY_DIRECTORY_IDS] : '';
    const legacyId = directories.nodes.some(node => node.id === candidateLegacyId) ? candidateLegacyId : '';
    const hasDirectoryPreference = Array.isArray(value.directoryIds) || !!legacyId;
    const directoryIds = Array.isArray(value.directoryIds) ? value.directoryIds.filter((id: unknown) => typeof id === 'string') : legacyId ? [legacyId] : [];
    const unclassified = value.unclassified === true;
    const allDirectories = typeof value.allDirectories === 'boolean' ? (value.allDirectories || (!directoryIds.length && !unclassified)) : !hasDirectoryPreference;
    return { scope, favorites: value.favorites === true, combinationFavorites: value.combinationFavorites === true, combinationCategory: typeof value.combinationCategory === 'string' ? value.combinationCategory : null, combinationUnclassified: value.combinationUnclassified === true, directoryIds, allDirectories, unclassified, purposes: normalizePurposeIds(value.purposes), purposeStatus: normalizePurposeStatus(value.purposeStatus), sort: value.sort === 'name' ? 'name' : 'updated' };
  } catch { return { scope: 'items', favorites: false, combinationFavorites: false, combinationCategory: null, combinationUnclassified: false, directoryIds: [], allDirectories: true, unclassified: false, purposes: [], purposeStatus: 'all', sort: 'updated' }; }
};

export interface PromptLibraryBrowserProps extends PromptLibraryReadState {
  chains: PromptChain[];
  renderEntryEditor?: (entry: PromptChain, controls: { onClose: () => void; actionsRef: React.MutableRefObject<PromptLibraryPanelActions | null>; onUse: () => void }) => React.ReactNode;
  selectionFocusEnabled?: boolean;
  toolbarSlot: HTMLElement | null;
  onUse: (chain: PromptChain) => void;
  onOpen: (chain: PromptChain) => void;
  /** 投影卡「另存为新组合」：载入搭配但不绑定原角色 id。 */
  onSaveAs?: (chain: PromptChain) => void;
  onDelete?: (chain: PromptChain) => Promise<void>;
  onBulkDelete?: (ids: string[], onProgress: (completed: number) => void) => Promise<{ remainingIds: string[]; errorCount: number }>;
  onMoveEntriesToDirectory?: (ids: string[], targetDirectoryId: string) => Promise<void>;
  onBatchUpdateDirectories?: (ids: string[], changes: Record<string, boolean>) => Promise<void>;
  onBatchUpdateCombinationDirectories?: (ids: string[], changes: Record<string, boolean>) => Promise<void>;
  onBatchUpdateTags?: (ids: string[], tags: string[]) => Promise<void>;
  onClearCover?: (chain: PromptChain) => Promise<void>;
  onSelectCoverFromHistory?: (chain: PromptChain, previewImage: string) => Promise<void>;
  onCapture?: () => void;
  onExtract?: () => void;
  onGenerate?: (target?: 'fragment' | 'combination', initialCombinationTags?: string[], categoryTree?: PromptLibraryCategoryTreeState) => void;
  onUpdateTags?: (chain: PromptChain, tags: string[]) => Promise<void>;
  onRenameChain?: (chain: PromptChain, nextName: string) => Promise<void> | void;
  onSaveFragment?: (
    text: string,
    name: string,
    directoryIds: string[],
    purposes: PromptPurposeId[],
    negativePrompt?: string,
    bilingual?: string,
    description?: string,
  ) => Promise<string | void>;
  onSaveCombination?: (data: Partial<PromptChain>, editingId?: string) => Promise<string | void>;
  onReverseForComposer?: () => void;
  composerReverseText?: { text: string; token: number } | null;
  tagAssistEnabled?: boolean;
  onSelectingChange?: (selecting: boolean) => void;
  onScopeChange?: (scope: 'items' | 'saved') => void;
  onActiveDirectoryIdsChange?: (directoryIds: string[]) => void;
  registerCoverSettingsOpener?: (opener: (() => void) | null) => void;
  registerDuplicatesOpener?: (opener: (() => void) | null) => void;
  registerPackageOpener?: (opener: (() => void) | null) => void;
  registerSelectionStarter?: (starter: (() => void) | null, available?: boolean) => void;
  registerCombinationComposerOpener?: (opener: (() => void) | null) => void;
  categoryNames?: string[];
  categoryTree?: PromptLibraryCategoryTreeState;
  categoriesBusy?: boolean;
  onCreateCategory?: (name: string, parentId: string | null) => Promise<void>;
  onUpdateCategory?: (id: string, patch: { name?: string; parentId?: string | null }) => Promise<void>;
  onDeleteCategory?: (id: string) => Promise<void>;
  onMoveCombinationsToCategory?: (ids: string[], targetCategoryId: string) => Promise<void>;
  directories?: PromptLibraryTreeState;
  onRenameDirectory?: (id: string) => void;
  onDeleteDirectory?: (id: string) => void;
  onCreateDirectory?: (parentId: string | null) => void;
  onMoveDirectory?: (id: string, parentId: string | null) => void;
  directoriesBusy?: boolean;
  categoryChange?: { from: string; to: string; token: number };
  focusEntryId?: string;
  notify: (message: string, kind?: 'success' | 'error') => void;
}

const compilePromptHighlightRegex = (query: string): RegExp | null => {
  const key = normalizeBrowseText(query);
  if (!key) return null;
  return new RegExp(key.split(' ').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'gi');
};

export const PromptBrowseHighlight: React.FC<{ text: string; query?: string; matcher?: RegExp | null }> = ({ text, query = '', matcher }) => {
  const regex = matcher !== undefined ? matcher : compilePromptHighlightRegex(query);
  if (!regex) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let offset = 0;
  for (const match of text.matchAll(regex)) {
    const index = match.index;
    parts.push(text.slice(offset, index), <mark key={index} className="rounded bg-amber-200/60 text-inherit dark:bg-amber-500/30">{match[0]}</mark>);
    offset = index + match[0].length;
  }
  parts.push(text.slice(offset));
  return <>{parts}</>;
};

/** 提示词库卡片包装层（React.memo）：将 badges/copyText/高亮节点收口到卡片内部记忆化，并配合稳定回调让内层 Memo 真正命中。 */
const PromptLibraryBrowserCardItem = React.memo(function PromptLibraryBrowserCardItem({
  chain,
  directories,
  omitDirectoryIds,
  purposeStatus,
  categoryLabel,
  name,
  summaryText,
  bilingualPreview,
  highlightRegex,
  selected,
  selecting,
  checked,
  bookmarked,
  dimmed,
  busy,
  deleteDisabled,
  draggable,
  usageCount,
  coverGeneration,
  coverBusy,
  coverDisabled,
  hasDelete,
  hasClearCover,
  notify,
  onToggleSelect,
  onToggleBookmark,
  onDragStart,
  onOpen,
  onDelete,
  onClearCover,
  onGenerateCover,
  onManageCoverGeneration,
}: {
  chain: PromptChain;
  directories: PromptLibraryTreeState;
  omitDirectoryIds?: string[];
  purposeStatus?: 'unmarked' | 'mixed';
  categoryLabel: (name: string) => string;
  name: string;
  summaryText: string;
  bilingualPreview?: string;
  highlightRegex: RegExp | null;
  selected: boolean;
  selecting: boolean;
  checked: boolean;
  bookmarked: boolean;
  dimmed: boolean;
  busy: boolean;
  deleteDisabled: boolean;
  draggable: boolean;
  usageCount: number;
  coverGeneration?: PromptLibraryCoverGeneration;
  coverBusy: boolean;
  coverDisabled: boolean;
  hasDelete: boolean;
  hasClearCover: boolean;
  notify: (message: string, kind?: 'success' | 'error') => void;
  onToggleSelect: (id: string) => void;
  onToggleBookmark: (chain: PromptChain) => void;
  onDragStart: (event: React.DragEvent<HTMLElement>, chainId: string) => void;
  onOpen: (chain: PromptChain) => void;
  onDelete: (chain: PromptChain) => void;
  onClearCover: (chain: PromptChain) => Promise<void>;
  onGenerateCover: (chain: PromptChain) => void;
  onManageCoverGeneration: (chainId: string, action: 'approve' | 'resume') => Promise<void>;
}) {
  const label = useMemo(() => promptLibraryEntryLabel(chain, directories), [chain, directories]);
  const badges = useMemo(
    () => getPromptCardBadges(chain, directories, categoryLabel, omitDirectoryIds ? { omitDirectoryIds } : undefined),
    [chain, directories, categoryLabel, omitDirectoryIds],
  );
  const copyText = useMemo(() => getPromptEntryCopyText(chain), [chain]);
  const titleNode = useMemo(() => <PromptBrowseHighlight text={name} matcher={highlightRegex} />, [name, highlightRegex]);
  const summaryNode = useMemo(() => <PromptBrowseHighlight text={summaryText} matcher={highlightRegex} />, [summaryText, highlightRegex]);
  const handleToggleSelect = useCallback(() => onToggleSelect(chain.id), [onToggleSelect, chain.id]);
  const handleToggleBookmark = useCallback(() => onToggleBookmark(chain), [onToggleBookmark, chain]);
  const handleDragStart = useCallback((event: React.DragEvent<HTMLElement>) => onDragStart(event, chain.id), [onDragStart, chain.id]);
  const handleOpen = useCallback(() => onOpen(chain), [onOpen, chain]);
  const handleDelete = useCallback(() => onDelete(chain), [onDelete, chain]);
  const handleClearCover = useCallback(() => onClearCover(chain), [onClearCover, chain]);
  const handleGenerateCover = useCallback(() => onGenerateCover(chain), [onGenerateCover, chain]);

  return (
    <PromptLibraryCard
      chain={chain}
      label={label}
      selected={selected}
      selecting={selecting}
      checked={checked}
      bookmarked={bookmarked}
      onToggleSelect={handleToggleSelect}
      onToggleBookmark={handleToggleBookmark}
      dimmed={dimmed}
      busy={busy}
      deleteDisabled={deleteDisabled}
      draggable={draggable}
      onDragStart={draggable ? handleDragStart : undefined}
      title={titleNode}
      summary={summaryNode}
      bilingualPreview={bilingualPreview}
      badges={badges}
      purposeStatus={purposeStatus}
      copyText={copyText}
      usageCount={usageCount}
      onOpen={handleOpen}
      onDelete={hasDelete ? handleDelete : undefined}
      onClearCover={hasClearCover ? handleClearCover : undefined}
      notify={notify}
      coverGeneration={coverGeneration}
      coverBusy={coverBusy}
      coverDisabled={coverDisabled}
      onGenerateCover={handleGenerateCover}
      onManageCoverGeneration={onManageCoverGeneration}
    />
  );
});

/** 汇总浏览卡片；角色投影与组合同夹，支持多选整理、拖拽归类与右侧就地编辑。 */
export const PromptLibraryBrowser: React.FC<PromptLibraryBrowserProps> = ({
  chains,
  chainsLoading: suppliedChainsLoading,
  chainsError: suppliedChainsError,
  onRetryChains: suppliedRetryChains,
  renderEntryEditor,
  selectionFocusEnabled = true,
  toolbarSlot,
  onUse,
  onOpen,
  onSaveAs,
  onDelete,
  onBulkDelete,
  onMoveEntriesToDirectory,
  onBatchUpdateDirectories,
  onBatchUpdateCombinationDirectories,
  onBatchUpdateTags,
  onClearCover,
  onSelectCoverFromHistory,
  onCapture,
  onExtract,
  onGenerate,
  onUpdateTags,
  onRenameChain,
  onSaveFragment,
  onSaveCombination,
  onReverseForComposer,
  composerReverseText,
  tagAssistEnabled = false,
  onSelectingChange,
  onScopeChange,
  onActiveDirectoryIdsChange,
  registerCoverSettingsOpener,
  registerDuplicatesOpener,
  registerPackageOpener,
  registerSelectionStarter,
  registerCombinationComposerOpener,
  categoryNames = [],
  categoryTree: suppliedCategoryTree,
  categoriesBusy,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  onMoveCombinationsToCategory,
  directories: suppliedDirectories,
  onCreateDirectory,
  onRenameDirectory,
  onDeleteDirectory,
  onMoveDirectory,
  directoriesBusy,
  categoryChange,
  focusEntryId,
  notify,
}) => {
  useLanguage();
  const confirmAction = useConfirmDialog();
  const library = usePromptLibrary();
  const pageActive = React.useContext(ImageActivityContext);
  const coverActions = usePromptLibraryCoverActions({ active: pageActive !== false, notify });
  const chainsLoading = suppliedChainsLoading ?? library?.chainsLoading;
  const chainsError = suppliedChainsError ?? library?.chainsError;
  const onRetryChains = suppliedRetryChains ?? library?.onRetryChains;
  const countsPending = !!(chainsLoading || chainsError);
  const directories = useMemo(() => suppliedDirectories || createDefaultPromptLibraryTree(), [suppliedDirectories]);
  const [memory, setMemory] = useState(() => readMemory(directories));
  const navigationId = useId();
  const [foldersExpanded, setFoldersExpanded] = useState(() => {
    try {
      const stored = localStorage.getItem(EXPANDED_KEY) ?? localStorage.getItem(CATEGORIES_EXPANDED_KEY);
      return stored === 'true';
    } catch { return false; }
  });
  const navigationExpanded = foldersExpanded;
  const setNavigationOpen = (expanded: boolean) => {
    setFoldersExpanded(expanded);
    try { localStorage.setItem(EXPANDED_KEY, String(expanded)); } catch { /* 本端存储受限时仍可切换。 */ }
  };
  const toggleDirectories = () => setNavigationOpen(!foldersExpanded);

  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const highlightRegex = useMemo(() => compilePromptHighlightRegex(deferredQuery), [deferredQuery]);
  const [scopeTags, setScopeTags] = useState<{ items: string[]; saved: string[] }>({ items: [], saved: [] });
  const [coverFilter, setCoverFilter] = useState<'all' | 'with' | 'without'>('all');
  const [combinationKindFilter, setCombinationKindFilter] = useState<'all' | 'assembled' | 'raw'>('all');
  const tagScope = memory.scope === 'saved' ? 'saved' : 'items';
  const tags = scopeTags[tagScope];
  const setTags = (next: string[] | ((previous: string[]) => string[])) => setScopeTags(previous => ({ ...previous, [tagScope]: typeof next === 'function' ? next(previous[tagScope]) : next }));

  const [selectedId, setSelectedId] = useState('');
  const [composerState, setComposerState] = useState<{ open: boolean; chain: PromptChain | null; entity: 'fragment' | 'combination' }>({ open: false, chain: null, entity: 'fragment' });
  const [historyCoverChain, setHistoryCoverChain] = useState<PromptChain | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ completed: number; total: number } | null>(null);
  const [batchDirOpen, setBatchDirOpen] = useState(false);
  const [batchDirChanges, setBatchDirChanges] = useState<Record<string, boolean>>({});
  const [batchComboDirOpen, setBatchComboDirOpen] = useState(false);
  const [batchComboDirChanges, setBatchComboDirChanges] = useState<Record<string, boolean>>({});
  const [usageById, setUsageById] = useState<Map<string, number>>(() => new Map());
  const [copiedDetail, setCopiedDetail] = useState(false);
  const [clearingDetailCover, setClearingDetailCover] = useState(false);

  const editorActions = useRef<PromptLibraryPanelActions | null>(null);
  const leaving = useRef(false);
  const [wide, setWide] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const deleting = useRef(false);
  const appliedCategoryChange = useRef<number | undefined>(undefined);
  const focusedId = useRef('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const selectionAnchor = useGallerySelectionAnchor(scrollRef, scrollRef, selectedId || null, React.useContext(ImageActivityContext), selectionFocusEnabled);
  const scrollPositions = useRef(useMemo(readScroll, []));
  const scrollPersistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistScrollPositions = useCallback(() => {
    try { localStorage.setItem(SCROLL_KEY, JSON.stringify(scrollPositions.current)); } catch { /* 滚动记忆受限时保留本次会话位置。 */ }
  }, []);
  const schedulePersistScroll = useCallback(() => {
    if (scrollPersistTimer.current) clearTimeout(scrollPersistTimer.current);
    scrollPersistTimer.current = setTimeout(() => {
      scrollPersistTimer.current = null;
      persistScrollPositions();
    }, 250);
  }, [persistScrollPositions]);
  const aliveRef = useRef(true);
  const copyDetailTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (copyDetailTimer.current) clearTimeout(copyDetailTimer.current);
      if (scrollPersistTimer.current) {
        clearTimeout(scrollPersistTimer.current);
        scrollPersistTimer.current = null;
        persistScrollPositions();
      }
    };
  }, [persistScrollPositions]);

  const refreshUsage = useCallback(async () => {
    if (typeof fetch !== 'function') return;
    try {
      const summary = await fetchPromptLibraryUsageSummary();
      if (!aliveRef.current) return;
      setUsageById(new Map(summary.items.map(row => [row.chainId, row.count])));
    } catch { /* 摘要读取失败仅隐藏计数胶囊，不打扰浏览。 */ }
  }, []);

  useEffect(() => { void refreshUsage(); }, [refreshUsage]);
  useEffect(() => {
    const handleVisibility = () => { if (!document.hidden) void refreshUsage(); };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [refreshUsage]);

  const entries = useMemo(() => promptBrowseEntries(chains, directories), [chains, directories]);

  const favorites = usePromptLibraryFavorites(chains);
  const favoritesSelected = memory.scope === 'saved' ? memory.combinationFavorites : memory.favorites;
  const isFragmentScope = (entry: { section: string }) => entry.section === 'items' || entry.section === 'originals';
  const libraryChains = useMemo(() => entries.filter(isFragmentScope).map(entry => entry.chain), [entries]);
  const combinationChains = useMemo(() => entries.filter(entry => entry.section === 'saved').map(entry => entry.chain), [entries]);
  const categoryTree = useMemo(() => projectPromptLibraryCategoryTree(combinationChains, categoryNames, suppliedCategoryTree || emptyPromptLibraryCategoryTree()), [combinationChains, categoryNames, suppliedCategoryTree]);
  const selectedCategoryIds = useMemo(() => memory.combinationCategory === null ? null : getDirectoryDescendantIds(categoryTree.nodes, memory.combinationCategory), [categoryTree, memory.combinationCategory]);
  const folderIds = useMemo(() => new Set(categoryTree.nodes.map(node => node.id)), [categoryTree]);
  const prevDirectoryIdsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    const known = new Set(directories.nodes.map(node => node.id));
    const prev = prevDirectoryIdsRef.current;
    prevDirectoryIdsRef.current = known;
    if (!prev || memory.allDirectories || memory.unclassified || !memory.directoryIds.length) return;
    const removedAny = memory.directoryIds.some(id => prev.has(id) && !known.has(id));
    if (!removedAny) return;
    const valid = memory.directoryIds.filter(id => known.has(id));
    setMemory(previous => {
      const next = valid.length
        ? { ...previous, directoryIds: valid }
        : { ...previous, directoryIds: [], allDirectories: true };
      try { localStorage.setItem(MEMORY_KEY, JSON.stringify(next)); } catch { /* 本端存储受限时仍同步当前选择。 */ }
      return next;
    });
  }, [directories.nodes, memory.allDirectories, memory.unclassified, memory.directoryIds]);
  const prevCategoryIdsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    const prev = prevCategoryIdsRef.current;
    prevCategoryIdsRef.current = folderIds;
    if (!prev || memory.combinationCategory === null) return;
    if (categoryChange?.from === memory.combinationCategory) return;
    if (!prev.has(memory.combinationCategory) || folderIds.has(memory.combinationCategory)) return;
    setMemory(previous => {
      if (previous.combinationCategory !== memory.combinationCategory) return previous;
      const next = { ...previous, combinationCategory: null };
      try { localStorage.setItem(MEMORY_KEY, JSON.stringify(next)); } catch { /* 本端存储受限时仍同步当前选择。 */ }
      return next;
    });
  }, [folderIds, memory.combinationCategory, categoryChange]);
  const categoryLabel = useCallback((name: string) => promptLibraryCategoryLabel(categoryTree, name), [categoryTree]);
  const scopeTotal = useMemo(() => entries.filter(entry => memory.scope === 'items' ? isFragmentScope(entry) : entry.section === memory.scope).length, [entries, memory.scope]);

  const directoryEntries = useMemo(() => memory.scope !== 'items' ? entries : (() => {
    const fragments = entries.filter(entry => isPromptLibraryFragmentEntry(entry.chain));
    const included = new Set((memory.allDirectories ? fragments.map(entry => entry.chain) : selectPromptLibraryDirectoryEntries(fragments.map(entry => entry.chain), directories, memory.directoryIds)).map(chain => chain.id));
    return entries.filter(entry => {
      if (!isFragmentScope(entry)) return false;
      const inDirectory = entry.section === 'originals'
        ? (memory.allDirectories || memory.unclassified)
        : (included.has(entry.chain.id) || (memory.unclassified && !getPromptLibraryEntryDirectoryIds(entry.chain, directories).length));
      return inDirectory && (!memory.favorites || !!favorites.ids?.has(entry.chain.id));
    });
  })(), [entries, memory.scope, memory.allDirectories, memory.directoryIds, memory.unclassified, memory.favorites, favorites.ids, directories]);

  const folderEntries = useMemo(() => memory.scope !== 'saved' ? directoryEntries : directoryEntries.filter(entry => {
    if (memory.combinationFavorites && !favorites.ids?.has(entry.chain.id)) return false;
    const tags = getCustomChainTags(entry.chain.tags);
    if (memory.combinationCategory !== null) return tags.some(tag => selectedCategoryIds?.has(tag));
    if (!memory.combinationUnclassified) return true;
    return !tags.some(tag => folderIds.has(tag));
  }), [directoryEntries, memory.scope, memory.combinationCategory, memory.combinationUnclassified, memory.combinationFavorites, favorites.ids, selectedCategoryIds, folderIds]);

  const purposeCounts = useMemo(() => {
    const counts = new Map<PromptPurposeId, number>();
    if (memory.scope !== 'items') return counts;
    for (const entry of directoryEntries) {
      for (const id of getEntryPurposes(entry.chain, directories)) {
        counts.set(id as PromptPurposeId, (counts.get(id as PromptPurposeId) || 0) + 1);
      }
    }
    return counts;
  }, [memory.scope, directoryEntries, directories]);

  const purposeStatusCounts = useMemo(() => {
    const counts = { all: 0, eligible: 0, unmarked: 0, mixed: 0 };
    if (memory.scope !== 'items') return counts;
    counts.all = directoryEntries.length;
    for (const entry of directoryEntries) {
      const status = getPromptPurposeCandidateStatus(entry.chain, undefined, directories);
      if (status.eligible) counts.eligible += 1;
      else if (status.reason === 'unmarked') counts.unmarked += 1;
      else if (status.reason === 'mixed') counts.mixed += 1;
    }
    return counts;
  }, [memory.scope, directoryEntries, directories]);

  const shown = useMemo(() => {
    let base = filterPromptBrowseEntries(folderEntries, {
      ...memory,
      scope: memory.scope === 'items' ? 'all' : 'saved',
      kind: '',
      query: deferredQuery,
      tags: memory.scope === 'saved' ? tags : [],
      purposes: memory.scope === 'items' ? memory.purposes : [],
    }, directories);
    if (memory.scope === 'items' && memory.purposeStatus !== 'all') {
      base = base.filter(entry => {
        const status = getPromptPurposeCandidateStatus(entry.chain, undefined, directories);
        return memory.purposeStatus === 'eligible' ? status.eligible : status.reason === memory.purposeStatus;
      });
    }
    let filtered = base;
    if (memory.scope === 'saved' && combinationKindFilter !== 'all') {
      filtered = filtered.filter(entry => {
        const mode = getPromptCombinationInfo(entry.chain, undefined, directories).mode;
        return combinationKindFilter === 'raw' ? mode === 'raw' : mode !== 'raw';
      });
    }
    if (coverFilter === 'with') return filtered.filter(entry => Boolean(entry.chain.previewImage));
    if (coverFilter === 'without') return filtered.filter(entry => !entry.chain.previewImage);
    return filtered;
  }, [folderEntries, memory, deferredQuery, tags, coverFilter, combinationKindFilter, directories]);

  const shownById = useMemo(() => new Map(shown.map(entry => [entry.chain.id, entry])), [shown]);
  const shownChains = useMemo(() => shown.map(entry => entry.chain), [shown]);
  const galleryResetKey = useMemo(() => JSON.stringify([memory, deferredQuery, tags, coverFilter]), [memory, deferredQuery, tags, coverFilter]);

  const combinationTags = useMemo(() => categoryTree.nodes.map(node => node.name), [categoryTree]);
  const selected = entries.find(entry => entry.chain.id === selectedId);
  // 所选条目被删除（含详情页溢出菜单删除）且列表刷新后，同步清空 selectedId，避免残留选中态影响列数与聚焦淡出。
  useEffect(() => {
    if (selectedId && !chainsLoading && !entries.some(entry => entry.chain.id === selectedId)) {
      setSelectedId('');
    }
  }, [selectedId, chainsLoading, entries]);
  const finishClose = useCallback(() => { selectionAnchor.preserveOnClose(); setSelectedId(''); }, [selectionAnchor]);
  const leaveDetail = useCallback(async () => {
    if (leaving.current) return false;
    leaving.current = true;
    try { return editorActions.current ? await editorActions.current.leave() : true; }
    finally { leaving.current = false; }
  }, []);
  const closeDetail = useMobileHistoryLayer(!!selected, () => {
    if (editorActions.current) { void leaveDetail(); return false; }
    finishClose();
  }, 'prompt-library-detail');

  const selectEntry = async (chain: PromptChain) => {
    if (selectedId === chain.id) return;
    if (editorActions.current && !await leaveDetail()) return;
    setCopiedDetail(false);
    selectionAnchor.prepareSelection(chain.id);
    setSelectedId(chain.id);
  };
  const handleUseEntry = async (chain: PromptChain) => {
    if (!editorActions.current || await leaveDetail()) onUse(chain);
  };

  useEffect(() => {
    if (!categoryChange || appliedCategoryChange.current === categoryChange.token) return;
    appliedCategoryChange.current = categoryChange.token;
    setScopeTags(previous => ({ ...previous, saved: [...new Set(previous.saved.map(tag => tag === categoryChange.from ? categoryChange.to : tag).filter(Boolean))] }));
    setMemory(previous => {
      if (previous.combinationCategory !== categoryChange.from) return previous;
      const next = { ...previous, combinationCategory: categoryChange.to || null };
      try { localStorage.setItem(MEMORY_KEY, JSON.stringify(next)); } catch { /* 本端存储受限时仍同步当前选择。 */ }
      return next;
    });
  }, [categoryChange]);

  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollPositions.current[memory.scope] || 0;
  }, [memory.scope]);

  useEffect(() => {
    if (!focusEntryId || focusedId.current === focusEntryId || !entries.some(entry => entry.chain.id === focusEntryId)) return;
    focusedId.current = focusEntryId;
    const entry = entries.find(item => item.chain.id === focusEntryId)!;
    const scope = entry.section === 'saved' ? 'saved' : 'items';
    setQuery(''); setCoverFilter('all'); setScopeTags(previous => ({ ...previous, [scope]: [] }));
    setMemory(previous => entry.section === 'saved' ? { ...previous, scope, combinationCategory: null, combinationUnclassified: false, combinationFavorites: false } : { ...previous, scope, directoryIds: [], allDirectories: true, unclassified: false, favorites: false, purposes: [], purposeStatus: 'all' });
    void selectEntry(entry.chain);
  }, [focusEntryId, entries]);

  useEffect(() => {
    if (!toolbarSlot) return;
    const update = () => { setWide(toolbarSlot.getBoundingClientRect().width >= 650); };
    update();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(toolbarSlot);
    window.addEventListener('resize', update);
    return () => { observer?.disconnect(); window.removeEventListener('resize', update); };
  }, [toolbarSlot]);

  useEffect(() => { onSelectingChange?.(selecting); }, [selecting, onSelectingChange]);
  useEffect(() => { onScopeChange?.(memory.scope === 'saved' ? 'saved' : 'items'); }, [memory.scope, onScopeChange]);
  useEffect(() => {
    if (!onActiveDirectoryIdsChange) return;
    onActiveDirectoryIdsChange(memory.scope === 'items' && !memory.allDirectories && !memory.unclassified ? memory.directoryIds : []);
  }, [memory.scope, memory.allDirectories, memory.unclassified, memory.directoryIds, onActiveDirectoryIdsChange]);

  const openNewEntryDialog = useCallback(() => {
    setComposerState({ open: true, chain: null, entity: memory.scope === 'saved' ? 'combination' : 'fragment' });
  }, [memory.scope]);

  useEffect(() => {
    registerCombinationComposerOpener?.(onSaveCombination ? openNewEntryDialog : null);
    return () => registerCombinationComposerOpener?.(null);
  }, [registerCombinationComposerOpener, onSaveCombination, openNewEntryDialog]);

  const handleOpenFragmentFromCombination = useCallback((fragmentId: string) => {
    const target = entries.find(item => item.chain.id === fragmentId && item.section === 'items');
    if (!target) {
      notify(t('原片段已不存在'), 'error');
      return;
    }
    setQuery('');
    setCoverFilter('all');
    setMemory(previous => {
      const next = { ...previous, scope: 'items' as const, directoryIds: [], allDirectories: true, unclassified: false, favorites: false, purposes: [], purposeStatus: 'all' as const };
      try { localStorage.setItem(MEMORY_KEY, JSON.stringify(next)); } catch { /* 本端存储受限时仍可切换。 */ }
      return next;
    });
    setSelectedId(target.chain.id);
  }, [entries, notify]);

  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const [packageOpen, setPackageOpen] = useState(false);

  useEffect(() => {
    registerCoverSettingsOpener?.(coverActions.openCoverSettings);
    return () => registerCoverSettingsOpener?.(null);
  }, [registerCoverSettingsOpener, coverActions.openCoverSettings]);

  const openDuplicatesDialog = useCallback(() => setDuplicatesOpen(true), []);
  const openPackageDialog = useCallback(() => setPackageOpen(true), []);

  useEffect(() => {
    if (!onBulkDelete && !onDelete) {
      registerDuplicatesOpener?.(null);
      return undefined;
    }
    registerDuplicatesOpener?.(openDuplicatesDialog);
    return () => registerDuplicatesOpener?.(null);
  }, [registerDuplicatesOpener, openDuplicatesDialog, onBulkDelete, onDelete]);

  useEffect(() => {
    registerPackageOpener?.(openPackageDialog);
    return () => registerPackageOpener?.(null);
  }, [registerPackageOpener, openPackageDialog]);

  const handleDeleteDuplicateIds = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    if (onBulkDelete) {
      const result = await onBulkDelete(ids, () => {});
      if (result.errorCount > 0) {
        throw new Error(t('部分重复项删除失败（剩余 {0} 条）', [result.remainingIds.length]));
      }
    } else if (onDelete) {
      const byId = new Map(chains.map(item => [item.id, item]));
      for (const id of ids) {
        const target = byId.get(id);
        if (target) await onDelete(target);
      }
    }
    if (selectedId && ids.includes(selectedId)) setSelectedId('');
  }, [chains, onBulkDelete, onDelete, selectedId]);

  const canMultiSelect = Boolean(onBulkDelete || onBatchUpdateDirectories || onBatchUpdateCombinationDirectories || onBatchUpdateTags);
  const selectedEntries = useMemo(() => shown.map(item => item.chain).filter(chain => selectedIds.has(chain.id)), [shown, selectedIds]);
  const selectedCombinationEntries = useMemo(() => selectedEntries.filter(chain => !isPromptLibraryCharacterProjection(chain)), [selectedEntries]);

  const beginSelection = useCallback(async () => {
    if (bulkBusy || !shown.length || !canMultiSelect) return;
    if (selectedId) {
      if (editorActions.current && !await leaveDetail()) return;
      finishClose();
    }
    setSelectedIds(new Set());
    setSelecting(true);
  }, [bulkBusy, shown.length, canMultiSelect, selectedId, leaveDetail, finishClose]);

  useEffect(() => {
    registerSelectionStarter?.(canMultiSelect ? () => { void beginSelection(); } : null, shown.length > 0 && !bulkBusy);
  }, [registerSelectionStarter, canMultiSelect, beginSelection, shown.length, bulkBusy]);

  useEffect(() => () => registerSelectionStarter?.(null), [registerSelectionStarter]);

  const toggleSelected = (id: string) => {
    if (bulkBusy) return;
    setSelectedIds(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const resetScroll = () => { selectionAnchor.clearAnchor(); if (scrollRef.current) scrollRef.current.scrollTop = 0; };
  const updateMemory = (next: typeof memory, reset = true) => {
    if (reset) { scrollPositions.current[next.scope] = 0; resetScroll(); }
    setMemory(next);
    try { localStorage.setItem(MEMORY_KEY, JSON.stringify(next)); } catch { /* 本端存储受限时仍可浏览。 */ }
  };
  const updateDirectoryMemory = (patch: PromptLibraryDirectorySelection) => {
    const scope = 'items' as const;
    scrollPositions.current[scope] = 0;
    resetScroll();
    setMemory(previous => {
      const next = { ...previous, scope, ...patch };
      try { localStorage.setItem(MEMORY_KEY, JSON.stringify(next)); } catch { /* 本端存储受限时仍可浏览。 */ }
      return next;
    });
  };
  const handleSelectFragmentDirectory = (selection: PromptLibraryDirectorySelection) => {
    const isSameSelection = memory.allDirectories === selection.allDirectories
      && memory.unclassified === selection.unclassified
      && memory.directoryIds.length === selection.directoryIds.length
      && memory.directoryIds.every((id, index) => id === selection.directoryIds[index]);
    if (memory.scope === 'items') {
      updateDirectoryMemory(selection);
      return;
    }
    const commit = () => {
      if (scrollRef.current) {
        scrollPositions.current[memory.scope] = scrollRef.current.scrollTop;
        persistScrollPositions();
      }
      if (selecting) {
        setSelecting(false);
        setSelectedIds(new Set());
      }
      if (selectedId) {
        selectionAnchor.clearAnchor();
        setSelectedId('');
      }
      if (!isSameSelection) {
        scrollPositions.current.items = 0;
        resetScroll();
      }
      setMemory(previous => {
        const next = { ...previous, scope: 'items' as const, directoryIds: selection.directoryIds, allDirectories: selection.allDirectories, unclassified: selection.unclassified };
        try { localStorage.setItem(MEMORY_KEY, JSON.stringify(next)); } catch { /* 本端存储受限时仍可浏览。 */ }
        return next;
      });
    };
    if (editorActions.current) {
      void leaveDetail().then(allowed => { if (allowed) commit(); });
      return;
    }
    commit();
  };
  const handleSelectCombinationCategory = (selection: PromptLibraryCategorySelection) => {
    const isSameSelection = memory.combinationCategory === selection.category
      && memory.combinationUnclassified === selection.unclassified;
    if (memory.scope === 'saved') {
      updateMemory({ ...memory, combinationCategory: selection.category, combinationUnclassified: selection.unclassified });
      return;
    }
    const commit = () => {
      if (scrollRef.current) {
        scrollPositions.current[memory.scope] = scrollRef.current.scrollTop;
        persistScrollPositions();
      }
      if (selecting) {
        setSelecting(false);
        setSelectedIds(new Set());
      }
      if (selectedId) {
        selectionAnchor.clearAnchor();
        setSelectedId('');
      }
      if (!isSameSelection) {
        scrollPositions.current.saved = 0;
        resetScroll();
      }
      setMemory(previous => {
        const next = { ...previous, scope: 'saved' as const, combinationCategory: selection.category, combinationUnclassified: selection.unclassified };
        try { localStorage.setItem(MEMORY_KEY, JSON.stringify(next)); } catch { /* 本端存储受限时仍可浏览。 */ }
        return next;
      });
    };
    if (editorActions.current) {
      void leaveDetail().then(allowed => { if (allowed) commit(); });
      return;
    }
    commit();
  };
  const handleSwitchScope = (nextScope: 'items' | 'saved') => {
    if (memory.scope === nextScope) return;
    const commit = () => {
      if (scrollRef.current) {
        scrollPositions.current[memory.scope] = scrollRef.current.scrollTop;
        persistScrollPositions();
      }
      if (selecting) {
        setSelecting(false);
        setSelectedIds(new Set());
      }
      if (selectedId) {
        selectionAnchor.clearAnchor();
        setSelectedId('');
      }
      setMemory(previous => {
        const next = { ...previous, scope: nextScope };
        try { localStorage.setItem(MEMORY_KEY, JSON.stringify(next)); } catch { /* 本端存储受限时仍可浏览。 */ }
        return next;
      });
    };
    if (editorActions.current) {
      void leaveDetail().then(allowed => { if (allowed) commit(); });
      return;
    }
    commit();
  };
  const toggleFavorites = () => updateMemory(memory.scope === 'saved' ? { ...memory, combinationFavorites: !memory.combinationFavorites } : { ...memory, favorites: !memory.favorites });
  const directoryScope = memory.scope === 'items';
  const selectedDirectoryPath = memory.scope === 'saved'
    ? (memory.combinationCategory === null ? null : categoryLabel(memory.combinationCategory)) ?? t(memory.combinationUnclassified ? '未归类' : '全部')
    : memory.allDirectories ? t('全部') : memory.unclassified ? t('未归类') : memory.directoryIds.map(id => getPromptLibraryDirectoryPath(directories, id).map(node => node.name).join(' / ')).filter(Boolean).join('、');
  const selectedDirectoryLabel = (() => {
    if (memory.scope === 'saved') {
      if (memory.combinationCategory !== null) {
        const node = categoryTree.nodes.find(item => item.id === memory.combinationCategory);
        return node?.name || categoryLabel(memory.combinationCategory);
      }
      return t(memory.combinationUnclassified ? '未归类' : '组合');
    }
    if (memory.allDirectories) return t('片段');
    if (memory.unclassified && !memory.directoryIds.length) return t('未归类');
    const totalSelected = memory.directoryIds.length + Number(memory.unclassified);
    if (totalSelected === 1 && memory.directoryIds.length === 1) {
      const node = directories.nodes.find(item => item.id === memory.directoryIds[0]);
      return node?.name || memory.directoryIds[0];
    }
    return t('已选 {0} 个文件夹', [totalSelected]);
  })();
  const selectedDirectoryTooltip = (() => {
    if (memory.scope === 'saved') {
      if (memory.combinationCategory !== null) return `${t('组合')} / ${categoryLabel(memory.combinationCategory)}`;
      return memory.combinationUnclassified ? `${t('组合')} / ${t('未归类')}` : t('组合');
    }
    if (memory.allDirectories) return t('片段');
    if (memory.unclassified && !memory.directoryIds.length) return `${t('片段')} / ${t('未归类')}`;
    const fullPaths = [
      ...memory.directoryIds.map(id => getPromptLibraryDirectoryPath(directories, id).map(node => node.name).join(' / ')).filter(Boolean),
      ...(memory.unclassified ? [t('未归类')] : []),
    ].join('、');
    return fullPaths ? `${t('片段')} / ${fullPaths}` : t('片段');
  })();

  const remove = async (chain: PromptChain) => {
    if (!onDelete || deleting.current) return;
    deleting.current = true; setDeletingId(chain.id);
    try { await onDelete(chain); void refreshUsage(); }
    catch (cause) { notify(t('删除失败：{0}', [cause instanceof Error ? cause.message : String(cause)]), 'error'); }
    finally { deleting.current = false; setDeletingId(''); }
  };

  const handleBulkDeleteSelected = async () => {
    if (!onBulkDelete || bulkBusy || !selectedEntries.length) return;
    const hasCharacter = selectedEntries.some(isPromptLibraryCharacterProjection);
    const ids = selectedEntries.map(chain => chain.id);
    if (!await confirmAction({
      rememberKey: 'prompt-library.delete-batch',
      title: t('删除 {0} 条？', [ids.length]),
      message: hasCharacter
        ? t('将永久删除所选提示词与自定义角色及其封面引用，其他历史原图保留。此操作无法撤销。')
        : t('将永久删除所选提示词记录及其封面、参考图引用，其他历史原图保留。此操作无法撤销。'),
      confirmLabel: t('确认删除'),
      tone: 'danger',
    })) return;
    setBulkBusy(true);
    setBulkProgress({ completed: 0, total: ids.length });
    try {
      const result = await onBulkDelete(ids, completed => setBulkProgress({ completed, total: ids.length }));
      const deleted = ids.length - result.remainingIds.length;
      setSelectedIds(new Set(result.remainingIds));
      if (!result.remainingIds.length && !result.errorCount) setSelecting(false);
      void refreshUsage();
      notify(
        result.remainingIds.length
          ? t('已删除 {0} 条，{1} 条未删除', [deleted, result.remainingIds.length])
          : result.errorCount
            ? t('已删除 {0} 条，{1} 项请求返回异常，请检查结果', [deleted, result.errorCount])
            : t('已删除 {0} 条', [deleted]),
        result.remainingIds.length || result.errorCount ? 'error' : 'success',
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : t('批量删除失败，请稍后重试'), 'error');
    } finally {
      setBulkBusy(false);
      setBulkProgress(null);
    }
  };

  const openBatchDirectories = () => {
    setBatchDirChanges({});
    setBatchDirOpen(true);
  };

  const saveBatchDirectories = async () => {
    if (!onBatchUpdateDirectories || !selectedEntries.length || !Object.keys(batchDirChanges).length || bulkBusy) return;
    setBulkBusy(true);
    try {
      await onBatchUpdateDirectories(selectedEntries.map(chain => chain.id), batchDirChanges);
      setBatchDirOpen(false);
      setBatchDirChanges({});
    } catch (error) {
      notify(error instanceof Error ? error.message : t('保存失败，请稍后重试'), 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const openBatchComboDirectories = () => {
    setBatchComboDirChanges({});
    setBatchComboDirOpen(true);
  };

  const saveBatchComboDirectories = async () => {
    if (!selectedCombinationEntries.length || !Object.keys(batchComboDirChanges).length || bulkBusy) return;
    setBulkBusy(true);
    try {
      const targetIds = selectedCombinationEntries.map(chain => chain.id);
      if (onBatchUpdateCombinationDirectories) {
        await onBatchUpdateCombinationDirectories(targetIds, batchComboDirChanges);
      } else if (onBatchUpdateTags) {
        const nextTags = Object.entries(batchComboDirChanges).filter(([, checked]) => checked).map(([id]) => id);
        await onBatchUpdateTags(targetIds, nextTags);
      }
      setBatchComboDirOpen(false);
      setBatchComboDirChanges({});
    } catch (error) {
      notify(error instanceof Error ? error.message : t('保存失败，请稍后重试'), 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const copyDetailText = async (chain: PromptChain) => {
    const text = getPromptEntryCopyText(chain);
    if (!text) { notify(t('还没有提示词'), 'error'); return; }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDetail(true);
      if (copyDetailTimer.current) clearTimeout(copyDetailTimer.current);
      copyDetailTimer.current = setTimeout(() => setCopiedDetail(false), 1500);
      notify(t('已复制提示词'));
    } catch {
      notify(t('复制失败，请手动选择文本'), 'error');
    }
  };

  const uploadCoverInputRef = useRef<HTMLInputElement>(null);
  const uploadCoverChainRef = useRef<PromptChain | null>(null);
  const [uploadingDetailCover, setUploadingDetailCover] = useState(false);

  const handleUploadDetailCoverFile = async (file: File | undefined) => {
    const target = uploadCoverChainRef.current;
    uploadCoverChainRef.current = null;
    if (!file || !target || !onSelectCoverFromHistory || uploadingDetailCover) return;
    setUploadingDetailCover(true);
    try {
      const dataUrl = await readLocalCoverImageFile(file);
      await onSelectCoverFromHistory(target, dataUrl);
      notify(t('已更新封面'));
    } catch (cause) {
      notify(t('更新封面失败：{0}', [cause instanceof Error ? cause.message : String(cause)]), 'error');
    } finally {
      setUploadingDetailCover(false);
    }
  };

  const handleClearDetailCover = async (chain: PromptChain) => {
    if (!onClearCover || clearingDetailCover || !chain.previewImage) return;
    if (!await confirmAction({
      title: t('删除这张封面？'),
      message: t('只清除条目封面，历史、收藏和原图保留。'),
      confirmLabel: t('删除当前封面'),
      tone: 'danger',
      rememberKey: 'prompt-library-cover.delete',
    })) return;
    setClearingDetailCover(true);
    try {
      await onClearCover(chain);
      notify(t('已清除封面'));
    } catch (cause) {
      notify(t('清除封面失败：{0}', [cause instanceof Error ? cause.message : String(cause)]), 'error');
    } finally {
      setClearingDetailCover(false);
    }
  };

  const detailLeadingActions = selected ? (
    <>
      {selected.section !== 'items' && (
        <IconButton
          label="送到实验室"
          tone="ghost"
          onClick={() => onUse(selected.chain)}
        >
          <FlaskConical />
        </IconButton>
      )}
      {selected.section === 'items' && (
        <IconButton
          label="编辑"
          tone="ghost"
          onClick={() => onOpen(selected.chain)}
        >
          <Pencil />
        </IconButton>
      )}
      <IconButton
        label="复制提示词"
        tone="ghost"
        onClick={() => void copyDetailText(selected.chain)}
      >
        {copiedDetail ? <Check className="text-emerald-600 dark:text-emerald-400" /> : <Copy />}
      </IconButton>
    </>
  ) : null;

  const detailTrailingActions = selected ? (
    <ToolbarOverflowMenu
      key={selected.chain.id}
      items={[
        ...(selected.section === 'saved' && !isPromptLibraryCharacterProjection(selected.chain) && onSaveCombination ? [{
          label: '编辑成分',
          icon: <Pencil />,
          onClick: () => setComposerState({ open: true, chain: selected.chain, entity: 'combination' }),
        }] : []),
        {
          label: selected.chain.previewImage ? '重新生成封面' : '生成封面',
          icon: selected.chain.previewImage ? <RefreshCw /> : <ImagePlus />,
          disabled: coverActions.isBusy(selected.chain.id) || !promptLibraryCoverContent(selected.chain),
          onClick: () => coverActions.requestCover(selected.chain, Boolean(selected.chain.previewImage)),
        },
        ...(onSelectCoverFromHistory && !isPromptLibraryCharacterProjection(selected.chain) ? [{
          label: '上传本地图片',
          icon: <Upload />,
          disabled: uploadingDetailCover,
          onClick: () => {
            uploadCoverChainRef.current = selected.chain;
            uploadCoverInputRef.current?.click();
          },
        }, {
          label: '从历史选图',
          icon: <ImageIcon />,
          onClick: () => setHistoryCoverChain(selected.chain),
        }] : []),
        ...(selected.chain.previewImage && onClearCover ? [{
          label: '清除封面',
          icon: <ImageOff />,
          disabled: clearingDetailCover,
          onClick: () => void handleClearDetailCover(selected.chain),
        }] : []),
        ...(isPromptLibraryCharacterProjection(selected.chain) ? [{
          label: '另存为新组合',
          icon: <CopyPlus />,
          onClick: () => (onSaveAs || onOpen)(selected.chain),
        }] : []),
        ...(onDelete ? [{
          label: '删除',
          icon: <Trash2 />,
          tone: 'danger' as const,
          disabled: Boolean(deletingId) || bulkBusy,
          onClick: () => void remove(selected.chain),
        }] : []),
      ]}
    />
  ) : null;

  const filterCount = (memory.scope === 'saved' ? Number(combinationKindFilter !== 'all') : memory.purposes.length + Number(memory.purposeStatus !== 'all')) + Number(favoritesSelected) + Number(coverFilter !== 'all');
  const activeFilters = filterCount > 0 || memory.sort !== 'updated';
  const emptyFiltersActive = filterCount > 0 || Boolean(query) || (directoryScope ? !memory.allDirectories || memory.unclassified : memory.combinationCategory !== null || memory.combinationUnclassified);
  const omitDirectoryIds = useMemo(
    () => (directoryScope && !memory.allDirectories && !memory.unclassified && memory.directoryIds.length ? memory.directoryIds : undefined),
    [directoryScope, memory.allDirectories, memory.unclassified, memory.directoryIds],
  );

  const resetAllFilters = () => {
    setTags([]);
    setQuery('');
    setCoverFilter('all');
    setCombinationKindFilter('all');
    updateMemory(
      memory.scope === 'saved'
        ? { ...memory, combinationFavorites: false, combinationCategory: null, combinationUnclassified: false, sort: 'updated' }
        : { ...memory, favorites: false, directoryIds: [], allDirectories: true, unclassified: false, purposes: [], purposeStatus: 'all', sort: 'updated' },
    );
  };

  interface PromptLibraryBookmarkState {
    scope: PromptBrowseScope;
    directoryIds: string[];
    allDirectories: boolean;
    unclassified: boolean;
    favorites: boolean;
    combinationCategory: string | null;
    combinationUnclassified: boolean;
    combinationFavorites: boolean;
    purposes: PromptPurposeId[];
    purposeStatus: PromptPurposeStatusFilter;
    sort: 'updated' | 'name';
    query: string;
    tags: string[];
    coverFilter: 'all' | 'with' | 'without';
  }
  const { manual: manualPromptBookmarks } = useReadingBookmarks<PromptLibraryBookmarkState>('content-library');
  const bookmarkedPromptIds = useMemo(() => new Set(manualPromptBookmarks.map(item => item.anchorId)), [manualPromptBookmarks]);

  const buildPromptBookmarkDraft = useCallback((chain: PromptChain) => {
    const entry = shownById.get(chain.id);
    const label = chain.name?.trim() || entry?.summary.split(/[\r\n]/)[0].slice(0, 48) || t('未命名');
    const summaryParts: string[] = [t(memory.scope === 'saved' ? '组合' : '片段')];
    if (selectedDirectoryPath) summaryParts.push(selectedDirectoryPath);
    if (query.trim()) summaryParts.push(`“${query.trim()}”`);
    if (favoritesSelected) summaryParts.push(t('只看收藏'));
    return {
      label,
      anchorId: chain.id,
      previewImage: chain.previewImage || undefined,
      summary: summaryParts.join(' · '),
      state: {
        scope: memory.scope,
        directoryIds: [...memory.directoryIds],
        allDirectories: memory.allDirectories,
        unclassified: memory.unclassified,
        favorites: memory.favorites,
        combinationCategory: memory.combinationCategory,
        combinationUnclassified: memory.combinationUnclassified,
        combinationFavorites: memory.combinationFavorites,
        purposes: [...memory.purposes],
        purposeStatus: memory.purposeStatus,
        sort: memory.sort,
        query,
        tags: [...tags],
        coverFilter,
      } as PromptLibraryBookmarkState,
    };
  }, [shownById, memory, selectedDirectoryPath, query, favoritesSelected, tags, coverFilter]);

  const bookmarkTracker = useReadingBookmarkTracker<PromptLibraryBookmarkState>({
    scope: 'content-library',
    scrollRef,
    selector: '[data-prompt-library-id]',
    readId: element => element.dataset.promptLibraryId,
    enabled: !countsPending && shown.length > 0,
    resolveDraft: anchorId => {
      const target = shownById.get(anchorId);
      return target ? buildPromptBookmarkDraft(target.chain) : null;
    },
  });

  const [pendingBookmarkJump, setPendingBookmarkJump] = useState<{ anchorId: string; token: number } | null>(null);
  const jumpToPromptBookmark = useCallback((entry: ReadingBookmarkEntry<PromptLibraryBookmarkState>) => {
    const nextState = entry.state || ({} as Partial<PromptLibraryBookmarkState>);
    bookmarkTracker.suppressAutoTrack(1200);
    setSelecting(false);
    setSelectedIds(new Set());
    const nextScope: PromptBrowseScope = nextState.scope === 'saved' ? 'saved' : 'items';
    const validDirectoryIds = Array.isArray(nextState.directoryIds)
      ? nextState.directoryIds.filter(id => directories.nodes.some(node => node.id === id))
      : [];
    const nextAllDirs = nextState.allDirectories !== undefined
      ? (nextState.allDirectories || (!nextState.unclassified && validDirectoryIds.length === 0))
      : true;
    updateMemory({
      ...memory,
      scope: nextScope,
      directoryIds: validDirectoryIds,
      allDirectories: nextAllDirs,
      unclassified: Boolean(nextState.unclassified),
      favorites: Boolean(nextState.favorites),
      combinationCategory: typeof nextState.combinationCategory === 'string' ? nextState.combinationCategory : null,
      combinationUnclassified: Boolean(nextState.combinationUnclassified),
      combinationFavorites: Boolean(nextState.combinationFavorites),
      purposes: normalizePurposeIds(nextState.purposes),
      purposeStatus: normalizePurposeStatus(nextState.purposeStatus),
      sort: nextState.sort === 'name' ? 'name' : 'updated',
    });
    setQuery(typeof nextState.query === 'string' ? nextState.query : '');
    const nextTagScope = nextScope === 'saved' ? 'saved' : 'items';
    setScopeTags(previous => ({
      ...previous,
      [nextTagScope]: Array.isArray(nextState.tags) ? nextState.tags : [],
    }));
    setCoverFilter(nextState.coverFilter === 'with' || nextState.coverFilter === 'without' ? nextState.coverFilter : 'all');
    setPendingBookmarkJump({ anchorId: entry.anchorId, token: Date.now() });
  }, [bookmarkTracker, directories.nodes, memory]);

  useEffect(() => {
    if (!pendingBookmarkJump || countsPending) return;
    const anchorId = pendingBookmarkJump.anchorId;
    if (!shownById.has(anchorId)) {
      setPendingBookmarkJump(null);
      notify(t('书签指向的提示词已不存在或被当前筛选隐藏'), 'error');
      return;
    }
    setPendingBookmarkJump(null);
    bookmarkTracker.scheduleJumpScroll(anchorId);
  }, [pendingBookmarkJump, countsPending, shownById, notify, bookmarkTracker]);

  const toolbar = (
    <>
      <ToolbarButton aria-label={t(navigationExpanded ? '收起文件夹' : '展开文件夹')} title={[t(navigationExpanded ? '收起文件夹' : '展开文件夹'), selectedDirectoryTooltip].filter(Boolean).join(' · ')} aria-expanded={navigationExpanded} aria-controls={navigationId} active={navigationExpanded || !directoryScope || !memory.allDirectories || memory.unclassified} onClick={toggleDirectories} className="mobile-touch shrink-0 !px-2.5 md:!px-3"><Folder className="h-4 w-4 shrink-0" /><span className="hidden max-w-24 truncate md:inline">{selectedDirectoryLabel}</span></ToolbarButton>
      <ToolbarPopover label="筛选" title={t(memory.scope === 'saved' ? '筛选组合' : '筛选片段')} width={340} count={filterCount} active={activeFilters}>
        {() => <div className="space-y-3.5">
          <FilterToggleButton active={favoritesSelected} tone="rose" icon={<Heart className={favoritesSelected ? 'fill-current' : ''} />} onClick={toggleFavorites}>{t('只看收藏')}</FilterToggleButton>
          <div>
            <span className={TOOLBAR_LABEL_CLASS}>{t('封面')}</span>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5" role="group" aria-label={t('封面')}>
              <FilterToggleButton active={coverFilter === 'all'} onClick={() => { setCoverFilter('all'); resetScroll(); }}>{t('全部')}</FilterToggleButton>
              <FilterToggleButton active={coverFilter === 'with'} onClick={() => { setCoverFilter('with'); resetScroll(); }}>{t('封面')}</FilterToggleButton>
              <FilterToggleButton active={coverFilter === 'without'} onClick={() => { setCoverFilter('without'); resetScroll(); }}>{t('无封面')}</FilterToggleButton>
            </div>
          </div>
          {directoryScope && (
            <>
              <div>
                <span className={TOOLBAR_LABEL_CLASS}>{t('抽取状态')}</span>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5" role="group" aria-label={t('抽取状态')}>
                  {([
                    ['all', '全部'],
                    ['eligible', '可抽取'],
                    ['unmarked', '未标记'],
                    ['mixed', '混合'],
                  ] as const).map(([value, label]) => (
                    <FilterToggleButton
                      key={value}
                      active={memory.purposeStatus === value}
                      tone={value === 'unmarked' || value === 'mixed' ? 'amber' : 'indigo'}
                      onClick={() => updateMemory({ ...memory, purposeStatus: value })}
                    >
                      <span>{t(label)}</span>
                      <span className="ml-1 tabular-nums opacity-65">{purposeStatusCounts[value]}</span>
                    </FilterToggleButton>
                  ))}
                </div>
              </div>
              <fieldset className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <legend className={TOOLBAR_LABEL_CLASS}>{t('用途')}</legend>
                  {memory.purposes.length > 0 && (
                    <button
                      type="button"
                      className="mobile-touch text-xs font-semibold text-indigo-600 dark:text-indigo-300"
                      onClick={() => updateMemory({ ...memory, purposes: [] })}
                    >
                      {t('重置')}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PROMPT_PURPOSE_IDS.map(id => {
                    const purposeId = id as PromptPurposeId;
                    const active = memory.purposes.includes(purposeId);
                    const count = purposeCounts.get(purposeId) || 0;
                    return (
                      <FilterToggleButton
                        key={purposeId}
                        active={active}
                        className="!h-8 !w-auto !px-2.5"
                        onClick={() => {
                          const next = active
                            ? memory.purposes.filter(item => item !== purposeId)
                            : [...memory.purposes, purposeId];
                          updateMemory({ ...memory, purposes: next });
                        }}
                      >
                        <span>{t(promptPurposeLabel(purposeId))}</span>
                        <span className="ml-1 tabular-nums opacity-65">{count}</span>
                      </FilterToggleButton>
                    );
                  })}
                </div>
              </fieldset>
            </>
          )}
          {memory.scope === 'saved' && (
            <div>
              <span className={TOOLBAR_LABEL_CLASS}>{t('类型')}</span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5" role="group" aria-label={t('类型')}>
                <FilterToggleButton active={combinationKindFilter === 'all'} onClick={() => { setCombinationKindFilter('all'); resetScroll(); }}>{t('全部')}</FilterToggleButton>
                <FilterToggleButton active={combinationKindFilter === 'assembled'} onClick={() => { setCombinationKindFilter('assembled'); resetScroll(); }}>{t('片段拼装')}</FilterToggleButton>
                <FilterToggleButton active={combinationKindFilter === 'raw'} onClick={() => { setCombinationKindFilter('raw'); resetScroll(); }}>{t('整段摘录')}</FilterToggleButton>
              </div>
            </div>
          )}
          <label className={TOOLBAR_LABEL_CLASS}>{t('排序')}<select aria-label={t('排序')} value={memory.sort} className={TOOLBAR_FIELD_CLASS}
            onChange={event => updateMemory({ ...memory, sort: event.target.value as 'updated' | 'name' })}><option value="updated">{t('最近更新')}</option><option value="name">{t('名称')}</option></select></label>
          <FilterPanelFooter onReset={() => { setTags([]); setQuery(''); setCoverFilter('all'); setCombinationKindFilter('all'); updateMemory(memory.scope === 'saved' ? { ...memory, combinationFavorites: false, sort: 'updated' } : { ...memory, favorites: false, purposes: [], purposeStatus: 'all', sort: 'updated' }); }} />
        </div>}
      </ToolbarPopover>
      <ReadingBookmarkButton<PromptLibraryBookmarkState>
        scope="content-library"
        disabled={countsPending}
        onCaptureCurrent={() => bookmarkTracker.captureCurrentDraft()}
        onJump={jumpToPromptBookmark}
        notify={notify}
      />
      <ToolbarSearch value={query} trailing={!countsPending && <ToolbarCountBadge inline total={scopeTotal} loaded={shown.length} />} aria-label={t('搜索名称、正文或标签')} placeholder={t(wide ? '搜索名称、正文或标签' : '搜索')}
        onChange={event => { setQuery(event.target.value); resetScroll(); }} className="max-[360px]:!pl-2" containerClassName="min-w-0 flex-1 md:max-w-none! max-[360px]:[&>svg]:hidden" />
      {canMultiSelect && (selecting ? (
        <SelectionActionMenu
          selectedCount={selectedEntries.length}
          countLabel={t('已选 {0} 条', [selectedEntries.length])}
          progressLabel={bulkProgress ? `${bulkProgress.completed}/${bulkProgress.total}` : undefined}
          busy={bulkBusy}
          onSelectAll={() => setSelectedIds(new Set(shown.map(entry => entry.chain.id)))}
          onInvert={() => setSelectedIds(previous => new Set(shown.filter(entry => !previous.has(entry.chain.id)).map(entry => entry.chain.id)))}
          onClear={() => setSelectedIds(new Set())}
          onExit={() => { setSelectedIds(new Set()); setSelecting(false); }}
          actions={[
            ...(directoryScope && onBatchUpdateDirectories ? [{
              label: '设置文件夹',
              ariaLabel: '设置文件夹',
              icon: <FolderCog />,
              disabled: bulkBusy || directoriesBusy || !selectedEntries.length,
              onClick: openBatchDirectories,
            }] : []),
            ...(!directoryScope && (onBatchUpdateCombinationDirectories || onBatchUpdateTags) ? [{
              label: '设置文件夹',
              ariaLabel: '设置文件夹',
              icon: <FolderCog />,
              disabled: bulkBusy || categoriesBusy || !selectedCombinationEntries.length,
              onClick: openBatchComboDirectories,
            }] : []),
            {
              label: '生成封面',
              ariaLabel: '生成封面',
              icon: <ImagePlus />,
              disabled: bulkBusy || !selectedEntries.length,
              onClick: () => coverActions.requestCoversBatch(selectedEntries),
            },
            ...(onBulkDelete ? [{
              label: '删除',
              ariaLabel: '删除',
              icon: <Trash2 />,
              tone: 'danger' as const,
              disabled: bulkBusy || !selectedEntries.length,
              onClick: () => void handleBulkDeleteSelected(),
            }] : []),
          ]}
        />
      ) : (
        <ToolbarButton className="max-md:hidden !px-2.5 xl:min-w-[92px]" disabled={bulkBusy || !shown.length} onClick={() => void beginSelection()} aria-label={t('多选')} title={t('多选')}>
          <ListChecks className="h-4 w-4" /><span className="toolbar-responsive-label hidden xl:inline">{t('多选')}</span>
        </ToolbarButton>
      ))}
    </>
  );

  // 卡片操作统一走 ref 包装，避免状态变化导致所有未受影响的卡片 Memo 失效。
  const cardActionsRef = useRef({
    toggleSelected,
    buildPromptBookmarkDraft,
    selecting,
    selectedIds,
    selectedEntries,
    directoryScope,
    bookmarkTracker,
    selectEntry,
    remove,
    onClearCover,
    coverActions,
    notify,
  });
  cardActionsRef.current = {
    toggleSelected,
    buildPromptBookmarkDraft,
    selecting,
    selectedIds,
    selectedEntries,
    directoryScope,
    bookmarkTracker,
    selectEntry,
    remove,
    onClearCover,
    coverActions,
    notify,
  };
  const handleCardToggleSelect = useCallback((id: string) => cardActionsRef.current.toggleSelected(id), []);
  const handleCardToggleBookmark = useCallback((chain: PromptChain) => {
    const { buildPromptBookmarkDraft: buildDraft, notify: sendNotify } = cardActionsRef.current;
    const res = toggleCardReadingBookmark('content-library', buildDraft(chain));
    sendNotify(res.added ? t('已加入书签') : t('已移除书签'));
  }, []);
  const handleCardDragStart = useCallback((event: React.DragEvent<HTMLElement>, chainId: string) => {
    const { selecting: isSelecting, selectedIds: activeSelectedIds, selectedEntries: activeEntries, directoryScope: isDirScope } = cardActionsRef.current;
    if (isDirScope) {
      const ids = isSelecting && activeSelectedIds.has(chainId) ? activeEntries.map(item => item.id) : [chainId];
      event.dataTransfer.setData(PROMPT_LIBRARY_ENTRY_DRAG_TYPE, JSON.stringify(ids));
    } else {
      const ids = isSelecting && activeSelectedIds.has(chainId)
        ? activeEntries.filter(item => !isPromptLibraryCharacterProjection(item)).map(item => item.id)
        : [chainId];
      if (!ids.length) { event.preventDefault(); return; }
      event.dataTransfer.setData(PROMPT_LIBRARY_COMBINATION_DRAG_TYPE, JSON.stringify(ids));
    }
    event.dataTransfer.effectAllowed = 'link';
  }, []);
  const handleCardOpen = useCallback((chain: PromptChain) => {
    cardActionsRef.current.bookmarkTracker.recordExplicitAnchor(chain.id);
    void cardActionsRef.current.selectEntry(chain);
  }, []);
  const handleCardDelete = useCallback((chain: PromptChain) => {
    void cardActionsRef.current.remove(chain);
  }, []);
  const handleCardClearCover = useCallback(async (chain: PromptChain) => {
    const clear = cardActionsRef.current.onClearCover;
    if (clear) await clear(chain);
  }, []);
  const handleCardGenerateCover = useCallback((chain: PromptChain) => {
    cardActionsRef.current.coverActions.requestCover(chain);
  }, []);

  // 计算批量目录设置弹窗的勾选与半选态
  const batchSelectedDirIds: string[] = [];
  const batchMixedDirIds: string[] = [];
  if (batchDirOpen) {
    for (const node of directories.nodes) {
      const count = selectedEntries.filter(chain => getPromptLibraryEntryDirectoryIds(chain, directories).includes(node.id)).length;
      const touched = Object.hasOwn(batchDirChanges, node.id);
      if (touched ? batchDirChanges[node.id] : count === selectedEntries.length) batchSelectedDirIds.push(node.id);
      if (!touched && count > 0 && count < selectedEntries.length) batchMixedDirIds.push(node.id);
    }
  }

  // 计算批量组合目录设置弹窗的勾选与半选态
  const batchSelectedComboDirIds: string[] = [];
  const batchMixedComboDirIds: string[] = [];
  if (batchComboDirOpen) {
    for (const node of categoryTree.nodes) {
      const count = selectedCombinationEntries.filter(chain => getCustomChainTags(chain.tags).includes(node.id)).length;
      const touched = Object.hasOwn(batchComboDirChanges, node.id);
      if (touched ? batchComboDirChanges[node.id] : count === selectedCombinationEntries.length && count > 0) batchSelectedComboDirIds.push(node.id);
      if (!touched && count > 0 && count < selectedCombinationEntries.length) batchMixedComboDirIds.push(node.id);
    }
  }

  return <>
    {toolbarSlot && createPortal(toolbar, toolbarSlot)}
    <div data-workspace-body className="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row" style={{ '--workspace-chrome-height': '0px' } as React.CSSProperties}>
      <PromptLibraryUnifiedNavigation
        id={navigationId}
        scope={memory.scope === 'saved' ? 'saved' : 'items'}
        onSwitchScope={handleSwitchScope}
        expanded={foldersExpanded}
        onRequestClose={() => setNavigationOpen(false)}
        countsPending={countsPending}
        notify={notify}
        directories={directories}
        fragmentEntries={libraryChains}
        selectedDirectoryIds={memory.directoryIds}
        allDirectoriesSelected={memory.allDirectories}
        fragmentUnclassified={memory.unclassified}
        onSelectDirectory={handleSelectFragmentDirectory}
        onCreateDirectory={onCreateDirectory}
        onRenameDirectory={onRenameDirectory}
        onDeleteDirectory={onDeleteDirectory}
        onMoveDirectory={onMoveDirectory}
        onDropEntries={onMoveEntriesToDirectory}
        directoriesDisabled={directoriesBusy || bulkBusy}
        combinationChains={combinationChains}
        categoryNames={categoryNames}
        categoryTree={categoryTree}
        selectedCategory={memory.combinationCategory}
        categoryUnclassified={memory.combinationUnclassified}
        onSelectCategory={handleSelectCombinationCategory}
        onCreateCategory={onCreateCategory}
        onUpdateCategory={onUpdateCategory}
        onDeleteCategory={onDeleteCategory}
        onMoveCombinationsToCategory={onMoveCombinationsToCategory}
        categoriesDisabled={categoriesBusy || bulkBusy}
      />
      <div className={`aitag-split relative grid min-h-0 min-w-0 flex-1 grid-cols-1 ${selected ? 'lg:grid-cols-[minmax(0,1fr)_460px]' : ''}`}>
        <div
          ref={scrollRef}
          onScroll={event => {
            selectionAnchor.onScroll();
            scrollPositions.current[memory.scope] = event.currentTarget.scrollTop;
            schedulePersistScroll();
            bookmarkTracker.onScrollTrack();
          }}
          className="workspace-scroll-viewport min-h-0 min-w-0 flex-1 overflow-y-auto p-4 pb-28 md:p-6"
        >
          {shown.length ? (
            <PromptLibraryGallery
              chains={shownChains}
              scrollRef={scrollRef}
              fitColumns={!!selectedId}
              resetKey={galleryResetKey}
              renderCard={chain => {
                const entry = shownById.get(chain.id)!;
                const name = chain.name?.trim() || entry.summary.split(/[\r\n]/)[0].slice(0, 48) || t('未命名');
                const summary = promptBrowseSummary(entry, deferredQuery);
                const bilingual = !chain.previewImage ? bilingualOf(chain) : '';
                void coverActions.revision;
                const coverGeneration = coverActions.getGeneration(chain.id);
                const coverBusy = coverActions.isBusy(chain.id);
                const draggableCard = directoryScope
                  ? Boolean(onMoveEntriesToDirectory && !directoriesBusy && !bulkBusy)
                  : Boolean(onMoveCombinationsToCategory && !categoriesBusy && !bulkBusy && !isPromptLibraryCharacterProjection(chain));
                const rawPurposeStatus = isFragmentScope(entry) && !isPromptLibraryCharacterProjection(chain)
                  ? getPromptPurposeCandidateStatus(chain, undefined, directories).reason
                  : '';
                const purposeStatus = rawPurposeStatus === 'unmarked' || rawPurposeStatus === 'mixed' ? rawPurposeStatus : undefined;
                return (
                  <PromptLibraryBrowserCardItem
                    chain={chain}
                    directories={directories}
                    omitDirectoryIds={omitDirectoryIds}
                    purposeStatus={purposeStatus}
                    categoryLabel={categoryLabel}
                    name={name}
                    summaryText={summary || t('还没有提示词')}
                    bilingualPreview={bilingual && bilingual !== summary ? bilingual : undefined}
                    highlightRegex={highlightRegex}
                    selected={!selecting && selectedId === chain.id}
                    selecting={selecting}
                    checked={selectedIds.has(chain.id)}
                    bookmarked={bookmarkedPromptIds.has(chain.id)}
                    dimmed={!selecting && selectionFocusEnabled && !!selectedId && selectedId !== chain.id}
                    busy={deletingId === chain.id}
                    deleteDisabled={!!deletingId || bulkBusy}
                    draggable={draggableCard}
                    usageCount={usageById.get(chain.id) || 0}
                    coverGeneration={coverGeneration}
                    coverBusy={coverBusy}
                    coverDisabled={!promptLibraryCoverContent(chain)}
                    hasDelete={Boolean(onDelete)}
                    hasClearCover={Boolean(onClearCover && chain.previewImage)}
                    notify={notify}
                    onToggleSelect={handleCardToggleSelect}
                    onToggleBookmark={handleCardToggleBookmark}
                    onDragStart={handleCardDragStart}
                    onOpen={handleCardOpen}
                    onDelete={handleCardDelete}
                    onClearCover={handleCardClearCover}
                    onGenerateCover={handleCardGenerateCover}
                    onManageCoverGeneration={coverActions.manageGeneration}
                  />
                );
              }}
            />
          ) : countsPending ? (
            <PromptLibraryReadStatus chainsLoading={chainsLoading} chainsError={chainsError} onRetryChains={onRetryChains} />
          ) : favoritesSelected && favorites.status !== 'ready' ? (
            favorites.status === 'error' ? <EmptyState title={t('收藏库加载失败，请稍后重试')} /> : <PageSpinner />
          ) : (
            <EmptyState
              className="min-h-[60vh]"
              icon={<Library aria-hidden="true" />}
              title={t(entries.length ? (memory.scope === 'saved' ? '没有匹配的组合' : '没有匹配的片段') : '提示词库还是空的')}
              action={
                emptyFiltersActive ? (
                  <ToolbarButton onClick={resetAllFilters}>{t('清除筛选')}</ToolbarButton>
                ) : memory.scope === 'saved' && onSaveCombination ? (
                  <ToolbarButton tone="primary" onClick={openNewEntryDialog}>
                    <Plus />
                    <span>{t('新建')}</span>
                  </ToolbarButton>
                ) : !entries.length && (onSaveCombination || onCapture) ? (
                  <ToolbarButton tone="primary" onClick={onSaveCombination ? openNewEntryDialog : onCapture}>
                    <Plus />
                    <span>{t('新建')}</span>
                  </ToolbarButton>
                ) : undefined
              }
            />
          )}
        </div>
        {coverActions.settingsDialog}
        {selected && (selected.section === 'items' && renderEntryEditor ? (
          renderEntryEditor(selected.chain, {
            onClose: finishClose,
            actionsRef: editorActions,
            onUse: () => { void handleUseEntry(selected.chain); },
          })
        ) : (
          <PromptLibraryCombinationDetail
            chain={selected.chain}
            allChains={chains}
            directories={directories}
            categoryTree={categoryTree}
            combinationTags={combinationTags}
            categoryLabel={categoryLabel}
            tagAssistEnabled={tagAssistEnabled}
            headerLeadingActions={detailLeadingActions}
            headerTrailingActions={detailTrailingActions}
            notify={notify}
            onClose={closeDetail}
            onRename={onRenameChain}
            onUpdateTags={onUpdateTags}
            onSave={onSaveCombination}
            onEditParts={onSaveCombination ? () => setComposerState({ open: true, chain: selected.chain, entity: 'combination' }) : undefined}
            onOpenFragment={handleOpenFragmentFromCombination}
          />
        ))}
      </div>
    </div>
    {onSaveCombination && (
      <ImagePreviewPortal>
        <PromptCombinationComposerDialog
          open={composerState.open}
          initialChain={composerState.chain}
          initialEntity={composerState.entity}
          initialDirectoryIds={composerState.chain ? undefined : (memory.scope === 'items' && !memory.allDirectories && !memory.unclassified ? memory.directoryIds : [])}
          initialTags={composerState.chain ? undefined : (memory.scope === 'saved' && memory.combinationCategory ? [memory.combinationCategory] : [])}
          fragments={libraryChains}
          directories={directories}
          categoryTree={categoryTree}
          categoryNames={categoryNames}
          categoryLabel={categoryLabel}
          tagAssistEnabled={tagAssistEnabled}
          onOpenAiGenerate={onGenerate ? target => {
            const activeComboTags = memory.scope === 'saved' && memory.combinationCategory
              ? [memory.combinationCategory]
              : [];
            setComposerState({ open: false, chain: null, entity: target });
            onGenerate(target, activeComboTags, categoryTree);
          } : undefined}
          onOpenAiExtract={onExtract ? () => { setComposerState(previous => ({ ...previous, open: false, chain: null })); onExtract(); } : undefined}
          onReverseTag={onReverseForComposer}
          appendRawText={composerReverseText}
          onSaveFragment={onSaveFragment}
          onSave={onSaveCombination}
          onSaved={savedId => {
            if (savedId) setSelectedId(savedId);
          }}
          onClose={() => setComposerState(previous => ({ ...previous, open: false, chain: null }))}
        />
      </ImagePreviewPortal>
    )}
    {onSelectCoverFromHistory && (
      <>
        <input
          ref={uploadCoverInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label={t('上传本地图片')}
          className="hidden"
          onChange={event => {
            const file = event.target.files?.[0];
            event.currentTarget.value = '';
            void handleUploadDetailCoverFile(file);
          }}
        />
        <HistoryImagePicker
          zIndex={2200}
          allowImportParams={false}
          open={historyCoverChain !== null}
          onClose={() => setHistoryCoverChain(null)}
          scopeChainId={historyCoverChain?.id || null}
          onSelect={(item: LocalGenItem) => {
            const target = historyCoverChain;
            setHistoryCoverChain(null);
            if (!target) return;
            void onSelectCoverFromHistory(target, promptLibraryHistoryImageUrl(item.id)).then(
              () => notify(t('已更新封面')),
              cause => notify(t('更新封面失败：{0}', [cause instanceof Error ? cause.message : String(cause)]), 'error'),
            );
          }}
        />
      </>
    )}
    {duplicatesOpen && (
      <ImagePreviewPortal>
        <PromptLibraryDuplicatesDialog
          open={duplicatesOpen}
          chains={chains}
          initialScope={memory.scope === 'saved' ? 'saved' : 'items'}
          onDeleteIds={handleDeleteDuplicateIds}
          onOpenEntry={chain => {
            const targetScope = librarySectionOf(chain) === 'saved' ? 'saved' : 'items';
            if (targetScope !== memory.scope) {
              updateMemory({ ...memory, scope: targetScope });
            }
            setSelectedId(chain.id);
          }}
          notify={notify}
          onClose={() => setDuplicatesOpen(false)}
        />
      </ImagePreviewPortal>
    )}
    {packageOpen && (
      <ImagePreviewPortal>
        <PromptLibraryPackageDialog
          open={packageOpen}
          chains={chains}
          directories={directories}
          onImportFragment={onSaveFragment}
          onImportCombination={onSaveCombination}
          notify={notify}
          onClose={() => setPackageOpen(false)}
        />
      </ImagePreviewPortal>
    )}
    {batchDirOpen && (
      <LibraryDialog title="设置文件夹" busy={bulkBusy} onClose={() => { if (!bulkBusy) setBatchDirOpen(false); }}>
        <p className="text-sm text-gray-500">{t('已选 {0} 条', [selectedEntries.length])}</p>
        <div className="max-h-72 overflow-y-auto">
          <DirectoryTreeChecklist
            collapsible
            nodes={directories.nodes}
            selectedIds={batchSelectedDirIds}
            mixedIds={batchMixedDirIds}
            disabled={bulkBusy}
            onToggle={(id, nextChecked) => setBatchDirChanges(previous => ({ ...previous, [id]: nextChecked }))}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <ToolbarButton disabled={bulkBusy} onClick={() => setBatchDirOpen(false)}>{t('取消')}</ToolbarButton>
          <ToolbarButton tone="primary" disabled={bulkBusy || !Object.keys(batchDirChanges).length} onClick={() => void saveBatchDirectories()}>
            <FolderCog className="h-4 w-4" />{t('保存')}
          </ToolbarButton>
        </div>
      </LibraryDialog>
    )}
    {batchComboDirOpen && (
      <LibraryDialog title="设置文件夹" busy={bulkBusy} onClose={() => { if (!bulkBusy) setBatchComboDirOpen(false); }}>
        <p className="text-sm text-gray-500">{t('已选 {0} 条', [selectedCombinationEntries.length])}</p>
        <div className="max-h-72 overflow-y-auto">
          <DirectoryTreeChecklist
            collapsible
            nodes={categoryTree.nodes}
            selectedIds={batchSelectedComboDirIds}
            mixedIds={batchMixedComboDirIds}
            disabled={bulkBusy}
            onToggle={(id, nextChecked) => setBatchComboDirChanges(previous => ({ ...previous, [id]: nextChecked }))}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <ToolbarButton disabled={bulkBusy} onClick={() => setBatchComboDirOpen(false)}>{t('取消')}</ToolbarButton>
          <ToolbarButton tone="primary" disabled={bulkBusy || !Object.keys(batchComboDirChanges).length} onClick={() => void saveBatchComboDirectories()}>
            <FolderCog className="h-4 w-4" />{t('保存')}
          </ToolbarButton>
        </div>
      </LibraryDialog>
    )}
  </>;
};

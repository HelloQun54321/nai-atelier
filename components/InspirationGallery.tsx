import { useGalleryFrostedCaption } from '../services/appearancePreferences';
import { t, useLanguage } from '../services/i18n';
import React, { useCallback, useContext, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Download, Folder, FolderCog, GripVertical, ListChecks, LoaderCircle, Plus, Sparkles, Tags, Trash2 } from 'lucide-react';
import { db } from '../services/dbService';
import { MobileBottomSheet, MobileOverflowMenu } from './MobileUI';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { DirectoryTreeNavigation } from './DirectoryTreeNavigation';
import { beginSidebarTransition, endSidebarTransition } from '../services/sidebarTransition';
import { DirectoryTreeChecklist } from './DirectoryTreeChecklist';
import { DirectoryNodeDialog } from './DirectoryNodeDialog';
import { SelectionActionMenu } from './SelectionActionMenu';
import { getDirectoryDescendantIds, getDirectoryPath } from '../services/directoryTree.mjs';
import { Inspiration, InspirationBoard, InspirationSourceType, PromptChain, User } from '../types';
import { createUuid } from '../services/id';
import { COLLECTION_SORT_LABELS, CollectionSort, collectionGroupKey, getCollectionBoardIds, getCollectionTags, groupCollectionItems, normalizeInspirationTags, rememberCollectionFolder, sortCollectionGroups, sourceLabel } from '../services/inspirationUtils';
import { useConfirmDialog } from './ConfirmDialog';
import { EmptyState, InlineSpinner, PageSpinner, ToolbarButton, ToolbarSearch, WorkspaceChrome, WorkspaceToolbar } from './DesignSystem';
import { AnchoredToolbarPopover, FilterPanelFooter, TOOLBAR_FIELD_CLASS, TOOLBAR_LABEL_CLASS, ToolbarPopover } from './ToolbarPopover';
import { SearchFilterChips } from './SearchFilterChips';
import { ToolbarCountBadge } from './ToolbarCountBadge';
import { ImageActivityContext } from './SmartImage';
import { mobileGalleryClassName, mobileGalleryStyle, useMobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { InspirationDetail } from './inspiration/InspirationDetail';
import { CollectionCard } from './inspiration/CollectionCard';
import { CollectionTagManager } from './inspiration/CollectionTagManager';
import { CollectionImportDialog } from './inspiration/CollectionImportDialog';
import { DetailSidePanel } from './DetailPanel';
import { useMobileHistoryLayer } from './MobileUI';
import { CollectionFolderPicker, CollectionTagInput } from './inspiration/CollectionControls';
import { useGallerySelectionAnchor } from './useGallerySelectionAnchor';
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import { useGalleryLoadMore } from './useGalleryLoadMore';
import { ShortestColumnMasonry, useMasonryColumnCount } from './ShortestColumnMasonry';
import { useImageRatios } from './useImageRatios';
import {
  ReadingBookmarkEntry,
  toggleCardReadingBookmark,
  useReadingBookmarks,
} from '../services/readingBookmarks';
import { useReadingBookmarkTracker } from './useReadingBookmarkTracker';
import { ReadingBookmarkButton } from './ReadingBookmarkButton';
import { BOARD_COLORS, canEditItem, CollectionButton, SmartCollection, sourceIcon, splitTags } from './inspiration/InspirationShared';
import { getMobileOriginalUrl } from '../services/mobileImageCache';
import { batchDownloadImages, notifyBatchExportResult, sanitizeExportFilename, type BatchDownloadProgress } from '../services/batchImageDownload';
import type { NotifyFn } from './Layout';

const collectionSource = (source?: InspirationSourceType): InspirationSourceType =>
  source === 'codex-community' ? 'codex' : source || 'other';
const collectionSourceLabel = (source: InspirationSourceType) => source === 'codex' ? '所长法典' : sourceLabel(source);

interface InspirationGalleryProps {
  selectionFocusEnabled?: boolean;
  currentUser: User;
  inspirationsData: Inspiration[] | null;
  loadError?: string;
  onRefresh: () => Promise<void>;
  onImportRefresh?: () => Promise<void>;
  notify: NotifyFn;
  onNavigateToPlayground?: () => void;
  chains?: PromptChain[];
  onCreateArtistChain?: (chain: PromptChain) => Promise<void>;
  onSetChainCover?: (chainId: string, imageUrl: string) => Promise<void>;
}

const collectionCardKey = (group: Inspiration[]) => collectionGroupKey(group[0]);
/** 首屏只渲染一批作品组：收藏库可能上百组，全量渲染会让进入页面卡住数秒。 */
const COLLECTION_RENDER_BATCH = 60;

const isLocalFileDrag = (data: DataTransfer) => Array.from(data.types || []).includes('Files') || Boolean(data.files?.length);

export const InspirationGallery: React.FC<InspirationGalleryProps> = ({ currentUser, inspirationsData, loadError, onRefresh, onImportRefresh, notify, onNavigateToPlayground, selectionFocusEnabled = true }) => {
  useLanguage();
  const confirmAction = useConfirmDialog();
  const imageDisplay = useMobileImageDisplayPreferences('favorites');
  const mainScrollRef = useRef<HTMLDivElement>(null);
  const galleryContentRef = useRef<HTMLDivElement>(null);
  const active = useContext(ImageActivityContext);
  const [boards, setBoards] = useState<InspirationBoard[]>([]);
  const [boardsLoading, setBoardsLoading] = useState(true);
  const [boardsError, setBoardsError] = useState('');
  const boardsLoadSequence = useRef(0);
  const [tagsLoading, setTagsLoading] = useState(true);
  const [tagsError, setTagsError] = useState('');
  const navigationId = useId();
  const [navigationExpanded, setNavigationExpanded] = useState(() => { try { return localStorage.getItem('nai-collection-navigation-expanded') === 'true'; } catch { return false; } });
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const [bulkFolderOpen, setBulkFolderOpen] = useState(false);
  const [bulkTagOpen, setBulkTagOpen] = useState(false);
  const selectionMenuAnchorRef = useRef<HTMLDivElement>(null);
  const isMobileViewport = () => typeof window !== 'undefined' && window.innerWidth < 768;
  const toggleNavigation = () => {
    if (isMobileViewport()) {
      setMobileNavigationOpen(previous => !previous);
      return;
    }
    beginSidebarTransition(240);
    setNavigationExpanded(previous => {
      const next = !previous;
      try { localStorage.setItem('nai-collection-navigation-expanded', String(next)); } catch { /* 本端偏好不可写时仍可收展。 */ }
      return next;
    });
  };
  const [collection, setCollection] = useState<SmartCollection>('all');
  const [boardId, setBoardId] = useState('');
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<InspirationSourceType | ''>('');
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [tagQuery, setTagQuery] = useState('');
  const [tagNames, setTagNames] = useState<string[] | null>(null);
  const [sort, setSort] = useState<CollectionSort>(() => {
    try { const saved = localStorage.getItem('nai-collection-sort'); return saved && Object.keys(COLLECTION_SORT_LABELS).includes(saved) ? saved as CollectionSort : 'newest'; }
    catch { return 'newest'; }
  });
  useEffect(() => { try { localStorage.setItem('nai-collection-sort', sort); } catch { /* 排序偏好不可写不影响当前浏览。 */ } }, [sort]);
  const draggedIdsRef = useRef<string[]>([]);
  const movingRef = useRef(false);
  const boardOrderSavingRef = useRef(false);
  const boardDragRef = useRef<{ id: string; pointerId: number; targetId: string } | null>(null);
  const [boardDrag, setBoardDrag] = useState<{ id: string; targetId: string } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const deletingRef = useRef(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [tagManagerOpen, setTagManagerOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [workGroup, setWorkGroup] = useState<string | null>(null);
  const selectionAnchor = useGallerySelectionAnchor(mainScrollRef, galleryContentRef, workGroup, active, selectionFocusEnabled);
  const resultKey = JSON.stringify([collection, boardId, search, sourceFilter, [...tagFilter].sort(), sort]);
  const onMainScrollRestore = useKeepAliveScrollRestore(mainScrollRef, 'inspiration', { skipRestore: selectionAnchor.hasAnchor, resetKey: resultKey, onReset: selectionAnchor.clearAnchor });
  const closeGroup = useMobileHistoryLayer(Boolean(workGroup), () => { selectionAnchor.preserveOnClose(); setWorkGroup(null); }, 'collection-work');
  const { prepareSelection } = selectionAnchor;
  const openGroup = useCallback((key: string) => { prepareSelection(key); setWorkGroup(key); }, [prepareSelection]);
  const [importRequest, setImportRequest] = useState<{ files: File[]; boardId: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [bulkDownloadProgress, setBulkDownloadProgress] = useState<BatchDownloadProgress | null>(null);
  const bulkDownloadAbortRef = useRef<AbortController | null>(null);
  const [boardEditor, setBoardEditor] = useState<{ id?: string; name: string; color: string; parentId: string | null } | null>(null);
  const [bulkTag, setBulkTag] = useState('');
  const items = useMemo(() => (inspirationsData || []).map(item => ({ ...item, tags: getCollectionTags(item) })), [inspirationsData]);
  const editableIds = useMemo(() => new Set(items.filter(item => !item.archived && currentUser.role !== 'guest' && canEditItem(item, currentUser)).map(item => item.id)), [items, currentUser.id, currentUser.role]);
  const selectedItems = useMemo(() => items.filter(item => editableIds.has(item.id) && selectedIds.has(item.id)), [items, editableIds, selectedIds]);
  const selectedWorks = useMemo(() => new Set(selectedItems.map(collectionGroupKey)).size, [selectedItems]);
  useEffect(() => {
    setSelectedIds(previous => {
      const next = new Set([...previous].filter(id => editableIds.has(id)));
      return next.size === previous.size ? previous : next;
    });
  }, [editableIds]);

  const loadBoards = useCallback(async () => {
    const sequence = ++boardsLoadSequence.current;
    setBoardsLoading(true); setBoardsError('');
    try { const next = await db.getInspirationBoards(); if (sequence === boardsLoadSequence.current) setBoards(next); }
    catch (error: any) { if (sequence === boardsLoadSequence.current) { setBoardsError(error.message || '收藏夹加载失败'); notify(error.message || '收藏夹加载失败', 'error'); } }
    finally { if (sequence === boardsLoadSequence.current) setBoardsLoading(false); }
  }, [notify]);
  const loadTagNames = async () => {
    setTagsLoading(true); setTagsError('');
    try { setTagNames(await db.getCollectionTagNames()); }
    catch (error: any) { setTagsError(error.message || '标签加载失败'); notify(error.message || t('标签加载失败'), 'error'); }
    finally { setTagsLoading(false); }
  };
  const saveTagNames = async (tags: string[]) => { setTagNames(await db.saveCollectionTagNames(tags)); };
  useEffect(() => { void loadBoards(); void loadTagNames(); }, []);
  useEffect(() => {
    const changed = (event: Event) => {
      if ((event as CustomEvent<{ resource?: string }>).detail?.resource === 'inspiration_boards') void loadBoards();
    };
    window.addEventListener('nai-project-data-changed', changed);
    return () => { window.removeEventListener('nai-project-data-changed', changed); };
  }, [loadBoards]);

  const counts = useMemo(() => ({
    all: items.filter(item => !item.archived).length,
    unorganized: items.filter(item => !item.archived && !getCollectionBoardIds(item).length).length,
  }), [items]);

  const allTags = useMemo(() => {
    const tagCounts = new Map<string, number>();
    (tagNames || []).forEach(tag => tagCounts.set(tag, 0));
    items.forEach(item => (item.tags || []).forEach(tag => tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1)));
    return Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [items, tagNames]);
  const detailTagSuggestions = useMemo(() => allTags.map(([tag]) => tag).sort((a, b) => a.localeCompare(b)), [allTags]);
  const matchingTags = useMemo(() => allTags.filter(([tag]) => tag.toLowerCase().includes(tagQuery.trim().toLowerCase())), [allTags, tagQuery]);

  // 搜索防抖 + 并发延迟：击键不即时触发全量 items 过滤重算，且保持大集合渲染流畅
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  const deferredSearch = useDeferredValue(debouncedSearch);

  // 侧栏来源计数与收藏夹名称查找：避免每次渲染 O(来源数×items) 与每卡 O(boards)
  const sourceCounts = useMemo(() => {
    const result: Record<string, number> = {};
    items.forEach(item => {
      if (item.archived) return;
      const key = collectionSource(item.sourceType);
      result[key] = (result[key] || 0) + 1;
    });
    return result;
  }, [items]);
  const availableSources = useMemo(() => {
    return (['history', 'aitag', 'codex', 'danbooru', 'pixiv', 'upload', 'agent', 'artist', 'character', 'chain', 'other'] as InspirationSourceType[])
      .filter(source => (sourceCounts[source] || 0) > 0 || source === sourceFilter);
  }, [sourceCounts, sourceFilter]);
  const boardNameById = useMemo(() => new Map(boards.map(board => [board.id, board.name])), [boards]);
  const boardAncestors = useMemo(() => new Map(boards.map(board => [board.id, getDirectoryPath(boards, board.id).map(parent => parent.id)])), [boards]);
  const filteredBoardIds = useMemo(() => boardId ? getDirectoryDescendantIds(boards, boardId) : null, [boards, boardId]);
  const boardCounts = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach(item => {
      if (item.archived) return;
      const ancestors = new Set(getCollectionBoardIds(item).flatMap(id => boardAncestors.get(id) || []));
      ancestors.forEach(id => counts.set(id, (counts.get(id) || 0) + 1));
    });
    return counts;
  }, [items, boardAncestors]);

  const filtered = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase();
    return items.filter(item => {
      if (item.archived) return false;
      if (collection === 'unorganized' && getCollectionBoardIds(item).length) return false;
      if (sourceFilter && collectionSource(item.sourceType) !== sourceFilter) return false;
      if (filteredBoardIds && !getCollectionBoardIds(item).some(id => filteredBoardIds.has(id))) return false;
      if (!tagFilter.every(tag => (item.tags || []).includes(tag))) return false;
      if (query && ![item.title, item.prompt, item.negativePrompt, ...(item.tags || [])].join('\n').toLowerCase().includes(query)) return false;
      return true;
    }).sort((a, b) => {
      return b.createdAt - a.createdAt;
    });
  }, [items, collection, filteredBoardIds, sourceFilter, tagFilter, deferredSearch]);

  const groups = useMemo(() => sortCollectionGroups(groupCollectionItems(filtered), sort), [filtered, sort]);
  const allGroups = useMemo(() => new Map(groupCollectionItems(items.filter(item => !item.archived)).map(group => [collectionGroupKey(group[0]), group])), [items]);
  const [visibleCount, setVisibleCount] = useState(COLLECTION_RENDER_BATCH);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setVisibleCount(COLLECTION_RENDER_BATCH); }, [resultKey]);
  useGalleryLoadMore(mainScrollRef, loadMoreSentinelRef, visibleCount < groups.length, () => setVisibleCount(count => count + COLLECTION_RENDER_BATCH), '600px 0px', visibleCount);
  const visibleGroups = useMemo(() => groups.slice(0, visibleCount), [groups, visibleCount]);

  interface InspirationBookmarkState {
    collection: SmartCollection;
    boardId: string;
    sourceFilter: InspirationSourceType | '';
    tagFilter: string[];
    search: string;
    sort: CollectionSort;
  }
  const { manual: manualInspirationBookmarks } = useReadingBookmarks<InspirationBookmarkState>('inspiration');
  const bookmarkedGroupKeys = useMemo(() => new Set(manualInspirationBookmarks.map(entry => entry.anchorId)), [manualInspirationBookmarks]);

  const buildInspirationBookmarkDraft = useCallback((group: Inspiration[]) => {
    const first = group[0];
    const key = collectionCardKey(group);
    const isGroup = group.length > 1 || Boolean(first.sourceId && ['aitag', 'pixiv', 'codex', 'codex-community'].includes(first.sourceType || '') && Number(first.analysis?.collectionGroupSize) > 1);
    const label = (isGroup ? first.title.replace(/ · \d+$/, '') : first.title) || t('收藏');
    const summaryParts: string[] = [];
    if (boardId) {
      const boardName = boards.find(b => b.id === boardId)?.name;
      if (boardName) summaryParts.push(boardName);
    } else if (sourceFilter) {
      summaryParts.push(t(collectionSourceLabel(sourceFilter)));
    } else if (collection === 'unorganized') {
      summaryParts.push(t('未整理'));
    }
    if (search.trim()) summaryParts.push(`“${search.trim()}”`);
    if (tagFilter.length) summaryParts.push(tagFilter.map(tag => `#${tag}`).join(' '));
    return {
      label,
      anchorId: key,
      previewImage: first.imageUrl || undefined,
      summary: summaryParts.join(' · ') || undefined,
      state: {
        collection,
        boardId,
        sourceFilter,
        tagFilter: [...tagFilter],
        search,
        sort,
      } as InspirationBookmarkState,
    };
  }, [boardId, boards, collection, search, sort, sourceFilter, tagFilter]);

  const bookmarkTracker = useReadingBookmarkTracker<InspirationBookmarkState>({
    scope: 'inspiration',
    scrollRef: mainScrollRef,
    selector: '[data-gallery-work-id]',
    readId: element => element.dataset.galleryWorkId,
    enabled: inspirationsData !== null && groups.length > 0,
    resolveDraft: anchorId => {
      const target = groups.find(group => collectionCardKey(group) === anchorId);
      return target ? buildInspirationBookmarkDraft(target) : null;
    },
  });

  const buildBookmarkDraftRef = useRef(buildInspirationBookmarkDraft);
  buildBookmarkDraftRef.current = buildInspirationBookmarkDraft;
  const handleToggleGroupBookmark = useCallback((group: Inspiration[]) => {
    const res = toggleCardReadingBookmark('inspiration', buildBookmarkDraftRef.current(group));
    notify(res.added ? t('已加入书签') : t('已移除书签'));
  }, [notify]);

  const [pendingBookmarkJump, setPendingBookmarkJump] = useState<{ anchorId: string; token: number } | null>(null);
  const jumpToInspirationBookmark = useCallback((entry: ReadingBookmarkEntry<InspirationBookmarkState>) => {
    const nextState = entry.state || ({} as Partial<InspirationBookmarkState>);
    bookmarkTracker.suppressAutoTrack(1200);
    setSelectionMode(false);
    setSelectedIds(new Set());
    if (workGroup) setWorkGroup(null);
    const nextBoardId = typeof nextState.boardId === 'string' && (!nextState.boardId || boards.some(b => b.id === nextState.boardId))
      ? nextState.boardId
      : '';
    setBoardId(nextBoardId);
    setCollection(nextState.collection === 'unorganized' ? 'unorganized' : 'all');
    setSourceFilter((nextState.sourceFilter || '') as InspirationSourceType | '');
    setTagFilter(Array.isArray(nextState.tagFilter) ? nextState.tagFilter : []);
    const nextSearch = typeof nextState.search === 'string' ? nextState.search : '';
    setSearch(nextSearch);
    setDebouncedSearch(nextSearch);
    if (nextState.sort && Object.keys(COLLECTION_SORT_LABELS).includes(nextState.sort)) {
      setSort(nextState.sort);
    }
    setPendingBookmarkJump({ anchorId: entry.anchorId, token: Date.now() });
  }, [boards, bookmarkTracker, workGroup]);

  useEffect(() => {
    if (!pendingBookmarkJump || inspirationsData === null) return;
    const targetIndex = groups.findIndex(group => collectionCardKey(group) === pendingBookmarkJump.anchorId);
    if (targetIndex < 0) {
      setPendingBookmarkJump(null);
      notify(t('书签指向的收藏已不存在或被当前筛选隐藏'), 'error');
      return;
    }
    if (visibleCount <= targetIndex) {
      setVisibleCount(Math.ceil((targetIndex + 1) / COLLECTION_RENDER_BATCH) * COLLECTION_RENDER_BATCH);
      return;
    }
    const anchorId = pendingBookmarkJump.anchorId;
    setPendingBookmarkJump(null);
    bookmarkTracker.scheduleJumpScroll(anchorId);
  }, [pendingBookmarkJump, inspirationsData, groups, visibleCount, notify, bookmarkTracker]);
  const openedGroup = workGroup ? allGroups.get(workGroup) : undefined;
  // 并排详情打开时冻结列宽采样，关闭再恢复；否则开合会 5↔4 列重排两次。
  const masonryColumns = useMasonryColumnCount(imageDisplay, undefined, galleryContentRef, undefined, false, Boolean(workGroup));
  useEffect(() => {
    if (workGroup && !openedGroup) setWorkGroup(null);
  }, [workGroup, openedGroup]);


  const saveBoard = async () => {
    if (!boardEditor?.name.trim()) return;
    setBusy('board');
    try {
      if (boardEditor.id) await db.updateInspirationBoard(boardEditor.id, { name: boardEditor.name.trim(), color: boardEditor.color, parentId: boardEditor.parentId });
      else await db.createInspirationBoard({ id: createUuid(), userId: currentUser.id, name: boardEditor.name.trim(), color: boardEditor.color, parentId: boardEditor.parentId, sortOrder: boards.filter(board => (board.parentId || null) === boardEditor.parentId).length, createdAt: Date.now(), updatedAt: Date.now() });
      const wasEdit = Boolean(boardEditor.id); setBoardEditor(null); await loadBoards(); notify(wasEdit ? '收藏夹已更新' : '收藏夹已创建');
    } catch (error: any) { await loadBoards(); notify(error.message || '收藏夹保存失败', 'error'); }
    finally { setBusy(''); }
  };

  const moveBoard = async (id: string, parentId: string | null) => {
    const board = boards.find(board => board.id === id);
    if (!board || (board.parentId || null) === parentId || boardOrderSavingRef.current || busy || currentUser.role === 'guest') return;
    boardOrderSavingRef.current = true; setBusy('board-move');
    try {
      await db.updateInspirationBoard(id, { parentId });
      await loadBoards(); notify('收藏夹已更新');
    } catch (error: any) { await loadBoards(); notify(error.message || '收藏夹保存失败', 'error'); }
    finally { boardOrderSavingRef.current = false; setBusy(''); }
  };

  const reorderBoard = async (id: string, targetId: string) => {
    if (boardOrderSavingRef.current || busy || currentUser.role === 'guest') return;
    const from = boards.findIndex(board => board.id === id);
    const to = boards.findIndex(board => board.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    if ((boards[from].parentId || null) !== (boards[to].parentId || null)) return;
    const previous = boards;
    const reordered = boards.filter(board => (board.parentId || null) === (boards[from].parentId || null));
    const siblingFrom = reordered.findIndex(board => board.id === id);
    const siblingTo = reordered.findIndex(board => board.id === targetId);
    reordered.splice(siblingTo, 0, ...reordered.splice(siblingFrom, 1));
    const siblingPositions = new Map(reordered.map((board, sortOrder) => [board.id, sortOrder]));
    let siblingIndex = 0;
    const next = boards.map(board => siblingPositions.has(board.id) ? { ...reordered[siblingIndex], sortOrder: siblingIndex++ } : board);
    const positions = new Map(next.map(board => [board.id, board.sortOrder]));
    boardOrderSavingRef.current = true; setBusy('board-order'); setBoards(next);
    try {
      for (const board of previous) {
        const sortOrder = positions.get(board.id)!;
        if (sortOrder !== board.sortOrder) await db.updateInspirationBoard(board.id, { sortOrder });
      }
    } catch (error: any) {
      setBoards(previous);
      await loadBoards();
      notify(error.message || '收藏夹排序保存失败', 'error');
    } finally { boardOrderSavingRef.current = false; setBusy(''); }
  };
  const cancelBoardDrag = () => { boardDragRef.current = null; setBoardDrag(null); };
  const moveBoardDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = boardDragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const list = event.currentTarget.closest<HTMLElement>('[data-collection-folders]');
    if (!list) return;
    const scroller = event.currentTarget.closest<HTMLElement>('.directory-tree-scroll-viewport');
    if (scroller) {
      const bounds = scroller.getBoundingClientRect();
      if (event.clientY < bounds.top + 24) scroller.scrollTop -= 12;
      else if (event.clientY > bounds.bottom - 24) scroller.scrollTop += 12;
    }
    const parentId = boards.find(board => board.id === drag.id)?.parentId || null;
    const siblings = new Set(boards.filter(board => (board.parentId || null) === parentId).map(board => board.id));
    const rows = Array.from(list.querySelectorAll<HTMLElement>('[data-collection-folder]')).filter(row => siblings.has(row.dataset.collectionFolder || ''));
    const target = rows.find(row => {
      const rect = row.closest('.directory-tree-row')!.getBoundingClientRect();
      return event.clientY >= rect.top && event.clientY <= rect.bottom && event.clientX >= rect.left && event.clientX <= rect.right;
    });
    const targetId = target?.dataset.collectionFolder || '';
    if (drag.targetId !== targetId) { drag.targetId = targetId; setBoardDrag({ id: drag.id, targetId }); }
  };

  const deleteBoard = async (board: InspirationBoard) => {
    if (!await confirmAction({ rememberKey: 'collection-board.delete', title: `删除“${board.name}”？`, message: '仅移除本收藏夹归属，作品与其他归属保留；没有其他归属的作品会回到“未整理”。子收藏夹将提升到本夹的上级。', confirmLabel: '删除收藏夹', tone: 'danger' })) return;
    try { await db.deleteInspirationBoard(board.id); if (boardId === board.id) setBoardId(''); await Promise.all([loadBoards(), onRefresh()]); notify('收藏夹已删除'); }
    catch (error: any) { await loadBoards(); notify(error.message || '删除失败', 'error'); }
  };

  const openImport = (files: File[] = [], target = boardId) => {
    if (currentUser.role === 'guest' || busy || importRequest || boardEditor || tagManagerOpen || !active) return;
    setImportRequest({ files, boardId: target });
  };
  const fileDropProps: React.HTMLAttributes<HTMLDivElement> = {
    // 画廊只整理已有作品；外部文件不导入，也不交给浏览器默认打开。
    onDragOver: event => {
      if (draggedIdsRef.current.length || !isLocalFileDrag(event.dataTransfer)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'none';
    },
    onDrop: event => {
      if (!isLocalFileDrag(event.dataTransfer)) return;
      event.preventDefault();
    },
  };

  const toggleSelected = useCallback((ids: string[]) => {
    if (!selectionMode || busy) return;
    const selectable = ids.filter(id => editableIds.has(id));
    setSelectedIds(previous => {
      const next = new Set(previous); const remove = selectable.every(id => next.has(id));
      selectable.forEach(id => { if (remove) next.delete(id); else next.add(id); });
      return next;
    });
  }, [selectionMode, busy, editableIds]);
  const selectFiltered = (invert = false) => {
    if (busy) return;
    setSelectedIds(previous => {
      const next = new Set(previous);
      groups.forEach(group => {
        const ids = group.map(item => item.id).filter(id => editableIds.has(id));
        const remove = invert && ids.every(id => previous.has(id));
        ids.forEach(id => { if (remove) next.delete(id); else next.add(id); });
      });
      return next;
    });
  };
  const updateFolderMembership = async (ids: string[], target: string, checked: boolean) => {
    if (movingRef.current || busy || !boardNameById.has(target)) return;
    const movable = items.filter(item => ids.includes(item.id) && !item.archived && canEditItem(item, currentUser) && getCollectionBoardIds(item).includes(target) !== checked).map(item => item.id);
    if (!movable.length) return;
    movingRef.current = true; setBusy('bulk');
    try {
      await db.bulkUpdateInspirations(movable, checked ? { addBoardIds: [target] } : { removeBoardIds: [target] });
      if (checked) rememberCollectionFolder(target);
      await onRefresh(); notify('收藏夹已更新');
    } catch (error: any) { notify(error.message || '收藏夹更新失败', 'error'); }
    finally { movingRef.current = false; setBusy(''); }
  };
  const renderFolderPicker = (images: Inspiration[], label = '管理收藏夹', iconOnly = false) => {
    const editable = images.filter(image => editableIds.has(image.id));
    const counts = new Map<string, number>();
    editable.forEach(image => getCollectionBoardIds(image).forEach(id => counts.set(id, (counts.get(id) || 0) + 1)));
    return <CollectionFolderPicker boards={boards} loading={boardsLoading} error={boardsError} onRetry={() => void loadBoards()} value={Array.from(counts).filter(([, count]) => count === editable.length).map(([id]) => id)} mixedIds={Array.from(counts).filter(([, count]) => count < editable.length).map(([id]) => id)} disabled={Boolean(busy) || !editable.length} label={label} iconOnly={iconOnly} onToggle={(id, checked) => { void updateFolderMembership(editable.map(image => image.id), id, checked); }} />;
  };
  const folderDropProps = (target: string): React.HTMLAttributes<HTMLElement> => ({
    onDragOver: event => {
      event.preventDefault();
      if (!draggedIdsRef.current.length || busy) { event.dataTransfer.dropEffect = 'none'; return; }
      event.dataTransfer.dropEffect = 'copy'; setDropTarget(target);
    },
    onDragLeave: event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget(null); },
    onDrop: event => {
      event.preventDefault(); event.stopPropagation();
      if (!draggedIdsRef.current.length) return;
      const ids = draggedIdsRef.current; draggedIdsRef.current = []; setDropTarget(null);
      void updateFolderMembership(ids, target, true);
    },
  });
  const addBulkTags = async (): Promise<boolean> => {
    const additions = splitTags(bulkTag); if (!additions.length || !selectedIds.size) return false; setBusy('bulk');
    try { await Promise.all(items.filter(item => selectedIds.has(item.id)).map(item => db.updateInspiration(item.id, { tags: getCollectionTags({ ...item, tags: [...(item.tags || []), ...additions] }) }))); setBulkTag(''); setSelectedIds(new Set()); await onRefresh(); notify('标签已添加'); return true; }
    catch (error: any) { notify(error.message || '标签添加失败', 'error'); return false; }
    finally { setBusy(''); }
  };
  const deleteCollected = useCallback(async (ids: string[]) => {
    if (busy || deletingRef.current) return;
    const editableIds = items.filter(item => ids.includes(item.id) && !item.archived && canEditItem(item, currentUser)).map(item => item.id);
    if (!editableIds.length) return;
    deletingRef.current = true;
    try {
      if (!await confirmAction({ rememberKey: 'collection.unfavorite-batch', title: '取消 ' + editableIds.length + ' 张图片的收藏？', message: '原图与已有分类信息会保留。', confirmLabel: '取消收藏', tone: 'danger' })) return;
      setBusy('bulk'); await db.bulkDeleteInspirations(editableIds);
      setSelectedIds(previous => new Set([...previous].filter(id => !editableIds.includes(id))));
      await onRefresh(); notify('已取消收藏');
    } catch (error: any) { notify(error.message || '取消收藏失败', 'error'); }
    finally { deletingRef.current = false; setBusy(''); }
  }, [busy, items, currentUser, confirmAction, onRefresh, notify]);

  const downloadSelected = async () => {
    if (bulkDownloadAbortRef.current || busy) return;
    const downloadable = selectedItems.filter(item => Boolean(item.imageUrl));
    if (!downloadable.length) {
      notify(t('所选收藏没有可下载的图片'), 'error');
      return;
    }
    const controller = new AbortController();
    bulkDownloadAbortRef.current = controller;
    setBulkDownloadProgress({ completed: 0, total: downloadable.length, exported: 0, skipped: 0, failed: 0, partCount: 0 });
    try {
      const batchItems = downloadable.map(item => ({
        id: item.id,
        imageUrl: getMobileOriginalUrl(item.imageUrl),
        filename: `${sanitizeExportFilename(item.title || 'inspiration', 'inspiration')}.png`,
        createdAt: item.createdAt,
        generationData: item.params ? { prompt: item.prompt, negativePrompt: item.negativePrompt, params: item.params } : undefined,
      }));
      const result = await batchDownloadImages(batchItems, {
        archivePrefix: 'NAI-收藏导出',
        category: 'images-favorites',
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

  // 收藏夹是"归属"不是"筛选"：选中文件夹与排序偏好均不参与筛选计数，只在文件夹按钮高亮与空状态里体现。
  const categoryActive = collection !== 'all' || Boolean(boardId);
  const activeFilterCount = Number(Boolean(sourceFilter)) + tagFilter.length;
  const tagChips = tagFilter.map(tag => ({ key: tag, label: `#${tag}`, onRemove: () => setTagFilter(previous => previous.filter(value => value !== tag)) }));
  const renderBoardHandle = (board: InspirationBoard) => <button type="button" data-card-action="true" aria-label={t("排序收藏夹：{0}", [board.name])} title={t("拖动排序；上下方向键调整")}
      disabled={boards.filter(candidate => (candidate.parentId || null) === (board.parentId || null)).length < 2 || currentUser.role === 'guest'} aria-disabled={Boolean(busy)}
      className="mobile-touch flex h-10 w-6 shrink-0 touch-none items-center justify-center rounded-lg text-gray-400 hover:text-indigo-600 active:cursor-grabbing disabled:opacity-20 aria-disabled:opacity-20 cursor-grab dark:hover:text-indigo-300"
      onClick={event => event.stopPropagation()}
      onPointerDown={event => {
        if (event.button !== 0 || event.isPrimary === false || busy || boardOrderSavingRef.current) return;
        event.preventDefault(); event.stopPropagation(); event.currentTarget.focus();
        boardDragRef.current = { id: board.id, pointerId: event.pointerId, targetId: board.id };
        setBoardDrag({ id: board.id, targetId: board.id });
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={moveBoardDrag}
      onPointerUp={event => {
        const drag = boardDragRef.current;
        if (!drag || event.pointerId !== drag.pointerId) return;
        cancelBoardDrag();
        event.currentTarget.releasePointerCapture(event.pointerId);
        if (drag.targetId) void reorderBoard(drag.id, drag.targetId);
      }}
      onPointerCancel={cancelBoardDrag} onLostPointerCapture={cancelBoardDrag}
      onKeyDown={event => {
        if (event.key === 'Escape') { cancelBoardDrag(); return; }
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        const siblings = boards.filter(candidate => (candidate.parentId || null) === (board.parentId || null));
        const target = siblings[siblings.findIndex(candidate => candidate.id === board.id) + (event.key === 'ArrowUp' ? -1 : 1)];
        if (target) void reorderBoard(board.id, target.id);
      }}><GripVertical className="h-3.5 w-3.5" /></button>;
  const renderNavigation = (onPicked?: () => void) => <div data-collection-folders="true" className="min-h-0 md:flex md:h-full md:flex-col">
    <DirectoryTreeNavigation label={t('收藏夹目录')} title={t('自定义收藏夹')} nodes={boards} expanded embedded preferenceKey="nai-collection-tree-branches" selectedId={boardId || (collection === 'unorganized' ? '' : '*')}
      selectedIds={sourceFilter ? [] : undefined} createLabel={t('新建收藏夹')} renameLabel={t('编辑收藏夹')} deleteLabel={t('删除收藏夹')}
      actionDisabled={boardsLoading || Boolean(boardsError)} counts={inspirationsData === null ? undefined : boardCounts} totalCount={inspirationsData === null ? undefined : counts.all} unclassifiedCount={inspirationsData === null ? undefined : counts.unorganized} allLabel={t('全部')} unclassifiedLabel={t('未整理')} disabled={Boolean(busy)}
      onSelect={id => { setBoardId(id === '*' || !id ? '' : id); setCollection(id === '' ? 'unorganized' : 'all'); onPicked?.(); }}
      onMove={currentUser.role === 'guest' ? undefined : (id, parentId) => { void moveBoard(id, parentId); }}
      onCreate={currentUser.role === 'guest' ? undefined : parentId => setBoardEditor({ name: '', color: BOARD_COLORS[boards.length % BOARD_COLORS.length], parentId })}
      onRename={currentUser.role === 'guest' ? undefined : id => { const board = boards.find(board => board.id === id); if (board) setBoardEditor({ id, name: board.name, color: board.color || '#6366f1', parentId: board.parentId || null }); }}
      onDelete={currentUser.role === 'guest' ? undefined : id => { const board = boards.find(board => board.id === id); if (board) void deleteBoard(board); }}
      nodeLeading={id => { const board = boards.find(board => board.id === id); return board ? renderBoardHandle(board) : undefined; }}
      nodeProps={id => { const board = boards.find(board => board.id === id); return board ? { ...folderDropProps(id), 'data-collection-folder': id, 'aria-label': t('选择收藏夹：{0}', [board.name]), 'aria-pressed': boardId === id, style: { '--collection-folder-color': board.color || '#6366f1' } as React.CSSProperties, className: `[&>svg]:[color:var(--collection-folder-color)] ${boardDrag?.id === id ? 'opacity-50' : ''} ${boardDrag?.targetId === id && boardDrag.id !== id ? 'ring-2 ring-indigo-500' : ''} ${dropTarget === id ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-500/20 dark:bg-indigo-950' : ''}` } : { 'aria-label': id === '*' ? `${t('全部')} ${counts.all}` : `${t('未整理')} ${counts.unorganized}`, 'aria-pressed': id === '*' ? collection === 'all' && !boardId && !sourceFilter : collection === 'unorganized' }; }}
      header={<>{boardsLoading && !boards.length && <InlineSpinner label={t('正在读取…')} className="mb-2 text-xs" />}{boardsError && <p role="alert" className="mb-2 text-xs text-red-500">{t(boardsError)} <button type="button" onClick={() => void loadBoards()} className="underline">{t('重试')}</button></p>}<p className="mb-2 px-2 text-meta font-bold text-gray-400">{t('来源')}</p><div className="mb-4 space-y-1">{availableSources.map(source => { const Icon = sourceIcon(source); return <CollectionButton key={source} active={sourceFilter === source} count={sourceCounts[source] || 0} icon={<Icon />} label={t(collectionSourceLabel(source))} onClick={() => { setSourceFilter(source); setBoardId(''); setCollection('all'); onPicked?.(); }} />; })}</div></>} />
  </div>;
  const renderFilterControls = (_mobile: boolean, onManageTags: () => void) => <div className="space-y-3.5">
    <label className={TOOLBAR_LABEL_CLASS}>{t('排序')}<select aria-label={t('收藏排序')} value={sort} onChange={event => setSort(event.target.value as CollectionSort)} className={TOOLBAR_FIELD_CLASS}>{Object.entries(COLLECTION_SORT_LABELS).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
    <section className="min-w-0 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className={TOOLBAR_LABEL_CLASS}>{t('标签（同时满足）')}</h3>
        {/* 重读提示放在标题行内，避免插进标签云把面板撑高。 */}
        {tagsLoading && <InlineSpinner label={t('正在读取…')} className="ml-auto mr-1" />}
        {/* 重读失败也放在标题行，不出现在标签云里把面板撑高。 */}
        {tagsError && <span role="alert" title={t(tagsError)} className="min-w-0 truncate text-xs font-semibold text-red-500">{t(tagsError)}<button type="button" onClick={() => void loadTagNames()} className="ml-1 underline">{t('重新加载标签')}</button></span>}
        <button type="button" disabled={Boolean(busy)} onClick={onManageTags} className="mobile-touch inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-gray-500 hover:bg-gray-100 hover:text-gray-800 disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"><Tags className="h-3.5 w-3.5" />{t('管理标签')}</button>
      </div>
      <ToolbarSearch aria-label={t('搜索标签')} placeholder={t('搜索已有标签')} value={tagQuery} onChange={event => setTagQuery(event.target.value)} containerClassName="md:max-w-none!" />
      <div role="group" aria-label={t('标签')} className="custom-scrollbar flex max-h-52 flex-wrap content-start gap-1.5 overflow-y-auto overscroll-contain">
        {matchingTags.map(([tag]) => {
          const selected = tagFilter.includes(tag);
          return <button type="button" key={tag} aria-pressed={selected} title={tag} onClick={() => setTagFilter(previous => previous.includes(tag) ? previous.filter(value => value !== tag) : [...previous, tag])} className={`mobile-touch inline-flex max-w-full items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-indigo-500 ${selected ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:border-indigo-300 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300' : 'appearance-group border-gray-200 bg-gray-50 text-gray-600 hover:border-indigo-200 hover:text-indigo-600 dark:border-gray-800 dark:bg-gray-950/40 dark:text-gray-300 dark:hover:border-indigo-700 dark:hover:text-indigo-300'}`}><span className="min-w-0 truncate">#{tag}</span></button>;
        })}
    
        {!tagsLoading && !tagsError && tagNames !== null && inspirationsData !== null && !matchingTags.length && <p className="py-3 text-xs text-gray-400">{t('没有匹配的标签')}</p>}
      </div>
    </section>
  </div>;

  const frostedCaption = useGalleryFrostedCaption();
  const [imageRatios, updateImageRatio] = useImageRatios('inspiration');
  const imageRatiosRef = useRef(imageRatios);
  imageRatiosRef.current = imageRatios;
  const estimateCollectionCardHeight = React.useCallback((group: Inspiration[], columnWidth: number) => {
    const item = group[0];
    const ratio = imageRatiosRef.current[item.id] || (item.params?.width && item.params?.height ? item.params.width / item.params.height : 832 / 1216);
    return Math.max(1, columnWidth) / ratio
      + (frostedCaption ? 2 : item.tags?.length ? 72 : 48);
  }, [frostedCaption]);
  const dragContextRef = useRef({ items, selectedIds, currentUser });
  dragContextRef.current = { items, selectedIds, currentUser };
  const startCardDrag = useCallback((event: React.DragEvent<HTMLElement>, ids: string[], selected: boolean) => {
    const { items: latestItems, selectedIds: latestSelected, currentUser: latestUser } = dragContextRef.current;
    draggedIdsRef.current = selected ? latestItems.filter(item => latestSelected.has(item.id) && canEditItem(item, latestUser)).map(item => item.id) : ids;
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData('application/x-nai-collection-items', JSON.stringify(draggedIdsRef.current));
  }, []);
  const endCardDrag = useCallback(() => { draggedIdsRef.current = []; setDropTarget(null); }, []);
  const openGroupWithTrack = useCallback((key: string) => {
    bookmarkTracker.recordExplicitAnchor(key);
    openGroup(key);
  }, [bookmarkTracker, openGroup]);
  const renderCollectionCard = (group: Inspiration[]) => <CollectionCard key={group[0].id} group={group} currentUser={currentUser}
    selectedCount={group.filter(item => selectedIds.has(item.id)).length} focused={workGroup === collectionCardKey(group)}
    bookmarked={bookmarkedGroupKeys.has(collectionCardKey(group))}
    selectionMode={selectionMode} busy={Boolean(busy)} frostedCaption={frostedCaption} masonry={imageDisplay.layout === 'masonry'} imageRatio={imageRatios[group[0].id]}
    notify={notify} onOpen={openGroupWithTrack} onToggle={toggleSelected} onToggleBookmark={handleToggleGroupBookmark} onDelete={deleteCollected} onImageRatio={updateImageRatio}
    onDragStart={startCardDrag} onDragEnd={endCardDrag} />;

  const navOpen = isMobileViewport() ? mobileNavigationOpen : navigationExpanded;
  const editableSelectedItems = useMemo(() => selectedItems.filter(image => editableIds.has(image.id)), [selectedItems, editableIds]);
  const selectedBoardSummary = useMemo(() => {
    const counts = new Map<string, number>();
    editableSelectedItems.forEach(image => getCollectionBoardIds(image).forEach(id => counts.set(id, (counts.get(id) || 0) + 1)));
    const allIds = Array.from(counts).filter(([, count]) => count === editableSelectedItems.length && editableSelectedItems.length > 0).map(([id]) => id);
    const mixedIds = Array.from(counts).filter(([, count]) => count > 0 && count < editableSelectedItems.length).map(([id]) => id);
    return { allIds, mixedIds };
  }, [editableSelectedItems]);
  const bulkFolderContent = (
    <div className="space-y-3">
      <div className="relative max-h-72 space-y-1 overflow-y-auto">
        {boardsLoading && <InlineSpinner label={t('正在读取…')} className="pointer-events-none absolute right-2 top-2 z-10" />}
        {boardsError && <p role="alert" className="py-3 text-sm text-red-500">{t(boardsError)} <button type="button" disabled={boardsLoading} onClick={() => void loadBoards()} className="underline">{t('重试')}</button></p>}
        <DirectoryTreeChecklist
          nodes={boards}
          selectedIds={selectedBoardSummary.allIds}
          mixedIds={selectedBoardSummary.mixedIds}
          onToggle={(id, checked) => { void updateFolderMembership(editableSelectedItems.map(image => image.id), id, checked); }}
          disabled={Boolean(busy) || !editableSelectedItems.length || boardsLoading || Boolean(boardsError)}
          label={t('设置收藏夹')}
        />
        {!boardsLoading && !boardsError && !boards.length && <p className="py-3 text-sm text-gray-400">{t('暂无收藏夹')}</p>}
      </div>
      <ToolbarButton tone="primary" className="w-full" onClick={() => setBulkFolderOpen(false)}>{t('完成')}</ToolbarButton>
    </div>
  );
  const selectionCountLabel = selectedItems.length > selectedWorks
    ? t("已选 {0} 个作品 · 共 {1} 页", [selectedWorks, selectedItems.length])
    : t("已选 {0} 个作品", [selectedWorks]);

  return <div {...fileDropProps} data-collection-file-dropzone="true" className="workspace-canvas relative flex min-h-0 flex-1 flex-col bg-gray-50 dark:bg-gray-950">
    <WorkspaceChrome>
<WorkspaceToolbar>
      <ToolbarButton aria-label={t(navOpen ? '收起收藏分类' : '展开收藏分类')} aria-expanded={navOpen} aria-controls={navigationId}
        title={[t(navOpen ? '收起收藏分类' : '展开收藏分类'), boardId ? boards.find(board => board.id === boardId)?.name || t('收藏夹') : sourceFilter ? t(collectionSourceLabel(sourceFilter)) : t(collection === 'unorganized' ? '未整理' : '全部')].join(' · ')}
        active={navOpen || collection !== 'all' || Boolean(boardId) || Boolean(sourceFilter)} onClick={toggleNavigation} className="mobile-touch !px-2.5 md:!px-3"><Folder className="h-4 w-4" /><span className="hidden max-w-24 truncate md:inline">{boardId ? boards.find(board => board.id === boardId)?.name || t('收藏夹') : sourceFilter ? t(collectionSourceLabel(sourceFilter)) : collection === 'unorganized' ? t('未整理') : t('全部')}</span></ToolbarButton>
      <ToolbarPopover title={t("筛选收藏")} open={showFilters} onOpenChange={setShowFilters} count={activeFilterCount} width={360}>
        {(close, mobile) => <div className="space-y-3.5">{renderFilterControls(mobile, () => {
          // 先卸载筛选层并归还焦点，再打开标签管理，避免两层抢焦点和返回操作。
          flushSync(close); setTagManagerOpen(true);
        })}<FilterPanelFooter onReset={() => { setTagFilter([]); setTagQuery(''); setSourceFilter(''); setBoardId(''); setCollection('all'); }}>
          <ToolbarButton tone="primary" onClick={close}>{t("确认")}</ToolbarButton>
        </FilterPanelFooter></div>}
      </ToolbarPopover>
      <ReadingBookmarkButton<InspirationBookmarkState>
        scope="inspiration"
        disabled={inspirationsData === null}
        onCaptureCurrent={() => bookmarkTracker.captureCurrentDraft()}
        onJump={jumpToInspirationBookmark}
        notify={notify}
      />
      <ToolbarSearch value={search} trailing={inspirationsData !== null && <ToolbarCountBadge inline total={groups.length} loaded={Math.min(visibleCount, groups.length)} />} onChange={event => setSearch(event.target.value)} aria-label={t("搜索标题、提示词或标签…")} placeholder={t("搜索标题、提示词或标签…")} containerClassName="min-w-0 flex-1 md:max-w-none!">
        <SearchFilterChips chips={tagChips} expanded={showFilters} onMore={() => setShowFilters(true)} />
      </ToolbarSearch>
      {selectionMode ? (
        <div className="relative flex flex-none">
          <SelectionActionMenu
            anchorRef={selectionMenuAnchorRef}
            selectedCount={selectedWorks}
            countLabel={selectionCountLabel}
            progressLabel={bulkDownloadProgress ? `${bulkDownloadProgress.completed}/${bulkDownloadProgress.total}` : undefined}
            busy={Boolean(busy) || Boolean(bulkDownloadProgress)}
            onSelectAll={() => selectFiltered()}
            onInvert={() => selectFiltered(true)}
            onClear={() => setSelectedIds(new Set())}
            onExit={() => { setBulkFolderOpen(false); setBulkTagOpen(false); setSelectedIds(new Set()); setSelectionMode(false); }}
            actions={[
              {
                label: '设置收藏夹',
                ariaLabel: '管理收藏夹',
                icon: <FolderCog />,
                disabled: Boolean(busy) || Boolean(bulkDownloadProgress) || !editableSelectedItems.length,
                onClick: () => { setBulkTagOpen(false); setBulkFolderOpen(true); },
              },
              {
                label: '编辑标签',
                ariaLabel: '编辑标签',
                icon: <Tags />,
                disabled: Boolean(busy) || Boolean(bulkDownloadProgress) || !selectedIds.size,
                onClick: () => { setBulkFolderOpen(false); setBulkTagOpen(true); },
              },
              {
                label: bulkDownloadProgress ? '停止下载' : '下载',
                ariaLabel: bulkDownloadProgress ? '停止下载' : '下载选中',
                icon: bulkDownloadProgress ? <LoaderCircle className="animate-spin" /> : <Download />,
                badge: bulkDownloadProgress ? `${bulkDownloadProgress.completed}/${bulkDownloadProgress.total}` : undefined,
                disabled: Boolean(busy) || (!bulkDownloadProgress && !selectedItems.some(item => Boolean(item.imageUrl))),
                onClick: () => bulkDownloadProgress ? bulkDownloadAbortRef.current?.abort() : void downloadSelected(),
              },
              {
                label: '取消收藏',
                ariaLabel: '取消收藏',
                icon: <Trash2 />,
                tone: 'danger',
                disabled: Boolean(busy) || Boolean(bulkDownloadProgress) || !selectedIds.size,
                onClick: () => void deleteCollected(Array.from(selectedIds)),
              },
            ]}
          />
          {bulkFolderOpen && !isMobileViewport() && (
            <AnchoredToolbarPopover anchorRef={selectionMenuAnchorRef} title={t('设置收藏夹')} width={300} onClose={() => setBulkFolderOpen(false)}>
              {bulkFolderContent}
            </AnchoredToolbarPopover>
          )}
          {bulkTagOpen && !isMobileViewport() && (
            <AnchoredToolbarPopover anchorRef={selectionMenuAnchorRef} title={t("批量添加标签")} width={300} onClose={() => setBulkTagOpen(false)}>
              <form className="space-y-2.5" onSubmit={async event => { event.preventDefault(); if (await addBulkTags()) setBulkTagOpen(false); }}>
                <CollectionTagInput aria-label={t("添加标签")} onPick={setBulkTag} disabled={Boolean(busy) || !selectedIds.size} value={bulkTag} suggestions={allTags.map(([tag]) => tag)} onChange={event => setBulkTag(event.target.value)} placeholder={t("输入或选择标签，多个用逗号分隔")} className="mobile-touch h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm outline-none dark:border-gray-700 dark:bg-gray-900" />
                <ToolbarButton type="submit" tone="primary" className="w-full" disabled={Boolean(busy) || !selectedIds.size || !bulkTag.trim()}>{t("添加")}</ToolbarButton>
              </form>
            </AnchoredToolbarPopover>
          )}
        </div>
      ) : (
        <ToolbarButton aria-label={t('批量选择图片')} title={t('批量选择图片')} disabled={Boolean(busy) || !filtered.some(item => editableIds.has(item.id))} onClick={() => { if (workGroup) closeGroup(); setSelectedIds(new Set()); setSelectionMode(true); }} className="mobile-touch !px-2.5 max-md:hidden md:!px-3 md:min-w-[92px]"><ListChecks /><span className="toolbar-responsive-label hidden md:inline">{t('多选')}</span></ToolbarButton>
      )}
      <ToolbarButton tone="primary" aria-label={t("加入收藏库")} disabled={currentUser.role === 'guest' || Boolean(busy)} onClick={() => openImport()} className="mobile-touch !px-2.5 md:!px-3"><Plus /><span className="toolbar-responsive-label hidden md:inline">{t("加入收藏库")}</span></ToolbarButton>
      {/* 手机顶栏保留文件夹、搜索、筛选与「加入收藏库」，多选收进「更多」。 */}
      {!selectionMode && <MobileOverflowMenu className="md:hidden" items={[
        { label: '批量选择图片', icon: <ListChecks />, disabled: Boolean(busy) || !filtered.some(item => editableIds.has(item.id)), onClick: () => { if (workGroup) closeGroup(); setSelectedIds(new Set()); setSelectionMode(true); } },
      ]} />}
    </WorkspaceToolbar>

    </WorkspaceChrome>
    {(mobileNavigationOpen || (isMobileViewport() && (bulkFolderOpen || bulkTagOpen))) && (
      <ImagePreviewPortal>
        {mobileNavigationOpen && (
          <MobileBottomSheet open title={t('收藏分类')} onClose={() => setMobileNavigationOpen(false)}>
            {renderNavigation()}
          </MobileBottomSheet>
        )}
        {bulkFolderOpen && isMobileViewport() && (
          <MobileBottomSheet open title={t('设置收藏夹')} onClose={() => setBulkFolderOpen(false)}>
            {bulkFolderContent}
          </MobileBottomSheet>
        )}
        {bulkTagOpen && isMobileViewport() && (
          <MobileBottomSheet open title={t('批量添加标签')} onClose={() => setBulkTagOpen(false)}>
            <div className="space-y-3">
              <CollectionTagInput aria-label={t("添加标签")} onPick={setBulkTag} disabled={Boolean(busy) || !selectedIds.size} value={bulkTag} suggestions={allTags.map(([tag]) => tag)} onChange={event => setBulkTag(event.target.value)} placeholder={t("输入或选择标签，多个用逗号分隔")} className="mobile-touch h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm outline-none dark:border-gray-700 dark:bg-gray-900" />
              <ToolbarButton tone="primary" className="w-full" disabled={Boolean(busy) || !selectedIds.size || !bulkTag.trim()} onClick={async () => { if (await addBulkTags()) setBulkTagOpen(false); }}>{t('添加')}</ToolbarButton>
            </div>
          </MobileBottomSheet>
        )}
      </ImagePreviewPortal>
    )}
    <div data-workspace-body className="flex min-h-0 flex-1">
      <aside
        id={navigationId}
        aria-label={t('收藏分类')}
        aria-hidden={!navigationExpanded || undefined}
        inert={!navigationExpanded || undefined}
        data-expanded={navigationExpanded ? 'true' : 'false'}
        onTransitionEnd={event => {
          if (event.target === event.currentTarget && event.propertyName === 'width') endSidebarTransition();
        }}
        className="workspace-fixed-pane workspace-category-navigation workspace-category-drawer appearance-panel hidden min-h-0 w-52 flex-none overflow-hidden border-r border-gray-200 dark:border-gray-800 md:flex md:flex-col"
      >
        <div className="workspace-category-drawer__inner flex h-full min-h-0 w-52 flex-col p-3">
          {renderNavigation()}
        </div>
      </aside>

      <div className={`aitag-split relative grid min-h-0 min-w-0 flex-1 grid-cols-1 ${openedGroup ? 'lg:grid-cols-[minmax(0,1fr)_460px]' : ''}`}>
      <main ref={mainScrollRef} onScroll={() => { selectionAnchor.onScroll(); onMainScrollRestore(); bookmarkTracker.onScrollTrack(); }} className={`${openedGroup ? 'hidden lg:block' : 'block'} workspace-scroll-viewport min-w-0 overflow-y-auto`}>
        <div ref={galleryContentRef} data-collection-focused={Boolean(selectionFocusEnabled && workGroup) || undefined} className="p-3 md:p-5">
        {loadError && <div role="alert" className="mb-4 flex items-center justify-center gap-3 text-sm text-red-500"><span>{t(loadError)}</span><ToolbarButton onClick={() => void onRefresh()}>{t('重试')}</ToolbarButton></div>}
        {inspirationsData === null ? loadError ? null : <PageSpinner /> : filtered.length > 0 ? <>
          {imageDisplay.layout === 'masonry' ? (
            <ShortestColumnMasonry
              resetKey={resultKey}
              stableColumns
              items={visibleGroups}
              columns={masonryColumns}
              getItemKey={collectionCardKey}
              estimateItemHeight={estimateCollectionCardHeight}
              renderItem={renderCollectionCard}
            />
          ) : (
            <div className={`${mobileGalleryClassName(imageDisplay)} workspace-card-grid`} style={mobileGalleryStyle(imageDisplay, masonryColumns)}>
              {visibleGroups.map(renderCollectionCard)}
            </div>
          )}
          {visibleCount < groups.length && <div className="flex justify-center py-6"><button type="button" onClick={() => setVisibleCount(count => count + COLLECTION_RENDER_BATCH)} className="appearance-group mobile-touch rounded-xl border border-gray-300 bg-white px-5 text-sm font-bold text-gray-600 shadow-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">{t("加载更多（{0}）", [groups.length - visibleCount])}</button><div ref={loadMoreSentinelRef} className="h-4 w-full max-w-40" aria-hidden="true" /></div>}
        </> : loadError ? null : activeFilterCount > 0 || categoryActive || search.trim() || debouncedSearch.trim() ? (
          <EmptyState
            className="min-h-[45vh] px-6"
            icon={<Sparkles aria-hidden="true" />}
            title={t("无匹配结果")}
            action={<button type="button" onClick={() => { setSearch(''); setDebouncedSearch(''); setTagFilter([]); setTagQuery(''); setSourceFilter(''); setBoardId(''); setCollection('all'); }} className="mobile-touch px-3 text-xs font-semibold text-indigo-600 dark:text-indigo-400">{t("清除筛选")}</button>}
          />
        ) : (
          <EmptyState
            className="min-h-[45vh] px-6"
            icon={<Sparkles className="h-8 w-8" />}
            title={t("这里还没有匹配的收藏")}
            action={<button type="button" disabled={currentUser.role === 'guest' || Boolean(busy)} onClick={() => openImport()} className="mobile-touch rounded-xl bg-indigo-700 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90 dark:hover:from-indigo-500 dark:hover:to-violet-600 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40">{t("加入第一条收藏")}</button>}
          />
        )}
        </div>
      </main>
      {openedGroup && <DetailSidePanel key={workGroup} open title={openedGroup.length > 1 || Number(openedGroup[0].analysis?.collectionGroupSize) > 1 ? openedGroup[0].title.replace(/ · \d+$/, '') : openedGroup[0].title} sensitiveTitle subInfo={t('{0}页', [openedGroup.length])} sourceUrl={openedGroup[0].sourceUrl} headerActions={openedGroup.length > 1 ? renderFolderPicker(openedGroup, '管理整组收藏夹', true) : undefined} onBack={closeGroup} onClose={closeGroup}>
        <div className="space-y-4">{openedGroup.map(image => <InspirationDetail key={image.id} item={image} onDelete={deleteCollected} boards={boards} boardsLoading={boardsLoading} boardsError={boardsError} onReloadBoards={() => void loadBoards()} tagSuggestions={detailTagSuggestions} currentUser={currentUser} notify={notify} onClose={closeGroup} onRefresh={onRefresh} onNavigateToPlayground={onNavigateToPlayground} />)}</div>
      </DetailSidePanel>}
      </div>
    </div>



    {tagManagerOpen && <CollectionTagManager items={items} tagNames={tagNames} loading={tagsLoading} loadError={tagsError} onSaveTagNames={saveTagNames} onReloadTagNames={loadTagNames} currentUser={currentUser} notify={notify} onRefresh={onRefresh} onClose={() => setTagManagerOpen(false)} onTagChanged={(from, to) => {
      setTagFilter(previous => normalizeInspirationTags(previous.map(tag => tag === from ? to || '' : tag)));
      setTagQuery(previous => previous === from ? to || '' : previous);
    }} />}

    {boardEditor && <DirectoryNodeDialog title={boardEditor.id ? t('编辑收藏夹') : t('新建收藏夹')} nodes={boards} name={boardEditor.name} parentId={boardEditor.parentId || ''} editingId={boardEditor.id} busy={busy === 'board'} nameLabel={t('名称')} namePlaceholder={t('例如：电影感光影')} parentLabel={t('上级收藏夹')} rootLabel={t('根目录')} onNameChange={name => setBoardEditor({ ...boardEditor, name })} onParentChange={parentId => setBoardEditor({ ...boardEditor, parentId: parentId || null })} onSubmit={saveBoard} onClose={() => setBoardEditor(null)}><div className="mt-4 flex gap-2">{BOARD_COLORS.map(color => <button key={color} type="button" disabled={busy === 'board'} aria-pressed={boardEditor.color === color} onClick={() => setBoardEditor({ ...boardEditor, color })} className={`mobile-size-locked h-8 w-8 rounded-full transition ${boardEditor.color === color ? 'ring-2 ring-offset-2 dark:ring-offset-gray-900' : ''}`} style={{ backgroundColor: color }} aria-label={t("颜色 {0}", [color])} />)}</div></DirectoryNodeDialog>}

    {importRequest && <CollectionImportDialog currentUser={currentUser} boards={boards} boardsLoading={boardsLoading} boardsError={boardsError} onReloadBoards={loadBoards} tagSuggestions={allTags.map(([tag]) => tag)} initialFiles={importRequest.files} initialBoardId={importRequest.boardId} onClose={() => setImportRequest(null)} onRefresh={onImportRefresh || onRefresh} notify={notify} />}

  </div>;
};

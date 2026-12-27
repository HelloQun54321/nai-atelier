import { PromptLibraryCaptureButton } from './PromptLibraryAccess';
import { useGalleryFrostedCaption } from '../services/appearancePreferences';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Copy, FlaskConical, FolderTree, Globe, Heart, ImagePlus, Layers, Library, LoaderCircle, SaveAll, SquareArrowOutUpRight } from 'lucide-react';
import { t, useLanguage } from '../services/i18n';
import type { User, ImageEditOperation, PromptChain } from '../types';
import { IMPORT_SESSION_KEY, type BaseImageImport, type PromptFragmentImport } from '../services/metadataService';
import { CODEX_BOOK_PREFIX, buildCodexDirectoryTree, codexCharactersToParams, codexEntryMatches, codexEntryMatchesDirectory, codexPromptImport, filterCodexDirectoryTree, loadCodexBook, loadCodexBootstrap, loadCodexCommunity, readCodexImageFile, readCodexImageMetadata, resolveCodexPagePrompts, type CodexBook, type CodexBootstrap, type CodexEntry, type CodexImageMetadata, type CodexResult } from '../services/codexService';
import { DirectoryTreeNavigation } from './DirectoryTreeNavigation';
import { collectionRevision, collectionTargetActive, collectionTargetComplete, subscribeCollection, type CollectionImage, type CollectionTarget } from '../services/collectionFavorites';
import { useNavigateAfterSave } from '../services/externalSavePreference';
import { mobileGalleryClassName, mobileGalleryStyle, useMobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { getMobileOriginalUrl } from '../services/mobileImageCache';
import { EmptyState, IconButton, InlineSpinner, MediaCardShell, PageSpinner, ToolbarButton, ToolbarSearch, WorkspaceChrome, WorkspaceToolbar } from './DesignSystem';
import { ToolbarCountBadge } from './ToolbarCountBadge';
import { useAlertDialog } from './ConfirmDialog';
import { DetailSidePanel, TagChipGroup } from './DetailPanel';
import { ImageShareOverlay } from './ImageShareActions';
import { SmartImage } from './SmartImage';
import { ViewableImage } from './ImageLightbox';
import { ShortestColumnMasonry, useMasonryColumnCount } from './ShortestColumnMasonry';
import { useImageRatios } from './useImageRatios';
import { FilterPanelFooter, FilterToggleButton, TOOLBAR_FIELD_CLASS, TOOLBAR_LABEL_CLASS, TOOLBAR_MENU_CLASS, ToolbarPopover } from './ToolbarPopover';
import { MobileOverflowMenu, useMobileHistoryLayer } from './MobileUI';
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import { useGallerySelectionAnchor } from './useGallerySelectionAnchor';
import { useGalleryLoadMore } from './useGalleryLoadMore';
import { CodexPromptTools } from './CodexPromptTools';
import { buildPromptFragmentPatch } from '../services/labModeTools';
import { DEFAULT_PARAMS } from './inspiration/InspirationShared';
import { createUuid } from '../services/id';
import { getNaiModelDisplayLabel } from '../services/naiModels';
import { PressRevealSurface } from './PressRevealSurface';

type Mode = 'books' | 'community';
type Filters = { query: string; scope: 'book' | 'all'; path: string; category: string; rating: string; images: string; favorite: boolean; update: string; sort: string };
const EMPTY_ENTRIES: CodexEntry[] = [];
const defaults = (): Filters => ({ query: '', scope: 'book', path: '', category: '', rating: 'all', images: 'all', favorite: false, update: '', sort: 'default' });
const savedBook = () => { try { return localStorage.getItem('nai-codex-book') || ''; } catch { return ''; } };
const readCodexDirectoryExpanded = () => {
  try {
    const saved = localStorage.getItem('nai-codex-directory-expanded');
    if (saved === 'true' || saved === 'false') return saved === 'true';
  } catch { /* 本地偏好不可读时回退按视口默认。 */ }
  return typeof window !== 'undefined' ? window.innerWidth >= 768 : true;
};
const BOOK_VOLUME_ORDER = ['codex', 'string', 'composition', 'pack'] as const;
const bookKinds: Record<string, string> = { codex: '法典', string: '画师／画风', composition: '构图／服装／场景', pack: '精选图包' };

export function codexCollectionImage(entry: CodexEntry, page: number): CollectionImage {
  const image = entry.images[page];
  const resolved = resolveCodexPagePrompts(entry, page);
  return { imageUrl: image.originalUrl || image.url, title: entry.title, sourceType: entry.source,
    sourceId: entry.source === 'codex' ? `${entry.bookId}:${entry.id}` : entry.id, sourceUrl: entry.sourceUrl, imageId: image.id,
    prompt: resolved.prompt, negativePrompt: resolved.negative,
    params: resolved.characters.length ? { characters: codexCharactersToParams(resolved.characters) } : undefined,
    analysis: { codex: { bookId: entry.bookId, bookTitle: entry.bookTitle, entryId: entry.id, page, author: entry.author, path: entry.path,
      note: entry.note, raw: image.raw, nsfw: entry.nsfw, r18g: entry.r18g, originalAvailable: Boolean(image.originalUrl), parameterSource: image.parameterSource,
      prompt: entry.prompt, negative: entry.negative, characters: entry.characters }, externalSourcePage: page, collectionGroupSize: entry.images.length },
  };
}
const groupTarget = (entry: CodexEntry): CollectionTarget => ({ ...codexCollectionImage(entry, entry.coverIndex), groupSize: entry.images.length,
  getGroup: async () => entry.images.map((_, page) => codexCollectionImage(entry, page)),
});
// 筛选与卡片局部收藏态判定只读取来源标识与图片 URL，避免逐卡解析提示词并分配完整分析对象。
const codexTargetStub = (entry: CodexEntry, page: number): CollectionImage => {
  const image = entry.images[page];
  return {
    imageUrl: image.originalUrl || image.url,
    sourceType: entry.source,
    sourceId: entry.source === 'codex' ? `${entry.bookId}:${entry.id}` : entry.id,
    imageId: image.id,
  };
};
const codexGroupTargetStub = (entry: CodexEntry): CollectionTarget => ({
  ...codexTargetStub(entry, entry.coverIndex),
  groupSize: entry.images.length,
  getGroup: async () => entry.images.map((_, page) => codexCollectionImage(entry, page)),
});

const COVER_ERROR_RE = /Failed to fetch and store external image|外链响应不是支持的|封面不是支持的|保存封面失败|封面地址无效|封面必须是|本地封面|外链图片|读取 AITag 封面失败/;
const hasImportableContent = (value?: PromptFragmentImport) => Boolean(
  value && (value.prompt !== undefined || value.negativePrompt !== undefined || value.characters?.length
    || value.importSettings || value.importSeed || value.importModel),
);

const getCodexEntryKey = (entry: CodexEntry) => entry.key;

/** 法典卡片（React.memo）：回调由父级 ref 稳定持有，详情开关/单图加载/搜索不重渲染无关卡片。 */
const CodexCard = React.memo(function CodexCard({
  entry,
  measuredRatio,
  isSelected,
  dimmed,
  frostedCaption,
  masonry,
  mode,
  scopeAll,
  partial,
  notify,
  onOpen,
  onImageRatio,
}: {
  entry: CodexEntry;
  measuredRatio?: number;
  isSelected: boolean;
  dimmed: boolean;
  frostedCaption: boolean;
  masonry: boolean;
  mode: Mode;
  scopeAll: boolean;
  partial: boolean;
  notify: (message: string, type?: 'success' | 'error') => void;
  onOpen: (entry: CodexEntry) => void;
  onImageRatio: (key: string, width: number, height: number) => void;
}) {
  const image = entry.images[entry.coverIndex];
  const imageRatio = image ? measuredRatio || (image.width && image.height ? image.width / image.height : 0.75) : 0.75;
  const favorite = useMemo(() => (image ? groupTarget(entry) : undefined), [entry, image]);
  return (
    <MediaCardShell pressReveal data-gallery-work-id={entry.key} data-safe-mode-work="true" selected={isSelected} className={`mobile-gallery-item ${image ? 'gallery-image-card' : ''} group relative flex-col ${dimmed ? 'brightness-[.7]' : ''}`}>
      <button type="button" onClick={() => onOpen(entry)} className={`block w-full text-left ${image ? 'gallery-card-visual' : ''}`}>
        {image ? <div className="appearance-media mobile-gallery-frame relative aspect-[3/4] overflow-hidden bg-gray-200 dark:bg-gray-800" style={{ '--mobile-image-ratio': `${imageRatio}` } as React.CSSProperties}>
          <SmartImage src={image.url} alt={entry.title} className={masonry && !measuredRatio ? 'h-full w-full object-contain' : undefined} onLoad={event => onImageRatio(entry.key, event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)} />
          {!frostedCaption && (entry.images.length > 1 || partial) && <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-1 text-micro text-white">{partial ? `${t('部分已收藏')} · ` : ''}{t('{0}页', [entry.images.length])}</span>}
        </div> : <div className="appearance-group max-h-40 overflow-hidden bg-gray-50 p-3 text-xs leading-relaxed text-gray-500 dark:bg-gray-950">{entry.prompt || entry.characters.map(character => character.prompt).join('\n') || entry.note}</div>}
        <div className={`p-2.5 ${image ? 'gallery-card-caption' : ''}`}>{frostedCaption && image && (entry.images.length > 1 || partial) && <span className="gallery-card-meta mb-1 block text-micro">{partial ? `${t('部分已收藏')} · ` : ''}{t('{0}页', [entry.images.length])}</span>}<p data-safe-mode-title="true" className="truncate text-xs font-bold">{entry.title}</p><p className="gallery-card-meta mt-1 truncate text-micro text-gray-500">{mode === 'books' ? [scopeAll && entry.bookTitle, entry.path.join(' / ') || (!scopeAll && entry.bookTitle)].filter(Boolean).join(' · ') : entry.author || entry.path.join(' / ')}</p></div>
      </button>
      {image && favorite && <ImageShareOverlay imageUrl={getMobileOriginalUrl(image.originalUrl || image.url)} filename={`${entry.id}.png`} favorite={favorite} notify={notify} />}
    </MediaCardShell>
  );
});

export const CodexGallery: React.FC<{ active: boolean; selectionFocusEnabled?: boolean; currentUser: User; notify: (message: string, type?: 'success' | 'error') => void; onNavigateToPlayground: () => void; onCreateArtistChain: (chain: PromptChain, options?: { openEditor?: boolean }) => Promise<void>; onNavigateToChains?: () => void }> = ({ active, selectionFocusEnabled = true, currentUser, notify, onNavigateToPlayground, onCreateArtistChain, onNavigateToChains }) => {
  const [imageRatios, updateImageRatio] = useImageRatios('codex');
  useLanguage();
  const [mode, setMode] = useState<Mode>('books');
  const [bookId, setBookId] = useState(savedBook);
  const [boot, setBoot] = useState<CodexBootstrap>();
  const [data, setData] = useState<Record<Mode, CodexResult | undefined>>({ books: undefined, community: undefined });
  const [filters, setFilters] = useState<Record<Mode, Filters>>({ books: defaults(), community: defaults() });
  const [selectedKeys, setSelectedKeys] = useState<Record<Mode, string | null>>({ books: null, community: null });
  const [pages, setPages] = useState<Record<Mode, number>>({ books: 0, community: 0 });
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  // 读取失败不再顶成一条横幅：弹一次窗即可，进度与离线提示并入计数行。
  const alertDialog = useAlertDialog();
  const alertedError = useRef('');
  const [reload, setReload] = useState(0);
  const [visibleLimit, setVisibleLimit] = useState(120);
  const [metadata, setMetadata] = useState<CodexImageMetadata | null>();
  const [metadataError, setMetadataError] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const savedBatchPages = useRef(new Set<string>());
  const [batchProgress, setBatchProgress] = useState<{ key: string; completed: number; total: number } | null>(null);
  const [navigateAfterSave, setNavigateAfterSave] = useNavigateAfterSave();
  const [reading, setReading] = useState(false);
  const [bookSearch, setBookSearch] = useState('');
  const [directorySearch, setDirectorySearch] = useState('');
  const [directoryExpanded, setDirectoryExpanded] = useState(readCodexDirectoryExpanded);
  const setDirectoryOpen = (next: boolean) => setDirectoryExpanded(() => {
    try { localStorage.setItem('nai-codex-directory-expanded', String(next)); } catch { /* 存储受限时仍可切换。 */ }
    return next;
  });
  const bootstrapRefresh = useRef(0);
  const contentRefresh = useRef(0);
  const requestRevision = useRef(0);
  const originalRevision = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const galleryRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const display = useMobileImageDisplayPreferences('codex');
  const columns = useMasonryColumnCount(display, undefined, galleryRef, undefined, false, Boolean(selectedKeys[mode]));
  const filter = filters[mode];
  const deferredQuery = useDeferredValue(filter.query);
  const deferredBookSearch = useDeferredValue(bookSearch);
  const deferredDirectorySearch = useDeferredValue(directorySearch);
  const result = data[mode];
  useEffect(() => {
    const message = error || result?.error || boot?.error || '';
    if (!message || alertedError.current === message) return;
    alertedError.current = message;
    alertDialog(message);
  }, [error, result?.error, boot?.error, alertDialog]);
  const entries = result?.entries ?? EMPTY_ENTRIES;
  const selectedKey = selectedKeys[mode];
  const selected = entries.find(entry => entry.key === selectedKey);
  const page = pages[mode];
  const selectedImage = selected?.images[page];
  const pagePrompts = useMemo(() => selected ? resolveCodexPagePrompts(selected, page) : undefined, [selected, page]);
  const sourceEntry = useMemo(() => selected && pagePrompts ? { ...selected, prompt: pagePrompts.prompt,
    negative: pagePrompts.negative, characters: pagePrompts.characters } : undefined, [selected, pagePrompts]);
  const importValue = useMemo(() => sourceEntry && (!selectedImage?.originalUrl || metadata !== undefined)
    ? codexPromptImport(sourceEntry, metadata || undefined) : undefined, [sourceEntry, selectedImage?.originalUrl, metadata]);
  const detailEntry = metadata && sourceEntry ? { ...sourceEntry, prompt: metadata.rawPrompt, negative: metadata.rawNegative,
    characters: (metadata.params.characters || []).map((character, index) => ({ label: t('角色 {0}', [index + 1]), prompt: character.prompt, negative: character.negativePrompt || '' })) } : sourceEntry;
  const canImport = Boolean(!metadataError && hasImportableContent(importValue));
  const anchor = useGallerySelectionAnchor(scrollRef, galleryRef, selectedKey, active, selectionFocusEnabled);
  const scrollRestore = useKeepAliveScrollRestore(scrollRef, `codex-${mode}`, { skipRestore: anchor.hasAnchor });
  const closeDetail = useMobileHistoryLayer(Boolean(active && selected), () => { anchor.preserveOnClose(); setSelectedKeys(current => ({ ...current, [mode]: null })); }, 'codex-detail');
  const favoritesVersion = useSyncExternalStore(subscribeCollection, collectionRevision, collectionRevision);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const refresh = reload !== bootstrapRefresh.current;
    bootstrapRefresh.current = reload;
    void loadCodexBootstrap(refresh, controller.signal).then(next => {
      setBoot(next);
      setBookId(current => next.books.some(book => book.id === current) ? current : next.books.find(book => book.id === 'suozhang_nai5')?.id || next.books[0].id);
    }).catch(cause => { if (!controller.signal.aborted) { setError(cause.message); setLoading(false); } });
    return () => controller.abort();
  }, [active, reload]);

  useEffect(() => {
    if (!active || (mode === 'books' && (!boot || !bookId))) return;
    const controller = new AbortController();
    const revision = ++requestRevision.current;
    const refresh = reload !== contentRefresh.current;
    contentRefresh.current = reload;
    setLoading(true); setError(''); setProgress('');
    const run = async () => {
      if (mode === 'community') return loadCodexCommunity(controller.signal);
      const books = filter.scope === 'all' ? boot!.books : boot!.books.filter(book => book.id === bookId);
      const all: CodexEntry[] = [];
      const failures: string[] = [];
      let offline = false;
      for (let i = 0; i < books.length; i++) {
        controller.signal.throwIfAborted();
        setProgress(t('正在读取书目 {0}/{1}', [i + 1, books.length]));
        try {
          const loaded = await loadCodexBook(books[i], boot!, refresh, controller.signal);
          all.push(...loaded.entries); offline ||= Boolean(loaded.offline);
          if (loaded.error) failures.push(`${books[i].title}：${loaded.error}`);
        } catch (cause) {
          if (controller.signal.aborted) throw cause;
          failures.push(`${books[i].title}：${cause instanceof Error ? cause.message : '读取失败'}`);
        }
      }
      if (!all.length && failures.length) throw new Error(failures.join('；'));
      return { entries: all, release: boot!.release, offline, error: failures.join('；') };
    };
    void run().then(next => {
      if (revision !== requestRevision.current || controller.signal.aborted) return;
      setData(current => ({ ...current, [mode]: next }));
      setSelectedKeys(current => ({ ...current, [mode]: next.entries.some(entry => entry.key === current[mode]) ? current[mode] : null }));
    }).catch(cause => { if (!controller.signal.aborted && revision === requestRevision.current) setError(cause.message); })
      .finally(() => { if (!controller.signal.aborted && revision === requestRevision.current) { setLoading(false); setProgress(''); } });
    return () => controller.abort();
  }, [active, mode, bookId, filter.scope, boot?.release, reload]);

  const changeFilter = (patch: Partial<Filters>, targetMode = mode) => {
    setFilters(current => ({ ...current, [targetMode]: { ...current[targetMode], ...patch } }));
    setSelectedKeys(current => ({ ...current, [targetMode]: null })); setVisibleLimit(120);
    scrollRef.current?.scrollTo({ top: 0 });
  };
  const selectBook = (id: string) => {
    setMode('books');
    if (id === bookId && filters.books.scope === 'book') return;
    setBookId(id);
    setDirectorySearch('');
    try { localStorage.setItem('nai-codex-book', id); } catch { /* 浏览偏好不影响读取。 */ }
    changeFilter({ scope: 'book', path: '', update: '' }, 'books');
    setData(current => ({ ...current, books: undefined }));
  };
  const groupByBook = mode === 'books' && filter.scope === 'all';
  const directoryTree = useMemo(
    () => buildCodexDirectoryTree(entries, { groupByBook, community: mode === 'community' }),
    [entries, groupByBook, mode],
  );
  const visibleDirectoryNodes = useMemo(
    () => filterCodexDirectoryTree(directoryTree.nodes, deferredDirectorySearch),
    [directoryTree.nodes, deferredDirectorySearch],
  );
  const directoryById = useMemo(
    () => new Map(directoryTree.nodes.map(node => [node.id, node])),
    [directoryTree.nodes],
  );
  const updates = useMemo(() => [...new Set(entries.flatMap(entry => entry.updates))].sort((a, b) => b.localeCompare(a, undefined, { numeric: true })), [entries]);
  const filtered = useMemo(() => {
    const matched = entries.filter(entry => codexEntryMatches(entry, deferredQuery)
      && (mode === 'books'
        ? codexEntryMatchesDirectory(entry, filter.path, groupByBook)
        : (!filter.category || (filter.category === '#unclassified' ? entry.path.length === 0 : entry.path.includes(filter.category))))
      && (filter.rating === 'all' || (filter.rating === 'normal' ? !entry.nsfw && !entry.r18g : filter.rating === 'r18g' ? entry.r18g : entry.nsfw && !entry.r18g))
      && (filter.images === 'all' || (filter.images === 'original' ? entry.images.some(image => image.originalUrl) : filter.images === 'none' ? !entry.images.length : entry.images.length > 0))
      && (!filter.update || (filter.update === 'latest' ? entry.isNew || entry.updates.includes(updates[0]) : entry.updates.includes(filter.update)))
      && (!filter.favorite || entry.images.some((_, i) => collectionTargetActive(codexTargetStub(entry, i)))));
    if (filter.sort === 'name') matched.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
    if (filter.sort === 'new' || (mode === 'community' && filter.sort === 'default')) matched.sort((a, b) => b.createdAt - a.createdAt);
    if (filter.sort === 'likes') matched.sort((a, b) => b.likeCount - a.likeCount);
    return matched;
  }, [entries, deferredQuery, filter.path, filter.category, filter.rating, filter.images, filter.update, filter.favorite, filter.sort, updates, favoritesVersion, mode, groupByBook]);
  const filterCount = [filter.update, filter.favorite, filter.rating !== 'all', filter.images !== 'all', filter.sort !== 'default'].filter(Boolean).length;
  useGalleryLoadMore(scrollRef, loadMoreRef, active && !loading && filtered.length > visibleLimit,
    () => setVisibleLimit(value => value + 120), '600px 0px', visibleLimit);
  const activeDirectorySelection = mode === 'books' ? filter.path : filter.category;
  const activeDirectoryNode = activeDirectorySelection && activeDirectorySelection !== '#unclassified' ? directoryById.get(activeDirectorySelection) : undefined;
  const activeDirectoryLabel = activeDirectorySelection === '#unclassified'
    ? t('未归类')
    : activeDirectoryNode?.name || (activeDirectorySelection ? activeDirectorySelection.replace(CODEX_BOOK_PREFIX, '').split('/').at(-1) || '' : '');
  const activeDirectoryFullPath = useMemo(() => {
    if (!activeDirectorySelection) return '';
    if (activeDirectorySelection === '#unclassified') return t('未归类');
    const segments: string[] = [];
    let current = directoryById.get(activeDirectorySelection);
    while (current) {
      segments.push(current.name);
      current = current.parentId ? directoryById.get(current.parentId) : undefined;
    }
    return segments.length ? segments.reverse().join(' / ') : activeDirectorySelection.replace(CODEX_BOOK_PREFIX, '');
  }, [activeDirectorySelection, directoryById]);
  const hasFilters = Boolean(filter.query || activeDirectorySelection || filterCount);
  const clearFilters = () => changeFilter({ ...defaults(), scope: filter.scope });
  const activeBook = mode === 'books' && filter.scope === 'book' ? boot?.books.find(book => book.id === bookId) : undefined;
  const sourceLabel = mode === 'community' ? t('共创广场') : filter.scope === 'all' ? t('全部书目') : activeBook?.title || t('选择书目');
  const bookVolumes = useMemo(() => {
    const query = deferredBookSearch.trim().toLocaleLowerCase();
    const matchedBooks = (boot?.books || []).filter(book => {
      if (!query) return true;
      const contributorText = (book.contributors || []).map(item => `${item.name} ${item.role}`).join(' ');
      return [book.title, book.author, book.source || '', contributorText, bookKinds[book.type] || '', book.nsfw ? 'nsfw 成人' : '', book.hasOriginal ? '原图 original' : '']
        .join(' ').toLocaleLowerCase().includes(query);
    });
    const grouped = new Map<string, CodexBook[]>();
    for (const book of matchedBooks) {
      const key = bookKinds[book.type] ? book.type : 'codex';
      const bucket = grouped.get(key) || [];
      bucket.push(book);
      grouped.set(key, bucket);
    }
    return BOOK_VOLUME_ORDER
      .filter(kind => grouped.has(kind))
      .map(kind => {
        const items = grouped.get(kind)!;
        const total = items.reduce((sum, item) => sum + item.entryCount, 0);
        return { kind, label: bookKinds[kind], items, total };
      });
  }, [boot?.books, deferredBookSearch]);
  const selectedTreeId = !activeDirectorySelection ? '*' : activeDirectorySelection === '#unclassified' ? '' : activeDirectorySelection;
  const handleDirectorySelect = (id: string) => {
    const nextValue = id === '*' ? '' : id === '' ? '#unclassified' : id;
    if (mode === 'books') changeFilter({ path: nextValue });
    else changeFilter({ category: nextValue });
  };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); notify(t('已复制提示词')); } catch { notify(t('无法复制，请手动选择文本'), 'error'); } };
  const applyImport = () => {
    if (!importValue || !canImport || reading) return;
    try { sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify({ ...importValue, targetMode: 'text-to-image' })); onNavigateToPlayground(); }
    catch (cause) { notify(cause instanceof Error ? cause.message : t('导入失败'), 'error'); }
  };
  const buildPageChainPayload = (target: CodexEntry, pageIndex: number, importData: PromptFragmentImport): PromptChain => {
    const now = Date.now();
    const draft = { prompt: '', negativePrompt: '', params: { ...DEFAULT_PARAMS, qualityToggle: false } };
    const content = { ...draft, ...buildPromptFragmentPatch(draft, { ...importData, replace: true }) };
    const targetImage = target.images[pageIndex];
    const cover = targetImage?.originalUrl || targetImage?.url;
    return {
      id: createUuid(), userId: currentUser.id, username: currentUser.username, type: 'style' as const,
      name: `${target.title}${target.images.length > 1 ? ` P${pageIndex + 1}` : ''}`, description: target.sourceUrl, tags: [],
      previewImage: cover, basePrompt: content.prompt, negativePrompt: content.negativePrompt,
      modules: [], params: content.params, variableValues: { subject: '' }, createdAt: now, updatedAt: now,
    };
  };
  const saveChainWithCoverFallback = async (payload: PromptChain, openEditor: boolean) => {
    try {
      await onCreateArtistChain(payload, { openEditor });
      return 'saved' as const;
    } catch (cause) {
      // 封面抓取失败不应阻断提示词保存；仅对封面相关错误降级重试。
      const message = cause instanceof Error ? cause.message : '';
      if (!payload.previewImage || !COVER_ERROR_RE.test(message)) throw cause;
      await onCreateArtistChain({ ...payload, previewImage: undefined }, { openEditor });
      return 'saved-without-cover' as const;
    }
  };
  const saveAsChain = async () => {
    if (!selected || !importValue || !canImport || reading || savingRef.current || currentUser.role === 'guest') return;
    savingRef.current = true; setSaving(true);
    const openEditor = navigateAfterSave;
    const payload = buildPageChainPayload(selected, page, importValue);
    try {
      const outcome = await saveChainWithCoverFallback(payload, openEditor);
      notify(outcome === 'saved-without-cover' ? t('封面未能保存，已只保存提示词到风格串') : t('已保存到风格串'));
    } catch (cause) { notify(cause instanceof Error ? cause.message : t('保存失败'), 'error'); }
    finally { savingRef.current = false; setSaving(false); }
  };
  const saveEntryAsChains = async () => {
    if (!selected || savingRef.current || currentUser.role === 'guest') return;
    const target = selected;
    const navigateOnSuccess = navigateAfterSave;
    const navigateToChains = onNavigateToChains;
    savingRef.current = true; setSaving(true);
    if (!target.images.length) {
      setBatchProgress({ key: target.key, completed: 0, total: 1 });
      try {
        const textImport = codexPromptImport(target);
        if (!hasImportableContent(textImport)) throw new Error(t('保存失败'));
        await onCreateArtistChain(buildPageChainPayload(target, 0, textImport), { openEditor: false });
        setBatchProgress({ key: target.key, completed: 1, total: 1 });
        notify(t('已保存到风格串'));
        if (navigateOnSuccess) navigateToChains?.();
      } catch (cause) {
        notify(cause instanceof Error ? cause.message : t('保存失败'), 'error');
      } finally {
        savingRef.current = false; setSaving(false); setBatchProgress(null);
      }
      return;
    }

    const total = target.images.length;
    setBatchProgress({ key: target.key, completed: 0, total });
    let successful = 0, failed = 0;
    const failedPages: string[] = [];
    let firstError = '';
    try {
      for (let index = 0; index < total; index++) {
        const image = target.images[index];
        const pageKey = `${target.key}:${index}:${image.id}`;
        if (savedBatchPages.current.has(pageKey)) {
          successful++;
        } else {
          try {
            let pageMetadata: CodexImageMetadata | null | undefined;
            if (image.originalUrl) {
              if (index === page && target.key === selectedKey && metadata !== undefined && !metadataError) {
                pageMetadata = metadata;
              } else {
                pageMetadata = await readCodexImageMetadata(await readCodexImageFile(image.originalUrl));
              }
            }
            const resolved = resolveCodexPagePrompts(target, index);
            const pageSource = { ...target, prompt: resolved.prompt, negative: resolved.negative, characters: resolved.characters };
            const pageImport = codexPromptImport(pageSource, pageMetadata || undefined);
            if (!hasImportableContent(pageImport)) throw new Error(t('保存失败'));
            await saveChainWithCoverFallback(buildPageChainPayload(target, index, pageImport), false);
            savedBatchPages.current.add(pageKey);
            successful++;
          } catch (cause) {
            failed++;
            failedPages.push(`P${index + 1}`);
            if (!firstError) firstError = cause instanceof Error ? cause.message : t('保存失败');
          }
        }
        setBatchProgress({ key: target.key, completed: index + 1, total });
      }
      if (failed === 0) {
        for (let index = 0; index < total; index++) {
          savedBatchPages.current.delete(`${target.key}:${index}:${target.images[index].id}`);
        }
      }
      const summary = t('批量保存完成：成功 {0} 张，失败 {1} 张', [successful, failed]);
      notify(failed ? `${summary} · ${failedPages.join(', ')} · ${t('保存失败：{0}', [firstError])}` : summary, failed ? 'error' : 'success');
      if (failed === 0 && navigateOnSuccess) navigateToChains?.();
    } finally {
      savingRef.current = false; setSaving(false); setBatchProgress(null);
    }
  };
  const readOriginal = useCallback(async () => {
    if (!selectedImage?.originalUrl) return;
    const revision = ++originalRevision.current;
    setReading(true); setMetadataError('');
    try {
      const metadata = await readCodexImageMetadata(await readCodexImageFile(selectedImage.originalUrl));
      if (revision !== originalRevision.current) return;
      setMetadata(metadata);
    } catch (cause) { if (revision === originalRevision.current) setMetadataError(cause instanceof Error ? cause.message : t('原图读取失败')); }
    finally { if (revision === originalRevision.current) setReading(false); }
  }, [selectedImage?.originalUrl]);
  useEffect(() => {
    originalRevision.current++; setReading(false); setMetadata(undefined); setMetadataError('');
    if (active) void readOriginal();
    return () => { originalRevision.current++; };
  }, [active, selectedKey, page, readOriginal]);
  const sendBaseImage = (operation: ImageEditOperation) => {
    if (!selectedImage) return;
    try {
      const payload: BaseImageImport = { mode: 'base-image', imageEditOperation: operation, baseImageUrl: getMobileOriginalUrl(selectedImage.originalUrl || selectedImage.url) };
      // 用作底图只投递图片；图片元数据由「导入实验室」自动取用。
      sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify(payload)); onNavigateToPlayground();
    } catch (error) {
      notify(error instanceof Error ? error.message : t('导入失败'), 'error');
    }
  };
  const promptSection = (label: string, text: string, open = false, mono = true) => text ? <details key={`${selectedKey}:${page}:${label}`} open={open} className="appearance-group rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-950">
    <summary className="flex min-h-9 cursor-pointer items-center gap-2 px-3 text-xs font-semibold text-gray-700 dark:text-gray-200"><span className="mr-auto">{t(label)}</span><IconButton label={t('复制提示词')} className="!h-7 !w-7 !border-0 !bg-transparent" onClick={event => { event.preventDefault(); void copy(text); }}><Copy /></IconButton></summary>
    <div className="px-3 pb-2.5"><PromptLibraryCaptureButton text={text} /><pre className={`max-h-28 overflow-auto custom-scrollbar whitespace-pre-wrap break-words text-xs leading-relaxed text-gray-700 dark:text-gray-300 ${mono ? 'font-mono' : 'font-sans'}`}>{text}</pre></div>
  </details> : null;
  const frostedCaption = useGalleryFrostedCaption();
  const imageRatiosRef = useRef(imageRatios);
  imageRatiosRef.current = imageRatios;
  const estimateHeight = useCallback((entry: CodexEntry, width: number) => {
    const image = entry.images[entry.coverIndex];
    const ratio = image ? imageRatiosRef.current[entry.key] || (image.width && image.height ? image.width / image.height : 0.75) : 0.75;
    return image ? width / ratio + (frostedCaption ? 2 : 55) : 160;
  }, [frostedCaption]);
  const openCodexEntryRef = useRef<(entry: CodexEntry) => void>(() => {});
  openCodexEntryRef.current = entry => {
    anchor.prepareSelection(entry.key);
    setSelectedKeys(current => ({ ...current, [mode]: entry.key }));
    setPages(current => ({ ...current, [mode]: entry.coverIndex }));
  };
  const handleOpenCodexEntry = useCallback((entry: CodexEntry) => openCodexEntryRef.current(entry), []);
  const visibleEntries = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);
  const partialByEntryKey = useMemo(() => {
    void favoritesVersion;
    const map = new Map<string, boolean>();
    for (const entry of visibleEntries) {
      const image = entry.images[entry.coverIndex];
      if (!image) continue;
      const partial = !collectionTargetComplete(codexGroupTargetStub(entry))
        && entry.images.some((_, i) => collectionTargetActive(codexTargetStub(entry, i)));
      if (partial) map.set(entry.key, true);
    }
    return map;
  }, [visibleEntries, favoritesVersion]);
  const renderCard = (entry: CodexEntry) => (
    <CodexCard
      key={entry.key}
      entry={entry}
      measuredRatio={imageRatios[entry.key]}
      isSelected={selectedKey === entry.key}
      dimmed={Boolean(selectionFocusEnabled && selectedKey && selectedKey !== entry.key)}
      frostedCaption={frostedCaption}
      masonry={display.layout === 'masonry'}
      mode={mode}
      scopeAll={filter.scope === 'all'}
      partial={Boolean(partialByEntryKey.get(entry.key))}
      notify={notify}
      onOpen={handleOpenCodexEntry}
      onImageRatio={updateImageRatio}
    />
  );
  const field = (label: string, content: React.ReactNode) => <label className={TOOLBAR_LABEL_CLASS}>{t(label)}{content}</label>;
  const select = (label: string, name: keyof Filters, values: [string, string][]) => field(label, <select aria-label={t(label)} className={TOOLBAR_FIELD_CLASS} value={String(filter[name])} onChange={event => changeFilter({ [name]: event.target.value })}>{values.map(([value, text]) => <option key={value} value={value}>{t(text)}</option>)}</select>);

  const renderBookAttribution = (book: CodexBook, { collapsible = false }: { collapsible?: boolean } = {}) => {
    const contributors = book.contributors || [];
    const links = book.links || [];
    if (!contributors.length && !links.length && !book.source) return null;
    const body = <div className="space-y-2 text-xs text-gray-600 dark:text-gray-300">
      {book.source && !contributors.length && <p className="break-words">{book.source}</p>}
      {contributors.length > 0 && <ul className="space-y-1">
        {contributors.map((contributor, index) => <li key={`${contributor.name}:${contributor.role}:${index}`} className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-relaxed">
          {contributor.url
            ? <a href={contributor.url} target="_blank" rel="noreferrer" className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">{contributor.name}↗</a>
            : <span className="font-medium text-gray-800 dark:text-gray-100">{contributor.name}</span>}
          {contributor.role && <span className="text-gray-500 dark:text-gray-400">· {contributor.role}</span>}
        </li>)}
      </ul>}
      {links.length > 0 && <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5">
        {links.map(link => <a key={link.url} href={link.url} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline dark:text-indigo-400">{link.label}↗</a>)}
      </div>}
    </div>;
    if (collapsible) {
      return <details open={contributors.length <= 3} className="appearance-group rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-950">
        <summary className="flex min-h-9 cursor-pointer items-center justify-between gap-2 px-3 text-xs font-semibold text-gray-700 dark:text-gray-200">
          <span>{t('来源与署名')}</span>
          {contributors.length > 0 && <span className="font-normal text-gray-400 dark:text-gray-500">{t('{0} 位贡献者', [contributors.length])}</span>}
        </summary>
        <div className="px-3 pb-2.5">{body}</div>
      </details>;
    }
    return <div className="border-t border-gray-200/80 pt-2.5 dark:border-gray-800">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-micro font-semibold text-gray-500 dark:text-gray-400">
        <span className="truncate">{t('署名')} · {book.title}</span>
        {contributors.length > 0 && <span className="flex-none font-normal opacity-75">{t('{0} 位贡献者', [contributors.length])}</span>}
      </div>
      <div className="max-h-28 overflow-y-auto pr-1 custom-scrollbar">{body}</div>
    </div>;
  };

  return <div className="flex h-full min-h-0 flex-col">
    <WorkspaceChrome>
<WorkspaceToolbar>
      <ToolbarPopover label={sourceLabel} title={t('法典来源')} icon={<BookOpen />} width={480} className="[&>button>span]:inline [&>button>span]:max-w-20 sm:[&>button>span]:max-w-44 [&>button>span]:truncate">
        {close => <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={`${TOOLBAR_MENU_CLASS} justify-center border border-gray-200/80 dark:border-gray-800 ${mode === 'community' ? '!border-indigo-400/60 !bg-indigo-50/70 !text-indigo-600 dark:!bg-indigo-950/40 dark:!text-indigo-300' : ''}`} aria-pressed={mode === 'community'} onClick={() => { setMode('community'); setDirectorySearch(''); setVisibleLimit(120); close(); }}><Globe className="h-4 w-4 flex-none" />{t('共创广场')}</button>
            <button type="button" className={`${TOOLBAR_MENU_CLASS} justify-center border border-gray-200/80 dark:border-gray-800 ${mode === 'books' && filter.scope === 'all' ? '!border-indigo-400/60 !bg-indigo-50/70 !text-indigo-600 dark:!bg-indigo-950/40 dark:!text-indigo-300' : ''}`} aria-pressed={mode === 'books' && filter.scope === 'all'} onClick={() => { setMode('books'); setDirectorySearch(''); if (filters.books.scope !== 'all') changeFilter({ scope: 'all', path: '', update: '' }, 'books'); close(); }}><Library className="h-4 w-4 flex-none" />{t('全部书目')}</button>
          </div>
          <ToolbarSearch value={bookSearch} onChange={event => setBookSearch(event.target.value)} placeholder={t('搜索书目')} />
          <div className="max-h-[58vh] space-y-3 overflow-y-auto pr-1 custom-scrollbar">
            {bookVolumes.length === 0 ? <p className="py-4 text-center text-xs text-gray-500">{t('没有符合条件的书目')}</p> : bookVolumes.map(volume => <section key={volume.kind} aria-label={t(volume.label)} className="space-y-1">
              <div className="flex items-center justify-between px-2 pt-1 text-micro font-semibold text-gray-500 dark:text-gray-400">
                <span>{t(volume.label)}</span>
                <span className="tabular-nums opacity-75">{t('{0} 本 · {1} 条', [volume.items.length, volume.total])}</span>
              </div>
              {volume.items.map(book => {
                const isSelected = mode === 'books' && filter.scope === 'book' && book.id === bookId;
                const creditNames = book.contributors?.length
                  ? [...new Set(book.contributors.map(item => item.name))].join(' / ')
                  : book.author;
                const meta = [creditNames, String(book.entryCount), book.version].filter(Boolean).join(' · ');
                return <button type="button" key={book.id} aria-pressed={isSelected} className={`block w-full rounded-lg px-2.5 py-2 text-left transition hover:bg-gray-100 dark:hover:bg-gray-800/80 ${isSelected ? 'bg-indigo-50/80 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-300' : ''}`} onClick={() => { close(); selectBook(book.id); }}>
                  <span className="flex items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{book.title}</span>
                    {book.hasOriginal && <span className="flex-none rounded bg-indigo-50 px-1.5 py-0.5 text-micro font-medium text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">{t('含原图')}</span>}
                    {book.nsfw && <span className="flex-none rounded bg-rose-50 px-1.5 py-0.5 text-micro font-medium text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">NSFW</span>}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">{meta}</span>
                </button>;
              })}
            </section>)}
          </div>
          {activeBook && renderBookAttribution(activeBook)}
        </div>}
      </ToolbarPopover>
      <ToolbarButton
        aria-label={activeDirectoryLabel || t('目录')}
        title={activeDirectoryFullPath || t(directoryExpanded ? '收起目录' : '展开目录')}
        aria-expanded={directoryExpanded}
        active={directoryExpanded || Boolean(activeDirectorySelection)}
        onClick={() => setDirectoryOpen(!directoryExpanded)}
        className="!px-2.5 md:!px-3"
      >
        <FolderTree className="h-4 w-4" />
        <span className="hidden max-w-24 truncate sm:inline">{activeDirectoryLabel || t('目录')}</span>
      </ToolbarButton>
      <ToolbarPopover title={t('法典筛选')} width={360} count={filterCount}>
        {close => <div className="space-y-3.5">
          <FilterToggleButton active={filter.favorite} tone="rose" icon={<Heart className={filter.favorite ? 'fill-current' : ''} />} onClick={() => changeFilter({ favorite: !filter.favorite })}>{t('本地已收藏')}</FilterToggleButton>
          <div className="grid grid-cols-2 gap-3">
            {mode === 'books' && select('内容更新', 'update', [['', '全部'], ['latest', '最近更新'], ...updates.map(update => [update, update] as [string, string])])}
            {select('内容分级', 'rating', [['all', '全部'], ['normal', '常规'], ['nsfw', '成人'], ['r18g', '重口']])}
            {select('图片', 'images', [['all', '全部'], ['image', '有配图'], ['original', '有可用原图'], ['none', '纯文本']])}
            {select('排序', 'sort', mode === 'community' ? [['default', '最新投稿'], ['likes', '站内点赞'], ['name', '名称 A → Z']] : [['default', '书目顺序'], ['name', '名称 A → Z']])}
          </div>
          <FilterPanelFooter onReset={clearFilters} resetLabel="重置">
            <ToolbarButton tone="primary" onClick={close}>{t('确认')}</ToolbarButton>
          </FilterPanelFooter>
        </div>}
      </ToolbarPopover>
      <ToolbarSearch value={filter.query} loading={loading} trailing={result && !loading && <ToolbarCountBadge inline total={filtered.length} loaded={Math.min(visibleLimit, filtered.length)} />} onChange={event => changeFilter({ query: event.target.value })} placeholder={t('标题、提示词、作者或说明')} containerClassName="min-w-0 md:max-w-none!" />
      <MobileOverflowMenu />
    </WorkspaceToolbar>
    </WorkspaceChrome>
    <div data-workspace-body className="flex min-h-0 flex-1 flex-col md:flex-row">
      <DirectoryTreeNavigation
        label={mode === 'community' ? t('广场分类目录') : t('法典目录')}
        title={mode === 'community' ? t('分类') : t('目录')}
        className="codex-directory-navigation"
        widthClassName="md:w-56"
        nodes={visibleDirectoryNodes}
        selectedId={selectedTreeId}
        onSelect={handleDirectorySelect}
        expanded={directoryExpanded}
        preferenceKey={`nai-codex-tree-${mode === 'community' ? 'community' : filter.scope === 'all' ? 'all' : bookId}`}
        counts={directoryTree.counts}
        totalCount={directoryTree.totalCount}
        unclassifiedCount={directoryTree.unclassifiedCount}
        allLabel={mode === 'community' ? t('全部分类') : t('全部目录')}
        hideUnclassified={directoryTree.unclassifiedCount === 0}
        defaultCollapseRoots={!directorySearch.trim()}
        selectLabel={mode === 'community' ? t('选择分类') : t('选择目录')}
        onRequestClose={() => setDirectoryOpen(false)}
        header={directoryTree.nodes.length > 6 ? <div className="mb-2"><ToolbarSearch aria-label={t('搜索目录')} value={directorySearch} onChange={event => setDirectorySearch(event.target.value)} placeholder={t('搜索目录')} /></div> : undefined}
        footer={directorySearch.trim() && visibleDirectoryNodes.length === 0 ? <p className="px-2 py-2 text-xs text-gray-500">{t('无匹配目录')}</p> : undefined}
      />
      <div className={`aitag-split relative grid min-h-0 min-w-0 flex-1 grid-cols-1 ${selected ? 'lg:grid-cols-[minmax(0,1fr)_460px]' : ''}`}>
      <div ref={scrollRef} onScroll={() => { scrollRestore(); anchor.onScroll(); }} className={`${selected ? 'hidden lg:block' : 'block'} workspace-scroll-viewport min-h-0 overflow-y-auto p-3`}>
        <div ref={galleryRef}>
          {loading && !result ? <PageSpinner /> : !filtered.length ? <EmptyState className="min-h-60" icon={<BookOpen />} title={t(error ? '法典读取失败' : '没有符合条件的内容')} action={error ? <ToolbarButton onClick={() => setReload(value => value + 1)}>{t('重试')}</ToolbarButton> : hasFilters ? <ToolbarButton onClick={clearFilters}>{t('清除筛选')}</ToolbarButton> : undefined} /> : <>
            {display.layout === 'masonry' ? <ShortestColumnMasonry items={visibleEntries} columns={columns} getItemKey={getCodexEntryKey} estimateItemHeight={estimateHeight} renderItem={renderCard} stableColumns /> : <div className={`${mobileGalleryClassName(display)} workspace-card-grid`} style={mobileGalleryStyle(display, columns)}>{visibleEntries.map(renderCard)}</div>}
            {filtered.length > visibleLimit && <div ref={loadMoreRef} className="flex justify-center py-4"><ToolbarButton onClick={() => setVisibleLimit(value => value + 120)}>{t('加载更多')}</ToolbarButton></div>}
          </>}
        </div>
      </div>
      <DetailSidePanel
        open={Boolean(selected)}
        title={selected?.title || ''}
        sensitiveTitle
        headerActions={selected && <>
          <IconButton
            label={batchProgress?.key === selected.key && batchProgress.total > 0 ? t('批量保存风格串 {0}/{1}', [batchProgress.completed, batchProgress.total]) : t('批量保存风格串')}
            tone="ghost"
            data-appearance={undefined}
            className="!text-emerald-600 hover:!bg-emerald-50 dark:!text-emerald-400 dark:hover:!bg-emerald-950/40"
            disabled={saving || currentUser.role === 'guest' || (!selected.images.length && !canImport)}
            aria-busy={batchProgress?.key === selected.key}
            onClick={() => void saveEntryAsChains()}
          >
            {batchProgress?.key === selected.key ? <LoaderCircle className="animate-spin" /> : <SaveAll />}
          </IconButton>
          <IconButton
            label={t('保存后跳转')}
            tone="ghost"
            data-appearance={undefined}
            className={navigateAfterSave
              ? '!bg-indigo-50 !text-indigo-600 hover:!bg-indigo-100/80 dark:!bg-indigo-950/50 dark:!text-indigo-400 dark:hover:!bg-indigo-900/50'
              : '!text-gray-400 hover:!text-gray-600 dark:!text-gray-500 dark:hover:!text-gray-300'}
            aria-pressed={navigateAfterSave}
            disabled={saving}
            onClick={() => setNavigateAfterSave(!navigateAfterSave)}
          >
            <SquareArrowOutUpRight />
          </IconButton>
        </>}
        subInfo={selected ? <>
          {[selected.bookTitle, selected.author, selected.images.length ? t('{0}页', [selected.images.length]) : t('纯文本')].filter(Boolean).join(' · ')}
          {selected.sourceUrl && <>
            <span aria-hidden="true">{' · '}</span>
            <a href={selected.sourceUrl} target="_blank" rel="noreferrer" title={t('查看原帖')} aria-label={t('查看原帖')} className="whitespace-nowrap transition hover:text-indigo-600 dark:hover:text-indigo-400">{t('查看原帖')}↗</a>
          </>}
        </> : undefined}
        onClose={closeDetail}
        onBack={closeDetail}
      >
        {selected && sourceEntry && detailEntry && (() => {
          const detailModelLabel = metadata?.params.model
            ? getNaiModelDisplayLabel(metadata.params.model)
            : boot?.books.find(book => book.id === selected.bookId)?.exampleModel || '';
          const detailBadges = [
            metadata?.params.width && metadata?.params.height ? `${metadata.params.width}×${metadata.params.height}` : '',
            metadata?.params.steps ? `${metadata.params.steps} ${t('步')}` : '',
            metadata?.params.scale !== undefined ? `CFG ${metadata.params.scale}` : '',
            metadata?.params.vibes?.slots?.length ? t('氛围参考') : '',
            selectedImage?.parameterSource || '',
          ].filter(Boolean);
          return <div className="space-y-4">
            <div className="appearance-content appearance-card overflow-hidden rounded-2xl border border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900">
              {selectedImage && <PressRevealSurface pressResetKey={`${selected.key}:${page}`} touchActions="bar" className="appearance-media group relative">
                <ViewableImage src={getMobileOriginalUrl(selectedImage.originalUrl || selectedImage.url)} alt={selected.title} filename={`${selected.id}-${page + 1}.png`} width={selectedImage.width || 3} height={selectedImage.height || 4} className="w-full max-h-[62vh] object-contain bg-black/5 dark:bg-black/20" favorite={codexCollectionImage(selected, page)} notify={notify} pager={selected.images.length > 1 ? { index: page, count: selected.images.length, onChange: next => setPages(current => ({ ...current, [mode]: next })) } : undefined} />
                <ImageShareOverlay imageUrl={getMobileOriginalUrl(selectedImage.originalUrl || selectedImage.url)} filename={`${selected.id}-${page + 1}.png`} favorite={codexCollectionImage(selected, page)} notify={notify} />
              </PressRevealSurface>}
              <div className="appearance-group p-3 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    {detailBadges.length > 0 && <div className="flex flex-wrap gap-1">
                      {detailBadges.map(label => <span key={label} className="rounded border border-indigo-100 bg-indigo-50 px-2 py-0.5 text-meta font-medium text-indigo-600 dark:border-indigo-500/20 dark:bg-indigo-500/10 dark:text-indigo-300">{label}</span>)}
                    </div>}
                    <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                      {selected.images.length > 1 ? <>
                        <IconButton label={t('上一页')} className="!h-7 !w-7" disabled={page <= 0} onClick={() => setPages(current => ({ ...current, [mode]: page - 1 }))}><ChevronLeft /></IconButton>
                        <span className="whitespace-nowrap tabular-nums">P{page + 1} / {selected.images.length}</span>
                        <IconButton label={t('下一页')} className="!h-7 !w-7" disabled={page >= selected.images.length - 1} onClick={() => setPages(current => ({ ...current, [mode]: page + 1 }))}><ChevronRight /></IconButton>
                      </> : <span className="whitespace-nowrap">{selectedImage ? 'P1' : t('纯文本')}</span>}
                      {detailModelLabel && <span className="min-w-0 truncate" title={detailModelLabel}>· {detailModelLabel}</span>}
                    </div>
                  </div>
                  <div className="ml-auto flex flex-none items-center gap-1">
                    <IconButton label={t('保存到风格串')} tone="ghost" className="!text-emerald-600 dark:!text-emerald-400" disabled={!canImport || reading || saving || currentUser.role === 'guest'} aria-busy={saving} onClick={() => void saveAsChain()}>{saving ? <LoaderCircle className="animate-spin" /> : <Layers />}</IconButton>
                    <IconButton label={t('导入实验室')} tone="ghost" disabled={!canImport || reading} aria-busy={reading} onClick={applyImport}>{reading ? <LoaderCircle className="animate-spin" /> : <FlaskConical />}</IconButton>
                    <ToolbarPopover key={`base:${selected.key}:${page}`} label="用作底图" title={t('用作底图')} icon={<ImagePlus />} iconOnly iconTone="ghost" disabled={!selectedImage} width={208}>
                      {close => <>{([['image-to-image', '图生图'], ['inpaint', '局部重绘'], ['outpaint', '扩图']] as const).map(([operation, label]) => <button key={operation} type="button" className={TOOLBAR_MENU_CLASS} onClick={() => { close(); sendBaseImage(operation); }}><ImagePlus />{t(label)}</button>)}</>}
                    </ToolbarPopover>
                  </div>
                </div>
                {reading && <InlineSpinner label={t('读取中…')} className="text-xs" />}
                {metadataError && <div className="space-y-2"><p role="alert" className="text-xs text-amber-700 dark:text-amber-300">{metadataError}</p><ToolbarButton onClick={() => void readOriginal()}>{t('重试')}</ToolbarButton></div>}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-micro font-semibold text-gray-500 dark:text-gray-400">{t('提示词')}</span>
                    <div className="flex flex-none items-center gap-0.5">
                      <PromptLibraryCaptureButton text={detailEntry.prompt} compact />
                      {detailEntry.prompt && <IconButton label={t('复制提示词')} tone="ghost" className="!h-8 !w-8" onClick={() => void copy(detailEntry.prompt)}><Copy /></IconButton>}
                    </div>
                  </div>
                  <div className="appearance-group rounded border border-gray-200 bg-white p-2 text-xs font-mono leading-relaxed text-gray-700 max-h-28 overflow-y-auto custom-scrollbar break-words dark:border-gray-800 dark:bg-gray-950 dark:text-gray-300">
                    {detailEntry.prompt || <span className="font-sans text-gray-400">{t('暂无提示词')}</span>}
                  </div>
                </div>
                {promptSection(!metadata && pagePrompts?.negativeFromCover ? '负面提示词（封面）' : '负面提示词', detailEntry.negative)}
                {detailEntry.characters.map((character, i) => <div key={`${selected.key}:char:${i}`} className="space-y-1.5">
                  <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">{character.label}{!metadata && pagePrompts?.charactersFromCover ? t('（封面）') : ''}</p>
                  {promptSection(t('角色 {0} 正向', [i + 1]), character.prompt)}
                  {promptSection(t('角色 {0} 负面', [i + 1]), character.negative)}
                </div>)}
              </div>
            </div>
            {selected.path.length > 0 && <TagChipGroup chips={selected.path.map((segment, index) => ({
              label: segment,
              onClick: () => mode === 'books'
                ? changeFilter({
                    path: groupByBook
                      ? `${CODEX_BOOK_PREFIX}${selected.bookId}/${selected.path.slice(0, index + 1).join('/')}`
                      : selected.path.slice(0, index + 1).join('/'),
                  })
                : changeFilter({ category: segment }),
            }))} />}
            {selectedImage?.raw && (metadata || !pagePrompts?.ownPrompt) && promptSection('当前图片原文', selectedImage.raw)}
            {selected.note && promptSection('说明', selected.note, false, false)}
            {boot && <CodexPromptTools key={`${selected.key}:${page}`} entry={detailEntry} boot={boot} notify={notify} onOpenEntry={async (id, entryId) => {
              const book = boot.books.find(item => item.id === id); if (!book) return;
              try { const next = await loadCodexBook(book, boot); setData(current => ({ ...current, books: next })); setBookId(id); setMode('books'); setFilters(current => ({ ...current, books: defaults() })); setSelectedKeys(current => ({ ...current, books: next.entries.find(entry => entry.id === entryId)?.key || null })); setPages(current => ({ ...current, books: 0 })); } catch (cause) { notify(String(cause), 'error'); }
            }} />}
            {mode === 'community' && <p className="text-xs text-gray-500 dark:text-gray-400">{selected.createdAt ? new Date(selected.createdAt).toLocaleDateString() : ''} · {t('站内点赞')} {selected.likeCount}</p>}
            {mode === 'books' && (() => {
              const selectedBook = boot?.books.find(book => book.id === selected.bookId);
              return selectedBook ? renderBookAttribution(selectedBook, { collapsible: true }) : null;
            })()}
          </div>;
        })()}
      </DetailSidePanel>
      </div>
    </div>
  </div>;
};

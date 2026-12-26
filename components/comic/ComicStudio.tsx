import type { ComicActionPreview } from '../../services/comic/comicTypes';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { LocalGenItem, PromptChain } from '../../types';
import { t, useLanguage } from '../../services/i18n';
import {
  estimateImageEditCost,
  estimateV45GenerationCost,
  formatGenerationCostLabel,
  usageForCostEstimate,
} from '../../services/anlasBudget';
import { appendComicAnchor } from '../../services/comic/comicAnchorPlacement';
import { getNaiChannelMode, useNaiChannelMode } from '../../services/naiChannel';
import { prepareGenerationWithPool } from '../../services/naiKeyPool';
import { buildGenerationJobDescriptor } from '../../services/naiService';
import type { GenerationJobDescriptor } from '../../services/generationJob';
import { useNovelaiUsage } from '../../services/naiUsage';
import { getNaiRuntimeConfig } from '../../services/naiRuntime';
import {
  approveGenerationSeries,
  beginGenerationSeries,
  stopGenerationSeriesSession,
  subscribeGenerationSeries,
  type GenerationSeriesSession,
} from '../../services/generationSeries';
import { createUuid } from '../../services/id';
import { getAgentCommands, useAgentCommand } from '../../services/agentCommands';
import {
  notifyComicAgentSnapshotChanged,
  registerComicSnapshotProvider,
  type ComicAgentSnapshot,
} from '../../services/comicAgentContext';
import { applyComicLayout, bubbleStyleLayout } from '../../services/comic/comicAgentLayout';
import { bubbleLayoutBlocker, planComicBubbles } from '../../services/comic/comicBubbleLayout';
import { localHistory } from '../../services/localHistory';
import {
  buildTemplatePanelsForScope,
  COMIC_LAYOUT_TEMPLATE_CATEGORIES,
  COMIC_LAYOUT_TEMPLATES,
  COMIC_PANEL_SOFT_MAX,
  createComicDraftFromSpec,
  getPanelBoundingBox,
  isDefaultComicPageTitle,
  isPointInTemplateScope,
  rectToPolygon,
  reflowPanelsToMargins,
  rescalePanelOnCanvasResize,
  setPanelBleed,
  rotatePointAround,
  sortPanelsByReadingOrder,
  syncDefaultComicPageTitles,
  type ComicTemplateScope,
} from '../../services/comic/comicGeometry';
import {
  loadComicPreferences,
  resolveDraftGutters,
  resolveDraftMargins,
  resolveReadingDirection,
  saveComicPreferences,
} from '../../services/comic/comicPreferences';
import {
  carvePanelsForActivePolygon,
  carvePanelsForNewRect,
  evaluateSegmentSliceAcrossPanels,
  preservePanelImageAfterSplit,
  rescaleNormalizedPointsOnCanvasResize,
  type CarveRectBounds,
  type SegmentPanelCutHit,
} from '../../services/comic/comicSnapping';
import {
  deleteCustomComicTemplate,
  duplicateComicTemplateToCustom,
  exportComicTemplatesBundle,
  importComicTemplatesBundle,
  instantiateCustomTemplatePanels,
  loadComicTemplateLibraryPrefs,
  loadCustomComicTemplates,
  overwriteCustomComicTemplatePanels,
  pushComicTemplateLibraryToServer,
  restoreAllHiddenComicTemplates,
  saveCustomComicTemplate,
  syncComicTemplateLibraryFromServer,
  toggleHideComicTemplate,
  togglePinComicTemplate,
  updateCustomComicTemplate,
  type ComicCustomTemplate,
  type ComicTemplateLibraryPrefs,
  type ComicTemplatePanelInput,
} from '../../services/comic/comicCustomTemplates';
import {
  deleteComicFont,
  downloadBuiltinComicFont,
  ensureComicFontsReady,
  FALLBACK_BUILTIN_FONTS,
  fetchComicFontsStatus,
  loadDefaultComicFontId,
  renameCustomComicFont,
  saveDefaultComicFontId,
  uploadCustomComicFont,
  uploadCustomComicFonts,
  type ComicFontCatalogState,
} from '../../services/comic/comicFonts';
import { COMIC_BUBBLE_SHAPES, getBubbleShapeMeta } from '../../services/comic/comicArtwork';
import {
  appendStrokeToDrawingLayer,
  resolveActiveDrawingLayerId,
  syncComicLayerStack,
} from '../../services/comic/comicLayers';
import { convertBubblesToAnchors, resolveBubbleConvertedAnchor } from '../../services/comic/comicBubbleMode';
import { COMIC_ANCHOR_HARD_LIMIT } from '../../services/comic/comicPromptBuilder';
import type { ComicSide } from '../../services/comic/comicBleed.mjs';
import { buildComicBreakoutParams, buildComicBreakoutRequest, createComicBreakoutLayer } from '../../services/comic/comicBreakout';
import { filterComicStyleReferences } from '../../services/comic/comicReferences';
import {
  buildComicPageZoneRequest,
  planComicPageZones,
  resolveComicPageOperation,
  stitchComicZoneImages,
} from '../../services/comic/comicPageEngine';
import {
  buildComicPanelInpaintRequest,
  loadImageAsDataUrl,
  prepareComicPanelInpaintEdit,
} from '../../services/comic/comicInpaintEngine';
import {
  cleanComicBubbleAtPoint,
  cleanComicBubbleInRect,
  detectComicEmptyBubbleAtPoint,
  renderLamaEraseInputs,
  type ComicBubbleCleanCanvasResult,
} from '../../services/comic/comicBubbleCleaner';
import { matchComicDialogue } from '../../services/comic/comicDialogueMatch';
import {
  deleteComicInpaintModel,
  eraseComicRegionWithLama,
  getComicInpaintStatus,
  pauseComicInpaintDownload,
  startComicInpaintDownload,
  type ComicInpaintModelStatus,
} from '../../services/comicInpaintService';
import { api } from '../../services/api';
import { renderComicZoneInfillTemplate } from '../../services/comic/comicLayoutTemplateRenderer';
import {
  exportComicBookAsZip,
  exportComicBookProjectJson,
  exportComicPageAndArchive,
  renderComicPageToBlob,
} from '../../services/comic/comicExporter';
import {
  buildDefaultComicBookSpec,
  createComicBook,
  DEFAULT_COMIC_BOOK_ID,
  DEFAULT_COMIC_BOOK_TITLE,
  extractComicBookSpec,
  normalizeComicBookCastMembers,
  type ComicBook,
} from '../../services/comic/comicBookshelf';
import {
  comicBookshelfService,
  readActiveBookPointer,
  readLocalBookshelfCache,
  subscribeComicCrossTabEvents,
  upsertBookInLocalCache,
  writeActiveBookPointer,
  writeLocalBookshelfCache,
  type ComicBookConflictInfo,
  type ComicBookSaveOptions,
} from '../../services/comic/comicBookshelfService';
import {
  createInsertedComicPageDraft,
  insertPagesIntoList,
  type ComicInsertPosition,
} from '../../services/comic/comicInsertPage';
import { loadComicDraft, normalizeComicDraft, saveComicDraft } from '../../services/comic/comicStorage';
import {
  buildStoryboardPanelsFromPlan,
  type ComicApplyStoryboardInput,
} from '../../services/comic/comicStoryboardApply';
import type { AgentPermissionMode } from '../../services/promptAgent';
import { downloadFile } from '../../services/fileDownload';
import type {
  ComicAgentGeneratePageResult,
  ComicAiGeneratedPageImage,
  ComicAiLayoutLockMode,
  ComicAnchor,
  ComicBookCastMember,
  ComicBookSpec,
  ComicBreakoutLayer,
  ComicBubbleItem,
  ComicBubbleShape,
  ComicDialogueMode,
  ComicNewPageLayout,
  ComicNewPageOptions,
  ComicPageDraft,
  ComicPanel,
  ComicPoint,
  ComicSelection,
  ComicStroke,
  ComicStudioPreferences,
  ComicTextItem,
  ComicTool,
} from '../../services/comic/comicTypes';
import { useConfirmDialog } from '../ConfirmDialog';
import { WorkspaceChrome } from '../DesignSystem';
import { MobileBottomSheet } from '../MobileUI';
import { ComicBookSpecModal } from './ComicBookSpecModal';
import { ComicBookshelfModal } from './ComicBookshelfModal';
import { ComicInsertPageModal, type ComicInsertedPageEntry } from './ComicInsertPageModal';
import { ComicBreakoutModal } from './ComicBreakoutDialog';
import { SplitSquareHorizontal, Undo2 as UndoRedraw } from 'lucide-react';
import { ComicCanvas } from './ComicCanvas';
import { ComicCanvasZoomBar } from './ComicCanvasZoomBar';
import { ComicConflictDialog } from './ComicConflictDialog';
import { ComicInspector, type ComicInspectorTab } from './ComicInspector';
import { ComicPageStrip, ComicPageThumbVisual } from './ComicPageStrip';
import { ComicToolRail } from './ComicToolRail';
import { ComicTemplateManagerModal } from './ComicTemplateManagerModal';
import { ComicToolbar } from './ComicToolbar';

const MAX_UNDO_STACK = 50;
const COMIC_GEN_SCOPE = 'comic-studio';
const COMIC_INSPECTOR_MIN_WIDTH = 300;
const COMIC_INSPECTOR_MAX_WIDTH = 560;
const COMIC_CANVAS_MIN_WIDTH = 320;
const COMIC_INSPECTOR_WIDTH_STORAGE_KEY = 'nai_comic_inspector_width';

const polygonBounds = (points: readonly ComicPoint[]): CarveRectBounds => {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  if (!Number.isFinite(minX)) return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  return { minX, maxX, minY, maxY };
};

const hasSameDraftAnchorCoords = (a: ComicPageDraft, b: ComicPageDraft): boolean => {
  if (a.panels.length !== b.panels.length) return false;
  return a.panels.every((panel, index) => {
    const other = b.panels[index];
    if (!other || panel.id !== other.id) return false;
    if (panel.anchors.length !== other.anchors.length) return false;
    return panel.anchors.every((anchor, i) => {
      const next = other.anchors[i];
      return Boolean(next) && anchor.id === next.id && anchor.x === next.x && anchor.y === next.y;
    });
  });
};

const hasSameDraftPanelGeometry = (a: ComicPageDraft, b: ComicPageDraft): boolean => {
  if (a.creationMode !== b.creationMode) return false;
  if (a.panels.length !== b.panels.length) return false;
  return a.panels.every((panel, index) => {
    const other = b.panels[index];
    if (!other || panel.id !== other.id) return false;
    if ((panel.rotation || 0) !== (other.rotation || 0)) return false;
    if ((panel.borderWidth || 0) !== (other.borderWidth || 0)) return false;
    if ((panel.borderColor || '') !== (other.borderColor || '')) return false;
    if ((panel.backgroundColor || '') !== (other.backgroundColor || '')) return false;
    if ((panel.image?.url || '') !== (other.image?.url || '')) return false;
    if ((panel.image?.scale || 1) !== (other.image?.scale || 1)) return false;
    if ((panel.image?.offsetX || 0) !== (other.image?.offsetX || 0)) return false;
    if ((panel.image?.offsetY || 0) !== (other.image?.offsetY || 0)) return false;
    return panel.points.length === other.points.length
      && panel.points.every((pt, i) => pt.x === other.points[i].x && pt.y === other.points[i].y);
  });
};

const syncBookDefaultPageTitles = (book: ComicBook): ComicBook => {
  const pages = syncDefaultComicPageTitles(book.pages);
  return pages === book.pages ? book : { ...book, pages };
};

const readStoredInspectorWidth = (): number | null => {
  try {
    const raw = Number(localStorage.getItem(COMIC_INSPECTOR_WIDTH_STORAGE_KEY));
    if (!Number.isFinite(raw) || raw <= 0) return null;
    return Math.min(COMIC_INSPECTOR_MAX_WIDTH, Math.max(COMIC_INSPECTOR_MIN_WIDTH, Math.round(raw)));
  } catch {
    return null;
  }
};

const revokeBlobObjectUrl = (url: string) => {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
};

const FALLBACK_PAGE_IMAGE_MAX_SIDE = 1600;
const FALLBACK_PAGE_IMAGE_MAX_BYTES = 1_500_000;

const readBlobAsDataUrl = (blob: Blob): Promise<string> => {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result || ''));
  reader.onerror = () => reject(new Error(t('读取图片文件失败')));
  reader.readAsDataURL(blob);
  return promise;
};

/** 游客/离线回退 dataUrl 前压缩整页底图：等比缩到最大边 1600 并转 JPEG，避免撑爆 D1 字符上限与 localStorage 配额。 */
const compressFallbackPageImageToDataUrl = async (blob: Blob): Promise<string> => {
  if (
    typeof document === 'undefined'
    || typeof Image === 'undefined'
    || typeof URL === 'undefined'
    || typeof URL.createObjectURL !== 'function'
  ) {
    return readBlobAsDataUrl(blob);
  }
  let sourceUrl = '';
  try {
    sourceUrl = URL.createObjectURL(blob);
    const img = new Image();
    const decoded = Promise.withResolvers<void>();
    img.onload = () => decoded.resolve();
    img.onerror = () => decoded.reject(new Error('图片解码失败'));
    img.src = sourceUrl;
    await decoded.promise;
    const naturalW = img.naturalWidth || 0;
    const naturalH = img.naturalHeight || 0;
    if (!naturalW || !naturalH) return await readBlobAsDataUrl(blob);

    const scale = Math.min(1, FALLBACK_PAGE_IMAGE_MAX_SIDE / Math.max(naturalW, naturalH));
    const width = Math.max(1, Math.round(naturalW * scale));
    const height = Math.max(1, Math.round(naturalH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return await readBlobAsDataUrl(blob);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // JPEG 无透明通道，先铺白底避免透明区域转黑
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    if (!dataUrl.startsWith('data:image/jpeg')) return await readBlobAsDataUrl(blob);
    if (Math.ceil((dataUrl.length * 3) / 4) > FALLBACK_PAGE_IMAGE_MAX_BYTES) {
      const compressed = canvas.toDataURL('image/jpeg', 0.72);
      if (compressed.startsWith('data:image/jpeg')) dataUrl = compressed;
    }
    return dataUrl;
  } catch {
    return readBlobAsDataUrl(blob);
  } finally {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
  }
};

/** 收集整页草稿引用的所有整页/分区/留底图 URL，用于精确回收不再使用的兜底 blob URL。 */
const collectComicPageImageUrls = (page: ComicPageDraft | undefined): Set<string> => {
  const urls = new Set<string>();
  const aiPage = page?.aiPage;
  if (!aiPage) return urls;
  if (aiPage.generatedPageImage?.url) urls.add(aiPage.generatedPageImage.url);
  if (aiPage.originalGeneratedPageImage?.url) urls.add(aiPage.originalGeneratedPageImage.url);
  for (const zoneImage of Object.values(aiPage.zoneImages || {})) {
    if (zoneImage?.url) urls.add(zoneImage.url);
  }
  return urls;
};

type ComicGeneratedPageImageSummary = {
  width: number;
  height: number;
  hasOriginal: boolean;
};

/** Agent 状态摘要：整页成图是否存在、真实宽高与是否保留首次原图（保留 panels.hasImage 兼容字段）。 */
const summarizeComicGeneratedPageImage = (page: ComicPageDraft): {
  hasGeneratedPageImage: boolean;
  generatedPageImage: ComicGeneratedPageImageSummary | null;
} => {
  const generated = page.aiPage?.generatedPageImage;
  if (!generated?.url) return { hasGeneratedPageImage: false, generatedPageImage: null };
  return {
    hasGeneratedPageImage: true,
    generatedPageImage: {
      width: generated.width || page.width,
      height: generated.height || page.height,
      hasOriginal: Boolean(page.aiPage?.originalGeneratedPageImage?.url),
    },
  };
};

export interface ComicStudioProps {
  chains: PromptChain[];
  notify: (message: string, type?: 'success' | 'error') => void;
  forceEmptySeed?: boolean;
  onForceEmptySeedChange?: (enabled: boolean) => void;
  generationStreamPreview?: boolean;
}

const defaultPanelSelection = (panels: ComicPageDraft['panels']): ComicSelection => (
  panels[0] ? { kind: 'panel', id: panels[0].id } : null
);

type TextPlacement = NonNullable<ComicBubbleCleanCanvasResult['textPlacement']>;
type PlacementEdit = {
  kind: 'bubble' | 'text';
  id: string;
  token: number;
  candidates?: string[];
};

interface ComicPageMutationSummary {
  bookId: string;
  pageId: string;
  pageNumber: number;
  pageCount: number;
  title: string;
}

const readActiveApiKey = (): string => {
  try {
    return (sessionStorage.getItem('nai_api_key') || localStorage.getItem('nai_api_key') || '').trim();
  } catch {
    return '';
  }
};

type ComicSeriesRunResult =
  | { status: 'saved'; saved: LocalGenItem }
  | { status: 'cancelled' }
  | { status: 'failed'; error?: string };

const describeStage = (session: GenerationSeriesSession | null): string => {
  if (!session) return '';
  if (session.state === 'waiting') return t('排队中…');
  if (session.state === 'preparing') return t('准备中…');
  if (session.state === 'saving') return t('保存中…');
  if (session.state === 'paused') return t('已暂停');
  if (session.state === 'awaiting_confirmation') return t('等待确认费用…');
  if (session.preview?.step !== undefined && session.steps > 0) {
    return `${t('采样')} ${session.preview.step}/${session.steps}`;
  }
  return t('生成中…');
};

export const ComicStudio: React.FC<ComicStudioProps> = ({
  chains,
  notify,
  forceEmptySeed = false,
  onForceEmptySeedChange,
  generationStreamPreview = true,
}) => {
  useLanguage();
  const confirmAction = useConfirmDialog();
  const novelaiSubscription = useNovelaiUsage();
  const channelMode = useNaiChannelMode();

  const [draft, setDraft] = useState<ComicPageDraft>(() => loadComicDraft());
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const syncActiveDraftTitle = useCallback((pages: ComicPageDraft[]) => {
    const current = draftRef.current;
    const matched = pages.find(page => page.id === current.id);
    if (!matched || matched.title === current.title) return;
    // 仅把仍是默认「第 N 页」的标题同步为页序结果，不改写用户自定义标题
    if (!isDefaultComicPageTitle(current.title)) return;
    const next = { ...current, title: matched.title };
    draftRef.current = next;
    setDraft(next);
  }, []);
  const [books, setBooks] = useState<ComicBook[]>(() => {
    const cached = readLocalBookshelfCache();
    if (cached.length > 0) return cached.map(syncBookDefaultPageTitles);
    return [createComicBook(DEFAULT_COMIC_BOOK_TITLE, [draft], {
      id: DEFAULT_COMIC_BOOK_ID,
      description: '默认随手创作与单页草稿合集',
    })];
  });
  const [activeBookId, setActiveBookId] = useState<string>(() => {
    const pointer = readActiveBookPointer();
    const cached = readLocalBookshelfCache();
    if (pointer.bookId && cached.some(b => b.id === pointer.bookId)) return pointer.bookId;
    return cached[0]?.id || DEFAULT_COMIC_BOOK_ID;
  });
  const [bookshelfOpen, setBookshelfOpen] = useState(false);
  const [bookSpecModal, setBookSpecModal] = useState<{ mode: 'create' | 'edit'; bookId?: string } | null>(null);
  const [bookshelfSynced, setBookshelfSynced] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [zipProgressText, setZipProgressText] = useState('');
  const [bookConflict, setBookConflict] = useState<(ComicBookConflictInfo & { bookId: string }) | null>(null);
  const [conflictDialogOpen, setConflictDialogOpen] = useState(false);
  const [resolvingConflict, setResolvingConflict] = useState(false);
  const [savingNow, setSavingNow] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const savingNowRef = useRef(false);
  const savedFlashTimerRef = useRef<number | null>(null);
  const dirtyBeforeServerLoadRef = useRef(false);
  const hasUnsavedEditsRef = useRef(false);
  const syncedRevisionRef = useRef<number | undefined>((() => {
    const pointer = readActiveBookPointer();
    const cached = readLocalBookshelfCache();
    const initialBook = (pointer.bookId && cached.find(b => b.id === pointer.bookId)) || cached[0];
    return typeof initialBook?.revision === 'number' ? initialBook.revision : undefined;
  })());
  const skipNextAutosaveRef = useRef(false);
  const pendingSaveTimerRef = useRef<number | null>(null);
  const editSequenceRef = useRef(0);
  const bookMutationSeqRef = useRef<Map<string, number>>(new Map());
  const deletedBookIdsRef = useRef<Set<string>>(new Set());
  const booksRef = useRef(books);
  booksRef.current = books;
  const activeBookIdRef = useRef(activeBookId);
  activeBookIdRef.current = activeBookId;
  const bumpBookMutation = useCallback((bookId: string): number => {
    const next = (bookMutationSeqRef.current.get(bookId) ?? 0) + 1;
    bookMutationSeqRef.current.set(bookId, next);
    return next;
  }, []);
  const syncActivePageInBooks = useCallback((page: ComicPageDraft) => {
    const activeId = activeBookIdRef.current;
    const prev = booksRef.current;
    let changed = false;
    const next = prev.map(book => {
      if (book.id !== activeId) return book;
      const hasPage = book.pages.some(p => p.id === page.id);
      if (!hasPage) return book;
      changed = true;
      return { ...book, pages: book.pages.map(p => (p.id === page.id ? page : p)) };
    });
    if (!changed) return;
    booksRef.current = next;
    setBooks(next);
  }, []);
  const undoStackRef = useRef<ComicPageDraft[]>([]);
  const redoStackRef = useRef<ComicPageDraft[]>([]);
  const dragBaselineDraftRef = useRef<ComicPageDraft | null>(null);
  useEffect(() => {
    // 仅挂载时校正本地草稿遗留的默认页码标题；后续页操作与加载流程各自同步
    syncActiveDraftTitle(booksRef.current.flatMap(book => book.pages));
  }, [syncActiveDraftTitle]);
  const bookConflictRef = useRef(bookConflict);
  bookConflictRef.current = bookConflict;

  useEffect(() => {
    if (bookConflict?.bookId === activeBookId) setConflictDialogOpen(true);
  }, [bookConflict, activeBookId]);

  const [undoStack, setUndoStack] = useState<ComicPageDraft[]>([]);
  const [redoStack, setRedoStack] = useState<ComicPageDraft[]>([]);
  const [activeTool, setActiveTool] = useState<ComicTool>('select');
  useEffect(() => {
    if (draft.dialogueMode === 'ai-bubble' && activeTool === 'bubble') setActiveTool('select');
  }, [draft.dialogueMode, activeTool]);
  const [drawPanelAsOverlay, setDrawPanelAsOverlay] = useState(false);
  const [comicPrefs, setComicPrefs] = useState<ComicStudioPreferences>(() => loadComicPreferences());
  const [hiddenIds, setHiddenIds] = useState(() => new Set<string>());
  useEffect(() => { setHiddenIds(new Set()); }, [draft.id]);
  const [lastRedraw, setLastRedraw] = useState<{
    pageId: string; panelId: string; after: string;
    before: Pick<ComicPageDraft['aiPage'], 'generatedPageImage' | 'originalGeneratedPageImage' | 'zoneImages'>;
  }>();
  const [comparing, setComparing] = useState(false);
  const recent = lastRedraw && lastRedraw.pageId === draft.id
    && lastRedraw.after === draft.aiPage.generatedPageImage?.url
    && draft.panels.some(panel => panel.id === lastRedraw.panelId) ? lastRedraw : undefined;
  useEffect(() => {
    if (!recent) { setLastRedraw(undefined); setComparing(false); }
  }, [recent]);
  useEffect(() => {
    if (!comparing) return;
    const stop = () => setComparing(false);
    window.addEventListener('blur', stop);
    return () => window.removeEventListener('blur', stop);
  }, [comparing]);
  const canvasDraft = useMemo(() => {
    if (!hiddenIds.size && !(comparing && recent)) return draft;
    return { ...draft, aiPage: {
      ...draft.aiPage, ...(comparing && recent ? recent.before : {}),
      breakoutLayers: draft.aiPage.breakoutLayers?.filter(layer => !hiddenIds.has(layer.id)),
    } };
  }, [draft, hiddenIds, comparing, recent]);
  const [generationPreview, setGenerationPreview] = useState<ComicActionPreview | null>(null);
  const explicitPanelSelection = useRef<ComicSelection>(null);
  const [selection, setSelection] = useState<ComicSelection>(() => defaultPanelSelection(draft.panels));
  const [inspectorTab, setInspectorTab] = useState<ComicInspectorTab>(() => (
    draft.globalBasePrompt.trim() ? 'panel' : 'style'
  ));
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [inspectorWidth, setInspectorWidth] = useState<number | null>(() => readStoredInspectorWidth());
  const [inspectorResizing, setInspectorResizing] = useState(false);
  const inspectorPaneRef = useRef<HTMLDivElement>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(() => (
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  ));
  const [viewportWidth, setViewportWidth] = useState(() => (
    typeof window !== 'undefined' ? window.innerWidth : 1280
  ));
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => {
      setViewportWidth(window.innerWidth);
      setIsMobileViewport(window.innerWidth < 768);
      if (window.innerWidth >= 768) setMobileInspectorOpen(false);
    };
    sync();
    const mq = window.matchMedia?.('(min-width: 768px)');
    mq?.addEventListener?.('change', sync);
    window.addEventListener('resize', sync);
    return () => {
      mq?.removeEventListener?.('change', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);
  const defaultInspectorWidth = viewportWidth >= 1536 ? 400 : viewportWidth >= 1024 ? 360 : 340;
  const effectiveInspectorWidth = inspectorWidth ?? defaultInspectorWidth;
  const [zoom, setZoom] = useState(0.62);
  const [exporting, setExporting] = useState(false);
  const [customTemplates, setCustomTemplates] = useState<ComicCustomTemplate[]>(() => loadCustomComicTemplates());
  const latestCustomTemplatesRef = useRef<ComicCustomTemplate[]>(customTemplates);
  latestCustomTemplatesRef.current = customTemplates;
  const [templatePrefs, setTemplatePrefs] = useState<ComicTemplateLibraryPrefs>(() => loadComicTemplateLibraryPrefs());
  const latestTemplatePrefsRef = useRef<ComicTemplateLibraryPrefs>(templatePrefs);
  latestTemplatePrefsRef.current = templatePrefs;
  const [templateScope, setTemplateScope] = useState<ComicTemplateScope>('full');
  const [templateManagerOpen, setTemplateManagerOpen] = useState(false);
  const isSpreadPaper = draft.paperPresetId === 'manga-spread';
  const templateLibrarySyncedRef = useRef(false);

  // 挂载时静默合并远端模板库；失败不打扰当前创作
  useEffect(() => {
    if (templateLibrarySyncedRef.current) return;
    templateLibrarySyncedRef.current = true;
    void syncComicTemplateLibraryFromServer().then(snapshot => {
      if (!snapshot) return;
      latestCustomTemplatesRef.current = snapshot.customTemplates;
      latestTemplatePrefsRef.current = snapshot.prefs;
      setCustomTemplates(snapshot.customTemplates);
      setTemplatePrefs(snapshot.prefs);
    });
  }, []);

  useEffect(() => {
    if (!isSpreadPaper) setTemplateScope('full');
  }, [isSpreadPaper]);

  // 涂抹遮字画笔（默认纯白 20px）与气泡默认参数
  const [brushColor, setBrushColor] = useState('#ffffff');
  const [brushSize, setBrushSize] = useState(20);
  const brushOpacity = 1;
  const [autoAddTextAfterClean, setAutoAddTextAfterClean] = useState(true);
  const [inlineEditRequest, setInlineEditRequest] = useState<PlacementEdit | null>(null);
  const placementRef = useRef<{ edit: PlacementEdit; page: ComicPageDraft } | null>(null);
  const placementSequence = useRef(0);
  const textLookup = useRef(0);
  useEffect(() => {
    // 异步查找空泡时改换工具、页面或底图，放弃已过期的点击。
    return () => { textLookup.current += 1; };
  }, [activeTool, draft.id, draft.aiPage.generatedPageImage?.url]);
  const [cleaningInProgress, setCleaningInProgress] = useState(false);
  const cleaningInFlightRef = useRef(false);
  const [lamaStatus, setLamaStatus] = useState<ComicInpaintModelStatus | null>(null);
  const lamaPolling = lamaStatus?.stage === 'downloading' || lamaStatus?.stage === 'verifying';

  // 进入清洗/智能消入口时主动查询 LaMa 模型状态；下载/校验中每 1s 轮询直到结束、暂停或报错
  useEffect(() => {
    if (inspectorTab !== 'layers' && activeTool !== 'lama-erase') return;
    let cancelled = false;
    void getComicInpaintStatus().then(status => {
      if (!cancelled) setLamaStatus(status);
    }).catch(() => { /* 状态查询失败保留现有状态 */ });
    return () => {
      cancelled = true;
    };
  }, [activeTool, inspectorTab]);

  useEffect(() => {
    if (!lamaPolling) return;
    let cancelled = false;
    let consecutiveFailures = 0;
    const timer = window.setInterval(() => {
      const recordFailure = () => {
        consecutiveFailures += 1;
        if (consecutiveFailures >= 3) window.clearInterval(timer);
      };
      void getComicInpaintStatus().then(status => {
        if (cancelled) return;
        if (!status.available) {
          recordFailure();
          if (consecutiveFailures >= 3) setLamaStatus(status);
          return;
        }
        consecutiveFailures = 0;
        setLamaStatus(status);
      }).catch(() => {
        if (!cancelled) recordFailure();
      });
    }, 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [lamaPolling]);

  const handleStartLamaDownload = useCallback(async () => {
    try {
      setLamaStatus(await startComicInpaintDownload());
    } catch (error) {
      notify(error instanceof Error ? error.message : t('启动 LaMa 模型下载失败'), 'error');
    }
  }, [notify]);

  const handlePauseLamaDownload = useCallback(async () => {
    try {
      setLamaStatus(await pauseComicInpaintDownload());
    } catch (error) {
      notify(error instanceof Error ? error.message : t('暂停 LaMa 模型下载失败'), 'error');
    }
  }, [notify]);

  const handleDeleteLamaModel = useCallback(async () => {
    const ok = await confirmAction({
      title: t('删除 LaMa 智能消除模型？'),
      message: t('将释放约 208 MB 本地存储空间，下次使用智能消需重新下载。'),
      confirmLabel: t('确认删除'),
    });
    if (!ok) return;
    try {
      setLamaStatus(await deleteComicInpaintModel());
      notify(t('已删除 LaMa 智能消除模型'), 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : t('删除 LaMa 智能消除模型失败'), 'error');
    }
  }, [confirmAction, notify]);
  const [defaultBubbleShape] = useState<ComicBubbleShape>('soft');
  const [defaultBubbleWritingMode, setDefaultBubbleWritingMode] = useState<'horizontal' | 'vertical'>(() => loadComicPreferences().defaultBubbleWritingMode);
  const [defaultFontId, setDefaultFontId] = useState<string | null>(() => loadDefaultComicFontId());
  const [fontCatalog, setFontCatalog] = useState<ComicFontCatalogState>({
    fonts: FALLBACK_BUILTIN_FONTS,
    customFonts: [],
    serverReachable: false,
  });
  const [downloadingFontId, setDownloadingFontId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchComicFontsStatus().then(state => {
      if (!cancelled) setFontCatalog(state);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    // AI 出气泡模式下历史手工气泡整体忽略，清除其选中态避免残留编辑入口
    if (draft.dialogueMode === 'ai-bubble' && selection?.kind === 'bubble') setSelection(null);
    // 撤销创建或分配后，画布上不可见的前景不能继续响应删除快捷键。
    if (selection?.kind === 'breakout') {
      const layer = draft.aiPage.breakoutLayers?.find(item => item.id === selection.id);
      if (!layer || !draft.panels.some(panel => panel.id === layer.homePanelId)) setSelection(null);
    }
  }, [draft.dialogueMode, draft.aiPage.breakoutLayers, draft.panels, selection]);

  const handleSelectWithTab = useCallback((next: ComicSelection) => {
    // 首格的默认选中只负责显示属性，不能把助手的整页建议变成单格建议。
    explicitPanelSelection.current = next?.kind === 'panel' || next?.kind === 'panel-anchor' ? next : null;
    setSelection(next);
    if (!next) return;
    if (next.kind === 'panel' || next.kind === 'panel-anchor' || next.kind === 'breakout') {
      if (next.kind === 'breakout') setActiveTool('select');
      setInspectorTab('panel');
    } else if (next.kind === 'bubble' || next.kind === 'text') {
      setInspectorTab('layers');
    }
  }, []);

  // 整页、单格和透明前景共用同一个生成会话。
  const [generatingMode, setGeneratingMode] = useState<'page' | 'panel' | 'breakout' | null>(null);
  const [breakoutTarget, setBreakoutTarget] = useState<{
    pageId: string;
    panelId: string;
    layer?: ComicBreakoutLayer;
    sourceAnchor?: ComicAnchor;
  } | null>(null);
  const [generatingPanelId, setGeneratingPanelId] = useState<string | null>(null);
  const [zoneProgressPrefix, setZoneProgressPrefix] = useState('');
  const [insertPageBookId, setInsertPageBookId] = useState<string | null>(null);
  const cancelRequestedRef = useRef(false);
  const activeSessionRef = useRef<GenerationSeriesSession | null>(null);
  const generationInFlightRef = useRef(false);
  const generationRequestPromisesRef = useRef<Map<string, Promise<ComicAgentGeneratePageResult>>>(new Map());
  const fallbackBlobUrlsRef = useRef<Set<string>>(new Set());
  const [, setSessionTick] = useState(0);

  useEffect(() => () => {
    for (const url of fallbackBlobUrlsRef.current) revokeBlobObjectUrl(url);
    fallbackBlobUrlsRef.current.clear();
  }, []);

  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const comicAgentScopeRef = useRef<HTMLDivElement | null>(null);

  // 启动时从 D1 书架同步作品与页序（离线或未重启后端时优雅保留本地缓存）
  useEffect(() => {
    let cancelled = false;
    void comicBookshelfService.loadBooks().then(({ books: loaded, syncedToServer }) => {
      if (cancelled || !loaded.length) return;
      setBookshelfSynced(syncedToServer);
      if (dirtyBeforeServerLoadRef.current) return;
      const normalizedBooks = loaded.map(syncBookDefaultPageTitles);
      setBooks(normalizedBooks);
      const pointer = readActiveBookPointer();
      const targetBook = normalizedBooks.find(b => b.id === pointer.bookId) || normalizedBooks[0];
      const targetPage = targetBook.pages.find(p => p.id === pointer.pageId) || targetBook.pages[0];
      syncedRevisionRef.current = typeof targetBook.revision === 'number' ? targetBook.revision : undefined;
      hasUnsavedEditsRef.current = false;
      skipNextAutosaveRef.current = true;
      setActiveBookId(targetBook.id);
      if (targetPage) {
        draftRef.current = targetPage;
        setDraft(targetPage);
        setSelection(defaultPanelSelection(targetPage.panels));
      }
    });
    return () => { cancelled = true; };
  }, []);

  // 执行当前作品落盘（带上乐观锁版本，遇冲突暂停自动保存并提示三选一恢复）
  const flushBookSave = useCallback(async (
    bookOverride?: ComicBook,
    saveOptions?: ComicBookSaveOptions,
  ) => {
    const currentDraft = draftRef.current;
    const targetBookId = bookOverride?.id || activeBookIdRef.current;
    const seqAtStart = editSequenceRef.current;
    let updatedBook: ComicBook | null = bookOverride || null;
    if (!updatedBook) {
      const existing = booksRef.current.find(b => b.id === targetBookId);
      if (!existing) return;
      const idx = existing.pages.findIndex(p => p.id === currentDraft.id);
      const nextPages = idx >= 0
        ? existing.pages.map((p, i) => (i === idx ? currentDraft : p))
        : [...existing.pages, currentDraft];
      updatedBook = { ...existing, pages: nextPages, updatedAt: Date.now() };
    }
    if (targetBookId === activeBookIdRef.current) {
      saveComicDraft(currentDraft);
      writeActiveBookPointer(targetBookId, currentDraft.id);
    }
    const mergedBooks = upsertBookInLocalCache(updatedBook);
    const optimisticBooks = mergedBooks.length > 0
      ? mergedBooks
      : booksRef.current.map(b => (b.id === updatedBook!.id ? updatedBook! : b));
    booksRef.current = optimisticBooks;
    setBooks(optimisticBooks);

    const bookSeqAtStart = bookMutationSeqRef.current.get(targetBookId) ?? 0;
    const opts: ComicBookSaveOptions = saveOptions || (
      targetBookId === activeBookIdRef.current && typeof syncedRevisionRef.current === 'number'
        ? { expectedRevision: syncedRevisionRef.current }
        : {}
    );
    const res = await comicBookshelfService.saveBook(updatedBook, opts);
    if (res.syncedToServer) {
      if (deletedBookIdsRef.current.has(res.book.id)) return res;
      setBookshelfSynced(true);
      const isActiveBook = targetBookId === activeBookIdRef.current;
      const isFresh = editSequenceRef.current === seqAtStart
        && (bookMutationSeqRef.current.get(res.book.id) ?? 0) === bookSeqAtStart;
      if (isActiveBook) {
        if (typeof res.book.revision === 'number') {
          syncedRevisionRef.current = typeof syncedRevisionRef.current === 'number'
            ? Math.max(syncedRevisionRef.current, res.book.revision)
            : res.book.revision;
        }
        if (isFresh) {
          hasUnsavedEditsRef.current = false;
        }
        if (bookConflictRef.current?.bookId === targetBookId) {
          setBookConflict(null);
        }
      }
      const prevBooks = booksRef.current;
      const exists = prevBooks.some(b => b.id === res.book.id);
      const nextBooks = !exists
        ? [res.book, ...prevBooks]
        : prevBooks.map(b => {
          if (b.id !== res.book.id) return b;
          if (!isFresh) {
            const nextRev = typeof res.book.revision === 'number'
              ? Math.max(b.revision ?? 0, res.book.revision)
              : b.revision;
            return { ...b, revision: nextRev };
          }
          return res.book;
        });
      booksRef.current = nextBooks;
      setBooks(nextBooks);
      return res;
    }
    if (res.conflict?.code === 'revision_conflict') {
      if (targetBookId === activeBookIdRef.current) {
        setBookConflict({ ...res.conflict, bookId: targetBookId });
      }
      return res;
    }
    if (res.error) notify(res.error, 'error');
    return res;
  }, [notify]);

  const flashSaved = useCallback(() => {
    setSavedFlash(true);
    if (savedFlashTimerRef.current !== null) window.clearTimeout(savedFlashTimerRef.current);
    savedFlashTimerRef.current = window.setTimeout(() => {
      savedFlashTimerRef.current = null;
      setSavedFlash(false);
    }, 2200);
  }, []);

  useEffect(() => () => {
    if (savedFlashTimerRef.current !== null) window.clearTimeout(savedFlashTimerRef.current);
  }, []);

  /** 手动立即保存当前页（顶栏保存按钮与 Ctrl/Cmd+S），冲突时重新打开冲突处理弹窗。 */
  const handleSaveNow = useCallback(async () => {
    if (savingNowRef.current) return;
    if (bookConflictRef.current?.bookId === activeBookIdRef.current) {
      setConflictDialogOpen(true);
      return;
    }
    if (pendingSaveTimerRef.current !== null) {
      window.clearTimeout(pendingSaveTimerRef.current);
      pendingSaveTimerRef.current = null;
    }
    savingNowRef.current = true;
    setSavingNow(true);
    setSavedFlash(false);
    try {
      const res = await flushBookSave();
      if (res && !res.conflict && !res.error) {
        flashSaved();
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('保存失败'), 'error');
    } finally {
      savingNowRef.current = false;
      setSavingNow(false);
    }
  }, [flashSaved, flushBookSave, notify]);

  // 跨标签页 / 多窗口同机实时同步与冲突检测
  useEffect(() => {
    const unsubscribe = subscribeComicCrossTabEvents(event => {
      if (event.type === 'templates-changed') {
        const nextTemplates = loadCustomComicTemplates();
        const nextPrefs = loadComicTemplateLibraryPrefs();
        latestCustomTemplatesRef.current = nextTemplates;
        latestTemplatePrefsRef.current = nextPrefs;
        setCustomTemplates(nextTemplates);
        setTemplatePrefs(nextPrefs);
        return;
      }
      if (event.type === 'book-saved' && event.bookId === activeBookIdRef.current) {
        void comicBookshelfService.loadBooks().then(({ books: loaded, syncedToServer }) => {
          if (syncedToServer) setBookshelfSynced(true);
          const sourceBooks = (loaded.length > 0 ? loaded : readLocalBookshelfCache()).map(syncBookDefaultPageTitles);
          const latestBook = sourceBooks.find(b => b.id === event.bookId);
          if (!hasUnsavedEditsRef.current && latestBook) {
            setBooks(sourceBooks);
            syncedRevisionRef.current = typeof latestBook.revision === 'number' ? latestBook.revision : syncedRevisionRef.current;
            skipNextAutosaveRef.current = true;
            const nextPage = latestBook.pages.find(p => p.id === draftRef.current.id) || latestBook.pages[0];
            if (nextPage) {
              draftRef.current = nextPage;
              setDraft(nextPage);
              saveComicDraft(nextPage);
              writeActiveBookPointer(latestBook.id, nextPage.id);
            }
            setBookConflict(null);
            notify(t('已在另一标签页同步最新改动'));
          } else {
            setBookConflict({
              bookId: event.bookId,
              code: 'revision_conflict',
              latestBook,
              currentRevision: typeof latestBook?.revision === 'number' ? latestBook.revision : event.revision,
              message: t('该作品已在其他标签页或窗口更新'),
            });
          }
        });
        return;
      }

      // 其他作品变更或删除：静默刷新书架列表
      if (event.type === 'book-saved' || event.type === 'book-deleted') {
        void comicBookshelfService.loadBooks().then(({ books: loaded, syncedToServer }) => {
          if (syncedToServer) setBookshelfSynced(true);
          if (loaded.length === 0) return;
          setBooks(loaded.map(syncBookDefaultPageTitles));
          if (event.type === 'book-deleted' && event.bookId === activeBookIdRef.current && !hasUnsavedEditsRef.current) {
            const fallbackBook = loaded[0];
            const fallbackPage = fallbackBook?.pages[0];
            if (fallbackBook && fallbackPage) {
              syncedRevisionRef.current = typeof fallbackBook.revision === 'number' ? fallbackBook.revision : undefined;
              skipNextAutosaveRef.current = true;
              setActiveBookId(fallbackBook.id);
              draftRef.current = fallbackPage;
              setDraft(fallbackPage);
              writeActiveBookPointer(fallbackBook.id, fallbackPage.id);
            }
          }
        });
      }
    });
    return unsubscribe;
  }, [notify]);

  // 页面隐藏或关闭前尽量刷写未落盘防抖改动（存在冲突时不强行覆盖）
  useEffect(() => {
    const flushIfPending = () => {
      if (pendingSaveTimerRef.current !== null) {
        window.clearTimeout(pendingSaveTimerRef.current);
        pendingSaveTimerRef.current = null;
      }
      if (!hasUnsavedEditsRef.current || bookConflictRef.current) return;
      void flushBookSave();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushIfPending();
    };
    window.addEventListener('pagehide', flushIfPending);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushIfPending);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [flushBookSave]);

  // 跨重启自动留稿 + 同步当前页回写所属 D1 书架作品（防抖 600ms，与实验室草稿完全隔离；遇冲突暂停自动保存）
  useEffect(() => {
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }
    if (bookConflict?.bookId === activeBookId) {
      saveComicDraft(draft);
      return;
    }
    const timer = window.setTimeout(() => {
      pendingSaveTimerRef.current = null;
      if (!hasUnsavedEditsRef.current) {
        saveComicDraft(draft);
        writeActiveBookPointer(activeBookId, draft.id);
        return;
      }
      void flushBookSave();
    }, 600);
    pendingSaveTimerRef.current = timer;
    return () => {
      window.clearTimeout(timer);
      if (pendingSaveTimerRef.current === timer) pendingSaveTimerRef.current = null;
    };
  }, [draft, activeBookId, bookConflict, flushBookSave]);

  // 订阅后台生成进度与流式预览帧
  useEffect(() => subscribeGenerationSeries(() => {
    setSessionTick(tick => tick + 1);
  }), []);

  const userZoomedManuallyRef = useRef(false);

  // 自动计算更舒展的画布初始缩放：桌面底栏已并入顶栏（纵向扣 56），手机保留底部工具坞（纵向扣 80）
  const fitCanvasToViewport = useCallback((targetW = draft.width, targetH = draft.height) => {
    const host = canvasWrapRef.current;
    if (!host) return;
    const availW = Math.max(240, host.clientWidth - 48);
    const mobileDockInset = typeof window !== 'undefined' && window.innerWidth < 768;
    const availH = Math.max(240, host.clientHeight - (mobileDockInset ? 80 : 56));
    const ratio = Math.min(availW / targetW, availH / targetH, 1.25);
    setZoom(Math.max(0.25, Math.round(ratio * 100) / 100));
  }, [draft.width, draft.height]);

  const handleManualZoomChange = useCallback((nextZoom: number) => {
    userZoomedManuallyRef.current = true;
    setZoom(nextZoom);
  }, []);

  const handleZoomFit = useCallback(() => {
    userZoomedManuallyRef.current = false;
    fitCanvasToViewport();
  }, [fitCanvasToViewport]);

  useEffect(() => {
    if (userZoomedManuallyRef.current) return;
    const frame = window.requestAnimationFrame(() => fitCanvasToViewport());
    return () => window.cancelAnimationFrame(frame);
  }, [fitCanvasToViewport]);

  useEffect(() => {
    const host = canvasWrapRef.current;
    if (!host || typeof ResizeObserver === 'undefined') return;
    let rafId: number | null = null;
    const observer = new ResizeObserver(() => {
      if (userZoomedManuallyRef.current) return;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        if (!userZoomedManuallyRef.current) fitCanvasToViewport();
      });
    });
    observer.observe(host);
    return () => {
      observer.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [fitCanvasToViewport]);

  const applyDraftChange = useCallback((
    updater: (current: ComicPageDraft) => ComicPageDraft,
    commit = true,
    mergePlacement?: ComicPageDraft,
  ) => {
    dirtyBeforeServerLoadRef.current = true;
    hasUnsavedEditsRef.current = true;
    editSequenceRef.current += 1;
    bumpBookMutation(activeBookIdRef.current);
    const current = draftRef.current;
    const rawNext = updater(current);
    if (rawNext === current) return;
    const next = syncComicLayerStack(rawNext);
    // 同步最新草稿：同一手势内连续 applyDraftChange 后立刻读 draftRef 不会滞后
    draftRef.current = next;
    latestComicDraftRef.current = next;
    if (commit) {
      // 只合并紧邻放置或洗白的第一次录入。期间发生过其他编辑时独立记一次撤销。
      const nextUndo = current === mergePlacement && undoStackRef.current.length
        ? undoStackRef.current
        : [...undoStackRef.current.slice(-(MAX_UNDO_STACK - 1)), current];
      undoStackRef.current = nextUndo;
      redoStackRef.current = [];
      setUndoStack(nextUndo);
      setRedoStack([]);
      syncActivePageInBooks(next);
    }
    setDraft(next);
  }, [bumpBookMutation, syncActivePageInBooks]);

  const trackFallbackBlobUrl = useCallback((url: string) => {
    if (url.startsWith('blob:')) fallbackBlobUrlsRef.current.add(url);
    return url;
  }, []);

  // 仅在旧图被替换且不再被任何字段引用时回收兜底 blob URL，避免撤销/留底图被误回收
  const revokeRemovedFallbackUrls = useCallback((prevPage: ComicPageDraft | undefined, nextPage: ComicPageDraft | undefined) => {
    const keep = collectComicPageImageUrls(nextPage);
    // prevPage 即将入撤销栈；撤销/重做栈内仍可回退到的历史快照同样不能提前回收
    for (const snapshot of [prevPage, ...undoStackRef.current, ...redoStackRef.current]) {
      for (const url of collectComicPageImageUrls(snapshot)) keep.add(url);
    }
    for (const url of collectComicPageImageUrls(prevPage)) {
      if (keep.has(url) || !fallbackBlobUrlsRef.current.has(url)) continue;
      fallbackBlobUrlsRef.current.delete(url);
      revokeBlobObjectUrl(url);
    }
  }, []);

  // 生成结果写回：仍在原页时走正常草稿更新；已切走时只精准回写书架中原页，绝不污染当前页
  const commitPageUpdate = useCallback((
    originPageId: string,
    updater: (page: ComicPageDraft) => ComicPageDraft,
    commit = true,
  ) => {
    if (draftRef.current.id === originPageId) {
      applyDraftChange(updater, commit);
      return;
    }
    const changedBooks: ComicBook[] = [];
    const nextBooks = booksRef.current.map(book => {
      const pageIndex = book.pages.findIndex(item => item.id === originPageId);
      if (pageIndex < 0) return book;
      const currentPage = book.pages[pageIndex];
      const nextPage = updater(currentPage);
      if (nextPage === currentPage) return book;
      const patchedBook: ComicBook = {
        ...book,
        updatedAt: Date.now(),
        pages: book.pages.map((item, index) => (index === pageIndex ? nextPage : item)),
      };
      changedBooks.push(patchedBook);
      return patchedBook;
    });
    if (changedBooks.length === 0) return;
    booksRef.current = nextBooks;
    setBooks(nextBooks);
    writeLocalBookshelfCache(nextBooks);
    for (const changedBook of changedBooks) {
      const seqAtStart = bumpBookMutation(changedBook.id);
      void comicBookshelfService.saveBook(changedBook).then(res => {
        if (!res.syncedToServer || deletedBookIdsRef.current.has(res.book.id)) return;
        setBookshelfSynced(true);
        const isFresh = (bookMutationSeqRef.current.get(res.book.id) ?? 0) === seqAtStart;
        const nextBooks = booksRef.current.map(book => {
          if (book.id !== res.book.id) return book;
          if (!isFresh) {
            const nextRev = typeof res.book.revision === 'number'
              ? Math.max(book.revision ?? 0, res.book.revision)
              : book.revision;
            return { ...book, revision: nextRev };
          }
          return res.book;
        });
        booksRef.current = nextBooks;
        setBooks(nextBooks);
      }).catch(() => { /* 兜底落盘失败不阻塞生成收尾 */ });
    }
  }, [applyDraftChange, bumpBookMutation]);

  // 拖拽前基线 → 松手后最终草稿原子提交为单条撤销记录，副作用与 applyDraftChange 对齐
  const commitBaselineEdit = useCallback((
    baseline: ComicPageDraft | null,
    nextDraft: ComicPageDraft,
    hasSameState: (a: ComicPageDraft, b: ComicPageDraft) => boolean = hasSameDraftPanelGeometry,
  ) => {
    if (!baseline) {
      applyDraftChange(current => (hasSameState(current, nextDraft) ? current : nextDraft), true);
      return;
    }
    if (hasSameState(baseline, nextDraft)) return;
    const current = draftRef.current;
    const synced = nextDraft === current ? current : syncComicLayerStack(nextDraft);
    dirtyBeforeServerLoadRef.current = true;
    hasUnsavedEditsRef.current = true;
    editSequenceRef.current += 1;
    bumpBookMutation(activeBookIdRef.current);
    const nextUndo = [...undoStackRef.current.slice(-(MAX_UNDO_STACK - 1)), baseline];
    undoStackRef.current = nextUndo;
    redoStackRef.current = [];
    draftRef.current = synced;
    latestComicDraftRef.current = synced;
    setUndoStack(nextUndo);
    setRedoStack([]);
    syncActivePageInBooks(synced);
    setDraft(synced);
  }, [applyDraftChange, bumpBookMutation, syncActivePageInBooks]);

  const handleBeginPanelDrag = useCallback(() => {
    dragBaselineDraftRef.current = draftRef.current;
  }, []);

  // 滑块微调基线：拖动中实时预览，松手时将「拖动前 → 最终值」合并为单条撤销记录
  const styleBaselineDraftRef = useRef<ComicPageDraft | null>(null);
  const handleBeginPanelSliderEdit = useCallback(() => {
    if (!styleBaselineDraftRef.current) styleBaselineDraftRef.current = draftRef.current;
  }, []);
  const handleCommitPanelSliderEdit = useCallback(() => {
    const baseline = styleBaselineDraftRef.current;
    styleBaselineDraftRef.current = null;
    if (!baseline) return;
    commitBaselineEdit(baseline, draftRef.current);
  }, [commitBaselineEdit]);

  const handleUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (!stack.length) return;
    hasUnsavedEditsRef.current = true;
    editSequenceRef.current += 1;
    bumpBookMutation(activeBookIdRef.current);
    const previous = stack[stack.length - 1];
    const current = draftRef.current;
    const nextUndo = stack.slice(0, -1);
    const nextRedo = [...redoStackRef.current.slice(-(MAX_UNDO_STACK - 1)), current];
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    draftRef.current = previous;
    latestComicDraftRef.current = previous;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    setDraft(previous);
    syncActivePageInBooks(previous);
  }, [bumpBookMutation, syncActivePageInBooks]);

  const handleRedo = useCallback(() => {
    const stack = redoStackRef.current;
    if (!stack.length) return;
    hasUnsavedEditsRef.current = true;
    editSequenceRef.current += 1;
    bumpBookMutation(activeBookIdRef.current);
    const next = stack[stack.length - 1];
    const current = draftRef.current;
    const nextRedo = stack.slice(0, -1);
    const nextUndo = [...undoStackRef.current.slice(-(MAX_UNDO_STACK - 1)), current];
    redoStackRef.current = nextRedo;
    undoStackRef.current = nextUndo;
    draftRef.current = next;
    latestComicDraftRef.current = next;
    setRedoStack(nextRedo);
    setUndoStack(nextUndo);
    setDraft(next);
    syncActivePageInBooks(next);
  }, [bumpBookMutation, syncActivePageInBooks]);

  const handleDeletePanel = useCallback((panelId: string) => {
    applyDraftChange(current => ({
      ...current,
      panels: current.panels.filter(p => p.id !== panelId),
    }), true);
    setSelection(cur => {
      const removedCurrent = (cur?.kind === 'panel' && cur.id === panelId)
        || (cur?.kind === 'panel-anchor' && cur.panelId === panelId);
      return !cur || removedCurrent ? defaultPanelSelection(draftRef.current.panels) : cur;
    });
  }, [applyDraftChange]);

  const handleSetPanelBleed = useCallback((id: string, side: ComicSide, enabled: boolean) => {
    const page = draftRef.current;
    const panel = page.panels.find(item => item.id === id);
    if (!panel || panel.locked || page.aiPage.layoutLockMode === 'txt2img') return;
    const next = setPanelBleed(panel, side, enabled, page);
    if (next === panel) {
      notify(t('当前格形无法调整这条边'), 'error');
      return;
    }
    applyDraftChange(cur => ({ ...cur, panels: cur.panels.map(item => item.id === id ? next : item) }));
  }, [applyDraftChange, notify]);

  const handleChangeBreakout = useCallback((next: ComicBreakoutLayer) => {
    applyDraftChange(page => {
      const layers = page.aiPage.breakoutLayers;
      if (!layers?.some(item => item.id === next.id)) return page;
      return { ...page, aiPage: { ...page.aiPage, breakoutLayers: layers.map(item => item.id === next.id ? next : item) } };
    });
  }, [applyDraftChange]);

  const handleDeleteBreakout = useCallback((id: string) => {
    const page = draftRef.current;
    const layers = page.aiPage.breakoutLayers ?? [];
    const removed = layers.find(item => item.id === id);
    if (!removed) return;
    applyDraftChange(cur => ({ ...cur, aiPage: { ...cur.aiPage, breakoutLayers: layers.filter(item => item.id !== id) } }));
    setSelection(cur => cur?.kind === 'breakout' && cur.id === id
      ? page.panels.some(panel => panel.id === removed.homePanelId)
        ? { kind: 'panel', id: removed.homePanelId }
        : defaultPanelSelection(page.panels)
      : cur);
  }, [applyDraftChange]);

  const handleOpenBreakout = useCallback((panelId: string, layer?: ComicBreakoutLayer, sourceAnchor?: ComicAnchor) => {
    if (generationInFlightRef.current) {
      notify(t('生成中…'));
      return;
    }
    setBreakoutTarget({ pageId: draftRef.current.id, panelId, layer, sourceAnchor });
  }, [notify]);

  const handleDeleteSelection = useCallback(() => {
    if (!selection) return;
    if (selection.kind === 'panel') {
      handleDeletePanel(selection.id);
    } else if (selection.kind === 'breakout') {
      if (!hiddenIds.has(selection.id)) handleDeleteBreakout(selection.id);
    } else if (selection.kind === 'panel-anchor') {
      applyDraftChange(cur => ({
        ...cur,
        panels: cur.panels.map(p => (
          p.id === selection.panelId
            ? { ...p, anchors: p.anchors.filter(a => a.id !== selection.id) }
            : p
        )),
      }), true);
      setSelection({ kind: 'panel', id: selection.panelId });
    } else if (selection.kind === 'bubble') {
      applyDraftChange(cur => ({ ...cur, bubbles: cur.bubbles.filter(b => b.id !== selection.id) }), true);
      setSelection(null);
    } else if (selection.kind === 'text') {
      applyDraftChange(cur => ({ ...cur, texts: cur.texts.filter(item => item.id !== selection.id) }), true);
      setSelection(null);
    }
  }, [applyDraftChange, handleDeleteBreakout, handleDeletePanel, hiddenIds, selection]);

  const handleUpdatePanel = useCallback((panelId: string, updater: (panel: ComicPanel) => ComicPanel, commit = true) => {
    applyDraftChange(current => ({
      ...current,
      panels: current.panels.map(p => (p.id === panelId ? updater(p) : p)),
    }), commit);
  }, [applyDraftChange]);

  const createCleanPanel = useCallback((pts: ComicPoint[], zIndex: number, name: string): ComicPanel => ({
    id: createUuid(),
    name,
    points: pts.map(pt => ({ x: pt.x, y: pt.y })),
    rotation: 0,
    zIndex,
    borderColor: comicPrefs.defaultBorderColor || '#111827',
    borderWidth: comicPrefs.defaultBorderWidth,
    backgroundColor: '#f8fafc',
    prompt: '',
    negativePrompt: '',
    anchors: [],
    useCoords: true,
  }), [comicPrefs.defaultBorderColor, comicPrefs.defaultBorderWidth]);

  const handleAddPanel = useCallback((points: ComicPoint[], asOverlay?: boolean) => {
    const useOverlay = asOverlay ?? drawPanelAsOverlay;
    const createdId = createUuid();

    const buildAddPanelNext = (current: ComicPageDraft): ComicPageDraft | null => {
      

      if (useOverlay) {
        if (current.panels.length >= COMIC_PANEL_SOFT_MAX) return null;
        const maxZ = current.panels.reduce((acc, p) => Math.max(acc, p.zIndex), 0);
        const created = {
          ...createCleanPanel(points, maxZ + 1, `叠框 ${current.panels.length + 1}`),
          id: createdId,
          inset: true,
        };
        return { ...current, panels: [...current.panels, created] };
      }

      const { gutterX, gutterY } = resolveDraftGutters(current);
      const newRect = polygonBounds(points);
      const carved = comicPrefs.autoAvoidPanels
        ? carvePanelsForNewRect(
            current.panels.map(panel => ({
              id: panel.id,
              points: panel.points,
              skip: Boolean(panel.inset || panel.locked),
              rotation: panel.rotation,
            })),
            newRect,
            { gutterX, gutterY, pageW: current.width, pageH: current.height },
          )
        : new Map<string, ComicPoint[][]>();
      let maxZ = current.panels.reduce((acc, p) => Math.max(acc, p.zIndex), 0);
      const nextPanels: ComicPanel[] = [];
      for (const panel of current.panels) {
        const pieces = carved.get(panel.id);
        if (!pieces) {
          nextPanels.push(panel);
          continue;
        }
        if (!pieces.length) continue;
        nextPanels.push({
          ...panel,
          points: pieces[0].map(pt => ({ x: pt.x, y: pt.y })),
          rotation: 0,
        });
        for (const extra of pieces.slice(1)) {
          maxZ += 1;
          nextPanels.push(createCleanPanel(extra, maxZ, `第 ${nextPanels.length + 1} 格`));
        }
      }
      if (nextPanels.length >= COMIC_PANEL_SOFT_MAX) return null;
      maxZ += 1;
      nextPanels.push({
        ...createCleanPanel(points, maxZ, `第 ${nextPanels.length + 1} 格`),
        id: createdId,
      });
      const readingDir = resolveReadingDirection(current, comicPrefs);
      return {
        ...current,
        panels: sortPanelsByReadingOrder(nextPanels, readingDir),
      };
    };

    const preview = buildAddPanelNext(draftRef.current);
    if (!preview) {
      notify(t('单页最多添加 {0} 个分镜格，以免画布过于拥挤', [COMIC_PANEL_SOFT_MAX]), 'error');
      return;
    }
    applyDraftChange(current => buildAddPanelNext(current) ?? current, true);
    setSelection({ kind: 'panel', id: createdId });
    setDrawPanelAsOverlay(false);
    setActiveTool('select');
  }, [applyDraftChange, comicPrefs, createCleanPanel, drawPanelAsOverlay, notify]);

  // 已有画格松手提交：按全局格间距自动避让兄弟格，并把「拖拽前基线 → 最终草稿」压成一条撤销记录
  const handleCommitPanelEdit = useCallback((panelId: string, changeKind: 'geometry' | 'anchor' = 'geometry') => {
    const baseline = dragBaselineDraftRef.current;
    dragBaselineDraftRef.current = null;
    const current = draftRef.current;
    if (changeKind === 'anchor') {
      commitBaselineEdit(baseline, current, hasSameDraftAnchorCoords);
      return;
    }
    if (!baseline || baseline.id !== current.id || hasSameDraftPanelGeometry(baseline, current)) return;
    let nextDraft = current;
    const activePanel = current.panels.find(p => p.id === panelId);
    if (comicPrefs.autoAvoidPanels && activePanel && !activePanel.inset && !activePanel.locked) {
      const { gutterX, gutterY } = resolveDraftGutters(current);
      const carved = carvePanelsForActivePolygon(
        current.panels
          .filter(p => p.id !== panelId)
          .map(p => ({
            id: p.id,
            points: p.points,
            skip: Boolean(p.inset || p.locked),
            rotation: p.rotation,
          })),
        activePanel.points,
        {
          gutterX,
          gutterY,
          pageW: current.width,
          pageH: current.height,
          activeRotation: activePanel.rotation,
        },
      );
      let maxZ = current.panels.reduce((acc, p) => Math.max(acc, p.zIndex), 0);
      const nextPanels: ComicPanel[] = [];
      for (const panel of current.panels) {
        const pieces = carved.get(panel.id);
        if (!pieces) {
          nextPanels.push(panel);
          continue;
        }
        if (!pieces.length) continue;
        nextPanels.push({
          ...panel,
          points: pieces[0].map(pt => ({ x: pt.x, y: pt.y })),
          rotation: 0,
        });
        for (const extra of pieces.slice(1)) {
          if (nextPanels.length >= COMIC_PANEL_SOFT_MAX) break;
          maxZ += 1;
          nextPanels.push(createCleanPanel(extra, maxZ, `第 ${nextPanels.length + 1} 格`));
        }
      }
      const readingDir = resolveReadingDirection(current, comicPrefs);
      nextDraft = {
        ...current,
        panels: sortPanelsByReadingOrder(nextPanels, readingDir),
      };
    }
    commitBaselineEdit(baseline, nextDraft);
  }, [comicPrefs, commitBaselineEdit, createCleanPanel]);

  // 叠框只改变层级，保留自选线宽和无框状态。
  const handleTogglePanelOverlay = useCallback((panelId: string) => {
    applyDraftChange(current => {
      const maxZ = current.panels.reduce((acc, p) => Math.max(acc, p.zIndex), 0);
      return {
        ...current,
        panels: current.panels.map(panel => panel.id === panelId
          ? { ...panel, inset: !panel.inset, zIndex: panel.inset ? panel.zIndex : maxZ + 1 }
          : panel),
      };
    }, true);
  }, [applyDraftChange]);

  const handleTogglePanelBorderless = useCallback((panelId: string) => {
    applyDraftChange(current => ({
      ...current,
      panels: current.panels.map(p => (
        p.id === panelId ? { ...p, borderWidth: p.borderWidth === 0 ? (comicPrefs.defaultBorderWidth || 2) : 0 } : p
      )),
    }), true);
  }, [applyDraftChange, comicPrefs.defaultBorderWidth]);

  const handleBatchUpdatePanels = useCallback((updates: Array<{ id: string; points: ComicPoint[] }>, commit = false) => {
    if (updates.length === 0) return;
    const map = new Map(updates.map(u => [u.id, u.points]));
    applyDraftChange(current => ({
      ...current,
      panels: current.panels.map(p => {
        const nextPts = map.get(p.id);
        return nextPts ? { ...p, points: nextPts } : p;
      }),
    }), commit);
  }, [applyDraftChange]);

  const handleUpdateComicPreferences = useCallback((patch: Partial<ComicStudioPreferences>) => {
    setComicPrefs(prev => {
      const next = { ...prev, ...patch };
      saveComicPreferences(next);
      return next;
    });
    if (patch.defaultBubbleWritingMode) {
      setDefaultBubbleWritingMode(patch.defaultBubbleWritingMode);
    }
  }, []);

  const handleSliceAtLine = useCallback((start: ComicPoint, end: ComicPoint, gutterOverridePx?: number) => {
    const current = draftRef.current;
    const effectiveGutter = gutterOverridePx ?? current.gutterPx;
    const pageW = current.width;
    const pageH = current.height;
    const aspect = pageW / Math.max(1, pageH);
    const visualPointsFor = (panel: ComicPanel): ComicPoint[] => (
      panel.rotation
        ? (() => {
            const b = getPanelBoundingBox(panel.points, 1, 1);
            const center = { x: b.cx, y: b.cy };
            return panel.points.map(pt => rotatePointAround(pt, center, panel.rotation, aspect));
          })()
        : panel.points
    );
    const accepted = new Map<string, SegmentPanelCutHit>();
    let limitReached = false;

    

    const worldPointsByPanelId = new Map<string, ComicPoint[]>();
    const targets = current.panels
      .filter(panel => !panel.locked)
      .map(panel => {
        const worldPoints = visualPointsFor(panel);
        worldPointsByPanelId.set(panel.id, worldPoints);
        return { id: panel.id, points: worldPoints };
      });
    const hits = evaluateSegmentSliceAcrossPanels({
      panels: targets,
      start,
      end,
      gutterPx: effectiveGutter,
      pageW,
      pageH,
    });
    if (!hits.length) return;
    const hitMap = new Map(hits.map(hit => [hit.panelId, hit]));
    const currentCount = current.panels.length;
    let addedCount = 0;
    for (const panel of current.panels) {
      if (panel.locked) continue;
      const hit = hitMap.get(panel.id);
      if (!hit) continue;
      const extra = Math.max(0, hit.pieces.length - 1);
      if (currentCount + addedCount + extra > COMIC_PANEL_SOFT_MAX) {
        limitReached = true;
        continue;
      }
      accepted.set(panel.id, hit);
      addedCount += extra;
    }
    if (!accepted.size) {
      if (limitReached) notify(t('已达单页分镜格上限'), 'error');
      return;
    }
    applyDraftChange(curr => {
      if (curr.creationMode !== 'manual') return curr;
      const nextPanels: ComicPanel[] = [];
      for (const panel of curr.panels) {
        const hit = accepted.get(panel.id);
        if (!hit || panel.locked) {
          nextPanels.push(panel);
          continue;
        }
        const worldPoints = worldPointsByPanelId.get(panel.id) ?? panel.points;
        hit.pieces.forEach((piece, idx) => {
          const image = panel.image
            ? preservePanelImageAfterSplit(panel.image, worldPoints, piece, curr.width, curr.height)
            : undefined;
          if (idx === 0) {
            nextPanels.push({ ...panel, points: piece, rotation: 0, image });
          } else {
            nextPanels.push({
              ...panel,
              id: createUuid(),
              name: `第 ${nextPanels.length + 1} 格`,
              points: piece,
              rotation: 0,
              zIndex: panel.zIndex + idx,
              anchors: [],
              image,
            });
          }
        });
      }
      return {
        ...curr,
        panels: sortPanelsByReadingOrder(nextPanels, resolveReadingDirection(curr, comicPrefs)),
      };
    }, true);
    if (limitReached) notify(t('已达单页分镜格上限'), 'error');
    else notify(t('已沿切线切分 {0} 个分镜格', [accepted.size]));
  }, [applyDraftChange, comicPrefs, notify]);

  const handleDuplicatePanel = useCallback((panelId: string) => {
    if (draft.panels.length >= COMIC_PANEL_SOFT_MAX) {
      notify(t('已达单页分镜格上限'), 'error');
      return;
    }
    const target = draft.panels.find(p => p.id === panelId);
    if (!target) return;
    const maxZ = draft.panels.reduce((acc, p) => Math.max(acc, p.zIndex), 0);
    const clone: ComicPanel = {
      ...structuredClone(target),
      id: createUuid(),
      name: `${target.name} 副本`,
      zIndex: maxZ + 1,
      points: target.points.map(pt => ({ x: Math.min(0.96, pt.x + 0.03), y: Math.min(0.96, pt.y + 0.03) })),
    };
    applyDraftChange(current => ({ ...current, panels: [...current.panels, clone] }), true);
    setSelection({ kind: 'panel', id: clone.id });
  }, [applyDraftChange, draft.panels, notify]);

  const rescalePageForNewDimensions = useCallback((current: ComicPageDraft, nextW: number, nextH: number, presetId: string): ComicPageDraft => {
    const oldW = Math.max(1, current.width);
    const oldH = Math.max(1, current.height);
    if (oldW === nextW && oldH === nextH) {
      return { ...current, paperPresetId: presetId };
    }
    const hasCustomLayoutOrContent = (
      current.panels.some(p => Boolean(p.image?.url) || p.rotation !== 0)
      || current.bubbles.length > 0
      || current.texts.length > 0
      || current.stickers.length > 0
      || current.strokes.length > 0
      || (current.drawingLayers?.some(d => d.strokes.length > 0) ?? false)
      || (current.imageLayers?.length ?? 0) > 0
    );
    if (!hasCustomLayoutOrContent) {
      return { ...current, paperPresetId: presetId, width: nextW, height: nextH };
    }
    const sx = oldW / nextW;
    const sy = oldH / nextH;
    const scalePtList = (pts: ComicPoint[]) => rescaleNormalizedPointsOnCanvasResize(pts, oldW, oldH, nextW, nextH);
    const scaleStrokes = (list: ComicStroke[]) => list.map(s => ({ ...s, points: scalePtList(s.points) }));
    return {
      ...current,
      paperPresetId: presetId,
      width: nextW,
      height: nextH,
      panels: current.panels.map(p => rescalePanelOnCanvasResize(p, oldW, oldH, nextW, nextH)),
      bubbles: current.bubbles.map(b => ({
        ...b,
        x: b.x * sx,
        y: b.y * sy,
        width: b.width * sx,
        height: b.height * sy,
        tailX: b.tailX * sx,
        tailY: b.tailY * sy,
      })),
      texts: current.texts.map(item => ({
        ...item, x: item.x * sx, y: item.y * sy,
        ...(item.fitBox && { fitBox: {
          cx: item.fitBox.cx * sx, cy: item.fitBox.cy * sy,
          width: item.fitBox.width * sx, height: item.fitBox.height * sy,
        } }),
      })),
      stickers: current.stickers.map(item => ({
        ...item,
        x: item.x * sx,
        y: item.y * sy,
        width: item.width * sx,
        height: item.height * sy,
      })),
      imageLayers: current.imageLayers?.map(item => ({
        ...item,
        x: item.x * sx,
        y: item.y * sy,
        width: item.width * sx,
        height: item.height * sy,
      })),
      strokes: scaleStrokes(current.strokes),
      drawingLayers: current.drawingLayers?.map(d => ({ ...d, strokes: scaleStrokes(d.strokes) })),
    };
  }, []);

  // 按作品规格同步当前页草稿（尺寸缩放、边距面板回流、框线与底色/方向），供规格保存与工作台实时版式调整共用
  const computePageForBookSpec = useCallback((
    current: ComicPageDraft,
    spec: ComicBookSpec,
    options: { resize?: boolean; reorderNow?: boolean } = {},
  ): ComicPageDraft => {
    const dimsChanged = options.resize !== false && (
      spec.width !== current.width
      || spec.height !== current.height
      || spec.paperPresetId !== current.paperPresetId
    );
    const resized = dimsChanged
      ? rescalePageForNewDimensions(current, spec.width, spec.height, spec.paperPresetId)
      : current;
    const prevMargins = resolveDraftMargins(resized, comicPrefs);
    const marginsChanged = Math.abs(prevMargins.marginX - spec.marginX) > 1e-4
      || Math.abs(prevMargins.marginY - spec.marginY) > 1e-4;
    const gutterX = spec.gutterX;
    const gutterY = spec.gutterLinked ? spec.gutterX : spec.gutterY;
    const gutterPx = Math.round((gutterX + gutterY) / 2);
    let nextPanels = marginsChanged
      ? reflowPanelsToMargins(resized.panels, prevMargins.marginX, prevMargins.marginY, spec.marginX, spec.marginY, resized.width, resized.height)
      : resized.panels;
    // 只在修改作品框线时联动，调页边距、读序等操作保留各格单独设置的线宽与颜色。
    const book = booksRef.current.find(item => item.id === activeBookIdRef.current);
    const previous = book && extractComicBookSpec(book, current, comicPrefs);
    if (spec.borderWidth !== previous?.borderWidth || spec.borderColor !== previous?.borderColor) {
      nextPanels = nextPanels.map(p => ({
        ...p,
        ...(!p.inset && p.borderWidth > 0 && spec.borderWidth !== previous?.borderWidth ? { borderWidth: spec.borderWidth } : {}),
        ...(spec.borderColor !== previous?.borderColor ? { borderColor: spec.borderColor } : {}),
      }));
    }
    if (options.reorderNow) {
      nextPanels = sortPanelsByReadingOrder(nextPanels, spec.readingDirection);
    }
    return {
      ...resized,
      marginX: spec.marginX,
      marginY: spec.marginLinked ? spec.marginX : spec.marginY,
      gutterX,
      gutterY,
      gutterPx,
      readingDirection: spec.readingDirection,
      backgroundColor: spec.backgroundColor,
      creationMode: spec.creationMode,
      colorMode: spec.colorMode,
      dialogueMode: spec.dialogueMode,
      panels: nextPanels,
      updatedAt: Date.now(),
    };
  }, [comicPrefs, rescalePageForNewDimensions]);

  const handleBringPanelOrder = useCallback((panelId: string, mode: 'front' | 'back') => {
    applyDraftChange(current => {
      const zValues = current.panels.map(p => p.zIndex);
      const nextZ = mode === 'front' ? Math.max(0, ...zValues) + 1 : Math.min(1, ...zValues) - 1;
      return {
        ...current,
        panels: current.panels.map(p => (p.id === panelId ? { ...p, zIndex: nextZ } : p)),
      };
    }, true);
  }, [applyDraftChange]);

  const applyBuiltinTemplateToDraft = useCallback((current: ComicPageDraft, templateId: string, scope: ComicTemplateScope = 'full'): ComicPageDraft => {
    const isPrepend = scope === 'left' || scope === 'top';
    
    const { marginX, marginY } = resolveDraftMargins(current, comicPrefs);
    const { gutterX, gutterY } = resolveDraftGutters(current);
    const readingDirection = resolveReadingDirection(current, comicPrefs);
    const freshPanels = buildTemplatePanelsForScope(templateId, current.width, current.height, current.gutterPx, scope, {
      marginX,
      marginY,
      gutterX,
      gutterY,
      readingDirection,
      borderWidth: comicPrefs.defaultBorderWidth,
      borderColor: comicPrefs.defaultBorderColor,
    });
    const preserved = scope === 'full'
      ? []
      : current.panels.filter(p => {
        const b = getPanelBoundingBox(p.points, 1, 1);
        return !isPointInTemplateScope(b.cx, b.cy, scope);
      });
    const nextPanels = isPrepend ? [...freshPanels, ...preserved] : [...preserved, ...freshPanels];
    return { ...current, panels: nextPanels };
  }, [comicPrefs]);

  const applyCustomTemplateToDraft = useCallback((current: ComicPageDraft, template: ComicCustomTemplate, scope: ComicTemplateScope = 'full'): ComicPageDraft => {
    const gx = current.gutterPx / Math.max(1, current.width);
    const gy = current.gutterPx / Math.max(1, current.height);
    const isPrepend = scope === 'left' || scope === 'top';
    
    const freshPanels = instantiateCustomTemplatePanels(template, current.width, current.height, scope, gx, gy);
    const preserved = scope === 'full'
      ? []
      : current.panels.filter(p => {
        const b = getPanelBoundingBox(p.points, 1, 1);
        return !isPointInTemplateScope(b.cx, b.cy, scope);
      });
    const nextPanels = isPrepend ? [...freshPanels, ...preserved] : [...preserved, ...freshPanels];
    return { ...current, panels: nextPanels };
  }, []);

  const collectCurrentTemplatePanels = useCallback((current: ComicPageDraft): ComicTemplatePanelInput[] => {
    return current.panels.map((panel): ComicTemplatePanelInput => ({
      ...panel,
      ...(panel.rotation ? { rotationAspect: current.width / current.height } : {}),
      ...(panel.borderWidth === 0 ? { borderless: true } : {}),
    }));
  }, []);

  const applyTemplateLibraryUpdate = useCallback((
    nextTemplates: ComicCustomTemplate[],
    nextPrefs: ComicTemplateLibraryPrefs,
  ) => {
    latestCustomTemplatesRef.current = nextTemplates;
    latestTemplatePrefsRef.current = nextPrefs;
    setCustomTemplates(nextTemplates);
    setTemplatePrefs(nextPrefs);
    void pushComicTemplateLibraryToServer(nextTemplates, nextPrefs);
  }, []);

  const handleSaveCustomTemplate = useCallback((label: string) => {
    const panelsToSave = collectCurrentTemplatePanels(draft);
    if (!panelsToSave.length) {
      notify(t('当前页面没有可保存的分镜格'), 'error');
      return;
    }
    const next = saveCustomComicTemplate(label, panelsToSave);
    applyTemplateLibraryUpdate(next, latestTemplatePrefsRef.current);
    const savedLabel = next[0]?.label || label;
    notify(t('已保存自定义模板「{0}」', [savedLabel]));
  }, [applyTemplateLibraryUpdate, collectCurrentTemplatePanels, draft, notify]);

  const handleRenameCustomTemplate = useCallback((templateId: string, label: string) => {
    const trimmed = label.trim();
    if (!trimmed) return;
    const next = updateCustomComicTemplate(templateId, { label: trimmed });
    applyTemplateLibraryUpdate(next, latestTemplatePrefsRef.current);
  }, [applyTemplateLibraryUpdate]);

  const handleOverwriteCustomTemplate = useCallback((templateId: string) => {
    const panelsToSave = collectCurrentTemplatePanels(draft);
    if (!panelsToSave.length) {
      notify(t('当前页面没有可保存的分镜格'), 'error');
      return;
    }
    const next = overwriteCustomComicTemplatePanels(templateId, panelsToSave);
    applyTemplateLibraryUpdate(next, latestTemplatePrefsRef.current);
    notify(t('已更新模板布局'));
  }, [applyTemplateLibraryUpdate, collectCurrentTemplatePanels, draft, notify]);

  const handleDuplicateBuiltinTemplate = useCallback((templateId: string) => {
    const template = COMIC_LAYOUT_TEMPLATES.find(item => item.id === templateId);
    if (!template) return;
    const { gutterX, gutterY } = resolveDraftGutters(draft);
    const gx = gutterX / Math.max(1, draft.width);
    const gy = gutterY / Math.max(1, draft.height);
    const next = duplicateComicTemplateToCustom(template.label, template.buildPanels(gx, gy));
    applyTemplateLibraryUpdate(next, latestTemplatePrefsRef.current);
    notify(t('已复制为自定义模板'));
  }, [applyTemplateLibraryUpdate, draft, notify]);

  const handleDuplicateCustomTemplate = useCallback((templateId: string) => {
    const template = latestCustomTemplatesRef.current.find(item => item.id === templateId);
    if (!template) return;
    const next = duplicateComicTemplateToCustom(template.label, template.panels);
    applyTemplateLibraryUpdate(next, latestTemplatePrefsRef.current);
    notify(t('已复制为自定义模板'));
  }, [applyTemplateLibraryUpdate, notify]);

  const handleDeleteCustomTemplate = useCallback((templateId: string) => {
    const nextTemplates = deleteCustomComicTemplate(templateId);
    const nextPrefs = loadComicTemplateLibraryPrefs();
    applyTemplateLibraryUpdate(nextTemplates, nextPrefs);
    notify(t('已删除自定义模板'));
  }, [applyTemplateLibraryUpdate, notify]);

  const handleTogglePinTemplate = useCallback((templateId: string) => {
    const nextPrefs = togglePinComicTemplate(templateId);
    applyTemplateLibraryUpdate(latestCustomTemplatesRef.current, nextPrefs);
  }, [applyTemplateLibraryUpdate]);

  const handleToggleHideTemplate = useCallback((templateId: string) => {
    const nextPrefs = toggleHideComicTemplate(templateId);
    applyTemplateLibraryUpdate(latestCustomTemplatesRef.current, nextPrefs);
  }, [applyTemplateLibraryUpdate]);

  const handleRestoreAllHiddenTemplates = useCallback(() => {
    const nextPrefs = restoreAllHiddenComicTemplates();
    applyTemplateLibraryUpdate(latestCustomTemplatesRef.current, nextPrefs);
  }, [applyTemplateLibraryUpdate]);

  const handleExportTemplates = useCallback(async () => {
    try {
      const bundle = exportComicTemplatesBundle(latestCustomTemplatesRef.current, latestTemplatePrefsRef.current);
      const now = new Date();
      const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
      const filename = `comic-templates-${stamp}.json`;
      const blob = new Blob([bundle], { type: 'application/json;charset=utf-8' });
      await downloadFile(blob, filename, undefined, { category: 'comic' });
      notify(t('已导出模板 {0}', [filename]));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('导出模板失败'), 'error');
    }
  }, [notify]);

  const handleImportTemplates = useCallback(async (file: File) => {
    try {
      const result = importComicTemplatesBundle(await file.text());
      applyTemplateLibraryUpdate(result.templates, result.prefs);
      notify(t('已导入 {0} 个模板', [result.importedCount]));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('导入模板失败'), 'error');
    }
  }, [applyTemplateLibraryUpdate, notify]);

  const handleApplyStyleChain = useCallback((chain: PromptChain) => {
    const skippedCharacters = (chain.params?.characters || []).filter(c => c.enabled !== false && c.prompt.trim()).length;
    const target = draftRef.current;
    const hasExistingOverrides = Boolean(
      target.globalBasePrompt.trim()
      || target.globalNegativePrompt.trim()
      || Boolean(filterComicStyleReferences(target.characterReferences)),
    );
    applyDraftChange(current => ({
      ...current,
      styleChainId: chain.id,
      globalBasePrompt: chain.basePrompt || '',
      globalNegativePrompt: chain.negativePrompt || '',
      characterReferences: structuredClone(filterComicStyleReferences(chain.params?.characterReferences)),
      vibes: undefined,
    }), true);
    notify(
      `${skippedCharacters > 0
        ? t('已载入风格串「{0}」（已自动剔除 {1} 个独立角色）', [chain.name, skippedCharacters])
        : t('已载入风格串「{0}」', [chain.name])}${hasExistingOverrides ? t('，已覆盖原提示词与参考（Ctrl+Z 可撤销）') : ''}`,
    );
  }, [applyDraftChange, notify]);

  // 页面嵌字与叠图列表的极简前后层级管理：与相邻的上/下一个叠层节点交换 layerStack 顺序并同步提交撤销历史
  const handleMoveOverlayLayer = useCallback((
    kind: 'bubble' | 'text' | 'sticker' | 'image',
    id: string,
    direction: 'up' | 'down',
  ) => {
    applyDraftChange(current => {
      const synced = syncComicLayerStack(current);
      const stack = synced.layerStack || [];
      const currentIndex = stack.findIndex(node => node.kind === kind && node.refId === id);
      if (currentIndex < 0) return current;
      const step = direction === 'up' ? 1 : -1;
      let targetIndex = -1;
      for (let index = currentIndex + step; index >= 0 && index < stack.length; index += step) {
        const candidate = stack[index];
        if (candidate.kind === 'bubble' || candidate.kind === 'text' || candidate.kind === 'sticker' || candidate.kind === 'image') {
          targetIndex = index;
          break;
        }
      }
      if (targetIndex < 0) return current;
      const nextStack = [...stack];
      [nextStack[currentIndex], nextStack[targetIndex]] = [nextStack[targetIndex], nextStack[currentIndex]];
      return { ...synced, layerStack: nextStack };
    }, true);
  }, [applyDraftChange]);

  const handleDuplicateBubble = useCallback((bubbleId: string) => {
    const source = draft.bubbles.find(b => b.id === bubbleId);
    if (!source) return;
    const dx = Math.min(0.92 - source.x, 0.03);
    const dy = Math.min(0.92 - source.y, 0.03);
    const clone: ComicBubbleItem = {
      ...structuredClone(source),
      id: createUuid(),
      x: source.x + dx,
      y: source.y + dy,
      tailX: Math.min(0.98, source.tailX + dx),
      tailY: Math.min(0.98, source.tailY + dy),
    };
    applyDraftChange(cur => ({ ...cur, bubbles: [...cur.bubbles, clone] }), true);
    handleSelectWithTab({ kind: 'bubble', id: clone.id });
  }, [applyDraftChange, draft.bubbles, handleSelectWithTab]);

  const handleDuplicateText = useCallback((textId: string) => {
    const source = draft.texts.find(item => item.id === textId);
    if (!source) return;
    const dx = Math.min(0.95 - source.x, 0.03);
    const dy = Math.min(0.95 - source.y, 0.03);
    const clone: ComicTextItem = {
      ...structuredClone(source),
      fitBox: undefined,
      id: createUuid(),
      x: source.x + dx,
      y: source.y + dy,
    };
    applyDraftChange(cur => ({ ...cur, texts: [...cur.texts, clone] }), true);
    handleSelectWithTab({ kind: 'text', id: clone.id });
  }, [applyDraftChange, draft.texts, handleSelectWithTab]);

  const handleDuplicateSelection = useCallback(() => {
    if (!selection) return;
    if (selection.kind === 'panel') {
      handleDuplicatePanel(selection.id);
    } else if (selection.kind === 'bubble') {
      handleDuplicateBubble(selection.id);
    } else if (selection.kind === 'text') {
      handleDuplicateText(selection.id);
    }
  }, [handleDuplicateBubble, handleDuplicatePanel, handleDuplicateText, selection]);

  const breakoutDialogOpen = breakoutTarget?.pageId === draft.id;
  // 键盘快捷键：Ctrl+S 保存、Undo/Redo、Ctrl+J 复制、Ctrl+0 适应屏幕、Delete 删除、Esc 退出、Shift+R 叠框、核心工具单键快切
  useEffect(() => {
    const toolShortcutMap: Record<string, ComicTool> = {
      v: 'select',
      r: 'draw-panel',
      c: 'slice',
      b: 'bubble',
      t: 'text',
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      // 模态对话框打开时屏蔽画布全局 Escape / Delete / 单键工具快捷键，避免快捷键穿透改动画布状态。
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        const isPlainOrShiftKey = !event.ctrlKey && !event.metaKey && !event.altKey;
        if (event.key === 'Escape' || event.key === 'Delete' || event.key === 'Backspace' || isPlainOrShiftKey) return;
      }
      // Ctrl/Cmd+S 在输入框聚焦时同样立即保存当前页，并拦截浏览器保存网页的默认行为
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.isComposing && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleSaveNow();
        return;
      }
      // 前景弹窗内保留输入框原生撤销，禁止快捷键穿透到画布。
      if (breakoutDialogOpen) return;
      const target = event.target as HTMLElement | null;
      const isEditingText = Boolean(target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable));
      if (isEditingText) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        handleRedo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'j') {
        if (selection) {
          event.preventDefault();
          handleDuplicateSelection();
        }
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key === '0') {
        event.preventDefault();
        fitCanvasToViewport();
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selection) {
          event.preventDefault();
          handleDeleteSelection();
        }
        return;
      }
      if (event.key === 'Escape') {
        setDrawPanelAsOverlay(false);
        setActiveTool('select');
        setSelection(null);
        return;
      }
      if (event.key === '[' || event.key === ']') {
        event.preventDefault();
        setBrushSize(cur => Math.max(4, Math.min(64, cur + (event.key === ']' ? 2 : -2))));
        return;
      }
      if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        if (event.shiftKey && event.key.toLowerCase() === 'r') {
          event.preventDefault();
          setDrawPanelAsOverlay(true);
          setActiveTool('draw-panel');
          return;
        }
        if (!event.shiftKey) {
          const mapped = toolShortcutMap[event.key.toLowerCase()];
          if (mapped) {
            if (mapped === 'bubble' && draft.dialogueMode === 'ai-bubble') return;
            event.preventDefault();
            if (mapped === 'draw-panel') setDrawPanelAsOverlay(false);
            setActiveTool(mapped);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [breakoutDialogOpen, draft.dialogueMode, fitCanvasToViewport, handleDeleteSelection, handleDuplicateSelection, handleRedo, handleSaveNow, handleUndo, selection]);

  const preferredMangaFontId = useMemo(() => {
    if (defaultFontId) {
      const existsBuiltin = fontCatalog.fonts.some(f => f.id === defaultFontId && f.installed);
      const existsCustom = fontCatalog.customFonts.some(f => f.id === defaultFontId);
      const existsPreset = ['comic-sans', 'round', 'hand', 'bold', 'impact'].includes(defaultFontId);
      if (existsBuiltin || existsCustom || existsPreset) return defaultFontId;
    }
    const installed = fontCatalog.fonts.find(f => f.installed);
    if (installed) return installed.id;
    if (fontCatalog.customFonts[0]) return fontCatalog.customFonts[0].id;
    return 'comic-sans';
  }, [defaultFontId, fontCatalog]);

  const handleSetDefaultFont = useCallback((fontId: string | null) => {
    const next = defaultFontId === fontId ? null : fontId;
    setDefaultFontId(next);
    saveDefaultComicFontId(next);
    notify(next ? t('已设为默认漫画字体') : t('已取消自定义默认字体'));
  }, [defaultFontId, notify]);

  const handleDownloadFont = useCallback(async (id: string) => {
    setDownloadingFontId(id);
    try {
      const next = await downloadBuiltinComicFont(id);
      setFontCatalog(next);
      const found = next.fonts.find(f => f.id === id);
      notify(t('开源字体「{0}」已缓存至本地，现已立即可用', [found?.name || id]));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('下载开源字体失败（请确认本地后端已重启且网络可达）'), 'error');
    } finally {
      setDownloadingFontId(null);
    }
  }, [notify]);

  const handleUploadCustomFont = useCallback(async (fileOrFiles: File | File[]) => {
    const files = (Array.isArray(fileOrFiles) ? fileOrFiles : [fileOrFiles]).filter(Boolean);
    if (files.length === 0) return;
    try {
      if (files.length === 1) {
        const { imported, state } = await uploadCustomComicFont(files[0]);
        setFontCatalog(state);
        if (selection?.kind === 'bubble') {
          applyDraftChange(cur => ({
            ...cur,
            bubbles: cur.bubbles.map(b => b.id === selection.id ? { ...b, fontFamily: imported.id } : b),
          }), true);
        } else if (selection?.kind === 'text') {
          applyDraftChange(cur => ({
            ...cur,
            texts: cur.texts.map(item => item.id === selection.id ? { ...item, fontFamily: imported.id } : item),
          }), true);
        }
        notify(imported.localOnly
          ? t('已在本次会话载入本机字体「{0}」（重启本地后端后可永久缓存）', [imported.name])
          : t('已导入并缓存本机字体「{0}」', [imported.name]));
        return;
      }

      const { imported, failed, state } = await uploadCustomComicFonts(files);
      setFontCatalog(state);
      if (imported.length > 0 && selection?.kind === 'bubble') {
        applyDraftChange(cur => ({
          ...cur,
          bubbles: cur.bubbles.map(b => b.id === selection.id ? { ...b, fontFamily: imported[0].id } : b),
        }), true);
      } else if (imported.length > 0 && selection?.kind === 'text') {
        applyDraftChange(cur => ({
          ...cur,
          texts: cur.texts.map(item => item.id === selection.id ? { ...item, fontFamily: imported[0].id } : item),
        }), true);
      }
      if (imported.length > 0) {
        notify(t('已批量导入 {0} 款字体', [imported.length]));
      }
      if (failed.length > 0) {
        notify(t('{0} 款字体导入失败：{1}', [failed.length, failed[0].error]), 'error');
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('导入本机字体失败'), 'error');
    }
  }, [applyDraftChange, notify, selection]);

  const handleRenameCustomFont = useCallback(async (id: string, name: string) => {
    try {
      const next = await renameCustomComicFont(id, name);
      setFontCatalog(next);
      notify(t('已重命名字体'));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('重命名字体失败'), 'error');
    }
  }, [notify]);

  const handleDeleteFont = useCallback(async (id: string) => {
    try {
      const next = await deleteComicFont(id);
      setFontCatalog(next);
      notify(t('已移除缓存字体'));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('移除字体失败'), 'error');
    }
  }, [notify]);

  const editNewLettering = useCallback((kind: PlacementEdit['kind'], id: string, candidates?: string[]) => {
    const edit = { kind, id, token: ++placementSequence.current, candidates };
    placementRef.current = { edit, page: draftRef.current };
    handleSelectWithTab({ kind, id });
    setInlineEditRequest(edit);
  }, [handleSelectWithTab]);

  const closePlacementEdit = useCallback((token: number) => {
    if (placementRef.current?.edit.token !== token) return;
    placementRef.current = null;
    setInlineEditRequest(null);
  }, []);

  const editLettering = useCallback((kind: PlacementEdit['kind'], id: string, text: string, commit = true) => {
    const placed = placementRef.current;
    const merge = placed?.edit.kind === kind && placed.edit.id === id ? placed.page : undefined;
    applyDraftChange(cur => {
      if (kind === 'bubble') {
        if (!cur.bubbles.some(b => b.id === id && b.text !== text)) return cur;
        return { ...cur, bubbles: cur.bubbles.map(b => b.id === id ? { ...b, text } : b) };
      }
      if (!cur.texts.some(item => item.id === id && item.text !== text)) return cur;
      return { ...cur, texts: cur.texts.map(item => item.id === id ? { ...item, text } : item) };
    }, commit, merge);
  }, [applyDraftChange]);

  const handleAddBubbleAt = useCallback((pt: ComicPoint) => {
    if (draft.dialogueMode === 'ai-bubble') return;
    const shapeMeta = getBubbleShapeMeta(defaultBubbleShape);
    const created: ComicBubbleItem = {
      id: createUuid(),
      shape: defaultBubbleShape,
      x: pt.x,
      y: pt.y,
      width: 0.28,
      height: 0.15,
      hasTail: shapeMeta.supportsTail,
      tailX: Math.min(0.95, pt.x + 0.08),
      tailY: Math.min(0.95, pt.y + 0.12),
      text: '',
      writingMode: defaultBubbleWritingMode,
      fontFamily: preferredMangaFontId,
      fontSize: 22,
      textColor: '#111827',
      fillColor: '#ffffff',
      strokeColor: '#111827',
      strokeWidth: 3,
      rotation: 0,
    };
    applyDraftChange(cur => ({ ...cur, bubbles: [...cur.bubbles, created] }), true);
    editNewLettering('bubble', created.id);
    setActiveTool('select');
  }, [applyDraftChange, defaultBubbleShape, defaultBubbleWritingMode, draft.dialogueMode, editNewLettering, preferredMangaFontId]);

  const handleConvertBubblesToAnchors = useCallback((bubbleIds?: string[]) => {
    let convertedCount = 0;
    let skippedCount = 0;
    applyDraftChange(current => {
      const result = convertBubblesToAnchors(current, bubbleIds);
      convertedCount = result.convertedBubbleIds.length;
      skippedCount = result.skippedBubbleIds.length;
      return result.next;
    }, true);
    if (convertedCount > 0) notify(t('已转为 {0} 个气泡定位', [convertedCount]));
    if (skippedCount > 0) notify(t('{0} 个气泡未能转换', [skippedCount]), 'error');
  }, [applyDraftChange, notify]);

  const handleDialogueModeChange = useCallback(async (mode: ComicDialogueMode) => {
    if (mode === draftRef.current.dialogueMode) return;
    let pendingIds: string[] = [];
    let convertPending = false;
    if (mode === 'ai-bubble') {
      const current = draftRef.current;
      const pending = current.bubbles.filter(bubble => !resolveBubbleConvertedAnchor(current, bubble));
      if (pending.length > 0) {
        pendingIds = pending.map(bubble => bubble.id);
        convertPending = await confirmAction({
          title: t('切换到 AI 出气泡'),
          message: t('有 {0} 个手工气泡会被忽略，不显示也不导出。转为气泡定位后由 AI 重画。', [pending.length]),
          confirmLabel: t('全部转为气泡定位'),
          cancelLabel: t('仅忽略'),
        });
      }
    }
    let convertedCount = 0;
    let skippedCount = 0;
    applyDraftChange(current => {
      let next = current;
      if (convertPending && pendingIds.length > 0) {
        const result = convertBubblesToAnchors(current, pendingIds);
        next = result.next;
        convertedCount = result.convertedBubbleIds.length;
        skippedCount = result.skippedBubbleIds.length;
      }
      return { ...next, dialogueMode: mode };
    }, true);
    if (convertedCount > 0) notify(t('已转为 {0} 个气泡定位', [convertedCount]));
    if (skippedCount > 0) notify(t('{0} 个气泡未能转换', [skippedCount]), 'error');
  }, [applyDraftChange, confirmAction, notify]);

  // 普通文字、空泡嵌字、洗字后补写共用排版与原文选择。
  const createLettering = useCallback((page: ComicPageDraft, pt: ComicPoint, placement?: TextPlacement) => {
    const { text, candidates } = placement ? matchComicDialogue(page, placement) : { text: '', candidates: [] };
    const item: ComicTextItem = {
      id: createUuid(),
      x: placement?.cx ?? pt.x,
      y: placement?.cy ?? pt.y,
      text,
      writingMode: placement?.writingMode ?? 'horizontal',
      fontFamily: defaultFontId || fontCatalog.fonts.find(f => f.id === 'smiley-sans' && f.installed)?.id || preferredMangaFontId,
      fontSize: placement?.fontSize ?? 38,
      color: '#111827',
      strokeColor: '#ffffff',
      rotation: 0,
      bold: !placement,
      ...(placement && { fitBox: {
        cx: placement.cx, cy: placement.cy, width: placement.width, height: placement.height,
      } }),
    };
    return { item, candidates };
  }, [defaultFontId, fontCatalog.fonts, preferredMangaFontId]);

  const handleAddTextAt = useCallback(async (pt: ComicPoint) => {
    const page = draftRef.current;
    const url = page.aiPage.generatedPageImage?.url;
    const request = ++textLookup.current;
    const placement = url
      ? await detectComicEmptyBubbleAtPoint(url, pt, page.width, page.height)
      : null;
    if (request !== textLookup.current || page !== draftRef.current) return;
    const { item, candidates } = createLettering(page, pt, placement ?? undefined);
    applyDraftChange(cur => ({ ...cur, texts: [...cur.texts, item] }));
    editNewLettering('text', item.id, candidates);
    setActiveTool('select');
  }, [applyDraftChange, createLettering, editNewLettering]);

  // 运行单次生成 series（整页分区 / 单格重绘共用），统一处理费用上涨确认与取消结果。
  const runComicGenerationOnce = useCallback(async (
    descriptor: GenerationJobDescriptor,
    submitKey: string,
    sceneLabel: string,
  ): Promise<ComicSeriesRunResult> => {
    if (cancelRequestedRef.current) return { status: 'cancelled' };
    const { session, settle } = beginGenerationSeries({
      scope: COMIC_GEN_SCOPE,
      key: submitKey,
      count: 1,
      agent: false,
      descriptor,
    });
    activeSessionRef.current = session;
    let approvalInFlight = false;
    const unsubApproval = subscribeGenerationSeries(() => {
      if (approvalInFlight) return;
      if (session.state === 'awaiting_confirmation' && session.awaiting) {
        approvalInFlight = true;
        const nextCost = session.awaiting.cost;
        void confirmAction({
          title: t('费用变化确认'),
          message: t('上游计费已更新为 {0} Anlas，是否继续生成{1}？', [nextCost, sceneLabel]),
          confirmLabel: t('继续生成'),
          tone: 'danger',
        }).then(ok => {
          if (ok) {
            if (!cancelRequestedRef.current && !session.stopped) void approveGenerationSeries(session, nextCost);
          } else {
            stopGenerationSeriesSession(session);
          }
        }).finally(() => {
          approvalInFlight = false;
        });
      }
    });
    try {
      const result = await settle;
      const saved = session.lastSavedItem;
      if (result.success && saved?.imageUrl) return { status: 'saved', saved };
      if (result.outcome === 'cancelled' || cancelRequestedRef.current) return { status: 'cancelled' };
      return { status: 'failed', error: result.error };
    } finally {
      unsubApproval();
      activeSessionRef.current = null;
    }
  }, [confirmAction]);

  const breakoutCost = useMemo(() => {
    const panelId = breakoutTarget?.pageId === draft.id ? breakoutTarget.panelId
      : selection?.kind === 'breakout' ? draft.aiPage.breakoutLayers?.find(layer => layer.id === selection.id)?.homePanelId
        : undefined;
    if (!panelId || channelMode === 'per-use') return 0;
    const panel = draft.panels.find(item => item.id === panelId);
    if (!panel) return 0;
    const params = buildComicBreakoutParams(draft, panel);
    const info = novelaiSubscription.info;
    return estimateV45GenerationCost(params, (info?.tier ?? 3) >= 3, info?.usage?.isNegative === true);
  }, [channelMode, breakoutTarget, draft, selection, novelaiSubscription.info]);

  const handleGenerateBreakout = useCallback(async (subject: Pick<ComicBreakoutLayer, 'prompt' | 'negativePrompt' | 'excludeAnchorIdsOnRedraw'>) => {
    if (generationInFlightRef.current || !breakoutTarget) return;
    const page = draftRef.current;
    const { pageId, panelId, layer: previous } = breakoutTarget;
    const panel = page.panels.find(item => item.id === panelId);
    if (!panel || page.id !== pageId) {
      setBreakoutTarget(null);
      return;
    }
    generationInFlightRef.current = true;
    cancelRequestedRef.current = false;
    setGeneratingMode('breakout');
    try {
      const runtime = await getNaiRuntimeConfig().catch(() => null);
      const { params, prompt, negative } = buildComicBreakoutRequest(page, panel, subject, { forceEmptySeed, runtime });
      if (cancelRequestedRef.current) return;
      const pool = await prepareGenerationWithPool({
        model: params.model,
        estimatedCostWithOpus: estimateV45GenerationCost(params, true, false),
      });
      if (pool.pooled && !pool.ok) {
        notify(pool.message || t('Key 池当前无可用免费额度'), 'error');
        return;
      }
      const key = pool.pooled ? pool.key : readActiveApiKey();
      if (!key) {
        notify(t('请先在全局设置中配置 NovelAI API Key'), 'error');
        return;
      }
      const info = pool.pooled ? pool.info : novelaiSubscription.info;
      const exhausted = pool.pooled
        ? info?.usage?.isNegative === true
        : await usageForCostEstimate(info?.usage, () => novelaiSubscription.refresh(), params.model);
      const cost = getNaiChannelMode() === 'per-use' ? 0 : estimateV45GenerationCost(params, (info?.tier ?? 3) >= 3, exhausted);
      if (cancelRequestedRef.current) return;
      if (cost > 0 && !await confirmAction({
        rememberKey: 'comic.generation-paid',
        rememberScope: { cost, model: params.model },
        title: t('确认消耗 Anlas 生成透明前景'),
        message: t('本次生成预计消耗 {0}。确认后才会向 NovelAI 提交。', [formatGenerationCostLabel(cost, params.model)]),
        confirmLabel: t('消耗 {0} 点生成', [cost]),
        tone: 'danger',
      })) return;
      if (cancelRequestedRef.current || draftRef.current.id !== pageId) return;
      const descriptor = await buildGenerationJobDescriptor({
        operation: 'text-to-image',
        prompt, negative, params,
        forceEmptySeed,
        stream: generationStreamPreview,
        apiKey: key,
        approvedCost: cost,
        estimatedCost: cost,
        history: {
          basePrompt: prompt,
          subjectPrompt: subject.prompt,
          sourceChainId: page.styleChainId || 'comic',
          sourceChainName: `${t('破格前景')} · ${panel.name}`,
          sourceChainType: 'comic',
        },
      });
      const result = await runComicGenerationOnce(descriptor, key, t('破格前景'));
      if (result.status === 'failed') {
        notify(result.error || t('透明前景生成失败'), 'error');
        return;
      }
      if (result.status !== 'saved' || cancelRequestedRef.current) return;
      const { saved } = result;
      const image = {
        ...subject,
        imageUrl: saved.imageUrl,
        historyId: saved.id,
        seed: saved.params?.seed,
      };
      const created = { ...createComicBreakoutLayer(page, panel, image), excludeAnchorIdsOnRedraw: subject.excludeAnchorIdsOnRedraw };
      const targetId = previous?.id ?? created.id;
      commitPageUpdate(pageId, current => {
        const layers = current.aiPage.breakoutLayers ?? [];
        // 重新生成只替换同一图层的素材；等待期间被主动删除的图层不再复活。
        if (previous && !layers.some(item => item.id === previous.id)) return current;
        const next = previous
          ? layers.map(item => item.id === previous.id ? { ...item, ...image, imageUrl: created.imageUrl } : item)
          : [...layers, created];
        return { ...current, aiPage: { ...current.aiPage, breakoutLayers: next } };
      });
      setBreakoutTarget(null);
      if (draftRef.current.id === pageId && draftRef.current.aiPage.breakoutLayers?.some(item => item.id === targetId)) {
        setHiddenIds(ids => { const copy = new Set(ids); copy.delete(targetId); return copy; });
        handleSelectWithTab({ kind: 'breakout', id: targetId });
        setMobileInspectorOpen(false);
      }
    } catch (error) {
      if (!cancelRequestedRef.current) notify(error instanceof Error ? t(error.message) : t('透明前景生成失败'), 'error');
    } finally {
      generationInFlightRef.current = false;
      setGeneratingMode(null);
    }
  }, [breakoutTarget, commitPageUpdate, confirmAction, forceEmptySeed, generationStreamPreview, handleSelectWithTab, notify, novelaiSubscription, runComicGenerationOnce]);

  // 估算当前整页（含自动拆分区）总费用，与右侧操作台生成条保持一致。
  const estimatedCost = useMemo(() => {
    if (channelMode === 'per-use') return 0;
    const plan = planComicPageZones(draft);
    const opusTier = novelaiSubscription.info?.tier ?? 3;
    const exhausted = novelaiSubscription.info?.usage?.isNegative === true;
    let total = 0;
    for (const zone of plan.zones) {
      const compiled = buildComicPageZoneRequest(draft, zone, plan.zones.length, { forceEmptySeed });
      total += compiled.operation === 'text-to-image'
        ? estimateV45GenerationCost(compiled.params, opusTier >= 3, exhausted)
        : estimateImageEditCost(compiled.params, 'inpaint', compiled.lockConfig.strength, false, opusTier, exhausted);
    }
    return total;
  }, [channelMode, draft, forceEmptySeed, novelaiSubscription.info]);

  // 核心：整页生成（V5 Infill Variant C+ 精准锁框，超限自动拆双区并无缝拼合）
  const handleGeneratePage = useCallback(async (options?: {
    agent?: boolean;
    agentPermissionMode?: AgentPermissionMode;
    requestId?: string;
    signal?: AbortSignal;
  }): Promise<ComicAgentGeneratePageResult> => {
    const requestId = typeof options?.requestId === 'string' && options.requestId.trim() ? options.requestId.trim() : undefined;
    const isAgent = options?.agent === true;
    const agentPermissionMode = options?.agentPermissionMode ?? 'standard';
    if (isAgent && agentPermissionMode === 'read_only') {
      return {
        ok: false,
        outcome: 'blocked',
        requestId,
        pageId: draftRef.current.id,
        error: '当前为只读权限，不能生成漫画图片',
      };
    }

    const runGeneration = async (): Promise<ComicAgentGeneratePageResult> => {
      const fail = (error: string): ComicAgentGeneratePageResult => {
        notify(error, 'error');
        return { ok: false, outcome: 'failed', requestId, pageId: draftRef.current.id, error };
      };
      const cancelled = (cost: number, zones: number): ComicAgentGeneratePageResult => ({
        ok: false,
        outcome: 'cancelled',
        requestId,
        pageId: draftRef.current.id,
        zoneCount: zones,
        estimatedCost: cost,
      });
      if (options?.signal?.aborted) return cancelled(0, 0);
      if (generationInFlightRef.current || generatingMode) {
        return fail(t('当前已有分镜格或整页正在生成，请等待完成'));
      }
      generationInFlightRef.current = true;
      const originPageId = draftRef.current.id;
      let zoneCount = 0;
      let estimatedCost = 0;
      try {
        const currentDraft = draftRef.current;
        const runtime = await getNaiRuntimeConfig().catch(() => null);
        const plan = planComicPageZones(currentDraft);
        const resolvedOp = resolveComicPageOperation(currentDraft);
        if (resolvedOp.operation === 'inpaint' && !plan.totalPanels) {
          return fail(t('当前页面还没有分镜格'));
        }
        zoneCount = plan.zones.length;
        if (plan.overallLevel === 'hard-exceeded') {
          return fail(t('当前页面分镜或定位点过多，已超出单页生成上限，请先精简后再生成'));
        }
        const hasAnyPrompt = Boolean(
          currentDraft.globalBasePrompt.trim()
          || currentDraft.panels.some(panel => (
            panel.prompt.trim()
            || panel.anchors.some(anchor => anchor.enabled && (anchor.prompt.trim() || anchor.bubbleText?.trim()))
          )),
        );
        if (!hasAnyPrompt) {
          return fail(t('请先填写全页画风或分镜描述后再生成'));
        }

        const sharedSeed = currentDraft.seed ?? Math.floor(Math.random() * 4294967295);
        const effectiveSeed = forceEmptySeed ? undefined : sharedSeed;
        const compiledZones = plan.zones.map(zone => ({
          zone,
          compiled: buildComicPageZoneRequest(currentDraft, zone, plan.zones.length, {
            sharedSeed: effectiveSeed,
            forceEmptySeed,
            runtime,
          }),
        }));
        const firstCompiled = compiledZones[0].compiled;
        const estimateZoneCost = (
          compiled: typeof firstCompiled,
          opusTier: number,
          usageExhausted: boolean,
        ): number => {
          if (compiled.operation === 'text-to-image') {
            return estimateV45GenerationCost(compiled.params, opusTier >= 3, usageExhausted);
          }
          return estimateImageEditCost(compiled.params, 'inpaint', compiled.lockConfig.strength, false, opusTier, usageExhausted);
        };

        let submitKey = readActiveApiKey();
        const opusBaseCost = compiledZones.reduce((sum, item) => sum + estimateZoneCost(item.compiled, 3, false), 0);
        const poolCheck = await prepareGenerationWithPool({
          model: firstCompiled.params.model,
          estimatedCostWithOpus: opusBaseCost,
        });
        if (poolCheck.pooled) {
          if (!poolCheck.ok) {
            return fail(poolCheck.message || t('Key 池当前无可用免费额度'));
          }
          submitKey = poolCheck.key;
        }
        if (!submitKey) {
          return fail(t('请先在全局设置中配置 NovelAI API Key'));
        }

        const perUseChannel = getNaiChannelMode() === 'per-use';
        const opusTier = poolCheck.pooled ? (poolCheck.info?.tier ?? 3) : (novelaiSubscription.info?.tier ?? 3);
        const exhausted = poolCheck.pooled
          ? poolCheck.info?.usage?.isNegative === true
          : await usageForCostEstimate(novelaiSubscription.info?.usage, () => novelaiSubscription.refresh(), firstCompiled.params.model);
        const zoneCosts = compiledZones.map(item => (perUseChannel ? 0 : estimateZoneCost(item.compiled, opusTier, exhausted)));
        const totalCost = zoneCosts.reduce((sum, value) => sum + value, 0);
        estimatedCost = totalCost;
        zoneCount = compiledZones.length;

        if (isAgent) {
          if (agentPermissionMode !== 'full' && (totalCost > 0 || zoneCount > 1)) {
            const approved = await confirmAction({
              ...(totalCost > 0
                ? {
                  rememberKey: 'comic.generation-paid',
                  rememberScope: { cost: totalCost, model: firstCompiled.params.model },
                  tone: 'danger' as const,
                }
                : {}),
              title: totalCost > 0 ? t('确认消耗 Anlas 生成漫画整页') : t('确认生成漫画整页'),
              message: t('本次生成分为 {0} 区，预计消耗 {1}。确认后才会向 NovelAI 提交。', [
                zoneCount,
                formatGenerationCostLabel(totalCost, firstCompiled.params.model),
              ]),
              confirmLabel: totalCost > 0
                ? t('消耗 {0} 点生成', [totalCost])
                : t('生成 {0} 区', [zoneCount]),
            });
            if (!approved) return cancelled(totalCost, zoneCount);
          }
        } else if (totalCost > 0) {
          const approved = await confirmAction({
            rememberKey: 'comic.generation-paid',
            rememberScope: { cost: totalCost, model: firstCompiled.params.model },
            title: t('确认消耗 Anlas 生成漫画整页'),
            message: t('本次生成预计消耗 {0}。确认后才会向 NovelAI 提交。', [formatGenerationCostLabel(totalCost, firstCompiled.params.model)]),
            confirmLabel: t('消耗 {0} 点生成', [totalCost]),
            tone: 'danger',
          });
          if (!approved) return cancelled(totalCost, zoneCount);
        }

        if (plan.autoSplitTriggered) {
          notify(`当前页面分镜或定位点较多，已自动拆分为 ${plan.zones.length} 区生成并无缝拼合`, 'success');
        }
        const firstWarning = compiledZones.find(item => item.compiled.warnings.length > 0)?.compiled.warnings[0];
        if (firstWarning) notify(firstWarning);

        const resultBook = booksRef.current.find(book => book.id === activeBookIdRef.current)
          || booksRef.current.find(book => book.pages.some(page => page.id === originPageId));
        const resultBookId = resultBook?.id || activeBookIdRef.current;
        const resultPageNumber = Math.max(
          1,
          (resultBook?.pages.findIndex(page => page.id === originPageId) ?? 0) + 1,
        );
        const currentLayoutLockMode: ComicAiLayoutLockMode = currentDraft.aiPage?.layoutLockMode === 'txt2img' ? 'txt2img' : 'infill';

        cancelRequestedRef.current = false;
        setGeneratingMode('page');
        setGeneratingPanelId(null);
        setZoneProgressPrefix(plan.zones.length > 1 ? `第 1/${plan.zones.length} 区 · ` : '');
        try {
          const savedZones: LocalGenItem[] = [];
          for (let index = 0; index < compiledZones.length; index += 1) {
            if (cancelRequestedRef.current || options?.signal?.aborted) break;
            const { zone, compiled } = compiledZones[index];
            if (plan.zones.length > 1) {
              setZoneProgressPrefix(`第 ${index + 1}/${plan.zones.length} 区 · `);
            }
            const zoneCost = zoneCosts[index] ?? 0;
            const history = {
              basePrompt: compiled.prompt,
              subjectPrompt: currentDraft.title,
              sourceChainId: currentDraft.styleChainId || 'comic',
              sourceChainName: `漫画整页 · ${currentDraft.title || '未命名'}`,
              sourceChainType: 'comic' as const,
            };
            let descriptor: GenerationJobDescriptor;
            if (compiled.operation === 'inpaint') {
              const infillTpl = await renderComicZoneInfillTemplate(currentDraft, { resolution: zone.resolution, rect: zone.rect }, { seed: effectiveSeed });
              descriptor = await buildGenerationJobDescriptor({
                operation: 'inpaint',
                prompt: compiled.prompt,
                negative: compiled.negative,
                params: compiled.params,
                approvedCost: zoneCost,
                stream: generationStreamPreview,
                forceEmptySeed,
                apiKey: submitKey,
                estimatedCost: zoneCost,
                edit: {
                  image: infillTpl.baseDataUrl,
                  mask: infillTpl.maskDataUrl,
                  strength: compiled.lockConfig.strength,
                  noise: compiled.lockConfig.noise,
                  focused: false,
                },
                history,
              }, infillTpl.preparedEdit);
            } else {
              descriptor = await buildGenerationJobDescriptor({
                operation: 'text-to-image',
                prompt: compiled.prompt,
                negative: compiled.negative,
                params: compiled.params,
                approvedCost: zoneCost,
                stream: generationStreamPreview,
                forceEmptySeed,
                apiKey: submitKey,
                estimatedCost: zoneCost,
                history,
              });
            }
            const run = await runComicGenerationOnce(descriptor, submitKey, plan.zones.length > 1 ? `第 ${index + 1} 区` : '整页');
            if (run.status === 'failed') {
              return fail(run.error || t('整页生成失败'));
            }
            if (run.status !== 'saved') return cancelled(totalCost, zoneCount);
            savedZones.push(run.saved);
            if (plan.zones.length > 1 && index === 0) {
              // 双区生成中先写回第 1 区，后续取消或第 2 区失败也不丢失已计费结果
              const zone0Img: ComicAiGeneratedPageImage = {
                url: run.saved.imageUrl,
                historyId: run.saved.id,
                width: run.saved.params?.width || compiled.params.width,
                height: run.saved.params?.height || compiled.params.height,
              };
              commitPageUpdate(originPageId, cur => {
                const next: ComicPageDraft = {
                  ...cur,
                  aiPage: {
                    ...cur.aiPage,
                    zoneImages: { ...cur.aiPage.zoneImages, '0': zone0Img },
                  },
                };
                revokeRemovedFallbackUrls(cur, next);
                return next;
              }, true);
            }
          }

          if (savedZones.length !== compiledZones.length) return cancelled(totalCost, zoneCount);
          const zoneImages: ComicAiGeneratedPageImage[] = compiledZones.map((item, index) => {
            const saved = savedZones[index];
            return {
              url: saved.imageUrl,
              historyId: saved.id,
              width: saved.params?.width || item.compiled.params.width,
              height: saved.params?.height || item.compiled.params.height,
            };
          });

          if (zoneImages.length === 1) {
            const finalImg = zoneImages[0];
            commitPageUpdate(originPageId, cur => {
              const next: ComicPageDraft = {
                ...cur,
                aiPage: {
                  ...cur.aiPage,
                  generatedPageImage: { ...finalImg },
                  originalGeneratedPageImage: cur.aiPage.originalGeneratedPageImage
                    ? { ...cur.aiPage.originalGeneratedPageImage }
                    : { ...finalImg },
                  zoneImages: undefined,
                },
              };
              revokeRemovedFallbackUrls(cur, next);
              return next;
            }, true);
            notify(t('整页生成完成并已填入画布'));
            return {
              ok: true,
              outcome: 'completed',
              requestId,
              pageId: originPageId,
              bookId: resultBookId,
              pageNumber: resultPageNumber,
              layoutLockMode: currentLayoutLockMode,
              operation: resolvedOp.operation,
              zoneCount,
              estimatedCost: totalCost,
              historyId: finalImg.historyId,
              historyIds: finalImg.historyId ? [finalImg.historyId] : [],
              finalImage: {
                url: finalImg.url,
                width: finalImg.width || currentDraft.width,
                height: finalImg.height || currentDraft.height,
              },
            };
          }

          if (zoneImages.length === 2) {
            const [z0, z1] = zoneImages;
            const stitchBg = currentDraft.aiPage?.gutterStyle === 'black-flashback' ? '#08080a' : '#ffffff';
            const stitchedBlob = await stitchComicZoneImages(
              [z0.url, z1.url],
              plan.effectiveSplit as 'dual-vertical' | 'dual-horizontal',
              plan.splitRatio,
              currentDraft.width,
              currentDraft.height,
              stitchBg,
              currentDraft.gutterPx,
              resolvedOp.operation === 'inpaint',
            );
            const zoneHistoryIds = [z0.historyId, z1.historyId].filter((id): id is string => Boolean(id));
            let finalImg: ComicAiGeneratedPageImage;
            try {
              const persisted = await localHistory.add(
                stitchedBlob,
                firstCompiled.prompt,
                { ...firstCompiled.params, width: currentDraft.width, height: currentDraft.height },
                firstCompiled.negative,
                {
                  basePrompt: firstCompiled.prompt,
                  subjectPrompt: currentDraft.title,
                  sourceChainId: currentDraft.styleChainId || 'comic',
                  sourceChainName: `漫画整页 · ${currentDraft.title || '未命名'}`,
                  sourceChainType: 'comic',
                },
              );
              finalImg = {
                url: persisted.imageUrl || trackFallbackBlobUrl(URL.createObjectURL(stitchedBlob)),
                historyId: persisted.id,
                width: currentDraft.width,
                height: currentDraft.height,
                zoneHistoryIds,
              };
            } catch {
              finalImg = {
                url: trackFallbackBlobUrl(URL.createObjectURL(stitchedBlob)),
                width: currentDraft.width,
                height: currentDraft.height,
                zoneHistoryIds,
              };
            }
            commitPageUpdate(originPageId, cur => {
              const next: ComicPageDraft = {
                ...cur,
                aiPage: {
                  ...cur.aiPage,
                  generatedPageImage: { ...finalImg },
                  originalGeneratedPageImage: cur.aiPage.originalGeneratedPageImage
                    ? { ...cur.aiPage.originalGeneratedPageImage }
                    : { ...finalImg },
                  zoneImages: { '0': z0, '1': z1 },
                },
              };
              revokeRemovedFallbackUrls(cur, next);
              return next;
            }, true);
            notify(t('整页已拆分双区生成并无缝拼合完成'));
            const historyIds = [
              ...zoneHistoryIds,
              ...(finalImg.historyId && !zoneHistoryIds.includes(finalImg.historyId) ? [finalImg.historyId] : []),
            ];
            return {
              ok: true,
              outcome: 'completed',
              requestId,
              pageId: originPageId,
              bookId: resultBookId,
              pageNumber: resultPageNumber,
              layoutLockMode: currentLayoutLockMode,
              operation: resolvedOp.operation,
              zoneCount,
              estimatedCost: totalCost,
              historyId: finalImg.historyId,
              historyIds,
              finalImage: {
                url: finalImg.url,
                width: finalImg.width || currentDraft.width,
                height: finalImg.height || currentDraft.height,
              },
            };
          }
          return fail(t('整页生成失败'));
        } catch (error) {
          if (options?.signal?.aborted) return cancelled(totalCost, zoneCount);
          return fail(error instanceof Error ? error.message : t('整页生成失败'));
        } finally {
          setZoneProgressPrefix('');
          setGeneratingMode(null);
          setGeneratingPanelId(null);
        }
      } catch (error) {
        if (options?.signal?.aborted) return cancelled(estimatedCost, zoneCount);
        return fail(error instanceof Error ? error.message : t('整页生成失败'));
      } finally {
        generationInFlightRef.current = false;
      }
    };

    if (isAgent && requestId) {
      const pending = generationRequestPromisesRef.current;
      const cached = pending.get(requestId);
      if (cached) return cached;
      const promise = runGeneration().then(result => {
        const map = generationRequestPromisesRef.current;
        if (result.outcome === 'completed') {
          map.set(requestId, Promise.resolve(result));
          while (map.size > 20) {
            const oldest = map.keys().next().value;
            if (oldest === undefined) break;
            map.delete(oldest);
          }
        } else {
          map.delete(requestId);
        }
        return result;
      }, error => {
        generationRequestPromisesRef.current.delete(requestId);
        throw error;
      });
      pending.set(requestId, promise);
      return promise;
    }
    return runGeneration();
  }, [commitPageUpdate, confirmAction, forceEmptySeed, generatingMode, generationStreamPreview, notify, novelaiSubscription, revokeRemovedFallbackUrls, runComicGenerationOnce, trackFallbackBlobUrl]);

  // 保留整页上下文，仅将目标格等比修边后回贴。
  const handleRedrawPanel = useCallback(async (panelId: string, strength: number) => {
    if (generationInFlightRef.current || generatingMode) {
      notify(t('当前已有分镜格或整页正在生成，请等待完成'), 'error');
      return;
    }
    generationInFlightRef.current = true;
    const originPageId = draftRef.current.id;
    try {
    const currentDraft = draftRef.current;
    const basePageImage = currentDraft.aiPage?.generatedPageImage;
    const panel = currentDraft.panels.find(p => p.id === panelId);
    if (!basePageImage?.url || !panel) {
      notify(t('请先生成整页后再重绘本格'), 'error');
      return;
    }

    const runtime = await getNaiRuntimeConfig().catch(() => null);
    let loaded: { dataUrl: string; width: number; height: number };
    try {
      loaded = await loadImageAsDataUrl(basePageImage.url);
    } catch (error) {
      notify(error instanceof Error ? error.message : t('单格重绘失败'), 'error');
      return;
    }
    const compiled = buildComicPanelInpaintRequest(currentDraft, panel, {
      strength,
      baseWidth: loaded.width,
      baseHeight: loaded.height,
      forceEmptySeed,
      runtime,
    });
    if (compiled.guard.level === 'hard-exceeded') {
      notify(t('单次生图最多 24 个定位点，请先精简定位点'), 'error');
      return;
    }
    const pageWidth = loaded.width;
    const pageHeight = loaded.height;
    let submitKey = readActiveApiKey();
    const opusBaseCost = estimateImageEditCost(
      compiled.params,
      'inpaint',
      compiled.strength,
      false,
      3,
      false,
      { width: pageWidth, height: pageHeight },
    );
    const poolCheck = await prepareGenerationWithPool({
      model: compiled.params.model,
      estimatedCostWithOpus: opusBaseCost,
    });
    if (poolCheck.pooled) {
      if (!poolCheck.ok) {
        notify(poolCheck.message || t('Key 池当前无可用免费额度'), 'error');
        return;
      }
      submitKey = poolCheck.key;
    }
    if (!submitKey) {
      notify(t('请先在全局设置中配置 NovelAI API Key'), 'error');
      return;
    }

    const perUseChannel = getNaiChannelMode() === 'per-use';
    const opusTier = poolCheck.pooled ? (poolCheck.info?.tier ?? 3) : (novelaiSubscription.info?.tier ?? 3);
    const exhausted = poolCheck.pooled
      ? poolCheck.info?.usage?.isNegative === true
      : await usageForCostEstimate(novelaiSubscription.info?.usage, () => novelaiSubscription.refresh(), compiled.params.model);
    const cost = perUseChannel ? 0 : estimateImageEditCost(
      compiled.params,
      'inpaint',
      compiled.strength,
      false,
      opusTier,
      exhausted,
      { width: pageWidth, height: pageHeight },
    );

    if (cost > 0) {
      const approved = await confirmAction({
        rememberKey: 'comic.generation-paid',
        rememberScope: { cost, model: compiled.params.model },
        title: t('确认消耗 Anlas 重绘分镜格'),
        message: t('本次重绘预计消耗 {0}。确认后才会向 NovelAI 提交。', [formatGenerationCostLabel(cost, compiled.params.model)]),
        confirmLabel: t('消耗 {0} 点重绘', [cost]),
        tone: 'danger',
      });
      if (!approved) return;
    }

    if (compiled.warnings.length > 0) {
      notify(compiled.warnings[0]);
    }

    cancelRequestedRef.current = false;
    setGeneratingMode('panel');
    setGeneratingPanelId(panelId);
    setZoneProgressPrefix('');
    try {
      const preparedInpaint = await prepareComicPanelInpaintEdit({
        baseDataUrl: loaded.dataUrl,
        baseWidth: loaded.width,
        baseHeight: loaded.height,
        panel,
        panels: currentDraft.panels,
        pageWidth: currentDraft.width,
        pageHeight: currentDraft.height,
        strength: compiled.strength,
        isFlashback: currentDraft.aiPage.gutterStyle === 'black-flashback',
      });
      const descriptor = await buildGenerationJobDescriptor({
        operation: 'inpaint',
        prompt: compiled.prompt,
        negative: compiled.negative,
        params: compiled.params,
        approvedCost: cost,
        stream: generationStreamPreview,
        forceEmptySeed,
        apiKey: submitKey,
        estimatedCost: cost,
        edit: {
          image: preparedInpaint.image,
          mask: preparedInpaint.mask,
          strength: compiled.strength,
          noise: 0,
          focused: false,
        },
        history: {
          basePrompt: compiled.prompt,
          subjectPrompt: panel.prompt,
          sourceChainId: currentDraft.styleChainId || 'comic',
          sourceChainName: `漫画重绘 · ${panel.name}`,
          sourceChainType: 'comic',
        },
      }, preparedInpaint);

      const run = await runComicGenerationOnce(descriptor, submitKey, `「${panel.name}」`);
      if (run.status === 'saved') {
        const { saved } = run;
        const nextPageImage: ComicAiGeneratedPageImage = {
          url: saved.imageUrl,
          historyId: saved.id,
          width: pageWidth,
          height: pageHeight,
        };
        let applied = false;
        commitPageUpdate(originPageId, cur => {
          if (cur.aiPage.generatedPageImage?.url !== basePageImage.url || !cur.panels.some(p => p.id === panelId)) return cur;
          applied = true;
          if (draftRef.current.id === originPageId) {
            const { generatedPageImage, originalGeneratedPageImage, zoneImages } = cur.aiPage;
            setLastRedraw({ pageId: originPageId, panelId, after: nextPageImage.url,
              before: { generatedPageImage, originalGeneratedPageImage, zoneImages } });
            setMobileInspectorOpen(false);
          }
          const next: ComicPageDraft = {
            ...cur,
            aiPage: {
              ...cur.aiPage,
              generatedPageImage: { ...nextPageImage },
              originalGeneratedPageImage: cur.aiPage.originalGeneratedPageImage
                ? { ...cur.aiPage.originalGeneratedPageImage }
                : (cur.aiPage.generatedPageImage ? { ...cur.aiPage.generatedPageImage } : undefined),
              zoneImages: undefined,
            },
          };
          revokeRemovedFallbackUrls(cur, next);
          return next;
        }, true);
        notify(applied ? t('「{0}」重绘完成', [panel.name]) : t('底图或画格已变更，重绘结果已存入历史'));
      } else if (run.status === 'failed') {
        notify(run.error || t('单格重绘失败'), 'error');
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('单格重绘失败'), 'error');
    } finally {
      setZoneProgressPrefix('');
      setGeneratingMode(null);
      setGeneratingPanelId(null);
    }
    } finally {
      generationInFlightRef.current = false;
    }
  }, [commitPageUpdate, confirmAction, forceEmptySeed, generatingMode, generationStreamPreview, notify, novelaiSubscription, revokeRemovedFallbackUrls, runComicGenerationOnce]);

  // 整页底图统一落盘：优先上传 R2 获取短 URL，离线/访客环境才退回压缩后的 JPEG data URL
  const persistComicPageBlob = useCallback(async (blob: Blob, filename?: string): Promise<string> => {
    try {
      const uploaded = await api.uploadFile(
        new File([blob], filename || 'comic-page.png', { type: blob.type || 'image/png' }),
        'comic-pages',
      ) as { url?: string } | null;
      if (uploaded?.url) return uploaded.url;
    } catch {
      // 上传失败回退 data URL，保证离线仍可落盘
    }
    return compressFallbackPageImageToDataUrl(blob);
  }, []);

  // 气泡洗白 / 智能消统一写回：单笔提交保证一次 Ctrl+Z 撤销，并留底首次整页原图
  const commitCleanedPageResult = useCallback(async (
    source: ComicPageDraft,
    resultBlob: Blob,
    width: number,
    height: number,
    textPlacement?: TextPlacement,
  ) => {
    const url = await persistComicPageBlob(resultBlob);
    const lettering = textPlacement
      ? createLettering(source, { x: textPlacement.cx, y: textPlacement.cy }, textPlacement)
      : null;
    let applied = false;
    commitPageUpdate(source.id, cur => {
      if (source.aiPage.generatedPageImage?.url !== cur.aiPage.generatedPageImage?.url
        || source.width !== cur.width || source.height !== cur.height) return cur;
      applied = true;
      const next: ComicPageDraft = {
        ...cur,
        aiPage: {
          ...cur.aiPage,
          generatedPageImage: { url, width, height },
          originalGeneratedPageImage: cur.aiPage.originalGeneratedPageImage
            ? { ...cur.aiPage.originalGeneratedPageImage }
            : (cur.aiPage.generatedPageImage ? { ...cur.aiPage.generatedPageImage } : undefined),
          zoneImages: undefined,
        },
        texts: lettering ? [...cur.texts, lettering.item] : cur.texts,
      };
      revokeRemovedFallbackUrls(cur, next);
      return next;
    }, true);
    if (!applied) throw new Error(t('底图已更换，请重新操作'));
    if (lettering && draftRef.current.id === source.id) {
      editNewLettering('text', lettering.item.id, lettering.candidates);
    }
  }, [commitPageUpdate, createLettering, editNewLettering, persistComicPageBlob, revokeRemovedFallbackUrls]);

  // 整页底图管理：上传、选历史图、恢复首次原图、清除整页成图
  const handleUploadPageImage = useCallback(async (file: File) => {
    const originPage = draftRef.current;
    const originPageId = originPage.id;
    try {
      const url = await persistComicPageBlob(file, file.name || 'comic-page.png');
      if (!url) return;
      let width = originPage.width;
      let height = originPage.height;
      try {
        const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve({ w: img.naturalWidth || width, h: img.naturalHeight || height });
          img.onerror = () => reject(new Error('load failed'));
          img.src = url;
        });
        width = dims.w;
        height = dims.h;
      } catch {
        // 回退页面像素维度
      }
      commitPageUpdate(originPageId, cur => {
        const next: ComicPageDraft = {
          ...cur,
          aiPage: {
            ...cur.aiPage,
            generatedPageImage: { url, width, height },
            originalGeneratedPageImage: undefined,
            zoneImages: undefined,
          },
        };
        revokeRemovedFallbackUrls(cur, next);
        return next;
      }, true);
      notify(t('已载入整页底图'));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('读取图片文件失败'), 'error');
    }
  }, [commitPageUpdate, notify, persistComicPageBlob, revokeRemovedFallbackUrls]);

  const handleCleanBubbleAtPoint = useCallback(async (point: { x: number; y: number }) => {
    if (cleaningInFlightRef.current) return;
    const page = draftRef.current;
    const imageUrl = page.aiPage.generatedPageImage?.url;
    if (!imageUrl) {
      notify(t('请先生成或上传整页底图后再洗白气泡'), 'error');
      return;
    }
    cleaningInFlightRef.current = true;
    setCleaningInProgress(true);
    try {
      const result = await cleanComicBubbleAtPoint(imageUrl, point, page.width, page.height);
      if (!result.ok || !result.blob || !result.width || !result.height) {
        if (result.reason === 'bubble-open') {
          notify(t('气泡未闭合，请改用拉框洗字或「智能消」'), 'error');
        } else if (result.reason === 'no-bubble') {
          notify(t('未找到可洗白的气泡，请改用「智能消」'), 'error');
        } else if (result.reason === 'load-failed') {
          notify(t('加载整页底图失败，请稍后重试'), 'error');
        } else {
          notify(t('未找到可洗白的区域，请改用拉框洗字或「智能消」'), 'error');
        }
        return;
      }
      await commitCleanedPageResult(
        page,
        result.blob,
        result.width,
        result.height,
        autoAddTextAfterClean ? result.textPlacement : undefined,
      );
      notify(t('已洗白气泡'), 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : t('洗白气泡失败'), 'error');
    } finally {
      cleaningInFlightRef.current = false;
      setCleaningInProgress(false);
    }
  }, [autoAddTextAfterClean, commitCleanedPageResult, notify]);

  const handleCleanBubbleInRect = useCallback(async (rect: { x: number; y: number; width: number; height: number }) => {
    if (cleaningInFlightRef.current) return;
    const page = draftRef.current;
    const imageUrl = page.aiPage.generatedPageImage?.url;
    if (!imageUrl) {
      notify(t('请先生成或上传整页底图后再洗白气泡'), 'error');
      return;
    }
    cleaningInFlightRef.current = true;
    setCleaningInProgress(true);
    try {
      const result = await cleanComicBubbleInRect(imageUrl, rect, page.width, page.height);
      if (!result.ok || !result.blob || !result.width || !result.height) {
        if (result.reason === 'load-failed') {
          notify(t('加载整页底图失败，请稍后重试'), 'error');
        } else {
          notify(t('框内未找到可洗白的文字'), 'error');
        }
        return;
      }
      await commitCleanedPageResult(
        page,
        result.blob,
        result.width,
        result.height,
        autoAddTextAfterClean ? result.textPlacement : undefined,
      );
      notify(t('已洗白框内文字'), 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : t('洗白框内文字失败'), 'error');
    } finally {
      cleaningInFlightRef.current = false;
      setCleaningInProgress(false);
    }
  }, [autoAddTextAfterClean, commitCleanedPageResult, notify]);

  const handleCommitLamaEraseStroke = useCallback(async (points: ComicPoint[], size: number) => {
    if (cleaningInFlightRef.current) return;
    const page = draftRef.current;
    const imageUrl = page.aiPage.generatedPageImage?.url;
    if (!imageUrl) {
      notify(t('请先生成或上传整页底图后再使用智能消'), 'error');
      return;
    }
    if (!lamaStatus?.downloaded) {
      cleaningInFlightRef.current = true;
      try {
        const latestStatus = await getComicInpaintStatus();
        setLamaStatus(latestStatus);
        if (!latestStatus.downloaded) {
          notify(t('请先下载 LaMa 智能消除模型'), 'error');
          return;
        }
      } catch {
        notify(t('请先下载 LaMa 智能消除模型'), 'error');
        return;
      } finally {
        cleaningInFlightRef.current = false;
      }
    }
    cleaningInFlightRef.current = true;
    setCleaningInProgress(true);
    try {
      const { imageBlob, maskBlob, width, height } = await renderLamaEraseInputs(
        imageUrl,
        points,
        size,
        page.width,
        page.height,
      );
      const resultBlob = await eraseComicRegionWithLama(imageBlob, maskBlob);
      await commitCleanedPageResult(page, resultBlob, width, height);
      notify(t('智能消除完成（Ctrl+Z 可撤销）'), 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : t('智能消除失败'), 'error');
    } finally {
      cleaningInFlightRef.current = false;
      setCleaningInProgress(false);
      void getComicInpaintStatus().then(setLamaStatus).catch(() => { /* 状态刷新失败不阻塞收尾 */ });
    }
  }, [commitCleanedPageResult, lamaStatus, notify]);

  const handleSelectPageHistoryImage = useCallback((item: LocalGenItem) => {
    const originPageId = draftRef.current.id;
    commitPageUpdate(originPageId, cur => {
      const next: ComicPageDraft = {
        ...cur,
        aiPage: {
          ...cur.aiPage,
          generatedPageImage: {
            url: item.imageUrl,
            historyId: item.id,
            width: item.params?.width || cur.width,
            height: item.params?.height || cur.height,
          },
          originalGeneratedPageImage: undefined,
          zoneImages: undefined,
        },
      };
      revokeRemovedFallbackUrls(cur, next);
      return next;
    }, true);
    notify(t('已选用历史图片作为整页底图'));
  }, [commitPageUpdate, notify, revokeRemovedFallbackUrls]);

  const handleRestoreOriginalPageImage = useCallback(() => {
    const originPageId = draftRef.current.id;
    const origUrl = draftRef.current.aiPage?.originalGeneratedPageImage?.url;
    const currentUrl = draftRef.current.aiPage?.generatedPageImage?.url;
    if (!origUrl || origUrl === currentUrl) return;
    let restored = false;
    commitPageUpdate(originPageId, cur => {
      const original = cur.aiPage?.originalGeneratedPageImage;
      if (!original?.url || original.url === cur.aiPage?.generatedPageImage?.url) return cur;
      restored = true;
      const next: ComicPageDraft = {
        ...cur,
        aiPage: {
          ...cur.aiPage,
          generatedPageImage: { ...original },
        },
      };
      revokeRemovedFallbackUrls(cur, next);
      return next;
    }, true);
    if (!restored) return;
    notify(t('已恢复首次生成的整页原图'));
  }, [commitPageUpdate, notify, revokeRemovedFallbackUrls]);

  const handleClearPageImage = useCallback(() => {
    const originPageId = draftRef.current.id;
    commitPageUpdate(originPageId, cur => {
      const next: ComicPageDraft = {
        ...cur,
        aiPage: {
          ...cur.aiPage,
          generatedPageImage: undefined,
          originalGeneratedPageImage: undefined,
          zoneImages: undefined,
        },
      };
      revokeRemovedFallbackUrls(cur, next);
      return next;
    }, true);
    notify(t('已清除整页成图'));
  }, [commitPageUpdate, notify, revokeRemovedFallbackUrls]);

  const handleCancelGeneration = useCallback(() => {
    cancelRequestedRef.current = true;
    if (activeSessionRef.current) {
      stopGenerationSeriesSession(activeSessionRef.current);
    }
  }, []);

  const handleExport = useCallback(async () => {
    setExporting(true);
    try {
      const receipt = await exportComicPageAndArchive(draft, {
        scale: comicPrefs.exportScale,
        format: comicPrefs.exportFormat,
      });
      if (receipt.archiveError) {
        notify(t('已导出 {0}（历史归档失败：{1}）', [receipt.filename, receipt.archiveError]), 'error');
      } else {
        notify(t('已导出 {0} 并归档至生成历史', [receipt.filename]));
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('导出 PNG 失败'), 'error');
    } finally {
      setExporting(false);
    }
  }, [comicPrefs.exportFormat, comicPrefs.exportScale, draft, notify]);

  // 第四期：两级漫画书架管理（作品/话 CRUD、多页新增/复制/排页/删除与批量打包导出 ZIP）
  const persistBooks = useCallback((nextBooks: ComicBook[], changedBook?: ComicBook, options?: ComicBookSaveOptions) => {
    booksRef.current = nextBooks;
    setBooks(nextBooks);
    writeLocalBookshelfCache(nextBooks);
    if (changedBook) {
      deletedBookIdsRef.current.delete(changedBook.id);
      const isActiveBook = changedBook.id === activeBookIdRef.current;
      const seqAtStart = editSequenceRef.current;
      const bookSeqAtStart = bumpBookMutation(changedBook.id);
      const saveOpts: ComicBookSaveOptions = options || (
        isActiveBook && typeof syncedRevisionRef.current === 'number'
          ? { expectedRevision: syncedRevisionRef.current }
          : {}
      );
      void comicBookshelfService.saveBook(changedBook, saveOpts).then(res => {
        if (res.syncedToServer) {
          if (deletedBookIdsRef.current.has(res.book.id)) return;
          setBookshelfSynced(true);
          const isStillActive = changedBook.id === activeBookIdRef.current;
          const isFresh = (bookMutationSeqRef.current.get(res.book.id) ?? 0) === bookSeqAtStart
            && (!isStillActive || editSequenceRef.current === seqAtStart);
          if (isStillActive) {
            if (typeof res.book.revision === 'number') {
              syncedRevisionRef.current = typeof syncedRevisionRef.current === 'number'
                ? Math.max(syncedRevisionRef.current, res.book.revision)
                : res.book.revision;
            }
            if (isFresh) hasUnsavedEditsRef.current = false;
            if (bookConflictRef.current?.bookId === changedBook.id) setBookConflict(null);
          }
          const prevBooks = booksRef.current;
          const exists = prevBooks.some(b => b.id === res.book.id);
          if (!exists) return;
          const next = prevBooks.map(b => {
            if (b.id !== res.book.id) return b;
            // 异步保存返回期间若本地又产生新编辑/结构变更，仅推进 revision，避免旧响应回滚最新画布/页表
            if (!isFresh) {
              const nextRev = typeof res.book.revision === 'number'
                ? Math.max(b.revision ?? 0, res.book.revision)
                : b.revision;
              return { ...b, revision: nextRev };
            }
            return res.book;
          });
          booksRef.current = next;
          setBooks(next);
          return;
        }
        if (res.conflict?.code === 'revision_conflict' && changedBook.id === activeBookIdRef.current) {
          setBookConflict({ ...res.conflict, bookId: changedBook.id });
          return;
        }
        if (res.error) notify(res.error, 'error');
      });
    }
  }, [bumpBookMutation, notify]);

  const switchToPage = useCallback((
    bookId: string,
    page: ComicPageDraft,
    options?: { persistLeaving?: 'server' | 'memory' | 'none' },
  ) => {
    const leaving = draftRef.current;
    if (bookId === activeBookIdRef.current && page.id === leaving.id) return;
    if (cleaningInFlightRef.current) {
      notify(t('正在智能修补中，请稍候再切页'), 'error');
      return;
    }
    if (generationInFlightRef.current || generatingMode) {
      notify(t('正在生成中，请先等待完成或取消后再切换页面'), 'error');
      return;
    }
    const persistLeaving = options?.persistLeaving ?? 'server';
    const source = booksRef.current.find(book => book.id === activeBookIdRef.current);
    const stored = source?.pages.find(item => item.id === leaving.id);
    // applyDraftChange 已把草稿即时同步进内存 books 以刷新缩略图，离页落盘必须结合 hasUnsavedEditsRef 判定，避免跨书切换漏保存
    const needsLeavingSync = Boolean(source && stored && (stored !== leaving || (persistLeaving === 'server' && hasUnsavedEditsRef.current)));
    if (source && needsLeavingSync) {
      const updated: ComicBook = {
        ...source,
        updatedAt: Date.now(),
        pages: source.pages.map(item => (item.id === leaving.id ? leaving : item)),
      };
      if (persistLeaving === 'server') {
        persistBooks(booksRef.current.map(book => (book.id === source.id ? updated : book)), updated);
      } else if (persistLeaving === 'memory') {
        // 只读权限下仅同步内存书架，保留当前页已读内容而不写回服务器。
        const nextBooks = booksRef.current.map(book => (book.id === source.id ? updated : book));
        booksRef.current = nextBooks;
        setBooks(nextBooks);
        writeLocalBookshelfCache(nextBooks);
      }
    }
    saveComicDraft(page);
    dirtyBeforeServerLoadRef.current = true;
    const isSwitchingBook = bookId !== activeBookIdRef.current;
    if (isSwitchingBook) {
      const targetBook = booksRef.current.find(b => b.id === bookId);
      syncedRevisionRef.current = typeof targetBook?.revision === 'number' ? targetBook.revision : undefined;
      hasUnsavedEditsRef.current = false;
      skipNextAutosaveRef.current = true;
      setBookConflict(null);
    } else if (persistLeaving !== 'server') {
      hasUnsavedEditsRef.current = false;
      skipNextAutosaveRef.current = true;
    }
    setActiveBookId(bookId);
    draftRef.current = page;
    latestComicDraftRef.current = page;
    setDraft(page);
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoStack([]);
    setRedoStack([]);
    setSelection(defaultPanelSelection(page.panels));
    writeActiveBookPointer(bookId, page.id);
    fitCanvasToViewport(page.width, page.height);
  }, [fitCanvasToViewport, generatingMode, notify, persistBooks]);

  // 冲突恢复 1：加载另一标签页的最新版本（丢弃本页冲突改写）
  const handleResolveConflictLoadLatest = useCallback(async () => {
    const conflict = bookConflictRef.current;
    if (!conflict) return;
    setResolvingConflict(true);
    try {
      let latest = conflict.latestBook;
      if (!latest) {
        const { books: loaded, syncedToServer } = await comicBookshelfService.loadBooks();
        if (syncedToServer) setBookshelfSynced(true);
        latest = loaded.find(b => b.id === conflict.bookId);
        if (loaded.length > 0) setBooks(loaded);
      }
      if (!latest) {
        notify(t('未找到最新作品版本'), 'error');
        return;
      }
      const nextPage = latest.pages.find(p => p.id === draftRef.current.id) || latest.pages[0];
      syncedRevisionRef.current = typeof latest.revision === 'number' ? latest.revision : undefined;
      hasUnsavedEditsRef.current = false;
      skipNextAutosaveRef.current = true;
      setBookConflict(null);
      setBooks(prev => {
        const exists = prev.some(b => b.id === latest!.id);
        return exists ? prev.map(b => (b.id === latest!.id ? latest! : b)) : [latest!, ...prev];
      });
      upsertBookInLocalCache(latest);
      if (nextPage) {
        draftRef.current = nextPage;
        setDraft(nextPage);
        saveComicDraft(nextPage);
        writeActiveBookPointer(latest.id, nextPage.id);
        setSelection(defaultPanelSelection(nextPage.panels));
      }
      notify(t('已加载最新内容'));
    } finally {
      setResolvingConflict(false);
    }
  }, [notify]);

  // 冲突恢复 2：以当前编辑内容强制覆盖保存
  const handleResolveConflictForceOverwrite = useCallback(async () => {
    const conflict = bookConflictRef.current;
    if (!conflict) return;
    setResolvingConflict(true);
    try {
      const existing = booksRef.current.find(b => b.id === conflict.bookId);
      if (!existing) return;
      const currentDraft = draftRef.current;
      const idx = existing.pages.findIndex(p => p.id === currentDraft.id);
      const nextPages = idx >= 0
        ? existing.pages.map((p, i) => (i === idx ? currentDraft : p))
        : [...existing.pages, currentDraft];
      const updatedBook: ComicBook = { ...existing, pages: nextPages, updatedAt: Date.now() };
      const res = await flushBookSave(updatedBook, { forceOverwrite: true });
      if (res?.syncedToServer) {
        setBookConflict(null);
        notify(t('已覆盖保存当前版本'));
      } else if (res?.error) {
        notify(res.error, 'error');
      }
    } finally {
      setResolvingConflict(false);
    }
  }, [flushBookSave, notify]);

  // 冲突恢复 3：将当前编辑内容另存为副本作品，原作品保留另一标签页版本
  const handleResolveConflictSaveAsCopy = useCallback(async () => {
    const conflict = bookConflictRef.current;
    if (!conflict) return;
    setResolvingConflict(true);
    try {
      const existing = booksRef.current.find(b => b.id === conflict.bookId);
      const currentDraft = draftRef.current;
      const sourcePages = existing?.pages.length
        ? existing.pages.map(p => (p.id === currentDraft.id ? currentDraft : p))
        : [currentDraft];
      const clonedPages: ComicPageDraft[] = sourcePages.map(page => ({
        ...structuredClone(page),
        id: createUuid(),
        updatedAt: Date.now(),
      }));
      const activeIdx = Math.max(0, sourcePages.findIndex(p => p.id === currentDraft.id));
      const baseTitle = existing?.title || currentDraft.title || DEFAULT_COMIC_BOOK_TITLE;
      const copyBook = createComicBook(`${baseTitle}（副本）`, clonedPages, {
        description: existing?.description || '',
      });
      const res = await comicBookshelfService.saveBook(copyBook);
      const savedCopy = res.book;
      if (res.syncedToServer) setBookshelfSynced(true);
      const mergedWithCopy = upsertBookInLocalCache(savedCopy);
      const updatedShelf = conflict.latestBook
        ? upsertBookInLocalCache(conflict.latestBook)
        : mergedWithCopy;
      setBooks(updatedShelf.length > 0 ? updatedShelf : [savedCopy, ...booksRef.current]);
      syncedRevisionRef.current = typeof savedCopy.revision === 'number' ? savedCopy.revision : undefined;
      hasUnsavedEditsRef.current = false;
      skipNextAutosaveRef.current = true;
      setBookConflict(null);
      setActiveBookId(savedCopy.id);
      const nextPage = savedCopy.pages[activeIdx] || savedCopy.pages[0];
      if (nextPage) {
        draftRef.current = nextPage;
        setDraft(nextPage);
        saveComicDraft(nextPage);
        writeActiveBookPointer(savedCopy.id, nextPage.id);
        setSelection(defaultPanelSelection(nextPage.panels));
      }
      notify(t('已另存为副本「{0}」', [savedCopy.title]));
    } finally {
      setResolvingConflict(false);
    }
  }, [notify]);

  const handleSelectBook = useCallback((bookId: string) => {
    const target = booksRef.current.find(b => b.id === bookId);
    if (!target || !target.pages[0]) return;
    switchToPage(target.id, target.pages[0]);
  }, [switchToPage]);

  const handleSelectPage = useCallback((bookId: string, pageId: string) => {
    const targetBook = booksRef.current.find(b => b.id === bookId);
    const targetPage = targetBook?.pages.find(p => p.id === pageId);
    if (!targetBook || !targetPage) return;
    if (targetBook.id === activeBookIdRef.current && targetPage.id === draftRef.current.id) return;
    if (cleaningInFlightRef.current) {
      notify(t('正在智能修补中，请稍候再切页'), 'error');
      return;
    }
    if (generationInFlightRef.current || generatingMode) {
      notify(t('正在生成中，请先等待完成或取消后再切换页面'), 'error');
      return;
    }
    switchToPage(targetBook.id, targetPage);
  }, [generatingMode, notify, switchToPage]);

  const handleCreateBook = useCallback((title: string) => {
    const spec = buildDefaultComicBookSpec('manga-portrait', comicPrefs);
    const firstPage = createComicDraftFromSpec(spec, { title: '第 1 页' });
    const created = createComicBook(title, [firstPage], { spec });
    const nextBooks = [created, ...booksRef.current];
    persistBooks(nextBooks, created);
    switchToPage(created.id, firstPage);
    notify(t('已新建作品「{0}」', [created.title]));
  }, [comicPrefs, notify, persistBooks, switchToPage]);

  const handleConfirmBookSpec = useCallback((payload: { title: string; spec: ComicBookSpec; reorderNow?: boolean }) => {
    const { spec, reorderNow } = payload;
    const cleanTitle = payload.title.trim();
    handleUpdateComicPreferences({
      defaultMarginX: spec.marginX,
      defaultMarginY: spec.marginY,
      marginLinked: spec.marginLinked,
      defaultGutterX: spec.gutterX,
      defaultGutterY: spec.gutterY,
      gutterLinked: spec.gutterLinked,
      readingDirection: spec.readingDirection,
      defaultBorderWidth: spec.borderWidth,
      defaultBorderColor: spec.borderColor,
      defaultBackgroundColor: spec.backgroundColor,
      defaultBubbleWritingMode: spec.defaultBubbleWritingMode,
    });

    if (bookSpecModal?.mode === 'create') {
      const firstPage = createComicDraftFromSpec(spec, { title: '第 1 页' });
      const created = createComicBook(cleanTitle || DEFAULT_COMIC_BOOK_TITLE, [firstPage], { spec });
      const nextBooks = [created, ...booksRef.current];
      persistBooks(nextBooks, created);
      switchToPage(created.id, firstPage);
      fitCanvasToViewport(firstPage.width, firstPage.height);
      setBookSpecModal(null);
      setBookshelfOpen(false);
      notify(t('已新建作品「{0}」', [created.title]));
      return;
    }

    const targetBookId = bookSpecModal?.bookId || activeBookId;
    const isActiveBook = targetBookId === activeBookId;
    let updatedBook: ComicBook | undefined;
    let syncedActivePage: ComicPageDraft | undefined;

    if (isActiveBook) {
      const dimsChanged = spec.width !== draft.width || spec.height !== draft.height || spec.paperPresetId !== draft.paperPresetId;
      const computeNextPage = (current: ComicPageDraft): ComicPageDraft => computePageForBookSpec(current, spec, {
        resize: true,
        reorderNow,
      });
      syncedActivePage = syncComicLayerStack(computeNextPage(draft));
      applyDraftChange(computeNextPage, true);
      if (dimsChanged) {
        fitCanvasToViewport(spec.width, spec.height);
      }
    }

    const nextBooks = booksRef.current.map(b => {
      if (b.id !== targetBookId) return b;
      updatedBook = {
        ...b,
        ...(cleanTitle ? { title: cleanTitle } : {}),
        spec,
        ...(syncedActivePage
          ? { pages: b.pages.map(p => (p.id === syncedActivePage!.id ? syncedActivePage! : p)) }
          : {}),
        updatedAt: Date.now(),
      };
      return updatedBook;
    });
    if (updatedBook) persistBooks(nextBooks, updatedBook);
    setBookSpecModal(null);
    notify(t('已更新作品规格'));
  }, [
    activeBookId,
    applyDraftChange,
    bookSpecModal,
    computePageForBookSpec,
    draft,
    fitCanvasToViewport,
    handleUpdateComicPreferences,
    notify,
    persistBooks,
    switchToPage,
  ]);

  // 工作台右上角设置浮层实时调整版式：同步当前页草稿与活动作品 spec；滑块微移用 commit=false 避免灌入撤销栈
  const handleLiveBookLayoutChange = useCallback((
    patch: Partial<ComicBookSpec>,
    options?: { commit?: boolean; reorderNow?: boolean },
  ) => {
    const targetBookId = activeBookIdRef.current;
    const targetBook = booksRef.current.find(b => b.id === targetBookId) || booksRef.current[0];
    if (!targetBook) return;
    const nextSpec: ComicBookSpec = {
      ...extractComicBookSpec(targetBook, draftRef.current, comicPrefs),
      ...patch,
    };
    if (nextSpec.marginLinked) nextSpec.marginY = nextSpec.marginX;
    if (nextSpec.gutterLinked) nextSpec.gutterY = nextSpec.gutterX;
    const computeNextPage = (current: ComicPageDraft): ComicPageDraft => computePageForBookSpec(current, nextSpec, {
      resize: false,
      reorderNow: options?.reorderNow,
    });
    const syncedActivePage = syncComicLayerStack(computeNextPage(draftRef.current));
    applyDraftChange(computeNextPage, options?.commit !== false);
    if (patch.defaultBubbleWritingMode) {
      setDefaultBubbleWritingMode(patch.defaultBubbleWritingMode);
    }
    let updatedBook: ComicBook | undefined;
    const nextBooks = booksRef.current.map(book => {
      if (book.id !== targetBook.id) return book;
      updatedBook = {
        ...book,
        spec: nextSpec,
        pages: book.pages.map(page => (page.id === syncedActivePage.id ? syncedActivePage : page)),
        updatedAt: Date.now(),
      };
      return updatedBook;
    });
    if (!updatedBook) return;
    booksRef.current = nextBooks;
    setBooks(nextBooks);
    writeLocalBookshelfCache(nextBooks);
  }, [applyDraftChange, comicPrefs, computePageForBookSpec]);

  const handleRenameBook = useCallback((bookId: string, nextTitle: string) => {
    let updated: ComicBook | undefined;
    const nextBooks = booksRef.current.map(b => {
      if (b.id !== bookId) return b;
      updated = { ...b, title: nextTitle, updatedAt: Date.now() };
      return updated;
    });
    if (updated) persistBooks(nextBooks, updated);
  }, [persistBooks]);

  const handleDeleteBook = useCallback(async (bookId: string) => {
    if (booksRef.current.length <= 1) return;
    const target = booksRef.current.find(b => b.id === bookId);
    if (!target) return;
    const ok = await confirmAction({
      title: t('删除漫画作品「{0}」？', [target.title]),
      message: t('删除后该作品内的 {0} 页排版将被移除（已生成的单格原图和整页成品仍保留在生成历史中，并释放回收站引用保护）。', [target.pages.length]),
      confirmLabel: t('确认删除'),
      tone: 'danger',
    });
    if (!ok) return;
    deletedBookIdsRef.current.add(bookId);
    bumpBookMutation(bookId);
    const nextBooks = booksRef.current.filter(b => b.id !== bookId);
    persistBooks(nextBooks);
    void comicBookshelfService.deleteBook(bookId);
    if (activeBookId === bookId && nextBooks[0]?.pages[0]) {
      switchToPage(nextBooks[0].id, nextBooks[0].pages[0], { persistLeaving: 'none' });
    }
    notify(t('已删除作品「{0}」', [target.title]));
  }, [activeBookId, bumpBookMutation, confirmAction, notify, persistBooks, switchToPage]);

  const handleAddPageToBook = useCallback((bookId: string, options?: ComicNewPageOptions & {
    title?: string;
    layoutLockMode?: ComicAiLayoutLockMode;
    switchToNewPage?: boolean;
  }) => {
    const target = booksRef.current.find(b => b.id === bookId);
    if (!target) return;
    const leaving = draftRef.current;
    const mergedBasePages = bookId === activeBookIdRef.current
      ? target.pages.map(p => (p.id === leaving.id ? leaving : p))
      : target.pages;
    const refPage = mergedBasePages[mergedBasePages.length - 1] || leaving;
    const bookSpec = extractComicBookSpec(target, refPage, comicPrefs);
    const pageTitle = typeof options?.title === 'string' && options.title.trim()
      ? options.title.trim()
      : `第 ${mergedBasePages.length + 1} 页`;
    const created = createComicDraftFromSpec(bookSpec, {
      title: pageTitle,
      layout: options?.layout || 'classic-4-121',
      paperPresetIdOverride: options?.paperPresetId,
    });
    // 继承当前话的风格串、V5 模型、创作模式、色彩策略、格缝风格、锁框模式、统一光照与可选锁定 Seed；
    // 收费精准参考（5 Anlas）不自动跨页继承，防止新建页误扣费
    created.creationMode = refPage.creationMode;
    created.colorMode = refPage.colorMode;
    created.colorPreference = refPage.colorPreference;
    created.dialogueMode = refPage.dialogueMode;
    created.v5Model = refPage.v5Model;
    created.styleChainId = refPage.styleChainId;
    created.globalBasePrompt = refPage.globalBasePrompt;
    created.globalNegativePrompt = refPage.globalNegativePrompt;
    created.characterReferences = undefined;
    if (refPage.vibes) created.vibes = structuredClone(refPage.vibes);
    if (refPage.seed !== undefined) created.seed = refPage.seed;
    if (options?.layoutLockMode === 'infill' || options?.layoutLockMode === 'txt2img') {
      created.aiPage = { ...created.aiPage, layoutLockMode: options.layoutLockMode };
    }
    let updated: ComicBook | undefined;
    const nextBooks = booksRef.current.map(b => {
      if (b.id !== bookId) return b;
      const nextPages = syncDefaultComicPageTitles([...mergedBasePages, created]);
      updated = { ...b, pages: nextPages, updatedAt: Date.now() };
      return updated;
    });
    if (updated) persistBooks(nextBooks, updated);
    const nextPages = updated?.pages || [];
    const createdIndex = nextPages.findIndex(page => page.id === created.id);
    if (options?.switchToNewPage === false) {
      if (bookId === activeBookIdRef.current) syncActiveDraftTitle(nextPages);
    } else {
      // 已合并离页改动并单次落盘，切页跳过冗余离页保存与 600ms 补发，杜绝同标签页 409 冲突
      switchToPage(bookId, created, { persistLeaving: bookId === activeBookIdRef.current ? 'none' : 'server' });
    }
    notify(t('已新增「{0}」（自动沿用当前话画风）', [created.title]));
    return {
      bookId,
      pageId: created.id,
      pageNumber: createdIndex >= 0 ? createdIndex + 1 : nextPages.length,
      pageCount: nextPages.length,
      title: created.title,
    };
  }, [comicPrefs, notify, persistBooks, switchToPage, syncActiveDraftTitle]);

  const handleConfirmInsertPages = useCallback((
    entries: ComicInsertedPageEntry[],
    position: ComicInsertPosition,
  ) => {
    const bookId = insertPageBookId || activeBookId;
    const target = booksRef.current.find(b => b.id === bookId);
    if (!target || entries.length === 0) return;
    const leaving = draftRef.current;
    const mergedBasePages = bookId === activeBookIdRef.current
      ? target.pages.map(p => (p.id === leaving.id ? leaving : p))
      : target.pages;
    const refPage = mergedBasePages.find(p => p.id === leaving.id) || mergedBasePages[mergedBasePages.length - 1] || leaving;
    const createdPages = entries.map(entry => createInsertedComicPageDraft(refPage, {
      title: entry.title,
      imageUrl: entry.imageUrl,
      width: entry.width,
      height: entry.height,
      background: entry.background,
    }));
    const nextPages = syncDefaultComicPageTitles(insertPagesIntoList(mergedBasePages, createdPages, position, leaving.id));
    let updated: ComicBook | undefined;
    const nextBooks = booksRef.current.map(b => {
      if (b.id !== bookId) return b;
      updated = { ...b, pages: nextPages, updatedAt: Date.now() };
      return updated;
    });
    if (updated) persistBooks(nextBooks, updated);
    setBookshelfOpen(false);
    switchToPage(bookId, createdPages[0], { persistLeaving: bookId === activeBookIdRef.current ? 'none' : 'server' });
    notify(createdPages.length === 1
      ? t('已导入插入页「{0}」（已统一为 {1}×{2}）', [createdPages[0].title, refPage.width, refPage.height])
      : t('已导入 {0} 张插入页（已统一为 {1}×{2}）', [createdPages.length, refPage.width, refPage.height]));
  }, [activeBookId, insertPageBookId, notify, persistBooks, switchToPage]);

  const handleDuplicatePageInBook = useCallback((bookId: string, pageId: string, options?: {
    switchToNewPage?: boolean;
    prepareCopy?: (page: ComicPageDraft) => ComicPageDraft;
  }) => {
    const target = booksRef.current.find(b => b.id === bookId);
    const leaving = draftRef.current;
    const mergedBasePages = target && bookId === activeBookIdRef.current
      ? target.pages.map(p => (p.id === leaving.id ? leaving : p))
      : target?.pages;
    const source = mergedBasePages?.find(p => p.id === pageId);
    if (!target || !mergedBasePages || !source) return;
    const copy: ComicPageDraft = {
      ...structuredClone(source),
      id: createUuid(),
      title: `${source.title || '漫画页'} 副本`,
      updatedAt: Date.now(),
    };
    const clone = options?.prepareCopy ? syncComicLayerStack(options.prepareCopy(copy)) : copy;
    const idx = mergedBasePages.findIndex(p => p.id === pageId);
    const rawNextPages = [...mergedBasePages];
    rawNextPages.splice(idx + 1, 0, clone);
    const nextPages = syncDefaultComicPageTitles(rawNextPages);
    let updated: ComicBook | undefined;
    const nextBooks = booksRef.current.map(b => {
      if (b.id !== bookId) return b;
      updated = { ...b, pages: nextPages, updatedAt: Date.now() };
      return updated;
    });
    if (updated) persistBooks(nextBooks, updated);
    if (options?.switchToNewPage === false) {
      if (bookId === activeBookIdRef.current) syncActiveDraftTitle(nextPages);
    } else {
      switchToPage(bookId, clone, { persistLeaving: bookId === activeBookIdRef.current ? 'none' : 'server' });
    }
    notify(t('已复制漫画页'));
    const cloneIndex = nextPages.findIndex(page => page.id === clone.id);
    return {
      bookId,
      pageId: clone.id,
      pageNumber: cloneIndex >= 0 ? cloneIndex + 1 : nextPages.length,
      pageCount: nextPages.length,
      title: clone.title,
    };
  }, [notify, persistBooks, switchToPage, syncActiveDraftTitle]);

  // 内置模板、自定义模板和助手共用同一保护。仅检查本次替换会触及的画格。
  const applyTemplateWithProtection = useCallback(async (
    transform: (page: ComicPageDraft) => ComicPageDraft,
    scope: ComicTemplateScope,
  ): Promise<ComicPageDraft | undefined> => {
    const original = draftRef.current;
    const bookId = activeBookIdRef.current;
    const affected = original.panels.filter(p => {
      const b = getPanelBoundingBox(p.points, 1, 1);
      return isPointInTemplateScope(b.cx, b.cy, scope);
    });
    const needsChoice = affected.length > 0 && (
      Boolean(original.aiPage.generatedPageImage?.url)
      || affected.some(p => p.prompt.trim() || p.negativePrompt?.trim() || p.image?.url || p.anchors.length
        || original.aiPage.breakoutLayers?.some(layer => layer.homePanelId === p.id))
    );
    let copy = needsChoice;
    if (needsChoice) {
      const proceed = await confirmAction({
        title: t('更换分镜模板'),
        message: t('将重置 {0} 格的分镜与定位，保留整页底图。', [affected.length]),
        confirmLabel: t('在副本应用'),
        actionLabel: t('替换本页'),
        onAction: () => { copy = false; },
      });
      if (!proceed) return;
    }
    if (original !== draftRef.current || bookId !== activeBookIdRef.current || generationInFlightRef.current || cleaningInFlightRef.current) {
      notify(t('页面已变化或正在处理，请重新选择模板'), 'error');
      return;
    }
    // 助手可能马上读回当前页、覆盖自定义模板，必须先提交新的分镜。
    flushSync(() => {
      if (copy) handleDuplicatePageInBook(bookId, original.id, { prepareCopy: transform });
      else applyDraftChange(transform, true);
    });
    const next = draftRef.current;
    if (copy && next.id === original.id) return;
    const selected = defaultPanelSelection(next.panels);
    latestComicSelectionRef.current = selected;
    setSelection(selected);
    return next;
  }, [applyDraftChange, confirmAction, handleDuplicatePageInBook, notify]);

  const handleApplyTemplate = useCallback((templateId: string, scope: ComicTemplateScope = 'full') => {
    if (!COMIC_LAYOUT_TEMPLATES.some(template => template.id === templateId)) return;
    return applyTemplateWithProtection(page => applyBuiltinTemplateToDraft(page, templateId, scope), scope);
  }, [applyBuiltinTemplateToDraft, applyTemplateWithProtection]);

  const handleApplyCustomTemplate = useCallback((templateId: string, scope: ComicTemplateScope = 'full') => {
    const template = latestCustomTemplatesRef.current.find(item => item.id === templateId);
    if (!template) return;
    return applyTemplateWithProtection(page => applyCustomTemplateToDraft(page, template, scope), scope);
  }, [applyCustomTemplateToDraft, applyTemplateWithProtection]);

  const handleDeletePageInBook = useCallback(async (
    bookId: string,
    pageId: string,
    options?: { skipConfirm?: boolean },
  ) => {
    const target = booksRef.current.find(b => b.id === bookId);
    if (!target || target.pages.length <= 1) return;
    const page = target.pages.find(p => p.id === pageId);
    if (!options?.skipConfirm) {
      const ok = await confirmAction({
        title: t('删除「{0}」？', [page?.title || '该漫画页']),
        message: t('删除后该页排版将从本话移除（生成历史原图不受影响）。'),
        confirmLabel: t('删除页'),
        tone: 'danger',
      });
      if (!ok) return { ok: false as const, cancelled: true as const, pageId };
    }
    const leaving = draftRef.current;
    const mergedBasePages = bookId === activeBookIdRef.current
      ? target.pages.map(p => (p.id === leaving.id ? leaving : p))
      : target.pages;
    const nextPages = syncDefaultComicPageTitles(mergedBasePages.filter(p => p.id !== pageId));
    let updated: ComicBook | undefined;
    const nextBooks = booksRef.current.map(b => {
      if (b.id !== bookId) return b;
      updated = { ...b, pages: nextPages, updatedAt: Date.now() };
      return updated;
    });
    if (updated) persistBooks(nextBooks, updated);
    if (draftRef.current.id === pageId && nextPages[0]) {
      switchToPage(bookId, nextPages[0], { persistLeaving: 'none' });
    } else {
      syncActiveDraftTitle(nextPages);
    }
    return {
      ok: true as const,
      bookId,
      deletedPageId: pageId,
      activePageId: draftRef.current.id,
      pageCount: nextPages.length,
    };
  }, [confirmAction, persistBooks, switchToPage, syncActiveDraftTitle]);

  const handleReorderPageInBook = useCallback((bookId: string, fromIndex: number, toIndex: number) => {
    const target = booksRef.current.find(b => b.id === bookId);
    if (!target) return;
    if (toIndex < 0 || toIndex >= target.pages.length || fromIndex === toIndex) return;
    const rawNextPages = [...target.pages];
    const [moved] = rawNextPages.splice(fromIndex, 1);
    rawNextPages.splice(toIndex, 0, moved);
    const nextPages = syncDefaultComicPageTitles(rawNextPages);
    let updated: ComicBook | undefined;
    const nextBooks = booksRef.current.map(b => {
      if (b.id !== bookId) return b;
      updated = { ...b, pages: nextPages, updatedAt: Date.now() };
      return updated;
    });
    if (updated) {
      persistBooks(nextBooks, updated);
      syncActiveDraftTitle(nextPages);
    }
  }, [persistBooks, syncActiveDraftTitle]);

  const handleExportBookZip = useCallback(async (book: ComicBook) => {
    setExportingZip(true);
    setZipProgressText(t('准备打包…'));
    try {
      // 确保导出包含当前正在编辑的实时草稿
      const latestBook: ComicBook = book.id === activeBookId
        ? { ...book, pages: book.pages.map(p => (p.id === draft.id ? draft : p)) }
        : book;
      const receipt = await exportComicBookAsZip(latestBook, (cur, total) => {
        setZipProgressText(t('导出 {0}/{1} 页…', [cur, total]));
      });
      notify(t('已打包导出整话 {0}（共 {1} 页）', [receipt.filename, receipt.pageCount]));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('整话打包导出失败'), 'error');
    } finally {
      setExportingZip(false);
      setZipProgressText('');
    }
  }, [activeBookId, draft, notify]);

  const handleExportBookProject = useCallback((book: ComicBook) => {
    const latestBook: ComicBook = book.id === activeBookId
      ? { ...book, pages: book.pages.map(p => (p.id === draft.id ? draft : p)) }
      : book;
    const filename = exportComicBookProjectJson(latestBook);
    notify(t('已导出可编辑工程包 {0}', [filename]));
  }, [activeBookId, draft, notify]);

  const handleImportBookProject = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const rawBook = (parsed && typeof parsed === 'object' && parsed.book && typeof parsed.book === 'object')
        ? parsed.book as Record<string, unknown>
        : parsed;
      const rawPages = Array.isArray(rawBook?.pages)
        ? rawBook.pages
        : (rawBook && rawBook.version === 1 ? [rawBook] : []);
      if (!rawPages.length) {
        notify(t('无法识别工程文件：缺少有效的漫画页数据'), 'error');
        return;
      }
      const normalizedPages = rawPages.map((rawPage, idx) => {
        const page = normalizeComicDraft(rawPage);
        return {
          ...page,
          id: createUuid(),
          title: page.title || `第 ${idx + 1} 页`,
          updatedAt: Date.now(),
        };
      });
      const baseTitle = typeof rawBook?.title === 'string' && rawBook.title.trim()
        ? rawBook.title.trim()
        : file.name.replace(/\.comic\.json$/i, '').replace(/\.json$/i, '') || t('导入作品');
      const imported = createComicBook(baseTitle, syncDefaultComicPageTitles(normalizedPages), {
        description: typeof rawBook?.description === 'string' ? rawBook.description : '',
      });
      const nextBooks = [imported, ...booksRef.current];
      persistBooks(nextBooks, imported);
      switchToPage(imported.id, imported.pages[0]);
      setBookshelfOpen(false);
      notify(t('已导入工程「{0}」（共 {1} 页）', [imported.title, imported.pages.length]));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('导入工程文件失败，请确认文件格式正确'), 'error');
    }
  }, [notify, persistBooks, switchToPage]);

  const activeBook = books.find(b => b.id === activeBookId) || books[0];
  const activeBookSpec = extractComicBookSpec(activeBook, draft, comicPrefs);
  const activePageIndex = Math.max(0, activeBook?.pages.findIndex(p => p.id === draft.id) ?? 0);
  const bookCastMembers = activeBook?.spec?.castMembers || [];
  const characterChains = useMemo(
    () => chains.filter(chain => chain.type === 'character'),
    [chains],
  );
  const activeSession = activeSessionRef.current;
  const handleInspectorResizeStart = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const pane = inspectorPaneRef.current;
    if (!pane) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // 合成事件或不支持指针捕获的环境仍走 window 监听
    }
    const startX = event.clientX;
    const startWidth = pane.getBoundingClientRect().width || effectiveInspectorWidth;
    const hostWidth = pane.parentElement?.clientWidth || window.innerWidth;
    const pageStripOccupiedWidth = pane.parentElement?.querySelector<HTMLElement>(':scope > aside')?.offsetWidth ?? 0;
    const maxWidth = Math.max(
      COMIC_INSPECTOR_MIN_WIDTH,
      Math.min(COMIC_INSPECTOR_MAX_WIDTH, hostWidth - pageStripOccupiedWidth - COMIC_CANVAS_MIN_WIDTH),
    );
    let nextWidth = startWidth;
    setInspectorResizing(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const applyWidth = (width: number) => {
      pane.style.width = `${width}px`;
    };
    const onMove = (moveEvent: PointerEvent) => {
      nextWidth = Math.min(maxWidth, Math.max(COMIC_INSPECTOR_MIN_WIDTH, startWidth + startX - moveEvent.clientX));
      applyWidth(nextWidth);
    };
    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setInspectorResizing(false);
      const rounded = Math.round(nextWidth);
      setInspectorWidth(rounded);
      try {
        localStorage.setItem(COMIC_INSPECTOR_WIDTH_STORAGE_KEY, String(rounded));
      } catch {
        // 无痕模式等存储不可用时仅本次会话生效
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };
  const resetInspectorWidth = () => {
    setInspectorWidth(null);
    try {
      localStorage.removeItem(COMIC_INSPECTOR_WIDTH_STORAGE_KEY);
    } catch {
      // 存储不可用时忽略
    }
  };
  const latestComicDraftRef = useRef(draft);
  latestComicDraftRef.current = draft;
  const latestComicSelectionRef = useRef(selection);
  latestComicSelectionRef.current = selection;
  const latestActiveBookRef = useRef(activeBook);
  latestActiveBookRef.current = activeBook;
  const latestActivePageIndexRef = useRef(activePageIndex);
  latestActivePageIndexRef.current = activePageIndex;
  const latestChainsRef = useRef(chains);
  latestChainsRef.current = chains;
  const buildComicAgentSnapshot = useCallback((): ComicAgentSnapshot & {
    hasGeneratedPageImage: boolean;
    generatedPageImage: ComicGeneratedPageImageSummary | null;
  } => {
    const currentDraft = latestComicDraftRef.current;
    const currentBook = latestActiveBookRef.current;
    const currentSelection = latestComicSelectionRef.current;
    const matchedStyleChain = currentDraft.styleChainId
      ? latestChainsRef.current.find(chain => chain.id === currentDraft.styleChainId)
      : undefined;
    return {
      bookId: currentBook?.id || activeBookIdRef.current,
      bookTitle: currentBook?.title || '',
      pageId: currentDraft.id,
      pageTitle: currentDraft.title || '',
      pageNumber: latestActivePageIndexRef.current + 1,
      pageCount: currentBook?.pages.length || 1,
      canvas: { width: currentDraft.width, height: currentDraft.height },
      dialogueMode: currentDraft.dialogueMode,
      colorPreference: currentDraft.colorPreference ?? 'auto',
      v5Model: currentDraft.v5Model,
      selection: currentSelection
        ? {
            kind: currentSelection.kind,
            ...('panelId' in currentSelection ? { panelId: currentSelection.panelId } : {}),
            ...('id' in currentSelection ? { id: currentSelection.id } : {}),
          }
        : null,
      panelCount: currentDraft.panels.length,
      hasPageImage: Boolean(currentDraft.aiPage.generatedPageImage?.url),
      hasStoryboard: currentDraft.panels.some(panel => panel.prompt.trim() || panel.anchors.some(anchor => anchor.enabled)),
      explicitPanelId: currentSelection === explicitPanelSelection.current
        ? (currentSelection?.kind === 'panel' ? currentSelection.id
          : currentSelection?.kind === 'panel-anchor' ? currentSelection.panelId : undefined)
        : undefined,
      panels: currentDraft.panels.map((panel, index) => ({
        id: panel.id,
        index: index + 1,
        hasImage: Boolean(panel.image?.url),
        anchorCount: panel.anchors.length,
      })),
      bubbleCount: currentDraft.bubbles.length,
      textCount: currentDraft.texts.length,
      ...summarizeComicGeneratedPageImage(currentDraft),
      ...(currentDraft.styleChainId ? { styleChainId: currentDraft.styleChainId } : {}),
      ...(matchedStyleChain ? { styleChainName: matchedStyleChain.name } : {}),
    };
  }, []);
  useEffect(() => {
    const unregister = registerComicSnapshotProvider(buildComicAgentSnapshot);
    notifyComicAgentSnapshotChanged();
    return unregister;
  }, [buildComicAgentSnapshot]);
  useEffect(() => {
    notifyComicAgentSnapshotChanged();
  }, [activeBook, draft, activeBookId, activePageIndex, selection, chains]);
  const clampAnchorCoord = (value: unknown, fallback: number) => {
    const num = Number(value);
    return Number.isFinite(num) ? Math.max(0.05, Math.min(0.95, num)) : fallback;
  };
  const roundCoord3 = (value: number) => Math.round(value * 1000) / 1000;
  const summarizeText = (value: string | undefined, maxLen = 120) => {
    const trimmed = String(value || '').trim();
    return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen)}…` : trimmed;
  };
  const VALID_TEMPLATE_SCOPES = new Set<ComicTemplateScope>(['full', 'left', 'right', 'top', 'bottom']);
  const VALID_BUBBLE_SHAPE_IDS = new Set<string>(COMIC_BUBBLE_SHAPES.map(item => item.id));
  const resolveTargetManualPanel = (currentDraft: ComicPageDraft, currentSelection: ComicSelection, panelId?: unknown) => {
    if (typeof panelId === 'string' && panelId.trim()) {
      return currentDraft.panels.find(panel => panel.id === panelId.trim()) || null;
    }
    if (currentSelection?.kind === 'panel') return currentDraft.panels.find(panel => panel.id === currentSelection.id) || currentDraft.panels[0] || null;
    if (currentSelection?.kind === 'panel-anchor') return currentDraft.panels.find(panel => panel.id === currentSelection.panelId) || currentDraft.panels[0] || null;
    if (currentSelection?.kind === 'breakout') {
      const layer = currentDraft.aiPage.breakoutLayers?.find(item => item.id === currentSelection.id);
      return currentDraft.panels.find(panel => panel.id === layer?.homePanelId) || null;
    }
    return currentDraft.panels[0] || null;
  };
  const getLatestActiveBook = () => (
    booksRef.current.find(book => book.id === activeBookIdRef.current) || booksRef.current[0]
  );
  const getLatestActiveBookCastMembers = () => getLatestActiveBook()?.spec?.castMembers || [];
  const resolvePageBookId = (rawBookId: unknown) => (
    typeof rawBookId === 'string' && rawBookId.trim() ? rawBookId.trim() : activeBookIdRef.current
  );

  const layoutParameters = {
    pageId: 'read_comic_page 返回的页面 ID',
    items: '数组，每项 kind=bubble/text；新建需 x,y（中心 0..1）、text；修改需 id。可设 fontSize、writingMode=horizontal/vertical。气泡另有 tailX,tailY（0..1），以及 style_comic_bubbles 的样式字段（直接放在每项中）。',
  };
  const commitAgentLayout = (args: Record<string, unknown>, expected?: ComicPageDraft) => {
    let ids: string[] = [];
    let failure: unknown;
    let error: unknown;
    flushSync(() => {
      applyDraftChange(current => {
        if (expected !== undefined && current !== expected) {
          failure = new Error('排版期间草稿已变化，请重新读取漫画页');
          return current;
        }
        try {
          // 以更新队列中的最新草稿为基准计算，避免覆盖刚刚写入的生成图等状态。
          const probe = applyComicLayout(current, args, preferredMangaFontId);
          ids = probe.ids;
          return probe.next;
        } catch (err) {
          error = err;
          return current;
        }
      });
    });
    if (error) throw error;
    if (failure) throw failure;
    if (!ids.length) throw new Error('未能提交漫画排版，请重新读取');
    return ids;
  };

  useAgentCommand({
    name: 'read_comic_page',
    label: '读取漫画页',
    description: '读取当前页、分格和可编辑图层。',
    readOnly: true,
    scope: () => comicAgentScopeRef.current,
    parameters: { templates: 'true 返回内置与自定义模板 ID、名称和格数', panelId: '指定分格可读其正负提示词' },
    execute: async args => {
      const boundText = (value: string | undefined, max = 500) => {
        if (typeof value !== 'string') return value ?? '';
        return value.length > max ? `${value.slice(0, max)}…` : value;
      };
      const commands = getAgentCommands()
        .filter(({ name }) => name.split('_').includes('comic'))
        .map(({ name, description, readOnly }) => ({
          name,
          description: summarizeText(description, 80),
          readOnly: Boolean(readOnly),
        }));
      const templates = args.templates === true ? [
        ...COMIC_LAYOUT_TEMPLATES.map(({ id, label, panelCount }) => ({ id, label, panelCount })),
        ...latestCustomTemplatesRef.current.map(({ id, label, panels }) => ({ id, label, panelCount: panels.length })),
      ] : undefined;
      const currentDraft = latestComicDraftRef.current;
      const currentBook = booksRef.current.find(b => b.id === activeBookIdRef.current) || activeBook;
      const currentPageIdx = currentBook?.pages.findIndex(p => p.id === currentDraft.id) ?? activePageIndex;
      return {
        bookId: activeBookIdRef.current,
        bookTitle: currentBook?.title || '',
        pageNumber: currentPageIdx >= 0 ? currentPageIdx + 1 : null,
        pageCount: currentBook?.pages.length,
        pageId: currentDraft.id,
        width: currentDraft.width,
        height: currentDraft.height,
        ...summarizeComicGeneratedPageImage(currentDraft),
        creationMode: currentDraft.creationMode,
        dialogueMode: currentDraft.dialogueMode,
        colorPreference: currentDraft.colorPreference ?? 'auto',
        v5Model: currentDraft.v5Model,
        selection: latestComicSelectionRef.current,
        inspectorTab,
        commands,
        ...(templates ? { templates } : {}),
        panels: currentDraft.panels.map(({ id, name, points, prompt, negativePrompt }) => ({
          id,
          name,
          points,
          ...(id === args.panelId ? { prompt: boundText(prompt, 1000), negativePrompt: boundText(negativePrompt, 500) } : {}),
        })),
        bubbles: currentDraft.bubbles.map(bubble => {
          const { customImageUrl, ...item } = bubble;
          return {
            ...item,
            text: boundText(item.text, 500),
            ...(item.aiPromptTags !== undefined ? { aiPromptTags: boundText(item.aiPromptTags, 300) } : {}),
            ...(item.aiDescription !== undefined ? { aiDescription: boundText(item.aiDescription, 300) } : {}),
            hasCustomImage: Boolean(customImageUrl),
            layoutBlocked: bubbleLayoutBlocker(currentDraft, bubble),
          };
        }),
        texts: currentDraft.texts.map(text => ({ ...text, text: boundText(text.text, 500) })),
      };
    },
  });

  useAgentCommand({
    name: 'edit_comic_panel',
    label: '切换分镜与提示词框',
    description: '打开指定画格的编辑框。可只切换，或同时填写该格的提示词。',
    scope: () => comicAgentScopeRef.current,
    parameters: {
      pageId: '当前页 ID（可选，省略时默认操作当前页）',
      panelId: '画格 ID；省略时打开首格',
      prompt: '本格正面词',
      negativePrompt: '本格负面词',
    },
    execute: args => {
      const currentDraft = latestComicDraftRef.current;
      if (args.pageId !== undefined && args.pageId !== '' && args.pageId !== currentDraft.id) {
        throw new Error('当前页与目标页不同，请先用 switch_comic_page 切换到目标页');
      }
      const panels = currentDraft.panels;
      const panel = args.panelId === undefined ? panels[0] : panels.find(item => item.id === args.panelId);
      if (!panel && args.panelId !== undefined) throw new Error('画格已变化，请重新读取');
      const patch: Record<string, string> = {};
      for (const key of ['prompt', 'negativePrompt']) {
        const value = args[key];
        if (value === undefined) continue;
        if (!panel || typeof value !== 'string') {
          throw new Error('填写提示词需指定对应画格 ID 和文本字段');
        }
        patch[key] = value;
      }
      flushSync(() => {
        if (panel && Object.keys(patch).length) {
          const typed: Partial<ComicPanel> = {
            ...(patch.prompt !== undefined ? { prompt: patch.prompt } : {}),
            ...(patch.negativePrompt !== undefined ? { negativePrompt: patch.negativePrompt } : {}),
          };
          handleUpdatePanel(panel.id, current => ({ ...current, ...typed }));
        }
        const nextSelection: ComicSelection = panel ? { kind: 'panel', id: panel.id } : null;
        latestComicSelectionRef.current = nextSelection;
        handleSelectWithTab(nextSelection);
        setInspectorTab('panel');
      });
      latestComicDraftRef.current = draftRef.current;
      return { pageId: draftRef.current.id, mode: draftRef.current.creationMode, panelId: panel?.id, updated: Object.keys(patch) };
    },
  });

  useAgentCommand({
    name: 'apply_comic_layout',
    label: '漫画嵌字',
    description: '批量新增或按 ID 调整气泡、文字及气泡样式，一次撤销。对白直接写入气泡 text。',
    parameters: layoutParameters,
    scope: () => comicAgentScopeRef.current,
    execute: args => {
      const currentDraft = latestComicDraftRef.current;
      if (args.pageId !== undefined && args.pageId !== '' && args.pageId !== currentDraft.id) {
        throw new Error('当前页与目标页不同，请先用 switch_comic_page 切换到目标页');
      }
      return { pageId: currentDraft.id, ids: commitAgentLayout(args) };
    },
  });

  useAgentCommand({
    name: 'style_comic_bubbles',
    label: '调整气泡样式',
    description: '按 ID 批量调整已有气泡的颜色、大小和种类。只传要改的字段，一次撤销。图片气泡仅支持调整尺寸、字号和字色；明确指定 shape 会替换图片底图。',
    scope: () => comicAgentScopeRef.current,
    parameters: {
      pageId: layoutParameters.pageId,
      ids: 'read_comic_page 返回的气泡 ID 数组，1..100 个',
      style: {
        shape: COMIC_BUBBLE_SHAPES.map(({ id, label }) => `${id}=${label}`).join('、'),
        width: '占页宽 0.001..1',
        height: '占页高 0.001..1',
        fontSize: '1..512 px',
        fillColor: '#RRGGBB 或 transparent',
        strokeColor: '#RRGGBB 或 transparent',
        textColor: '#RRGGBB',
        strokeWidth: '0..10 px',
      },
    },
    execute: args => {
      const currentDraft = latestComicDraftRef.current;
      if (args.pageId !== undefined && args.pageId !== '' && args.pageId !== currentDraft.id) {
        throw new Error('当前页与目标页不同，请先用 switch_comic_page 切换到目标页');
      }
      return { pageId: currentDraft.id, ids: commitAgentLayout(bubbleStyleLayout(args) as Record<string, unknown>) };
    },
  });

  useAgentCommand({
    name: 'layout_comic_bubbles',
    label: '智能气泡排版',
    description: '按对白在原画格内批量排版，调整位置、宽高、字号和尾尖。视觉模型先用 inspect_comic_canvas(hideLettering=true) 看底图，标出人脸和说话者。无视觉时只做几何避让，不猜人脸。排除 read_comic_page 中带 layoutBlocked 的气泡。',
    scope: () => comicAgentScopeRef.current,
    parameters: {
      pageId: layoutParameters.pageId,
      ids: '已有气泡 ID 数组，1..100 个。任一目标无法排版则整批不写入。',
      avoid: '可选，需避开的人脸等区域 [{x,y,width,height}]，整页左上角坐标与宽高均为 0..1。',
      speakers: '可选，[{id,x,y}]，id 为气泡 ID，x,y 为说话者嘴部整页坐标 0..1；不确定则省略，沿用尾巴方向。',
    },
    execute: async (args, signal) => {
      const snapshotDraft = latestComicDraftRef.current;
      if (args.pageId !== undefined && args.pageId !== '' && args.pageId !== snapshotDraft.id) {
        throw new Error('当前页与目标页不同，请先用 switch_comic_page 切换到目标页');
      }
      await ensureComicFontsReady(snapshotDraft.bubbles.map(bubble => bubble.fontFamily));
      signal?.throwIfAborted();
      if (!comicAgentScopeRef.current || draftRef.current !== snapshotDraft) throw new Error('排版期间草稿已变化，请重新读取漫画页');
      const plan = planComicBubbles(snapshotDraft, args, document.createElement('canvas').getContext('2d'), signal);
      signal?.throwIfAborted();
      const ids = commitAgentLayout(plan as Record<string, unknown>, snapshotDraft);
      return { ...plan, ids, avoidance: plan.avoidCount ? '已避开指定区域' : '仅几何避让，未标注人脸区域' };
    },
  });

  useAgentCommand({
    name: 'inspect_comic_canvas',
    label: '查看漫画合成预览',
    description: '观察漫画画布或隐藏嵌字的底图。',
    parameters: { hideLettering: 'true 隐藏气泡和独立文字' },
    readOnly: true,
    scope: () => comicAgentScopeRef.current,
    execute: async args => {
      const snapshotDraft = latestComicDraftRef.current;
      const hideLettering = args.hideLettering === true;
      const preview = hideLettering ? { ...snapshotDraft, bubbles: [], texts: [] } : snapshotDraft;
      const bitmap = await createImageBitmap(await renderComicPageToBlob(preview));
      try {
        if (draftRef.current !== snapshotDraft || !comicAgentScopeRef.current) throw new Error('漫画页已变化，请重新观察');
        const ratio = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
        canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('无法读取漫画画布');
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        return {
          label: snapshotDraft.title,
          canvas: { pageId: snapshotDraft.id, width: snapshotDraft.width, height: snapshotDraft.height, hideLettering },
          image: { mimeType: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.78).split(',')[1] },
        };
      } finally {
        bitmap.close();
      }
    },
  });

  useAgentCommand({
    name: 'switch_comic_page',
    label: '切换漫画页',
    readOnly: true,
    description: '按页码或页面 ID 切换当前作品的漫画页，返回实际打开的页面。',
    scope: () => comicAgentScopeRef.current,
    parameters: { pageNumber: '从 1 开始，P01 传 1', pageId: '可用页面 ID 代替页码', bookId: '可选，校验当前作品' },
    execute: args => {
      const { pageNumber, pageId, bookId } = args;
      const book = booksRef.current.find(item => item.id === activeBookIdRef.current);
      if (!book || (bookId !== undefined && bookId !== book.id)) throw new Error('当前漫画作品与目标不符');
      if (pageNumber !== undefined && (typeof pageNumber !== 'number' || !Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > book.pages.length)) {
        throw new Error('页码超出当前作品范围 1–' + book.pages.length);
      }
      if (pageId !== undefined && typeof pageId !== 'string') throw new Error('当前作品中找不到匹配的漫画页，请核对页码或页面 ID');
      const index = typeof pageNumber === 'number' ? pageNumber - 1 : book.pages.findIndex(item => item.id === pageId);
      const page = book.pages[index];
      if (!page || (pageId !== undefined && pageId !== page.id)) throw new Error('当前作品中找不到匹配的漫画页，请核对页码或页面 ID');
      if (draftRef.current.id !== page.id) {
        if (cleaningInFlightRef.current) {
          throw new Error('正在智能修补中，请稍候再切页');
        }
        if (generationInFlightRef.current || generatingMode) {
          throw new Error('正在生成中，请先等待完成或取消后再切换页面');
        }
        const readOnlyCall = args.agentPermissionMode === 'read_only';
        flushSync(() => switchToPage(book.id, page, { persistLeaving: readOnlyCall ? 'memory' : 'server' }));
      }
      const opened = draftRef.current;
      if (opened.id !== page.id) throw new Error('切页未完成，请重新读取漫画页');
      return { bookId: book.id, pageId: opened.id, pageNumber: index + 1, pageCount: book.pages.length, title: opened.title };
    },
  });

  useAgentCommand({
    name: 'get_comic_studio_state',
    label: '读取漫画工坊当前状态',
    description: '读取当前漫画工坊的书籍、页码、画布尺寸、创作模式、分镜格、定位点/气泡数量、角色参考、画风及分镜模板数量摘要。',
    parameters: { type: 'object', properties: {} },
    readOnly: true,
    scope: () => comicAgentScopeRef.current,
    execute: () => {
      const currentDraft = latestComicDraftRef.current;
      const currentBook = latestActiveBookRef.current;
      const currentChains = latestChainsRef.current;
      const currentCustomTemplates = latestCustomTemplatesRef.current;
      const matchedStyleChain = currentDraft.styleChainId
        ? currentChains.find(c => c.id === currentDraft.styleChainId)
        : undefined;
      const panels = currentDraft.panels.map((panel, index) => {
        const box = getPanelBoundingBox(panel.points, 1, 1);
        return {
          index: index + 1,
          id: panel.id,
          name: panel.name,
          box: {
            x: roundCoord3(box.minX),
            y: roundCoord3(box.minY),
            width: roundCoord3(box.width),
            height: roundCoord3(box.height),
          },
          prompt: summarizeText(panel.prompt),
          anchorCount: panel.anchors.length,
          hasImage: Boolean(panel.image?.url),
        };
      });
      const anchorCount = currentDraft.panels.reduce((sum, panel) => sum + panel.anchors.length, 0);

      return {
        book: {
          id: currentBook?.id || activeBookId,
          title: currentBook?.title || '',
          pageCount: currentBook?.pages.length || 1,
        },
        page: {
          id: currentDraft.id,
          title: currentDraft.title || '',
          index: latestActivePageIndexRef.current,
        },
        pageNumber: latestActivePageIndexRef.current + 1,
        pageCount: currentBook?.pages.length || 1,
        ...summarizeComicGeneratedPageImage(currentDraft),
        v5Model: currentDraft.v5Model,
        selection: latestComicSelectionRef.current,
        canvas: {
          width: currentDraft.width,
          height: currentDraft.height,
          gutterPx: currentDraft.gutterPx,
          paperPresetId: currentDraft.paperPresetId,
          colorMode: currentDraft.colorMode,
          colorPreference: currentDraft.colorPreference ?? 'auto',
          dialogueMode: currentDraft.dialogueMode,
        },
        creationMode: currentDraft.creationMode,
        panels: { count: panels.length, items: panels },
        anchorCount,
        bubbleCount: currentDraft.bubbles.length,
        style: {
          styleChainId: currentDraft.styleChainId || null,
          styleChainName: matchedStyleChain?.name || null,
          globalBasePrompt: summarizeText(currentDraft.globalBasePrompt, 200),
          globalNegativePrompt: summarizeText(currentDraft.globalNegativePrompt, 160),
        },
        templates: {
          builtinCount: COMIC_LAYOUT_TEMPLATES.length,
          customCount: currentCustomTemplates.length,
        },
      };
    },
  });

  useAgentCommand({
    name: 'list_comic_templates',
    label: '查询漫画分镜模板列表',
    description: '列出全部内置与用户自定义分镜模板（含 templateId、名称、分类、格数与简介），可按 category 过滤内置模板。',
    parameters: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: '可选内置模板分类过滤（narrative / hero / strip / all）',
        },
      },
    },
    readOnly: true,
    scope: () => comicAgentScopeRef.current,
    execute: (args) => {
      const category = typeof args.category === 'string' ? args.category.trim() : '';
      const categoryLabelMap = new Map(COMIC_LAYOUT_TEMPLATE_CATEGORIES.map(item => [item.id, item.label]));
      const builtinSource = category && category !== 'all'
        ? COMIC_LAYOUT_TEMPLATES.filter(tpl => tpl.category === category)
        : COMIC_LAYOUT_TEMPLATES;
      return {
        categories: COMIC_LAYOUT_TEMPLATE_CATEGORIES.map(cat => ({ id: cat.id, label: cat.label })),
        builtin: builtinSource.map(tpl => ({
          id: tpl.id,
          label: tpl.label,
          category: tpl.category,
          categoryLabel: categoryLabelMap.get(tpl.category) || tpl.category,
          panelCount: tpl.panelCount,
          description: tpl.description,
        })),
        custom: latestCustomTemplatesRef.current.map(tpl => ({
          id: tpl.id,
          label: tpl.label,
          panelCount: tpl.panels.length,
          createdAt: tpl.createdAt,
        })),
      };
    },
  });

  useAgentCommand({
    name: 'apply_comic_template',
    label: '套用漫画分镜模板',
    description: '套用内置或自定义分镜模板。已有内容时由用户选择副本或本页，后续请使用返回的 pageId。',
    parameters: {
      type: 'object',
      properties: {
        pageId: { type: 'string', description: '可选当前页 id；省略时使用当前页' },
        mode: { type: 'string', enum: ['manual'], description: '可选创作模式；统一分格画布固定为 manual' },
        templateId: { type: 'string', description: '分镜模板 id（可先调用 list_comic_templates 查询）' },
        custom: { type: 'boolean', description: '可选指定是否自定义模板；省略时自动在内置与自定义模板中匹配' },
        scope: { type: 'string', enum: ['full', 'top', 'bottom', 'left', 'right'], description: '套用区域，默认 full' },
      },
      required: ['templateId'],
    },
    scope: () => comicAgentScopeRef.current,
    execute: async (args) => {
      const templateId = typeof args.templateId === 'string' ? args.templateId.trim() : '';
      if (!templateId) {
        throw new Error('缺少 templateId，请先调用 list_comic_templates 获取有效模板 id');
      }
      const rawScope = typeof args.scope === 'string' && args.scope.trim() ? args.scope.trim() : 'full';
      if (!VALID_TEMPLATE_SCOPES.has(rawScope as ComicTemplateScope)) {
        throw new Error(`不支持的套用区域「${rawScope}」，可选值为 full / top / bottom / left / right`);
      }
      const scope = rawScope as ComicTemplateScope;
      const currentDraft = latestComicDraftRef.current;
      if (args.pageId !== undefined && args.pageId !== currentDraft.id) {
        throw new Error('当前页与目标页不同，请先用 switch_comic_page 切换到目标页');
      }
      const builtinMatch = args.custom === true
        ? undefined
        : COMIC_LAYOUT_TEMPLATES.find(item => item.id === templateId);
      const customMatch = args.custom === false
        ? undefined
        : latestCustomTemplatesRef.current.find(item => item.id === templateId);
      const beforeIds = new Set(currentDraft.panels.map(item => item.id));
      const freshPanelIds = (nextDraft: ComicPageDraft) => (
        nextDraft.panels.filter(item => !beforeIds.has(item.id)).map(item => item.id)
      );

      const template = builtinMatch || customMatch;
      if (!template) throw new Error('未找到分镜模板「' + templateId + '」，请先调用 list_comic_templates 获取有效 templateId');
      const nextDraft = await (builtinMatch ? handleApplyTemplate : handleApplyCustomTemplate)(template.id, scope);
      if (!nextDraft) return { ok: false, cancelled: true, pageId: currentDraft.id };
      return {
        ok: true,
        templateId: template.id,
        label: template.label,
        custom: !builtinMatch,
        scope,
        mode: nextDraft.creationMode,
        panelCount: nextDraft.panels.length,
        pageId: nextDraft.id,
        panelIds: freshPanelIds(nextDraft),
      };
    },
  });

  useAgentCommand({
    name: 'list_comic_anchors',
    label: '读取漫画定位点列表',
    description: '读取当前漫画页（AI 整页或手动分镜格）的全部角色／场景／气泡定位点（含 1 起始序号、id、标签、提示词与坐标）。',
    parameters: { type: 'object', properties: { panelId: { type: 'string', description: '手动模式下可选指定分镜格 id；省略时读取当前选中格' } } },
    readOnly: true,
    scope: () => comicAgentScopeRef.current,
    execute: (args) => {
      const currentDraft = latestComicDraftRef.current;
      const currentSelection = latestComicSelectionRef.current;
      
      const panel = resolveTargetManualPanel(currentDraft, currentSelection, args.panelId);
      if (!panel) return { creationMode: 'manual', anchors: [] };
      const selectedId = currentSelection?.kind === 'panel-anchor' && currentSelection.panelId === panel.id ? currentSelection.id : panel.anchors[0]?.id;
      return {
        creationMode: 'manual',
        panelId: panel.id,
        panelName: panel.name,
        anchors: panel.anchors.map((anchor, index) => ({
          index: index + 1,
          id: anchor.id,
          kind: anchor.kind,
          label: anchor.label,
          prompt: anchor.prompt,
          negativePrompt: anchor.negativePrompt,
          x: anchor.x,
          y: anchor.y,
          enabled: anchor.enabled,
          selected: anchor.id === selectedId,
          ...(anchor.kind === 'bubble' ? { bubbleText: anchor.bubbleText || '' } : {}),
        })),
      };
    },
  });

  useAgentCommand({
    name: 'list_comic_cast',
    label: '读取本话出场角色表',
    description: '读取当前漫画作品的本话出场角色表。',
    parameters: { type: 'object', properties: {} },
    readOnly: true,
    scope: () => comicAgentScopeRef.current,
    execute: () => {
      const book = getLatestActiveBook();
      const castMembers = normalizeComicBookCastMembers(book?.spec?.castMembers);
      return { bookId: book?.id || activeBookIdRef.current, castMembers };
    },
  });

  useAgentCommand({
    name: 'update_comic_cast',
    label: '更新本话出场角色表',
    description: '按 upsert/replace/remove 更新当前作品的角色名称和正负面提示词。',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['upsert', 'replace', 'remove'], description: '默认 upsert' },
        members: { type: 'array', description: '部分或完整角色成员数组' },
        ids: { type: 'array', items: { type: 'string' }, description: 'remove 模式要移除的角色 id' },
      },
    },
    scope: () => comicAgentScopeRef.current,
    execute: (args) => {
      const book = getLatestActiveBook();
      if (!book) throw new Error('当前没有可更新的漫画作品');
      const rawMode = typeof args.mode === 'string' && args.mode.trim() ? args.mode.trim() : 'upsert';
      if (rawMode !== 'upsert' && rawMode !== 'replace' && rawMode !== 'remove') {
        throw new Error(`不支持的更新模式「${rawMode}」，仅支持 upsert / replace / remove`);
      }
      if (args.members !== undefined && !Array.isArray(args.members)) {
        throw new Error('members 必须为角色成员数组');
      }
      if (args.ids !== undefined && (!Array.isArray(args.ids) || args.ids.some(id => typeof id !== 'string'))) {
        throw new Error('ids 必须为角色 id 字符串数组');
      }
      const baseSpec = extractComicBookSpec(book, draftRef.current, comicPrefs);
      const existing = normalizeComicBookCastMembers(baseSpec.castMembers);
      const rawMembers = (Array.isArray(args.members) ? args.members : []) as Partial<ComicBookCastMember>[];
      let nextMembers: ComicBookCastMember[];
      if (rawMode === 'replace') {
        nextMembers = normalizeComicBookCastMembers(rawMembers);
      } else if (rawMode === 'remove') {
        const removeIds = new Set(
          (Array.isArray(args.ids) ? args.ids : [])
            .map(id => String(id).trim())
            .filter(Boolean),
        );
        if (removeIds.size === 0) throw new Error('remove 模式需要提供 ids');
        nextMembers = normalizeComicBookCastMembers(existing.filter(member => !removeIds.has(member.id)));
      } else {
        const merged: Partial<ComicBookCastMember>[] = existing.map(member => ({ ...member }));
        for (const raw of rawMembers) {
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
          const id = typeof raw.id === 'string' ? raw.id.trim() : '';
          const index = id ? merged.findIndex(member => String(member.id || '').trim() === id) : -1;
          if (index >= 0) merged[index] = { ...merged[index], ...raw, id: merged[index].id };
          else merged.push(raw);
        }
        nextMembers = normalizeComicBookCastMembers(merged);
      }
      const nextSpec: ComicBookSpec = { ...baseSpec, castMembers: nextMembers };
      const updatedBook: ComicBook = { ...book, spec: nextSpec, updatedAt: Date.now() };
      const nextBooks = booksRef.current.map(item => (item.id === book.id ? updatedBook : item));
      persistBooks(nextBooks, updatedBook);
      return { ok: true, bookId: book.id, castCount: nextMembers.length, castMembers: nextMembers };
    },
  });

  useAgentCommand({
    name: 'add_comic_page',
    label: '新增漫画页',
    description: '在指定作品末尾新增一页，沿用当前话画风且不继承收费精准参考。',
    parameters: {
      type: 'object',
      properties: {
        bookId: { type: 'string' },
        title: { type: 'string' },
        layout: { type: 'string', enum: ['single-frame', 'classic-4-121', 'blank'] },
        paperPresetId: { type: 'string' },
        layoutLockMode: { type: 'string', enum: ['infill', 'txt2img'] },
        switchToNewPage: { type: 'boolean', description: '默认 true' },
      },
    },
    scope: () => comicAgentScopeRef.current,
    execute: (args) => {
      const bookId = resolvePageBookId(args.bookId);
      if (!booksRef.current.some(book => book.id === bookId)) throw new Error('未找到目标漫画作品');
      const rawLayout = args.layout === undefined ? undefined : String(args.layout).trim();
      if (rawLayout !== undefined && rawLayout !== 'single-frame' && rawLayout !== 'classic-4-121' && rawLayout !== 'blank') {
        throw new Error(`不支持的页面布局「${rawLayout}」`);
      }
      if (args.layoutLockMode !== undefined && args.layoutLockMode !== 'infill' && args.layoutLockMode !== 'txt2img') {
        throw new Error(`不支持的分镜方式「${String(args.layoutLockMode)}」`);
      }
      let created: ComicPageMutationSummary | undefined;
      flushSync(() => {
        created = handleAddPageToBook(bookId, {
          title: typeof args.title === 'string' ? args.title : undefined,
          layout: rawLayout as ComicNewPageLayout | undefined,
          paperPresetId: typeof args.paperPresetId === 'string' && args.paperPresetId.trim() ? args.paperPresetId.trim() : undefined,
          layoutLockMode: args.layoutLockMode as ComicAiLayoutLockMode | undefined,
          switchToNewPage: args.switchToNewPage !== false,
        });
      });
      if (!created) throw new Error('新增漫画页失败');
      return { ok: true, ...created };
    },
  });

  useAgentCommand({
    name: 'duplicate_comic_page',
    label: '复制漫画页',
    description: '复制指定或当前漫画页并插入其后。',
    parameters: {
      type: 'object',
      properties: {
        bookId: { type: 'string' },
        pageId: { type: 'string', description: '省略默认当前页' },
        switchToNewPage: { type: 'boolean', description: '默认 true' },
      },
    },
    scope: () => comicAgentScopeRef.current,
    execute: (args) => {
      const bookId = resolvePageBookId(args.bookId);
      const book = booksRef.current.find(item => item.id === bookId);
      if (!book) throw new Error('未找到目标漫画作品');
      const pageId = typeof args.pageId === 'string' && args.pageId.trim() ? args.pageId.trim() : draftRef.current.id;
      if (!book.pages.some(page => page.id === pageId)) throw new Error('未找到指定漫画页');
      let duplicated: ComicPageMutationSummary | undefined;
      flushSync(() => {
        duplicated = handleDuplicatePageInBook(bookId, pageId, { switchToNewPage: args.switchToNewPage !== false });
      });
      if (!duplicated) throw new Error('复制漫画页失败');
      return { ok: true, ...duplicated };
    },
  });

  useAgentCommand({
    name: 'reorder_comic_pages',
    label: '调整漫画页顺序',
    description: '按 1 起始页码 fromIndex/toIndex 或完整 pageIds 排列调整页序并落盘。',
    parameters: {
      type: 'object',
      properties: {
        bookId: { type: 'string' },
        fromIndex: { type: 'number', description: '1 起始起始页序号' },
        toIndex: { type: 'number', description: '1 起始目标页序号' },
        pageIds: { type: 'array', items: { type: 'string' }, description: '完整页面 id 新排列' },
      },
    },
    scope: () => comicAgentScopeRef.current,
    execute: (args) => {
      const bookId = resolvePageBookId(args.bookId);
      const book = booksRef.current.find(item => item.id === bookId);
      if (!book) throw new Error('未找到目标漫画作品');
      const leaving = draftRef.current;
      const basePages = bookId === activeBookIdRef.current
        ? book.pages.map(page => (page.id === leaving.id ? leaving : page))
        : book.pages;
      let rawNextPages: ComicPageDraft[];
      if (args.pageIds !== undefined) {
        if (
          !Array.isArray(args.pageIds)
          || args.pageIds.length !== basePages.length
          || args.pageIds.some(id => typeof id !== 'string')
        ) {
          throw new Error(`pageIds 必须包含当前作品全部 ${basePages.length} 页的 id`);
        }
        const requested = args.pageIds.map(id => String(id).trim());
        if (new Set(requested).size !== basePages.length) throw new Error('pageIds 不能包含重复页面 id');
        const pageMap = new Map(basePages.map(page => [page.id, page]));
        const reordered: ComicPageDraft[] = [];
        for (const id of requested) {
          const page = pageMap.get(id);
          if (!page) throw new Error(`pageIds 包含不属于当前作品的页面「${id}」`);
          reordered.push(page);
        }
        rawNextPages = reordered;
      } else {
        const fromRaw = Number(args.fromIndex);
        const toRaw = Number(args.toIndex);
        if (!Number.isInteger(fromRaw) || !Number.isInteger(toRaw)) {
          throw new Error('请提供 pageIds，或同时提供 1 起始的整数 fromIndex 与 toIndex');
        }
        if (fromRaw < 1 || fromRaw > basePages.length || toRaw < 1 || toRaw > basePages.length) {
          throw new Error(`页码超出当前作品范围 1–${basePages.length}`);
        }
        rawNextPages = [...basePages];
        if (fromRaw !== toRaw) {
          const [moved] = rawNextPages.splice(fromRaw - 1, 1);
          rawNextPages.splice(toRaw - 1, 0, moved);
        }
      }
      const nextPages = syncDefaultComicPageTitles(rawNextPages);
      const updatedBook: ComicBook = { ...book, pages: nextPages, updatedAt: Date.now() };
      const nextBooks = booksRef.current.map(item => (item.id === bookId ? updatedBook : item));
      flushSync(() => {
        persistBooks(nextBooks, updatedBook);
        syncActiveDraftTitle(nextPages);
      });
      return {
        ok: true,
        bookId,
        pageCount: nextPages.length,
        pageIds: nextPages.map(page => page.id),
        activePageId: draftRef.current.id,
      };
    },
  });

  useAgentCommand({
    name: 'delete_comic_page',
    label: '删除漫画页',
    description: '删除指定或当前漫画页；仅剩 1 页时拒绝。完全访问权限直接删除，否则弹窗确认。',
    parameters: {
      type: 'object',
      properties: {
        bookId: { type: 'string' },
        pageId: { type: 'string', description: '省略默认当前页' },
      },
    },
    scope: () => comicAgentScopeRef.current,
    execute: async (args) => {
      const bookId = resolvePageBookId(args.bookId);
      const book = booksRef.current.find(item => item.id === bookId);
      if (!book) throw new Error('未找到目标漫画作品');
      const pageId = typeof args.pageId === 'string' && args.pageId.trim() ? args.pageId.trim() : draftRef.current.id;
      if (!book.pages.some(page => page.id === pageId)) throw new Error('未找到指定漫画页');
      if (book.pages.length <= 1) throw new Error('至少保留 1 页，不能删除最后一页');
      const result = await handleDeletePageInBook(bookId, pageId, {
        skipConfirm: args.agentPermissionMode === 'full',
      });
      if (!result) throw new Error('删除漫画页失败');
      if (result.cancelled) return { ok: false, cancelled: true, pageId };
      return result;
    },
  });

  useAgentCommand({
    name: 'apply_comic_storyboard',
    label: '落盘漫画分镜规划',
    description: '将 plan_storyboard 结果或统一 panels 格式一次原子写入当前页分格与格内锚点，可一次撤销。',
    parameters: {
      type: 'object',
      properties: {
        pageId: { type: 'string', description: '当前页 id（省略默认当前页）' },
        title: { type: 'string' },
        guidePanels: { type: 'array' },
        anchors: { type: 'array' },
        panels: { type: 'array' },
        preserveExistingPanels: { type: 'boolean' },
        dialogueMode: { type: 'string', enum: ['clean-vector', 'ai-bubble'] },
        layoutLockMode: { type: 'string', enum: ['infill', 'txt2img'] },
      },
    },
    scope: () => comicAgentScopeRef.current,
    execute: (args) => {
      const currentDraft = draftRef.current;
      const targetPageId = typeof args.pageId === 'string' && args.pageId.trim() ? args.pageId.trim() : currentDraft.id;
      if (targetPageId !== currentDraft.id) {
        throw new Error('当前页与目标页不同，请先用 switch_comic_page 切换到目标页');
      }
      if (args.layoutLockMode !== undefined && args.layoutLockMode !== 'infill' && args.layoutLockMode !== 'txt2img') {
        throw new Error(`不支持的分镜方式「${String(args.layoutLockMode)}」`);
      }
      const built = buildStoryboardPanelsFromPlan(
        currentDraft,
        args as ComicApplyStoryboardInput,
        getLatestActiveBookCastMembers(),
      );
      let changed = false;
      flushSync(() => {
        applyDraftChange(current => {
          if (current.id !== targetPageId) throw new Error('当前页已变化，请重新读取漫画页');
          changed = true;
          return {
            ...current,
            ...(built.title ? { title: built.title } : {}),
            dialogueMode: built.dialogueMode,
            ...(built.layoutLockMode ? { aiPage: { ...current.aiPage, layoutLockMode: built.layoutLockMode } } : {}),
            panels: built.panels,
          };
        }, true);
      });
      if (!changed) throw new Error('漫画分镜落盘失败，请重新读取漫画页');
      const applied = draftRef.current;
      const nextSelection = defaultPanelSelection(applied.panels);
      latestComicSelectionRef.current = nextSelection;
      setSelection(nextSelection);
      setInspectorTab('panel');
      const effectiveLayoutLockMode: ComicAiLayoutLockMode = applied.aiPage?.layoutLockMode === 'txt2img' ? 'txt2img' : 'infill';
      return {
        ok: true,
        pageId: applied.id,
        panelCount: built.panelCount,
        panelIds: built.panels.map(panel => panel.id),
        anchorCount: built.anchorCount,
        layoutLockMode: effectiveLayoutLockMode,
        dialogueMode: applied.dialogueMode,
      };
    },
  });

  useAgentCommand({
    name: 'generate_comic_page',
    label: '生成漫画整页',
    description: '受控整页生成：只读拦截、标准权限确认费用、完全访问直行；支持 requestId 幂等防重。',
    parameters: {
      type: 'object',
      properties: {
        pageId: { type: 'string', description: '当前页 id（省略默认当前页）' },
        layoutLockMode: { type: 'string', enum: ['infill', 'txt2img'], description: '生成前切换当前页分镜方式' },
        requestId: { type: 'string', description: '幂等请求 ID' },
        agentPermissionMode: { type: 'string', enum: ['read_only', 'standard', 'full'] },
      },
    },
    scope: () => comicAgentScopeRef.current,
    execute: async (args, signal) => {
      const currentDraft = draftRef.current;
      const targetPageId = typeof args.pageId === 'string' && args.pageId.trim() ? args.pageId.trim() : currentDraft.id;
      if (targetPageId !== currentDraft.id) {
        throw new Error('当前页与目标页不同，请先用 switch_comic_page 切换到目标页');
      }
      if (args.layoutLockMode !== undefined && args.layoutLockMode !== 'infill' && args.layoutLockMode !== 'txt2img') {
        throw new Error(`不支持的分镜方式「${String(args.layoutLockMode)}」`);
      }
      if (args.layoutLockMode === 'infill' || args.layoutLockMode === 'txt2img') {
        flushSync(() => {
          applyDraftChange(current => ({
            ...current,
            aiPage: { ...current.aiPage, layoutLockMode: args.layoutLockMode as ComicAiLayoutLockMode },
          }), true);
        });
      }
      const rawPermissionMode = typeof args.agentPermissionMode === 'string' ? args.agentPermissionMode : undefined;
      const agentPermissionMode: AgentPermissionMode | undefined = rawPermissionMode === 'read_only'
        || rawPermissionMode === 'standard'
        || rawPermissionMode === 'full'
        ? rawPermissionMode
        : undefined;
      const requestId = typeof args.requestId === 'string' && args.requestId.trim() ? args.requestId.trim() : undefined;
      return handleGeneratePage({
        agent: true,
        agentPermissionMode,
        requestId,
        signal,
      });
    },
  });

  useAgentCommand({
    name: 'add_comic_anchor',
    label: '新增漫画角色或定位点',
    description: '直接向当前漫画页（AI 整页或当前手动分镜格）添加一个角色／气泡定位点并选中，无需点击页面按钮或搜索框。',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['character', 'bubble'], description: '定位点类型，默认 character' },
        label: { type: 'string', description: '定位点显示名称，例如角色名' },
        prompt: { type: 'string', description: '该定位点的英文提示词' },
        negativePrompt: { type: 'string', description: '可选负面提示词' },
        x: { type: 'number', description: '归一化横坐标 0.05~0.95' },
        y: { type: 'number', description: '归一化纵坐标 0.05~0.95' },
        bubbleText: { type: 'string', description: '气泡定位台词文本' },
        castId: { type: 'string', description: '本话角色表成员 id 或名称；自动带入角色词与来源角色' },
        sourceCharacterId: { type: 'string', description: '可选来源角色链 id' },
        panelId: { type: 'string', description: '手动模式下可选指定分镜格 id' },
      },
    },
    scope: () => comicAgentScopeRef.current,
    execute: (args) => {
      const currentDraft = latestComicDraftRef.current;
      const currentSelection = latestComicSelectionRef.current;
      const rawKind = typeof args.kind === 'string' ? args.kind.trim() : '';
      if (rawKind && rawKind !== 'character' && rawKind !== 'bubble') {
        throw new Error(`不支持的定位点类型「${rawKind}」：仅支持 character 或 bubble；环境/场景描述请直接写入分镜格 prompt`);
      }
      const kind = rawKind === 'bubble' ? 'bubble' : 'character';
      const defaultPrefix = kind === 'character' ? '角色' : '气泡';
      const rawCastId = typeof args.castId === 'string' ? args.castId.trim() : '';
      let castMember: ComicBookCastMember | undefined;
      if (rawCastId) {
        const activeBookNow = booksRef.current.find(book => book.id === activeBookIdRef.current) || booksRef.current[0];
        const castMembers = activeBookNow?.spec?.castMembers || [];
        castMember = castMembers.find(member => member.id === rawCastId || member.label === rawCastId);
        if (!castMember) throw new Error(`未找到本话角色「${rawCastId}」，请先调用 list_comic_cast 核对`);
      }
      const explicitLabel = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : '';
      const explicitPrompt = typeof args.prompt === 'string' ? args.prompt : undefined;
      const explicitNegative = typeof args.negativePrompt === 'string' ? args.negativePrompt : undefined;
      const explicitSource = typeof args.sourceCharacterId === 'string' ? args.sourceCharacterId.trim() : '';
      const sourceCharacterId = explicitSource || (castMember ? (castMember.characterChainId || castMember.id) : '');

      const panel = resolveTargetManualPanel(currentDraft, currentSelection, args.panelId);
      if (!panel) throw new Error('当前没有可添加定位点的分镜格');
      if (panel.anchors.length >= COMIC_ANCHOR_HARD_LIMIT) {
        throw new Error(`当前分镜格已达 ${COMIC_ANCHOR_HARD_LIMIT} 个定位点上限`);
      }
      const count = panel.anchors.length;
      const anchor: ComicAnchor = {
        id: createUuid(),
        kind,
        label: explicitLabel || (castMember?.label || `${defaultPrefix} ${count + 1}`),
        prompt: explicitPrompt !== undefined ? explicitPrompt : (castMember?.prompt || ''),
        negativePrompt: explicitNegative !== undefined ? explicitNegative : (castMember?.negativePrompt || ''),
        autoPosition: args.x === undefined && args.y === undefined,
        x: clampAnchorCoord(args.x, 0.3 + ((count * 0.2) % 0.45)),
        y: clampAnchorCoord(args.y, 0.3 + ((count * 0.2) % 0.45)),
        enabled: true,
        ...(sourceCharacterId ? { sourceCharacterId } : {}),
        ...(kind === 'bubble' ? { bubbleText: typeof args.bubbleText === 'string' ? args.bubbleText : '', bubbleShape: undefined, bubbleWritingMode: 'vertical' as const } : {}),
      };
      const anchors = appendComicAnchor(panel, anchor, currentDraft);
      const nextSelection: ComicSelection = { kind: 'panel-anchor', panelId: panel.id, id: anchor.id };
      latestComicDraftRef.current = {
        ...currentDraft,
        panels: currentDraft.panels.map(item => item.id === panel.id ? { ...item, anchors } : item),
      };
      latestComicSelectionRef.current = nextSelection;
      handleUpdatePanel(panel.id, cur => ({ ...cur, anchors }), true);
      handleSelectWithTab(nextSelection);
      return { ok: true, creationMode: 'manual', panelId: panel.id, index: count + 1, anchor: anchors[count] };
    },
  });

  useAgentCommand({
    name: 'update_comic_anchor',
    label: '切换或编辑漫画定位点',
    description: '按 1 起始序号（index）或 id 直接选中、编辑或删除当前漫画页的指定定位点，无需反复点击折叠卡片。',
    parameters: {
      type: 'object',
      properties: {
        index: { type: 'number', description: '1 起始定位点序号（如 1、2）' },
        id: { type: 'string', description: '定位点 id（与 index 二选一）' },
        panelId: { type: 'string', description: '手动模式下可选指定分镜格 id' },
        label: { type: 'string' },
        prompt: { type: 'string' },
        negativePrompt: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
        enabled: { type: 'boolean' },
        bubbleText: { type: 'string' },
        remove: { type: 'boolean', description: '设为 true 时删除该定位点' },
      },
    },
    scope: () => comicAgentScopeRef.current,
    execute: (args) => {
      const currentDraft = latestComicDraftRef.current;
      const currentSelection = latestComicSelectionRef.current;
      const findAnchor = (list: ComicAnchor[]) => {
        if (typeof args.id === 'string' && args.id.trim()) {
          const targetId = args.id.trim();
          const idx = list.findIndex(item => item.id === targetId);
          return idx >= 0 ? { anchor: list[idx], idx } : null;
        }
        const idx = Number.isInteger(Number(args.index)) ? Number(args.index) - 1 : -1;
        return idx >= 0 && idx < list.length ? { anchor: list[idx], idx } : null;
      };
      const patchAnchor = (anchor: ComicAnchor): ComicAnchor => ({
        ...anchor,
        ...(typeof args.label === 'string' ? { label: args.label } : {}),
        ...(typeof args.prompt === 'string' ? { prompt: args.prompt } : {}),
        ...(typeof args.negativePrompt === 'string' ? { negativePrompt: args.negativePrompt } : {}),
        ...(args.x !== undefined || args.y !== undefined ? { autoPosition: false } : {}),
        ...(args.x !== undefined ? { x: clampAnchorCoord(args.x, anchor.x) } : {}),
        ...(args.y !== undefined ? { y: clampAnchorCoord(args.y, anchor.y) } : {}),
        ...(typeof args.enabled === 'boolean' ? { enabled: args.enabled } : {}),
        ...(typeof args.bubbleText === 'string' ? { bubbleText: args.bubbleText } : {}),
        ...(typeof args.bubbleShape === 'string' && VALID_BUBBLE_SHAPE_IDS.has(args.bubbleShape.trim())
          ? { bubbleShape: args.bubbleShape.trim() as ComicBubbleShape }
          : {}),
        ...(typeof args.customAssetId === 'string' ? { customAssetId: args.customAssetId.trim() || undefined } : {}),
        ...(typeof args.aiPromptTags === 'string' ? { aiPromptTags: args.aiPromptTags.trim() || undefined } : {}),
      });
      
      const panel = resolveTargetManualPanel(currentDraft, currentSelection, args.panelId);
      if (!panel) throw new Error('当前没有可编辑定位点的分镜格');
      const hit = findAnchor(panel.anchors);
      if (!hit) throw new Error('未找到对应的分镜格定位点，请先调用 list_comic_anchors 核对序号或 id');
      if (args.remove === true) {
        latestComicDraftRef.current = {
          ...currentDraft,
          panels: currentDraft.panels.map(item => item.id === panel.id ? { ...item, anchors: item.anchors.filter(a => a.id !== hit.anchor.id) } : item),
        };
        handleUpdatePanel(panel.id, cur => ({ ...cur, anchors: cur.anchors.filter(item => item.id !== hit.anchor.id) }), true);
        if (currentSelection?.kind === 'panel-anchor' && currentSelection.panelId === panel.id && currentSelection.id === hit.anchor.id) {
          const nextSelection: ComicSelection = { kind: 'panel', id: panel.id };
          latestComicSelectionRef.current = nextSelection;
          setSelection(nextSelection);
        }
        return { ok: true, panelId: panel.id, removedId: hit.anchor.id };
      }
      const nextAnchor = patchAnchor(hit.anchor);
      const nextSelection: ComicSelection = { kind: 'panel-anchor', panelId: panel.id, id: nextAnchor.id };
      latestComicDraftRef.current = {
        ...currentDraft,
        panels: currentDraft.panels.map(item => item.id === panel.id ? { ...item, anchors: item.anchors.map(a => a.id === hit.anchor.id ? nextAnchor : a) } : item),
      };
      latestComicSelectionRef.current = nextSelection;
      handleUpdatePanel(panel.id, cur => ({ ...cur, anchors: cur.anchors.map(item => item.id === hit.anchor.id ? nextAnchor : item) }), true);
      handleSelectWithTab(nextSelection);
      return { ok: true, creationMode: 'manual', panelId: panel.id, index: hit.idx + 1, anchor: nextAnchor };
    },
  });

  const toolRailNode = (
    <ComicToolRail
      activeTool={activeTool}
      inspectorOpen={mobileInspectorOpen}
      draft={draft}
      dialogueMode={draft.dialogueMode}
      customTemplates={customTemplates}
      templatePrefs={templatePrefs}
      templateScope={templateScope}
      onTemplateScopeChange={setTemplateScope}
      placement={isMobileViewport ? 'dock' : 'toolbar'}
      onSelectTool={tool => {
        if (tool === 'draw-panel') setDrawPanelAsOverlay(false);
        setActiveTool(tool);
      }}
      onOpenInspector={() => setMobileInspectorOpen(open => !open)}
      onOpenTemplateManager={() => setTemplateManagerOpen(true)}
      onApplyTemplate={(tplId, scope) => void handleApplyTemplate(tplId, scope)}
      onSaveCustomTemplate={handleSaveCustomTemplate}
      onApplyCustomTemplate={(tplId, scope) => void handleApplyCustomTemplate(tplId, scope)}
    />
  );

  return (
    <div
      ref={comicAgentScopeRef}
      className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-transparent"
    >
      <WorkspaceChrome>
        <ComicToolbar
          draft={draft}
          book={activeBook}
          bookTitle={activeBook?.title}
          activePageId={draft.id}
          pageIndex={activePageIndex}
          pageTotal={activeBook?.pages.length || 1}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          exporting={exporting}
          exportingZip={exportingZip}
          zipProgressText={zipProgressText}
          onOpenBookshelf={() => setBookshelfOpen(true)}
          onOpenCreateBook={() => setBookSpecModal({ mode: 'create' })}
          onOpenBookSpec={() => setBookSpecModal({ mode: 'edit', bookId: activeBookId })}
          onSelectPage={handleSelectPage}
          onUndo={handleUndo}
          onRedo={handleRedo}
          saveState={savingNow ? 'saving' : savedFlash ? 'saved' : 'idle'}
          onSaveNow={() => void handleSaveNow()}
          onExport={() => void handleExport()}
          onExportBookZip={book => void handleExportBookZip(book)}
          preferences={comicPrefs}
          onUpdatePreferences={handleUpdateComicPreferences}
          bookSpec={activeBookSpec}
          onLiveBookLayoutChange={handleLiveBookLayoutChange}
          centerSlot={isMobileViewport ? null : toolRailNode}
          canvasAnchorRef={canvasWrapRef}
          onUpdateDraft={applyDraftChange}
        />

      </WorkspaceChrome>

      <ComicConflictDialog
        open={Boolean(conflictDialogOpen && bookConflict?.bookId === activeBookId)}
        message={bookConflict?.message}
        busy={resolvingConflict}
        onDismiss={() => { if (!resolvingConflict) setConflictDialogOpen(false); }}
        onLoadLatest={() => { void handleResolveConflictLoadLatest().finally(() => setConflictDialogOpen(false)); }}
        onOverwrite={() => { void handleResolveConflictForceOverwrite().finally(() => setConflictDialogOpen(false)); }}
        onSaveAsCopy={() => { void handleResolveConflictSaveAsCopy().finally(() => setConflictDialogOpen(false)); }}
      />

      {/* 轻量化三栏布局：[左侧作品组漫画缩略图条] | [宽敞画布 + 底部悬浮轻工具条] | [右侧三步顺序操作栏] */}
      <div className="workspace-fixed-pane comic-workspace-body flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        {!isMobileViewport && (
          <ComicPageStrip
            book={activeBook}
            activePageId={draft.id}
            notify={notify}
            onSelectPage={handleSelectPage}
            onAddPage={handleAddPageToBook}
            onOpenInsertPage={bookId => setInsertPageBookId(bookId)}
            onDuplicatePage={handleDuplicatePageInBook}
            onDeletePage={(bookId, pageId) => void handleDeletePageInBook(bookId, pageId)}
            onOpenBookshelf={() => setBookshelfOpen(true)}
          />
        )}

        <div
          ref={canvasWrapRef}
          className="@container relative flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {recent && !generatingMode && (
            <div className="absolute left-1/2 top-2 z-20 flex -translate-x-1/2 rounded-xl bg-white p-1 text-xs shadow-md dark:bg-gray-900">
              <button type="button" className="flex h-9 touch-none select-none items-center gap-1 whitespace-nowrap rounded-lg px-2 hover:bg-gray-100 dark:hover:bg-gray-800"
                aria-pressed={comparing}
                onContextMenu={e => e.preventDefault()}
                onPointerDown={e => {
                  if (e.button !== 0) return;
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  setComparing(true);
                }}
                onPointerUp={() => setComparing(false)} onPointerCancel={() => setComparing(false)}
                onLostPointerCapture={() => setComparing(false)} onBlur={() => setComparing(false)}
                onKeyDown={e => {
                  if (e.key === 'Escape') setComparing(false);
                  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setComparing(true); }
                }}
                onKeyUp={() => setComparing(false)}>
                <SplitSquareHorizontal size={16} />{t('按住对比')}
              </button>
              <button type="button" title={t('撤回本次重绘')} aria-label={t('撤回本次重绘')} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800"
                onClick={() => applyDraftChange(cur => cur.id === recent.pageId && cur.aiPage.generatedPageImage?.url === recent.after
                  ? { ...cur, aiPage: { ...cur.aiPage, ...recent.before } } : cur)}>
                <UndoRedraw size={16} />
              </button>
            </div>
          )}
          <ComicCanvas
            draft={canvasDraft}
            activeTool={activeTool}
            drawPanelAsOverlay={drawPanelAsOverlay}
            autoAvoidPanels={comicPrefs.autoAvoidPanels}
            onMenuPreview={setGenerationPreview}
            generationPreview={generatingMode ? null : generationPreview}
            constrainToMargins={comicPrefs.constrainToMargins}
            showMarginGuides={comicPrefs.showMarginGuides}
            linkedGutterResize={comicPrefs.linkedGutterResize}
            allowFreeVertexEdit={comicPrefs.allowFreeVertexEdit}
            selection={selection}
            zoom={zoom}
            hidePanelBadges={inspectorTab === 'layers'}
            brushColor={brushColor}
            brushSize={brushSize}
            brushOpacity={brushOpacity}
            generatingPanelId={generatingPanelId}
            livePreviewImage={generatingMode === 'panel' ? activeSession?.preview?.image || null : null}
            generatingPage={generatingMode === 'page'}
            livePagePreviewImage={generatingMode === 'page' ? activeSession?.preview?.image || null : null}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onSelectTool={tool => {
              if (tool === 'draw-panel') setDrawPanelAsOverlay(false);
              setActiveTool(tool);
            }}
            onSelect={handleSelectWithTab}
            onColorSampled={setBrushColor}
            cleaningInProgress={cleaningInProgress}
            onCleanBubbleAtPoint={point => void handleCleanBubbleAtPoint(point)}
            onCleanBubbleInRect={rect => void handleCleanBubbleInRect(rect)}
            onCommitLamaEraseStroke={(points, size) => void handleCommitLamaEraseStroke(points, size)}
            onZoomChange={handleManualZoomChange}
            onZoomFit={handleZoomFit}
            onToggleSnap={() => applyDraftChange(cur => ({ ...cur, snapEnabled: !cur.snapEnabled }), true)}
            onUpdatePanel={handleUpdatePanel}
            onBatchUpdatePanels={handleBatchUpdatePanels}
            onBeginPanelDrag={handleBeginPanelDrag}
            onCommitPanelEdit={handleCommitPanelEdit}
            onTogglePanelOverlay={handleTogglePanelOverlay}
            onTogglePanelBorderless={handleTogglePanelBorderless}
            onSetPanelBleed={handleSetPanelBleed}
            onAddBreakout={handleOpenBreakout}
            onChangeBreakout={handleChangeBreakout}
            onBringPanelOrder={handleBringPanelOrder}
            onDuplicatePanel={handleDuplicatePanel}
            onDeletePanel={handleDeletePanel}
            onAddPanel={handleAddPanel}
            onSliceAtLine={handleSliceAtLine}
            onDuplicateSelection={handleDuplicateSelection}
            onDeleteSelection={handleDeleteSelection}
            onCommitStroke={(stroke: ComicStroke, drawingLayerId?: string) => applyDraftChange(
              cur => appendStrokeToDrawingLayer(
                cur,
                drawingLayerId || resolveActiveDrawingLayerId(cur, selection) || 'draw-1',
                stroke,
              ),
              true,
            )}
            onAddBubbleAt={handleAddBubbleAt}
            onAddTextAt={point => void handleAddTextAt(point)}
            inlineEditRequest={inlineEditRequest}
            onInlineEditClosed={closePlacementEdit}
            onUpdateBubble={(id, updater, commit = true) => applyDraftChange(cur => ({
              ...cur,
              bubbles: cur.bubbles.map(b => b.id === id ? updater(b) : b),
            }), commit)}
            onDuplicateBubble={handleDuplicateBubble}
            onDeleteBubble={id => {
              applyDraftChange(cur => ({ ...cur, bubbles: cur.bubbles.filter(b => b.id !== id) }), true);
              setSelection(null);
            }}
            onMoveBubble={(id, x, y, commit = false) => applyDraftChange(cur => ({
              ...cur,
              bubbles: cur.bubbles.map(b => b.id === id ? { ...b, x, y, tailX: b.tailX + (x - b.x), tailY: b.tailY + (y - b.y) } : b),
            }), commit)}
            onResizeBubble={(id, width, height, commit = false) => applyDraftChange(cur => ({
              ...cur,
              bubbles: cur.bubbles.map(b => b.id === id ? { ...b, width, height } : b),
            }), commit)}
            onEditBubbleText={(id, text, commit) => editLettering('bubble', id, text, commit)}
            onMoveBubbleTail={(id, tailX, tailY, commit = false) => applyDraftChange(cur => ({
              ...cur,
              bubbles: cur.bubbles.map(b => b.id === id ? { ...b, tailX, tailY } : b),
            }), commit)}
            onMoveText={(id, x, y, commit = false) => applyDraftChange(cur => ({
              ...cur,
              texts: cur.texts.map(item => item.id === id ? { ...item, x, y } : item),
            }), commit)}
            onEditFreeText={(id, text, commit) => editLettering('text', id, text, commit)}
          />

          {isMobileViewport && (
            /* 手机端：底部悬浮工具坞，只放轻量工具条，缩放条隐藏 */
            <div className="pointer-events-none absolute inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-20 flex justify-center">
              {toolRailNode}
            </div>
          )}

          <div className="pointer-events-none absolute right-3 bottom-3 z-20 hidden md:block">
            <ComicCanvasZoomBar
              zoom={zoom}
              className="pointer-events-auto"
              onZoomChange={handleManualZoomChange}
              onZoomFit={handleZoomFit}
            />
          </div>
        </div>

        {(() => {
          const inspectorNode = (
                <ComicInspector
                  draft={draft}
                  activeTab={inspectorTab}
                  selection={selection}
                  chains={chains}
                  activeTool={activeTool}
                  brushColor={brushColor}
                  brushSize={brushSize}
                  generatingMode={generatingMode}
                  generatingPanelId={generatingPanelId}
                  generationStageText={zoneProgressPrefix ? `${zoneProgressPrefix}${describeStage(activeSession)}` : describeStage(activeSession)}
                  estimatedCost={estimatedCost}
                  breakoutCost={breakoutCost}
                  forceEmptySeed={forceEmptySeed}
                  onForceEmptySeedChange={onForceEmptySeedChange}
                  notify={notify}
                  bookCastMembers={bookCastMembers}
                  onSelectTab={setInspectorTab}
                  onSelect={handleSelectWithTab}
                  onSetPanelBleed={handleSetPanelBleed}
                  onAddBreakout={handleOpenBreakout}
                  breakoutActions={{
                    hiddenIds,
                    onToggleHidden: id => setHiddenIds(ids => {
                      const next = new Set(ids);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      return next;
                    }),
                    onCreateFromAnchor: (id, anchor) => handleOpenBreakout(id, undefined, anchor),
                    onChangeBreakout: handleChangeBreakout,
                    onDeleteBreakout: handleDeleteBreakout,
                    onRegenerateBreakout: layer => handleOpenBreakout(layer.homePanelId, layer),
                  }}
                  onQuickAddPanel={() => handleAddPanel(rectToPolygon(0.18, 0.22, 0.64, 0.32))}
                  onUpdateDraft={applyDraftChange}
                  onDialogueModeChange={handleDialogueModeChange}
                  onApplyStyleChain={handleApplyStyleChain}
                  onUpdatePanel={handleUpdatePanel}
                  onDeletePanel={handleDeletePanel}
                  onBringPanelOrder={handleBringPanelOrder}
                  onTogglePanelOverlay={handleTogglePanelOverlay}
                  onTogglePanelBorderless={handleTogglePanelBorderless}
                  onBeginPanelSliderEdit={handleBeginPanelSliderEdit}
                  onCommitPanelSliderEdit={handleCommitPanelSliderEdit}
                  onGeneratePage={() => void handleGeneratePage()}
                  onRedrawPanel={(id, strength) => void handleRedrawPanel(id, strength)}
                  onUploadPageImage={file => void handleUploadPageImage(file)}
                  onSelectPageHistoryImage={handleSelectPageHistoryImage}
                  onRestoreOriginalPageImage={handleRestoreOriginalPageImage}
                  onClearPageImage={handleClearPageImage}
                  onGenerationPreview={setGenerationPreview}
                  onCancelGeneration={handleCancelGeneration}
                  onUpdateBubble={(id, updater, commit = true) => applyDraftChange(cur => ({
                    ...cur,
                    bubbles: cur.bubbles.map(b => b.id === id ? updater(b) : b),
                  }), commit)}
                  onDuplicateBubble={handleDuplicateBubble}
                  onDuplicateText={handleDuplicateText}
                  onDeleteBubble={id => {
                    applyDraftChange(cur => ({ ...cur, bubbles: cur.bubbles.filter(b => b.id !== id) }), true);
                    setSelection(null);
                  }}
                  onUpdateText={(id, updater, commit = true) => applyDraftChange(cur => ({
                    ...cur,
                    texts: cur.texts.map(item => item.id === id ? updater(item) : item),
                  }), commit)}
                  onDeleteText={id => {
                    applyDraftChange(cur => ({ ...cur, texts: cur.texts.filter(item => item.id !== id) }), true);
                    setSelection(null);
                  }}
                  onMoveOverlayLayer={handleMoveOverlayLayer}
                  onConvertBubbleToAnchor={id => handleConvertBubblesToAnchors([id])}
                  onConvertAllBubblesToAnchors={() => handleConvertBubblesToAnchors()}
                  onBrushColorChange={setBrushColor}
                  onBrushSizeChange={setBrushSize}
                  onSelectTool={tool => {
                    if (tool === 'draw-panel') setDrawPanelAsOverlay(false);
                    setActiveTool(tool);
                    if (isMobileViewport && (tool === 'bubble' || tool === 'text' || tool === 'eyedropper')) {
                      setMobileInspectorOpen(false);
                    }
                  }}
                  onClearBrushStrokes={() => applyDraftChange(cur => {
                    const synced = syncComicLayerStack(cur);
                    return {
                      ...synced,
                      drawingLayers: (synced.drawingLayers || []).map(layer => ({ ...layer, strokes: [] })),
                      strokes: [],
                    };
                  }, true)}
                  autoAddTextAfterClean={autoAddTextAfterClean}
                  onAutoAddTextAfterCleanChange={setAutoAddTextAfterClean}
                  cleaningInProgress={cleaningInProgress}
                  lamaStatus={lamaStatus}
                  onStartLamaDownload={() => void handleStartLamaDownload()}
                  onPauseLamaDownload={() => void handlePauseLamaDownload()}
                  onDeleteLamaModel={() => void handleDeleteLamaModel()}
                  fontCatalog={fontCatalog}
                  defaultFontId={defaultFontId}
                  downloadingFontId={downloadingFontId}
                  onDownloadFont={id => void handleDownloadFont(id)}
                  onUploadCustomFont={files => void handleUploadCustomFont(files)}
                  onRenameCustomFont={(id, name) => void handleRenameCustomFont(id, name)}
                  onSetDefaultFont={handleSetDefaultFont}
                  onDeleteFont={id => void handleDeleteFont(id)}
                />
          );
          if (isMobileViewport) {
            if (!mobileInspectorOpen || typeof document === 'undefined') return null;
            const ratio = draft.width / draft.height;
            return createPortal(
              <>
                <MobileBottomSheet
                  open={mobileInspectorOpen}
                  title={t('编辑')}
                  onClose={() => setMobileInspectorOpen(false)}
                >
                  {/* 抵消 MobileBottomSheet 内容区默认 p-4，让检查器内部的滚动区与底部固定生成栏贴边 */}
                  <div className="-m-4 flex h-[min(72dvh,38rem)] min-h-0 flex-col pb-[env(safe-area-inset-bottom)]">
                    {inspectorNode}
                  </div>
                </MobileBottomSheet>
                {/* 手机上编辑面板挡住画纸，按住生成按钮时在手指上方预览同一范围。 */}
                {generationPreview && !generatingMode && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none fixed left-1/2 z-[2150] -translate-x-1/2 overflow-hidden rounded-md shadow-xl ring-2 ring-white/80"
                    style={{
                      top: 'max(8px, env(safe-area-inset-top))',
                      width: `min(70vw, ${26 * ratio}dvh, ${14 * ratio}rem)`,
                      aspectRatio: ratio,
                    }}
                  >
                    <ComicPageThumbVisual page={draft} preview={generationPreview} />
                  </div>
                )}
              </>,
              document.querySelector('.agent-stage') || document.body,
            );
          }
          return (
            <div
              ref={inspectorPaneRef}
              className="comic-inspector-pane relative hidden h-full flex-none md:flex"
              style={inspectorWidth !== null
                ? {
                  width: effectiveInspectorWidth,
                  maxWidth: 'var(--comic-inspector-limit, calc(100% - 456px))',
                }
                : { width: effectiveInspectorWidth }}
            >
              <button
                type="button"
                aria-label={t('调整属性面板宽度')}
                title={t('拖动调整宽度；双击恢复默认')}
                onPointerDown={handleInspectorResizeStart}
                onDoubleClick={resetInspectorWidth}
                className="comic-inspector-resize-handle group absolute -left-1 top-0 bottom-0 z-30 hidden w-2 cursor-col-resize outline-none md:block"
              >
                <span className={`absolute inset-y-0 left-1/2 w-px -translate-x-1/2 transition-colors ${inspectorResizing ? 'bg-indigo-500' : 'bg-transparent group-hover:bg-indigo-400'}`} />
              </button>
              <div className="min-h-0 min-w-0 flex-1">
                {inspectorNode}
              </div>
            </div>
          );
        })()}
      </div>

      {breakoutDialogOpen && (
        <ComicBreakoutModal
          initial={breakoutTarget.layer}
          sourceAnchor={breakoutTarget.sourceAnchor}
          anchors={draft.panels.find(p => p.id === breakoutTarget.panelId)?.anchors}
          panelNumber={draft.panels.findIndex(panel => panel.id === breakoutTarget.panelId) + 1}
          cast={bookCastMembers}
          busy={generatingMode === 'breakout'}
          progress={describeStage(activeSession)}
          costLabel={breakoutCost > 0 ? formatGenerationCostLabel(breakoutCost, draft.v5Model) : undefined}
          onSubmit={subject => void handleGenerateBreakout(subject)}
          onStop={handleCancelGeneration}
          onClose={() => setBreakoutTarget(null)}
        />
      )}

      <ComicInsertPageModal
        open={Boolean(insertPageBookId)}
        targetWidth={(() => {
          const b = books.find(item => item.id === (insertPageBookId || activeBookId));
          const ref = b?.pages.find(p => p.id === draft.id) || b?.pages[b.pages.length - 1] || draft;
          return ref.width;
        })()}
        targetHeight={(() => {
          const b = books.find(item => item.id === (insertPageBookId || activeBookId));
          const ref = b?.pages.find(p => p.id === draft.id) || b?.pages[b.pages.length - 1] || draft;
          return ref.height;
        })()}
        onClose={() => setInsertPageBookId(null)}
        onConfirm={handleConfirmInsertPages}
        notify={notify}
      />

      <ComicBookshelfModal
        open={bookshelfOpen}
        books={books}
        activeBookId={activeBookId}
        activePageId={draft.id}
        syncedToServer={bookshelfSynced}
        conflictBookId={bookConflict?.bookId || null}
        exportingZip={exportingZip}
        zipProgressText={zipProgressText}
        onClose={() => setBookshelfOpen(false)}
        onSelectBook={handleSelectBook}
        onSelectPage={handleSelectPage}
        onCreateBook={handleCreateBook}
        onOpenCreateBook={() => setBookSpecModal({ mode: 'create' })}
        onOpenBookSpec={bookId => setBookSpecModal({ mode: 'edit', bookId })}
        onRenameBook={handleRenameBook}
        onDeleteBook={id => void handleDeleteBook(id)}
        onAddPage={handleAddPageToBook}
        onOpenInsertPage={bookId => setInsertPageBookId(bookId)}
        onDuplicatePage={handleDuplicatePageInBook}
        onDeletePage={(bookId, pageId) => void handleDeletePageInBook(bookId, pageId)}
        onReorderPage={handleReorderPageInBook}
        onExportBookZip={book => void handleExportBookZip(book)}
        onExportBookProject={handleExportBookProject}
        onImportBookProject={file => void handleImportBookProject(file)}
      />

      <ComicTemplateManagerModal
        open={templateManagerOpen}
        draft={draft}
        customTemplates={customTemplates}
        templatePrefs={templatePrefs}
        isSpread={isSpreadPaper}
        scope={templateScope}
        onScopeChange={setTemplateScope}
        onClose={() => setTemplateManagerOpen(false)}
        onApplyBuiltin={(templateId, scope) => { void handleApplyTemplate(templateId, scope); }}
        onApplyCustom={(templateId, scope) => { void handleApplyCustomTemplate(templateId, scope); }}
        onSaveCurrent={handleSaveCustomTemplate}
        onRenameCustom={handleRenameCustomTemplate}
        onOverwriteCustom={handleOverwriteCustomTemplate}
        onDuplicateBuiltin={handleDuplicateBuiltinTemplate}
        onDuplicateCustom={handleDuplicateCustomTemplate}
        onDeleteCustom={handleDeleteCustomTemplate}
        onTogglePin={handleTogglePinTemplate}
        onToggleHide={handleToggleHideTemplate}
        onRestoreAllHidden={handleRestoreAllHiddenTemplates}
        onImportJson={handleImportTemplates}
        onExportJson={handleExportTemplates}
      />

      <ComicBookSpecModal
        open={Boolean(bookSpecModal)}
        mode={bookSpecModal?.mode || 'create'}
        initialTitle={
          bookSpecModal?.mode === 'edit'
            ? (books.find(b => b.id === (bookSpecModal.bookId || activeBookId))?.title || activeBook?.title || '')
            : ''
        }
        initialSpec={(() => {
          if (bookSpecModal?.mode === 'edit') {
            const targetBook = books.find(b => b.id === (bookSpecModal.bookId || activeBookId)) || activeBook;
            const refPage = targetBook?.id === activeBookId ? draft : targetBook?.pages[0];
            return extractComicBookSpec(targetBook, refPage, comicPrefs);
          }
          return buildDefaultComicBookSpec('manga-portrait', comicPrefs);
        })()}
        chains={chains}
        characterChains={characterChains}
        onClose={() => setBookSpecModal(null)}
        onConfirm={handleConfirmBookSpec}
      />
    </div>
  );
};

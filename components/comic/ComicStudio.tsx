import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { AlertTriangle } from 'lucide-react';
import type { PromptChain } from '../../types';
import { t, useLanguage } from '../../services/i18n';
import {
  estimateImageEditCost,
  estimateV45GenerationCost,
  formatGenerationCostLabel,
  usageForCostEstimate,
} from '../../services/anlasBudget';
import { getNaiChannelMode } from '../../services/naiChannel';
import { prepareGenerationWithPool } from '../../services/naiKeyPool';
import { buildGenerationJobDescriptor } from '../../services/naiService';
import { useNovelaiUsage } from '../../services/naiUsage';
import {
  approveGenerationSeries,
  beginGenerationSeries,
  stopGenerationSeriesSession,
  subscribeGenerationSeries,
  type GenerationSeriesSession,
} from '../../services/generationSeries';
import { createUuid } from '../../services/id';
import { getAgentCommands, useAgentCommand } from '../../services/agentCommands';
import { applyComicLayout, bubbleStyleLayout } from '../../services/comic/comicAgentLayout';
import { bubbleLayoutBlocker, planComicBubbles } from '../../services/comic/comicBubbleLayout';
import { localHistory } from '../../services/localHistory';
import { displayModelName, promptAgentService, type ComicStoryboardAiConfig } from '../../services/promptAgent';
import {
  buildAiPageZoneRequest,
  planComicAiZones,
  stitchAiZoneImages,
} from '../../services/comic/comicAiPageEngine';
import {
  getGuidePanelPolygon,
  renderComicZoneInfillTemplate,
  resolveLayoutLockConfig,
} from '../../services/comic/comicLayoutTemplateRenderer';
import {
  commitBubbleCandidates,
  detectWhiteBubblesFromImageUrl,
  prepareBubbleCandidates,
  type ComicBubbleCandidate,
} from '../../services/comic/comicBubbleDetector';
import {
  buildComicInpaintRequest,
  clampInpaintRect,
  loadImageAsDataUrl,
  prepareComicPanelInpaintEdit,
  type ComicInpaintDraft,
  type ComicInpaintRect,
} from '../../services/comic/comicInpaintEngine';
import {
  buildTemplatePanelsForScope,
  COMIC_LAYOUT_TEMPLATE_CATEGORIES,
  COMIC_LAYOUT_TEMPLATES,
  COMIC_PANEL_SOFT_MAX,
  createComicDraftFromSpec,
  createGuidePanelsFromTemplate,
  getPanelBoundingBox,
  isDefaultComicPageTitle,
  isPointInTemplateScope,
  rectToPolygon,
  reflowPanelsToMargins,
  remapNormalizedPointsToScope,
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
  computeNormalizedAssetBox,
  createComicAssetLookup,
  deleteComicAsset,
  fetchComicAssets,
  readImageFileAsDataUrl,
  readImageFileDimensions,
  renameComicAsset,
  updateComicAsset,
  uploadComicAsset,
  uploadComicAssetsBatch,
  type ComicCustomAsset,
  type ComicCustomAssetKind,
} from '../../services/comic/comicAssets';
import { buildComicCustomAssetCatalogForAi } from '../../services/comic/comicPromptShared';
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
  createImageLayerInDraft,
  resolveActiveDrawingLayerId,
  syncComicLayerStack,
} from '../../services/comic/comicLayers';
import { buildComicPanelGenerationInput, COMIC_ANCHOR_HARD_LIMIT, parseDanbooruCastId } from '../../services/comic/comicPromptBuilder';
import { resolveComicReferenceCapabilities } from '../../services/comic/comicReferences';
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
import { downloadFile } from '../../services/fileDownload';
import type {
  ComicAiGuidePanel,
  ComicAiPagePlan,
  ComicAnchor,
  ComicAnchorKind,
  ComicBookSpec,
  ComicBubbleItem,
  ComicBubbleShape,
  ComicImageLayerItem,
  ComicNewPageOptions,
  ComicPageDraft,
  ComicPanel,
  ComicPoint,
  ComicSelection,
  ComicStickerItem,
  ComicStickerKind,
  ComicStroke,
  ComicStudioPreferences,
  ComicTextItem,
  ComicTool,
} from '../../services/comic/comicTypes';
import { useConfirmDialog } from '../ConfirmDialog';
import { WorkspaceChrome } from '../DesignSystem';
import { MobileBottomSheet } from '../MobileUI';
import { ComicAiConfigModal } from './ComicAiConfigModal';
import { ComicBookSpecModal } from './ComicBookSpecModal';
import { ComicBookshelfModal } from './ComicBookshelfModal';
import { ComicInsertPageModal, type ComicInsertedPageEntry } from './ComicInsertPageModal';
import { ComicCanvas } from './ComicCanvas';
import { ComicCanvasZoomBar } from './ComicCanvasZoomBar';
import { ComicInspector, type ComicInspectorTab } from './ComicInspector';
import type { ComicCustomAssetMetadataPatch } from './ComicInspectorAssetLibrary';
import { ComicPageStrip } from './ComicPageStrip';
import { ComicToolRail } from './ComicToolRail';
import { ComicTemplateManagerModal } from './ComicTemplateManagerModal';
import { ComicToolbar } from './ComicToolbar';

const MAX_UNDO_STACK = 50;
const COMIC_GEN_SCOPE = 'comic-studio';
const COMIC_INSPECTOR_MIN_WIDTH = 300;
const COMIC_INSPECTOR_MAX_WIDTH = 560;
const COMIC_CANVAS_MIN_WIDTH = 320;
const COMIC_PAGE_STRIP_BASE_WIDTH = 136;
const COMIC_PAGE_STRIP_WIDE_WIDTH = 152;
const COMIC_INSPECTOR_WIDTH_STORAGE_KEY = 'nai_comic_inspector_width';

const roundCoord6 = (value: number): number => Math.round(value * 1e6) / 1e6;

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

const roundGuideRect = (pts: ComicPoint[]) => {
  const b = getPanelBoundingBox(pts, 1, 1);
  return {
    x: roundCoord6(b.minX),
    y: roundCoord6(b.minY),
    width: roundCoord6(b.width),
    height: roundCoord6(b.height),
    points: pts.map(pt => ({ x: roundCoord6(pt.x), y: roundCoord6(pt.y) })),
  };
};

const guidePointsDiffer = (
  prevPoints: readonly ComicPoint[] | undefined,
  nextPoints: readonly ComicPoint[] | undefined,
): boolean => {
  if (!nextPoints || nextPoints.length < 3) return false;
  if (!prevPoints || prevPoints.length !== nextPoints.length) return true;
  return nextPoints.some((pt, idx) => (
    Math.abs(pt.x - prevPoints[idx].x) > 1e-9 || Math.abs(pt.y - prevPoints[idx].y) > 1e-9
  ));
};

/** 新 points 与旧 points 不同时，旧格曾被裁切让位的出血标记已失效，返回清除后的旧格副本。 */
const withoutStaleBleedCarved = (
  prev: ComicAiGuidePanel | undefined,
  pointsChanged: boolean,
): Partial<ComicAiGuidePanel> => {
  if (!prev) return {};
  if (!pointsChanged) return prev;
  const next = { ...prev };
  delete next.bleedCarved;
  return next;
};

const hasSameDraftPanelGeometry = (a: ComicPageDraft, b: ComicPageDraft): boolean => {
  if (a.creationMode !== b.creationMode) return false;
  if (a.creationMode === 'ai-page') {
    if (a.aiPage.guidePanels.length !== b.aiPage.guidePanels.length) return false;
    return a.aiPage.guidePanels.every((gp, index) => {
      const other = b.aiPage.guidePanels[index];
      if (!other || gp.id !== other.id) return false;
      if (gp.x !== other.x || gp.y !== other.y || gp.width !== other.width || gp.height !== other.height) return false;
      const pa = getGuidePanelPolygon(gp);
      const pb = getGuidePanelPolygon(other);
      return pa.length === pb.length && pa.every((pt, i) => pt.x === pb[i].x && pt.y === pb[i].y);
    });
  }
  if (a.panels.length !== b.panels.length) return false;
  return a.panels.every((panel, index) => {
    const other = b.panels[index];
    if (!other || panel.id !== other.id) return false;
    if ((panel.rotation || 0) !== (other.rotation || 0)) return false;
    return panel.points.length === other.points.length
      && panel.points.every((pt, i) => pt.x === other.points[i].x && pt.y === other.points[i].y);
  });
};

type ComicGenerationAgentMode = 'standard' | 'full';
type ComicAgentRun = {
  pageId: string;
  requestId: string;
  state: 'running' | 'succeeded' | 'stopped';
  error?: string;
  ids?: string[];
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

export interface ComicStudioProps {
  chains: PromptChain[];
  notify: (message: string, type?: 'success' | 'error') => void;
  forceEmptySeed?: boolean;
  onForceEmptySeedChange?: (enabled: boolean) => void;
  generationStreamPreview?: boolean;
}

const readActiveApiKey = (): string => {
  try {
    return (sessionStorage.getItem('nai_api_key') || localStorage.getItem('nai_api_key') || '').trim();
  } catch {
    return '';
  }
};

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

const buildGuidePanelsForCount = (
  count: number,
  gutterPx: number,
  width: number,
  height: number,
): ComicAiGuidePanel[] => {
  if (count === 4) return createGuidePanelsFromTemplate('classic-4-121', width, height, gutterPx);
  const margin = 0.04;
  const gx = Math.max(0.012, gutterPx / Math.max(1, width));
  const gy = Math.max(0.012, gutterPx / Math.max(1, height));
  const usableW = 1 - margin * 2;
  const usableH = 1 - margin * 2;
  if (count === 3) {
    const h = (usableH - gy * 2) / 3;
    return [0, 1, 2].map(i => ({
      id: createUuid(),
      label: `第 ${i + 1} 格`,
      summary: '',
      x: margin,
      y: margin + i * (h + gy),
      width: usableW,
      height: h,
    }));
  }
  const cols = 2;
  const rows = Math.max(2, Math.ceil(count / cols));
  const cellW = (usableW - gx * (cols - 1)) / cols;
  const cellH = (usableH - gy * (rows - 1)) / rows;
  const result: ComicAiGuidePanel[] = [];
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const isLastOdd = i === count - 1 && count % 2 === 1;
    result.push({
      id: createUuid(),
      label: `第 ${i + 1} 格`,
      summary: '',
      x: isLastOdd ? margin : margin + c * (cellW + gx),
      y: margin + r * (cellH + gy),
      width: isLastOdd ? usableW : cellW,
      height: cellH,
    });
  }
  return result;
};

function customTemplateGuides(
  template: ComicCustomTemplate,
  scope: ComicTemplateScope,
  gx: number,
  gy: number,
): ComicAiGuidePanel[] {
  return template.panels.map((panel, idx) => {
    const pts = remapNormalizedPointsToScope(panel.points, scope, gx, gy);
    const box = getPanelBoundingBox(pts, 1, 1);
    const borderless = Boolean(panel.borderless || panel.borderWidth === 0);
    return {
      id: createUuid(),
      label: panel.name || `第 ${idx + 1} 格`,
      summary: '',
      x: box.minX,
      y: box.minY,
      width: box.width,
      height: box.height,
      points: pts,
      ...(panel.bleed ? { bleed: true } : {}),
      ...(panel.inset ? { inset: true } : {}),
      ...(borderless ? { borderless: true } : {}),
      ...(panel.speedlines ? { speedlines: true } : {}),
      ...(typeof panel.fillColor === 'string' && panel.fillColor.trim() ? { fillColor: panel.fillColor.trim() } : {}),
      ...(panel.meta && typeof panel.meta === 'object' && !Array.isArray(panel.meta) ? { meta: panel.meta } : {}),
    };
  });
}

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
  const booksRef = useRef(books);
  booksRef.current = books;
  const activeBookIdRef = useRef(activeBookId);
  activeBookIdRef.current = activeBookId;
  const undoStackRef = useRef<ComicPageDraft[]>([]);
  const redoStackRef = useRef<ComicPageDraft[]>([]);
  const dragBaselineDraftRef = useRef<ComicPageDraft | null>(null);
  useEffect(() => {
    // 仅挂载时校正本地草稿遗留的默认页码标题；后续页操作与加载流程各自同步
    syncActiveDraftTitle(booksRef.current.flatMap(book => book.pages));
  }, [syncActiveDraftTitle]);
  const bookConflictRef = useRef(bookConflict);
  bookConflictRef.current = bookConflict;

  const [undoStack, setUndoStack] = useState<ComicPageDraft[]>([]);
  const [redoStack, setRedoStack] = useState<ComicPageDraft[]>([]);
  const [activeTool, setActiveTool] = useState<ComicTool>('select');
  const [drawPanelAsOverlay, setDrawPanelAsOverlay] = useState(false);
  const [comicPrefs, setComicPrefs] = useState<ComicStudioPreferences>(() => loadComicPreferences());
  const [panelHistoryRequestToken, setPanelHistoryRequestToken] = useState(0);
  const [selection, setSelection] = useState<ComicSelection>(null);
  const [inspectorTab, setInspectorTab] = useState<ComicInspectorTab>(() => (
    draft.globalBasePrompt.trim() ? 'panel' : 'style'
  ));
  const [pageStripOpen, setPageStripOpen] = useState(() => (
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  ));
  const [inspectorOpen, setInspectorOpen] = useState(() => (
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  ));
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
  const pageStripOccupiedWidth = pageStripOpen && viewportWidth >= 768
    ? (viewportWidth >= 1536 ? COMIC_PAGE_STRIP_WIDE_WIDTH : COMIC_PAGE_STRIP_BASE_WIDTH)
    : 0;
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

  // 画笔、贴纸与气泡默认参数（保留旧手绘笔迹兼容，参数不再暴露为画布选项条）
  const brushColor = '#111827';
  const brushSize = 6;
  const brushOpacity = 1;
  const [defaultStickerKind] = useState<ComicStickerKind>('speedlines');
  const [defaultBubbleShape] = useState<ComicBubbleShape>('soft');
  const [defaultCustomBubbleAssetId, setDefaultCustomBubbleAssetId] = useState<string | null>(null);
  const [defaultBubbleWritingMode, setDefaultBubbleWritingMode] = useState<'horizontal' | 'vertical'>(() => loadComicPreferences().defaultBubbleWritingMode);
  const [defaultFontId, setDefaultFontId] = useState<string | null>(() => loadDefaultComicFontId());
  const [customAssets, setCustomAssets] = useState<ComicCustomAsset[]>([]);
  const assetLookup = useMemo(() => createComicAssetLookup(customAssets), [customAssets]);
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
    void fetchComicAssets().then(assets => {
      if (!cancelled) setCustomAssets(assets);
    });
    return () => { cancelled = true; };
  }, []);

  const handleSelectWithTab = useCallback((next: ComicSelection) => {
    setSelection(next);
    if (!next) return;
    if (
      next.kind === 'panel'
      || next.kind === 'guide-panel'
      || next.kind === 'ai-anchor'
      || next.kind === 'panel-anchor'
      || next.kind === 'breakout-zone'
    ) {
      setInspectorTab('panel');
    } else if (next.kind === 'bubble' || next.kind === 'text' || next.kind === 'sticker' || next.kind === 'image') {
      setInspectorTab('layers');
    }
  }, []);

  // 单格生图与 AI 整页生图 / 局部重绘 / 气泡校对 / 整页批生成状态
  const [generatingPanelId, setGeneratingPanelId] = useState<string | null>(null);
  const [batchGeneratingManual, setBatchGeneratingManual] = useState(false);
  const [batchProgressText, setBatchProgressText] = useState('');
  const [planningAiStoryboard, setPlanningAiStoryboard] = useState(false);
  const [aiStoryboardConfig, setAiStoryboardConfig] = useState<ComicStoryboardAiConfig | null>(null);
  const [aiConfigModalOpen, setAiConfigModalOpen] = useState(false);
  const [insertPageBookId, setInsertPageBookId] = useState<string | null>(null);
  const [togglingAiCreativeDirect, setTogglingAiCreativeDirect] = useState(false);
  const [preserveGuideLayout, setPreserveGuideLayout] = useState(true);
  const [generatingAiPage, setGeneratingAiPage] = useState(false);
  const [detectingBubbles, setDetectingBubbles] = useState(false);
  const [bubbleCandidates, setBubbleCandidates] = useState<ComicBubbleCandidate[] | null>(null);
  const [comparingOriginalAiImage, setComparingOriginalAiImage] = useState(false);
  const [inpaintingAiPage, setInpaintingAiPage] = useState(false);
  const [inpaintDraft, setInpaintDraft] = useState<ComicInpaintDraft | null>(null);
  const [generatingAiZoneIndex, setGeneratingAiZoneIndex] = useState<0 | 1 | null>(null);
  const [aiGenerationStageText, setAiGenerationStageText] = useState('');
  const aiCancelRequestedRef = useRef(false);
  const activeSessionRef = useRef<GenerationSeriesSession | null>(null);
  const [, setSessionTick] = useState(0);

  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const comicAgentScopeRef = useRef<HTMLDivElement | null>(null);
  const agentRun = useRef<ComicAgentRun | null>(null);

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
        setSelection(null);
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
    setBooks(mergedBooks.length > 0 ? mergedBooks : booksRef.current.map(b => (b.id === updatedBook!.id ? updatedBook! : b)));

    const opts: ComicBookSaveOptions = saveOptions || (
      targetBookId === activeBookIdRef.current && typeof syncedRevisionRef.current === 'number'
        ? { expectedRevision: syncedRevisionRef.current }
        : {}
    );
    const res = await comicBookshelfService.saveBook(updatedBook, opts);
    if (res.syncedToServer) {
      setBookshelfSynced(true);
      if (targetBookId === activeBookIdRef.current) {
        syncedRevisionRef.current = typeof res.book.revision === 'number' ? res.book.revision : syncedRevisionRef.current;
        if (editSequenceRef.current === seqAtStart) {
          hasUnsavedEditsRef.current = false;
        }
        if (bookConflictRef.current?.bookId === targetBookId) {
          setBookConflict(null);
        }
      }
      setBooks(prev => {
        const exists = prev.some(b => b.id === res.book.id);
        return exists ? prev.map(b => (b.id === res.book.id ? res.book : b)) : [res.book, ...prev];
      });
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

  /** 手动立即保存当前页（顶栏保存按钮与 Ctrl/Cmd+S），冲突时交由顶部横幅处理。 */
  const handleSaveNow = useCallback(async () => {
    if (savingNowRef.current) return;
    if (bookConflictRef.current?.bookId === activeBookIdRef.current) {
      notify(t('版本冲突'), 'error');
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
      if (event.type === 'assets-changed') {
        void fetchComicAssets().then(assets => setCustomAssets(assets));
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

  // 同步漫画 AI 整页模型与破限配置（与创作助手变更保持热同步）
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      void promptAgentService.getComicStoryboardConfig()
        .then(cfg => { if (!cancelled) setAiStoryboardConfig(cfg); })
        .catch(() => { /* 旧后端或离线时静默保持默认状态 */ });
    };
    refresh();
    window.addEventListener('nai-agent-runtime-changed', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener('nai-agent-runtime-changed', refresh);
    };
  }, []);

  const handleToggleAiCreativeDirect = useCallback(async () => {
    const resolved = aiStoryboardConfig?.resolved;
    if (!aiStoryboardConfig || !resolved?.configured) {
      setAiConfigModalOpen(true);
      return;
    }
    const nextEnabled = !resolved.creativeDirectEffective;
    setTogglingAiCreativeDirect(true);
    try {
      let updated: ComicStoryboardAiConfig;
      if (aiStoryboardConfig.mode === 'custom') {
        updated = await promptAgentService.saveComicStoryboardConfig({
          mode: 'custom',
          custom: { creativeDirect: nextEnabled },
        });
      } else {
        const res = await promptAgentService.setModelCreativeDirect({
          provider: resolved.provider,
          model: resolved.model,
          mode: nextEnabled ? 'on' : 'off',
        });
        updated = res.comicStoryboard;
      }
      setAiStoryboardConfig(updated);
      window.dispatchEvent(new CustomEvent('nai-agent-runtime-changed'));
      notify(t(nextEnabled ? '已为 {0} 开启破限模式' : '已为 {0} 关闭破限模式', [displayModelName(resolved.model)]));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('切换模型破限模式失败'), 'error');
    } finally {
      setTogglingAiCreativeDirect(false);
    }
  }, [aiStoryboardConfig, notify]);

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
  }, [fitCanvasToViewport, inspectorOpen]);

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

  const applyDraftChange = useCallback((updater: (current: ComicPageDraft) => ComicPageDraft, commit = true) => {
    dirtyBeforeServerLoadRef.current = true;
    hasUnsavedEditsRef.current = true;
    editSequenceRef.current += 1;
    const current = draftRef.current;
    const rawNext = updater(current);
    if (rawNext === current) return;
    const next = syncComicLayerStack(rawNext);
    // 同步最新草稿：同一手势内连续 applyDraftChange 后立刻读 draftRef 不会滞后
    draftRef.current = next;
    if (commit) {
      const nextUndo = [...undoStackRef.current.slice(-(MAX_UNDO_STACK - 1)), current];
      undoStackRef.current = nextUndo;
      redoStackRef.current = [];
      setUndoStack(nextUndo);
      setRedoStack([]);
    }
    setDraft(next);
  }, []);

  // 拖拽前基线 → 松手后最终草稿原子提交为单条撤销记录，副作用与 applyDraftChange 对齐
  const commitBaselineEdit = useCallback((baseline: ComicPageDraft | null, nextDraft: ComicPageDraft) => {
    if (!baseline) {
      applyDraftChange(current => (hasSameDraftPanelGeometry(current, nextDraft) ? current : nextDraft), true);
      return;
    }
    if (hasSameDraftPanelGeometry(baseline, nextDraft)) return;
    const current = draftRef.current;
    const synced = nextDraft === current ? current : syncComicLayerStack(nextDraft);
    dirtyBeforeServerLoadRef.current = true;
    hasUnsavedEditsRef.current = true;
    editSequenceRef.current += 1;
    const nextUndo = [...undoStackRef.current.slice(-(MAX_UNDO_STACK - 1)), baseline];
    undoStackRef.current = nextUndo;
    redoStackRef.current = [];
    draftRef.current = synced;
    setUndoStack(nextUndo);
    setRedoStack([]);
    setDraft(synced);
  }, [applyDraftChange]);

  const handleBeginPanelDrag = useCallback(() => {
    dragBaselineDraftRef.current = draftRef.current;
  }, []);

  const handleUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (!stack.length) return;
    hasUnsavedEditsRef.current = true;
    editSequenceRef.current += 1;
    const previous = stack[stack.length - 1];
    const current = draftRef.current;
    const nextUndo = stack.slice(0, -1);
    const nextRedo = [...redoStackRef.current.slice(-(MAX_UNDO_STACK - 1)), current];
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    draftRef.current = previous;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    setDraft(previous);
  }, []);

  const handleRedo = useCallback(() => {
    const stack = redoStackRef.current;
    if (!stack.length) return;
    hasUnsavedEditsRef.current = true;
    editSequenceRef.current += 1;
    const next = stack[stack.length - 1];
    const current = draftRef.current;
    const nextRedo = stack.slice(0, -1);
    const nextUndo = [...undoStackRef.current.slice(-(MAX_UNDO_STACK - 1)), current];
    redoStackRef.current = nextRedo;
    undoStackRef.current = nextUndo;
    draftRef.current = next;
    setRedoStack(nextRedo);
    setUndoStack(nextUndo);
    setDraft(next);
  }, []);

  const handleDeletePanel = useCallback((panelId: string) => {
    applyDraftChange(current => ({
      ...current,
      panels: current.panels.filter(p => p.id !== panelId),
    }), true);
    setSelection(cur => (cur?.kind === 'panel' && cur.id === panelId ? null : cur));
  }, [applyDraftChange]);

  const handleDeleteGuidePanel = useCallback((guideId: string) => {
    applyDraftChange(current => {
      const nextGuides = current.aiPage.guidePanels.filter(gp => gp.id !== guideId);
      return {
        ...current,
        aiPage: {
          ...current.aiPage,
          targetPanelCount: Math.max(1, nextGuides.length),
          guidePanels: nextGuides,
        },
      };
    }, true);
    setSelection(cur => (cur?.kind === 'guide-panel' && cur.id === guideId ? null : cur));
  }, [applyDraftChange]);

  const handleDuplicateGuidePanel = useCallback((guideId: string) => {
    if (draft.aiPage.guidePanels.length >= COMIC_PANEL_SOFT_MAX) {
      notify(t('已达单页分镜格上限'), 'error');
      return;
    }
    const target = draft.aiPage.guidePanels.find(gp => gp.id === guideId);
    if (!target) return;
    const pts = getGuidePanelPolygon(target).map(pt => ({
      x: Math.round(Math.min(0.98, pt.x + 0.03) * 1000) / 1000,
      y: Math.round(Math.min(0.98, pt.y + 0.03) * 1000) / 1000,
    }));
    const b = getPanelBoundingBox(pts, 1, 1);
    const clone: ComicAiGuidePanel = {
      ...structuredClone(target),
      id: createUuid(),
      label: `${target.label} 副本`,
      x: Math.round(b.minX * 1000) / 1000,
      y: Math.round(b.minY * 1000) / 1000,
      width: Math.round(b.width * 1000) / 1000,
      height: Math.round(b.height * 1000) / 1000,
      points: pts,
    };
    applyDraftChange(current => {
      const nextGuides = [...current.aiPage.guidePanels, clone];
      return {
        ...current,
        aiPage: {
          ...current.aiPage,
          targetPanelCount: Math.max(1, nextGuides.length),
          guidePanels: nextGuides,
          showGuideOverlay: true,
        },
      };
    }, true);
    setSelection({ kind: 'guide-panel', id: clone.id });
  }, [applyDraftChange, draft.aiPage.guidePanels, notify]);

  const handleToggleGuidePanelFlag = useCallback((guideId: string, flag: 'inset' | 'borderless' | 'bleed') => {
    applyDraftChange(current => ({
      ...current,
      aiPage: {
        ...current.aiPage,
        guidePanels: current.aiPage.guidePanels.map(gp => {
          if (gp.id !== guideId) return gp;
          if (flag === 'bleed') {
            // 重新切换出血开关后允许按新设置重新外扩
            const { bleedCarved: _bleedCarved, ...rest } = gp;
            return { ...rest, bleed: !gp.bleed };
          }
          return { ...gp, [flag]: !gp[flag] };
        }),
      },
    }), true);
  }, [applyDraftChange]);

  const handleDeleteSelection = useCallback(() => {
    if (!selection) return;
    if (selection.kind === 'panel') {
      handleDeletePanel(selection.id);
    } else if (selection.kind === 'guide-panel') {
      handleDeleteGuidePanel(selection.id);
    } else if (selection.kind === 'ai-anchor') {
      applyDraftChange(cur => ({
        ...cur,
        aiPage: {
          ...cur.aiPage,
          anchors: cur.aiPage.anchors.filter(a => a.id !== selection.id),
        },
      }), true);
      setSelection(null);
    } else if (selection.kind === 'breakout-zone') {
      applyDraftChange(cur => ({
        ...cur,
        aiPage: {
          ...cur.aiPage,
          breakoutZones: (cur.aiPage.breakoutZones || []).filter(bz => bz.id !== selection.id),
        },
      }), true);
      setSelection(null);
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
    } else if (selection.kind === 'sticker') {
      applyDraftChange(cur => ({ ...cur, stickers: cur.stickers.filter(item => item.id !== selection.id) }), true);
      setSelection(null);
    } else if (selection.kind === 'image') {
      applyDraftChange(cur => ({ ...cur, imageLayers: (cur.imageLayers || []).filter(item => item.id !== selection.id) }), true);
      setSelection(null);
    }
  }, [applyDraftChange, handleDeletePanel, selection]);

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
      if (current.creationMode === 'ai-page') {
        if (useOverlay) {
          if (current.aiPage.guidePanels.length >= COMIC_PANEL_SOFT_MAX) return null;
          const rect = roundGuideRect(points);
          const created: ComicAiGuidePanel = {
            id: createdId,
            label: `叠框 ${current.aiPage.guidePanels.length + 1}`,
            summary: '',
            ...rect,
            inset: true,
          };
          const nextGuides = [...current.aiPage.guidePanels, created];
          return {
            ...current,
            aiPage: {
              ...current.aiPage,
              targetPanelCount: Math.max(1, nextGuides.length),
              guidePanels: nextGuides,
              showGuideOverlay: true,
            },
          };
        }
        const { gutterX, gutterY } = resolveDraftGutters(current);
        const newRect = polygonBounds(points);
        const carved = comicPrefs.autoAvoidPanels
          ? carvePanelsForNewRect(
              current.aiPage.guidePanels.map(gp => ({
                id: gp.id,
                points: getGuidePanelPolygon(gp),
                skip: Boolean(gp.inset),
              })),
              newRect,
              { gutterX, gutterY, pageW: current.width, pageH: current.height },
            )
          : new Map<string, ComicPoint[][]>();
        const nextGuides: ComicAiGuidePanel[] = [];
        for (const gp of current.aiPage.guidePanels) {
          const pieces = carved.get(gp.id);
          if (!pieces) {
            nextGuides.push(gp);
            continue;
          }
          if (!pieces.length) continue;
          const primaryRect = roundGuideRect(pieces[0]);
          nextGuides.push({
            ...gp,
            x: primaryRect.x,
            y: primaryRect.y,
            width: primaryRect.width,
            height: primaryRect.height,
            points: primaryRect.points,
            ...(gp.bleed ? { bleedCarved: true } : {}),
          });
          for (const extra of pieces.slice(1)) {
            const extraRect = roundGuideRect(extra);
            nextGuides.push({
              id: createUuid(),
              label: `第 ${nextGuides.length + 1} 格`,
              summary: '',
              ...extraRect,
              ...(gp.bleed ? { bleedCarved: true } : {}),
            });
          }
        }
        if (nextGuides.length >= COMIC_PANEL_SOFT_MAX) return null;
        const createdRect = roundGuideRect(points);
        nextGuides.push({
          id: createdId,
          label: `第 ${nextGuides.length + 1} 格`,
          summary: '',
          ...createdRect,
        });
        return {
          ...current,
          aiPage: {
            ...current.aiPage,
            targetPanelCount: Math.max(1, nextGuides.length),
            guidePanels: nextGuides,
            showGuideOverlay: true,
          },
        };
      }

      if (useOverlay) {
        if (current.panels.length >= COMIC_PANEL_SOFT_MAX) return null;
        const maxZ = current.panels.reduce((acc, p) => Math.max(acc, p.zIndex), 0);
        const created: ComicPanel = {
          id: createdId,
          name: `画中画 ${current.panels.length + 1}`,
          points: points.map(pt => ({ x: pt.x, y: pt.y })),
          rotation: 0,
          zIndex: maxZ + 1,
          borderColor: comicPrefs.defaultBorderColor || '#111827',
          borderWidth: 0,
          backgroundColor: '#f8fafc',
          inset: true,
          prompt: '',
          negativePrompt: '',
          anchors: [],
          useCoords: true,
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
    setSelection(draftRef.current.creationMode === 'ai-page'
      ? { kind: 'guide-panel', id: createdId }
      : { kind: 'panel', id: createdId });
    setDrawPanelAsOverlay(false);
    setActiveTool('select');
  }, [applyDraftChange, comicPrefs, createCleanPanel, drawPanelAsOverlay, notify]);

  // 已有画格松手提交：按全局格间距自动避让兄弟格，并把「拖拽前基线 → 最终草稿」压成一条撤销记录
  const handleCommitPanelEdit = useCallback((panelId: string) => {
    const baseline = dragBaselineDraftRef.current;
    dragBaselineDraftRef.current = null;
    const current = draftRef.current;
    let nextDraft = current;
    const activePanel = current.panels.find(p => p.id === panelId);
    if (current.creationMode === 'manual' && comicPrefs.autoAvoidPanels && activePanel && !activePanel.inset && !activePanel.locked) {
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

  // AI 整页引导格松手提交：与逐格模式对称避让其余非叠框引导格，并合并为单条撤销记录
  const handleCommitGuidePanelEdit = useCallback((guideId: string) => {
    const baseline = dragBaselineDraftRef.current;
    dragBaselineDraftRef.current = null;
    const current = draftRef.current;
    let nextDraft = current;
    const activeGuide = current.aiPage.guidePanels.find(gp => gp.id === guideId);
    if (current.creationMode === 'ai-page' && comicPrefs.autoAvoidPanels && activeGuide && !activeGuide.inset) {
      const { gutterX, gutterY } = resolveDraftGutters(current);
      const carved = carvePanelsForActivePolygon(
        current.aiPage.guidePanels
          .filter(gp => gp.id !== guideId)
          .map(gp => ({
            id: gp.id,
            points: getGuidePanelPolygon(gp),
            skip: Boolean(gp.inset),
          })),
        getGuidePanelPolygon(activeGuide),
        {
          gutterX,
          gutterY,
          pageW: current.width,
          pageH: current.height,
        },
      );
      const nextGuides: ComicAiGuidePanel[] = [];
      for (const gp of current.aiPage.guidePanels) {
        const pieces = carved.get(gp.id);
        if (!pieces) {
          nextGuides.push(gp);
          continue;
        }
        if (!pieces.length) continue;
        const primaryRect = roundGuideRect(pieces[0]);
        nextGuides.push({
          ...gp,
          x: primaryRect.x,
          y: primaryRect.y,
          width: primaryRect.width,
          height: primaryRect.height,
          points: primaryRect.points,
          ...(gp.bleed ? { bleedCarved: true } : {}),
        });
        for (const extra of pieces.slice(1)) {
          if (nextGuides.length >= COMIC_PANEL_SOFT_MAX) break;
          const extraRect = roundGuideRect(extra);
          nextGuides.push({
            id: createUuid(),
            label: `第 ${nextGuides.length + 1} 格`,
            summary: '',
            ...extraRect,
            ...(gp.bleed ? { bleedCarved: true } : {}),
          });
        }
      }
      nextDraft = {
        ...current,
        aiPage: {
          ...current.aiPage,
          targetPanelCount: Math.max(1, nextGuides.length),
          guidePanels: nextGuides,
        },
      };
    }
    commitBaselineEdit(baseline, nextDraft);
  }, [comicPrefs, commitBaselineEdit]);

  const handleTogglePanelOverlay = useCallback((panelId: string) => {
    applyDraftChange(current => {
      const maxZ = current.panels.reduce((acc, p) => Math.max(acc, p.zIndex), 0);
      return {
        ...current,
        panels: current.panels.map(p => {
          if (p.id !== panelId) return p;
          const nextInset = !p.inset;
          return {
            ...p,
            inset: nextInset,
            zIndex: nextInset ? maxZ + 1 : p.zIndex,
            borderWidth: nextInset ? 0 : (p.borderWidth === 0 ? 3 : p.borderWidth),
          };
        }),
      };
    }, true);
  }, [applyDraftChange]);

  const handleTogglePanelBorderless = useCallback((panelId: string) => {
    applyDraftChange(current => ({
      ...current,
      panels: current.panels.map(p => (
        p.id === panelId ? { ...p, borderWidth: p.borderWidth === 0 ? 3 : 0 } : p
      )),
    }), true);
  }, [applyDraftChange]);

  const handleUploadImageToPanel = useCallback(async (panelId: string, file: File) => {
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error(t('读取图片文件失败')));
        reader.readAsDataURL(file);
      });
      if (!dataUrl) return;
      let width = 832;
      let height = 1216;
      try {
        const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve({ w: img.naturalWidth || 832, h: img.naturalHeight || 1216 });
          img.onerror = () => reject(new Error('load failed'));
          img.src = dataUrl;
        });
        width = dims.w;
        height = dims.h;
      } catch {
        // 回退默认像素维度
      }
      handleUpdatePanel(panelId, p => ({
        ...p,
        image: { url: dataUrl, width, height, offsetX: 0, offsetY: 0, scale: 1 },
      }), true);
      notify(t('已载入图片到分镜格'));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('读取图片文件失败'), 'error');
    }
  }, [handleUpdatePanel, notify]);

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

    if (current.creationMode === 'ai-page') {
      const guidePanels = current.aiPage.guidePanels;
      const hits = evaluateSegmentSliceAcrossPanels({
        panels: guidePanels.map(gp => ({ id: gp.id, points: getGuidePanelPolygon(gp) })),
        start,
        end,
        gutterPx: effectiveGutter,
        pageW,
        pageH,
      });
      // 未完整贯穿任何画格：静默无操作，不产生空撤销记录
      if (!hits.length) return;
      const hitMap = new Map(hits.map(hit => [hit.panelId, hit]));
      const currentCount = guidePanels.length;
      let addedCount = 0;
      for (const gp of guidePanels) {
        const hit = hitMap.get(gp.id);
        if (!hit) continue;
        const extra = Math.max(0, hit.pieces.length - 1);
        if (currentCount + addedCount + extra > COMIC_PANEL_SOFT_MAX) {
          limitReached = true;
          continue;
        }
        accepted.set(gp.id, hit);
        addedCount += extra;
      }
      if (!accepted.size) {
        if (limitReached) notify(t('已达单页分镜格上限'), 'error');
        return;
      }
      applyDraftChange(curr => {
        if (curr.creationMode !== 'ai-page') return curr;
        const nextGuides: ComicAiGuidePanel[] = [];
        for (const gp of curr.aiPage.guidePanels) {
          const hit = accepted.get(gp.id);
          if (!hit) {
            nextGuides.push(gp);
            continue;
          }
          hit.pieces.forEach((piece, idx) => {
            const b = getPanelBoundingBox(piece, 1, 1);
            const roundedPoints = piece.map(pt => ({
              x: Math.round(pt.x * 1000) / 1000,
              y: Math.round(pt.y * 1000) / 1000,
            }));
            nextGuides.push({
              ...gp,
              ...(idx > 0 ? { id: createUuid(), label: `${gp.label}-分格` } : {}),
              x: Math.round(b.minX * 1000) / 1000,
              y: Math.round(b.minY * 1000) / 1000,
              width: Math.round(b.width * 1000) / 1000,
              height: Math.round(b.height * 1000) / 1000,
              points: roundedPoints,
              ...(gp.bleed ? { bleedCarved: true } : {}),
            });
          });
        }
        return {
          ...curr,
          aiPage: {
            ...curr.aiPage,
            targetPanelCount: Math.max(1, nextGuides.length),
            guidePanels: nextGuides,
            showGuideOverlay: true,
          },
        };
      }, true);
      if (limitReached) notify(t('已达单页分镜格上限'), 'error');
      else notify(t('已沿切线斜切 {0} 个 AI 分镜格', [accepted.size]));
      return;
    }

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
      || Boolean(current.aiPage.generatedPageImage?.url)
      || Boolean(current.aiPage.originalGeneratedPageImage?.url)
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
      panels: current.panels.map(p => ({ ...p, points: scalePtList(p.points) })),
      bubbles: current.bubbles.map(b => ({
        ...b,
        x: b.x * sx,
        y: b.y * sy,
        width: b.width * sx,
        height: b.height * sy,
        tailX: b.tailX * sx,
        tailY: b.tailY * sy,
      })),
      texts: current.texts.map(item => ({ ...item, x: item.x * sx, y: item.y * sy })),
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
      aiPage: {
        ...current.aiPage,
        guidePanels: current.aiPage.guidePanels.map(gp => ({
          ...gp,
          x: gp.x * sx,
          y: gp.y * sy,
          width: gp.width * sx,
          height: gp.height * sy,
          ...(gp.points ? { points: scalePtList(gp.points) } : {}),
        })),
        anchors: current.aiPage.anchors.map(a => ({
          ...a,
          x: a.x * sx,
          y: a.y * sy,
          ...(a.bubbleWidth !== undefined ? { bubbleWidth: a.bubbleWidth * sx } : {}),
          ...(a.bubbleHeight !== undefined ? { bubbleHeight: a.bubbleHeight * sy } : {}),
        })),
        breakoutZones: current.aiPage.breakoutZones?.map(bz => ({
          ...bz,
          x: bz.x * sx,
          y: bz.y * sy,
          width: bz.width * sx,
          height: bz.height * sy,
        })),
      },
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
      ? reflowPanelsToMargins(resized.panels, prevMargins.marginX, prevMargins.marginY, spec.marginX, spec.marginY)
      : resized.panels;
    nextPanels = nextPanels.map(p => ({
      ...p,
      ...(!p.inset && !p.bleed && p.borderWidth > 0 ? { borderWidth: spec.borderWidth } : {}),
      borderColor: spec.borderColor,
    }));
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
      aiPage: {
        ...resized.aiPage,
        gutterStyle: spec.backgroundColor.toLowerCase() === '#0f172a' ? 'black-flashback' : 'white',
      },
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
    if (current.creationMode === 'ai-page') {
      const fresh = createGuidePanelsFromTemplate(templateId, current.width, current.height, current.gutterPx, scope);
      const preserved = scope === 'full'
        ? []
        : current.aiPage.guidePanels.filter(gp => !isPointInTemplateScope(gp.x + gp.width / 2, gp.y + gp.height / 2, scope));
      const nextGuides = isPrepend ? [...fresh, ...preserved] : [...preserved, ...fresh];
      return {
        ...current,
        aiPage: {
          ...current.aiPage,
          targetPanelCount: Math.max(1, nextGuides.length),
          guidePanels: nextGuides,
          showGuideOverlay: true,
        },
      };
    }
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
    if (current.creationMode === 'ai-page') {
      const fresh: ComicAiGuidePanel[] = template.panels.map((p, idx) => {
        const pts = remapNormalizedPointsToScope(p.points, scope, gx, gy);
        const box = getPanelBoundingBox(pts, 1, 1);
        return {
          id: createUuid(),
          label: p.name || `第 ${idx + 1} 格`,
          summary: '',
          x: box.minX,
          y: box.minY,
          width: box.width,
          height: box.height,
          points: pts,
          ...(p.bleed ? { bleed: true } : {}),
          ...(p.inset ? { inset: true } : {}),
          ...(p.borderless || p.borderWidth === 0 ? { borderless: true } : {}),
          ...(p.speedlines ? { speedlines: true } : {}),
          ...(typeof p.fillColor === 'string' && p.fillColor.trim() ? { fillColor: p.fillColor.trim() } : {}),
          ...(p.meta && typeof p.meta === 'object' && !Array.isArray(p.meta) ? { meta: p.meta } : {}),
        };
      });
      const preserved = scope === 'full'
        ? []
        : current.aiPage.guidePanels.filter(gp => !isPointInTemplateScope(gp.x + gp.width / 2, gp.y + gp.height / 2, scope));
      const nextGuides = isPrepend ? [...fresh, ...preserved] : [...preserved, ...fresh];
      return {
        ...current,
        aiPage: {
          ...current.aiPage,
          targetPanelCount: Math.max(1, Math.min(COMIC_PANEL_SOFT_MAX, nextGuides.length)),
          guidePanels: nextGuides,
          showGuideOverlay: true,
        },
      };
    }
    const freshPanels = instantiateCustomTemplatePanels(template).map(p => ({
      ...p,
      points: remapNormalizedPointsToScope(p.points, scope, gx, gy),
    }));
    const preserved = scope === 'full'
      ? []
      : current.panels.filter(p => {
        const b = getPanelBoundingBox(p.points, 1, 1);
        return !isPointInTemplateScope(b.cx, b.cy, scope);
      });
    const nextPanels = isPrepend ? [...freshPanels, ...preserved] : [...preserved, ...freshPanels];
    return { ...current, panels: nextPanels };
  }, []);

  const handleApplyTemplate = useCallback(async (templateId: string, scope: ComicTemplateScope = 'full') => {
    const template = COMIC_LAYOUT_TEMPLATES.find(item => item.id === templateId);
    if (!template) return;
    if (draft.creationMode === 'ai-page') {
      applyDraftChange(current => applyBuiltinTemplateToDraft(current, templateId, scope), true);
      notify(t('已套用「{0}」为 AI 整页构图引导区', [template.label]));
      return;
    }
    const affectedHasImages = draft.panels.some(p => {
      if (!p.image?.url) return false;
      const b = getPanelBoundingBox(p.points, 1, 1);
      return isPointInTemplateScope(b.cx, b.cy, scope);
    });
    if (affectedHasImages) {
      const ok = await confirmAction({
        title: t('套用新分镜模板？'),
        message: t('套用模板会替换当前页面的分镜格布局（已生成的单格原图仍保留在生成历史中，也可随时撤销）。'),
        confirmLabel: t('确认套用'),
      });
      if (!ok) return;
    }
    applyDraftChange(current => applyBuiltinTemplateToDraft(current, templateId, scope), true);
    setSelection(null);
  }, [applyBuiltinTemplateToDraft, applyDraftChange, confirmAction, draft.creationMode, draft.panels, notify]);

  const collectCurrentTemplatePanels = useCallback((current: ComicPageDraft): ComicTemplatePanelInput[] => {
    if (current.creationMode === 'ai-page') {
      return current.aiPage.guidePanels.map((gp, idx): ComicTemplatePanelInput => ({
        name: gp.label || `第 ${idx + 1} 格`,
        points: gp.points && gp.points.length >= 3
          ? gp.points.map(pt => ({ x: pt.x, y: pt.y }))
          : rectToPolygon(gp.x, gp.y, gp.width, gp.height),
        rotation: 0,
        zIndex: idx + 1,
        borderWidth: gp.borderless ? 0 : 3,
        ...(gp.bleed ? { bleed: true } : {}),
        ...(gp.inset ? { inset: true } : {}),
        ...(gp.borderless ? { borderless: true } : {}),
        ...(gp.speedlines ? { speedlines: true } : {}),
        ...(gp.fillColor ? { fillColor: gp.fillColor } : {}),
        ...(gp.meta && typeof gp.meta === 'object' && !Array.isArray(gp.meta) ? { meta: gp.meta } : {}),
      }));
    }
    return current.panels.map((panel): ComicTemplatePanelInput => ({
      ...panel,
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

  const handleApplyCustomTemplate = useCallback(async (templateId: string, scope: ComicTemplateScope = 'full') => {
    const template = customTemplates.find(item => item.id === templateId);
    if (!template) return;
    if (draft.creationMode === 'ai-page') {
      applyDraftChange(current => applyCustomTemplateToDraft(current, template, scope), true);
      notify(t('已套用自定义模板「{0}」为 AI 参考分镜格', [template.label]));
      return;
    }
    const affectedHasImages = draft.panels.some(p => {
      if (!p.image?.url) return false;
      const b = getPanelBoundingBox(p.points, 1, 1);
      return isPointInTemplateScope(b.cx, b.cy, scope);
    });
    if (affectedHasImages) {
      const ok = await confirmAction({
        title: t('套用自定义模板「{0}」？', [template.label]),
        message: t('切换模板将重置当前页面的分镜框与格内图片（可随时撤销 Ctrl+Z）。'),
        confirmLabel: t('确认套用'),
      });
      if (!ok) return;
    }
    applyDraftChange(current => applyCustomTemplateToDraft(current, template, scope), true);
    setSelection(null);
  }, [applyCustomTemplateToDraft, applyDraftChange, confirmAction, customTemplates, draft.creationMode, draft.panels, notify]);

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
    const referenceCaps = resolveComicReferenceCapabilities(draftRef.current.v5Model);
    applyDraftChange(current => ({
      ...current,
      styleChainId: chain.id,
      globalBasePrompt: chain.basePrompt || '',
      globalNegativePrompt: chain.negativePrompt || '',
      characterReferences: chain.params?.characterReferences ? structuredClone(chain.params.characterReferences) : undefined,
      vibes: referenceCaps.vibe && chain.params?.vibes ? structuredClone(chain.params.vibes) : undefined,
    }), true);
    notify(
      skippedCharacters > 0
        ? t('已载入风格串「{0}」（已自动剔除 {1} 个独立角色）', [chain.name, skippedCharacters])
        : t('已载入风格串「{0}」', [chain.name]),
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

  const handleImportImageLayer = useCallback(async (fileOrFiles: File | File[], options: { saveToLibrary?: boolean } = {}) => {
    const files = (Array.isArray(fileOrFiles) ? fileOrFiles : [fileOrFiles]).filter(Boolean);
    if (files.length === 0) return;

    const shouldSaveToLibrary = options.saveToLibrary !== false;
    let currentDraft = draft;
    let lastAddedId: string | null = null;
    let addedCount = 0;

    for (const file of files) {
      try {
        let url = '';
        let assetId: string | undefined;
        let naturalWidth = 512;
        let naturalHeight = 512;
        let cleanName = file.name.replace(/\.[^.]+$/, '') || t('导入图片');

        if (shouldSaveToLibrary) {
          const uploaded = await uploadComicAsset(file, 'image');
          setCustomAssets(uploaded.assets);
          url = uploaded.asset.url;
          assetId = uploaded.asset.id;
          naturalWidth = uploaded.asset.width || 512;
          naturalHeight = uploaded.asset.height || 512;
          cleanName = uploaded.asset.name || cleanName;
        } else {
          const [dataUrl, dims] = await Promise.all([
            readImageFileAsDataUrl(file),
            readImageFileDimensions(file),
          ]);
          if (!dataUrl) continue;
          url = dataUrl;
          naturalWidth = dims.width;
          naturalHeight = dims.height;
        }

        const box = computeNormalizedAssetBox(naturalWidth, naturalHeight, currentDraft.width, currentDraft.height, 0.55);
        const res = createImageLayerInDraft(currentDraft, {
          name: cleanName,
          url,
          width: box.width,
          height: box.height,
          assetId,
          naturalWidth,
          naturalHeight,
          lockAspect: true,
        });
        currentDraft = res.draft;
        lastAddedId = res.imageItem.id;
        addedCount += 1;
      } catch (error) {
        notify(error instanceof Error ? error.message : t('导入图片图层失败'), 'error');
      }
    }

    if (addedCount > 0 && lastAddedId) {
      applyDraftChange(() => currentDraft, true);
      handleSelectWithTab({ kind: 'image', id: lastAddedId });
      notify(addedCount === 1
        ? t('已导入图片图层')
        : t('已导入 {0} 张图片图层', [addedCount]));
    }
  }, [applyDraftChange, draft, handleSelectWithTab, notify]);

  const handleUploadCustomAssets = useCallback(async (
    files: File[],
    kind: ComicCustomAssetKind,
    options?: { insertToCanvas?: boolean; applyToSelectedBubble?: boolean },
  ) => {
    if (files.length === 0) return;
    const { imported, failed, assets } = await uploadComicAssetsBatch(files, kind);
    setCustomAssets(assets);

    if (imported.length > 0) {
      const first = imported[0];
      if (kind === 'bubble') {
        if (options?.applyToSelectedBubble && selection?.kind === 'bubble') {
          const targetBubble = draft.bubbles.find(b => b.id === selection.id);
          const box = computeNormalizedAssetBox(
            first.width || 512,
            first.height || 360,
            draft.width,
            draft.height,
            Math.max(targetBubble?.width || 0.28, targetBubble?.height || 0.22),
          );
          applyDraftChange(cur => ({
            ...cur,
            bubbles: cur.bubbles.map(b => b.id === selection.id ? {
              ...b,
              customAssetId: first.id,
              customImageUrl: first.url,
              hasTail: false,
              width: box.width,
              height: box.height,
            } : b),
          }), true);
        } else if (options?.insertToCanvas) {
          const box = computeNormalizedAssetBox(first.width || 512, first.height || 360, draft.width, draft.height, 0.3);
          const created: ComicBubbleItem = {
            id: createUuid(),
            shape: defaultBubbleShape,
            customAssetId: first.id,
            customImageUrl: first.url,
            x: 0.45 + (draft.bubbles.length % 3) * 0.06,
            y: 0.32 + (draft.bubbles.length % 3) * 0.08,
            width: box.width,
            height: box.height,
            hasTail: false,
            tailX: 0.52,
            tailY: 0.45,
            text: '输入台词…',
            writingMode: defaultBubbleWritingMode,
            fontFamily: defaultFontId || undefined,
            fontSize: 22,
            textColor: '#111827',
            fillColor: '#ffffff',
            strokeColor: '#111827',
            strokeWidth: 3,
            rotation: 0,
          };
          applyDraftChange(cur => ({ ...cur, bubbles: [...cur.bubbles, created] }), true);
          handleSelectWithTab({ kind: 'bubble', id: created.id });
        }
      } else if ((kind === 'image' || kind === 'frame') && options?.insertToCanvas) {
        let nextDraft = draft;
        let lastId: string | null = null;
        for (const asset of imported) {
          const isFrame = kind === 'frame';
          const box = isFrame
            ? { width: 1, height: 1 }
            : computeNormalizedAssetBox(asset.width || 512, asset.height || 512, nextDraft.width, nextDraft.height, 0.48);
          const res = createImageLayerInDraft(nextDraft, {
            name: asset.name,
            url: asset.url,
            x: 0.5,
            y: 0.5,
            width: box.width,
            height: box.height,
            assetId: asset.id,
            naturalWidth: asset.width,
            naturalHeight: asset.height,
            lockAspect: !isFrame,
          });
          nextDraft = res.draft;
          lastId = res.imageItem.id;
        }
        applyDraftChange(() => nextDraft, true);
        if (lastId) handleSelectWithTab({ kind: 'image', id: lastId });
      }
      notify(imported.length === 1
        ? t('已保存至素材库「{0}」', [first.name])
        : t('已导入 {0} 个素材至素材库', [imported.length]));
    }
    if (failed.length > 0) {
      notify(t('{0} 个文件导入失败：{1}', [failed.length, failed[0].error]), 'error');
    }
  }, [applyDraftChange, defaultBubbleShape, defaultBubbleWritingMode, defaultFontId, draft, handleSelectWithTab, notify, selection]);

  const handleInsertCustomAsset = useCallback((asset: ComicCustomAsset, targetBubbleId?: string) => {
    if (asset.kind === 'bubble') {
      const box = computeNormalizedAssetBox(asset.width || 512, asset.height || 360, draft.width, draft.height, 0.3);
      if (targetBubbleId) {
        applyDraftChange(cur => ({
          ...cur,
          bubbles: cur.bubbles.map(b => b.id === targetBubbleId ? {
            ...b,
            customAssetId: asset.id,
            customImageUrl: asset.url,
            hasTail: false,
            width: box.width,
            height: box.height,
          } : b),
        }), true);
        return;
      }
      const created: ComicBubbleItem = {
        id: createUuid(),
        shape: defaultBubbleShape,
        customAssetId: asset.id,
        customImageUrl: asset.url,
        x: 0.45 + (draft.bubbles.length % 3) * 0.06,
        y: 0.30 + (draft.bubbles.length % 3) * 0.08,
        width: box.width,
        height: box.height,
        hasTail: false,
        tailX: 0.55,
        tailY: 0.45,
        text: '输入台词…',
        writingMode: defaultBubbleWritingMode,
        fontFamily: defaultFontId || (fontCatalog.fonts.find(f => f.installed)?.id || fontCatalog.customFonts[0]?.id || 'comic-sans'),
        fontSize: 22,
        textColor: '#111827',
        fillColor: '#ffffff',
        strokeColor: '#111827',
        strokeWidth: 3,
        rotation: 0,
      };
      applyDraftChange(cur => ({ ...cur, bubbles: [...cur.bubbles, created] }), true);
      handleSelectWithTab({ kind: 'bubble', id: created.id });
      return;
    }

    const isFrame = asset.kind === 'frame';
    const box = isFrame
      ? { width: 1, height: 1 }
      : computeNormalizedAssetBox(asset.width || 512, asset.height || 512, draft.width, draft.height, 0.48);
    const res = createImageLayerInDraft(draft, {
      name: asset.name,
      url: asset.url,
      x: 0.5,
      y: 0.5,
      width: box.width,
      height: box.height,
      assetId: asset.id,
      naturalWidth: asset.width,
      naturalHeight: asset.height,
      lockAspect: !isFrame,
    });
    applyDraftChange(() => res.draft, true);
    handleSelectWithTab({ kind: 'image', id: res.imageItem.id });
    if (isFrame) notify(t('已套用透明底漫画框「{0}」', [asset.name]));
  }, [applyDraftChange, defaultBubbleShape, defaultBubbleWritingMode, defaultFontId, draft, fontCatalog.customFonts, fontCatalog.fonts, handleSelectWithTab, notify]);

  const handleRenameCustomAsset = useCallback(async (id: string, name: string) => {
    try {
      const assets = await renameComicAsset(id, name);
      setCustomAssets(assets);
      notify(t('已重命名素材'));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('重命名素材失败'), 'error');
    }
  }, [notify]);

  const handleUpdateCustomAsset = useCallback(async (id: string, patch: ComicCustomAssetMetadataPatch) => {
    try {
      const assets = await updateComicAsset(id, patch);
      setCustomAssets(assets);
      notify(t('已更新素材信息'));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('更新素材失败'), 'error');
    }
  }, [notify]);

  const handleDeleteCustomAsset = useCallback(async (id: string) => {
    try {
      const assets = await deleteComicAsset(id);
      setCustomAssets(assets);
      if (defaultCustomBubbleAssetId === id) setDefaultCustomBubbleAssetId(null);
      notify(t('已移除素材'));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('删除素材失败'), 'error');
    }
  }, [defaultCustomBubbleAssetId, notify]);

  const handleApplyTemporaryBubbleImage = useCallback(async (bubbleId: string, file: File) => {
    try {
      const [dataUrl, dims] = await Promise.all([
        readImageFileAsDataUrl(file),
        readImageFileDimensions(file),
      ]);
      if (!dataUrl) return;
      const box = computeNormalizedAssetBox(dims.width, dims.height, draft.width, draft.height, 0.3);
      applyDraftChange(cur => ({
        ...cur,
        bubbles: cur.bubbles.map(b => b.id === bubbleId ? {
          ...b,
          customAssetId: undefined,
          customImageUrl: dataUrl,
          hasTail: false,
          width: box.width,
          height: box.height,
        } : b),
      }), true);
      notify(t('已替换为临时自定义气泡'));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('读取气泡图片失败'), 'error');
    }
  }, [applyDraftChange, draft.height, draft.width, notify]);

  const handleSaveImageLayerToLibrary = useCallback(async (imgLayer: ComicImageLayerItem) => {
    if (!imgLayer.url.startsWith('data:')) return;
    try {
      const resp = await fetch(imgLayer.url);
      const blob = await resp.blob();
      const ext = blob.type.includes('svg') ? 'svg' : blob.type.includes('webp') ? 'webp' : blob.type.includes('gif') ? 'gif' : 'png';
      const file = new File([blob], `${imgLayer.name || 'image'}.${ext}`, { type: blob.type || 'image/png' });
      const { asset, assets } = await uploadComicAsset(file, 'image', { name: imgLayer.name });
      setCustomAssets(assets);
      applyDraftChange(cur => ({
        ...cur,
        imageLayers: (cur.imageLayers || []).map(item => item.id === imgLayer.id ? {
          ...item,
          url: asset.url,
          assetId: asset.id,
          naturalWidth: asset.width ?? item.naturalWidth,
          naturalHeight: asset.height ?? item.naturalHeight,
        } : item),
      }), true);
      notify(t('已保存到自定义图片库'));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('保存素材失败'), 'error');
    }
  }, [applyDraftChange, notify]);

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

  const handleDuplicateSelection = useCallback(() => {
    if (!selection) return;
    if (selection.kind === 'panel') {
      handleDuplicatePanel(selection.id);
    } else if (selection.kind === 'guide-panel') {
      handleDuplicateGuidePanel(selection.id);
    } else if (selection.kind === 'bubble') {
      handleDuplicateBubble(selection.id);
    } else if (selection.kind === 'text') {
      const source = draft.texts.find(item => item.id === selection.id);
      if (!source) return;
      const clone: ComicTextItem = {
        ...structuredClone(source),
        id: createUuid(),
        x: Math.min(0.95, source.x + 0.03),
        y: Math.min(0.95, source.y + 0.03),
      };
      applyDraftChange(cur => ({ ...cur, texts: [...cur.texts, clone] }), true);
      handleSelectWithTab({ kind: 'text', id: clone.id });
    } else if (selection.kind === 'sticker') {
      const source = draft.stickers.find(item => item.id === selection.id);
      if (!source) return;
      const clone: ComicStickerItem = {
        ...structuredClone(source),
        id: createUuid(),
        x: Math.min(0.95, source.x + 0.03),
        y: Math.min(0.95, source.y + 0.03),
      };
      applyDraftChange(cur => ({ ...cur, stickers: [...cur.stickers, clone] }), true);
      handleSelectWithTab({ kind: 'sticker', id: clone.id });
    }
  }, [applyDraftChange, draft.stickers, draft.texts, handleDuplicateBubble, handleDuplicateGuidePanel, handleDuplicatePanel, handleSelectWithTab, selection]);

  // 键盘快捷键：Ctrl+S 保存、Undo/Redo、Ctrl+J 复制、Ctrl+0 适应屏幕、Delete 删除、Esc 退出、Shift+R 叠框、核心工具单键快切
  useEffect(() => {
    const toolShortcutMap: Record<string, ComicTool> = {
      v: 'select',
      r: 'draw-panel',
      c: 'slice',
      m: 'frame-image',
      b: 'bubble',
      t: 'text',
    };
    const onKeyDown = (event: KeyboardEvent) => {
      // Ctrl/Cmd+S 在输入框聚焦时同样立即保存当前页，并拦截浏览器保存网页的默认行为
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.isComposing && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleSaveNow();
        return;
      }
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
        setInpaintDraft(null);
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
            event.preventDefault();
            if (mapped === 'draw-panel') setDrawPanelAsOverlay(false);
            setActiveTool(mapped);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fitCanvasToViewport, handleDeleteSelection, handleDuplicateSelection, handleRedo, handleSaveNow, handleUndo, selection]);

  // 支持在漫画工作台直接 Ctrl+V 粘贴剪贴板图片（保留透明 PNG 通道）
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      const items = event.clipboardData?.items;
      if (!items) return;
      const imageFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }
      if (imageFiles.length === 0) return;
      event.preventDefault();
      void handleImportImageLayer(imageFiles);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleImportImageLayer]);

  const handleUpdateImageLayer = useCallback((id: string, updater: (item: ComicImageLayerItem) => ComicImageLayerItem, commit = true) => {
    applyDraftChange(cur => ({
      ...cur,
      imageLayers: (cur.imageLayers || []).map(item => (item.id === id ? updater(item) : item)),
    }), commit);
  }, [applyDraftChange]);

  const handleDeleteImageLayer = useCallback((id: string) => {
    applyDraftChange(cur => ({
      ...cur,
      imageLayers: (cur.imageLayers || []).filter(item => item.id !== id),
    }), true);
    setSelection(null);
  }, [applyDraftChange]);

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

  const handleAddBubbleAt = useCallback((pt: ComicPoint) => {
    const customBubble = defaultCustomBubbleAssetId
      ? customAssets.find(a => a.id === defaultCustomBubbleAssetId && a.kind === 'bubble')
      : undefined;
    const shapeMeta = getBubbleShapeMeta(defaultBubbleShape);
    const box = customBubble
      ? computeNormalizedAssetBox(customBubble.width || 512, customBubble.height || 360, draft.width, draft.height, 0.3)
      : { width: 0.28, height: 0.15 };
    const created: ComicBubbleItem = {
      id: createUuid(),
      shape: defaultBubbleShape,
      ...(customBubble ? { customAssetId: customBubble.id, customImageUrl: customBubble.url } : {}),
      x: pt.x,
      y: pt.y,
      width: box.width,
      height: box.height,
      hasTail: customBubble ? false : shapeMeta.supportsTail,
      tailX: Math.min(0.95, pt.x + 0.08),
      tailY: Math.min(0.95, pt.y + 0.12),
      text: '输入台词…',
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
    handleSelectWithTab({ kind: 'bubble', id: created.id });
    setActiveTool('select');
  }, [applyDraftChange, customAssets, defaultBubbleShape, defaultBubbleWritingMode, defaultCustomBubbleAssetId, draft.height, draft.width, handleSelectWithTab, preferredMangaFontId]);

  const handleAddTextAt = useCallback((pt: ComicPoint) => {
    const created: ComicTextItem = {
      id: createUuid(),
      x: pt.x,
      y: pt.y,
      text: '砰！',
      writingMode: 'horizontal',
      fontFamily: defaultFontId || fontCatalog.fonts.find(f => f.id === 'smiley-sans' && f.installed)?.id || preferredMangaFontId,
      fontSize: 38,
      color: '#111827',
      strokeColor: '#ffffff',
      rotation: 0,
      bold: true,
    };
    applyDraftChange(cur => ({ ...cur, texts: [...cur.texts, created] }), true);
    handleSelectWithTab({ kind: 'text', id: created.id });
    setActiveTool('select');
  }, [applyDraftChange, defaultFontId, fontCatalog.fonts, handleSelectWithTab, preferredMangaFontId]);

  const handleAddStickerAt = useCallback((pt: ComicPoint) => {
    const created: ComicStickerItem = {
      id: createUuid(),
      kind: defaultStickerKind,
      x: pt.x,
      y: pt.y,
      width: defaultStickerKind === 'speedlines' ? 0.42 : 0.14,
      height: defaultStickerKind === 'speedlines' ? 0.42 : 0.14,
      rotation: 0,
      color: defaultStickerKind === 'anger' || defaultStickerKind === 'heart' ? '#ef4444' : '#111827',
      opacity: 1,
    };
    applyDraftChange(cur => ({ ...cur, stickers: [...cur.stickers, created] }), true);
    handleSelectWithTab({ kind: 'sticker', id: created.id });
    setActiveTool('select');
  }, [applyDraftChange, defaultStickerKind, handleSelectWithTab]);

  // 估算当前活跃分镜格费用与 AI 整页总费用（用于底部生成栏展示）
  const selectedPanelForCost = (selection?.kind === 'panel'
    ? draft.panels.find(p => p.id === selection.id)
    : undefined) || draft.panels[0];
  const estimatedCost = useMemo(() => {
    if (!selectedPanelForCost) return 0;
    const compiled = buildComicPanelGenerationInput(draft, selectedPanelForCost, { assetLookup });
    const isOpus = (novelaiSubscription.info?.tier ?? 3) >= 3;
    const exhausted = novelaiSubscription.info?.usage?.isNegative === true;
    return estimateV45GenerationCost(compiled.params, isOpus, exhausted);
  }, [assetLookup, draft, selectedPanelForCost, novelaiSubscription.info]);

  const aiZonePlan = useMemo(() => planComicAiZones(draft), [draft]);
  const aiEstimatedCost = useMemo(() => {
    const opusTier = novelaiSubscription.info?.tier ?? 3;
    const isOpus = opusTier >= 3;
    const exhausted = novelaiSubscription.info?.usage?.isNegative === true;
    const lockCfg = resolveLayoutLockConfig(draft);
    const lockOp = 'inpaint' as const;
    return aiZonePlan.zones.reduce((sum, zone) => {
      const compiled = buildAiPageZoneRequest(draft, zone, aiZonePlan.zones.length, { assetLookup });
      if (lockCfg.enabled) {
        return sum + estimateImageEditCost(
          compiled.params,
          lockOp,
          lockCfg.strength,
          false,
          opusTier,
          exhausted,
          { width: zone.resolution.width, height: zone.resolution.height },
        );
      }
      return sum + estimateV45GenerationCost(compiled.params, isOpus, exhausted);
    }, 0);
  }, [aiZonePlan, assetLookup, draft, novelaiSubscription.info]);

  const handleUpdateAiPage = useCallback((updater: (aiPage: ComicAiPagePlan) => ComicAiPagePlan, commit = true) => {
    applyDraftChange(current => (current.id === draft.id ? {
      ...current,
      aiPage: updater(current.aiPage),
    } : current), commit);
  }, [applyDraftChange, draft.id]);

  const handleMoveAiAnchor = useCallback((anchorId: string, x: number, y: number, commit = false) => {
    handleUpdateAiPage(cur => ({
      ...cur,
      anchors: cur.anchors.map(a => a.id === anchorId ? { ...a, x, y } : a),
    }), commit);
  }, [handleUpdateAiPage]);

  const handleUpdateAiAnchor = useCallback((anchorId: string, updater: (anchor: ComicAnchor) => ComicAnchor, commit = true) => {
    handleUpdateAiPage(cur => ({
      ...cur,
      anchors: cur.anchors.map(a => a.id === anchorId ? updater(a) : a),
    }), commit);
  }, [handleUpdateAiPage]);

  const handleDeleteAiAnchor = useCallback((anchorId: string) => {
    handleUpdateAiPage(cur => ({
      ...cur,
      anchors: cur.anchors.filter(a => a.id !== anchorId),
    }), true);
    setSelection(cur => (cur?.kind === 'ai-anchor' && cur.id === anchorId ? null : cur));
  }, [handleUpdateAiPage]);

  const handleUpdateGuidePanel = useCallback((
    guideId: string,
    patch: { x: number; y: number; width: number; height: number },
    commit = false,
  ) => {
    handleUpdateAiPage(cur => ({
      ...cur,
      guidePanels: cur.guidePanels.map(gp => {
        if (gp.id !== guideId) return gp;
        // 若引导格已斜切为多边形，移动或缩放时按比例同步映射顶点，保持斜切形态不丢
        if (gp.points && gp.points.length >= 3) {
          const oldW = Math.max(1e-4, gp.width);
          const oldH = Math.max(1e-4, gp.height);
          const nextPoints = gp.points.map(pt => ({
            x: Math.round((patch.x + ((pt.x - gp.x) / oldW) * patch.width) * 1000) / 1000,
            y: Math.round((patch.y + ((pt.y - gp.y) / oldH) * patch.height) * 1000) / 1000,
          }));
          return { ...gp, ...patch, points: nextPoints };
        }
        return { ...gp, ...patch };
      }),
    }), commit);
  }, [handleUpdateAiPage]);

  const handleUpdateGuidePanelPoints = useCallback((
    guideId: string,
    points: ComicPoint[],
    commit = false,
  ) => {
    const b = getPanelBoundingBox(points, 1, 1);
    const roundedPts = points.map(pt => ({
      x: Math.round(pt.x * 10000) / 10000,
      y: Math.round(pt.y * 10000) / 10000,
    }));
    handleUpdateAiPage(cur => ({
      ...cur,
      guidePanels: cur.guidePanels.map(gp => (
        gp.id === guideId
          ? {
            ...gp,
            x: Math.round(b.minX * 1000) / 1000,
            y: Math.round(b.minY * 1000) / 1000,
            width: Math.round(b.width * 1000) / 1000,
            height: Math.round(b.height * 1000) / 1000,
            points: roundedPts,
          }
          : gp
      )),
    }), commit);
  }, [handleUpdateAiPage]);

  const handleUpdateBreakoutZone = useCallback((
    zoneId: string,
    patch: { x: number; y: number; width: number; height: number },
    commit = false,
  ) => {
    handleUpdateAiPage(cur => ({
      ...cur,
      breakoutZones: (cur.breakoutZones || []).map(bz => (bz.id === zoneId ? { ...bz, ...patch } : bz)),
    }), commit);
  }, [handleUpdateAiPage]);

  const handleWheelScalePanelImage = useCallback((panelId: string, delta: number) => {
    handleUpdatePanel(panelId, panel => {
      if (!panel.image) return panel;
      const nextScale = Math.max(0.5, Math.min(4, Number(((panel.image.scale || 1) + delta).toFixed(2))));
      return { ...panel, image: { ...panel.image, scale: nextScale } };
    }, false);
  }, [handleUpdatePanel]);

  const handleInitAiFromTemplate = useCallback(() => {
    const nextGuides = buildGuidePanelsForCount(
      draft.aiPage.targetPanelCount || 4,
      draft.gutterPx,
      draft.width,
      draft.height,
    );
    handleUpdateAiPage(cur => ({
      ...cur,
      guidePanels: nextGuides,
      showGuideOverlay: true,
    }), true);
    notify(t('已按 {0} 格重置 AI 构图引导区', [nextGuides.length]));
  }, [draft.aiPage.targetPanelCount, draft.gutterPx, draft.height, draft.width, handleUpdateAiPage, notify]);

  const applyStoryboardToDraft = useCallback((
    current: ComicPageDraft,
    planned: {
      title?: string;
      layoutHint?: string;
      storyPrompt?: string;
      guidePanels?: ComicAiGuidePanel[];
      anchors?: ComicAnchor[];
      bubbles?: ComicBubbleItem[];
    },
    options: {
      preserveExistingGuides?: boolean;
      replaceExisting?: boolean;
      switchToAiPage?: boolean;
    } = {},
  ): {
    nextDraft: ComicPageDraft;
    nextGuides: ComicAiGuidePanel[];
    nextAnchors: ComicAnchor[];
    nextBubbles: ComicBubbleItem[];
  } => {
    const replaceExisting = options.replaceExisting !== false;
    const rawGuides = Array.isArray(planned.guidePanels) ? planned.guidePanels : [];
    const nextGuides: ComicAiGuidePanel[] = rawGuides.map((gp, idx) => {
      const prev = options.preserveExistingGuides ? current.aiPage.guidePanels[idx] : undefined;
      const mergedPoints = (gp.points && gp.points.length >= 3) ? gp.points : prev?.points;
      const pointsChanged = guidePointsDiffer(prev?.points, gp.points);
      const mergedBleed = gp.bleed !== undefined ? gp.bleed : prev?.bleed;
      const mergedInset = gp.inset !== undefined ? gp.inset : prev?.inset;
      const mergedBorderless = gp.borderless !== undefined ? gp.borderless : prev?.borderless;
      const mergedSpeedlines = gp.speedlines !== undefined ? gp.speedlines : prev?.speedlines;
      const mergedFillColor = gp.fillColor || prev?.fillColor;
      const mergedMeta = (prev?.meta || gp.meta) ? { ...(prev?.meta || {}), ...(gp.meta || {}) } : undefined;
      const mergedCustomAssetId = gp.customAssetId || prev?.customAssetId;
      const mergedAiPromptTags = gp.aiPromptTags || prev?.aiPromptTags;
      const mergedAiDescription = gp.aiDescription || prev?.aiDescription;
      return {
        ...withoutStaleBleedCarved(prev, pointsChanged),
        ...gp,
        id: prev?.id || gp.id || createUuid(),
        visualNote: gp.visualNote ?? prev?.visualNote ?? '',
        ...(mergedPoints ? { points: mergedPoints } : {}),
        ...(mergedBleed !== undefined ? { bleed: mergedBleed } : {}),
        ...(mergedInset !== undefined ? { inset: mergedInset } : {}),
        ...(mergedBorderless !== undefined ? { borderless: mergedBorderless } : {}),
        ...(mergedSpeedlines !== undefined ? { speedlines: mergedSpeedlines } : {}),
        ...(mergedFillColor ? { fillColor: mergedFillColor } : {}),
        ...(mergedCustomAssetId ? { customAssetId: mergedCustomAssetId } : {}),
        ...(mergedAiPromptTags ? { aiPromptTags: mergedAiPromptTags } : {}),
        ...(mergedAiDescription ? { aiDescription: mergedAiDescription } : {}),
        ...(mergedMeta ? { meta: mergedMeta } : {}),
      };
    });
    const nextAnchors: ComicAnchor[] = Array.isArray(planned.anchors) ? planned.anchors : [];
    const hasBubblesInput = Array.isArray(planned.bubbles);
    const nextBubbles: ComicBubbleItem[] = hasBubblesInput ? planned.bubbles! : [];

    const mergedGuides = nextGuides.length > 0
      ? (replaceExisting ? nextGuides : [...current.aiPage.guidePanels, ...nextGuides])
      : current.aiPage.guidePanels;
    const mergedAnchors = planned.anchors !== undefined
      ? (replaceExisting ? nextAnchors : [...current.aiPage.anchors, ...nextAnchors])
      : current.aiPage.anchors;
    const mergedBubbles = hasBubblesInput
      ? (replaceExisting ? nextBubbles : [...current.bubbles, ...nextBubbles])
      : current.bubbles;

    const nextDraft: ComicPageDraft = {
      ...current,
      ...(options.switchToAiPage ? { creationMode: 'ai-page' as const } : {}),
      title: planned.title && (!current.title || current.title === '未命名漫画页' || options.switchToAiPage)
        ? planned.title
        : current.title,
      bubbles: mergedBubbles,
      aiPage: {
        ...current.aiPage,
        ...(planned.storyPrompt !== undefined ? { storyPrompt: planned.storyPrompt } : {}),
        layoutHint: planned.layoutHint || current.aiPage.layoutHint,
        guidePanels: mergedGuides,
        ...(nextGuides.length > 0 ? { targetPanelCount: Math.max(1, Math.min(COMIC_PANEL_SOFT_MAX, mergedGuides.length)) } : {}),
        anchors: mergedAnchors,
        showGuideOverlay: true,
      },
    };
    return { nextDraft, nextGuides, nextAnchors, nextBubbles };
  }, []);

  const storyboardBusy = useRef(false);
  const storyboardReceipt = useRef<{
    operationId: string;
    aiPage: ComicAiPagePlan;
    result: {
      pageId: string;
      model?: string;
      source?: string;
      panels: Pick<ComicAiGuidePanel, 'id' | 'label' | 'summary' | 'visualNote'>[];
      anchors: { id: string; kind: string; label: string }[];
    };
  } | null>(null);
  const handlePlanAiStoryboard = async (args: Record<string, unknown> = {}, signal?: AbortSignal) => {
    if (args.pageId !== undefined && args.pageId !== draft.id) throw new Error('当前页与目标页不同，请先用 switch_comic_page 切换到目标页');
    const last = storyboardReceipt.current;
    if (typeof args.operationId === 'string' && last && last.operationId === args.operationId && last.result.pageId === draft.id) {
      if (last.aiPage !== draftRef.current.aiPage) throw new Error('此请求已完成，分镜随后有修改，请读取当前漫画页');
      return last.result;
    }
    const story = args.storyPrompt ?? draft.aiPage.storyPrompt;
    if (typeof story !== 'string' || !story.trim()) throw new Error(t('请先输入本页剧情描述'));
    const requestedCount = args.targetPanelCount;
    if (requestedCount !== undefined && (typeof requestedCount !== 'number' || !Number.isInteger(requestedCount) || requestedCount < 2 || requestedCount > 8)) {
      throw new Error('自由编排支持 2 至 8 格');
    }
    let guides = draft.aiPage.guidePanels;
    if (args.templateId !== undefined) {
      if (typeof args.templateId !== 'string') throw new Error('请选择已有分镜模板');
      const preset = COMIC_LAYOUT_TEMPLATES.find(item => item.id === args.templateId);
      const custom = customTemplates.find(item => item.id === args.templateId);
      const gx = draft.gutterPx / Math.max(1, draft.width);
      const gy = draft.gutterPx / Math.max(1, draft.height);
      if (preset) guides = createGuidePanelsFromTemplate(preset.id, draft.width, draft.height, draft.gutterPx);
      else if (custom) guides = customTemplateGuides(custom, 'full', gx, gy);
      else throw new Error('请选择已有分镜模板');
    }
    const preserve = args.preserveLayout ?? (args.templateId !== undefined || (requestedCount === undefined && preserveGuideLayout));
    if (typeof preserve !== 'boolean' || (!preserve && args.templateId !== undefined) || (preserve && guides.length && requestedCount !== undefined && requestedCount !== guides.length)) {
      throw new Error('模板、保留布局和目标格数不一致');
    }
    if (storyboardBusy.current) throw new Error('本页正在编排分镜');
    signal?.throwIfAborted();
    storyboardBusy.current = true;
    setPlanningAiStoryboard(true);
    try {
      const castCharacters = draft.aiPage.castCharacterIds
        .map(id => {
          const custom = chains.find(c => c.id === id);
          if (custom) {
            return {
              name: custom.name,
              prompt: [custom.basePrompt, custom.variableValues?.subject].filter(Boolean).join(', '),
            };
          }
          const db = parseDanbooruCastId(id);
          if (db) {
            return { name: db.label, prompt: db.prompt };
          }
          return null;
        })
        .filter((item): item is { name: string; prompt: string } => Boolean(item));

      const existingGuidePanels = preserve && guides.length > 0
        ? guides.map(gp => ({
          id: gp.id,
          label: gp.label,
          x: gp.x,
          y: gp.y,
          width: gp.width,
          height: gp.height,
          ...(gp.points && gp.points.length >= 3 ? { points: gp.points } : {}),
          ...(gp.bleed ? { bleed: true } : {}),
          ...(gp.inset ? { inset: true } : {}),
          ...(gp.borderless ? { borderless: true } : {}),
          ...(gp.speedlines ? { speedlines: true } : {}),
          ...(gp.fillColor ? { fillColor: gp.fillColor } : {}),
          ...(gp.customAssetId ? { customAssetId: gp.customAssetId } : {}),
          ...(gp.aiPromptTags ? { aiPromptTags: gp.aiPromptTags } : {}),
          ...(gp.aiDescription ? { aiDescription: gp.aiDescription } : {}),
          ...(gp.meta ? { meta: gp.meta } : {}),
        }))
        : undefined;

      const customAssetCatalog = buildComicCustomAssetCatalogForAi(customAssets);

      const planned = await promptAgentService.planComicStoryboard({
        storyPrompt: story.trim(),
        targetPanelCount: existingGuidePanels ? existingGuidePanels.length : typeof requestedCount === 'number' ? requestedCount : draft.aiPage.targetPanelCount,
        width: draft.width,
        height: draft.height,
        colorMode: draft.colorMode,
        dialogueMode: draft.dialogueMode,
        castCharacters,
        ...(customAssetCatalog.length > 0 ? { customAssets: customAssetCatalog } : {}),
        existingGuidePanels,
        preserveExistingLayout: preserve,
      }, signal);
      signal?.throwIfAborted();
      if (!comicAgentScopeRef.current || draftRef.current !== draft) throw new Error('编排期间漫画页已切换或草稿已修改，结果未写入');
      const assertGuideCount = requestedCount !== undefined || args.templateId !== undefined || args.preserveLayout !== undefined;
      if (assertGuideCount && existingGuidePanels && planned.guidePanels.length !== guides.length) throw new Error('AI 返回格数与保留的布局不符，结果未写入');
      if (requestedCount !== undefined && planned.guidePanels.length !== requestedCount) throw new Error('AI 返回格数与指定格数不符，结果未写入');

      const nextGuides: ComicAiGuidePanel[] = planned.guidePanels.map((gp, idx) => {
        const prev = existingGuidePanels ? guides[idx] : undefined;
        const pts = (gp.points && gp.points.length >= 3) ? gp.points : prev?.points;
        const pointsChanged = guidePointsDiffer(prev?.points, gp.points);
        const bleed = gp.bleed !== undefined ? gp.bleed : prev?.bleed;
        const inset = gp.inset !== undefined ? gp.inset : prev?.inset;
        const borderless = gp.borderless !== undefined ? gp.borderless : prev?.borderless;
        const speedlines = gp.speedlines !== undefined ? gp.speedlines : prev?.speedlines;
        const fillColor = gp.fillColor || prev?.fillColor;
        const meta = (prev?.meta || gp.meta) ? { ...(prev?.meta || {}), ...(gp.meta || {}) } : undefined;
        const customAssetId = gp.customAssetId || prev?.customAssetId;
        const aiPromptTags = gp.aiPromptTags || prev?.aiPromptTags;
        const aiDescription = gp.aiDescription || prev?.aiDescription;
        return {
          ...withoutStaleBleedCarved(prev, pointsChanged),
          ...gp,
          id: prev?.id || gp.id || createUuid(),
          label: gp.label,
          summary: gp.summary,
          visualNote: gp.visualNote || '',
          x: gp.x,
          y: gp.y,
          width: gp.width,
          height: gp.height,
          ...(pts ? { points: pts } : {}),
          ...(bleed !== undefined ? { bleed } : {}),
          ...(inset !== undefined ? { inset } : {}),
          ...(borderless !== undefined ? { borderless } : {}),
          ...(speedlines !== undefined ? { speedlines } : {}),
          ...(fillColor ? { fillColor } : {}),
          ...(customAssetId ? { customAssetId } : {}),
          ...(aiPromptTags ? { aiPromptTags } : {}),
          ...(aiDescription ? { aiDescription } : {}),
          ...(meta ? { meta } : {}),
        };
      });
      const nextAnchors: ComicAnchor[] = planned.anchors.map(a => ({
        id: createUuid(),
        kind: a.kind,
        label: a.label,
        prompt: a.prompt,
        negativePrompt: a.negativePrompt || '',
        x: a.x,
        y: a.y,
        enabled: a.enabled !== false,
        ...(a.bubbleShape ? { bubbleShape: a.bubbleShape } : {}),
        ...(a.bubbleText ? { bubbleText: a.bubbleText } : {}),
        ...(a.customAssetId ? { customAssetId: a.customAssetId } : {}),
        ...(a.aiPromptTags ? { aiPromptTags: a.aiPromptTags } : {}),
        ...(a.meta ? { meta: a.meta } : {}),
      }));

      flushSync(() => {
        applyDraftChange(current => applyStoryboardToDraft(
          current,
          {
            title: planned.title,
            layoutHint: planned.layoutHint,
            storyPrompt: story,
            guidePanels: nextGuides,
            anchors: nextAnchors,
          },
          { preserveExistingGuides: false, replaceExisting: true, switchToAiPage: true },
        ).nextDraft, true);
        setInspectorTab('panel');
        setInspectorOpen(true);
        if (nextAnchors[0]) {
          setSelection({ kind: 'ai-anchor', id: nextAnchors[0].id });
        } else if (nextGuides[0]) {
          setSelection({ kind: 'guide-panel', id: nextGuides[0].id });
        } else {
          setSelection(null);
        }
      });

      const modelName = planned.model ? displayModelName(planned.model) : '';
      const modelSuffix = modelName
        ? `（${modelName}${planned.creativeDirectUsed ? ` · ${t('破限')}` : ''}）`
        : '';
      notify(t('AI 已编排 {0} 个分镜格与 {1} 个定位点{2}', [nextGuides.length, nextAnchors.length, modelSuffix]));
      const result = {
        pageId: draft.id,
        model: planned.model,
        source: planned.source,
        panels: nextGuides.map(({ id, label, summary, visualNote }) => ({ id, label, summary, visualNote })),
        anchors: nextAnchors.map(({ id, kind, label }) => ({ id, kind, label })),
      };
      if (typeof args.operationId === 'string') {
        storyboardReceipt.current = { operationId: args.operationId, aiPage: draftRef.current.aiPage, result };
      }
      return result;
    } finally {
      storyboardBusy.current = false;
      setPlanningAiStoryboard(false);
    }
  };

  const handleConvertBubbleAnchorsToVector = useCallback(() => {
    const bubbleAnchors = draft.aiPage.anchors.filter(a => a.enabled && a.kind === 'bubble');
    if (!bubbleAnchors.length) {
      notify(t('当前没有可转换的气泡定位'), 'error');
      return;
    }
    const created: ComicBubbleItem[] = [];
    for (const anchor of bubbleAnchors) {
      const duplicate = draft.bubbles.some(b => Math.hypot(b.x - anchor.x, b.y - anchor.y) < 0.03);
      if (duplicate) continue;
      const shape: ComicBubbleShape = anchor.bubbleShape || defaultBubbleShape;
      const customAsset = anchor.customAssetId ? assetLookup(anchor.customAssetId) : undefined;
      const box = customAsset
        ? computeNormalizedAssetBox(customAsset.width || 512, customAsset.height || 360, draft.width, draft.height, 0.28)
        : { width: 0.24, height: 0.12 };
      created.push({
        id: createUuid(),
        shape,
        ...(anchor.customAssetId ? { customAssetId: anchor.customAssetId } : {}),
        ...(customAsset?.url ? { customImageUrl: customAsset.url } : {}),
        ...(anchor.aiPromptTags ? { aiPromptTags: anchor.aiPromptTags } : {}),
        ...(anchor.meta ? { meta: anchor.meta } : {}),
        x: anchor.x,
        y: anchor.y,
        width: box.width,
        height: box.height,
        hasTail: customAsset?.url ? false : getBubbleShapeMeta(shape).supportsTail,
        tailX: Math.min(0.95, anchor.x + 0.06),
        tailY: Math.min(0.95, anchor.y + 0.09),
        text: anchor.bubbleText?.trim() || '输入台词…',
        writingMode: defaultBubbleWritingMode,
        fontFamily: preferredMangaFontId,
        fontSize: 20,
        textColor: '#111827',
        fillColor: '#ffffff',
        strokeColor: '#111827',
        strokeWidth: 3,
        rotation: 0,
      });
    }
    if (!created.length) {
      notify(t('该位置已有可编辑气泡'));
      return;
    }
    applyDraftChange(cur => ({
      ...cur,
      bubbles: [...cur.bubbles, ...created],
    }), true);
    handleSelectWithTab({ kind: 'bubble', id: created[0].id });
    notify(t('已将 {0} 个气泡定位转为可编辑气泡', [created.length]));
  }, [applyDraftChange, assetLookup, defaultBubbleShape, defaultBubbleWritingMode, draft.aiPage.anchors, draft.bubbles, draft.height, draft.width, handleSelectWithTab, notify, preferredMangaFontId]);

  const handleConvertSingleAnchorBubbleToVector = useCallback((
    target: { kind: 'ai-anchor'; anchorId: string } | { kind: 'panel-anchor'; panelId: string; anchorId: string },
  ) => {
    let x = 0.5;
    let y = 0.5;
    let width = 0.26;
    let height = 0.14;
    let anchor: ComicAnchor | undefined;
    if (target.kind === 'ai-anchor') {
      anchor = draft.aiPage.anchors.find(a => a.id === target.anchorId);
      if (!anchor) return;
      x = anchor.x;
      y = anchor.y;
      width = anchor.bubbleWidth ?? 0.24;
      height = anchor.bubbleHeight ?? 0.14;
    } else {
      const panel = draft.panels.find(p => p.id === target.panelId);
      anchor = panel?.anchors.find(a => a.id === target.anchorId);
      if (!panel || !anchor) return;
      const pb = getPanelBoundingBox(panel.points, 1, 1);
      x = pb.minX + anchor.x * pb.width;
      y = pb.minY + anchor.y * pb.height;
      width = anchor.bubbleWidth ?? Math.min(0.45, Math.max(0.18, pb.width * 0.48));
      height = anchor.bubbleHeight ?? Math.min(0.32, Math.max(0.11, pb.height * 0.34));
    }

    const shape: ComicBubbleShape = anchor.bubbleShape || defaultBubbleShape;
    const customAsset = anchor.customAssetId ? assetLookup(anchor.customAssetId) : undefined;
    const created: ComicBubbleItem = {
      id: createUuid(),
      shape,
      ...(anchor.customAssetId ? { customAssetId: anchor.customAssetId } : {}),
      ...(customAsset?.url ? { customImageUrl: customAsset.url } : {}),
      ...(anchor.aiPromptTags ? { aiPromptTags: anchor.aiPromptTags } : {}),
      ...(anchor.meta ? { meta: anchor.meta } : {}),
      x,
      y,
      width,
      height,
      hasTail: customAsset?.url ? false : getBubbleShapeMeta(shape).supportsTail,
      tailX: anchor.bubbleTailX ?? Math.min(0.95, x + 0.06),
      tailY: anchor.bubbleTailY ?? Math.min(0.95, y + height / 2 + 0.05),
      text: anchor.bubbleText?.trim() || '输入台词…',
      writingMode: anchor.bubbleWritingMode || defaultBubbleWritingMode,
      fontFamily: preferredMangaFontId,
      fontSize: anchor.bubbleFontSize ?? 22,
      textColor: '#111827',
      fillColor: '#ffffff',
      strokeColor: '#111827',
      strokeWidth: 3,
      rotation: 0,
    };

    applyDraftChange(cur => ({
      ...cur,
      bubbles: [...cur.bubbles, created],
      ...(target.kind === 'ai-anchor'
        ? {
          aiPage: {
            ...cur.aiPage,
            anchors: cur.aiPage.anchors.filter(a => a.id !== target.anchorId),
          },
        }
        : {
          panels: cur.panels.map(p => (
            p.id === target.panelId
              ? { ...p, anchors: p.anchors.filter(a => a.id !== target.anchorId) }
              : p
          )),
        }),
    }), true);
    handleSelectWithTab({ kind: 'bubble', id: created.id });
    notify(t('已转为正式矢量漫画气泡，可在图层面板与画布自由编辑'));
  }, [applyDraftChange, assetLookup, defaultBubbleShape, defaultBubbleWritingMode, draft.aiPage.anchors, draft.panels, handleSelectWithTab, notify, preferredMangaFontId]);

  // 抽离双区无缝拼合与归档逻辑（供全页生成、单区重画与手动重拼共用）
  const stitchAndCommitZones = useCallback(async (
    z0: { url: string; historyId?: string; width: number; height: number },
    z1: { url: string; historyId?: string; width: number; height: number },
    nextZoneMap: Partial<Record<'0' | '1', { url: string; historyId?: string; width: number; height: number }>>,
    toastMessage: string,
  ) => {
    setAiGenerationStageText(t('正在拼合整页…'));
    const splitAxis = aiZonePlan.effectiveSplit === 'dual-horizontal' ? 'dual-horizontal' : 'dual-vertical';
    const stitchBg = draft.aiPage.gutterStyle === 'black-flashback' ? '#08080a' : draft.backgroundColor;
    const stitchedBlob = await stitchAiZoneImages(
      [z0.url, z1.url],
      splitAxis,
      aiZonePlan.splitRatio,
      draft.width,
      draft.height,
      stitchBg,
      draft.gutterPx,
    );

    let finalUrl = '';
    let finalHistoryId: string | undefined;
    try {
      const archived = await localHistory.add(
        stitchedBlob,
        draft.aiPage.storyPrompt || `[AI 漫画分半页拼合] ${draft.title || '未命名漫画页'}`,
        {
          model: draft.v5Model,
          width: draft.width,
          height: draft.height,
          steps: draft.steps,
          scale: draft.scale,
          sampler: draft.sampler,
          noiseSchedule: draft.noiseSchedule,
          qualityPresetId: draft.qualityPresetId,
          ucPresetId: draft.ucPresetId,
        },
        draft.globalNegativePrompt,
        {
          sourceChainId: draft.styleChainId || 'comic',
          sourceChainName: `漫画整页拼合 · ${draft.title || '未命名漫画页'}`,
          sourceChainType: 'comic',
        },
      );
      finalUrl = archived.imageUrl;
      finalHistoryId = archived.id;
    } catch {
      finalUrl = URL.createObjectURL(stitchedBlob);
    }

    const finalImage = {
      url: finalUrl,
      historyId: finalHistoryId,
      width: draft.width,
      height: draft.height,
      zoneHistoryIds: [z0.historyId, z1.historyId].filter((id): id is string => Boolean(id)),
    };
    setComparingOriginalAiImage(false);
    handleUpdateAiPage(cur => ({
      ...cur,
      zoneImages: nextZoneMap,
      generatedPageImage: finalImage,
      originalGeneratedPageImage: finalImage,
      showGuideOverlay: false,
    }), true);
    notify(toastMessage);
  }, [aiZonePlan.effectiveSplit, aiZonePlan.splitRatio, draft, handleUpdateAiPage, notify]);

  const handleRestitchAiZones = useCallback(async () => {
    const z0 = draft.aiPage.zoneImages?.['0'];
    const z1 = draft.aiPage.zoneImages?.['1'];
    if (!z0?.url || !z1?.url) {
      notify(t('请先完成两个半页生图后再拼合'), 'error');
      return;
    }
    setGeneratingAiPage(true);
    try {
      await stitchAndCommitZones(z0, z1, { '0': z0, '1': z1 }, t('整页已重新拼合并归档'));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('整页拼合失败'), 'error');
    } finally {
      setGeneratingAiPage(false);
      setAiGenerationStageText('');
    }
  }, [draft.aiPage.zoneImages, notify, stitchAndCommitZones]);

  // 核心：AI 整页锚点一图成型（支持整页或单区重画；每区完成后立即保存，绝不丢失已完成分区）
  const handleGenerateAiPage = useCallback(async (onlyZoneIndex?: 0 | 1, agentMode?: ComicGenerationAgentMode) => {
    if (generatingPanelId || generatingAiPage || inpaintingAiPage) {
      notify(t('当前已有生图任务正在运行，请等待完成'), 'error');
      return;
    }
    const targetZones = onlyZoneIndex !== undefined
      ? aiZonePlan.zones.filter(z => z.zoneIndex === onlyZoneIndex)
      : aiZonePlan.zones;
    if (!targetZones.length) return;
    if (targetZones.some(z => z.guardLevel === 'hard-exceeded')) {
      notify(t('单个半页的定位点超过 24 个，请先分半页或精简定位点'), 'error');
      return;
    }

    // 双区一致性修复：未锁种子时自动生成本页共享临时 Seed，让上下/左右两区保持统一光照与画风
    const sharedSeed = !forceEmptySeed && draft.seed !== undefined
      ? draft.seed
      : (aiZonePlan.zones.length > 1 ? Math.floor(Math.random() * 2_000_000_000) : undefined);
    const lockCfg = resolveLayoutLockConfig(draft);

    const compiledZones = targetZones.map(zone => ({
      zone,
      compiled: buildAiPageZoneRequest(draft, zone, aiZonePlan.zones.length, { sharedSeed, assetLookup }),
    }));
    const hasAnyContent = compiledZones.some(z => z.compiled.prompt.trim() || (z.compiled.params.characters?.length ?? 0) > 0);
    if (!hasAnyContent) {
      notify(t('请先编排定位点或填写全页画风提示词后再生成'), 'error');
      return;
    }

    let submitKey = readActiveApiKey();
    const firstZone = compiledZones[0];
    const firstCompiled = firstZone.compiled;
    const lockOp = 'inpaint' as const;
    const opusBaseCost = lockCfg.enabled
      ? estimateImageEditCost(
        firstCompiled.params,
        lockOp,
        lockCfg.strength,
        false,
        3,
        false,
        { width: firstZone.zone.resolution.width, height: firstZone.zone.resolution.height },
      )
      : estimateV45GenerationCost(firstCompiled.params, true, false);
    const poolCheck = await prepareGenerationWithPool({
      model: firstCompiled.params.model,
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
      : await usageForCostEstimate(novelaiSubscription.info?.usage, () => novelaiSubscription.refresh(), firstCompiled.params.model);

    const zoneCosts = compiledZones.map(item => (
      perUseChannel
        ? 0
        : lockCfg.enabled
          ? estimateImageEditCost(
            item.compiled.params,
            lockOp,
            lockCfg.strength,
            false,
            opusTier,
            exhausted,
            { width: item.zone.resolution.width, height: item.zone.resolution.height },
          )
          : estimateV45GenerationCost(item.compiled.params, opusTier >= 3, exhausted)
    ));
    const totalCost = zoneCosts.reduce((acc, c) => acc + c, 0);

    if (totalCost > 0 || agentMode === 'standard') {
      const approved = await confirmAction({
        rememberKey: agentMode === 'standard' ? undefined : 'comic.ai-page-paid',
        rememberScope: { cost: totalCost, model: firstCompiled.params.model, zones: compiledZones.length },
        title: t('确认消耗 Anlas 生成 AI 整页'),
        message: compiledZones.length === 2
          ? t('本次自动分半页生成将依次生成 2 张图，合计预计消耗 {0}。确认后才会向 NovelAI 提交。', [formatGenerationCostLabel(totalCost, firstCompiled.params.model)])
          : t('本次生成预计消耗 {0}。确认后才会向 NovelAI 提交。', [formatGenerationCostLabel(totalCost, firstCompiled.params.model)]),
        confirmLabel: t('消耗 {0} 点生成', [totalCost]),
        tone: 'danger',
      });
      if (!approved) return;
    }

    const firstWarning = compiledZones.flatMap(z => z.compiled.warnings)[0];
    if (firstWarning) notify(firstWarning);

    if (agentMode && (!comicAgentScopeRef.current || draftRef.current.id !== draft.id)) return;
    aiCancelRequestedRef.current = false;
    setGeneratingAiPage(true);

    try {
      const nextZoneMap: Partial<Record<'0' | '1', { url: string; historyId?: string; width: number; height: number }>> = {
        ...(draft.aiPage.zoneImages || {}),
      };
      let completedCount = 0;

      for (let idx = 0; idx < compiledZones.length; idx++) {
        if (aiCancelRequestedRef.current || (agentMode && draftRef.current.id !== draft.id)) return;
        const { zone, compiled } = compiledZones[idx];
        const zoneCost = zoneCosts[idx];
        setGeneratingAiZoneIndex(zone.zoneIndex);
        setAiGenerationStageText(aiZonePlan.zones.length === 2
          ? t('{0}生成中…', [zone.label])
          : lockCfg.enabled
            ? t('按框线出图生成中…')
            : t('整页生成中…'));

        const historyMeta = {
          basePrompt: draft.globalBasePrompt,
          subjectPrompt: draft.aiPage.storyPrompt || zone.label,
          sourceChainId: draft.styleChainId || 'comic',
          sourceChainName: aiZonePlan.zones.length === 2
            ? `漫画整页 · ${draft.title || '未命名漫画页'} · ${zone.label}`
            : `漫画整页 · ${draft.title || '未命名漫画页'}`,
          sourceChainType: 'comic' as const,
        };

        let descriptor;
        if (lockCfg.enabled) {
          // 预加载自定义气泡透明底图（无图环境或跨域/解码失败时自动回退矢量占位）
          const customBubbleImages = new Map<string, HTMLImageElement>();
          if (typeof Image !== 'undefined') {
            const urlMap = new Map<string, string[]>();
            const register = (key: string, url: string) => {
              if (!key || !url) return;
              const list = urlMap.get(url) || [];
              list.push(key);
              urlMap.set(url, list);
            };
            for (const b of draft.bubbles) {
              const resolvedUrl = b.customImageUrl || (b.customAssetId ? assetLookup(b.customAssetId)?.url : undefined);
              if (resolvedUrl) {
                register(b.id, resolvedUrl);
                if (b.customAssetId) register(b.customAssetId, resolvedUrl);
                register(resolvedUrl, resolvedUrl);
              }
            }
            for (const a of draft.aiPage.anchors) {
              if (a.kind === 'bubble' && a.enabled && a.customAssetId) {
                const asset = assetLookup(a.customAssetId);
                if (asset?.url) {
                  register(a.id, asset.url);
                  register(a.customAssetId, asset.url);
                  register(asset.url, asset.url);
                }
              }
            }
            await Promise.all(Array.from(urlMap.entries()).map(([url, keys]) => new Promise<void>(resolve => {
              const img = new Image();
              img.crossOrigin = 'anonymous';
              img.onload = () => {
                for (const key of keys) customBubbleImages.set(key, img);
                resolve();
              };
              img.onerror = () => resolve();
              img.src = url;
            })));
          }
          const infillTpl = await renderComicZoneInfillTemplate(draft, zone, {
            seed: sharedSeed ?? 1337,
            ...(customBubbleImages.size > 0 ? { customBubbleImages } : {}),
          });
          descriptor = await buildGenerationJobDescriptor({
            operation: 'inpaint',
            prompt: compiled.prompt,
            negative: compiled.negative,
            params: compiled.params,
            approvedCost: zoneCost,
            stream: generationStreamPreview,
            forceEmptySeed: sharedSeed !== undefined ? false : forceEmptySeed,
            apiKey: submitKey,
            estimatedCost: zoneCost,
            edit: {
              image: infillTpl.baseDataUrl,
              mask: infillTpl.maskDataUrl,
              strength: lockCfg.strength,
              noise: lockCfg.noise,
              focused: false,
            },
            history: historyMeta,
          }, infillTpl.preparedEdit);
        } else {
          descriptor = await buildGenerationJobDescriptor({
            operation: 'text-to-image',
            prompt: compiled.prompt,
            negative: compiled.negative,
            params: compiled.params,
            approvedCost: zoneCost,
            stream: generationStreamPreview,
            forceEmptySeed: sharedSeed !== undefined ? false : forceEmptySeed,
            apiKey: submitKey,
            estimatedCost: zoneCost,
            history: historyMeta,
          });
        }

        if (agentMode && (!comicAgentScopeRef.current || draftRef.current.id !== draft.id)) return;
        const { session, settle } = beginGenerationSeries({
          scope: COMIC_GEN_SCOPE,
          key: submitKey,
          count: 1,
          agent: Boolean(agentMode),
          descriptor,
        });
        activeSessionRef.current = session;

        const unsubApproval = subscribeGenerationSeries(() => {
          if (session.state === 'awaiting_confirmation' && session.awaiting) {
            const nextCost = session.awaiting.cost;
            void confirmAction({
              title: t('费用变化确认'),
              message: t('上游计费已更新为 {0} Anlas，是否继续生成 {1}？', [nextCost, zone.label]),
              confirmLabel: t('继续生成'),
              tone: 'danger',
            }).then(ok => {
              if (ok) void approveGenerationSeries(session, nextCost);
              else {
                aiCancelRequestedRef.current = true;
                stopGenerationSeriesSession(session);
              }
            });
          }
        });

        const result = await settle;
        unsubApproval();
        activeSessionRef.current = null;

        const saved = session.lastSavedItem;
        if (!result.success || !saved?.imageUrl) {
          if (result.outcome === 'cancelled' || aiCancelRequestedRef.current) {
            if (completedCount > 0 && aiZonePlan.zones.length === 2) {
              notify(t('已取消后续生成，已完成的分区成图已保留'));
            }
            return;
          }
          notify(result.error || t('{0}生成失败', [zone.label]), 'error');
          return;
        }

        const zoneImg = {
          url: saved.imageUrl,
          historyId: saved.id,
          width: saved.params?.width || zone.resolution.width,
          height: saved.params?.height || zone.resolution.height,
        };
        completedCount += 1;
        const zoneKey = String(zone.zoneIndex) as '0' | '1';
        nextZoneMap[zoneKey] = zoneImg;

        // 每区完成立刻落稿保存，中途失败或取消绝不丢失已出好的区
        if (aiZonePlan.zones.length === 2) {
          handleUpdateAiPage(cur => ({
            ...cur,
            zoneImages: { ...(cur.zoneImages || {}), [zoneKey]: zoneImg },
          }), true);
        }
      }

      if (aiCancelRequestedRef.current || completedCount === 0) return;

      if (aiZonePlan.zones.length === 1) {
        const only = nextZoneMap['0'];
        if (!only) return;
        const finalImg = {
          ...only,
          zoneHistoryIds: only.historyId ? [only.historyId] : undefined,
        };
        setComparingOriginalAiImage(false);
        handleUpdateAiPage(cur => ({
          ...cur,
          generatedPageImage: finalImg,
          originalGeneratedPageImage: finalImg,
          showGuideOverlay: false,
        }), true);
        notify(t('AI 整页漫画生成完成，已可叠加气泡嵌字或导出'));
        return true;
      } else if (nextZoneMap['0']?.url && nextZoneMap['1']?.url) {
        await stitchAndCommitZones(
          nextZoneMap['0'],
          nextZoneMap['1'],
          nextZoneMap,
          onlyZoneIndex !== undefined
            ? t('{0}重画完成并已拼回整页', [aiZonePlan.zones[onlyZoneIndex]?.label || t('半页')])
            : t('分半页免费生成并拼合完成，整页成品已归档至历史'),
        );
        return true;
      } else {
        notify(t('已完成{0}生成，可继续生成另一半页后自动拼合', [aiZonePlan.zones[onlyZoneIndex ?? 0]?.label || t('半页')]));
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('AI 整页生成失败'), 'error');
    } finally {
      activeSessionRef.current = null;
      setGeneratingAiPage(false);
      setGeneratingAiZoneIndex(null);
      setAiGenerationStageText('');
    }
  }, [
    aiZonePlan,
    assetLookup,
    confirmAction,
    draft,
    forceEmptySeed,
    generatingAiPage,
    generatingPanelId,
    generationStreamPreview,
    handleUpdateAiPage,
    inpaintingAiPage,
    notify,
    novelaiSubscription,
    stitchAndCommitZones,
  ]);

  // 空白气泡识别：先在画布弹出可视化候选框供用户勾选与改词，确认后再嵌字
  const handleAutoDetectWhiteBubbles = useCallback(async () => {
    const imgUrl = draft.aiPage.generatedPageImage?.url;
    if (!imgUrl) {
      notify(t('请先生成 AI 整页图片后再识别空白气泡'), 'error');
      return;
    }
    setDetectingBubbles(true);
    try {
      const detected = await detectWhiteBubblesFromImageUrl(imgUrl, { colorMode: draft.colorMode });
      const candidates = prepareBubbleCandidates(detected, draft.aiPage.anchors, draft.bubbles);
      if (!candidates.length) {
        notify(t('未识别到新的气泡候选区，可用左侧气泡工具手动添加'), 'error');
        return;
      }
      setInpaintDraft(null);
      setBubbleCandidates(candidates);
      notify(t('识别到 {0} 个候选气泡，请在画布或右侧勾选并核对台词后点击确认', [candidates.length]));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('识别气泡失败'), 'error');
    } finally {
      setDetectingBubbles(false);
    }
  }, [draft.aiPage.anchors, draft.aiPage.generatedPageImage?.url, draft.bubbles, draft.colorMode, notify]);

  const handleConfirmBubbleCandidates = useCallback(() => {
    if (!bubbleCandidates) return;
    const items = commitBubbleCandidates(bubbleCandidates, {
      writingMode: defaultBubbleWritingMode,
      pageHeight: draft.height,
    }).map(item => ({ ...item, fontFamily: preferredMangaFontId }));
    setBubbleCandidates(null);
    if (!items.length) return;
    applyDraftChange(cur => ({
      ...cur,
      bubbles: [...cur.bubbles, ...items],
    }), true);
    handleSelectWithTab({ kind: 'bubble', id: items[0].id });
    notify(t('已按校对结果嵌字 {0} 处（双击画布文字可随时修改）', [items.length]));
  }, [applyDraftChange, bubbleCandidates, defaultBubbleWritingMode, draft.height, handleSelectWithTab, notify, preferredMangaFontId]);

  // 第三期核心 2：开启单格局部重绘（可一键对齐某引导格，并自动带入该格内的已有锚点）
  const handleOpenInpaint = useCallback((guidePanel?: ComicAiGuidePanel) => {
    const rect: ComicInpaintRect = guidePanel
      ? clampInpaintRect({ x: guidePanel.x, y: guidePanel.y, width: guidePanel.width, height: guidePanel.height })
      : { x: 0.08, y: 0.08, width: 0.84, height: 0.34 };
    const points = guidePanel ? getGuidePanelPolygon(guidePanel) : undefined;
    // 把落在该引导格内的已有整页锚点映射为重绘区局部锚点，方便直接微调动作与表情
    const localAnchors = draft.aiPage.anchors
      .filter(a => a.enabled && a.x >= rect.x - 0.02 && a.x <= rect.x + rect.width + 0.02 && a.y >= rect.y - 0.02 && a.y <= rect.y + rect.height + 0.02)
      .map(a => ({
        ...a,
        id: createUuid(),
        x: Math.max(0.05, Math.min(0.95, (a.x - rect.x) / Math.max(0.05, rect.width))),
        y: Math.max(0.05, Math.min(0.95, (a.y - rect.y) / Math.max(0.05, rect.height))),
      }));
    setInpaintDraft(prev => ({
      rect,
      ...(points ? { points, guidePanelId: guidePanel?.id } : {}),
      prompt: prev?.prompt || guidePanel?.summary || '',
      negativePrompt: prev?.negativePrompt || '',
      strength: prev?.strength ?? 0.88,
      focused: prev?.focused ?? true,
      anchors: localAnchors,
    }));
    setActiveTool('select');
  }, [draft.aiPage.anchors]);

  // 第三期核心 2：执行单格蒙版局部重绘（走统一 Key 池、Opus 守卫、付费确认与后端无缝回贴）
  const handleRunInpaint = useCallback(async () => {
    const baseUrl = draft.aiPage.generatedPageImage?.url;
    if (!baseUrl || !inpaintDraft) return;
    if (generatingPanelId || generatingAiPage || inpaintingAiPage) {
      notify(t('当前已有生图任务正在运行，请等待完成'), 'error');
      return;
    }

    const compiled = buildComicInpaintRequest(draft, inpaintDraft, { assetLookup });
    if (!compiled.prompt.trim() && !(compiled.params.characters?.length)) {
      notify(t('请填写重绘区域描述或添加至少一个重绘定位点'), 'error');
      return;
    }

    const estSrcW = draft.aiPage.generatedPageImage?.width || draft.width;
    const estSrcH = draft.aiPage.generatedPageImage?.height || draft.height;
    let submitKey = readActiveApiKey();
    const opusBaseCost = estimateImageEditCost(
      compiled.params,
      'inpaint',
      compiled.strength,
      compiled.focused,
      3,
      false,
      { width: estSrcW, height: estSrcH, focusedRect: compiled.focusedRect },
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
    const cost = perUseChannel
      ? 0
      : estimateImageEditCost(
        compiled.params,
        'inpaint',
        compiled.strength,
        compiled.focused,
        opusTier,
        exhausted,
        { width: estSrcW, height: estSrcH, focusedRect: compiled.focusedRect },
      );

    if (cost > 0) {
      const approved = await confirmAction({
        rememberKey: 'comic.inpaint-paid',
        rememberScope: { cost, model: compiled.params.model },
        title: t('确认消耗 Anlas 进行局部重绘'),
        message: t('本次局部重绘预计消耗 {0}。确认后才会向 NovelAI 提交。', [formatGenerationCostLabel(cost, compiled.params.model)]),
        confirmLabel: t('消耗 {0} 点重绘', [cost]),
        tone: 'danger',
      });
      if (!approved) return;
    }

    if (compiled.warnings.length > 0) notify(compiled.warnings[0]);

    setInpaintingAiPage(true);
    setAiGenerationStageText(t('准备重绘蒙版…'));
    try {
      const base = await loadImageAsDataUrl(baseUrl);
      const safeRect = clampInpaintRect(inpaintDraft.rect);
      const padX = safeRect.width * 0.12;
      const padY = safeRect.height * 0.12;
      const fx = Math.max(0, safeRect.x - padX);
      const fy = Math.max(0, safeRect.y - padY);
      const fw = Math.min(1 - fx, safeRect.width + padX * 2);
      const fh = Math.min(1 - fy, safeRect.height + padY * 2);
      const focusedRect = {
        x: Math.round(fx * base.width),
        y: Math.round(fy * base.height),
        width: Math.max(64, Math.round(fw * base.width)),
        height: Math.max(64, Math.round(fh * base.height)),
      };
      const preparedInpaint = await prepareComicPanelInpaintEdit({
        baseDataUrl: base.dataUrl,
        baseWidth: base.width,
        baseHeight: base.height,
        page: draft,
        inpaint: inpaintDraft,
        focusedRect,
      });

      setAiGenerationStageText(t('局部重绘中…'));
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
          focused: compiled.focused,
          focusedRect,
        },
        history: {
          basePrompt: draft.globalBasePrompt,
          subjectPrompt: inpaintDraft.prompt || '漫画局部重绘',
          sourceChainId: draft.styleChainId || 'comic',
          sourceChainName: `漫画局部重绘 · ${draft.title || '未命名漫画页'}`,
          sourceChainType: 'comic',
        },
      }, preparedInpaint);

      const { session, settle } = beginGenerationSeries({
        scope: COMIC_GEN_SCOPE,
        key: submitKey,
        count: 1,
        agent: false,
        descriptor,
      });
      activeSessionRef.current = session;

      const unsubApproval = subscribeGenerationSeries(() => {
        if (session.state === 'awaiting_confirmation' && session.awaiting) {
          const nextCost = session.awaiting.cost;
          void confirmAction({
            title: t('费用变化确认'),
            message: t('上游计费已更新为 {0} Anlas，是否继续单格重绘？', [nextCost]),
            confirmLabel: t('继续重绘'),
            tone: 'danger',
          }).then(ok => {
            if (ok) void approveGenerationSeries(session, nextCost);
            else stopGenerationSeriesSession(session);
          });
        }
      });

      const result = await settle;
      unsubApproval();
      const saved = session.lastSavedItem;
      if (result.success && saved?.imageUrl) {
        setComparingOriginalAiImage(false);
        handleUpdateAiPage(cur => ({
          ...cur,
          originalGeneratedPageImage: cur.originalGeneratedPageImage || cur.generatedPageImage,
          generatedPageImage: {
            url: saved.imageUrl,
            historyId: saved.id,
            width: saved.params?.width || base.width,
            height: saved.params?.height || base.height,
            zoneHistoryIds: cur.generatedPageImage?.zoneHistoryIds,
          },
          showGuideOverlay: false,
        }), true);
        setInpaintDraft(null);
        notify(t('局部重绘完成并已无缝回贴（可随时对比或恢复初始原图）'));
      } else if (result.outcome !== 'cancelled') {
        notify(result.error || t('局部重绘失败'), 'error');
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('局部重绘失败'), 'error');
    } finally {
      activeSessionRef.current = null;
      setInpaintingAiPage(false);
      setAiGenerationStageText('');
    }
  }, [
    assetLookup,
    confirmAction,
    draft,
    forceEmptySeed,
    generatingAiPage,
    generatingPanelId,
    generationStreamPreview,
    handleUpdateAiPage,
    inpaintDraft,
    inpaintingAiPage,
    notify,
    novelaiSubscription,
  ]);

  // 核心：单格 V5 生图（走工坊统一 Key 池、Opus 守卫与后端单并发队列）
  const handleGeneratePanel = useCallback(async (panelId: string) => {
    const panel = draft.panels.find(p => p.id === panelId);
    if (!panel) return;
    if (generatingPanelId) {
      notify(t('当前已有分镜格正在生成，请等待完成'), 'error');
      return;
    }

    const compiled = buildComicPanelGenerationInput(draft, panel, { assetLookup });
    if (compiled.guard.level === 'hard-exceeded') {
      notify(t('单次生图最多 24 个定位点，请先精简定位点'), 'error');
      return;
    }
    if (!compiled.prompt.trim() && !(compiled.params.characters?.length)) {
      notify(t('请先填写全页画风或本格画面描述后再生成'), 'error');
      return;
    }

    let submitKey = readActiveApiKey();
    const opusBaseCost = estimateV45GenerationCost(compiled.params, true, false);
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
    const cost = perUseChannel ? 0 : estimateV45GenerationCost(compiled.params, opusTier >= 3, exhausted);

    if (cost > 0) {
      const approved = await confirmAction({
        rememberKey: 'comic.generation-paid',
        rememberScope: { cost, model: compiled.params.model },
        title: t('确认消耗 Anlas 生成分镜格'),
        message: t('本次生成预计消耗 {0}。确认后才会向 NovelAI 提交。', [formatGenerationCostLabel(cost, compiled.params.model)]),
        confirmLabel: t('消耗 {0} 点生成', [cost]),
        tone: 'danger',
      });
      if (!approved) return;
    }

    if (compiled.warnings.length > 0) {
      notify(compiled.warnings[0]);
    }

    setGeneratingPanelId(panelId);
    try {
      const descriptor = await buildGenerationJobDescriptor({
        operation: 'text-to-image',
        prompt: compiled.prompt,
        negative: compiled.negative,
        params: compiled.params,
        approvedCost: cost,
        stream: generationStreamPreview,
        forceEmptySeed,
        apiKey: submitKey,
        estimatedCost: cost,
        history: {
          basePrompt: draft.globalBasePrompt,
          subjectPrompt: panel.prompt,
          sourceChainId: draft.styleChainId || 'comic',
          sourceChainName: `漫画 · ${draft.title || '未命名漫画页'} · ${panel.name}`,
          sourceChainType: 'comic',
        },
      });

      const { session, settle } = beginGenerationSeries({
        scope: COMIC_GEN_SCOPE,
        key: submitKey,
        count: 1,
        agent: false,
        descriptor,
      });
      activeSessionRef.current = session;

      // 监听可能出现的费用上涨拦截并弹出确认
      const unsubApproval = subscribeGenerationSeries(() => {
        if (session.state === 'awaiting_confirmation' && session.awaiting) {
          const nextCost = session.awaiting.cost;
          void confirmAction({
            title: t('费用变化确认'),
            message: t('上游计费已更新为 {0} Anlas，是否继续生成该分镜格？', [nextCost]),
            confirmLabel: t('继续生成'),
            tone: 'danger',
          }).then(ok => {
            if (ok) void approveGenerationSeries(session, nextCost);
            else stopGenerationSeriesSession(session);
          });
        }
      });

      const result = await settle;
      unsubApproval();
      const saved = session.lastSavedItem;
      const bounds = getPanelBoundingBox(panel.points, draft.width, draft.height);
      if (result.success && saved?.imageUrl) {
        handleUpdatePanel(panelId, current => ({
          ...current,
          image: {
            url: saved.imageUrl,
            historyId: saved.id,
            width: saved.params?.width || compiled.params.width || bounds.width,
            height: saved.params?.height || compiled.params.height || bounds.height,
            offsetX: 0,
            offsetY: 0,
            scale: 1,
          },
        }), true);
        notify(t('「{0}」生图完成并已填入分镜框', [panel.name]));
      } else if (result.outcome !== 'cancelled') {
        notify(result.error || t('单格生成失败'), 'error');
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('单格生成失败'), 'error');
    } finally {
      activeSessionRef.current = null;
      setGeneratingPanelId(null);
    }
  }, [assetLookup, confirmAction, draft, forceEmptySeed, generatingPanelId, generationStreamPreview, handleUpdatePanel, notify, novelaiSubscription]);

  // 一键依次生成本页所有（或尚未出图的）手动分镜格
  const handleGenerateAllPanels = useCallback(async () => {
    if (generatingPanelId || generatingAiPage || inpaintingAiPage || batchGeneratingManual) {
      notify(t('当前已有生图任务正在运行，请等待完成'), 'error');
      return;
    }
    if (!draft.panels.length) return;
    const emptyPanels = draft.panels.filter(p => !p.image?.url);
    const targetPanels = emptyPanels.length > 0 ? emptyPanels : draft.panels;
    if (emptyPanels.length === 0) {
      const ok = await confirmAction({
        title: t('重新生成本页全部 {0} 个分镜格？', [draft.panels.length]),
        message: t('当前所有分镜格都已有图片，确认后将依次重新生成全部画格（可随时点击停止，已生成结果会保留）。'),
        confirmLabel: t('全部重画'),
      });
      if (!ok) return;
    }

    const compiledList = targetPanels.map(panel => ({
      panel,
      compiled: buildComicPanelGenerationInput(draft, panel, { assetLookup }),
    }));
    const exceeded = compiledList.find(item => item.compiled.guard.level === 'hard-exceeded');
    if (exceeded) {
      notify(t('「{0}」定位点超过 24 个上限，请先精简后再批量生成', [exceeded.panel.name]), 'error');
      return;
    }
    const playable = compiledList.filter(item => item.compiled.prompt.trim() || (item.compiled.params.characters?.length ?? 0) > 0);
    if (!playable.length) {
      notify(t('请先填写全页画风或各格画面描述后再生成'), 'error');
      return;
    }

    let submitKey = readActiveApiKey();
    const firstParams = playable[0].compiled.params;
    const opusBaseCost = estimateV45GenerationCost(firstParams, true, false);
    const poolCheck = await prepareGenerationWithPool({
      model: firstParams.model,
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
      : await usageForCostEstimate(novelaiSubscription.info?.usage, () => novelaiSubscription.refresh(), firstParams.model);

    const costs = playable.map(item => (
      perUseChannel ? 0 : estimateV45GenerationCost(item.compiled.params, opusTier >= 3, exhausted)
    ));
    const totalCost = costs.reduce((acc, c) => acc + c, 0);
    if (totalCost > 0) {
      const approved = await confirmAction({
        rememberKey: 'comic.batch-panels-paid',
        rememberScope: { cost: totalCost, model: firstParams.model, count: playable.length },
        title: t('确认消耗 Anlas 批量生成整页分镜'),
        message: t('本次将依次生成 {0} 个分镜格，合计预计消耗 {1}。确认后开始生成。', [
          playable.length,
          formatGenerationCostLabel(totalCost, firstParams.model),
        ]),
        confirmLabel: t('消耗 {0} 点生成', [totalCost]),
        tone: 'danger',
      });
      if (!approved) return;
    }

    aiCancelRequestedRef.current = false;
    setBatchGeneratingManual(true);
    let doneCount = 0;

    try {
      for (let i = 0; i < playable.length; i++) {
        if (aiCancelRequestedRef.current) break;
        const { panel, compiled } = playable[i];
        const cost = costs[i];
        setGeneratingPanelId(panel.id);
        setSelection({ kind: 'panel', id: panel.id });
        setBatchProgressText(t('批量生成 {0}/{1} · {2}', [i + 1, playable.length, panel.name]));

        const descriptor = await buildGenerationJobDescriptor({
          operation: 'text-to-image',
          prompt: compiled.prompt,
          negative: compiled.negative,
          params: compiled.params,
          approvedCost: cost,
          stream: generationStreamPreview,
          forceEmptySeed,
          apiKey: submitKey,
          estimatedCost: cost,
          history: {
            basePrompt: draft.globalBasePrompt,
            subjectPrompt: panel.prompt,
            sourceChainId: draft.styleChainId || 'comic',
            sourceChainName: `漫画 · ${draft.title || '未命名漫画页'} · ${panel.name}`,
            sourceChainType: 'comic',
          },
        });

        const { session, settle } = beginGenerationSeries({
          scope: COMIC_GEN_SCOPE,
          key: submitKey,
          count: 1,
          agent: false,
          descriptor,
        });
        activeSessionRef.current = session;

        const unsubApproval = subscribeGenerationSeries(() => {
          if (session.state === 'awaiting_confirmation' && session.awaiting) {
            const nextCost = session.awaiting.cost;
            void confirmAction({
              title: t('费用变化确认'),
              message: t('上游计费已更新为 {0} Anlas，是否继续生成「{1}」？', [nextCost, panel.name]),
              confirmLabel: t('继续生成'),
              tone: 'danger',
            }).then(ok => {
              if (ok) void approveGenerationSeries(session, nextCost);
              else {
                aiCancelRequestedRef.current = true;
                stopGenerationSeriesSession(session);
              }
            });
          }
        });

        const result = await settle;
        unsubApproval();
        activeSessionRef.current = null;
        const saved = session.lastSavedItem;

        if (result.success && saved?.imageUrl) {
          const bounds = getPanelBoundingBox(panel.points, draft.width, draft.height);
          handleUpdatePanel(panel.id, current => ({
            ...current,
            image: {
              url: saved.imageUrl,
              historyId: saved.id,
              width: saved.params?.width || compiled.params.width || bounds.width,
              height: saved.params?.height || compiled.params.height || bounds.height,
              offsetX: 0,
              offsetY: 0,
              scale: 1,
            },
          }), true);
          doneCount += 1;
        } else if (result.outcome === 'cancelled' || aiCancelRequestedRef.current) {
          break;
        } else {
          notify(t('「{0}」生成失败：{1}', [panel.name, result.error || '未知错误']), 'error');
        }
      }

      if (doneCount > 0) {
        notify(aiCancelRequestedRef.current
          ? t('已停止批量生成，已完成 {0}/{1} 格', [doneCount, playable.length])
          : t('整页分镜生成完成（共 {0} 格）', [doneCount]));
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('批量生成分镜失败'), 'error');
    } finally {
      activeSessionRef.current = null;
      setGeneratingPanelId(null);
      setBatchGeneratingManual(false);
      setBatchProgressText('');
    }
  }, [
    assetLookup,
    batchGeneratingManual,
    confirmAction,
    draft,
    forceEmptySeed,
    generatingAiPage,
    generatingPanelId,
    generationStreamPreview,
    handleUpdatePanel,
    inpaintingAiPage,
    notify,
    novelaiSubscription,
  ]);

  const handleCancelGeneration = useCallback(() => {
    aiCancelRequestedRef.current = true;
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
      const saveOpts: ComicBookSaveOptions = options || (
        changedBook.id === activeBookIdRef.current && typeof syncedRevisionRef.current === 'number'
          ? { expectedRevision: syncedRevisionRef.current }
          : {}
      );
      void comicBookshelfService.saveBook(changedBook, saveOpts).then(res => {
        if (res.syncedToServer) {
          setBookshelfSynced(true);
          if (changedBook.id === activeBookIdRef.current) {
            syncedRevisionRef.current = typeof res.book.revision === 'number' ? res.book.revision : syncedRevisionRef.current;
            hasUnsavedEditsRef.current = false;
            if (bookConflictRef.current?.bookId === changedBook.id) setBookConflict(null);
          }
          setBooks(prev => {
            const exists = prev.some(b => b.id === res.book.id);
            return exists ? prev.map(b => (b.id === res.book.id ? res.book : b)) : [res.book, ...prev];
          });
          return;
        }
        if (res.conflict?.code === 'revision_conflict' && changedBook.id === activeBookIdRef.current) {
          setBookConflict({ ...res.conflict, bookId: changedBook.id });
          return;
        }
        if (res.error) notify(res.error, 'error');
      });
    }
  }, [notify]);

  const switchToPage = useCallback((
    bookId: string,
    page: ComicPageDraft,
    options?: { persistLeaving?: 'server' | 'memory' | 'none' },
  ) => {
    const leaving = draftRef.current;
    if (bookId === activeBookIdRef.current && page.id === leaving.id) return;
    const persistLeaving = options?.persistLeaving ?? 'server';
    const source = booksRef.current.find(book => book.id === activeBookIdRef.current);
    const stored = source?.pages.find(item => item.id === leaving.id);
    if (source && stored && stored !== leaving) {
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
    setBubbleCandidates(null);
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
    setDraft(page);
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoStack([]);
    setRedoStack([]);
    setInpaintDraft(null);
    setSelection(null);
    writeActiveBookPointer(bookId, page.id);
    fitCanvasToViewport(page.width, page.height);
  }, [fitCanvasToViewport, persistBooks]);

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
        setSelection(null);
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
        setSelection(null);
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
    if (targetBook && targetPage) switchToPage(targetBook.id, targetPage);
  }, [switchToPage]);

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
    const nextBooks = booksRef.current.filter(b => b.id !== bookId);
    persistBooks(nextBooks);
    void comicBookshelfService.deleteBook(bookId);
    if (activeBookId === bookId && nextBooks[0]?.pages[0]) {
      switchToPage(nextBooks[0].id, nextBooks[0].pages[0]);
    }
    notify(t('已删除作品「{0}」', [target.title]));
  }, [activeBookId, confirmAction, notify, persistBooks, switchToPage]);

  const handleAddPageToBook = useCallback((bookId: string, options?: ComicNewPageOptions) => {
    const target = booksRef.current.find(b => b.id === bookId);
    if (!target) return;
    const refPage = target.pages[target.pages.length - 1] || draft;
    const bookSpec = extractComicBookSpec(target, refPage, comicPrefs);
    const created = createComicDraftFromSpec(bookSpec, {
      title: `第 ${target.pages.length + 1} 页`,
      layout: options?.layout || 'classic-4-121',
      paperPresetIdOverride: options?.paperPresetId,
    });
    // 继承当前话的风格串、V5 模型、创作模式、色彩策略、出场角色 DNA、格缝风格、锁框模式、统一光照与可选锁定 Seed，实现跨页连载不换脸
    created.creationMode = refPage.creationMode;
    created.colorMode = refPage.colorMode;
    created.dialogueMode = refPage.dialogueMode;
    created.v5Model = refPage.v5Model;
    created.styleChainId = refPage.styleChainId;
    created.globalBasePrompt = refPage.globalBasePrompt;
    created.globalNegativePrompt = refPage.globalNegativePrompt;
    if (refPage.characterReferences) created.characterReferences = structuredClone(refPage.characterReferences);
    if (refPage.vibes) created.vibes = structuredClone(refPage.vibes);
    if (refPage.seed !== undefined) created.seed = refPage.seed;
    created.aiPage = {
      ...created.aiPage,
      castCharacterIds: [...(refPage.aiPage.castCharacterIds || [])],
      gutterStyle: refPage.aiPage.gutterStyle || 'white',
      layoutLockMode: refPage.aiPage.layoutLockMode === 'txt2img' ? 'txt2img' : 'infill',
      autoTrimFrames: refPage.aiPage.autoTrimFrames !== false,
      carveBubbleHoles: refPage.aiPage.carveBubbleHoles ?? true,
      ...(refPage.aiPage.sceneAtmosphere ? { sceneAtmosphere: refPage.aiPage.sceneAtmosphere } : {}),
    };
    let updated: ComicBook | undefined;
    const nextBooks = booksRef.current.map(b => {
      if (b.id !== bookId) return b;
      const nextPages = syncDefaultComicPageTitles([...b.pages, created]);
      updated = { ...b, pages: nextPages, updatedAt: Date.now() };
      return updated;
    });
    if (updated) persistBooks(nextBooks, updated);
    switchToPage(bookId, created);
    notify(t('已新增「{0}」（自动沿用当前话画风）', [created.title]));
  }, [comicPrefs, draft, notify, persistBooks, switchToPage]);

  const handleConfirmInsertPages = useCallback((
    entries: ComicInsertedPageEntry[],
    position: ComicInsertPosition,
  ) => {
    const bookId = insertPageBookId || activeBookId;
    const target = booksRef.current.find(b => b.id === bookId);
    if (!target || entries.length === 0) return;
    const refPage = target.pages.find(p => p.id === draft.id) || target.pages[target.pages.length - 1] || draft;
    const createdPages = entries.map(entry => createInsertedComicPageDraft(refPage, {
      title: entry.title,
      imageUrl: entry.imageUrl,
      width: entry.width,
      height: entry.height,
      background: entry.background,
    }));
    const nextPages = syncDefaultComicPageTitles(insertPagesIntoList(target.pages, createdPages, position, draft.id));
    let updated: ComicBook | undefined;
    const nextBooks = booksRef.current.map(b => {
      if (b.id !== bookId) return b;
      updated = { ...b, pages: nextPages, updatedAt: Date.now() };
      return updated;
    });
    if (updated) persistBooks(nextBooks, updated);
    setBookshelfOpen(false);
    switchToPage(bookId, createdPages[0]);
    notify(createdPages.length === 1
      ? t('已导入插入页「{0}」（已统一为 {1}×{2}）', [createdPages[0].title, refPage.width, refPage.height])
      : t('已导入 {0} 张插入页（已统一为 {1}×{2}）', [createdPages.length, refPage.width, refPage.height]));
  }, [activeBookId, draft, insertPageBookId, notify, persistBooks, switchToPage]);

  const handleDuplicatePageInBook = useCallback((bookId: string, pageId: string) => {
    const target = booksRef.current.find(b => b.id === bookId);
    const source = target?.pages.find(p => p.id === pageId);
    if (!target || !source) return;
    const clone: ComicPageDraft = {
      ...structuredClone(source),
      id: createUuid(),
      title: `${source.title || '漫画页'} 副本`,
      updatedAt: Date.now(),
    };
    const idx = target.pages.findIndex(p => p.id === pageId);
    const rawNextPages = [...target.pages];
    rawNextPages.splice(idx + 1, 0, clone);
    const nextPages = syncDefaultComicPageTitles(rawNextPages);
    let updated: ComicBook | undefined;
    const nextBooks = booksRef.current.map(b => {
      if (b.id !== bookId) return b;
      updated = { ...b, pages: nextPages, updatedAt: Date.now() };
      return updated;
    });
    if (updated) persistBooks(nextBooks, updated);
    switchToPage(bookId, clone);
    notify(t('已复制漫画页'));
  }, [notify, persistBooks, switchToPage]);

  const handleDeletePageInBook = useCallback(async (bookId: string, pageId: string) => {
    const target = booksRef.current.find(b => b.id === bookId);
    if (!target || target.pages.length <= 1) return;
    const page = target.pages.find(p => p.id === pageId);
    const ok = await confirmAction({
      title: t('删除「{0}」？', [page?.title || '该漫画页']),
      message: t('删除后该页排版将从本话移除（生成历史原图不受影响）。'),
      confirmLabel: t('删除页'),
      tone: 'danger',
    });
    if (!ok) return;
    const nextPages = syncDefaultComicPageTitles(target.pages.filter(p => p.id !== pageId));
    let updated: ComicBook | undefined;
    const nextBooks = booksRef.current.map(b => {
      if (b.id !== bookId) return b;
      updated = { ...b, pages: nextPages, updatedAt: Date.now() };
      return updated;
    });
    if (updated) persistBooks(nextBooks, updated);
    if (draft.id === pageId && nextPages[0]) {
      switchToPage(bookId, nextPages[0]);
    } else {
      syncActiveDraftTitle(nextPages);
    }
  }, [confirmAction, draft.id, persistBooks, switchToPage, syncActiveDraftTitle]);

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

  const handleChangeCreationMode = useCallback((creationMode: ComicPageDraft['creationMode']) => {
    applyDraftChange(cur => ({ ...cur, creationMode }), true);
    setInspectorTab(current => (current === 'style' ? current : 'panel'));
    setInpaintDraft(null);
    setSelection(null);
  }, [applyDraftChange]);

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
  const VALID_ANCHOR_KINDS = new Set<ComicAnchorKind>(['character', 'scene', 'bubble', 'inset']);
  const VALID_BUBBLE_SHAPE_IDS = new Set<string>(COMIC_BUBBLE_SHAPES.map(item => item.id));
  const resolveTargetManualPanel = (currentDraft: ComicPageDraft, currentSelection: ComicSelection, panelId?: unknown) => {
    if (typeof panelId === 'string' && panelId.trim()) {
      return currentDraft.panels.find(panel => panel.id === panelId.trim()) || null;
    }
    if (currentSelection?.kind === 'panel') return currentDraft.panels.find(panel => panel.id === currentSelection.id) || currentDraft.panels[0] || null;
    if (currentSelection?.kind === 'panel-anchor') return currentDraft.panels.find(panel => panel.id === currentSelection.panelId) || currentDraft.panels[0] || null;
    return currentDraft.panels[0] || null;
  };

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
    description: '读取当前页、分格和可编辑图层。detect=true 可识别成图空白气泡。',
    readOnly: true,
    scope: () => comicAgentScopeRef.current,
    parameters: { detect: 'boolean', templates: 'true 返回内置与自定义模板 ID、名称和格数', panelId: '指定手动格可读其正负提示词' },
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
        ...customTemplates.map(({ id, label, panels }) => ({ id, label, panelCount: panels.length })),
      ] : undefined;
      const candidates = args.detect === true && draft.aiPage.generatedPageImage
        ? prepareBubbleCandidates(
          await detectWhiteBubblesFromImageUrl(draft.aiPage.generatedPageImage.url, { colorMode: draft.colorMode }),
          draft.aiPage.anchors,
          draft.bubbles,
        )
        : [];
      return {
        bookId: activeBookId,
        pageNumber: activePageIndex >= 0 ? activePageIndex + 1 : null,
        pageCount: activeBook?.pages.length,
        pageId: draft.id,
        width: draft.width,
        height: draft.height,
        generation: agentRun.current,
        creationMode: draft.creationMode,
        selection,
        inspectorTab,
        commands,
        ...(templates ? { templates } : {}),
        hasGeneratedImage: Boolean(draft.aiPage.generatedPageImage),
        story: boundText(draft.aiPage.storyPrompt, 1000),
        guidePanels: draft.aiPage.guidePanels.map(gp => ({
          ...gp,
          summary: boundText(gp.summary, 300),
          visualNote: boundText(gp.visualNote, 300),
        })),
        anchors: draft.aiPage.anchors.map(anchor => ({
          ...anchor,
          prompt: boundText(anchor.prompt, 400),
          negativePrompt: boundText(anchor.negativePrompt, 200),
          ...(anchor.bubbleText !== undefined ? { bubbleText: boundText(anchor.bubbleText, 300) } : {}),
        })),
        panels: draft.panels.map(({ id, name, points, prompt, negativePrompt }) => ({
          id,
          name,
          points,
          ...(id === args.panelId ? { prompt: boundText(prompt, 1000), negativePrompt: boundText(negativePrompt, 500) } : {}),
        })),
        bubbles: draft.bubbles.map(bubble => {
          const { customImageUrl, ...item } = bubble;
          return {
            ...item,
            text: boundText(item.text, 500),
            ...(item.aiPromptTags !== undefined ? { aiPromptTags: boundText(item.aiPromptTags, 300) } : {}),
            ...(item.aiDescription !== undefined ? { aiDescription: boundText(item.aiDescription, 300) } : {}),
            hasCustomImage: Boolean(customImageUrl),
            layoutBlocked: bubbleLayoutBlocker(draft, bubble),
          };
        }),
        texts: draft.texts.map(text => ({ ...text, text: boundText(text.text, 500) })),
        candidates,
      };
    },
  });

  useAgentCommand({
    name: 'plan_comic_storyboard',
    label: 'AI 编排分镜与定位点',
    description: '用漫画分镜配置编排当前页。只写草稿，不生图。',
    scope: () => comicAgentScopeRef.current,
    parameters: {
      pageId: '可选，指定目标页',
      storyPrompt: '剧情，默认当前页已有剧情',
      templateId: '可选，按指定整页模板编排',
      targetPanelCount: '自由编排的目标格数 2 至 8',
      preserveLayout: '保留现有分镜格',
    },
    execute: (args, signal) => handlePlanAiStoryboard(args, signal),
  });

  useAgentCommand({
    name: 'edit_comic_panel',
    label: '切换分镜与提示词框',
    description: '打开指定模式和画格的编辑框。可只切换，或同时填写该格的提示词。',
    scope: () => comicAgentScopeRef.current,
    parameters: {
      pageId: '当前页 ID',
      mode: 'manual 或 ai-page',
      panelId: '从 panels 或 guidePanels 取 ID；省略时打开首格',
      prompt: '手动格正面词',
      negativePrompt: '手动格负面词',
      summary: 'AI 分镜格剧情',
      visualNote: 'AI 分镜格英文画面描述',
    },
    execute: args => {
      if (args.pageId !== draft.id) throw new Error('当前页与目标页不同，请先用 switch_comic_page 切换到目标页');
      const mode = args.mode;
      if (mode !== 'manual' && mode !== 'ai-page') throw new Error('请选择漫画创作模式');
      const panels = mode === 'manual' ? draft.panels : draft.aiPage.guidePanels;
      const panel = args.panelId === undefined ? panels[0] : panels.find(item => item.id === args.panelId);
      if (!panel && args.panelId !== undefined) throw new Error('画格已变化，请重新读取');
      const patch: Record<string, string> = {};
      for (const key of ['prompt', 'negativePrompt', 'summary', 'visualNote']) {
        const value = args[key];
        if (value === undefined) continue;
        if (!args.panelId || !panel || typeof value !== 'string' || (mode === 'manual') !== ['prompt', 'negativePrompt'].includes(key)) {
          throw new Error('填写提示词需指定对应模式的画格 ID 和文本字段');
        }
        patch[key] = value;
      }
      flushSync(() => {
        if (mode !== draft.creationMode) handleChangeCreationMode(mode);
        if (panel && Object.keys(patch).length) {
          if (mode === 'manual') {
            const typed: Partial<ComicPanel> = {
              ...(patch.prompt !== undefined ? { prompt: patch.prompt } : {}),
              ...(patch.negativePrompt !== undefined ? { negativePrompt: patch.negativePrompt } : {}),
            };
            handleUpdatePanel(panel.id, current => ({ ...current, ...typed }));
          } else {
            const typed: Partial<ComicAiGuidePanel> = {
              ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
              ...(patch.visualNote !== undefined ? { visualNote: patch.visualNote } : {}),
            };
            handleUpdateAiPage(current => ({
              ...current,
              guidePanels: current.guidePanels.map(item => (item.id === panel.id ? { ...item, ...typed } : item)),
            }), true);
          }
        }
        setSelection(panel ? { kind: mode === 'manual' ? 'panel' : 'guide-panel', id: panel.id } : null);
        setInspectorTab('panel');
        setInspectorOpen(true);
      });
      return { pageId: draft.id, mode: draftRef.current.creationMode, panelId: panel?.id, updated: Object.keys(patch) };
    },
  });

  useAgentCommand({
    name: 'apply_comic_layout',
    label: '漫画嵌字',
    description: '批量新增或按 ID 调整气泡、文字及气泡样式，一次撤销。对白直接写入气泡 text。',
    parameters: layoutParameters,
    scope: () => comicAgentScopeRef.current,
    execute: args => ({ pageId: args.pageId, ids: commitAgentLayout(args) }),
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
    execute: args => ({ pageId: args.pageId, ids: commitAgentLayout(bubbleStyleLayout(args) as Record<string, unknown>) }),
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
      await ensureComicFontsReady(draft.bubbles.map(bubble => bubble.fontFamily));
      signal?.throwIfAborted();
      if (!comicAgentScopeRef.current || draftRef.current !== draft) throw new Error('排版期间草稿已变化，请重新读取漫画页');
      const plan = planComicBubbles(draft, args, document.createElement('canvas').getContext('2d'), signal);
      signal?.throwIfAborted();
      const ids = commitAgentLayout(plan as Record<string, unknown>, draft);
      return { ...plan, ids, avoidance: plan.avoidCount ? '已避开指定区域' : '仅几何避让，未标注人脸区域' };
    },
  });

  useAgentCommand({
    name: 'generate_and_letter_comic',
    label: '生成漫画并嵌字',
    description: '在已编排的 AI 漫画页发起一次整页生成，成功后自动应用指定嵌字。读取 read_comic_page.generation 检查结果，禁止重复提交。',
    parameters: { ...layoutParameters, requestId: '本次生成的唯一请求 ID，重试时沿用' },
    scope: () => comicAgentScopeRef.current,
    execute: args => {
      if (typeof args.requestId !== 'string' || !args.requestId.trim()) throw new Error('缺少生成请求 ID');
      const rawPermission = args.agentPermissionMode;
      if (rawPermission === 'read_only') throw new Error('当前为只读权限，不能生成或写入漫画');
      const agentMode: ComicGenerationAgentMode | undefined = rawPermission === 'standard' || rawPermission === 'full'
        ? rawPermission
        : undefined;
      const existing = agentRun.current;
      if (
        existing?.requestId === args.requestId
        && existing.pageId === args.pageId
        && (existing.state === 'running' || existing.state === 'succeeded')
      ) {
        return { ...existing };
      }
      if (agentRun.current?.state === 'running' || generatingAiPage || inpaintingAiPage || generatingPanelId) {
        throw new Error('漫画正在生成');
      }
      if (draft.creationMode !== 'ai-page') throw new Error('请切换到 AI 整页漫画');
      applyComicLayout(draft, args, preferredMangaFontId);
      const run: ComicAgentRun = { pageId: draft.id, requestId: args.requestId, state: 'running' };
      agentRun.current = run;
      void handleGenerateAiPage(undefined, agentMode).then(done => {
        if (!done) throw new Error('未完成生成，请查看工坊提示；未执行嵌字');
        if (!comicAgentScopeRef.current || draftRef.current.id !== run.pageId) throw new Error('生成后漫画页已切换，未执行嵌字');
        if (draftRef.current.bubbles !== draft.bubbles || draftRef.current.texts !== draft.texts) {
          throw new Error('生成期间文字图层已变化，请读取后重新排版');
        }
        run.ids = commitAgentLayout(args);
        run.state = 'succeeded';
      }).catch(error => {
        run.state = 'stopped';
        run.error = error instanceof Error ? error.message : String(error);
      });
      return { ...run };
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
      const hideLettering = args.hideLettering === true;
      const preview = hideLettering ? { ...draft, bubbles: [], texts: [] } : draft;
      const bitmap = await createImageBitmap(await renderComicPageToBlob(preview));
      try {
        if (draftRef.current !== draft || !comicAgentScopeRef.current) throw new Error('漫画页已变化，请重新观察');
        const ratio = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
        canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('无法读取漫画画布');
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        return {
          label: draft.title,
          canvas: { pageId: draft.id, width: draft.width, height: draft.height, hideLettering },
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
        if (generatingPanelId || generatingAiPage || batchGeneratingManual || inpaintingAiPage || detectingBubbles || storyboardBusy.current || agentRun.current?.state === 'running') {
          throw new Error('当前页任务进行中，请在完成后切页');
        }
        const readOnlyCall = args.agentPermissionMode === 'read_only';
        flushSync(() => switchToPage(book.id, page, { persistLeaving: readOnlyCall ? 'memory' : 'server' }));
      }
      setBubbleCandidates(null);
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
      const castCharacters = currentDraft.aiPage.castCharacterIds
        .map(id => {
          const custom = currentChains.find(c => c.id === id);
          if (custom) {
            const prompt = [custom.basePrompt, custom.variableValues?.subject].filter(Boolean).join(', ');
            return { id, name: custom.name, promptSummary: summarizeText(prompt, 100) };
          }
          const db = parseDanbooruCastId(id);
          if (db) {
            return { id, name: db.label, promptSummary: summarizeText(db.prompt, 100) };
          }
          return null;
        })
        .filter((item): item is { id: string; name: string; promptSummary: string } => Boolean(item));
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
      const guidePanels = currentDraft.aiPage.guidePanels.map((gp, index) => ({
        index: index + 1,
        id: gp.id,
        label: gp.label,
        box: {
          x: roundCoord3(gp.x),
          y: roundCoord3(gp.y),
          width: roundCoord3(gp.width),
          height: roundCoord3(gp.height),
        },
        summary: summarizeText(gp.summary),
        visualNote: summarizeText(gp.visualNote),
      }));
      const anchorCount = currentDraft.creationMode === 'ai-page'
        ? currentDraft.aiPage.anchors.length
        : currentDraft.panels.reduce((sum, panel) => sum + panel.anchors.length, 0);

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
        canvas: {
          width: currentDraft.width,
          height: currentDraft.height,
          gutterPx: currentDraft.gutterPx,
          paperPresetId: currentDraft.paperPresetId,
          colorMode: currentDraft.colorMode,
          dialogueMode: currentDraft.dialogueMode,
        },
        creationMode: currentDraft.creationMode,
        panels: { count: panels.length, items: panels },
        guidePanels: { count: guidePanels.length, items: guidePanels },
        anchorCount,
        bubbleCount: currentDraft.bubbles.length,
        storyPrompt: summarizeText(currentDraft.aiPage.storyPrompt, 240),
        layoutHint: currentDraft.aiPage.layoutHint || '',
        castCharacters,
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
    description: '按 templateId 直接将内置或自定义分镜模板套用到当前漫画页（写入撤销栈，跳过确认弹窗）。',
    parameters: {
      type: 'object',
      properties: {
        pageId: { type: 'string', description: '可选当前页 id；省略时使用当前页' },
        mode: { type: 'string', enum: ['manual', 'ai-page'], description: '可选创作模式；省略时使用当前模式' },
        templateId: { type: 'string', description: '分镜模板 id（可先调用 list_comic_templates 查询）' },
        custom: { type: 'boolean', description: '可选指定是否自定义模板；省略时自动在内置与自定义模板中匹配' },
        scope: { type: 'string', enum: ['full', 'top', 'bottom', 'left', 'right'], description: '套用区域，默认 full' },
      },
      required: ['templateId'],
    },
    scope: () => comicAgentScopeRef.current,
    execute: (args) => {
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
      if (args.mode !== undefined && args.mode !== currentDraft.creationMode) {
        throw new Error('漫画创作模式已变化，请重新读取');
      }
      const builtinMatch = args.custom === true
        ? undefined
        : COMIC_LAYOUT_TEMPLATES.find(item => item.id === templateId);
      const customMatch = args.custom === false
        ? undefined
        : latestCustomTemplatesRef.current.find(item => item.id === templateId);
      const beforeIds = new Set(
        currentDraft.creationMode === 'manual'
          ? currentDraft.panels.map(item => item.id)
          : currentDraft.aiPage.guidePanels.map(item => item.id),
      );
      const freshPanelIds = (nextDraft: ComicPageDraft) => {
        const list = nextDraft.creationMode === 'manual' ? nextDraft.panels : nextDraft.aiPage.guidePanels;
        return list.filter(item => !beforeIds.has(item.id)).map(item => item.id);
      };

      if (builtinMatch) {
        let nextDraft: ComicPageDraft | undefined;
        flushSync(() => applyDraftChange(current => {
          nextDraft = syncComicLayerStack(applyBuiltinTemplateToDraft(current, builtinMatch.id, scope));
          return nextDraft;
        }, true));
        if (!nextDraft) throw new Error('套用分镜模板失败，请重新读取');
        latestComicDraftRef.current = nextDraft;
        if (currentDraft.creationMode === 'manual') {
          latestComicSelectionRef.current = null;
          setSelection(null);
        } else {
          notify(t('已套用「{0}」为 AI 整页构图引导区', [builtinMatch.label]));
        }
        return {
          ok: true,
          templateId: builtinMatch.id,
          label: builtinMatch.label,
          custom: false,
          scope,
          mode: nextDraft.creationMode,
          panelCount: nextDraft.panels.length,
          guidePanelCount: nextDraft.aiPage.guidePanels.length,
          pageId: nextDraft.id,
          panelIds: freshPanelIds(nextDraft),
        };
      }
      if (customMatch) {
        let nextDraft: ComicPageDraft | undefined;
        flushSync(() => applyDraftChange(current => {
          nextDraft = syncComicLayerStack(applyCustomTemplateToDraft(current, customMatch, scope));
          return nextDraft;
        }, true));
        if (!nextDraft) throw new Error('套用分镜模板失败，请重新读取');
        latestComicDraftRef.current = nextDraft;
        if (currentDraft.creationMode === 'manual') {
          latestComicSelectionRef.current = null;
          setSelection(null);
        } else {
          notify(t('已套用自定义模板「{0}」为 AI 参考分镜格', [customMatch.label]));
        }
        return {
          ok: true,
          templateId: customMatch.id,
          label: customMatch.label,
          custom: true,
          scope,
          mode: nextDraft.creationMode,
          panelCount: nextDraft.panels.length,
          guidePanelCount: nextDraft.aiPage.guidePanels.length,
          pageId: nextDraft.id,
          panelIds: freshPanelIds(nextDraft),
        };
      }
      throw new Error(`未找到分镜模板「${templateId}」，请先调用 list_comic_templates 获取有效 templateId`);
    },
  });

  useAgentCommand({
    name: 'apply_comic_storyboard',
    label: '应用 AI 漫画分镜编排',
    description: '将 plan_storyboard 返回的编排结果（标题、layoutHint、分镜格、定位点、可选气泡）直接落到当前漫画页并记入撤销栈。',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '可选页面标题' },
        summary: { type: 'string', description: '可选本页剧情摘要（未传 pagePrompt/storyPrompt 时写入 storyPrompt）' },
        layoutHint: { type: 'string', description: '可选英文版式骨架提示词' },
        pagePrompt: { type: 'string', description: '可选本页剧情/总提示词' },
        storyPrompt: { type: 'string', description: '可选本页剧情描述' },
        guidePanels: { type: 'array', description: '构图分镜格列表' },
        anchors: { type: 'array', description: '定位点列表' },
        bubbles: { type: 'array', description: '可选矢量对白气泡列表' },
        replaceExisting: { type: 'boolean', description: '是否替换现有分镜格/定位点/气泡，默认 true' },
      },
    },
    scope: () => comicAgentScopeRef.current,
    execute: (args) => {
      const currentDraft = latestComicDraftRef.current;
      const replaceExisting = args.replaceExisting !== false;
      const clampRange = (value: unknown, min: number, max: number, fallback: number) => {
        const num = Number(value);
        if (!Number.isFinite(num)) return fallback;
        return Math.round(Math.min(max, Math.max(min, num)) * 1000) / 1000;
      };
      const nonEmptyText = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

      const rawGuides = Array.isArray(args.guidePanels) ? args.guidePanels : undefined;
      const parsedGuides: ComicAiGuidePanel[] | undefined = rawGuides
        ? rawGuides
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .slice(0, COMIC_PANEL_SOFT_MAX)
          .map((gp, idx) => {
            const x = clampRange(gp.x, 0.02, 0.90, 0.04);
            const y = clampRange(gp.y, 0.02, 0.90, 0.04);
            const width = clampRange(gp.width, 0.08, Math.max(0.08, 1 - x - 0.02), 0.92);
            const height = clampRange(gp.height, 0.08, Math.max(0.08, 1 - y - 0.02), 0.25);
            const pts = Array.isArray(gp.points)
              ? gp.points
                .map(pt => (pt && typeof pt === 'object' ? { x: Number((pt as Record<string, unknown>).x), y: Number((pt as Record<string, unknown>).y) } : null))
                .filter((pt): pt is ComicPoint => Boolean(pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)))
                .map(pt => ({ x: Math.min(1, Math.max(0, pt.x)), y: Math.min(1, Math.max(0, pt.y)) }))
              : [];
            const meta = gp.meta && typeof gp.meta === 'object' && !Array.isArray(gp.meta)
              ? gp.meta as Record<string, unknown>
              : undefined;
            const customAssetId = nonEmptyText(gp.customAssetId);
            const aiPromptTags = nonEmptyText(gp.aiPromptTags);
            const aiDescription = nonEmptyText(gp.aiDescription);
            return {
              id: nonEmptyText(gp.id) || createUuid(),
              label: nonEmptyText(gp.label) || `第 ${idx + 1} 格`,
              summary: typeof gp.summary === 'string' ? gp.summary.trim() : '',
              visualNote: typeof gp.visualNote === 'string' ? gp.visualNote.trim() : '',
              x,
              y,
              width,
              height,
              ...(pts.length >= 3 ? { points: pts } : {}),
              ...(gp.bleed === true ? { bleed: true } : {}),
              ...(gp.inset === true ? { inset: true } : {}),
              ...(gp.borderless === true ? { borderless: true } : {}),
              ...(gp.speedlines === true ? { speedlines: true } : {}),
              ...(nonEmptyText(gp.fillColor) ? { fillColor: nonEmptyText(gp.fillColor) } : {}),
              ...(customAssetId ? { customAssetId } : {}),
              ...(aiPromptTags ? { aiPromptTags } : {}),
              ...(aiDescription ? { aiDescription } : {}),
              ...(meta ? { meta } : {}),
            };
          })
        : undefined;

      const rawAnchors = Array.isArray(args.anchors) ? args.anchors : undefined;
      const parsedAnchors: ComicAnchor[] | undefined = rawAnchors
        ? rawAnchors
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .slice(0, 40)
          .map((anchor, idx) => {
            const rawKind = typeof anchor.kind === 'string' ? anchor.kind.trim() : '';
            const kind: ComicAnchorKind = VALID_ANCHOR_KINDS.has(rawKind as ComicAnchorKind) ? rawKind as ComicAnchorKind : 'character';
            const rawShape = typeof anchor.bubbleShape === 'string' ? anchor.bubbleShape.trim() : '';
            const bubbleShape: ComicBubbleShape | undefined = VALID_BUBBLE_SHAPE_IDS.has(rawShape)
              ? rawShape as ComicBubbleShape
              : undefined;
            const bubbleText = typeof anchor.bubbleText === 'string' ? anchor.bubbleText.trim() : undefined;
            const customAssetId = nonEmptyText(anchor.customAssetId);
            const aiPromptTags = nonEmptyText(anchor.aiPromptTags);
            const aiDescription = nonEmptyText(anchor.aiDescription);
            const meta = anchor.meta && typeof anchor.meta === 'object' && !Array.isArray(anchor.meta)
              ? anchor.meta as Record<string, unknown>
              : undefined;
            return {
              id: nonEmptyText(anchor.id) || createUuid(),
              kind,
              label: nonEmptyText(anchor.label) || `定位点 ${idx + 1}`,
              prompt: typeof anchor.prompt === 'string' ? anchor.prompt.trim() : '',
              negativePrompt: typeof anchor.negativePrompt === 'string' ? anchor.negativePrompt.trim() : '',
              x: clampRange(anchor.x, 0.04, 0.96, 0.5),
              y: clampRange(anchor.y, 0.04, 0.96, 0.5),
              enabled: anchor.enabled !== false,
              ...(bubbleShape ? { bubbleShape } : {}),
              ...(bubbleText !== undefined ? { bubbleText } : {}),
              ...(customAssetId ? { customAssetId } : {}),
              ...(aiPromptTags ? { aiPromptTags } : {}),
              ...(aiDescription ? { aiDescription } : {}),
              ...(meta ? { meta } : {}),
            };
          })
        : undefined;

      const rawBubbles = Array.isArray(args.bubbles) ? args.bubbles : undefined;
      const parsedBubbles: ComicBubbleItem[] | undefined = rawBubbles
        ? rawBubbles
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .slice(0, 40)
          .map((bubble) => {
            const rawShape = typeof (bubble.shape ?? bubble.bubbleShape) === 'string'
              ? String(bubble.shape ?? bubble.bubbleShape).trim()
              : '';
            const shape: ComicBubbleShape = VALID_BUBBLE_SHAPE_IDS.has(rawShape)
              ? rawShape as ComicBubbleShape
              : defaultBubbleShape;
            const x = clampRange(bubble.x, 0.04, 0.96, 0.5);
            const y = clampRange(bubble.y, 0.04, 0.96, 0.5);
            const width = clampRange(bubble.width, 0.08, 0.9, 0.24);
            const height = clampRange(bubble.height, 0.06, 0.9, 0.12);
            const writingMode: 'horizontal' | 'vertical' = bubble.writingMode === 'horizontal' || bubble.writingMode === 'vertical'
              ? bubble.writingMode
              : defaultBubbleWritingMode;
            const rawFontSize = Number(bubble.fontSize);
            const customAssetId = nonEmptyText(bubble.customAssetId);
            const aiPromptTags = nonEmptyText(bubble.aiPromptTags);
            const meta = bubble.meta && typeof bubble.meta === 'object' && !Array.isArray(bubble.meta)
              ? bubble.meta as Record<string, unknown>
              : undefined;
            return {
              id: nonEmptyText(bubble.id) || createUuid(),
              shape,
              ...(customAssetId ? { customAssetId } : {}),
              ...(aiPromptTags ? { aiPromptTags } : {}),
              ...(meta ? { meta } : {}),
              x,
              y,
              width,
              height,
              hasTail: typeof bubble.hasTail === 'boolean' ? bubble.hasTail : getBubbleShapeMeta(shape).supportsTail,
              tailX: clampRange(bubble.tailX, 0.02, 0.98, Math.min(0.95, x + 0.06)),
              tailY: clampRange(bubble.tailY, 0.02, 0.98, Math.min(0.95, y + 0.09)),
              text: typeof (bubble.text ?? bubble.bubbleText) === 'string'
                ? String(bubble.text ?? bubble.bubbleText).trim()
                : '',
              writingMode,
              fontFamily: nonEmptyText(bubble.fontFamily) || preferredMangaFontId,
              fontSize: Number.isFinite(rawFontSize) ? Math.max(10, Math.min(96, Math.round(rawFontSize))) : 20,
              textColor: nonEmptyText(bubble.textColor) || '#111827',
              fillColor: nonEmptyText(bubble.fillColor) || '#ffffff',
              strokeColor: nonEmptyText(bubble.strokeColor) || '#111827',
              strokeWidth: Number.isFinite(Number(bubble.strokeWidth)) ? Math.max(0, Math.min(12, Number(bubble.strokeWidth))) : 3,
              rotation: Number.isFinite(Number(bubble.rotation)) ? Number(bubble.rotation) : 0,
            };
          })
        : undefined;

      const storyPrompt = nonEmptyText(args.pagePrompt) ?? nonEmptyText(args.storyPrompt) ?? nonEmptyText(args.summary);
      const title = nonEmptyText(args.title);
      const layoutHint = nonEmptyText(args.layoutHint);
      if (!parsedGuides && !parsedAnchors && !parsedBubbles && !storyPrompt && !title && !layoutHint) {
        throw new Error('缺少可应用的分镜编排内容，请提供 guidePanels / anchors / bubbles / layoutHint / pagePrompt 之一');
      }

      const applied = applyStoryboardToDraft(
        currentDraft,
        {
          title,
          layoutHint,
          storyPrompt,
          guidePanels: parsedGuides,
          anchors: parsedAnchors,
          bubbles: parsedBubbles,
        },
        { replaceExisting, switchToAiPage: true },
      );
      const syncedDraft = syncComicLayerStack(applied.nextDraft);
      latestComicDraftRef.current = syncedDraft;
      applyDraftChange(current => applyStoryboardToDraft(
        current,
        {
          title,
          layoutHint,
          storyPrompt,
          guidePanels: parsedGuides,
          anchors: parsedAnchors,
          bubbles: parsedBubbles,
        },
        { replaceExisting, switchToAiPage: true },
      ).nextDraft, true);

      const nextSelection: ComicSelection = applied.nextAnchors[0]
        ? { kind: 'ai-anchor', id: applied.nextAnchors[0].id }
        : applied.nextBubbles[0]
          ? { kind: 'bubble', id: applied.nextBubbles[0].id }
          : latestComicSelectionRef.current;
      if (nextSelection) {
        latestComicSelectionRef.current = nextSelection;
        setSelection(nextSelection);
      }
      setInspectorTab('panel');
      notify(t('已应用分镜编排：{0} 个分镜格、{1} 个定位点{2}', [
        applied.nextGuides.length,
        applied.nextAnchors.length,
        applied.nextBubbles.length ? `、${applied.nextBubbles.length} 个气泡` : '',
      ]));

      return {
        ok: true,
        creationMode: syncedDraft.creationMode,
        title: syncedDraft.title,
        layoutHint: syncedDraft.aiPage.layoutHint,
        guidePanelCount: syncedDraft.aiPage.guidePanels.length,
        anchorCount: syncedDraft.aiPage.anchors.length,
        bubbleCount: syncedDraft.bubbles.length,
        applied: {
          guidePanels: applied.nextGuides.length,
          anchors: applied.nextAnchors.length,
          bubbles: applied.nextBubbles.length,
        },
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
      if (currentDraft.creationMode === 'ai-page') {
        const selectedId = currentSelection?.kind === 'ai-anchor' ? currentSelection.id : currentDraft.aiPage.anchors[0]?.id;
        return {
          creationMode: 'ai-page',
          anchors: currentDraft.aiPage.anchors.map((anchor, index) => ({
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
      }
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
    name: 'add_comic_anchor',
    label: '新增漫画角色或定位点',
    description: '直接向当前漫画页（AI 整页或当前手动分镜格）添加一个角色／场景／气泡定位点并选中，无需点击页面按钮或搜索框。',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['character', 'scene', 'bubble'], description: '定位点类型，默认 character' },
        label: { type: 'string', description: '定位点显示名称，例如角色名' },
        prompt: { type: 'string', description: '该定位点的英文提示词' },
        negativePrompt: { type: 'string', description: '可选负面提示词' },
        x: { type: 'number', description: '归一化横坐标 0.05~0.95' },
        y: { type: 'number', description: '归一化纵坐标 0.05~0.95' },
        bubbleText: { type: 'string', description: '气泡定位台词文本' },
        panelId: { type: 'string', description: '手动模式下可选指定分镜格 id' },
      },
    },
    scope: () => comicAgentScopeRef.current,
    execute: (args) => {
      const currentDraft = latestComicDraftRef.current;
      const currentSelection = latestComicSelectionRef.current;
      const kind = args.kind === 'scene' || args.kind === 'bubble' ? args.kind : 'character';
      const defaultPrefix = kind === 'character' ? '角色' : kind === 'bubble' ? '气泡' : '场景';
      if (currentDraft.creationMode === 'ai-page') {
        const count = currentDraft.aiPage.anchors.length;
        const anchor: ComicAnchor = {
          id: createUuid(),
          kind,
          label: typeof args.label === 'string' && args.label.trim() ? args.label.trim() : `${defaultPrefix} ${count + 1}`,
          prompt: typeof args.prompt === 'string' ? args.prompt : '',
          negativePrompt: typeof args.negativePrompt === 'string' ? args.negativePrompt : '',
          x: clampAnchorCoord(args.x, 0.25 + ((count * 0.23) % 0.55)),
          y: clampAnchorCoord(args.y, 0.25 + ((count * 0.19) % 0.55)),
          enabled: true,
          ...(kind === 'bubble' ? { bubbleText: typeof args.bubbleText === 'string' ? args.bubbleText : '', bubbleShape: 'soft' as ComicBubbleShape, bubbleWritingMode: 'vertical' as const } : {}),
        };
        const nextSelection: ComicSelection = { kind: 'ai-anchor', id: anchor.id };
        latestComicDraftRef.current = { ...currentDraft, aiPage: { ...currentDraft.aiPage, anchors: [...currentDraft.aiPage.anchors, anchor] } };
        latestComicSelectionRef.current = nextSelection;
        handleUpdateAiPage(cur => ({ ...cur, anchors: [...cur.anchors, anchor] }), true);
        setInspectorTab('panel');
        setSelection(nextSelection);
        return { ok: true, creationMode: 'ai-page', index: count + 1, anchor };
      }
      const panel = resolveTargetManualPanel(currentDraft, currentSelection, args.panelId);
      if (!panel) throw new Error('当前没有可添加定位点的分镜格');
      if (panel.anchors.length >= COMIC_ANCHOR_HARD_LIMIT) {
        throw new Error(`当前分镜格已达 ${COMIC_ANCHOR_HARD_LIMIT} 个定位点上限`);
      }
      const count = panel.anchors.length;
      const anchor: ComicAnchor = {
        id: createUuid(),
        kind,
        label: typeof args.label === 'string' && args.label.trim() ? args.label.trim() : `${defaultPrefix} ${count + 1}`,
        prompt: typeof args.prompt === 'string' ? args.prompt : '',
        negativePrompt: typeof args.negativePrompt === 'string' ? args.negativePrompt : '',
        x: clampAnchorCoord(args.x, 0.3 + ((count * 0.2) % 0.45)),
        y: clampAnchorCoord(args.y, 0.3 + ((count * 0.2) % 0.45)),
        enabled: true,
        ...(kind === 'bubble' ? { bubbleText: typeof args.bubbleText === 'string' ? args.bubbleText : '', bubbleShape: 'soft' as ComicBubbleShape, bubbleWritingMode: 'vertical' as const } : {}),
      };
      const nextSelection: ComicSelection = { kind: 'panel-anchor', panelId: panel.id, id: anchor.id };
      latestComicDraftRef.current = {
        ...currentDraft,
        panels: currentDraft.panels.map(item => item.id === panel.id ? { ...item, anchors: [...item.anchors, anchor] } : item),
      };
      latestComicSelectionRef.current = nextSelection;
      handleUpdatePanel(panel.id, cur => ({ ...cur, anchors: [...cur.anchors, anchor] }), true);
      setInspectorTab('panel');
      setSelection(nextSelection);
      return { ok: true, creationMode: 'manual', panelId: panel.id, index: count + 1, anchor };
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
      if (currentDraft.creationMode === 'ai-page') {
        const hit = findAnchor(currentDraft.aiPage.anchors);
        if (!hit) throw new Error('未找到对应的整页定位点，请先调用 list_comic_anchors 核对序号或 id');
        if (args.remove === true) {
          latestComicDraftRef.current = {
            ...currentDraft,
            aiPage: { ...currentDraft.aiPage, anchors: currentDraft.aiPage.anchors.filter(item => item.id !== hit.anchor.id) },
          };
          handleUpdateAiPage(cur => ({ ...cur, anchors: cur.anchors.filter(item => item.id !== hit.anchor.id) }), true);
          return { ok: true, removedId: hit.anchor.id };
        }
        const nextAnchor = patchAnchor(hit.anchor);
        const nextSelection: ComicSelection = { kind: 'ai-anchor', id: nextAnchor.id };
        latestComicDraftRef.current = {
          ...currentDraft,
          aiPage: { ...currentDraft.aiPage, anchors: currentDraft.aiPage.anchors.map(item => item.id === hit.anchor.id ? nextAnchor : item) },
        };
        latestComicSelectionRef.current = nextSelection;
        handleUpdateAiPage(cur => ({ ...cur, anchors: cur.anchors.map(item => item.id === hit.anchor.id ? nextAnchor : item) }), true);
        setInspectorTab('panel');
        setSelection(nextSelection);
        return { ok: true, creationMode: 'ai-page', index: hit.idx + 1, anchor: nextAnchor };
      }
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
      setInspectorTab('panel');
      setSelection(nextSelection);
      return { ok: true, creationMode: 'manual', panelId: panel.id, index: hit.idx + 1, anchor: nextAnchor };
    },
  });

  const toolRailNode = (
    <ComicToolRail
      activeTool={activeTool}
      inspectorOpen={inspectorOpen}
      draft={draft}
      customTemplates={customTemplates}
      templatePrefs={templatePrefs}
      templateScope={templateScope}
      onTemplateScopeChange={setTemplateScope}
      placement={isMobileViewport ? 'dock' : 'toolbar'}
      onSelectTool={tool => {
        if (tool === 'draw-panel') setDrawPanelAsOverlay(false);
        setActiveTool(tool);
      }}
      onOpenInspector={() => setInspectorOpen(open => !open)}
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
          pageStripOpen={pageStripOpen}
          inspectorOpen={inspectorOpen}
          onTogglePageStrip={() => setPageStripOpen(open => !open)}
          onOpenBookshelf={() => setBookshelfOpen(true)}
          onOpenCreateBook={() => setBookSpecModal({ mode: 'create' })}
          onOpenBookSpec={() => setBookSpecModal({ mode: 'edit', bookId: activeBookId })}
          onSelectPage={handleSelectPage}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onToggleInspector={() => setInspectorOpen(open => !open)}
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

        {bookConflict?.bookId === activeBookId && (
          <div
            role="alert"
            aria-live="assertive"
            className="workspace-sub-bar flex flex-none flex-wrap items-center justify-between gap-2 border-b border-amber-300/90 bg-amber-50/95 px-3.5 py-2 text-xs text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/75 dark:text-amber-100"
          >
            <div className="flex min-w-0 items-center gap-2">
              <AlertTriangle className="h-4 w-4 flex-none text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span className="truncate font-semibold">
                {bookConflict.message || t('该作品已在其他标签页或窗口更新')}
              </span>
            </div>
            <div className="flex flex-none flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-appearance="control"
                data-tone="neutral"
                disabled={resolvingConflict}
                onClick={() => void handleResolveConflictLoadLatest()}
                className="rounded-lg border border-amber-400/80 bg-white px-2.5 py-1 text-meta font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-gray-900 dark:text-amber-100 dark:hover:bg-amber-900/50"
              >
                {t('加载最新')}
              </button>
              <button
                type="button"
                data-appearance="control"
                data-tone="neutral"
                disabled={resolvingConflict}
                onClick={() => void handleResolveConflictForceOverwrite()}
                className="rounded-lg bg-amber-600 px-2.5 py-1 text-meta font-semibold text-white transition hover:bg-amber-500 disabled:opacity-50"
              >
                {t('覆盖保存')}
              </button>
              <button
                type="button"
                data-appearance="control"
                data-tone="neutral"
                disabled={resolvingConflict}
                onClick={() => void handleResolveConflictSaveAsCopy()}
                className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-meta font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
              >
                {t('另存为副本')}
              </button>
            </div>
          </div>
        )}
      </WorkspaceChrome>

      {/* 轻量化三栏布局：[左侧作品组漫画缩略图条] | [宽敞画布 + 底部悬浮轻工具条] | [右侧三步顺序操作栏] */}
      <div className="workspace-fixed-pane comic-workspace-body flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        {pageStripOpen && (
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
          onDragOver={e => {
            if (e.dataTransfer?.types?.includes('Files')) {
              e.preventDefault();
            }
          }}
          onDrop={e => {
            const files = Array.from(e.dataTransfer?.files || []).filter(f =>
              f.type.startsWith('image/') || /\.(png|webp|gif|jpe?g|svg)$/i.test(f.name),
            );
            if (files.length === 0) return;
            e.preventDefault();
            void handleImportImageLayer(files);
          }}
          className="@container relative flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <ComicCanvas
            draft={draft}
            aiZonePlan={aiZonePlan}
            inpaintDraft={inpaintDraft}
            bubbleCandidates={bubbleCandidates}
            comparingOriginalAiImage={comparingOriginalAiImage}
            activeTool={activeTool}
            drawPanelAsOverlay={drawPanelAsOverlay}
            constrainToMargins={comicPrefs.constrainToMargins}
            showMarginGuides={comicPrefs.showMarginGuides}
            linkedGutterResize={comicPrefs.linkedGutterResize}
            allowFreeVertexEdit={comicPrefs.allowFreeVertexEdit}
            selection={selection}
            zoom={zoom}
            brushColor={brushColor}
            brushSize={brushSize}
            brushOpacity={brushOpacity}
            generatingPanelId={generatingPanelId}
            generatingAiPage={generatingAiPage}
            generatingAiZoneIndex={generatingAiZoneIndex}
            livePreviewImage={activeSession?.preview?.image || null}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onSelectTool={tool => {
              if (tool === 'draw-panel') setDrawPanelAsOverlay(false);
              setActiveTool(tool);
            }}
            onSelect={handleSelectWithTab}
            onZoomChange={handleManualZoomChange}
            onZoomFit={handleZoomFit}
            onToggleSnap={() => applyDraftChange(cur => ({ ...cur, snapEnabled: !cur.snapEnabled }), true)}
            onUpdatePanel={handleUpdatePanel}
            onBatchUpdatePanels={handleBatchUpdatePanels}
            onBeginPanelDrag={handleBeginPanelDrag}
            onCommitPanelEdit={handleCommitPanelEdit}
            onCommitGuidePanelEdit={handleCommitGuidePanelEdit}
            onTogglePanelOverlay={handleTogglePanelOverlay}
            onTogglePanelBorderless={handleTogglePanelBorderless}
            onBringPanelOrder={handleBringPanelOrder}
            onDuplicatePanel={handleDuplicatePanel}
            onDeletePanel={handleDeletePanel}
            onUploadImageToPanel={(panelId, file) => void handleUploadImageToPanel(panelId, file)}
            onOpenPanelHistoryPicker={panelId => {
              setSelection({ kind: 'panel', id: panelId });
              setInspectorTab('panel');
              setInspectorOpen(true);
              setPanelHistoryRequestToken(v => v + 1);
            }}
            onMoveAiAnchor={handleMoveAiAnchor}
            onUpdateAiAnchor={handleUpdateAiAnchor}
            onDeleteAiAnchor={handleDeleteAiAnchor}
            onConvertAnchorBubbleToVector={handleConvertSingleAnchorBubbleToVector}
            onUpdateGuidePanel={handleUpdateGuidePanel}
            onUpdateGuidePanelPoints={handleUpdateGuidePanelPoints}
            onToggleGuidePanelFlag={handleToggleGuidePanelFlag}
            onDuplicateGuidePanel={handleDuplicateGuidePanel}
            onDeleteGuidePanel={handleDeleteGuidePanel}
            onUpdateBreakoutZone={handleUpdateBreakoutZone}
            onToggleBubbleCandidate={id => setBubbleCandidates(cur => cur ? cur.map(c => c.id === id ? { ...c, selected: !c.selected } : c) : cur)}
            onWheelScalePanelImage={handleWheelScalePanelImage}
            onChangeInpaintRect={rect => setInpaintDraft(cur => cur ? { ...cur, rect, points: undefined, guidePanelId: undefined } : cur)}
            onMoveInpaintAnchor={(anchorId, x, y) => setInpaintDraft(cur => cur ? {
              ...cur,
              anchors: cur.anchors.map(a => a.id === anchorId ? { ...a, x, y } : a),
            } : cur)}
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
            onAddTextAt={handleAddTextAt}
            onAddStickerAt={handleAddStickerAt}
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
            onEditBubbleText={(id, text, commit = true) => applyDraftChange(cur => ({
              ...cur,
              bubbles: cur.bubbles.map(b => b.id === id ? { ...b, text } : b),
            }), commit)}
            onMoveBubbleTail={(id, tailX, tailY, commit = false) => applyDraftChange(cur => ({
              ...cur,
              bubbles: cur.bubbles.map(b => b.id === id ? { ...b, tailX, tailY } : b),
            }), commit)}
            onMoveText={(id, x, y, commit = false) => applyDraftChange(cur => ({
              ...cur,
              texts: cur.texts.map(item => item.id === id ? { ...item, x, y } : item),
            }), commit)}
            onEditFreeText={(id, text, commit = true) => applyDraftChange(cur => ({
              ...cur,
              texts: cur.texts.map(item => item.id === id ? { ...item, text } : item),
            }), commit)}
            onMoveSticker={(id, x, y, commit = false) => applyDraftChange(cur => ({
              ...cur,
              stickers: cur.stickers.map(item => item.id === id ? { ...item, x, y } : item),
            }), commit)}
            onResizeSticker={(id, width, height, commit = false) => applyDraftChange(cur => ({
              ...cur,
              stickers: cur.stickers.map(item => item.id === id ? { ...item, width, height } : item),
            }), commit)}
            onUpdateImageLayer={handleUpdateImageLayer}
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

        {inspectorOpen && (() => {
          const inspectorNode = (
                <ComicInspector
                  draft={draft}
                  aiZonePlan={aiZonePlan}
                  inpaintDraft={inpaintDraft}
                  bubbleCandidates={bubbleCandidates}
                  preserveGuideLayout={preserveGuideLayout}
                  comparingOriginalAiImage={comparingOriginalAiImage}
                  activeTab={inspectorTab}
                  selection={selection}
                  chains={chains}
                  generatingPanelId={generatingPanelId}
                  batchGeneratingManual={batchGeneratingManual}
                  batchProgressText={batchProgressText}
                  forceEmptySeed={forceEmptySeed}
                  onForceEmptySeedChange={onForceEmptySeedChange}
                  planningAiStoryboard={planningAiStoryboard}
                  aiStoryboardConfig={aiStoryboardConfig}
                  togglingAiCreativeDirect={togglingAiCreativeDirect}
                  generatingAiPage={generatingAiPage}
                  detectingBubbles={detectingBubbles}
                  inpaintingAiPage={inpaintingAiPage}
                  aiGenerationStageText={aiGenerationStageText}
                  generationStageText={describeStage(activeSession)}
                  estimatedCost={estimatedCost}
                  aiEstimatedCost={aiEstimatedCost}
                  notify={notify}
                  onSelectTab={setInspectorTab}
                  onChangeMode={handleChangeCreationMode}
                  onSelect={handleSelectWithTab}
                  onQuickAddPanel={() => handleAddPanel(rectToPolygon(0.18, 0.22, 0.64, 0.32))}
                  onUpdateDraft={applyDraftChange}
                  onUpdateAiPage={handleUpdateAiPage}
                  onTogglePreserveGuideLayout={setPreserveGuideLayout}
                  onPlanAiStoryboard={() => void handlePlanAiStoryboard().catch(error => notify(error instanceof Error ? error.message : t('AI 分镜编排失败，请检查漫画 AI 模型配置'), 'error'))}
                  onOpenAiConfigModal={() => setAiConfigModalOpen(true)}
                  onToggleAiCreativeDirect={() => void handleToggleAiCreativeDirect()}
                  onInitAiFromTemplate={handleInitAiFromTemplate}
                  onConvertBubbleAnchorsToVector={handleConvertBubbleAnchorsToVector}
                  onAutoDetectWhiteBubbles={() => void handleAutoDetectWhiteBubbles()}
                  onToggleBubbleCandidate={id => setBubbleCandidates(cur => cur ? cur.map(c => c.id === id ? { ...c, selected: !c.selected } : c) : cur)}
                  onEditBubbleCandidateText={(id, text) => setBubbleCandidates(cur => cur ? cur.map(c => c.id === id ? { ...c, text } : c) : cur)}
                  onBulkSelectBubbleCandidates={mode => setBubbleCandidates(cur => cur ? cur.map(c => ({
                    ...c,
                    selected: mode === 'all' ? true : mode === 'none' ? false : Boolean(c.text.trim()),
                  })) : cur)}
                  onConfirmBubbleCandidates={handleConfirmBubbleCandidates}
                  onCancelBubbleCandidates={() => setBubbleCandidates(null)}
                  onToggleCompareOriginalAiImage={() => setComparingOriginalAiImage(v => !v)}
                  onRestoreOriginalAiImage={() => {
                    if (!draft.aiPage.originalGeneratedPageImage) return;
                    setComparingOriginalAiImage(false);
                    handleUpdateAiPage(cur => ({
                      ...cur,
                      generatedPageImage: cur.originalGeneratedPageImage,
                    }), true);
                    notify(t('已恢复为局部重绘前的初始 AI 整页原图'));
                  }}
                  onOpenInpaint={handleOpenInpaint}
                  onCloseInpaint={() => setInpaintDraft(null)}
                  onUpdateInpaintDraft={updater => setInpaintDraft(cur => cur ? updater(cur) : cur)}
                  onRunInpaint={() => void handleRunInpaint()}
                  onGenerateAiPage={() => void handleGenerateAiPage()}
                  onGenerateAiZone={z => void handleGenerateAiPage(z)}
                  onRestitchAiZones={() => void handleRestitchAiZones()}
                  onApplyStyleChain={handleApplyStyleChain}
                  onUpdatePanel={handleUpdatePanel}
                  onDuplicatePanel={handleDuplicatePanel}
                  onDeletePanel={handleDeletePanel}
                  onBringPanelOrder={handleBringPanelOrder}
                  onTogglePanelOverlay={handleTogglePanelOverlay}
                  onTogglePanelBorderless={handleTogglePanelBorderless}
                  onUploadImageToPanel={(panelId, file) => void handleUploadImageToPanel(panelId, file)}
                  panelHistoryRequestToken={panelHistoryRequestToken}
                  onGeneratePanel={id => void handleGeneratePanel(id)}
                  onGenerateAllPanels={() => void handleGenerateAllPanels()}
                  onCancelGeneration={handleCancelGeneration}
                  onUpdateBubble={(id, updater, commit = true) => applyDraftChange(cur => ({
                    ...cur,
                    bubbles: cur.bubbles.map(b => b.id === id ? updater(b) : b),
                  }), commit)}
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
                  onUpdateSticker={(id, updater, commit = true) => applyDraftChange(cur => ({
                    ...cur,
                    stickers: cur.stickers.map(item => item.id === id ? updater(item) : item),
                  }), commit)}
                  onDeleteSticker={id => {
                    applyDraftChange(cur => ({ ...cur, stickers: cur.stickers.filter(item => item.id !== id) }), true);
                    setSelection(null);
                  }}
                  onQuickAddBubble={() => handleAddBubbleAt({
                    x: 0.45 + (draft.bubbles.length % 3) * 0.06,
                    y: 0.30 + (draft.bubbles.length % 3) * 0.08,
                  })}
                  onQuickAddText={() => handleAddTextAt({
                    x: 0.50 + (draft.texts.length % 3) * 0.05,
                    y: 0.48 + (draft.texts.length % 3) * 0.06,
                  })}
                  onQuickAddSticker={() => handleAddStickerAt({
                    x: 0.50 + (draft.stickers.length % 3) * 0.05,
                    y: 0.50 + (draft.stickers.length % 3) * 0.06,
                  })}
                  onUpdateImageLayer={handleUpdateImageLayer}
                  onDeleteImageLayer={handleDeleteImageLayer}
                  onMoveOverlayLayer={handleMoveOverlayLayer}
                  onConvertSingleAnchorBubbleToVector={handleConvertSingleAnchorBubbleToVector}
                  customAssets={customAssets}
                  onUploadCustomAssets={(files, kind, opts) => void handleUploadCustomAssets(files, kind, opts)}
                  onInsertCustomAsset={(asset, targetBubbleId) => handleInsertCustomAsset(asset, targetBubbleId)}
                  onRenameCustomAsset={(id, name) => void handleRenameCustomAsset(id, name)}
                  onUpdateCustomAsset={(id, patch) => void handleUpdateCustomAsset(id, patch)}
                  onDeleteCustomAsset={id => void handleDeleteCustomAsset(id)}
                  onApplyTemporaryBubbleImage={(bubbleId, file) => void handleApplyTemporaryBubbleImage(bubbleId, file)}
                  onImportImageFiles={(files, opts) => void handleImportImageLayer(files, opts)}
                  onSaveImageLayerToLibrary={img => void handleSaveImageLayerToLibrary(img)}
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
            return typeof document === 'undefined' ? null : createPortal(
              <MobileBottomSheet
                open={inspectorOpen}
                title={t('编辑')}
                onClose={() => setInspectorOpen(false)}
              >
                {/* 抵消 MobileBottomSheet 内容区默认 p-4，让检查器内部的滚动区与底部固定生成栏贴边 */}
                <div className="-m-4 flex h-[min(72dvh,38rem)] min-h-0 flex-col pb-[env(safe-area-inset-bottom)]">
                  {inspectorNode}
                </div>
              </MobileBottomSheet>,
              document.body,
            );
          }
          return (
            <div
              ref={inspectorPaneRef}
              className="relative hidden h-full flex-none md:flex"
              style={inspectorWidth !== null
                ? {
                  width: effectiveInspectorWidth,
                  maxWidth: pageStripOpen ? 'calc(100% - 456px)' : 'calc(100% - 320px)',
                }
                : { width: effectiveInspectorWidth }}
            >
              <button
                type="button"
                aria-label={t('调整属性面板宽度')}
                title={t('拖动调整宽度；双击恢复默认')}
                onPointerDown={handleInspectorResizeStart}
                onDoubleClick={resetInspectorWidth}
                className="group absolute -left-1 top-0 bottom-0 z-30 hidden w-2 cursor-col-resize outline-none md:block"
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

      <ComicAiConfigModal
        open={aiConfigModalOpen}
        initialConfig={aiStoryboardConfig}
        onClose={() => setAiConfigModalOpen(false)}
        onSaved={next => setAiStoryboardConfig(next)}
        notify={notify}
      />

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
        onClose={() => setBookSpecModal(null)}
        onConfirm={handleConfirmBookSpec}
      />
    </div>
  );
};

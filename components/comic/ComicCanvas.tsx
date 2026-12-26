import type { ComicActionPreview } from '../../services/comic/comicTypes';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { TriangleAlert, Loader2, RotateCw } from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import { panelFramePath, resolveComicFrameColor, type ComicSide } from '../../services/comic/comicBleed.mjs';
import {
  clampAnchorCoord,
  getPanelBoundingBox,
  getPanelWorldPoints,
  hitTestPanel,
  pointInPolygon,
  rectToPolygon,
  resolvePanelEdgeResizeCursor,
  rotatePointAround,
  toPanelLocalPoint,
  unrotatePanelPoints,
} from '../../services/comic/comicGeometry';
import { resolveDraftGutters, resolveDraftMargins } from '../../services/comic/comicPreferences';
import {
  evaluateSegmentSliceAcrossPanels,
  findEmptyRectAtPoint,
  getCutSnapThreshold,
  isAxisAlignedRectangle,
  isPointStrictlyInsidePolygonPx,
  moveNormalizedEdgeWithLinkedSiblings,
  moveNormalizedPolygon,
  moveNormalizedPolygonEdge,
  moveNormalizedPolygonVertex,
  placeComicPanelBadgePx,
  resizeNormalizedRectangleCorner,
  snapComicPanelAngle,
  snapComicPanelDrag,
  snapCutPointToPanels,
  snapSmartNewPanelPoint,
  type ComicCutSnapHit,
  type ComicSnapGuide,
  type NormalizedBounds,
} from '../../services/comic/comicSnapping';
import { buildComicBubbleRenderModel } from '../../services/comic/comicArtwork';
import { AvoidanceGuide, BleedGuide, BreakoutGuide, GenerationGuide } from './ComicCanvasGuides';
import { isComicTextFitBox, resolveComicBubbleTextLayout, resolveComicTextLayout } from '../../services/comic/comicTextLayout';
import { ComicCanvasInlineEditor } from './ComicCanvasInlineEditor';
import { ComicTextArtwork } from './ComicTextArtwork';
import { resolveBubbleTextBox } from '../../services/comic/comicAssets';
import {
  resolveActiveDrawingLayerId,
  resolveEffectiveLayerProps,
  syncComicLayerStack,
} from '../../services/comic/comicLayers';
import type {
  ComicBlendMode,
  ComicBreakoutLayer,
  ComicBubbleItem,
  ComicPageDraft,
  ComicPanel,
  ComicPoint,
  ComicSelection,
  ComicStroke,
  ComicTool,
} from '../../services/comic/comicTypes';
import { blendModeToCss, COMIC_ACCENT_COLOR, DrawingLayerCanvas, renderStickerSvg } from './ComicCanvasArtwork';
import { ComicBubbleFloatingBar } from './ComicCanvasFloatingToolbars';
import { ComicCanvasContextMenu } from './ComicCanvasContextMenu';
import { ComicBreakoutArtwork } from './ComicBreakoutArtwork';
import { ANCHOR_META, getComicAnchorCanvasCaption } from './ComicInspectorShared';

/** 移除多边形中位于相邻两边同一直线上的冗余中间顶点（如 L 形台阶拉平后合并为干净矩形）。 */
const simplifyCollinearPoints = (points: ComicPoint[], pageW: number, pageH: number): ComicPoint[] => {
  if (points.length <= 3) return points;
  const pts = points.map(pt => ({ x: pt.x, y: pt.y }));
  const safeW = Math.max(1, pageW);
  const safeH = Math.max(1, pageH);
  let changed = true;
  let guard = 0;
  const maxGuard = Math.max(8, pts.length * 6 + 8);
  while (changed && pts.length > 3 && guard++ < maxGuard) {
    changed = false;
    for (let i = 0; i < pts.length && pts.length > 3; i++) {
      const a = pts[(i + pts.length - 1) % pts.length];
      const b = pts[i];
      const c = pts[(i + 1) % pts.length];
      const ax = a.x * safeW;
      const ay = a.y * safeH;
      const bx = b.x * safeW;
      const by = b.y * safeH;
      const cx = c.x * safeW;
      const cy = c.y * safeH;
      const cross = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
      const acLen = Math.hypot(cx - ax, cy - ay);
      const dist = acLen > 1e-6 ? cross / acLen : Math.hypot(bx - ax, by - ay);
      const between = (bx - ax) * (cx - bx) + (by - ay) * (cy - by) >= -1e-6;
      if (dist <= 0.75 && between) {
        pts.splice(i, 1);
        changed = true;
        i = -1;
      }
    }
  }
  return pts;
};

const samePoints = (a: ComicPoint[], b: ComicPoint[]) =>
  a.length === b.length && a.every((point, i) => Math.hypot(point.x - b[i].x, point.y - b[i].y) < 1e-8);

function OverflowMark({ x, y, invZ }: { x: number; y: number; invZ: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${invZ})`} pointerEvents="none">
      <title>{t('文字溢出')}</title>
      <circle r={10} fill="#fbbf24" stroke="white" />
      <TriangleAlert x={-7} y={-7} size={14} color="#111827" />
    </g>
  );
}

interface ComicCanvasProps {
  draft: ComicPageDraft;
  activeTool: ComicTool;
  drawPanelAsOverlay?: boolean;
  autoAvoidPanels?: boolean;
  onMenuPreview?: (target: ComicActionPreview | null) => void;
  generationPreview?: ComicActionPreview | null;
  inlineEditRequest?: { kind: 'bubble' | 'text'; id: string; token: number; candidates?: string[] } | null;
  onInlineEditClosed?: (token: number) => void;
  constrainToMargins?: boolean;
  showMarginGuides?: boolean;
  linkedGutterResize?: boolean;
  allowFreeVertexEdit?: boolean;
  hidePanelBadges?: boolean;
  selection: ComicSelection;
  zoom: number;
  brushColor: string;
  brushSize: number;
  brushOpacity: number;
  generatingPanelId?: string | null;
  livePreviewImage?: string | null;
  generatingPage?: boolean;
  livePagePreviewImage?: string | null;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onSelectTool?: (tool: ComicTool) => void;
  onSelect: (selection: ComicSelection) => void;
  onColorSampled?: (color: string) => void;
  onZoomChange: (nextZoom: number) => void;
  onZoomFit: () => void;
  onToggleSnap: () => void;
  onUpdatePanel: (panelId: string, updater: (panel: ComicPanel) => ComicPanel, commit?: boolean) => void;
  onBatchUpdatePanels?: (updates: Array<{ id: string; points: ComicPoint[] }>, commit?: boolean) => void;
  onBeginPanelDrag?: () => void;
  onCommitPanelEdit?: (panelId: string, changeKind?: 'geometry' | 'anchor') => void;
  onTogglePanelOverlay?: (panelId: string) => void;
  onTogglePanelBorderless?: (panelId: string) => void;
  onSetPanelBleed?: (panelId: string, side: ComicSide, enabled: boolean) => void;
  onAddBreakout?: (panelId: string) => void;
  onChangeBreakout?: (layer: ComicBreakoutLayer) => void;
  onBringPanelOrder?: (panelId: string, mode: 'front' | 'back') => void;
  onDuplicatePanel?: (panelId: string) => void;
  onDeletePanel?: (panelId: string) => void;
  onAddPanel: (points: ComicPoint[], asOverlay?: boolean) => void;
  onSliceAtLine: (start: ComicPoint, end: ComicPoint, gutterOverridePx?: number) => void;
  onDuplicateSelection?: () => void;
  onDeleteSelection?: () => void;
  onCommitStroke: (stroke: ComicStroke, drawingLayerId?: string) => void;
  onAddBubbleAt: (point: ComicPoint) => void;
  onAddTextAt: (point: ComicPoint) => void;
  onUpdateBubble?: (id: string, updater: (item: ComicBubbleItem) => ComicBubbleItem, commit?: boolean) => void;
  onDuplicateBubble?: (id: string) => void;
  onDeleteBubble?: (id: string) => void;
  onMoveBubble: (id: string, x: number, y: number, commit?: boolean) => void;
  onResizeBubble: (id: string, width: number, height: number, commit?: boolean) => void;
  onEditBubbleText: (id: string, text: string, commit?: boolean) => void;
  onMoveBubbleTail: (id: string, tailX: number, tailY: number, commit?: boolean) => void;
  onMoveText: (id: string, x: number, y: number, commit?: boolean) => void;
  onEditFreeText: (id: string, text: string, commit?: boolean) => void;
  cleaningInProgress?: boolean;
  onCleanBubbleAtPoint?: (point: { x: number; y: number }) => void;
  onCleanBubbleInRect?: (rect: { x: number; y: number; width: number; height: number }) => void;
  onCommitLamaEraseStroke?: (points: ComicPoint[], brushSize: number) => void;
}

type ResizeHandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

type DragAction =
  | { kind: 'pan-viewport'; startClientX: number; startClientY: number; startScrollLeft: number; startScrollTop: number }
  | { kind: 'move-panel'; panelId: string; startPoint: ComicPoint; origPoints: ComicPoint[]; origRotation: number }
  | { kind: 'vertex'; panelId: string; vertexIndex: number; startPoint: ComicPoint; origPoints: ComicPoint[]; rotation: number }
  | { kind: 'edge'; panelId: string; edgeIndex: number; startPoint: ComicPoint; origPoints: ComicPoint[]; rotation: number; origSiblings?: Array<{ id: string; points: ComicPoint[]; locked?: boolean; inset?: boolean; rotation?: number }> }
  | { kind: 'rotate-panel'; panelId: string; cx: number; cy: number; startAngle: number; origRotation: number }
  | { kind: 'gesture-panel'; panelId: string; origPoints: ComicPoint[]; origRotation: number; startCenter: ComicPoint; startAngle: number }
  | {
    kind: 'move-anchor';
    panelId: string;
    anchorId: string;
    startClientX: number;
    startClientY: number;
    grabOffsetX: number;
    grabOffsetY: number;
    origAutoPosition?: boolean;
    origAnchorX: number;
    origAnchorY: number;
    moved: boolean;
  }
  | { kind: 'draw-panel'; startPoint: ComicPoint; currentPoint: ComicPoint }
  | { kind: 'slice'; startPoint: ComicPoint; currentPoint: ComicPoint }
  | { kind: 'move-bubble'; id: string; dx: number; dy: number; preview?: ComicPoint }
  | { kind: 'resize-bubble'; id: string; handle: ResizeHandleDir; startPoint: ComicPoint; origX: number; origY: number; origW: number; origH: number }
  | { kind: 'rotate-bubble'; id: string; cx: number; cy: number; startAngle: number; origRotation: number }
  | { kind: 'gesture-bubble'; id: string; origX: number; origY: number; origRotation: number; startCenter: ComicPoint; startAngle: number }
  | { kind: 'move-bubble-tail'; id: string }
  | { kind: 'move-text'; id: string; dx: number; dy: number; preview?: ComicPoint; snapped?: boolean }
  | { kind: 'stroke'; drawingLayerId: string; stroke: ComicStroke }
  | { kind: 'bubble-clean-rect'; start: ComicPoint; current: ComicPoint }
  | { kind: 'lama-erase'; points: ComicPoint[] };

type InlineEditState = {
  kind: 'bubble' | 'text';
  id: string;
  value: string;
  pageId: string;
  token?: number;
  candidates?: string[];
};

export const ComicCanvas: React.FC<ComicCanvasProps> = ({
  draft,
  activeTool,
  drawPanelAsOverlay = false,
  autoAvoidPanels = true,
  onMenuPreview,
  generationPreview,
  inlineEditRequest,
  onInlineEditClosed,
  constrainToMargins = true,
  showMarginGuides = true,
  linkedGutterResize = true,
  allowFreeVertexEdit = false,
  hidePanelBadges = false,
  selection,
  zoom,
  brushColor,
  brushSize,
  brushOpacity,
  generatingPanelId,
  livePreviewImage,
  generatingPage,
  livePagePreviewImage,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSelectTool,
  onSelect,
  onColorSampled,
  onZoomChange,
  onZoomFit,
  onToggleSnap: _onToggleSnap,
  onUpdatePanel,
  onBatchUpdatePanels,
  onBeginPanelDrag,
  onCommitPanelEdit,
  onTogglePanelOverlay,
  onTogglePanelBorderless,
  onSetPanelBleed,
  onAddBreakout,
  onChangeBreakout,
  onBringPanelOrder,
  onDuplicatePanel,
  onDeletePanel,
  onAddPanel,
  onSliceAtLine,
  onDuplicateSelection,
  onDeleteSelection,
  onCommitStroke,
  onAddBubbleAt,
  onAddTextAt,
  onUpdateBubble,
  onDuplicateBubble,
  onDeleteBubble,
  onMoveBubble,
  onResizeBubble,
  onEditBubbleText,
  onMoveBubbleTail,
  onMoveText,
  onEditFreeText,
  cleaningInProgress,
  onCleanBubbleAtPoint,
  onCleanBubbleInRect,
  onCommitLamaEraseStroke,
}) => {
  useLanguage();
  // 黑白网点漫编辑态（仅兼容旧数据）：仅空分镜叠加网点纸纹理，不进入导出像素
  const isMonochrome = draft.colorMode === 'monochrome';
  const isDarkPageBase = (draft.backgroundColor || '').toLowerCase() === '#0f172a';
  const isDarkPanelSurface = isDarkPageBase;
  const scrollRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const inlineTextareaRef = useRef<HTMLTextAreaElement>(null);
  const sampledImageCacheRef = useRef<Map<string, Promise<HTMLImageElement>>>(new Map());
  const lastTapRef = useRef<{ key: string; time: number; x: number; y: number } | null>(null);
  const touchPointsRef = useRef<Map<number, ComicPoint>>(new Map());
  const [drag, setDragState] = useState<DragAction | null>(null);
  const activeDragRef = useRef<DragAction | null>(null);
  // 单击只选中。直到吸附、边界约束后真的发生变化才记录基线，双指切换也共用这一次。
  const panelDragStarted = useRef(false);
  const beginPanelChange = () => {
    if (panelDragStarted.current) return;
    panelDragStarted.current = true;
    onBeginPanelDrag?.();
  };
  const setDrag = (next: DragAction | null) => {
    activeDragRef.current = next;
    setDragState(next);
  };
  const [snapGuides, setSnapGuides] = useState<ComicSnapGuide[]>([]);
  const [rotationBadge, setRotationBadge] = useState<{ cx: number; cy: number; angle: number } | null>(null);
  const [cutHover, setCutHover] = useState<ComicCutSnapHit | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [hoveredPanelId, setHoveredPanelId] = useState<string | null>(null);
  const [inlineEdit, setInlineEdit] = useState<InlineEditState | null>(null);
  const handledToken = useRef<number | undefined>(undefined);

  useEffect(() => {
    setCutHover(null);
    setSnapGuides([]);
    setRotationBadge(null);
    setHoveredPanelId(null);
  }, [activeTool, draft.creationMode]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setContextMenu(null); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const openInlineEdit = (next: Omit<InlineEditState, 'pageId'>) => {
    setDrag(null);
    setInlineEdit({ ...next, pageId: draft.id });
  };

  // 检测画布内元素双击（避免 pointerdown 拖拽捕获吞掉原生 dblclick）
  const checkDoubleTap = (key: string, clientX: number, clientY: number): boolean => {
    const prev = lastTapRef.current;
    const now = Date.now();
    if (prev && prev.key === key && now - prev.time < 420 && Math.hypot(clientX - prev.x, clientY - prev.y) < 12) {
      lastTapRef.current = null;
      return true;
    }
    lastTapRef.current = { key, time: now, x: clientX, y: clientY };
    return false;
  };

  const syncedDraft = useMemo(() => syncComicLayerStack(draft), [draft]);
  const layerStack = useMemo(() => syncedDraft.layerStack || [], [syncedDraft.layerStack]);
  const panelsLayerProps = useMemo(() => {
    const node = layerStack.find(n => n.kind === 'panels');
    return node ? resolveEffectiveLayerProps(node, layerStack) : { visible: true, locked: false, opacity: 1, blendMode: 'normal' as ComicBlendMode, depth: 0 };
  }, [layerStack]);

  const pageW = draft.width;
  const pageH = draft.height;
  const pageImageUrl = draft.aiPage?.generatedPageImage?.url || '';
  const displayPageImageUrl = generatingPage && livePagePreviewImage ? livePagePreviewImage : pageImageUrl;
  const hasPageImage = Boolean(displayPageImageUrl);
  const displayW = Math.round(pageW * zoom);
  const displayH = Math.round(pageH * zoom);
  // 屏幕等宽缩放系数：让 SVG 选区控制点（8px 方块）与旋转柄（14px 圆形）在任意缩放下保持固定物理像素
  const invZ = 1 / Math.max(0.25, zoom);
  const handleSize = 8 * invZ;
  const rotHandleR = 7 * invZ;

  const sortedPanels = useMemo(
    () => [...draft.panels].sort((a, b) => a.zIndex - b.zIndex),
    [draft.panels],
  );
  const visibleBreakouts = useMemo(() => (draft.aiPage?.breakoutLayers ?? []).flatMap(layer => {
    if (layer.visible === false || !layer.imageUrl) return [];
    const panel = draft.panels.find(p => p.id === layer.homePanelId);
    return panel ? [{ layer, panel }] : [];
  }), [draft.aiPage?.breakoutLayers, draft.panels]);
  // 角标编号始终按 draft.panels 阅读序（与右侧「分镜」Tab 一致），SVG 叠框仍按 zIndex 升序绘制
  const panelReadingNumberMap = useMemo(
    () => new Map(draft.panels.map((panel, index) => [panel.id, index + 1])),
    [draft.panels],
  );
  const isAiFreeLayout = draft.aiPage?.layoutLockMode === 'txt2img';
  const isFinishingTool = activeTool === 'bubble'
    || activeTool === 'text'
    || activeTool === 'bubble-clean'
    || activeTool === 'lama-erase'
    || activeTool === 'brush';
  const showPanelBadges = !hidePanelBadges && !isFinishingTool;

  // Space 空格键平移画布（编辑文字时禁用）
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      event.preventDefault();
      setSpacePressed(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpacePressed(false);
    };
    const onBlur = () => setSpacePressed(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Ctrl/Cmd + 滚轮缩放画布
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const delta = event.deltaY < 0 ? 0.1 : -0.1;
      onZoomChange(Math.max(0.25, Math.min(3, Number((zoom + delta).toFixed(2)))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom, onZoomChange]);

  const toNormalizedPoint = (clientX: number, clientY: number): ComicPoint => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return { x: 0.5, y: 0.5 };
    return {
      x: (clientX - rect.left) / rect.width,
      y: (clientY - rect.top) / rect.height,
    };
  };

  /** 画布实时像素吸色：命中该点最顶层有图分镜格，按与画布一致的 coverScale + offset + scale 取 RGB hex。 */
  const sampleCanvasColorAt = async (nx: number, ny: number): Promise<string> => {
    const safeNx = Math.max(0, Math.min(1, nx));
    const safeNy = Math.max(0, Math.min(1, ny));
    const pt = { x: safeNx, y: safeNy };
    if (hasPageImage) {
      try {
        const cache = sampledImageCacheRef.current;
        let pending = cache.get(displayPageImageUrl);
        if (!pending) {
          const { promise, resolve, reject } = Promise.withResolvers<HTMLImageElement>();
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = () => {
            cache.delete(displayPageImageUrl);
            reject(new Error('image load failed'));
          };
          img.src = displayPageImageUrl;
          pending = promise;
          cache.set(displayPageImageUrl, pending);
        }
        const img = await pending;
        const naturalW = img.naturalWidth || 0;
        const naturalH = img.naturalHeight || 0;
        if (naturalW <= 0 || naturalH <= 0) return syncedDraft.backgroundColor || '#ffffff';
        const coverScale = Math.max(pageW / naturalW, pageH / naturalH);
        const drawW = naturalW * coverScale;
        const drawH = naturalH * coverScale;
        const drawX = (pageW - drawW) / 2;
        const drawY = (pageH - drawH) / 2;
        const u = (safeNx * pageW - drawX) / drawW;
        const v = (safeNy * pageH - drawY) / drawH;
        if (u < 0 || u > 1 || v < 0 || v > 1) return syncedDraft.backgroundColor || '#ffffff';
        const sx = Math.min(naturalW - 1, Math.max(0, Math.floor(u * naturalW)));
        const sy = Math.min(naturalH - 1, Math.max(0, Math.floor(v * naturalH)));
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return '#ffffff';
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, 1, 1);
        ctx.drawImage(img, -sx, -sy, naturalW, naturalH);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        return `#${[r, g, b].map(value => value.toString(16).padStart(2, '0')).join('')}`;
      } catch {
        return '#ffffff';
      }
    }
    let hitPanel: ComicPanel | undefined;
    for (let i = sortedPanels.length - 1; i >= 0; i -= 1) {
      const panel = sortedPanels[i];
      if (panel.image?.url && hitTestPanel(pt, panel, pageW, pageH)) {
        hitPanel = panel;
        break;
      }
    }
    const imageUrl = hitPanel?.image?.url;
    if (!hitPanel || !imageUrl) return hitPanel?.backgroundColor || syncedDraft.backgroundColor || '#ffffff';
    try {
      const bounds = getPanelBoundingBox(hitPanel.points, pageW, pageH);
      const localPt = toPanelLocalPoint(pt, hitPanel, pageW, pageH);
      const imgW = hitPanel.image?.width || bounds.width;
      const imgH = hitPanel.image?.height || bounds.height;
      const coverScale = Math.max(bounds.width / Math.max(1, imgW), bounds.height / Math.max(1, imgH))
        * (hitPanel.image?.scale || 1);
      const drawW = Math.max(1e-4, imgW * coverScale);
      const drawH = Math.max(1e-4, imgH * coverScale);
      const drawX = bounds.cx - drawW / 2 + (hitPanel.image?.offsetX || 0) * bounds.width;
      const drawY = bounds.cy - drawH / 2 + (hitPanel.image?.offsetY || 0) * bounds.height;
      const u = (localPt.x * pageW - drawX) / drawW;
      const v = (localPt.y * pageH - drawY) / drawH;
      if (u < 0 || u > 1 || v < 0 || v > 1) return '#ffffff';

      const cache = sampledImageCacheRef.current;
      let pending = cache.get(imageUrl);
      if (!pending) {
        const { promise, resolve, reject } = Promise.withResolvers<HTMLImageElement>();
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => {
          cache.delete(imageUrl);
          reject(new Error('image load failed'));
        };
        img.src = imageUrl;
        pending = promise;
        cache.set(imageUrl, pending);
      }
      const img = await pending;
      const naturalW = img.naturalWidth || 0;
      const naturalH = img.naturalHeight || 0;
      if (naturalW <= 0 || naturalH <= 0) return '#ffffff';
      const sx = Math.min(naturalW - 1, Math.max(0, Math.floor(u * naturalW)));
      const sy = Math.min(naturalH - 1, Math.max(0, Math.floor(v * naturalH)));
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return '#ffffff';
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, 1, 1);
      ctx.drawImage(img, -sx, -sy, naturalW, naturalH);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      return `#${[r, g, b].map(value => value.toString(16).padStart(2, '0')).join('')}`;
    } catch {
      return '#ffffff';
    }
  };

  const getEffectiveManualPoly = (panel: Pick<ComicPanel, 'points' | 'rotation'>): ComicPoint[] =>
    getPanelWorldPoints(panel, pageW, pageH);

  const editableCutPanels = useMemo(() => (
    [...sortedPanels]
      .reverse()
      .filter(panel => !panel.locked)
      .map(panel => ({
        id: panel.id,
        points: getEffectiveManualPoly(panel),
        rotation: panel.rotation,
      }))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [pageH, pageW, sortedPanels]);

  const resolveCutDrag = (
    origin: ComicPoint,
    rawPt: ComicPoint,
    modifier: { shiftKey?: boolean; altKey?: boolean; pointerType?: string },
  ): { point: ComicPoint; near: ComicCutSnapHit | null } => {
    let aligned = rawPt;
    if (modifier.shiftKey) {
      // 强角度吸附：按住 Shift 按 15° 步进锁定划线方向
      const dx = (rawPt.x - origin.x) * pageW;
      const dy = (rawPt.y - origin.y) * pageH;
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12);
      const dist = Math.hypot(dx, dy);
      aligned = {
        x: Math.min(1, Math.max(0, origin.x + (Math.cos(angle) * dist) / Math.max(1, pageW))),
        y: Math.min(1, Math.max(0, origin.y + (Math.sin(angle) * dist) / Math.max(1, pageH))),
      };
    } else if (!modifier.altKey) {
      // 轻角度吸附：偏离水平/垂直 5° 内自动吸成纯横/竖直线，按住 Alt 可临时关闭
      const dx = (rawPt.x - origin.x) * pageW;
      const dy = (rawPt.y - origin.y) * pageH;
      if (Math.hypot(dx, dy) > 0.01) {
        const angleDeg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);
        const offHorizontal = Math.min(angleDeg, 180 - angleDeg);
        const offVertical = Math.abs(90 - angleDeg);
        if (offHorizontal <= 5) aligned = { x: rawPt.x, y: origin.y };
        else if (offVertical <= 5) aligned = { x: origin.x, y: rawPt.y };
      }
    }
    const thresholdPx = getCutSnapThreshold(modifier.pointerType, zoom);
    const near = snapCutPointToPanels(editableCutPanels, aligned, pageW, pageH, thresholdPx);
    return { point: near?.point || aligned, near };
  };

  const resolvedMargins = useMemo(() => resolveDraftMargins(draft), [draft]);
  const resolvedGutters = useMemo(() => resolveDraftGutters(draft), [draft]);
  const fullPageBounds: NormalizedBounds = { minX: 0, minY: 0, maxX: 1, maxY: 1 };
  const pageSafeBounds: NormalizedBounds = constrainToMargins ? resolvedMargins.bounds : fullPageBounds;
  const snapNewPanelPoint = (point: ComicPoint, altKey: boolean, start?: ComicPoint) => {
    const { point: snapped, guideX, guideY } = snapSmartNewPanelPoint({
      point,
      siblingPolygons: draft.panels.filter(p => !p.inset).map(getEffectiveManualPoly),
      pageW,
      pageH,
      gutterX: resolvedGutters.gutterX,
      gutterY: resolvedGutters.gutterY,
      bounds: fullPageBounds,
      marginGuides: resolvedMargins.bounds,
      constrainToMargins: constrainToMargins && !drawPanelAsOverlay,
      snapEnabled: !altKey && draft.snapEnabled,
    });
    const guides: ComicSnapGuide[] = [];
    // 起点已贴纸边时，拖出矩形的过程也保留该边的反馈。
    for (const axis of ['x', 'y'] as const) {
      const current = axis === 'x' ? guideX : guideY;
      const origin = start?.[axis];
      const values = [current];
      if (!altKey && draft.snapEnabled && origin !== current && (origin === 0 || origin === 1)) values.push(origin);
      for (const value of values) {
        if (value === undefined) continue;
        guides.push({
          a: axis === 'x' ? { x: value, y: 0 } : { x: 0, y: value },
          b: axis === 'x' ? { x: value, y: 1 } : { x: 1, y: value },
          bleed: value === 0 || value === 1,
        });
      }
    }
    setSnapGuides(guides);
    return snapped;
  };

  const isPanningMode = spacePressed;

  const handleViewportPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isPanningMode || event.button === 1) {
      const scroller = scrollRef.current;
      if (!scroller) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setDrag({
        kind: 'pan-viewport',
        startClientX: event.clientX,
        startClientY: event.clientY,
        startScrollLeft: scroller.scrollLeft,
        startScrollTop: scroller.scrollTop,
      });
      return;
    }
  };

  const handleViewportPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const activeDrag = activeDragRef.current;
    if (activeDrag?.kind === 'pan-viewport') {
      const scroller = scrollRef.current;
      if (!scroller) return;
      scroller.scrollLeft = activeDrag.startScrollLeft - (event.clientX - activeDrag.startClientX);
      scroller.scrollTop = activeDrag.startScrollTop - (event.clientY - activeDrag.startClientY);
    }
  };

  const handleStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    setContextMenu(null);
    if (event.pointerType === 'touch') {
      // 首指由破格前景等独立手柄捕获时，副指不能另起一次分镜拖动。
      if (event.isPrimary === false && touchPointsRef.current.size === 0) return;
      touchPointsRef.current.set(event.pointerId, toNormalizedPoint(event.clientX, event.clientY));
      const activeDrag = activeDragRef.current;
      if (touchPointsRef.current.size === 2 && activeDrag) {
        const [a, b] = [...touchPointsRef.current.values()];
        const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const angle = (Math.atan2((b.y - a.y) * pageH, (b.x - a.x) * pageW) * 180) / Math.PI;
        if (activeDrag.kind === 'move-panel' || activeDrag.kind === 'rotate-panel') {
          const panel = draft.panels.find(p => p.id === activeDrag.panelId);
          if (panel) {
            event.preventDefault();
            stageRef.current?.setPointerCapture?.(event.pointerId);
            setSnapGuides([]);
            setDrag({
              kind: 'gesture-panel',
              panelId: panel.id,
              origPoints: panel.points.map(pt => ({ ...pt })),
              origRotation: panel.rotation || 0,
              startCenter: center,
              startAngle: angle,
            });
            return;
          }
        } else if (activeDrag.kind === 'move-bubble' || activeDrag.kind === 'rotate-bubble') {
          const bubble = draft.bubbles.find(item => item.id === activeDrag.id);
          if (bubble) {
            event.preventDefault();
            stageRef.current?.setPointerCapture?.(event.pointerId);
            setDrag({
              kind: 'gesture-bubble',
              id: bubble.id,
              origX: bubble.x,
              origY: bubble.y,
              origRotation: bubble.rotation || 0,
              startCenter: center,
              startAngle: angle,
            });
            return;
          }
        }
      }
    }

    if (isPanningMode || event.button === 1) return;
    if (event.button !== 0) return;
    if (inlineEdit) inlineTextareaRef.current?.blur();
    const pt = toNormalizedPoint(event.clientX, event.clientY);

    // 吸管取色：吸完自动切回画笔；brush 下按住 Alt 点击即时吸色且不进入撤销栈
    if (activeTool === 'eyedropper' || (activeTool === 'brush' && event.altKey)) {
      event.preventDefault();
      event.stopPropagation();
      void sampleCanvasColorAt(pt.x, pt.y).then(color => {
        onColorSampled?.(color);
        if (activeTool === 'eyedropper') onSelectTool?.('brush');
      });
      return;
    }

    if (activeTool === 'bubble-clean') {
      if (cleaningInProgress) return;
      // 已有嵌字框再次点中时直接修改台词，不再覆盖底图。
      for (const node of [...layerStack].reverse()) {
        if (node.kind !== 'text' || !node.refId) continue;
        const item = textMap.get(node.refId);
        const box = item?.fitBox;
        if (!item || !isComicTextFitBox(box) || Math.abs(pt.x - box.cx) > box.width / 2 || Math.abs(pt.y - box.cy) > box.height / 2) continue;
        const eff = resolveEffectiveLayerProps(node, layerStack);
        if (!eff.visible || eff.opacity <= 0) continue;
        event.preventDefault();
        if (!eff.locked && !inlineEdit) {
          onSelect({ kind: 'text', id: item.id });
          openInlineEdit({ kind: 'text', id: item.id, value: item.text });
        }
        return;
      }
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setDrag({ kind: 'bubble-clean-rect', start: pt, current: pt });
      return;
    }

    if (activeTool === 'lama-erase') {
      if (cleaningInProgress) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setDrag({ kind: 'lama-erase', points: [pt] });
      return;
    }

    if (activeTool === 'brush' || activeTool === 'eraser') {
      const targetDrawingId = resolveActiveDrawingLayerId(syncedDraft, selection);
      if (!targetDrawingId) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setDrag({
        kind: 'stroke',
        drawingLayerId: targetDrawingId,
        stroke: {
          id: `stroke_${Date.now()}`,
          tool: activeTool,
          color: brushColor,
          size: brushSize,
          opacity: brushOpacity,
          points: [pt],
        },
      });
      return;
    }

    if (activeTool === 'draw-panel') {
      if (panelsLayerProps.locked) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      const startPoint = snapNewPanelPoint(pt, event.altKey);
      setDrag({ kind: 'draw-panel', startPoint, currentPoint: startPoint });
      return;
    }

    if (activeTool === 'slice') {
      if (panelsLayerProps.locked) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      const near = snapCutPointToPanels(
        editableCutPanels,
        pt,
        pageW,
        pageH,
        getCutSnapThreshold(event.pointerType, zoom),
      );
      const hitPanel = near?.panelId
        ? editableCutPanels.find(item => item.id === near.panelId)
        : editableCutPanels.find(item => pointInPolygon(pt, item.points));
      if (hitPanel) {
        onSelect({ kind: 'panel', id: hitPanel.id });
      }
      const startPoint = near?.point || pt;
      setCutHover(near);
      setDrag({ kind: 'slice', startPoint, currentPoint: startPoint });
      return;
    }

    if (activeTool === 'bubble') {
      event.preventDefault();
      if (draft.dialogueMode !== 'ai-bubble') onAddBubbleAt(pt);
      return;
    }

    if (activeTool === 'text') {
      event.preventDefault();
      onAddTextAt(pt);
      return;
    }

    if (panelsLayerProps.visible) {
      for (let i = sortedPanels.length - 1; i >= 0; i--) {
        const panel = sortedPanels[i];
        if (hitTestPanel(pt, panel, pageW, pageH)) {
          onSelect({ kind: 'panel', id: panel.id });
          if (!panelsLayerProps.locked && !panel.locked) {
            event.currentTarget.setPointerCapture?.(event.pointerId);
            if (activeTool === 'select') {
              setDrag({
                kind: 'move-panel',
                panelId: panel.id,
                startPoint: pt,
                origPoints: panel.points.map(p => ({ ...p })),
                origRotation: panel.rotation || 0,
              });
            }
          }
          return;
        }
      }
    }
    if (activeTool === 'select') onSelect(null);
  };

  const handleStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pt = toNormalizedPoint(event.clientX, event.clientY);
    if (event.pointerType === 'touch' && touchPointsRef.current.has(event.pointerId)) {
      touchPointsRef.current.set(event.pointerId, pt);
    }
    // 始终读取 ref 中的最新手势：pointerdown 的 setDrag 同步写入 ref，避免异步 state 闭包吞掉早期 move
    const drag = activeDragRef.current;

    // AI 自由排版：记录悬停画格，生图前与成图后都以轻描虚线反馈当前参考分区
    if (!drag && activeTool === 'select' && isAiFreeLayout && panelsLayerProps.visible) {
      let nextHoveredId: string | null = null;
      for (let i = sortedPanels.length - 1; i >= 0; i--) {
        if (hitTestPanel(pt, sortedPanels[i], pageW, pageH)) {
          nextHoveredId = sortedPanels[i].id;
          break;
        }
      }
      setHoveredPanelId(prev => (prev === nextHoveredId ? prev : nextHoveredId));
    }

    // 切割工具悬停预演：全页可切格统一角点优先 + 边投影吸附
    if (!drag && activeTool === 'slice') {
      const near = snapCutPointToPanels(
        editableCutPanels,
        pt,
        pageW,
        pageH,
        getCutSnapThreshold(event.pointerType, zoom),
      );
      setCutHover(near);
      return;
    }

    if (!drag || drag.kind === 'pan-viewport') return;

    if (drag.kind === 'stroke') {
      setDrag({ ...drag, stroke: { ...drag.stroke, points: [...drag.stroke.points, pt] } });
      return;
    }

    if (drag.kind === 'bubble-clean-rect') {
      setDrag({ ...drag, current: pt });
      return;
    }

    if (drag.kind === 'lama-erase') {
      const nextPoints = [...drag.points];
      const nativeEvent = event.nativeEvent;
      let coalescedSamples: Array<{ clientX: number; clientY: number }> = [];
      try {
        const coalesced = typeof nativeEvent.getCoalescedEvents === 'function'
          ? nativeEvent.getCoalescedEvents()
          : [];
        if (Array.isArray(coalesced)) {
          coalescedSamples = coalesced.filter(sample => (
            sample != null
            && sample.pointerId === event.pointerId
            && Number.isFinite(sample.clientX)
            && Number.isFinite(sample.clientY)
          ));
        }
      } catch {
        coalescedSamples = [];
      }
      const samplePoints = coalescedSamples.map(sample => toNormalizedPoint(sample.clientX, sample.clientY));
      // 当前触发事件坐标始终落在尾部，避免 getCoalescedEvents 不含末点时漏掉终点
      samplePoints.push(pt);
      for (const samplePt of samplePoints) {
        const last = nextPoints[nextPoints.length - 1];
        if (!last || Math.hypot(samplePt.x - last.x, samplePt.y - last.y) >= 0.0015) {
          nextPoints.push(samplePt);
        }
      }
      if (nextPoints.length !== drag.points.length) {
        // setDrag 同步写入 activeDragRef.current 并刷新 preview state，确保完整多点路径与实时洋红预览
        setDrag({ ...drag, points: nextPoints });
      }
      return;
    }

    if (drag.kind === 'draw-panel') {
      setDrag({ ...drag, currentPoint: snapNewPanelPoint(pt, event.altKey, drag.startPoint) });
      return;
    }

    if (drag.kind === 'slice') {
      const resolved = resolveCutDrag(drag.startPoint, pt, event);
      setCutHover(resolved.near);
      setDrag({ ...drag, currentPoint: resolved.point });
      return;
    }

    if (drag.kind === 'gesture-bubble' && touchPointsRef.current.size >= 2) {
      const [a, b] = [...touchPointsRef.current.values()];
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const angle = (Math.atan2((b.y - a.y) * pageH, (b.x - a.x) * pageW) * 180) / Math.PI;
      const nextRot = Math.max(-45, Math.min(45, Math.round(drag.origRotation + (angle - drag.startAngle))));
      const nx = Math.min(0.98, Math.max(0.02, drag.origX + (center.x - drag.startCenter.x)));
      const ny = Math.min(0.98, Math.max(0.02, drag.origY + (center.y - drag.startCenter.y)));
      onUpdateBubble?.(drag.id, cur => ({
        ...cur,
        x: nx,
        y: ny,
        tailX: cur.tailX + (nx - cur.x),
        tailY: cur.tailY + (ny - cur.y),
        rotation: nextRot,
      }), false);
      return;
    }

    if (drag.kind === 'vertex' || drag.kind === 'edge' || drag.kind === 'move-panel' || drag.kind === 'gesture-panel') {
      const targetPanel = draft.panels.find(p => p.id === drag.panelId);
      if (!targetPanel) return;
      if (!panelDragStarted.current && drag.kind !== 'gesture-panel') {
        const distance = Math.hypot((pt.x - drag.startPoint.x) * displayW, (pt.y - drag.startPoint.y) * displayH);
        if (distance < (event.pointerType === 'touch' ? 8 : 3)) return;
      }
      const thresholdPx = (event.pointerType === 'touch' ? 10 : 7) / Math.max(0.25, zoom);
      const snapEnabled = !event.altKey && draft.snapEnabled;
      const siblings = draft.panels.filter(p => p.id !== drag.panelId).map(getEffectiveManualPoly);
      let rotation = 'origRotation' in drag ? drag.origRotation : drag.rotation;
      let rawDelta: ComicPoint;
      if (drag.kind === 'gesture-panel') {
        if (touchPointsRef.current.size < 2) return;
        const [a, b] = [...touchPointsRef.current.values()];
        const angle = (Math.atan2((b.y - a.y) * pageH, (b.x - a.x) * pageW) * 180) / Math.PI;
        rawDelta = { x: (a.x + b.x) / 2 - drag.startCenter.x, y: (a.y + b.y) / 2 - drag.startCenter.y };
        if (!panelDragStarted.current && Math.abs(angle - drag.startAngle) < 1 &&
          Math.hypot(rawDelta.x * displayW, rawDelta.y * displayH) < 4) return;
        const snappedAngle = snapComicPanelAngle(rotation + angle - drag.startAngle, siblings, pageW, pageH, false, snapEnabled);
        rotation = Number(snappedAngle.angle.toFixed(1));
      } else {
        rawDelta = { x: pt.x - drag.startPoint.x, y: pt.y - drag.startPoint.y };
      }
      // 先在旋转后的纸面坐标吸附、移动，再还原局部顶点，避免贴边时画格跳位。
      const points = getEffectiveManualPoly({ points: drag.origPoints, rotation });
      const snapped = snapComicPanelDrag({
        points,
        kind: drag.kind === 'vertex' || drag.kind === 'edge' ? drag.kind : 'move',
        index: drag.kind === 'vertex' ? drag.vertexIndex : drag.kind === 'edge' ? drag.edgeIndex : 0,
        deltaNorm: rawDelta,
        siblingPolygons: siblings,
        pageW,
        pageH,
        bounds: fullPageBounds,
        marginGuides: resolvedMargins.bounds,
        constrainToMargins: constrainToMargins && !targetPanel?.inset,
        thresholdPx,
        shift: event.shiftKey,
        enabled: snapEnabled,
      });

      // 拖边：若开启共享格缝联动且当前为非旋转普通格，同步推拉紧邻兄弟格对应边
      if (drag.kind === 'edge' && !rotation && linkedGutterResize && !targetPanel?.inset && drag.origSiblings && onBatchUpdatePanels) {
        const linked = moveNormalizedEdgeWithLinkedSiblings({
          targetId: drag.panelId,
          origPoints: drag.origPoints,
          edgeIndex: drag.edgeIndex,
          deltaNorm: snapped.delta,
          siblings: drag.origSiblings,
          pageW,
          pageH,
          gutterX: resolvedGutters.gutterX,
          gutterY: resolvedGutters.gutterY,
          bounds: fullPageBounds,
          linkedResize: true,
        });
        if (linked) {
          // 格缝联动可能为邻格保留最小宽高，只点亮实际到达的纸边。
          setSnapGuides(snapped.guides.filter(guide => {
            if (!guide.bleed) return true;
            const axis = guide.a.x === guide.b.x ? 'x' : 'y';
            return linked.primaryPoints.some(pt => pt[axis] === guide.a[axis]);
          }));
          if (!panelDragStarted.current && samePoints(linked.primaryPoints, drag.origPoints)) return;
          beginPanelChange();
          onBatchUpdatePanels([
            { id: drag.panelId, points: simplifyCollinearPoints(linked.primaryPoints, pageW, pageH) },
            ...linked.siblingUpdates.map(update => ({
              id: update.id,
              points: simplifyCollinearPoints(update.points, pageW, pageH),
            })),
          ], false);
        } else {
          setSnapGuides([]);
        }
        return;
      }

      let moved: ComicPoint[] | null;
      if (drag.kind === 'vertex') {
        const vertex = points[drag.vertexIndex];
        const target = { x: vertex.x + snapped.delta.x, y: vertex.y + snapped.delta.y };
        moved = !allowFreeVertexEdit && !rotation && isAxisAlignedRectangle(points)
          ? resizeNormalizedRectangleCorner(points, drag.vertexIndex, target, pageW, pageH, fullPageBounds)
          : moveNormalizedPolygonVertex(points, drag.vertexIndex, target, pageW, pageH, fullPageBounds, !allowFreeVertexEdit);
      } else if (drag.kind === 'edge') {
        moved = moveNormalizedPolygonEdge(points, drag.edgeIndex, snapped.delta, pageW, pageH, fullPageBounds, !allowFreeVertexEdit);
      } else {
        moved = moveNormalizedPolygon(points, snapped.delta, pageW, pageH, fullPageBounds);
      }
      if (!moved) {
        setSnapGuides([]);
        return;
      }
      if (drag.kind === 'vertex' || drag.kind === 'edge') moved = simplifyCollinearPoints(moved, pageW, pageH);
      const nextPoints = unrotatePanelPoints(moved, rotation, pageW, pageH);
      if (drag.kind === 'gesture-panel') {
        const box = getPanelBoundingBox(nextPoints, pageW, pageH);
        setRotationBadge({ cx: box.cx, cy: box.cy, angle: rotation });
      }
      setSnapGuides(snapped.guides);
      if (!panelDragStarted.current && rotation === (targetPanel.rotation || 0) && samePoints(nextPoints, drag.origPoints)) return;
      beginPanelChange();
      onUpdatePanel(drag.panelId, panel => ({ ...panel, points: nextPoints, rotation }), false);
      return;
    }

    if (drag.kind === 'move-anchor') {
      const liveDrag = activeDragRef.current?.kind === 'move-anchor' ? activeDragRef.current : drag;
      let activeMove = liveDrag;
      if (!liveDrag.moved) {
        const dxClient = event.clientX - liveDrag.startClientX;
        const dyClient = event.clientY - liveDrag.startClientY;
        const moveThreshold = event.pointerType === 'touch' ? 8 : 4;
        if (dxClient * dxClient + dyClient * dyClient < moveThreshold * moveThreshold) return;
        activeMove = { ...liveDrag, moved: true };
        setDrag(activeMove);
      }
      const panel = draft.panels.find(p => p.id === activeMove.panelId);
      if (!panel) return;
      const bounds = getPanelBoundingBox(panel.points, 1, 1);
      // 保留按下点到锚点的偏移，避免点中下方标签胶囊时锚点瞬移到指针处
      const anchorCanvasPt = {
        x: pt.x + activeMove.grabOffsetX,
        y: pt.y + activeMove.grabOffsetY,
      };
      const localPt = panel.rotation
        ? rotatePointAround(anchorCanvasPt, { x: bounds.cx, y: bounds.cy }, -panel.rotation, pageW / pageH)
        : anchorCanvasPt;
      const nx = clampAnchorCoord((localPt.x - bounds.minX) / Math.max(0.01, bounds.width));
      const ny = clampAnchorCoord((localPt.y - bounds.minY) / Math.max(0.01, bounds.height));
      beginPanelChange();
      onUpdatePanel(activeMove.panelId, current => ({
        ...current,
        anchors: current.anchors.map(a => a.id === activeMove.anchorId ? { ...a, x: nx, y: ny, autoPosition: false } : a),
      }), false);
      return;
    }

    if (drag.kind === 'rotate-panel') {
      const angle = (Math.atan2((pt.y - drag.cy) * pageH, (pt.x - drag.cx) * pageW) * 180) / Math.PI;
      const siblings = draft.panels.filter(p => p.id !== drag.panelId).map(getEffectiveManualPoly);
      const rawRot = drag.origRotation + (angle - drag.startAngle);
      const snapped = snapComicPanelAngle(rawRot, siblings, pageW, pageH, event.shiftKey, !event.altKey && draft.snapEnabled);
      const nextRot = Number(snapped.angle.toFixed(1));
      setRotationBadge({ cx: drag.cx * pageW, cy: drag.cy * pageH, angle: nextRot });
      if (!panelDragStarted.current && nextRot === drag.origRotation) return;
      beginPanelChange();
      onUpdatePanel(drag.panelId, panel => ({ ...panel, rotation: nextRot }), false);
      return;
    }

    if (drag.kind === 'resize-bubble') {
      // PS 8 方向自由变换缩放（左右边只改宽，上下边只改高，四角同时改宽高）
      const h = drag.handle;
      const dx = pt.x - drag.startPoint.x;
      const dy = pt.y - drag.startPoint.y;
      let nextW = drag.origW;
      let nextH = drag.origH;
      if (h.includes('e')) nextW = Math.min(0.9, Math.max(0.08, drag.origW + dx * 2));
      if (h.includes('w')) nextW = Math.min(0.9, Math.max(0.08, drag.origW - dx * 2));
      if (h.includes('s')) nextH = Math.min(0.75, Math.max(0.06, drag.origH + dy * 2));
      if (h.includes('n')) nextH = Math.min(0.75, Math.max(0.06, drag.origH - dy * 2));
      onResizeBubble(drag.id, Number(nextW.toFixed(3)), Number(nextH.toFixed(3)), false);
      return;
    }
    if (drag.kind === 'rotate-bubble') {
      const angle = (Math.atan2((pt.y - drag.cy) * pageH, (pt.x - drag.cx) * pageW) * 180) / Math.PI;
      let nextRot = drag.origRotation + (angle - drag.startAngle);
      if (Math.abs(nextRot % 15) < 2.5) nextRot = Math.round(nextRot / 15) * 15;
      nextRot = Math.max(-45, Math.min(45, Math.round(nextRot)));
      setRotationBadge({ cx: drag.cx * pageW, cy: drag.cy * pageH, angle: nextRot });
      onUpdateBubble?.(drag.id, cur => ({ ...cur, rotation: nextRot }), false);
      return;
    }
    if (drag.kind === 'move-bubble-tail') {
      onMoveBubbleTail(drag.id, Math.min(0.99, Math.max(0.01, pt.x)), Math.min(0.99, Math.max(0.01, pt.y)), false);
      return;
    }
    if (drag.kind === 'move-text' || drag.kind === 'move-bubble') {
      const item = drag.kind === 'move-text' ? textMap.get(drag.id) : bubbleMap.get(drag.id);
      if (!item) return;
      const x = Math.min(0.98, Math.max(0.02, pt.x - drag.dx));
      const y = Math.min(0.98, Math.max(0.02, pt.y - drag.dy));
      const distance = (p: ComicPoint) => Math.hypot((p.x - x) * displayW, (p.y - y) * displayH);
      if (!drag.preview && distance(item) < (event.pointerType === 'touch' ? 6 : 3)) return;
      // 拖动只更新画布，整次移动在松手时写入一次。
      if (drag.kind === 'move-bubble') {
        setDrag({ ...drag, preview: { x, y } });
        return;
      }
      // 洗过的气泡保留原中心，即使字已移出。
      let snap: ComicPoint | undefined;
      if (draft.snapEnabled && !event.altKey) {
        const box = 'fitBox' in item ? item.fitBox : undefined;
        const targets = isComicTextFitBox(box) ? [{ x: box.cx, y: box.cy }] : visibleBubbleCenters;
        let threshold = event.pointerType === 'touch' ? 18 : 12;
        for (const target of targets) {
          const dist = distance(target);
          if (dist > threshold) continue;
          snap = target;
          threshold = dist;
        }
      }
      setDrag({ ...drag, preview: snap ?? { x, y }, snapped: Boolean(snap) });
    }
  };

  const finishDrag = (event?: React.PointerEvent<HTMLDivElement>) => {
    // 同步 ref 守卫：同一手势无论 pointerup 冒泡还是重复事件，只允许提交一次
    const activeDrag = activeDragRef.current;
    if (event?.pointerType === 'touch') {
      touchPointsRef.current.delete(event.pointerId);
      if (touchPointsRef.current.size === 1 && activeDrag && (activeDrag.kind === 'gesture-panel' || activeDrag.kind === 'gesture-bubble')) {
        const [, remaining] = [...touchPointsRef.current.entries()][0];
        if (activeDrag.kind === 'gesture-panel') {
          const panel = draft.panels.find(p => p.id === activeDrag.panelId);
          if (panel) {
            setRotationBadge(null);
            setDrag({ kind: 'move-panel', panelId: panel.id, startPoint: remaining, origPoints: panel.points.map(p => ({ ...p })), origRotation: panel.rotation });
            return;
          }
        }
      }
    }
    if (!activeDrag) return;
    const drag = activeDrag;
    // 立刻清空 ref，后续 events/冒泡即使绕过 state 异步也会被拦截
    activeDragRef.current = null;
    if (drag.kind === 'stroke' && drag.stroke.points.length > 0) {
      onCommitStroke(drag.stroke, drag.drawingLayerId);
    } else if (drag.kind === 'bubble-clean-rect') {
      if (event?.type !== 'pointercancel') {
        const distPx = Math.hypot(
          (drag.current.x - drag.start.x) * pageW,
          (drag.current.y - drag.start.y) * pageH,
        );
        if (distPx < 10 * invZ) {
          onCleanBubbleAtPoint?.(drag.start);
        } else {
          onCleanBubbleInRect?.({
            x: Math.min(drag.start.x, drag.current.x),
            y: Math.min(drag.start.y, drag.current.y),
            width: Math.abs(drag.current.x - drag.start.x),
            height: Math.abs(drag.current.y - drag.start.y),
          });
        }
      }
    } else if (drag.kind === 'lama-erase') {
      if (event?.type !== 'pointercancel' && drag.points.length > 0) {
        onCommitLamaEraseStroke?.(drag.points, brushSize);
      }
    } else if (drag.kind === 'draw-panel') {
      const minX = Math.min(drag.startPoint.x, drag.currentPoint.x);
      const minY = Math.min(drag.startPoint.y, drag.currentPoint.y);
      const w = Math.abs(drag.currentPoint.x - drag.startPoint.x);
      const h = Math.abs(drag.currentPoint.y - drag.startPoint.y);
      if (w > 0.04 && h > 0.04) {
        onAddPanel(rectToPolygon(minX, minY, w, h), drawPanelAsOverlay);
      } else if (!drawPanelAsOverlay) {
        // 单击空白区一键填满安全空闲矩形（自动避让现有格并留标准格缝）
        const siblingPolys = draft.panels.filter(p => !p.inset).map(getEffectiveManualPoly);
        const filled = findEmptyRectAtPoint({
          point: drag.startPoint,
          siblingPolygons: siblingPolys,
          pageW,
          pageH,
          gutterX: resolvedGutters.gutterX,
          gutterY: resolvedGutters.gutterY,
          bounds: pageSafeBounds,
        });
        if (filled) {
          onAddPanel(rectToPolygon(filled.x, filled.y, filled.width, filled.height), false);
        }
      }
    } else if (drag.kind === 'slice') {
      // 直接读取松手时的准确坐标计算最终 [start, end]
      const rawEnd = event && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)
        ? toNormalizedPoint(event.clientX, event.clientY)
        : drag.currentPoint;
      const resolved = resolveCutDrag(drag.startPoint, rawEnd, {
        shiftKey: event?.shiftKey,
        altKey: event?.altKey,
        pointerType: event?.pointerType,
      });
      const distPx = Math.hypot(
        (resolved.point.x - drag.startPoint.x) * pageW,
        (resolved.point.y - drag.startPoint.y) * pageH,
      );
      setCutHover(null);
      if (distPx >= 1) onSliceAtLine(drag.startPoint, resolved.point);
    } else if (drag.kind === 'move-panel' || drag.kind === 'vertex' || drag.kind === 'edge'
      || drag.kind === 'rotate-panel' || drag.kind === 'gesture-panel') {
      if (panelDragStarted.current) {
        if (onCommitPanelEdit) onCommitPanelEdit(drag.panelId);
        else onUpdatePanel(drag.panelId, panel => panel, true);
      }
    } else if (drag.kind === 'move-anchor') {
      if (drag.moved && event?.type === 'pointercancel') {
        // 手势被系统打断：回滚到拖动前坐标并清空基线，不压入撤销栈
        onUpdatePanel(drag.panelId, panel => ({
          ...panel,
          anchors: panel.anchors.map(a => a.id === drag.anchorId ? { ...a, x: drag.origAnchorX, y: drag.origAnchorY, autoPosition: drag.origAutoPosition } : a),
        }), false);
        onCommitPanelEdit?.(drag.panelId, 'anchor');
      } else if (drag.moved) {
        if (onCommitPanelEdit) onCommitPanelEdit(drag.panelId, 'anchor');
        else onUpdatePanel(drag.panelId, panel => panel, true);
      }
    } else if (drag.kind === 'gesture-bubble') {
      const b = draft.bubbles.find(item => item.id === drag.id);
      if (b) onMoveBubble(b.id, b.x, b.y, true);
    } else if (drag.kind === 'resize-bubble') {
      const b = draft.bubbles.find(item => item.id === drag.id);
      if (b) onResizeBubble(b.id, b.width, b.height, true);
    } else if (drag.kind === 'rotate-bubble') {
      onUpdateBubble?.(drag.id, cur => cur, true);
    } else if (drag.kind === 'move-bubble-tail') {
      const b = draft.bubbles.find(item => item.id === drag.id);
      if (b) onMoveBubbleTail(b.id, b.tailX, b.tailY, true);
    } else if (drag.kind === 'move-text' || drag.kind === 'move-bubble') {
      const item = drag.kind === 'move-text' ? textMap.get(drag.id) : bubbleMap.get(drag.id);
      if (event?.type !== 'pointercancel' && item && drag.preview &&
        (item.x !== drag.preview.x || item.y !== drag.preview.y)) {
        const move = drag.kind === 'move-text' ? onMoveText : onMoveBubble;
        move(item.id, drag.preview.x, drag.preview.y, true);
      }
    }
    panelDragStarted.current = false;
    setDrag(null);
    setSnapGuides([]);
    setRotationBadge(null);
  };

  const selectedPanel = selection?.kind === 'panel'
    ? draft.panels.find(p => p.id === selection.id)
    : selection?.kind === 'panel-anchor'
      ? draft.panels.find(p => p.id === selection.panelId)
      : undefined;

  const activeBreakout = selection?.kind === 'breakout'
    ? draft.aiPage?.breakoutLayers?.find(layer => layer.id === selection.id && layer.visible !== false) : undefined;
  const breakoutPanel = activeBreakout ? draft.panels.find(panel => panel.id === activeBreakout.homePanelId) : undefined;

  const avoidingPanel = useMemo(() => {
    if (!autoAvoidPanels || !drag) return;
    if (drag.kind === 'draw-panel' && !drawPanelAsOverlay) {
      const { startPoint: a, currentPoint: b } = drag;
      const w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y);
      if (w > 0.04 && h > 0.04) return { points: rectToPolygon(Math.min(a.x, b.x), Math.min(a.y, b.y), w, h), rotation: 0 };
    }
    if (drag.kind === 'move-panel' || drag.kind === 'edge' || drag.kind === 'vertex'
      || drag.kind === 'rotate-panel' || drag.kind === 'gesture-panel') {
      const panel = draft.panels.find(p => p.id === drag.panelId);
      if (!panel || panel.inset || panel.locked) return;
      const rotation = 'origRotation' in drag ? drag.origRotation : drag.rotation;
      if (panel.rotation !== rotation || ('origPoints' in drag && !samePoints(panel.points, drag.origPoints))) return panel;
    }
  }, [autoAvoidPanels, draft.panels, drag, drawPanelAsOverlay]);

  // 预览 = 执行唯一事实源：仅对真正通过严格有限线段贯穿判定的画格高亮与渲染切缝
  const sliceEvaluations = useMemo(() => {
    if (drag?.kind !== 'slice') return [];
    return evaluateSegmentSliceAcrossPanels({
      panels: editableCutPanels,
      start: drag.startPoint,
      end: drag.currentPoint,
      gutterPx: draft.gutterPx,
      pageW,
      pageH,
    });
  }, [drag, editableCutPanels, draft.gutterPx, pageW, pageH]);

  const sliceTargetIds = useMemo(
    () => new Set(sliceEvaluations.map(item => item.panelId)),
    [sliceEvaluations],
  );

  const cursorClass = isPanningMode
    ? (drag?.kind === 'pan-viewport' ? 'cursor-grabbing' : 'cursor-grab')
    : activeTool === 'slice' || activeTool === 'draw-panel' || activeTool === 'brush' || activeTool === 'eraser' || activeTool === 'bubble-clean' || activeTool === 'lama-erase'
      ? 'cursor-crosshair'
      : activeTool === 'eyedropper'
        ? 'cursor-cell'
        : activeTool === 'bubble' || activeTool === 'text'
          ? 'cursor-copy'
          : 'cursor-default';

  const hasRenderedImages = Boolean(pageImageUrl)
    || visibleBreakouts.length > 0
    || Boolean(generatingPage)
    || Boolean(livePagePreviewImage)
    || draft.panels.some(p => Boolean(p.image?.url))
    || (syncedDraft.imageLayers?.length ?? 0) > 0
    || Boolean(livePreviewImage);

  const drawingMap = useMemo(() => new Map((syncedDraft.drawingLayers || []).map(d => [d.id, d])), [syncedDraft.drawingLayers]);
  const bubbleMap = useMemo(() => new Map(draft.bubbles.map(b => [b.id, b])), [draft.bubbles]);
  const textMap = useMemo(() => new Map(draft.texts.map(t => [t.id, t])), [draft.texts]);
  const visibleBubbleCenters = useMemo(() => {
    if (draft.dialogueMode === 'ai-bubble') return [];
    return layerStack.flatMap(node => {
      if (node.kind !== 'bubble' || !node.refId) return [];
      const bubble = bubbleMap.get(node.refId);
      if (!bubble) return [];
      const eff = resolveEffectiveLayerProps(node, layerStack);
      return eff.visible && eff.opacity > 0 ? [{ x: bubble.x, y: bubble.y }] : [];
    });
  }, [bubbleMap, draft.dialogueMode, layerStack]);
  const stickerMap = useMemo(() => new Map(draft.stickers.map(s => [s.id, s])), [draft.stickers]);
  const imageLayerMap = useMemo(() => new Map((syncedDraft.imageLayers || []).map(img => [img.id, img])), [syncedDraft.imageLayers]);

  // 选中气泡（正式矢量气泡）用于画布上的 PS 上下文悬浮迷你工具条；AI 出气泡模式下历史手工气泡整体忽略
  const activeFloatingBubble = useMemo(() => {
    if (draft.dialogueMode === 'ai-bubble') return null;
    if (selection?.kind === 'bubble') {
      const b = bubbleMap.get(selection.id);
      if (b) {
        return {
          id: b.id,
          x: b.x,
          y: b.y,
          width: b.width,
          rotation: b.rotation || 0,
          tail: b.hasTail && !b.customImageUrl && b.fillColor && b.fillColor !== 'transparent'
            ? { x: b.tailX, y: b.tailY } : undefined,
          height: b.height,
          writingMode: b.writingMode,
          fontSize: b.fontSize,
        };
      }
    }
    return null;
  }, [bubbleMap, draft.dialogueMode, selection]);

  const editableItem = (target: Pick<InlineEditState, 'kind' | 'id'>) => {
    if (target.kind === 'bubble' && draft.dialogueMode === 'ai-bubble') return;
    const node = layerStack.find(node => node.kind === target.kind && node.refId === target.id);
    if (!node) return;
    const eff = resolveEffectiveLayerProps(node, layerStack);
    if (eff.locked || !eff.visible || eff.opacity <= 0) return;
    return target.kind === 'text' ? textMap.get(target.id) : bubbleMap.get(target.id);
  };
  const inlineItem = inlineEdit?.pageId === draft.id ? editableItem(inlineEdit) : undefined;
  const requestedItem = inlineEditRequest && editableItem(inlineEditRequest);
  useLayoutEffect(() => {
    // 切页、撤销、外部改写或请求被替换时，丢弃旧编辑器，避免失焦时写回另一页。
    const next = inlineEditRequest && inlineEditRequest.token !== handledToken.current ? inlineEditRequest : null;
    if (inlineEdit && (next || inlineItem?.text !== inlineEdit.value ||
      (inlineEdit.token !== undefined && inlineEdit.token !== inlineEditRequest?.token))) {
      setInlineEdit(null);
      if (inlineEdit.token !== undefined) onInlineEditClosed?.(inlineEdit.token);
    }
    if (next) {
      handledToken.current = next.token;
      if (requestedItem) setInlineEdit({ ...next, value: requestedItem.text, pageId: draft.id });
      else onInlineEditClosed?.(next.token);
    }
  }, [draft.id, inlineEdit, inlineItem, inlineEditRequest, requestedItem, onInlineEditClosed]);

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--nai-canvas)] [--canvas-dot:color-mix(in_srgb,var(--color-gray-300)_40%,transparent)] dark:[--canvas-dot:rgb(255_255_255/0.06)]"
      style={{
        // 细微绘图桌点阵底纹：跟随主题画布底色，淡化圆点突出画纸主体
        backgroundImage: 'radial-gradient(circle, var(--canvas-dot) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }}
    >
      {cleaningInProgress && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute top-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/70 bg-white/80 px-3 py-1.5 text-xs font-medium text-gray-700 shadow-lg shadow-black/10 backdrop-blur-sm dark:border-white/10 dark:bg-gray-900/75 dark:text-gray-100"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500 dark:text-indigo-400" aria-hidden="true" />
          <span>{t('智能修补中…')}</span>
        </div>
      )}

      {/* 安全滚动容器：w-max h-max min-w-full min-h-full 确保放大后顶部和左侧永远可完整滚动到边缘 */}
      <div
        ref={scrollRef}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={e => finishDrag(e)}
        onPointerCancel={e => finishDrag(e)}
        className={`relative min-h-0 flex-1 overflow-auto ${isPanningMode ? (drag?.kind === 'pan-viewport' ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
      >
        {/* 上方留出贴纸边手柄的点击区，底部避开缩放浮条。 */}
        <div className="flex h-max min-h-full w-max min-w-full items-center justify-center px-6 pt-4 pb-16 md:px-8 md:pb-[60px]">
          <div
            ref={stageRef}
            role="application"
            aria-label={t('漫画分镜画布')}
            data-safe-mode-canvas={hasRenderedImages ? 'true' : undefined}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={e => {
              e.stopPropagation();
              finishDrag(e);
            }}
            onPointerCancel={e => {
              e.stopPropagation();
              finishDrag(e);
            }}
            onLostPointerCapture={event => {
              if (event.target !== event.currentTarget || !panelDragStarted.current) return;
              if (event.pointerType === 'touch' && !touchPointsRef.current.has(event.pointerId)) return;
              finishDrag(event);
            }}
            onDragStart={e => e.preventDefault()}
            onPointerLeave={() => setHoveredPanelId(null)}
            onContextMenu={event => {
              event.preventDefault();
              event.stopPropagation();
              const pt = toNormalizedPoint(event.clientX, event.clientY);
              for (let i = sortedPanels.length - 1; i >= 0; i--) {
                if (hitTestPanel(pt, sortedPanels[i], pageW, pageH)) {
                  onSelect({ kind: 'panel', id: sortedPanels[i].id });
                  break;
                }
              }
              setContextMenu({ x: event.clientX, y: event.clientY });
            }}
            style={{
              width: displayW,
              height: displayH,
              backgroundColor: draft.backgroundColor || '#ffffff',
            }}
            className={`relative flex-none touch-none select-none overflow-visible rounded-sm shadow-xl ring-1 ring-black/5 dark:ring-white/10 ${cursorClass}`}
          >
            <svg
              width={displayW}
              height={displayH}
              viewBox={`0 0 ${pageW} ${pageH}`}
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            >
              <defs>
                <clipPath id="comic-page-bounds">
                  <rect x={0} y={0} width={pageW} height={pageH} />
                </clipPath>
                {isMonochrome && (
                  <pattern id="comic-halftone-dots" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(15)">
                    <circle cx="3.5" cy="3.5" r="1.5" fill={isDarkPanelSurface ? '#e5e7eb' : '#475569'} fillOpacity={isDarkPanelSurface ? 0.28 : 0.24} />
                  </pattern>
                )}
                {sortedPanels.map(panel => (
                  <clipPath key={panel.id} id={`comic-clip-${panel.id}`}>
                    <polygon points={panel.points.map(p => `${p.x * pageW},${p.y * pageH}`).join(' ')} />
                  </clipPath>
                ))}
              </defs>

              {draft.paperPresetId === 'manga-spread' && (
                <line
                  x1={pageW / 2}
                  y1={0}
                  x2={pageW / 2}
                  y2={pageH}
                  stroke="#94a3b8"
                  strokeWidth={2}
                  strokeDasharray="10 8"
                  opacity={0.55}
                />
              )}

              {layerStack.map(layerNode => {
                if (layerNode.kind === 'group') return null;
                const eff = resolveEffectiveLayerProps(layerNode, layerStack);
                if (!eff.visible || eff.opacity <= 0) return null;
                const layerStyle: React.CSSProperties = {
                  opacity: eff.opacity,
                  mixBlendMode: blendModeToCss(eff.blendMode),
                };

                if (layerNode.kind === 'panels') {
                  return (
                    <g key={layerNode.id} style={layerStyle} data-layout-mode={isAiFreeLayout ? 'free' : 'locked'}>
                      {hasPageImage && (
                        <image
                          href={displayPageImageUrl}
                          x={0}
                          y={0}
                          width={pageW}
                          height={pageH}
                          preserveAspectRatio="xMidYMid slice"
                          pointerEvents="none"
                        />
                      )}
                      {sortedPanels.map(panel => {
                        const bounds = getPanelBoundingBox(panel.points, pageW, pageH);
                        const isSelected = selection?.kind === 'panel' && selection.id === panel.id;
                        const isSliceTarget = sliceTargetIds.has(panel.id);
                        const isGeneratingThis = generatingPanelId === panel.id;
                        const livePanelPreviewUrl = isGeneratingThis && livePreviewImage ? livePreviewImage : undefined;
                        const previewUrl = hasPageImage ? livePanelPreviewUrl : (livePanelPreviewUrl || panel.image?.url);
                        const isLivePreview = Boolean(livePanelPreviewUrl);
                        const imgW = panel.image?.width || bounds.width;
                        const imgH = panel.image?.height || bounds.height;
                        const coverScale = Math.max(bounds.width / Math.max(1, imgW), bounds.height / Math.max(1, imgH)) * (panel.image?.scale || 1);
                        const drawW = imgW * coverScale;
                        const drawH = imgH * coverScale;
                        const drawX = bounds.cx - drawW / 2 + (panel.image?.offsetX || 0) * bounds.width;
                        const drawY = bounds.cy - drawH / 2 + (panel.image?.offsetY || 0) * bounds.height;

                        return (
                          <g
                            key={panel.id}
                            transform={panel.rotation ? `rotate(${panel.rotation} ${bounds.cx} ${bounds.cy})` : undefined}
                          >
                            <polygon
                              points={panel.points.map(p => `${p.x * pageW},${p.y * pageH}`).join(' ')}
                              fill={
                                hasPageImage
                                  ? 'transparent'
                                  : (isAiFreeLayout && !previewUrl
                                    ? (panel.inset ? '#d97706' : COMIC_ACCENT_COLOR)
                                    : (panel.backgroundColor || '#f8fafc'))
                              }
                              fillOpacity={
                                isAiFreeLayout && !hasPageImage && !previewUrl
                                  ? (isSelected
                                    ? (isDarkPageBase ? 0.14 : 0.08)
                                    : (hoveredPanelId === panel.id
                                      ? (isDarkPageBase ? 0.10 : 0.055)
                                      : (isDarkPageBase ? 0.07 : 0.03)))
                                  : undefined
                              }
                            />
                            {isMonochrome && !hasPageImage && !previewUrl && !isAiFreeLayout && (
                              <polygon
                                points={panel.points.map(p => `${p.x * pageW},${p.y * pageH}`).join(' ')}
                                fill="url(#comic-halftone-dots)"
                                stroke="none"
                                pointerEvents="none"
                                data-halftone-overlay="panel"
                              />
                            )}
                            {previewUrl && (
                              <g clipPath={`url(#comic-clip-${panel.id})`}>
                                {/* 单格重绘的预览仍是整页。仅裁剪随格旋转，底图保持纸面朝向。 */}
                                <image
                                  href={previewUrl}
                                  x={isLivePreview ? 0 : drawX}
                                  y={isLivePreview ? 0 : drawY}
                                  width={isLivePreview ? pageW : drawW}
                                  height={isLivePreview ? pageH : drawH}
                                  transform={isLivePreview && panel.rotation ? `rotate(${-panel.rotation} ${bounds.cx} ${bounds.cy})` : undefined}
                                  preserveAspectRatio="xMidYMid slice"
                                />
                              </g>
                            )}
                            {(() => {
                              const isBorderlessUnfilled = panel.borderWidth === 0 && !isSelected && !isSliceTarget && (!panel.image?.url || panel.inset);
                              const pageImageHelperOpacity = panel.borderWidth <= 0 ? 0.10 : 0.22;
                              const isHovered = hoveredPanelId === panel.id;
                              let stroke: string;
                              let strokeOpacity: number | undefined;
                              let strokeWidth: number;
                              let strokeDasharray: string | undefined;
                              let vectorEffect: 'non-scaling-stroke' | undefined;
                              if (isSliceTarget) {
                                stroke = '#ef4444';
                                strokeWidth = 2;
                                strokeDasharray = '10 6';
                                vectorEffect = 'non-scaling-stroke';
                              } else if (hasPageImage) {
                                if (isAiFreeLayout) {
                                  // 自由排版成图态：非选中/非悬停格隐藏格框，悬停未选中时轻描参考虚线
                                  stroke = isHovered && !isSelected ? (panel.inset ? '#d97706' : COMIC_ACCENT_COLOR) : 'none';
                                  strokeOpacity = isHovered && !isSelected ? 0.55 : undefined;
                                  strokeWidth = 1.5;
                                  strokeDasharray = isHovered && !isSelected ? '6 4' : undefined;
                                } else {
                                  stroke = isSelected ? 'none' : COMIC_ACCENT_COLOR;
                                  strokeOpacity = isSelected ? undefined : pageImageHelperOpacity;
                                  strokeWidth = 1.5;
                                  strokeDasharray = isSelected ? undefined : '6 4';
                                }
                                vectorEffect = 'non-scaling-stroke';
                              } else if (isAiFreeLayout) {
                                // 自由排版生图前：清晰参考虚线分区替代实体黑框，选中态交由外层高亮虚线单独绘制避免重叠
                                stroke = isSelected ? 'none' : (panel.inset ? '#d97706' : COMIC_ACCENT_COLOR);
                                strokeOpacity = isSelected ? undefined : isHovered ? 0.8 : (isDarkPageBase ? 0.72 : 0.56);
                                strokeWidth = 1.5;
                                strokeDasharray = isSelected ? undefined : '7 5';
                                vectorEffect = 'non-scaling-stroke';
                              } else {
                                stroke = isBorderlessUnfilled ? '#94a3b8' : resolveComicFrameColor(panel.borderColor, draft.aiPage?.gutterStyle === 'black-flashback');
                                strokeWidth = isBorderlessUnfilled ? 1.5 : panel.borderWidth;
                                strokeDasharray = isBorderlessUnfilled ? '8 6' : undefined;
                              }
                              return (
                                <>
                                  {isSliceTarget ? (
                                    <polygon
                                      points={panel.points.map(p => `${p.x * pageW},${p.y * pageH}`).join(' ')}
                                      fill="rgba(239,68,68,0.08)"
                                      stroke={stroke}
                                      strokeOpacity={strokeOpacity}
                                      strokeWidth={strokeWidth}
                                      vectorEffect={vectorEffect}
                                      strokeDasharray={strokeDasharray}
                                    />
                                  ) : stroke !== 'none' && strokeWidth > 0 && (
                                    <path
                                      d={panelFramePath(panel.points, pageW, pageH, panel.rotation)}
                                      vectorEffect={vectorEffect}
                                      strokeDasharray={strokeDasharray}
                                      strokeOpacity={strokeOpacity}
                                      fill="none"
                                      stroke={stroke}
                                      strokeWidth={strokeWidth}
                                    />
                                  )}
                                  {isSelected && !isSliceTarget && (
                                    <polygon
                                      points={panel.points.map(p => `${p.x * pageW},${p.y * pageH}`).join(' ')}
                                      fill="none"
                                      stroke={panel.inset ? '#d97706' : COMIC_ACCENT_COLOR}
                                      strokeWidth={isAiFreeLayout ? 2 : (hasPageImage ? 2 : 1.5)}
                                      strokeDasharray={isAiFreeLayout ? '8 5' : undefined}
                                      vectorEffect="non-scaling-stroke"
                                      strokeLinejoin="miter"
                                    />
                                  )}
                                </>
                              );
                            })()}
                            {isGeneratingThis && (
                              <g clipPath={`url(#comic-clip-${panel.id})`}>
                                <rect x={bounds.minX} y={bounds.minY} width={bounds.width} height={bounds.height} fill={COMIC_ACCENT_COLOR} fillOpacity={0.12} />
                              </g>
                            )}
                          </g>
                        );
                      })}
                      {generationPreview && !generatingPage && !generatingPanelId && (
                        <GenerationGuide panels={sortedPanels} preview={generationPreview} pageW={pageW} pageH={pageH} />
                      )}
                      {visibleBreakouts.map(({ layer, panel }) => (
                        <ComicBreakoutArtwork
                          highlight={generationPreview && generationPreview !== 'page' && 'breakoutId' in generationPreview && generationPreview.breakoutId === layer.id
                            ? generationPreview.danger ? 'danger' : 'regenerate' : undefined}
                          key={layer.id}
                          layer={layer}
                          panel={panel}
                          pageW={pageW}
                          pageH={pageH}
                          zoom={zoom}
                          selected={selection?.kind === 'breakout' && selection.id === layer.id && activeTool === 'select'}
                          interactive={activeTool === 'select' && !isPanningMode && !drag && !inlineEdit && !eff.locked}
                          onSelect={() => {
                            setContextMenu(null);
                            onSelect({ kind: 'breakout', id: layer.id });
                          }}
                          onChange={onChangeBreakout}
                        />
                      ))}
                      {activeBreakout && breakoutPanel && activeTool === 'select' && (
                        <BreakoutGuide layer={activeBreakout} panel={breakoutPanel} pageW={pageW} pageH={pageH} zoom={zoom} />
                      )}
                      {generatingPage && !livePagePreviewImage && (
                        <rect x={0} y={0} width={pageW} height={pageH} fill={COMIC_ACCENT_COLOR} fillOpacity={0.1} pointerEvents="none" />
                      )}
                      {/* 格号角标并入 SVG 分镜层：随 zIndex 叠放正确，且位于后续手绘/气泡/文字层之下不压台词 */}
                      {showPanelBadges && sortedPanels.map(panel => {
                        const readingNumber = panelReadingNumberMap.get(panel.id);
                        if (!readingNumber) return null;
                        const isSelected = (selection?.kind === 'panel' && selection.id === panel.id) || breakoutPanel?.id === panel.id;
                        const effPoly = getEffectiveManualPoly(panel);
                        const bounds = getPanelBoundingBox(effPoly, 1, 1);
                        const badgePx = placeComicPanelBadgePx(effPoly, displayW, displayH, 20, 20);
                        const effPolyPx = effPoly.map(p => ({ x: p.x * displayW, y: p.y * displayH }));
                        const topLeftClear = isPointStrictlyInsidePolygonPx(effPolyPx, { x: bounds.minX * displayW + 16, y: bounds.minY * displayH + 16 });
                        const screenX = topLeftClear ? bounds.minX * displayW + 6 : (badgePx?.x ?? bounds.minX * displayW + 6);
                        const screenY = topLeftClear ? bounds.minY * displayH + 6 : (badgePx?.y ?? bounds.minY * displayH + 6);
                        const label = String(readingNumber);
                        const badgeHeight = 20 * invZ;
                        const badgeWidth = Math.max(20, label.length * 7 + 10) * invZ;
                        const x = screenX * (pageW / Math.max(1, displayW));
                        const y = screenY * (pageH / Math.max(1, displayH));
                        return (
                          <g key={`panel-badge-${panel.id}`} data-comic-panel-badge={readingNumber} aria-hidden="true" pointerEvents="none">
                            <rect
                              x={x}
                              y={y}
                              width={badgeWidth}
                              height={badgeHeight}
                              rx={6 * invZ}
                              strokeWidth={isAiFreeLayout ? invZ : (isSelected ? 0 : invZ)}
                              {...(isAiFreeLayout
                                ? {
                                    fill: panel.inset ? '#d97706' : COMIC_ACCENT_COLOR,
                                    fillOpacity: isSelected ? 0.9 : (isDarkPageBase ? 0.22 : 0.12),
                                    stroke: panel.inset ? '#d97706' : COMIC_ACCENT_COLOR,
                                    strokeOpacity: isSelected ? undefined : (isDarkPageBase ? 0.65 : 0.45),
                                    strokeDasharray: `${3.5 * invZ} ${2.5 * invZ}`,
                                  }
                                : {
                                    className: isSelected
                                      ? 'fill-indigo-600'
                                      : isMonochrome
                                        ? 'fill-gray-100 stroke-gray-300 dark:fill-gray-800/90 dark:stroke-gray-600'
                                        : 'fill-white/90 stroke-gray-200 dark:fill-gray-900/90 dark:stroke-gray-700',
                                  })}
                            />
                            <text
                              x={x + badgeWidth / 2}
                              y={y + badgeHeight / 2}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fontSize={10.5 * invZ}
                              fontWeight={700}
                              {...(isAiFreeLayout
                                ? {
                                    fill: isSelected
                                      ? (panel.inset ? '#ffffff' : 'var(--nai-on-accent, #ffffff)')
                                      : panel.inset
                                        ? (isDarkPageBase ? '#fbbf24' : '#b45309')
                                        : (isDarkPageBase
                                          ? 'var(--color-indigo-300, #a5b4fc)'
                                          : 'var(--color-indigo-700, var(--nai-accent, #4338ca))'),
                                  }
                                : {
                                    className: isSelected
                                      ? 'fill-white'
                                      : isMonochrome
                                        ? 'fill-gray-700 dark:fill-gray-200'
                                        : 'fill-gray-500 dark:fill-gray-400',
                                  })}
                            >
                              {label}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  );
                }

                if (layerNode.kind === 'drawing' && layerNode.refId) {
                  const dl = drawingMap.get(layerNode.refId);
                  if (!dl) return null;
                  const activeStroke = drag?.kind === 'stroke' && drag.drawingLayerId === dl.id ? drag.stroke : null;
                  if (dl.strokes.length === 0 && !activeStroke) return null;
                  return (
                    <DrawingLayerCanvas
                      key={layerNode.id}
                      strokes={dl.strokes}
                      activeStroke={activeStroke}
                      pageW={pageW}
                      pageH={pageH}
                      opacity={eff.opacity}
                      blendMode={eff.blendMode}
                    />
                  );
                }

                if (layerNode.kind === 'image' && layerNode.refId) {
                  // 旧独立图片图层仅做只读容错渲染，不再提供画布交互编辑入口
                  const imgLayer = imageLayerMap.get(layerNode.refId);
                  if (!imgLayer) return null;
                  const cx = imgLayer.x * pageW;
                  const cy = imgLayer.y * pageH;
                  const w = imgLayer.width * pageW;
                  const h = imgLayer.height * pageH;
                  const flipTransform = (imgLayer.flipX || imgLayer.flipY)
                    ? `translate(${cx} ${cy}) scale(${imgLayer.flipX ? -1 : 1} ${imgLayer.flipY ? -1 : 1}) translate(${-cx} ${-cy})`
                    : undefined;
                  return (
                    <g
                      key={layerNode.id}
                      style={layerStyle}
                      transform={imgLayer.rotation ? `rotate(${imgLayer.rotation} ${cx} ${cy})` : undefined}
                      className="pointer-events-none"
                    >
                      <g transform={flipTransform}>
                        <image
                          href={imgLayer.url}
                          x={cx - w / 2}
                          y={cy - h / 2}
                          width={w}
                          height={h}
                          preserveAspectRatio="none"
                        />
                      </g>
                    </g>
                  );
                }

                if (layerNode.kind === 'bubble' && layerNode.refId) {
                  // AI 出气泡模式下历史手工气泡不渲染、不可交互，数据保留待切回后期模式恢复
                  if (draft.dialogueMode === 'ai-bubble') return null;
                  const source = bubbleMap.get(layerNode.refId);
                  if (!source) return null;
                  const position = drag?.kind === 'move-bubble' && drag.id === source.id ? drag.preview : undefined;
                  const bubble = position ? {
                    ...source, ...position,
                    tailX: source.tailX + position.x - source.x,
                    tailY: source.tailY + position.y - source.y,
                  } : source;
                  const cx = bubble.x * pageW;
                  const cy = bubble.y * pageH;
                  const rx = (bubble.width * pageW) / 2;
                  const ry = (bubble.height * pageH) / 2;
                  const tx = bubble.tailX * pageW;
                  const ty = bubble.tailY * pageH;
                  const selected = selection?.kind === 'bubble' && selection.id === bubble.id;
                  const isInlineEditing = inlineEdit?.kind === 'bubble' && inlineEdit.id === bubble.id;
                  const isTransparentFill = !bubble.fillColor || bubble.fillColor === 'transparent';
                  const strokeColor = bubble.strokeWidth > 0 ? bubble.strokeColor : 'none';
                  const strokeW = bubble.strokeWidth;

                  let localTx = tx;
                  let localTy = ty;
                  if (bubble.rotation) {
                    const rad = (-bubble.rotation * Math.PI) / 180;
                    const dx = tx - cx;
                    const dy = ty - cy;
                    localTx = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
                    localTy = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
                  }

                  const hasCustomImage = Boolean(bubble.customImageUrl);
                  const model = buildComicBubbleRenderModel(cx, cy, rx, ry, bubble.shape, bubble.id, {
                    enabled: !hasCustomImage && bubble.hasTail && !isTransparentFill,
                    tx: localTx,
                    ty: localTy,
                  });
                  const textBox = resolveBubbleTextBox(bubble, cx, cy, rx, ry);
                  const layout = resolveComicBubbleTextLayout(bubble, textBox);

                  const resizeHandles: Array<{ dir: ResizeHandleDir; hx: number; hy: number; cursor: string }> = [
                    { dir: 'nw', hx: cx - rx, hy: cy - ry, cursor: 'cursor-nwse-resize' },
                    { dir: 'n', hx: cx, hy: cy - ry, cursor: 'cursor-ns-resize' },
                    { dir: 'ne', hx: cx + rx, hy: cy - ry, cursor: 'cursor-nesw-resize' },
                    { dir: 'e', hx: cx + rx, hy: cy, cursor: 'cursor-ew-resize' },
                    { dir: 'se', hx: cx + rx, hy: cy + ry, cursor: 'cursor-nwse-resize' },
                    { dir: 's', hx: cx, hy: cy + ry, cursor: 'cursor-ns-resize' },
                    { dir: 'sw', hx: cx - rx, hy: cy + ry, cursor: 'cursor-nesw-resize' },
                    { dir: 'w', hx: cx - rx, hy: cy, cursor: 'cursor-ew-resize' },
                  ];

                  return (
                    <g
                      key={layerNode.id}
                      style={layerStyle}
                      className={eff.locked ? 'pointer-events-none' : 'pointer-events-auto cursor-move'}
                      onDoubleClick={event => {
                        if (eff.locked) return;
                        event.preventDefault();
                        event.stopPropagation();
                        onSelect({ kind: 'bubble', id: bubble.id });
                        openInlineEdit({ kind: 'bubble', id: bubble.id, value: bubble.text });
                      }}
                      onPointerDown={event => {
                        if (isPanningMode || activeTool !== 'select' || eff.locked || event.button !== 0) return;
                        event.stopPropagation();
                        onSelect({ kind: 'bubble', id: bubble.id });
                        if (event.detail >= 2 || checkDoubleTap(`bubble:${bubble.id}`, event.clientX, event.clientY)) {
                          event.preventDefault();
                          openInlineEdit({ kind: 'bubble', id: bubble.id, value: bubble.text });
                          return;
                        }
                        const pt = toNormalizedPoint(event.clientX, event.clientY);
                        stageRef.current?.setPointerCapture?.(event.pointerId);
                        setDrag({
                          kind: 'move-bubble',
                          id: bubble.id,
                          dx: pt.x - bubble.x,
                          dy: pt.y - bubble.y,
                        });
                      }}
                    >
                      <g transform={bubble.rotation ? `rotate(${bubble.rotation} ${cx} ${cy})` : undefined}>
                        {hasCustomImage ? (
                          <g
                            transform={(bubble.flipX || bubble.flipY)
                              ? `translate(${cx} ${cy}) scale(${bubble.flipX ? -1 : 1} ${bubble.flipY ? -1 : 1}) translate(${-cx} ${-cy})`
                              : undefined}
                          >
                            <image
                              href={bubble.customImageUrl}
                              x={cx - rx}
                              y={cy - ry}
                              width={rx * 2}
                              height={ry * 2}
                              preserveAspectRatio="none"
                            />
                          </g>
                        ) : (
                          <>
                            {model.radialLines && strokeW > 0 && (
                              <g opacity={0.72}>
                                {model.radialLines.map((seg, idx) => (
                                  <line
                                    key={idx}
                                    x1={seg.x1}
                                    y1={seg.y1}
                                    x2={seg.x2}
                                    y2={seg.y2}
                                    stroke={strokeColor}
                                    strokeWidth={Math.max(1, strokeW * 0.42)}
                                    strokeLinecap="round"
                                  />
                                ))}
                              </g>
                            )}

                            {model.tailPath && strokeW > 0 && model.strokeBody && (
                              <path
                                d={model.tailPath}
                                fill="none"
                                stroke={strokeColor}
                                strokeWidth={strokeW * 2}
                                strokeLinejoin="round"
                                strokeLinecap="round"
                              />
                            )}
                            {strokeW > 0 && model.strokeBody && (
                              <path
                                d={model.bodyPath}
                                fill="none"
                                stroke={strokeColor}
                                strokeWidth={isTransparentFill ? strokeW : strokeW * 2}
                                strokeLinejoin="round"
                                strokeLinecap="round"
                              />
                            )}
                            {model.tailPath && !isTransparentFill && (
                              <path d={model.tailPath} fill={bubble.fillColor} stroke="none" />
                            )}
                            {!isTransparentFill && (
                              <path d={model.bodyPath} fill={bubble.fillColor} stroke="none" />
                            )}

                            {model.trailPaths && model.trailPaths.map((tp, idx) => (
                              <g key={idx}>
                                {strokeW > 0 && (
                                  <path d={tp} fill="none" stroke={strokeColor} strokeWidth={strokeW * 1.6} strokeLinejoin="round" />
                                )}
                                {!isTransparentFill && (
                                  <path d={tp} fill={bubble.fillColor} stroke="none" />
                                )}
                              </g>
                            ))}

                            {model.overrunLines && strokeW > 0 && (
                              <g>
                                {model.overrunLines.map((seg, idx) => (
                                  <line
                                    key={idx}
                                    x1={seg.x1}
                                    y1={seg.y1}
                                    x2={seg.x2}
                                    y2={seg.y2}
                                    stroke={strokeColor}
                                    strokeWidth={Math.max(1.2, strokeW * 0.85)}
                                    strokeLinecap="round"
                                    opacity={0.92}
                                  />
                                ))}
                              </g>
                            )}
                          </>
                        )}

                        {!isInlineEditing && (
                          <g transform={`translate(${textBox.cx} ${textBox.cy})`}>
                            <ComicTextArtwork item={bubble} layout={layout} />
                          </g>
                        )}

                        {layout.overflow && !isInlineEditing && (
                          <OverflowMark x={textBox.x + textBox.width} y={textBox.y} invZ={invZ} />
                        )}

                        {/* PS 自由变换框：蓝色选框 + 8 方向缩放柄 + 顶部旋转柄 */}
                        {selected && !eff.locked && !isInlineEditing && (
                          <g>
                            <rect
                              x={cx - rx}
                              y={cy - ry}
                              width={rx * 2}
                              height={ry * 2}
                              fill="none"
                              stroke="var(--color-indigo-500, #6366f1)"
                              strokeWidth={1.5}
                              vectorEffect="non-scaling-stroke"
                              strokeDasharray={isTransparentFill ? '6 4' : undefined}
                            />
                            {/* 顶部旋转连杆与圆柄 */}
                            <line x1={cx} y1={cy - ry} x2={cx} y2={cy - ry - 24 * invZ} stroke="var(--color-indigo-500, #6366f1)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                            <circle
                              cx={cx}
                              cy={cy - ry - 24 * invZ}
                              r={rotHandleR}
                              fill="#ffffff"
                              stroke="var(--color-indigo-500, #6366f1)"
                              strokeWidth={1.5}
                              vectorEffect="non-scaling-stroke"
                              className="cursor-grab"
                              onPointerDown={event => {
                                event.stopPropagation();
                                const pt = toNormalizedPoint(event.clientX, event.clientY);
                                const startAngle = (Math.atan2((pt.y - bubble.y) * pageH, (pt.x - bubble.x) * pageW) * 180) / Math.PI;
                                stageRef.current?.setPointerCapture?.(event.pointerId);
                                setDrag({
                                  kind: 'rotate-bubble',
                                  id: bubble.id,
                                  cx: bubble.x,
                                  cy: bubble.y,
                                  startAngle,
                                  origRotation: bubble.rotation || 0,
                                });
                              }}
                            />
                            {/* 8 方向缩放柄 */}
                            {resizeHandles.map(handle => (
                              <rect
                                key={handle.dir}
                                x={handle.hx - handleSize / 2}
                                y={handle.hy - handleSize / 2}
                                width={handleSize}
                                height={handleSize}
                                rx={2 * invZ}
                                fill="#ffffff"
                                stroke="var(--color-indigo-500, #6366f1)"
                                strokeWidth={1.5}
                                vectorEffect="non-scaling-stroke"
                                className={handle.cursor}
                                onPointerDown={event => {
                                  event.stopPropagation();
                                  const pt = toNormalizedPoint(event.clientX, event.clientY);
                                  stageRef.current?.setPointerCapture?.(event.pointerId);
                                  setDrag({
                                    kind: 'resize-bubble',
                                    id: bubble.id,
                                    handle: handle.dir,
                                    startPoint: pt,
                                    origX: bubble.x,
                                    origY: bubble.y,
                                    origW: bubble.width,
                                    origH: bubble.height,
                                  });
                                }}
                              />
                            ))}
                          </g>
                        )}
                      </g>

                      {selected && !eff.locked && !hasCustomImage && bubble.hasTail && model.supportsTail && !isTransparentFill && (
                        <circle
                          cx={tx}
                          cy={ty}
                          r={Math.max(8.5, rotHandleR)}
                          aria-label={t('气泡尾巴')}
                          fill="#f59e0b"
                          stroke="#ffffff"
                          strokeWidth={2.5}
                          className="cursor-grab"
                          onPointerDown={event => {
                            event.stopPropagation();
                            stageRef.current?.setPointerCapture?.(event.pointerId);
                            setDrag({ kind: 'move-bubble-tail', id: bubble.id });
                          }}
                        />
                      )}
                    </g>
                  );
                }

                if (layerNode.kind === 'text' && layerNode.refId) {
                  const item = textMap.get(layerNode.refId);
                  if (!item) return null;
                  const moving = drag?.kind === 'move-text' && drag.id === item.id ? drag : undefined;
                  const cx = (moving?.preview ?? item).x * pageW;
                  const cy = (moving?.preview ?? item).y * pageH;
                  const layout = resolveComicTextLayout(moving?.preview ? { ...item, ...moving.preview } : item, pageW, pageH);
                  const boxW = Math.max(28 * invZ, layout.width);
                  const boxH = Math.max(24 * invZ, layout.height);
                  const selected = selection?.kind === 'text' && selection.id === item.id;
                  const isInlineEditing = inlineEdit?.kind === 'text' && inlineEdit.id === item.id;
                  return (
                    <g
                      key={layerNode.id}
                      style={layerStyle}
                      transform={`translate(${cx} ${cy}) rotate(${item.rotation})`}
                      className={eff.locked ? 'pointer-events-none' : 'pointer-events-auto cursor-move'}
                      onDoubleClick={event => {
                        if (eff.locked) return;
                        event.preventDefault();
                        event.stopPropagation();
                        onSelect({ kind: 'text', id: item.id });
                        openInlineEdit({ kind: 'text', id: item.id, value: item.text });
                      }}
                      onPointerDown={event => {
                        if (isPanningMode || activeTool !== 'select' || eff.locked || event.button !== 0) return;
                        event.stopPropagation();
                        onSelect({ kind: 'text', id: item.id });
                        if (event.detail >= 2 || checkDoubleTap(`text:${item.id}`, event.clientX, event.clientY)) {
                          event.preventDefault();
                          openInlineEdit({ kind: 'text', id: item.id, value: item.text });
                          return;
                        }
                        const pt = toNormalizedPoint(event.clientX, event.clientY);
                        stageRef.current?.setPointerCapture?.(event.pointerId);
                        setDrag({ kind: 'move-text', id: item.id, dx: pt.x - item.x, dy: pt.y - item.y });
                      }}
                    >
                      {!isInlineEditing && (
                        <>
                          <rect
                            x={-boxW / 2} y={-boxH / 2} width={boxW} height={boxH} rx={3 * invZ}
                            fill="transparent"
                            stroke={selected && !eff.locked ? COMIC_ACCENT_COLOR : 'none'}
                            strokeWidth={1.25} vectorEffect="non-scaling-stroke" strokeDasharray="4 3"
                          />
                          <ComicTextArtwork item={item} layout={layout} />
                          {!layout.lines.length && selected && (
                            <text textAnchor="middle" dominantBaseline="central" fontSize={14 * invZ} fill={COMIC_ACCENT_COLOR}>
                              {t('文字')}
                            </text>
                          )}
                          {layout.overflow && (
                            <OverflowMark x={Math.min(boxW / 2, 44 * invZ)} y={-Math.min(boxH / 2, 44 * invZ)} invZ={invZ} />
                          )}
                        </>
                      )}
                    </g>
                  );
                }

                if (layerNode.kind === 'sticker' && layerNode.refId) {
                  // 旧贴纸仅做只读容错渲染，不再提供画布交互编辑入口
                  const sticker = stickerMap.get(layerNode.refId);
                  if (!sticker) return null;
                  return (
                    <g key={layerNode.id} style={layerStyle} className="pointer-events-none">
                      {renderStickerSvg(sticker, pageW, pageH)}
                    </g>
                  );
                }
                return null;
              })}

              {drag?.kind === 'move-text' && drag.preview && drag.snapped && (
                <g transform={`translate(${drag.preview.x * pageW} ${drag.preview.y * pageH}) scale(${invZ})`}
                  stroke={COMIC_ACCENT_COLOR} strokeWidth={2} fill="none">
                  <circle r={18} />
                  <path d="M-26 0h12 M14 0h12 M0 -26v12 M0 14v12" />
                </g>
              )}

              {/* 页边距安全框虚线辅助线（仅画布编辑态可见，不进入导出） */}
              {showMarginGuides && (resolvedMargins.marginX > 0.001 || resolvedMargins.marginY > 0.001) && (
                <rect
                  x={resolvedMargins.marginX * pageW}
                  y={resolvedMargins.marginY * pageH}
                  width={(1 - resolvedMargins.marginX * 2) * pageW}
                  height={(1 - resolvedMargins.marginY * 2) * pageH}
                  fill="none"
                  stroke={isMonochrome ? '#9ca3af' : 'var(--color-indigo-400, #818cf8)'}
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray="5 4"
                  opacity={0.42}
                  pointerEvents="none"
                />
              )}

              {panelsLayerProps.visible && avoidingPanel && (
                <AvoidanceGuide panels={draft.panels} active={avoidingPanel} pageW={pageW} pageH={pageH}
                  gutterX={resolvedGutters.gutterX} gutterY={resolvedGutters.gutterY} />
              )}
              {panelsLayerProps.visible && activeTool === 'select' && selectedPanel && !isAiFreeLayout && (
                <BleedGuide panel={selectedPanel} pageW={pageW} pageH={pageH} />
              )}

              {/* 纸边与加格引导线使用主题色，格间对齐和等距测量沿用紫色。 */}
              {snapGuides.map((g, idx) => {
                const x1 = g.a.x * pageW;
                const y1 = g.a.y * pageH;
                const x2 = g.b.x * pageW;
                const y2 = g.b.y * pageH;
                const isVert = Math.abs(x1 - x2) < 0.5;
                return (
                  <g key={`sg-${idx}`} stroke={g.bleed || drag?.kind === 'draw-panel' ? COMIC_ACCENT_COLOR : '#a855f7'} strokeWidth={1.75} fill="none">
                    <line x1={x1} y1={y1} x2={x2} y2={y2} strokeDasharray={g.measure || g.bleed ? undefined : '5 4'} vectorEffect={g.bleed ? 'non-scaling-stroke' : undefined} />
                    {g.measure && (
                      <>
                        <line x1={x1 - (isVert ? 4 : 0)} y1={y1 - (isVert ? 0 : 4)} x2={x1 + (isVert ? 4 : 0)} y2={y1 + (isVert ? 0 : 4)} />
                        <line x1={x2 - (isVert ? 4 : 0)} y1={y2 - (isVert ? 0 : 4)} x2={x2 + (isVert ? 4 : 0)} y2={y2 + (isVert ? 0 : 4)} />
                      </>
                    )}
                  </g>
                );
              })}

              {/* 旋转时居中显示实时度数标尺 */}
              {rotationBadge && (
                <g transform={`translate(${rotationBadge.cx} ${rotationBadge.cy})`}>
                  <rect x={-26} y={-13} width={52} height={26} rx={6} fill="rgba(15, 23, 42, 0.88)" stroke="#a5b4fc" strokeWidth={1.5} />
                  <text x={0} y={0} textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={700} fill="#ffffff">
                    {Math.round(((rotationBadge.angle % 360) + 360) % 360)}°
                  </text>
                </g>
              )}

              {drag?.kind === 'draw-panel' && (
                <rect
                  x={Math.min(drag.startPoint.x, drag.currentPoint.x) * pageW}
                  y={Math.min(drag.startPoint.y, drag.currentPoint.y) * pageH}
                  width={Math.abs(drag.currentPoint.x - drag.startPoint.x) * pageW}
                  height={Math.abs(drag.currentPoint.y - drag.startPoint.y) * pageH}
                  fill={drawPanelAsOverlay ? 'rgba(217, 119, 6, 0.14)' : 'rgba(79,70,229,0.12)'}
                  stroke={drawPanelAsOverlay ? '#d97706' : 'var(--color-indigo-500, #6366f1)'}
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray="8 5"
                />
              )}

              {/* 切割工具边界高亮 + 严格贯穿候选择切缝预演 */}
              {activeTool === 'slice' && (() => {
                const hoverPanel = cutHover ? editableCutPanels.find(item => item.id === cutHover.panelId) : undefined;
                const isDragging = drag?.kind === 'slice';
                const previewGutterPx = draft.gutterPx;
                return (
                  <g>
                    {hoverPanel && cutHover && (() => {
                      const edgeA = hoverPanel.points[cutHover.edgeIndex];
                      const edgeB = hoverPanel.points[(cutHover.edgeIndex + 1) % hoverPanel.points.length];
                      if (!edgeA || !edgeB) return null;
                      return (
                        <line
                          x1={edgeA.x * pageW}
                          y1={edgeA.y * pageH}
                          x2={edgeB.x * pageW}
                          y2={edgeB.y * pageH}
                          stroke="#ef4444"
                          strokeWidth={3}
                          vectorEffect="non-scaling-stroke"
                          opacity={0.72}
                          strokeLinecap="round"
                        />
                      );
                    })()}
                    {isDragging && (
                      <>
                        <line
                          x1={drag.startPoint.x * pageW}
                          y1={drag.startPoint.y * pageH}
                          x2={drag.currentPoint.x * pageW}
                          y2={drag.currentPoint.y * pageH}
                          stroke="#ef4444"
                          strokeWidth={1.5}
                          vectorEffect="non-scaling-stroke"
                          strokeDasharray="6 4"
                          strokeLinecap="round"
                        />
                        <circle cx={drag.startPoint.x * pageW} cy={drag.startPoint.y * pageH} vectorEffect="non-scaling-stroke" r={5 * invZ} fill="#ef4444" stroke="#ffffff" strokeWidth={1.5} />
                        <circle cx={drag.currentPoint.x * pageW} cy={drag.currentPoint.y * pageH} vectorEffect="non-scaling-stroke" r={5 * invZ} fill="#ef4444" stroke="#ffffff" strokeWidth={1.5} />
                      </>
                    )}
                    {isDragging && sliceEvaluations.map(evaluation => {
                      const entryX = evaluation.entry.x * pageW;
                      const entryY = evaluation.entry.y * pageH;
                      const exitX = evaluation.exit.x * pageW;
                      const exitY = evaluation.exit.y * pageH;
                      return (
                        <g key={`slice-preview-${evaluation.panelId}`}>
                          {previewGutterPx > 0 && (
                            <line
                              x1={entryX}
                              y1={entryY}
                              x2={exitX}
                              y2={exitY}
                              stroke="#ef4444"
                              strokeWidth={previewGutterPx}
                              opacity={0.18}
                              strokeLinecap="butt"
                            />
                          )}
                          <line
                            x1={entryX}
                            y1={entryY}
                            x2={exitX}
                            y2={exitY}
                            stroke="#ef4444"
                            strokeWidth={1.2}
                            strokeDasharray="5 4"
                            opacity={0.75}
                          />
                          <circle cx={entryX} cy={entryY} vectorEffect="non-scaling-stroke" r={5 * invZ} fill="#ffffff" stroke="#ef4444" strokeWidth={2} />
                          <circle cx={exitX} cy={exitY} vectorEffect="non-scaling-stroke" r={5 * invZ} fill="#ffffff" stroke="#ef4444" strokeWidth={2} />
                        </g>
                      );
                    })}
                    {cutHover && (
                      cutHover.isVertex ? (
                        <g>
                          <circle cx={cutHover.point.x * pageW} cy={cutHover.point.y * pageH} vectorEffect="non-scaling-stroke" r={12 * invZ} fill="#ef4444" opacity={0.18} className="animate-pulse" />
                          <circle cx={cutHover.point.x * pageW} cy={cutHover.point.y * pageH} vectorEffect="non-scaling-stroke" r={8 * invZ} fill="none" stroke="#ef4444" strokeWidth={2.5} />
                          <circle cx={cutHover.point.x * pageW} cy={cutHover.point.y * pageH} vectorEffect="non-scaling-stroke" r={4 * invZ} fill="#ef4444" stroke="#ffffff" strokeWidth={1.5} />
                        </g>
                      ) : (
                        <circle cx={cutHover.point.x * pageW} cy={cutHover.point.y * pageH} vectorEffect="non-scaling-stroke" r={6.5 * invZ} fill="#ffffff" stroke="#ef4444" strokeWidth={2.5} />
                      )
                    )}
                  </g>
                );
              })()}

              {/* 魔棒气泡洗白 / LaMa 智能消除：实时画布预览（仅编辑态叠加，不进入导出） */}
              {drag?.kind === 'bubble-clean-rect' && (() => {
                if (drag?.kind !== 'bubble-clean-rect') return null;
                const distPx = Math.hypot(
                  (drag.current.x - drag.start.x) * pageW,
                  (drag.current.y - drag.start.y) * pageH,
                );
                if (distPx < 10 * invZ) return null;
                return (
                  <rect
                    x={Math.min(drag.start.x, drag.current.x) * pageW}
                    y={Math.min(drag.start.y, drag.current.y) * pageH}
                    width={Math.abs(drag.current.x - drag.start.x) * pageW}
                    height={Math.abs(drag.current.y - drag.start.y) * pageH}
                    fill="rgba(99,102,241,0.12)"
                    stroke="var(--nai-accent,#6366f1)"
                    strokeWidth={Math.max(1.5, 2 / Math.max(0.3, zoom))}
                    strokeDasharray={`${6 / Math.max(0.3, zoom)} ${4 / Math.max(0.3, zoom)}`}
                  />
                );
              })()}
              {drag?.kind === 'lama-erase' && (() => {
                if (drag?.kind !== 'lama-erase' || drag.points.length === 0) return null;
                const first = drag.points[0];
                if (drag.points.length === 1) {
                  return (
                    <g data-lama-preview="true">
                      <circle
                        cx={first.x * pageW}
                        cy={first.y * pageH}
                        r={brushSize / 2}
                        fill="rgba(217,70,239,0.58)"
                        stroke="rgba(255,255,255,0.9)"
                        strokeWidth={Math.max(1.5, 2 * invZ)}
                      />
                    </g>
                  );
                }
                const ptsStr = drag.points.map(pt => `${pt.x * pageW},${pt.y * pageH}`).join(' ');
                return (
                  <g data-lama-preview="true">
                    <polyline
                      points={ptsStr}
                      stroke="rgba(255,255,255,0.75)"
                      strokeWidth={brushSize + Math.max(3, 4 * invZ)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                    <polyline
                      points={ptsStr}
                      stroke="rgba(217,70,239,0.62)"
                      strokeWidth={brushSize}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  </g>
                );
              })()}
            </svg>

            {activeTool === 'select' && selectedPanel && !selectedPanel.locked && !panelsLayerProps.locked && (() => {
              const normBounds = getPanelBoundingBox(selectedPanel.points, 1, 1);
              const aspect = pageW / pageH;
              const center = { x: normBounds.cx, y: normBounds.cy };
              const rotHandleNorm = rotatePointAround(
                { x: normBounds.cx, y: Math.max(0.015, normBounds.minY - 26 / pageH) },
                center,
                selectedPanel.rotation,
                aspect,
              );
              return (
                <div className="pointer-events-none absolute inset-0 z-20">
                  {selectedPanel.anchors
                    .map((anchor, idx) => ({ anchor, number: idx + 1 }))
                    .filter(({ anchor }) => anchor.enabled && (anchor.kind !== 'bubble' || draft.dialogueMode === 'ai-bubble'))
                    .map(({ anchor, number }) => {
                      const localPt = {
                        x: normBounds.minX + anchor.x * normBounds.width,
                        y: normBounds.minY + anchor.y * normBounds.height,
                      };
                      const rotated = rotatePointAround(localPt, center, selectedPanel.rotation, aspect);
                      const isSelected = selection?.kind === 'panel-anchor' && selection.panelId === selectedPanel.id && selection.id === anchor.id;
                      const meta = ANCHOR_META[anchor.kind];
                      const KindIcon = meta.icon;
                      const caption = getComicAnchorCanvasCaption(anchor, number, t);
                      const labelAbove = rotated.y > 0.88;
                      return (
                        <button
                          key={anchor.id}
                          type="button"
                          data-anchor-kind={anchor.kind}
                          data-anchor-index={number}
                          data-selected={isSelected ? 'true' : undefined}
                          aria-label={`${t('画布定位点')} ${anchor.label?.trim() || caption}`}
                          aria-pressed={isSelected}
                          title={`${number}. ${caption} (${anchor.x.toFixed(2)}, ${anchor.y.toFixed(2)})`}
                          onPointerDown={event => {
                            if (isPanningMode || event.button !== 0) return;
                            event.stopPropagation();
                            onSelect({ kind: 'panel-anchor', panelId: selectedPanel.id, id: anchor.id });
                            const pointerStart = toNormalizedPoint(event.clientX, event.clientY);
                            stageRef.current?.setPointerCapture?.(event.pointerId);
                            setDrag({
                              kind: 'move-anchor',
                              panelId: selectedPanel.id,
                              anchorId: anchor.id,
                              startClientX: event.clientX,
                              startClientY: event.clientY,
                              grabOffsetX: rotated.x - pointerStart.x,
                              grabOffsetY: rotated.y - pointerStart.y,
                              origAutoPosition: anchor.autoPosition,
                              origAnchorX: anchor.x,
                              origAnchorY: anchor.y,
                              moved: false,
                            });
                          }}
                          onKeyDown={event => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              onSelect({ kind: 'panel-anchor', panelId: selectedPanel.id, id: anchor.id });
                            }
                          }}
                          style={{ left: `${rotated.x * 100}%`, top: `${rotated.y * 100}%`, transform: 'translate(-50%, -50%)' }}
                          className="pointer-events-auto absolute h-6 w-6 cursor-grab rounded-full p-0"
                        >
                          <span
                            className={`w-6 h-6 rounded-full border-2 border-white shadow-md flex items-center justify-center text-white transition-transform ${meta.pinClass} ${
                              isSelected ? 'ring-2 ring-offset-1 ring-slate-900/80 dark:ring-white scale-110' : ''
                            }`}
                          >
                            <KindIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                          <span
                            className={`absolute left-1/2 -translate-x-1/2 ${labelAbove ? 'bottom-full mb-1' : 'top-full mt-1'} px-1.5 py-0.5 rounded-full text-[11px] leading-tight font-medium whitespace-nowrap max-w-[108px] flex items-center gap-1 shadow-sm pointer-events-auto ${
                              isSelected ? 'bg-slate-900 text-white ring-1 ring-white/80' : 'bg-slate-900/80 text-white/95'
                            }`}
                          >
                            <span className="font-bold shrink-0">{number}</span>
                            <span className="truncate">{caption}</span>
                          </span>
                        </button>
                      );
                    })}

                  {selectedPanel.points.map((vertex, idx) => {
                    const next = selectedPanel.points[(idx + 1) % selectedPanel.points.length];
                    const rotatedVertex = rotatePointAround(vertex, center, selectedPanel.rotation, aspect);
                    const rotatedNext = rotatePointAround(next, center, selectedPanel.rotation, aspect);
                    const rotatedMid = {
                      x: (rotatedVertex.x + rotatedNext.x) / 2,
                      y: (rotatedVertex.y + rotatedNext.y) / 2,
                    };
                    const edgeCursor = resolvePanelEdgeResizeCursor(rotatedVertex, rotatedNext, aspect);
                    return (
                      <button
                        key={`edge-${idx}`}
                        type="button"
                        aria-label={t('拖动第 {0} 条边调大小', [idx + 1])}
                        title={t('拖动整条边调整画格宽窄')}
                        onPointerDown={event => {
                          if (isPanningMode || event.button !== 0) return;
                          event.stopPropagation();
                          const pt = toNormalizedPoint(event.clientX, event.clientY);
                          stageRef.current?.setPointerCapture?.(event.pointerId);
                          setDrag({
                            kind: 'edge',
                            panelId: selectedPanel.id,
                            edgeIndex: idx,
                            startPoint: pt,
                            origPoints: selectedPanel.points.map(p => ({ ...p })),
                            rotation: selectedPanel.rotation || 0,
                            origSiblings: draft.panels
                              .filter(p => p.id !== selectedPanel.id)
                              .map(p => ({
                                id: p.id,
                                points: p.points.map(ptItem => ({ ...ptItem })),
                                locked: p.locked,
                                inset: p.inset,
                                rotation: p.rotation,
                              })),
                          });
                        }}
                        style={{ left: `${rotatedMid.x * 100}%`, top: `${rotatedMid.y * 100}%` }}
                        className={`group pointer-events-auto absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center bg-transparent ${edgeCursor}`}
                      >
                        <span className="h-2 w-2 rounded-[2px] border border-indigo-500 bg-white transition group-hover:scale-125" />
                      </button>
                    );
                  })}

                  {selectedPanel.points.map((vertex, idx) => {
                    const rotated = rotatePointAround(vertex, center, selectedPanel.rotation, aspect);
                    const isRectCorner = !allowFreeVertexEdit && !selectedPanel.rotation && isAxisAlignedRectangle(selectedPanel.points);
                    return (
                      <button
                        key={`vertex-${idx}`}
                        type="button"
                        aria-label={isRectCorner ? t('拖动第 {0} 个角缩放画格', [idx + 1]) : t('拖动第 {0} 个顶点调斜角', [idx + 1])}
                        onPointerDown={event => {
                          if (isPanningMode || event.button !== 0) return;
                          event.stopPropagation();
                          const pt = toNormalizedPoint(event.clientX, event.clientY);
                          stageRef.current?.setPointerCapture?.(event.pointerId);
                          setDrag({
                            kind: 'vertex',
                            panelId: selectedPanel.id,
                            vertexIndex: idx,
                            startPoint: pt,
                            origPoints: selectedPanel.points.map(p => ({ ...p })),
                            rotation: selectedPanel.rotation || 0,
                          });
                        }}
                        style={{ left: `${rotated.x * 100}%`, top: `${rotated.y * 100}%` }}
                        className={`group pointer-events-auto absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 ${isRectCorner ? 'cursor-nwse-resize' : 'cursor-grab'} items-center justify-center bg-transparent`}
                      >
                        <span className="h-2 w-2 rounded-[2px] border border-indigo-500 bg-white transition group-hover:scale-125" />
                      </button>
                    );
                  })}

                  {(selectedPanel.inset || allowFreeVertexEdit || Boolean(selectedPanel.rotation)) && (
                    <button
                      type="button"
                      aria-label={t('旋转分镜格')}
                      title={t('拖动旋转分镜格（Shift 按 15° 吸附）')}
                      onPointerDown={event => {
                        if (isPanningMode || event.button !== 0) return;
                        event.stopPropagation();
                        const pt = toNormalizedPoint(event.clientX, event.clientY);
                        const startAngle = (Math.atan2((pt.y - normBounds.cy) * pageH, (pt.x - normBounds.cx) * pageW) * 180) / Math.PI;
                        stageRef.current?.setPointerCapture?.(event.pointerId);
                        setDrag({
                          kind: 'rotate-panel',
                          panelId: selectedPanel.id,
                          cx: normBounds.cx,
                          cy: normBounds.cy,
                          startAngle,
                          origRotation: selectedPanel.rotation || 0,
                        });
                      }}
                      style={{ left: `${rotHandleNorm.x * 100}%`, top: `${rotHandleNorm.y * 100}%` }}
                      className="group pointer-events-auto absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full bg-transparent"
                    >
                      <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full border border-indigo-500 bg-white text-indigo-500 transition group-hover:scale-110">
                        <RotateCw className="h-2.5 w-2.5" aria-hidden="true" />
                      </span>
                    </button>
                  )}
                </div>
              );
            })()}

            {/* 拖动期间收起快捷栏，结束后按新的尾巴方向定位。 */}
            {activeFloatingBubble && !inlineEdit && !drag && activeTool === 'select' && (
              <ComicBubbleFloatingBar
                fb={activeFloatingBubble}
                viewportRef={scrollRef}
                pageWidth={displayW}
                pageHeight={displayH}
                dialogueMode={draft.dialogueMode}
                onUpdateBubble={onUpdateBubble}
                onDuplicateBubble={onDuplicateBubble}
                onDeleteBubble={onDeleteBubble}
              />
            )}

            {inlineEdit && inlineItem && inlineItem.text === inlineEdit.value && (
              <ComicCanvasInlineEditor
                key={`${draft.id}:${inlineEdit.kind}:${inlineEdit.id}:${inlineEdit.token ?? ''}`}
                item={inlineItem}
                candidates={inlineEdit.candidates}
                textareaRef={inlineTextareaRef}
                pageW={pageW}
                pageH={pageH}
                zoom={zoom}
                onUndoPlacement={inlineEdit.token !== undefined ? onUndo : undefined}
                onClose={value => {
                  if (value !== undefined) {
                    if (inlineEdit.kind === 'bubble') onEditBubbleText(inlineEdit.id, value, true);
                    else onEditFreeText(inlineEdit.id, value, true);
                  }
                  setInlineEdit(null);
                  if (inlineEdit.token !== undefined) onInlineEditClosed?.(inlineEdit.token);
                }}
              />
            )}
          </div>
        </div>
      </div>

      {/* 轻量化右键快捷菜单：围绕选定画格与高频画布操作提供就手动作，不常驻额外面板 */}
      {contextMenu && (
        <ComicCanvasContextMenu
          onMenuPreview={onMenuPreview}
          contextMenu={contextMenu}
          pageW={pageW}
          pageH={pageH}
          selectedPanel={selectedPanel}
          dialogueMode={draft.dialogueMode}
          isAiFreeLayout={isAiFreeLayout}
          canUndo={canUndo}
          canRedo={canRedo}
          onClose={() => setContextMenu(null)}
          onTogglePanelOverlay={onTogglePanelOverlay}
          onTogglePanelBorderless={onTogglePanelBorderless}
          onSetPanelBleed={onSetPanelBleed}
          onAddBreakout={onAddBreakout}
          onSelectTool={onSelectTool}
          onBringPanelOrder={onBringPanelOrder}
          onDuplicatePanel={onDuplicatePanel}
          onDeletePanel={onDeletePanel}
          onZoomFit={onZoomFit}
          onZoomChange={onZoomChange}
          onUndo={onUndo}
          onRedo={onRedo}
        />
      )}
    </div>
  );
};

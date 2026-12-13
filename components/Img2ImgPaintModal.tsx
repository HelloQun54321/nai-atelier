import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Brush,
  Check,
  Circle,
  Crop,
  Crosshair,
  Droplet,
  Eraser,
  Eye,
  EyeOff,
  FilePlus2,
  FlipHorizontal2,
  FlipVertical2,
  Lasso,
  Layers,
  Merge,
  Minus,
  PaintBucket,
  Pipette,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Shapes,
  Slash,
  SlidersHorizontal,
  Square,
  SquareDashed,
  Stamp,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { t, useLanguage } from '../services/i18n';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { isTopmostModal, useModalA11y } from './useModalA11y';
import {
  applyBoxBlurStamp,
  applyCloneStampSegment,
  BrushTip,
  clampCropRectToAspect,
  clearSelectionOnLayer,
  clonePaintLayers,
  commitFloatingSelection,
  createPaintCanvas,
  CROP_ASPECT_PRESETS,
  cropPaintLayers,
  CropRect,
  drawBrushSegment,
  drawShapeOnContext,
  flattenLayers,
  floodFillImageData,
  hexToRgba,
  Img2ImgPaintProject,
  liftSelectionFromLayer,
  PaintLayerData,
  PaintTool,
  rgbaToHex,
  SelectionState,
  ShapeKind,
  snapCropRectToValidSize,
  transformPaintLayers,
} from '../services/img2imgCanvasEngine';

export interface Img2ImgPaintModalProps {
  open: boolean;
  /** 已有底图 DataURL；为空时直接进入「新建空白画布」起稿或按 defaultWidth/defaultHeight 创建。 */
  baseImage: string | null;
  /** 同一会话内保留的多图层工程态，二次打开画板不压平图层。 */
  initialProject?: Img2ImgPaintProject | null;
  /** 打开时是否直接弹出新建画布尺寸选择。 */
  startWithBlankPicker?: boolean;
  defaultWidth?: number;
  defaultHeight?: number;
  onClose: () => void;
  onSave: (result: {
    dataUrl: string;
    width: number;
    height: number;
    project: Img2ImgPaintProject;
    isBlankCreated: boolean;
  }) => void | Promise<void>;
}

interface HistorySnapshot {
  width: number;
  height: number;
  layers: PaintLayerData[];
  activeLayerId: string;
}

type BlankBackground = 'white' | 'gray' | 'transparent';
type CropHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move';
type SelectionHandle = 'nw' | 'ne' | 'sw' | 'se' | 'move';

const MAX_HISTORY = 30;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 8;

const BLANK_SIZE_PRESETS = [
  { label: '832 × 1216', width: 832, height: 1216 },
  { label: '1216 × 832', width: 1216, height: 832 },
  { label: '1024 × 1024', width: 1024, height: 1024 },
  { label: '1024 × 1536', width: 1024, height: 1536 },
  { label: '1536 × 1024', width: 1536, height: 1024 },
];

const QUICK_PALETTE = [
  '#111827', '#ffffff', '#6b7280', '#ef4444',
  '#f97316', '#eab308', '#22c55e', '#06b6d4',
  '#3b82f6', '#6366f1', '#a855f7', '#ec4899',
];

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

let layerSeq = 1;
const createLayerId = () => `paint-layer-${Date.now()}-${layerSeq++}`;

/** 棋盘格背景样式（透明像素可视化）。 */
const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, rgba(148,163,184,0.28) 25%, transparent 25%), '
    + 'linear-gradient(-45deg, rgba(148,163,184,0.28) 25%, transparent 25%), '
    + 'linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.28) 75%), '
    + 'linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.28) 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
};

/** 单个图层缩略图预览。 */
const LayerThumbnail: React.FC<{ canvas: HTMLCanvasElement; revision: number }> = ({ canvas, revision }) => {
  const thumbRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const thumb = thumbRef.current;
    if (!thumb) return;
    const ctx = thumb.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, thumb.width, thumb.height);
    if (canvas.width <= 0 || canvas.height <= 0) return;
    const scale = Math.min(thumb.width / canvas.width, thumb.height / canvas.height);
    const dw = canvas.width * scale;
    const dh = canvas.height * scale;
    ctx.drawImage(canvas, (thumb.width - dw) / 2, (thumb.height - dh) / 2, dw, dh);
  }, [canvas, revision]);

  return (
    <div
      className="relative h-8 w-8 shrink-0 overflow-hidden rounded border border-gray-300/80 dark:border-gray-700 bg-white dark:bg-gray-900"
      style={CHECKERBOARD_STYLE}
    >
      <canvas ref={thumbRef} width={32} height={32} className="h-full w-full block" />
    </div>
  );
};

/** 创建带指定底色的空白多图层工程。 */
const createBlankLayers = (width: number, height: number, bg: BlankBackground): PaintLayerData[] => {
  const baseCanvas = createPaintCanvas(width, height);
  const baseCtx = baseCanvas.getContext('2d');
  if (baseCtx && bg !== 'transparent') {
    baseCtx.fillStyle = bg === 'white' ? '#ffffff' : '#808080';
    baseCtx.fillRect(0, 0, width, height);
  }
  const baseLayer: PaintLayerData = {
    id: createLayerId(),
    name: t('底图'),
    visible: true,
    opacity: 1,
    isBase: true,
    canvas: baseCanvas,
  };
  const drawLayer: PaintLayerData = {
    id: createLayerId(),
    name: t('图层 1'),
    visible: true,
    opacity: 1,
    canvas: createPaintCanvas(width, height),
  };
  return [baseLayer, drawLayer];
};

/** 计算当前活动选区经过位移与缩放后的实际包围盒。 */
const getTransformedSelectionRect = (selection: SelectionState): CropRect => ({
  x: selection.bounds.x + selection.offsetX,
  y: selection.bounds.y + selection.offsetY,
  width: Math.max(1, selection.bounds.width * selection.scaleX),
  height: Math.max(1, selection.bounds.height * selection.scaleY),
});

export const Img2ImgPaintModal: React.FC<Img2ImgPaintModalProps> = ({
  open,
  baseImage,
  initialProject = null,
  startWithBlankPicker = false,
  defaultWidth = 832,
  defaultHeight = 1216,
  onClose,
  onSave,
}) => {
  useLanguage();
  const dialogRef = useModalA11y<HTMLDivElement>(open);

  // 画布尺寸与图层状态
  const [canvasWidth, setCanvasWidth] = useState(defaultWidth);
  const [canvasHeight, setCanvasHeight] = useState(defaultHeight);
  const [layers, setLayers] = useState<PaintLayerData[]>([]);
  const [activeLayerId, setActiveLayerId] = useState<string>('');
  const [revision, setRevision] = useState(0);
  const [isBlankCreated, setIsBlankCreated] = useState(false);
  const [isLoadingBase, setIsLoadingBase] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [editingLayerName, setEditingLayerName] = useState('');

  // 工具与属性状态
  const [tool, setTool] = useState<PaintTool>('brush');
  const [color, setColor] = useState('#111827');
  const [hexInput, setHexInput] = useState('#111827');
  const [recentColors, setRecentColors] = useState<string[]>(['#111827', '#ffffff', '#ef4444', '#3b82f6']);
  const [brushTip, setBrushTip] = useState<BrushTip>('round');
  const [brushSize, setBrushSize] = useState(24);
  const [brushOpacity, setBrushOpacity] = useState(1);
  const [pressureEnabled, setPressureEnabled] = useState(true);
  const [fillTolerance, setFillTolerance] = useState(32);
  const [fillSampleAll, setFillSampleAll] = useState(true);
  const [blurSize, setBlurSize] = useState(36);
  const [blurStrength, setBlurStrength] = useState(0.55);
  const [cloneSize, setCloneSize] = useState(36);
  const [cloneOpacity, setCloneOpacity] = useState(0.9);
  const [cloneSampleAll, setCloneSampleAll] = useState(true);
  const [cloneSource, setCloneSource] = useState<{ x: number; y: number } | null>(null);
  const [cloneLiveCursor, setCloneLiveCursor] = useState<{ x: number; y: number } | null>(null);
  const [shapeKind, setShapeKind] = useState<ShapeKind>('rect');
  const [shapeFilled, setShapeFilled] = useState(false);
  const [shapeStrokeWidth, setShapeStrokeWidth] = useState(4);
  const [shapeOpacity, setShapeOpacity] = useState(1);

  // 选区与裁剪状态
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [draftSelectionRect, setDraftSelectionRect] = useState<CropRect | null>(null);
  const [draftLassoPoints, setDraftLassoPoints] = useState<{ x: number; y: number }[] | null>(null);
  const [cropRect, setCropRect] = useState<CropRect>({ x: 0, y: 0, width: defaultWidth, height: defaultHeight });
  const [cropAspectId, setCropAspectId] = useState<string>('free');

  // 视图、对比、浮层与移动端抽屉状态
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [altPressed, setAltPressed] = useState(false);
  const [isComparingOriginal, setIsComparingOriginal] = useState(false);
  const [hasOriginalImage, setHasOriginalImage] = useState(false);
  const [blankPickerOpen, setBlankPickerOpen] = useState(false);
  const [blankWidthInput, setBlankWidthInput] = useState(String(defaultWidth));
  const [blankHeightInput, setBlankHeightInput] = useState(String(defaultHeight));
  const [blankBg, setBlankBg] = useState<BlankBackground>('white');
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false, index: 0, total: 0 });
  const [cursorOverlay, setCursorOverlay] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });

  // 高频交互 refs（避免指针拖动期间频繁重渲染）
  const stageRef = useRef<HTMLDivElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const layersRef = useRef<PaintLayerData[]>([]);
  const activeLayerIdRef = useRef<string>('');
  const canvasSizeRef = useRef({ width: defaultWidth, height: defaultHeight });
  const selectionRef = useRef<SelectionState | null>(null);
  const originalBaseImgRef = useRef<HTMLImageElement | null>(null);
  const historyRef = useRef<HistorySnapshot[]>([]);
  const historyIndexRef = useRef(-1);

  // 绘图过程临时缓冲
  const strokeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const eraserBaseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cloneSourceSnapshotRef = useRef<HTMLCanvasElement | null>(null);
  const cloneOffsetRef = useRef<{ dx: number; dy: number } | null>(null);
  const isDrawingStrokeRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const shapeDragRef = useRef<{ start: { x: number; y: number }; current: { x: number; y: number } } | null>(null);
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ clientX: 0, clientY: 0, panX: 0, panY: 0 });
  const isAltPickingRef = useRef(false);
  const selectionDragRef = useRef<{
    mode: 'create-rect' | 'create-lasso' | SelectionHandle;
    startPt: { x: number; y: number };
    initialSelection?: SelectionState;
    lassoPoints?: { x: number; y: number }[];
  } | null>(null);
  const cropDragRef = useRef<{
    handle: CropHandle;
    startPt: { x: number; y: number };
    initialRect: CropRect;
  } | null>(null);

  // 同步 refs
  useEffect(() => {
    canvasSizeRef.current = { width: canvasWidth, height: canvasHeight };
  }, [canvasWidth, canvasHeight]);

  useEffect(() => {
    activeLayerIdRef.current = activeLayerId;
  }, [activeLayerId]);

  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  useEffect(() => {
    setHexInput(color);
  }, [color]);

  const activeLayer = useMemo(
    () => layers.find(layer => layer.id === activeLayerId) ?? layers[layers.length - 1] ?? null,
    [layers, activeLayerId],
  );

  const activeCropRatio = useMemo(
    () => CROP_ASPECT_PRESETS.find(item => item.id === cropAspectId)?.ratio ?? null,
    [cropAspectId],
  );

  /** 记录最近使用色（最多 8 色）。 */
  const recordRecentColor = useCallback((hex: string) => {
    const normalized = hex.toLowerCase();
    setRecentColors(prev => [normalized, ...prev.filter(item => item !== normalized)].slice(0, 8));
  }, []);

  /** 更新历史按钮状态。 */
  const syncHistoryMeta = useCallback(() => {
    const total = historyRef.current.length;
    const idx = historyIndexRef.current;
    setHistoryMeta({
      canUndo: idx > 0,
      canRedo: idx >= 0 && idx < total - 1,
      index: idx,
      total,
    });
  }, []);

  /** 重绘合成展示画布。 */
  const renderDisplay = useCallback(() => {
    const display = displayCanvasRef.current;
    if (!display) return;
    const { width, height } = canvasSizeRef.current;
    if (display.width !== width || display.height !== height) {
      display.width = width;
      display.height = height;
    }
    const ctx = display.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    if (isComparingOriginal && originalBaseImgRef.current) {
      const img = originalBaseImgRef.current;
      const scale = Math.min(width / Math.max(1, img.naturalWidth), height / Math.max(1, img.naturalHeight));
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh);
      return;
    }

    const currentLayers = layersRef.current;
    const currentActiveId = activeLayerIdRef.current;
    const currentSelection = selectionRef.current;

    for (const layer of currentLayers) {
      if (!layer.visible || layer.opacity <= 0) continue;
      ctx.save();
      ctx.globalAlpha = clamp(layer.opacity, 0, 1);
      ctx.drawImage(layer.canvas, 0, 0);

      if (layer.id === currentActiveId) {
        // 实时画笔缓冲预览
        if (isDrawingStrokeRef.current && tool === 'brush' && strokeCanvasRef.current) {
          ctx.save();
          ctx.globalAlpha = clamp(layer.opacity * brushOpacity, 0, 1);
          ctx.drawImage(strokeCanvasRef.current, 0, 0);
          ctx.restore();
        }
        // 实时几何形状预览
        if (shapeDragRef.current) {
          drawShapeOnContext(ctx, shapeKind, shapeDragRef.current.start, shapeDragRef.current.current, {
            color,
            strokeWidth: shapeStrokeWidth,
            filled: shapeKind === 'line' ? false : shapeFilled,
            opacity: layer.opacity * shapeOpacity,
          });
        }
        // 浮动选区像素预览
        if (currentSelection?.floatingCanvas) {
          const rect = getTransformedSelectionRect(currentSelection);
          ctx.drawImage(currentSelection.floatingCanvas, rect.x, rect.y, rect.width, rect.height);
        }
      }
      ctx.restore();
    }
  }, [brushOpacity, color, isComparingOriginal, shapeFilled, shapeKind, shapeOpacity, shapeStrokeWidth, tool]);

  useEffect(() => {
    renderDisplay();
  }, [renderDisplay, layers, revision, selection, canvasWidth, canvasHeight, isComparingOriginal]);

  /** 自动缩放画布以居中适配舞台视口。 */
  const fitViewport = useCallback((targetW?: number, targetH?: number) => {
    const stage = stageRef.current;
    const w = targetW ?? canvasSizeRef.current.width;
    const h = targetH ?? canvasSizeRef.current.height;
    if (!stage || w <= 0 || h <= 0) return;
    const pad = 48;
    const availW = Math.max(120, stage.clientWidth - pad);
    const availH = Math.max(120, stage.clientHeight - pad);
    const nextZoom = clamp(Math.min(availW / w, availH / h, 1.5), MIN_ZOOM, MAX_ZOOM);
    setZoom(nextZoom);
    setPan({ x: 0, y: 0 });
  }, []);

  /** 写入历史快照（上限 30 步）。 */
  const pushHistory = useCallback((
    nextWidth: number,
    nextHeight: number,
    nextLayers: PaintLayerData[],
    nextActiveLayerId: string,
  ) => {
    const snapshot: HistorySnapshot = {
      width: nextWidth,
      height: nextHeight,
      layers: clonePaintLayers(nextLayers),
      activeLayerId: nextActiveLayerId,
    };
    const truncated = historyRef.current.slice(0, historyIndexRef.current + 1);
    truncated.push(snapshot);
    while (truncated.length > MAX_HISTORY) truncated.shift();
    historyRef.current = truncated;
    historyIndexRef.current = truncated.length - 1;
    syncHistoryMeta();
  }, [syncHistoryMeta]);

  /** 将某个快照或新状态应用到画板。 */
  const applyProjectState = useCallback((
    nextWidth: number,
    nextHeight: number,
    nextLayers: PaintLayerData[],
    nextActiveId: string,
    options?: { recordHistory?: boolean; resetHistory?: boolean; fit?: boolean },
  ) => {
    layersRef.current = nextLayers;
    canvasSizeRef.current = { width: nextWidth, height: nextHeight };
    activeLayerIdRef.current = nextActiveId;
    selectionRef.current = null;
    setSelection(null);
    setDraftSelectionRect(null);
    setDraftLassoPoints(null);
    setCanvasWidth(nextWidth);
    setCanvasHeight(nextHeight);
    setLayers([...nextLayers]);
    setActiveLayerId(nextActiveId);
    setCropRect({ x: 0, y: 0, width: nextWidth, height: nextHeight });
    setRevision(v => v + 1);

    if (options?.resetHistory) {
      historyRef.current = [{
        width: nextWidth,
        height: nextHeight,
        layers: clonePaintLayers(nextLayers),
        activeLayerId: nextActiveId,
      }];
      historyIndexRef.current = 0;
      syncHistoryMeta();
    } else if (options?.recordHistory) {
      pushHistory(nextWidth, nextHeight, nextLayers, nextActiveId);
    }

    if (options?.fit) {
      requestAnimationFrame(() => fitViewport(nextWidth, nextHeight));
    }
  }, [fitViewport, pushHistory, syncHistoryMeta]);

  /** 落定当前浮动选区并清空选区框。 */
  const commitSelectionIfNeeded = useCallback((pushAfterCommit = true) => {
    const current = selectionRef.current;
    if (!current) return;
    let committed = false;
    if (current.floatingCanvas) {
      const target = layersRef.current.find(l => l.id === activeLayerIdRef.current);
      if (target) {
        committed = commitFloatingSelection(target.canvas, current);
      }
    }
    selectionRef.current = null;
    setSelection(null);
    setDraftSelectionRect(null);
    setDraftLassoPoints(null);
    if (committed) {
      setRevision(v => v + 1);
      renderDisplay();
      if (pushAfterCommit) {
        pushHistory(
          canvasSizeRef.current.width,
          canvasSizeRef.current.height,
          layersRef.current,
          activeLayerIdRef.current,
        );
      }
    }
  }, [pushHistory, renderDisplay]);

  /** 打开画板时加载工程态、底图或新建空白画布。 */
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    setTool('brush');
    setCropAspectId('free');
    setIsComparingOriginal(false);
    setCloneSource(null);
    setCloneLiveCursor(null);
    setMobilePanelOpen(false);
    setEditingLayerId(null);

    const loadOriginalPreview = (src: string | null) => {
      if (!src) {
        originalBaseImgRef.current = null;
        setHasOriginalImage(false);
        return;
      }
      const previewImg = new Image();
      previewImg.crossOrigin = 'anonymous';
      previewImg.onload = () => {
        if (cancelled) return;
        originalBaseImgRef.current = previewImg;
        setHasOriginalImage(true);
      };
      previewImg.onerror = () => {
        if (cancelled) return;
        originalBaseImgRef.current = null;
        setHasOriginalImage(false);
      };
      previewImg.src = src;
    };

    const canRestoreProject = Boolean(
      initialProject
      && initialProject.layers.length > 0
      && !startWithBlankPicker
      && (!baseImage || !initialProject.baseImageSnapshot || initialProject.baseImageSnapshot === baseImage),
    );

    if (canRestoreProject && initialProject) {
      loadOriginalPreview(baseImage);
      const cloned = clonePaintLayers(initialProject.layers);
      const activeId = cloned.some(l => l.id === initialProject.activeLayerId)
        ? initialProject.activeLayerId
        : cloned[cloned.length - 1].id;
      setIsBlankCreated(!baseImage);
      setBlankPickerOpen(false);
      applyProjectState(initialProject.width, initialProject.height, cloned, activeId, {
        resetHistory: true,
        fit: true,
      });
      return () => { cancelled = true; };
    }

    if (baseImage && !startWithBlankPicker) {
      setIsLoadingBase(true);
      setBlankPickerOpen(false);
      setIsBlankCreated(false);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        originalBaseImgRef.current = img;
        setHasOriginalImage(true);
        const w = Math.max(1, img.naturalWidth || defaultWidth);
        const h = Math.max(1, img.naturalHeight || defaultHeight);
        const baseCanvas = createPaintCanvas(w, h);
        const baseCtx = baseCanvas.getContext('2d');
        if (baseCtx) baseCtx.drawImage(img, 0, 0, w, h);
        const baseLayer: PaintLayerData = {
          id: createLayerId(),
          name: t('底图'),
          visible: true,
          opacity: 1,
          isBase: true,
          canvas: baseCanvas,
        };
        const paintLayer: PaintLayerData = {
          id: createLayerId(),
          name: t('图层 1'),
          visible: true,
          opacity: 1,
          canvas: createPaintCanvas(w, h),
        };
        setIsLoadingBase(false);
        applyProjectState(w, h, [baseLayer, paintLayer], paintLayer.id, {
          resetHistory: true,
          fit: true,
        });
      };
      img.onerror = () => {
        if (cancelled) return;
        setIsLoadingBase(false);
        originalBaseImgRef.current = null;
        setHasOriginalImage(false);
        const blankLayers = createBlankLayers(defaultWidth, defaultHeight, 'white');
        setIsBlankCreated(true);
        applyProjectState(defaultWidth, defaultHeight, blankLayers, blankLayers[1].id, {
          resetHistory: true,
          fit: true,
        });
      };
      img.src = baseImage;
      return () => { cancelled = true; };
    }

    // 无底图或指定新建画布：初始化默认空白画布并展开轻量尺寸选择浮层
    loadOriginalPreview(baseImage);
    const w = clamp(Math.round(defaultWidth || 832), 64, 4096);
    const h = clamp(Math.round(defaultHeight || 1216), 64, 4096);
    setBlankWidthInput(String(w));
    setBlankHeightInput(String(h));
    setBlankBg('white');
    setBlankPickerOpen(true);
    setIsBlankCreated(true);
    const blankLayers = createBlankLayers(w, h, 'white');
    applyProjectState(w, h, blankLayers, blankLayers[1].id, {
      resetHistory: true,
      fit: true,
    });
    return () => { cancelled = true; };
  }, [open, baseImage, initialProject, startWithBlankPicker, defaultWidth, defaultHeight, applyProjectState]);

  // 舞台尺寸变化时保持合理可视区域
  useLayoutEffect(() => {
    if (!open) return;
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    let first = true;
    const observer = new ResizeObserver(() => {
      if (first) {
        first = false;
        fitViewport();
      }
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [open, fitViewport]);

  /** 撤销 / 重做。 */
  const handleUndo = useCallback(() => {
    commitSelectionIfNeeded(false);
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current -= 1;
    const snap = historyRef.current[historyIndexRef.current];
    if (!snap) return;
    const restored = clonePaintLayers(snap.layers);
    applyProjectState(snap.width, snap.height, restored, snap.activeLayerId, {
      fit: snap.width !== canvasSizeRef.current.width || snap.height !== canvasSizeRef.current.height,
    });
    syncHistoryMeta();
  }, [applyProjectState, commitSelectionIfNeeded, syncHistoryMeta]);

  const handleRedo = useCallback(() => {
    commitSelectionIfNeeded(false);
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current += 1;
    const snap = historyRef.current[historyIndexRef.current];
    if (!snap) return;
    const restored = clonePaintLayers(snap.layers);
    applyProjectState(snap.width, snap.height, restored, snap.activeLayerId, {
      fit: snap.width !== canvasSizeRef.current.width || snap.height !== canvasSizeRef.current.height,
    });
    syncHistoryMeta();
  }, [applyProjectState, commitSelectionIfNeeded, syncHistoryMeta]);

  /** 新建空白画布。 */
  const handleCreateBlankCanvas = useCallback((w: number, h: number, bg: BlankBackground) => {
    const nextW = clamp(Math.round(w) || 832, 64, 4096);
    const nextH = clamp(Math.round(h) || 1216, 64, 4096);
    const nextLayers = createBlankLayers(nextW, nextH, bg);
    setBlankWidthInput(String(nextW));
    setBlankHeightInput(String(nextH));
    setIsBlankCreated(true);
    setBlankPickerOpen(false);
    setCloneSource(null);
    applyProjectState(nextW, nextH, nextLayers, nextLayers[1].id, {
      recordHistory: true,
      fit: true,
    });
  }, [applyProjectState]);

  /** 旋转 / 翻转画布。 */
  const handleTransformCanvas = useCallback((kind: 'rotate-cw' | 'rotate-ccw' | 'flip-h' | 'flip-v') => {
    commitSelectionIfNeeded(false);
    const { width, height } = canvasSizeRef.current;
    const result = transformPaintLayers(layersRef.current, width, height, kind);
    setCloneSource(null);
    applyProjectState(result.width, result.height, result.layers, activeLayerIdRef.current, {
      recordHistory: true,
      fit: kind === 'rotate-cw' || kind === 'rotate-ccw',
    });
  }, [applyProjectState, commitSelectionIfNeeded]);

  /** 应用裁剪。 */
  const handleApplyCrop = useCallback(() => {
    commitSelectionIfNeeded(false);
    const { width, height } = canvasSizeRef.current;
    const safeRect: CropRect = {
      x: clamp(Math.round(cropRect.x), 0, Math.max(0, width - 1)),
      y: clamp(Math.round(cropRect.y), 0, Math.max(0, height - 1)),
      width: clamp(Math.round(cropRect.width), 1, width),
      height: clamp(Math.round(cropRect.height), 1, height),
    };
    safeRect.width = Math.min(safeRect.width, width - safeRect.x);
    safeRect.height = Math.min(safeRect.height, height - safeRect.y);
    if (safeRect.width <= 0 || safeRect.height <= 0) return;

    const cropped = cropPaintLayers(layersRef.current, safeRect);
    setCloneSource(null);
    setTool('brush');
    applyProjectState(cropped.width, cropped.height, cropped.layers, activeLayerIdRef.current, {
      recordHistory: true,
      fit: true,
    });
  }, [applyProjectState, commitSelectionIfNeeded, cropRect]);

  /** 删除当前选区内像素。 */
  const handleDeleteSelection = useCallback(() => {
    const current = selectionRef.current;
    if (!current) return;
    const target = layersRef.current.find(l => l.id === activeLayerIdRef.current);
    if (!target) return;
    if (!current.floatingCanvas) {
      clearSelectionOnLayer(target.canvas, current);
    }
    selectionRef.current = null;
    setSelection(null);
    setRevision(v => v + 1);
    renderDisplay();
    pushHistory(canvasSizeRef.current.width, canvasSizeRef.current.height, layersRef.current, activeLayerIdRef.current);
  }, [pushHistory, renderDisplay]);

  /** 切换工具时自动落定浮动选区，并在进入裁剪工具时初始化裁剪框。 */
  const selectTool = useCallback((nextTool: PaintTool) => {
    if (nextTool !== 'rect-select' && nextTool !== 'lasso-select') {
      commitSelectionIfNeeded(true);
    }
    if (nextTool === 'crop') {
      const { width, height } = canvasSizeRef.current;
      const preset = CROP_ASPECT_PRESETS.find(item => item.id === cropAspectId)?.ratio ?? null;
      setCropRect(clampCropRectToAspect({ x: 0, y: 0, width, height }, width, height, preset));
    }
    setTool(nextTool);
  }, [commitSelectionIfNeeded, cropAspectId]);

  // 键盘快捷键
  useEffect(() => {
    if (!open) return;
    const isInputFocused = () => {
      const el = document.activeElement;
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el as HTMLElement).isContentEditable;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isTopmostModal(dialogRef.current)) return;

      if (event.key === 'Alt') {
        setAltPressed(true);
      }
      if (event.code === 'Space' && !isInputFocused()) {
        event.preventDefault();
        setSpacePressed(true);
        return;
      }

      // Ctrl/Cmd 撤销与重做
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
      if ((event.ctrlKey || event.metaKey) && event.key === '0') {
        event.preventDefault();
        fitViewport();
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        if (blankPickerOpen) {
          setBlankPickerOpen(false);
          return;
        }
        if (selectionRef.current) {
          commitSelectionIfNeeded(true);
          return;
        }
        if (tool === 'crop') {
          setTool('brush');
          return;
        }
        onClose();
        return;
      }

      if (isInputFocused() || event.ctrlKey || event.metaKey || event.altKey) return;

      if (event.key === 'Enter') {
        if (selectionRef.current) {
          event.preventDefault();
          commitSelectionIfNeeded(true);
        } else if (tool === 'crop') {
          event.preventDefault();
          handleApplyCrop();
        }
        return;
      }

      if ((event.key === 'Delete' || event.key === 'Backspace') && selectionRef.current) {
        event.preventDefault();
        handleDeleteSelection();
        return;
      }

      if (event.key === '[') {
        event.preventDefault();
        if (tool === 'blur') setBlurSize(s => Math.max(4, Math.round(s * 0.85) - 1));
        else if (tool === 'clone') setCloneSize(s => Math.max(4, Math.round(s * 0.85) - 1));
        else setBrushSize(s => Math.max(1, Math.round(s * 0.85) - 1));
        return;
      }
      if (event.key === ']') {
        event.preventDefault();
        if (tool === 'blur') setBlurSize(s => Math.min(160, Math.round(s * 1.15) + 1));
        else if (tool === 'clone') setCloneSize(s => Math.min(256, Math.round(s * 1.15) + 1));
        else setBrushSize(s => Math.min(256, Math.round(s * 1.15) + 1));
        return;
      }

      const keyMap: Record<string, PaintTool> = {
        b: 'brush',
        e: 'eraser',
        i: 'eyedropper',
        g: 'fill',
        u: 'blur',
        s: 'clone',
        l: 'shape',
        m: 'rect-select',
        w: 'lasso-select',
        c: 'crop',
      };
      const mapped = keyMap[event.key.toLowerCase()];
      if (mapped) {
        event.preventDefault();
        selectTool(mapped);
      } else if (event.key === '0') {
        event.preventDefault();
        fitViewport();
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpacePressed(false);
      if (event.key === 'Alt') setAltPressed(false);
    };

    const handleBlur = () => {
      setSpacePressed(false);
      setAltPressed(false);
      setIsComparingOriginal(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [
    open,
    blankPickerOpen,
    commitSelectionIfNeeded,
    dialogRef,
    fitViewport,
    handleApplyCrop,
    handleDeleteSelection,
    handleRedo,
    handleUndo,
    onClose,
    selectTool,
    tool,
  ]);

  /** 屏幕坐标转画布像素坐标。 */
  const clientToCanvas = useCallback((clientX: number, clientY: number): { x: number; y: number } => {
    const display = displayCanvasRef.current;
    if (!display) return { x: 0, y: 0 };
    const rect = display.getBoundingClientRect();
    const { width, height } = canvasSizeRef.current;
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * width;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * height;
    return { x, y };
  }, []);

  /** 从合成画布吸色。 */
  const sampleCompositeColor = useCallback((x: number, y: number) => {
    const { width, height } = canvasSizeRef.current;
    const px = clamp(Math.floor(x), 0, Math.max(0, width - 1));
    const py = clamp(Math.floor(y), 0, Math.max(0, height - 1));
    const flat = flattenLayers(width, height, layersRef.current);
    const ctx = flat.getContext('2d');
    if (!ctx) return;
    const pixel = ctx.getImageData(px, py, 1, 1).data;
    if (pixel[3] === 0) return;
    const picked = rgbaToHex(pixel[0], pixel[1], pixel[2]);
    setColor(picked);
    recordRecentColor(picked);
  }, [recordRecentColor]);

  /** 获取当前可绘制活动图层。 */
  const getActiveLayer = useCallback(() => {
    const list = layersRef.current;
    return list.find(l => l.id === activeLayerIdRef.current) ?? list[list.length - 1] ?? null;
  }, []);

  /** 舞台滚轮缩放（以指针位置为中心）。 */
  const handleStageWheel = useCallback((event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
    setZoom(prevZoom => {
      const nextZoom = clamp(prevZoom * factor, MIN_ZOOM, MAX_ZOOM);
      if (nextZoom === prevZoom) return prevZoom;
      const rect = stage.getBoundingClientRect();
      const pointerX = event.clientX - (rect.left + rect.width / 2);
      const pointerY = event.clientY - (rect.top + rect.height / 2);
      const ratio = nextZoom / prevZoom;
      setPan(prevPan => ({
        x: pointerX - (pointerX - prevPan.x) * ratio,
        y: pointerY - (pointerY - prevPan.y) * ratio,
      }));
      return nextZoom;
    });
  }, []);

  /** 舞台指针按下：处理漫游、取色、绘图、选区、裁剪。 */
  const handleStagePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    // 忽略点击在浮动裁剪栏等子控件上的事件
    if ((event.target as HTMLElement).closest('[data-paint-ui="true"]')) return;
    if (blankPickerOpen) setBlankPickerOpen(false);

    // 空格 / 中键 / 右键 漫游视图
    if (spacePressed || event.button === 1 || event.button === 2) {
      event.preventDefault();
      isPanningRef.current = true;
      panStartRef.current = {
        clientX: event.clientX,
        clientY: event.clientY,
        panX: pan.x,
        panY: pan.y,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    if (event.button !== 0) return;
    const pt = clientToCanvas(event.clientX, event.clientY);
    const { width, height } = canvasSizeRef.current;

    // 仿制图章：Alt+点击设定取样点
    if (tool === 'clone' && event.altKey) {
      event.preventDefault();
      const clampedPt = { x: clamp(pt.x, 0, width), y: clamp(pt.y, 0, height) };
      setCloneSource(clampedPt);
      setCloneLiveCursor(clampedPt);
      cloneOffsetRef.current = null;
      return;
    }

    // 吸管工具 或 绘图时按住 Alt 临时吸色
    if (tool === 'eyedropper' || (event.altKey && tool !== 'crop' && tool !== 'rect-select' && tool !== 'lasso-select')) {
      event.preventDefault();
      isAltPickingRef.current = true;
      sampleCompositeColor(pt.x, pt.y);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    // 裁剪工具由专属控点处理，点击空白区域无操作
    if (tool === 'crop') return;

    // 选区工具：在框内拖拽移动，在框外新建选区
    if (tool === 'rect-select' || tool === 'lasso-select') {
      event.preventDefault();
      const currentSel = selectionRef.current;
      if (currentSel) {
        const rect = getTransformedSelectionRect(currentSel);
        const inside = pt.x >= rect.x && pt.x <= rect.x + rect.width && pt.y >= rect.y && pt.y <= rect.y + rect.height;
        if (inside) {
          let nextSel = currentSel;
          if (!currentSel.floatingCanvas) {
            const target = getActiveLayer();
            if (target) {
              const floating = liftSelectionFromLayer(target.canvas, currentSel);
              if (floating) {
                nextSel = { ...currentSel, floatingCanvas: floating };
                selectionRef.current = nextSel;
                setSelection(nextSel);
                renderDisplay();
              }
            }
          }
          selectionDragRef.current = {
            mode: 'move',
            startPt: pt,
            initialSelection: { ...nextSel },
          };
          event.currentTarget.setPointerCapture(event.pointerId);
          return;
        }
        commitSelectionIfNeeded(true);
      }

      const clampedStart = { x: clamp(pt.x, 0, width), y: clamp(pt.y, 0, height) };
      if (tool === 'rect-select') {
        selectionDragRef.current = { mode: 'create-rect', startPt: clampedStart };
        setDraftSelectionRect({ x: clampedStart.x, y: clampedStart.y, width: 0, height: 0 });
      } else {
        selectionDragRef.current = {
          mode: 'create-lasso',
          startPt: clampedStart,
          lassoPoints: [clampedStart],
        };
        setDraftLassoPoints([clampedStart]);
      }
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    const layer = getActiveLayer();
    if (!layer) return;
    // 若当前层处于隐藏状态，起笔时自动恢复可见以免用户误以为画不上去
    if (!layer.visible) {
      layer.visible = true;
      setLayers([...layersRef.current]);
    }

    // 油漆桶填充
    if (tool === 'fill') {
      event.preventDefault();
      const px = Math.floor(pt.x);
      const py = Math.floor(pt.y);
      if (px < 0 || px >= width || py < 0 || py >= height) return;
      const layerCtx = layer.canvas.getContext('2d');
      if (!layerCtx) return;
      const targetImage = layerCtx.getImageData(0, 0, width, height);
      let sampleData: Uint8ClampedArray | undefined;
      if (fillSampleAll) {
        const flat = flattenLayers(width, height, layersRef.current);
        const flatCtx = flat.getContext('2d');
        sampleData = flatCtx?.getImageData(0, 0, width, height).data;
      }
      const fillRgba = hexToRgba(color, brushOpacity);
      const changed = floodFillImageData(
        targetImage.data,
        width,
        height,
        px,
        py,
        fillRgba,
        fillTolerance,
        sampleData,
      );
      if (changed) {
        layerCtx.putImageData(targetImage, 0, 0);
        recordRecentColor(color);
        setRevision(v => v + 1);
        renderDisplay();
        pushHistory(width, height, layersRef.current, layer.id);
      }
      return;
    }

    // 几何形状拖动起笔
    if (tool === 'shape') {
      event.preventDefault();
      shapeDragRef.current = { start: pt, current: pt };
      event.currentTarget.setPointerCapture(event.pointerId);
      renderDisplay();
      return;
    }

    // 仿制图章起笔
    if (tool === 'clone') {
      if (!cloneSource) return;
      event.preventDefault();
      const sourceCanvas = cloneSampleAll
        ? flattenLayers(width, height, layersRef.current)
        : (() => {
            const copy = createPaintCanvas(width, height);
            copy.getContext('2d')?.drawImage(layer.canvas, 0, 0);
            return copy;
          })();
      cloneSourceSnapshotRef.current = sourceCanvas;
      const offset = { dx: cloneSource.x - pt.x, dy: cloneSource.y - pt.y };
      cloneOffsetRef.current = offset;
      setCloneLiveCursor({ x: pt.x + offset.dx, y: pt.y + offset.dy });
      const ctx = layer.canvas.getContext('2d');
      if (ctx) {
        applyCloneStampSegment(ctx, sourceCanvas, pt, pt, offset, cloneSize, cloneOpacity);
      }
      isDrawingStrokeRef.current = true;
      lastPointRef.current = pt;
      event.currentTarget.setPointerCapture(event.pointerId);
      renderDisplay();
      return;
    }

    // 模糊笔刷起笔
    if (tool === 'blur') {
      event.preventDefault();
      const ctx = layer.canvas.getContext('2d');
      if (ctx) {
        applyBoxBlurStamp(ctx, pt.x, pt.y, blurSize / 2, blurStrength);
      }
      isDrawingStrokeRef.current = true;
      lastPointRef.current = pt;
      event.currentTarget.setPointerCapture(event.pointerId);
      renderDisplay();
      return;
    }

    // 画笔 / 橡皮起笔
    if (tool === 'brush' || tool === 'eraser') {
      event.preventDefault();
      const pressure = pressureEnabled && event.pointerType === 'pen' && event.pressure > 0
        ? event.pressure
        : undefined;

      const strokeCanvas = createPaintCanvas(width, height);
      strokeCanvasRef.current = strokeCanvas;
      const strokeCtx = strokeCanvas.getContext('2d');

      if (tool === 'eraser') {
        const baseCopy = createPaintCanvas(width, height);
        baseCopy.getContext('2d')?.drawImage(layer.canvas, 0, 0);
        eraserBaseCanvasRef.current = baseCopy;
        if (strokeCtx) {
          drawBrushSegment(strokeCtx, pt, pt, {
            size: brushSize,
            opacity: brushTip === 'soft' ? 0.5 : 1,
            color: '#000000',
            tip: brushTip,
            eraser: false,
            pressure,
          });
        }
        const layerCtx = layer.canvas.getContext('2d');
        if (layerCtx) {
          layerCtx.clearRect(0, 0, width, height);
          layerCtx.drawImage(baseCopy, 0, 0);
          layerCtx.save();
          layerCtx.globalCompositeOperation = 'destination-out';
          layerCtx.globalAlpha = brushOpacity;
          layerCtx.drawImage(strokeCanvas, 0, 0);
          layerCtx.restore();
        }
      } else if (strokeCtx) {
        recordRecentColor(color);
        drawBrushSegment(strokeCtx, pt, pt, {
          size: brushSize,
          opacity: brushTip === 'soft' ? 0.5 : 1,
          color,
          tip: brushTip,
          eraser: false,
          pressure,
        });
      }

      isDrawingStrokeRef.current = true;
      lastPointRef.current = pt;
      event.currentTarget.setPointerCapture(event.pointerId);
      renderDisplay();
    }
  }, [
    blankPickerOpen,
    blurSize,
    blurStrength,
    brushOpacity,
    brushSize,
    brushTip,
    clientToCanvas,
    cloneOpacity,
    cloneSampleAll,
    cloneSize,
    cloneSource,
    color,
    commitSelectionIfNeeded,
    fillSampleAll,
    fillTolerance,
    getActiveLayer,
    pan.x,
    pan.y,
    pressureEnabled,
    pushHistory,
    recordRecentColor,
    renderDisplay,
    sampleCompositeColor,
    spacePressed,
    tool,
  ]);

  /** 选区四角缩放控点按下。 */
  const handleSelectionHandlePointerDown = useCallback((
    event: React.PointerEvent<HTMLDivElement>,
    handle: SelectionHandle,
  ) => {
    event.stopPropagation();
    event.preventDefault();
    const currentSel = selectionRef.current;
    if (!currentSel) return;
    let nextSel = currentSel;
    if (!currentSel.floatingCanvas) {
      const target = getActiveLayer();
      if (target) {
        const floating = liftSelectionFromLayer(target.canvas, currentSel);
        if (floating) {
          nextSel = { ...currentSel, floatingCanvas: floating };
          selectionRef.current = nextSel;
          setSelection(nextSel);
          renderDisplay();
        }
      }
    }
    const pt = clientToCanvas(event.clientX, event.clientY);
    selectionDragRef.current = {
      mode: handle,
      startPt: pt,
      initialSelection: { ...nextSel },
    };
    stageRef.current?.setPointerCapture(event.pointerId);
  }, [clientToCanvas, getActiveLayer, renderDisplay]);

  /** 裁剪 8 向控点 / 框内移动按下。 */
  const handleCropHandlePointerDown = useCallback((
    event: React.PointerEvent<HTMLDivElement>,
    handle: CropHandle,
  ) => {
    event.stopPropagation();
    event.preventDefault();
    const pt = clientToCanvas(event.clientX, event.clientY);
    cropDragRef.current = {
      handle,
      startPt: pt,
      initialRect: { ...cropRect },
    };
    stageRef.current?.setPointerCapture(event.pointerId);
  }, [clientToCanvas, cropRect]);

  /** 舞台指针移动。 */
  const handleStagePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (stage) {
      const rect = stage.getBoundingClientRect();
      setCursorOverlay({
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
        visible: true,
      });
    }

    if (isPanningRef.current) {
      const dx = event.clientX - panStartRef.current.clientX;
      const dy = event.clientY - panStartRef.current.clientY;
      setPan({ x: panStartRef.current.panX + dx, y: panStartRef.current.panY + dy });
      return;
    }

    const pt = clientToCanvas(event.clientX, event.clientY);
    const { width, height } = canvasSizeRef.current;

    if (isAltPickingRef.current) {
      sampleCompositeColor(pt.x, pt.y);
      return;
    }

    // 裁剪框控点拖拽
    if (cropDragRef.current) {
      const { handle, startPt, initialRect } = cropDragRef.current;
      const dx = pt.x - startPt.x;
      const dy = pt.y - startPt.y;
      const minSize = 16;

      if (handle === 'move') {
        const nextX = clamp(Math.round(initialRect.x + dx), 0, Math.max(0, width - initialRect.width));
        const nextY = clamp(Math.round(initialRect.y + dy), 0, Math.max(0, height - initialRect.height));
        setCropRect({ ...initialRect, x: nextX, y: nextY });
        return;
      }

      let left = initialRect.x;
      let top = initialRect.y;
      let right = initialRect.x + initialRect.width;
      let bottom = initialRect.y + initialRect.height;

      if (handle.includes('w')) left = clamp(Math.round(initialRect.x + dx), 0, right - minSize);
      if (handle.includes('e')) right = clamp(Math.round(initialRect.x + initialRect.width + dx), left + minSize, width);
      if (handle.includes('n')) top = clamp(Math.round(initialRect.y + dy), 0, bottom - minSize);
      if (handle.includes('s')) bottom = clamp(Math.round(initialRect.y + initialRect.height + dy), top + minSize, height);

      let nextRect: CropRect = { x: left, y: top, width: right - left, height: bottom - top };
      if (activeCropRatio) {
        // 按比例约束尺寸，保持对角锚点尽量稳定
        const useWidth = handle === 'w' || handle === 'e' || Math.abs(dx) >= Math.abs(dy);
        let targetW = useWidth ? nextRect.width : Math.round(nextRect.height * activeCropRatio);
        let targetH = useWidth ? Math.round(nextRect.width / activeCropRatio) : nextRect.height;

        const maxAvailW = handle.includes('w') ? right : width - left;
        const maxAvailH = handle.includes('n') ? bottom : height - top;
        if (targetW > maxAvailW) {
          targetW = maxAvailW;
          targetH = Math.round(targetW / activeCropRatio);
        }
        if (targetH > maxAvailH) {
          targetH = maxAvailH;
          targetW = Math.round(targetH * activeCropRatio);
        }
        targetW = Math.max(minSize, Math.min(width, targetW));
        targetH = Math.max(minSize, Math.min(height, targetH));

        const nextX = handle.includes('w') ? right - targetW : left;
        const nextY = handle.includes('n') ? bottom - targetH : top;
        nextRect = {
          x: clamp(Math.round(nextX), 0, Math.max(0, width - targetW)),
          y: clamp(Math.round(nextY), 0, Math.max(0, height - targetH)),
          width: targetW,
          height: targetH,
        };
      }
      setCropRect(nextRect);
      return;
    }

    // 选区创建 / 移动 / 四角缩放
    if (selectionDragRef.current) {
      const drag = selectionDragRef.current;
      if (drag.mode === 'create-rect') {
        const cx = clamp(pt.x, 0, width);
        const cy = clamp(pt.y, 0, height);
        const x = Math.min(drag.startPt.x, cx);
        const y = Math.min(drag.startPt.y, cy);
        setDraftSelectionRect({
          x,
          y,
          width: Math.abs(cx - drag.startPt.x),
          height: Math.abs(cy - drag.startPt.y),
        });
        return;
      }
      if (drag.mode === 'create-lasso') {
        const cx = clamp(pt.x, 0, width);
        const cy = clamp(pt.y, 0, height);
        const points = drag.lassoPoints ?? [];
        const prev = points[points.length - 1];
        if (!prev || Math.hypot(cx - prev.x, cy - prev.y) >= 3) {
          points.push({ x: cx, y: cy });
          drag.lassoPoints = points;
          setDraftLassoPoints([...points]);
        }
        return;
      }
      if (drag.initialSelection) {
        const init = drag.initialSelection;
        const dx = pt.x - drag.startPt.x;
        const dy = pt.y - drag.startPt.y;
        if (drag.mode === 'move') {
          const updated: SelectionState = {
            ...init,
            offsetX: init.offsetX + dx,
            offsetY: init.offsetY + dy,
          };
          selectionRef.current = updated;
          setSelection(updated);
          renderDisplay();
          return;
        }

        // 四角缩放，固定对角点
        const initRect = getTransformedSelectionRect(init);
        let left = initRect.x;
        let top = initRect.y;
        let right = initRect.x + initRect.width;
        let bottom = initRect.y + initRect.height;
        const minSize = 8;

        if (drag.mode === 'nw' || drag.mode === 'sw') left = Math.min(right - minSize, initRect.x + dx);
        if (drag.mode === 'ne' || drag.mode === 'se') right = Math.max(left + minSize, initRect.x + initRect.width + dx);
        if (drag.mode === 'nw' || drag.mode === 'ne') top = Math.min(bottom - minSize, initRect.y + dy);
        if (drag.mode === 'sw' || drag.mode === 'se') bottom = Math.max(top + minSize, initRect.y + initRect.height + dy);

        const nextW = Math.max(minSize, right - left);
        const nextH = Math.max(minSize, bottom - top);
        const updated: SelectionState = {
          ...init,
          offsetX: left - init.bounds.x,
          offsetY: top - init.bounds.y,
          scaleX: nextW / Math.max(1, init.bounds.width),
          scaleY: nextH / Math.max(1, init.bounds.height),
        };
        selectionRef.current = updated;
        setSelection(updated);
        renderDisplay();
      }
      return;
    }

    // 几何形状拖动预览
    if (shapeDragRef.current) {
      let targetPt = pt;
      if (event.shiftKey) {
        const start = shapeDragRef.current.start;
        const dx = pt.x - start.x;
        const dy = pt.y - start.y;
        if (shapeKind === 'line') {
          const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          const dist = Math.hypot(dx, dy);
          targetPt = { x: start.x + Math.cos(angle) * dist, y: start.y + Math.sin(angle) * dist };
        } else {
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          targetPt = { x: start.x + Math.sign(dx || 1) * side, y: start.y + Math.sign(dy || 1) * side };
        }
      }
      shapeDragRef.current.current = targetPt;
      renderDisplay();
      return;
    }

    // 连续笔刷 / 橡皮 / 模糊 / 图章绘制
    if (!isDrawingStrokeRef.current || !lastPointRef.current) return;
    const from = lastPointRef.current;
    const layer = getActiveLayer();
    if (!layer) return;

    if (tool === 'blur') {
      const ctx = layer.canvas.getContext('2d');
      if (ctx) {
        const dist = Math.hypot(pt.x - from.x, pt.y - from.y);
        const step = Math.max(3, blurSize * 0.25);
        const steps = Math.max(1, Math.ceil(dist / step));
        for (let i = 1; i <= steps; i++) {
          const ratio = i / steps;
          applyBoxBlurStamp(
            ctx,
            from.x + (pt.x - from.x) * ratio,
            from.y + (pt.y - from.y) * ratio,
            blurSize / 2,
            blurStrength,
          );
        }
      }
      lastPointRef.current = pt;
      renderDisplay();
      return;
    }

    if (tool === 'clone') {
      const ctx = layer.canvas.getContext('2d');
      const sourceCanvas = cloneSourceSnapshotRef.current;
      const offset = cloneOffsetRef.current;
      if (ctx && sourceCanvas && offset) {
        applyCloneStampSegment(ctx, sourceCanvas, from, pt, offset, cloneSize, cloneOpacity);
        setCloneLiveCursor({ x: pt.x + offset.dx, y: pt.y + offset.dy });
      }
      lastPointRef.current = pt;
      renderDisplay();
      return;
    }

    if (tool === 'brush' || tool === 'eraser') {
      const strokeCanvas = strokeCanvasRef.current;
      const strokeCtx = strokeCanvas?.getContext('2d');
      const pressure = pressureEnabled && event.pointerType === 'pen' && event.pressure > 0
        ? event.pressure
        : undefined;
      if (strokeCanvas && strokeCtx) {
        drawBrushSegment(strokeCtx, from, pt, {
          size: brushSize,
          opacity: brushTip === 'soft' ? 0.5 : 1,
          color: tool === 'eraser' ? '#000000' : color,
          tip: brushTip,
          eraser: false,
          pressure,
        });
        if (tool === 'eraser' && eraserBaseCanvasRef.current) {
          const layerCtx = layer.canvas.getContext('2d');
          if (layerCtx) {
            layerCtx.clearRect(0, 0, width, height);
            layerCtx.drawImage(eraserBaseCanvasRef.current, 0, 0);
            layerCtx.save();
            layerCtx.globalCompositeOperation = 'destination-out';
            layerCtx.globalAlpha = brushOpacity;
            layerCtx.drawImage(strokeCanvas, 0, 0);
            layerCtx.restore();
          }
        }
      }
      lastPointRef.current = pt;
      renderDisplay();
    }
  }, [
    activeCropRatio,
    blurSize,
    blurStrength,
    brushOpacity,
    brushSize,
    brushTip,
    clientToCanvas,
    cloneOpacity,
    cloneSize,
    color,
    getActiveLayer,
    pressureEnabled,
    renderDisplay,
    sampleCompositeColor,
    shapeKind,
    tool,
  ]);

  /** 舞台指针抬起：落定本笔并写入历史。 */
  const handleStagePointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (isPanningRef.current) {
      isPanningRef.current = false;
      return;
    }
    if (isAltPickingRef.current) {
      isAltPickingRef.current = false;
      return;
    }
    if (cropDragRef.current) {
      cropDragRef.current = null;
      return;
    }

    // 选区手势结束
    if (selectionDragRef.current) {
      const drag = selectionDragRef.current;
      selectionDragRef.current = null;
      if (drag.mode === 'create-rect') {
        if (draftSelectionRect && draftSelectionRect.width >= 4 && draftSelectionRect.height >= 4) {
          const bounds: CropRect = {
            x: Math.round(draftSelectionRect.x),
            y: Math.round(draftSelectionRect.y),
            width: Math.round(draftSelectionRect.width),
            height: Math.round(draftSelectionRect.height),
          };
          const created: SelectionState = {
            kind: 'rect',
            bounds,
            offsetX: 0,
            offsetY: 0,
            scaleX: 1,
            scaleY: 1,
          };
          selectionRef.current = created;
          setSelection(created);
        }
        setDraftSelectionRect(null);
      } else if (drag.mode === 'create-lasso') {
        const pts = drag.lassoPoints ?? [];
        if (pts.length >= 3) {
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          for (const p of pts) {
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
          }
          const w = Math.round(maxX - minX);
          const h = Math.round(maxY - minY);
          if (w >= 4 && h >= 4) {
            const created: SelectionState = {
              kind: 'lasso',
              bounds: { x: Math.round(minX), y: Math.round(minY), width: w, height: h },
              polygon: pts,
              offsetX: 0,
              offsetY: 0,
              scaleX: 1,
              scaleY: 1,
            };
            selectionRef.current = created;
            setSelection(created);
          }
        }
        setDraftLassoPoints(null);
      }
      return;
    }

    // 形状绘制落定
    if (shapeDragRef.current) {
      const drag = shapeDragRef.current;
      shapeDragRef.current = null;
      const layer = getActiveLayer();
      if (layer && Math.hypot(drag.current.x - drag.start.x, drag.current.y - drag.start.y) >= 1) {
        const ctx = layer.canvas.getContext('2d');
        if (ctx) {
          drawShapeOnContext(ctx, shapeKind, drag.start, drag.current, {
            color,
            strokeWidth: shapeStrokeWidth,
            filled: shapeKind === 'line' ? false : shapeFilled,
            opacity: shapeOpacity,
          });
          recordRecentColor(color);
          setRevision(v => v + 1);
          pushHistory(canvasSizeRef.current.width, canvasSizeRef.current.height, layersRef.current, layer.id);
        }
      }
      renderDisplay();
      return;
    }

    // 笔刷 / 橡皮 / 模糊 / 图章落定
    if (!isDrawingStrokeRef.current) return;
    isDrawingStrokeRef.current = false;
    lastPointRef.current = null;

    const layer = getActiveLayer();
    if (layer && tool === 'brush' && strokeCanvasRef.current) {
      const ctx = layer.canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.globalAlpha = brushOpacity;
        ctx.drawImage(strokeCanvasRef.current, 0, 0);
        ctx.restore();
      }
    }

    strokeCanvasRef.current = null;
    eraserBaseCanvasRef.current = null;
    cloneSourceSnapshotRef.current = null;
    if (cloneSource) setCloneLiveCursor(cloneSource);

    if (layer) {
      setRevision(v => v + 1);
      renderDisplay();
      pushHistory(canvasSizeRef.current.width, canvasSizeRef.current.height, layersRef.current, layer.id);
    }
  }, [
    brushOpacity,
    cloneSource,
    color,
    draftSelectionRect,
    getActiveLayer,
    pushHistory,
    recordRecentColor,
    renderDisplay,
    shapeFilled,
    shapeKind,
    shapeOpacity,
    shapeStrokeWidth,
    tool,
  ]);

  // 图层管理操作
  const handleAddLayer = useCallback(() => {
    commitSelectionIfNeeded(true);
    const { width, height } = canvasSizeRef.current;
    const nextNum = layersRef.current.length;
    const newLayer: PaintLayerData = {
      id: createLayerId(),
      name: `${t('图层')} ${nextNum}`,
      visible: true,
      opacity: 1,
      canvas: createPaintCanvas(width, height),
    };
    const currentIdx = layersRef.current.findIndex(l => l.id === activeLayerIdRef.current);
    const nextLayers = [...layersRef.current];
    nextLayers.splice(currentIdx >= 0 ? currentIdx + 1 : nextLayers.length, 0, newLayer);
    applyProjectState(width, height, nextLayers, newLayer.id, { recordHistory: true });
  }, [applyProjectState, commitSelectionIfNeeded]);

  const handleMoveLayer = useCallback((direction: 'up' | 'down') => {
    commitSelectionIfNeeded(true);
    const idx = layersRef.current.findIndex(l => l.id === activeLayerIdRef.current);
    if (idx < 0) return;
    const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
    if (targetIdx < 0 || targetIdx >= layersRef.current.length) return;
    const nextLayers = [...layersRef.current];
    const [moved] = nextLayers.splice(idx, 1);
    nextLayers.splice(targetIdx, 0, moved);
    applyProjectState(canvasSizeRef.current.width, canvasSizeRef.current.height, nextLayers, moved.id, {
      recordHistory: true,
    });
  }, [applyProjectState, commitSelectionIfNeeded]);

  const handleToggleLayerVisibility = useCallback((id: string) => {
    const nextLayers = layersRef.current.map(l => (l.id === id ? { ...l, visible: !l.visible } : l));
    applyProjectState(canvasSizeRef.current.width, canvasSizeRef.current.height, nextLayers, activeLayerIdRef.current, {
      recordHistory: true,
    });
  }, [applyProjectState]);

  const handleActiveLayerOpacityChange = useCallback((nextOpacity: number) => {
    const clamped = clamp(nextOpacity, 0, 1);
    const nextLayers = layersRef.current.map(l =>
      l.id === activeLayerIdRef.current ? { ...l, opacity: clamped } : l,
    );
    layersRef.current = nextLayers;
    setLayers([...nextLayers]);
    renderDisplay();
  }, [renderDisplay]);

  const handleCommitLayerOpacity = useCallback(() => {
    pushHistory(canvasSizeRef.current.width, canvasSizeRef.current.height, layersRef.current, activeLayerIdRef.current);
  }, [pushHistory]);

  const handleClearActiveLayer = useCallback(() => {
    commitSelectionIfNeeded(false);
    const target = getActiveLayer();
    if (!target) return;
    const ctx = target.canvas.getContext('2d');
    ctx?.clearRect(0, 0, target.canvas.width, target.canvas.height);
    setRevision(v => v + 1);
    renderDisplay();
    pushHistory(canvasSizeRef.current.width, canvasSizeRef.current.height, layersRef.current, target.id);
  }, [commitSelectionIfNeeded, getActiveLayer, pushHistory, renderDisplay]);

  const handleMergeDown = useCallback(() => {
    commitSelectionIfNeeded(true);
    const idx = layersRef.current.findIndex(l => l.id === activeLayerIdRef.current);
    if (idx <= 0) return;
    const upper = layersRef.current[idx];
    const lower = layersRef.current[idx - 1];
    const mergedCanvas = createPaintCanvas(lower.canvas.width, lower.canvas.height);
    const ctx = mergedCanvas.getContext('2d');
    if (ctx) {
      if (lower.visible && lower.opacity > 0) {
        ctx.save();
        ctx.globalAlpha = lower.opacity;
        ctx.drawImage(lower.canvas, 0, 0);
        ctx.restore();
      }
      if (upper.visible && upper.opacity > 0) {
        ctx.save();
        ctx.globalAlpha = upper.opacity;
        ctx.drawImage(upper.canvas, 0, 0);
        ctx.restore();
      }
    }
    const mergedLower: PaintLayerData = {
      ...lower,
      visible: true,
      opacity: 1,
      canvas: mergedCanvas,
    };
    const nextLayers = layersRef.current.filter((_, i) => i !== idx).map(l => (l.id === lower.id ? mergedLower : l));
    applyProjectState(canvasSizeRef.current.width, canvasSizeRef.current.height, nextLayers, lower.id, {
      recordHistory: true,
    });
  }, [applyProjectState, commitSelectionIfNeeded]);

  const handleDeleteActiveLayer = useCallback(() => {
    commitSelectionIfNeeded(false);
    const idx = layersRef.current.findIndex(l => l.id === activeLayerIdRef.current);
    if (idx < 0 || layersRef.current.length <= 1) return;
    if (layersRef.current[idx].isBase) return;
    const nextLayers = layersRef.current.filter((_, i) => i !== idx);
    const nextActive = nextLayers[Math.max(0, idx - 1)].id;
    applyProjectState(canvasSizeRef.current.width, canvasSizeRef.current.height, nextLayers, nextActive, {
      recordHistory: true,
    });
  }, [applyProjectState, commitSelectionIfNeeded]);

  const handleRenameLayerCommit = useCallback(() => {
    if (!editingLayerId) return;
    const trimmed = editingLayerName.trim();
    if (trimmed) {
      const nextLayers = layersRef.current.map(l => (l.id === editingLayerId ? { ...l, name: trimmed } : l));
      layersRef.current = nextLayers;
      setLayers([...nextLayers]);
    }
    setEditingLayerId(null);
  }, [editingLayerId, editingLayerName]);

  /** 保存压平后的底图并保留多图层工程态。 */
  const handleSave = useCallback(async () => {
    if (isSaving) return;
    commitSelectionIfNeeded(false);
    setIsSaving(true);
    try {
      const { width, height } = canvasSizeRef.current;
      const flattened = flattenLayers(width, height, layersRef.current);
      const dataUrl = flattened.toDataURL('image/png');
      const project: Img2ImgPaintProject = {
        width,
        height,
        layers: clonePaintLayers(layersRef.current),
        activeLayerId: activeLayerIdRef.current,
        baseImageSnapshot: dataUrl,
      };
      await onSave({ dataUrl, width, height, project, isBlankCreated });
    } finally {
      setIsSaving(false);
    }
  }, [commitSelectionIfNeeded, isBlankCreated, isSaving, onSave]);

  if (!open) return null;

  const toolItems: { id: PaintTool; label: string; shortcut: string; icon: React.ReactNode }[] = [
    { id: 'brush', label: t('画笔'), shortcut: 'B', icon: <Brush className="h-4 w-4" /> },
    { id: 'eraser', label: t('橡皮'), shortcut: 'E', icon: <Eraser className="h-4 w-4" /> },
    { id: 'eyedropper', label: t('吸管'), shortcut: 'I', icon: <Pipette className="h-4 w-4" /> },
    { id: 'fill', label: t('油漆桶'), shortcut: 'G', icon: <PaintBucket className="h-4 w-4" /> },
    { id: 'blur', label: t('模糊'), shortcut: 'U', icon: <Droplet className="h-4 w-4" /> },
    { id: 'clone', label: t('仿制图章'), shortcut: 'S', icon: <Stamp className="h-4 w-4" /> },
    { id: 'shape', label: t('形状'), shortcut: 'L', icon: <Shapes className="h-4 w-4" /> },
    { id: 'rect-select', label: t('矩形选区'), shortcut: 'M', icon: <SquareDashed className="h-4 w-4" /> },
    { id: 'lasso-select', label: t('套索'), shortcut: 'W', icon: <Lasso className="h-4 w-4" /> },
    { id: 'crop', label: t('裁剪'), shortcut: 'C', icon: <Crop className="h-4 w-4" /> },
  ];

  const activeLayerIdx = layers.findIndex(l => l.id === activeLayerId);
  const canMoveUp = activeLayerIdx >= 0 && activeLayerIdx < layers.length - 1;
  const canMoveDown = activeLayerIdx > 0;
  const canMergeDown = activeLayerIdx > 0;
  const canDeleteLayer = Boolean(activeLayer && !activeLayer.isBase && layers.length > 1);

  const activeBrushCursorSize = tool === 'blur'
    ? blurSize
    : tool === 'clone'
      ? cloneSize
      : brushSize;
  const showBrushRing = cursorOverlay.visible
    && !spacePressed
    && !altPressed
    && !isPanningRef.current
    && (tool === 'brush' || tool === 'eraser' || tool === 'blur' || tool === 'clone');

  const stageCursorClass = spacePressed || isPanningRef.current
    ? 'cursor-grab active:cursor-grabbing'
    : tool === 'eyedropper' || (altPressed && tool !== 'clone' && tool !== 'crop')
      ? 'cursor-crosshair'
      : showBrushRing
        ? 'cursor-none'
        : 'cursor-crosshair';

  const displayedSelectionRect = selection ? getTransformedSelectionRect(selection) : null;
  const showColorSection = tool === 'brush' || tool === 'fill' || tool === 'shape' || tool === 'eyedropper';

  /** 渲染右侧工具属性区 + 图层区（桌面侧栏与移动端抽屉复用）。 */
  const renderInspectorContent = () => (
    <div className="flex h-full flex-col overflow-hidden">
      {/* 上半区：当前工具属性 */}
      <div className="shrink-0 space-y-3 border-b border-gray-200 dark:border-gray-800 p-3 overflow-y-auto max-h-[54%]">
        {/* 画笔 / 橡皮 */}
        {(tool === 'brush' || tool === 'eraser') && (
          <>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-gray-100 dark:bg-gray-800/80 p-1">
              {([
                { id: 'round', label: t('圆') },
                { id: 'soft', label: t('柔') },
                { id: 'square', label: t('方') },
              ] as const).map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setBrushTip(item.id)}
                  className={`rounded-md py-1 text-xs font-medium transition-colors ${
                    brushTip === item.id
                      ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300">
                <span>{t('大小')}</span>
                <span className="font-mono">{brushSize}px</span>
              </div>
              <input
                type="range"
                min={1}
                max={256}
                value={brushSize}
                onChange={e => setBrushSize(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300">
                <span>{t('不透明度')}</span>
                <span className="font-mono">{Math.round(brushOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                value={Math.round(brushOpacity * 100)}
                onChange={e => setBrushOpacity(Number(e.target.value) / 100)}
                className="w-full accent-indigo-600"
              />
            </div>

            <label className="flex items-center justify-between text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
              <span>{t('压感')}</span>
              <input
                type="checkbox"
                checked={pressureEnabled}
                onChange={e => setPressureEnabled(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-indigo-600"
              />
            </label>
          </>
        )}

        {/* 油漆桶 */}
        {tool === 'fill' && (
          <>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300">
                <span>{t('容差')}</span>
                <span className="font-mono">{fillTolerance}</span>
              </div>
              <input
                type="range"
                min={0}
                max={255}
                value={fillTolerance}
                onChange={e => setFillTolerance(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300">
                <span>{t('不透明度')}</span>
                <span className="font-mono">{Math.round(brushOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                value={Math.round(brushOpacity * 100)}
                onChange={e => setBrushOpacity(Number(e.target.value) / 100)}
                className="w-full accent-indigo-600"
              />
            </div>

            <label className="flex items-center justify-between text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
              <span>{t('按合成边界采样')}</span>
              <input
                type="checkbox"
                checked={fillSampleAll}
                onChange={e => setFillSampleAll(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-indigo-600"
              />
            </label>
          </>
        )}

        {/* 模糊 */}
        {tool === 'blur' && (
          <>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300">
                <span>{t('大小')}</span>
                <span className="font-mono">{blurSize}px</span>
              </div>
              <input
                type="range"
                min={4}
                max={160}
                value={blurSize}
                onChange={e => setBlurSize(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300">
                <span>{t('强度')}</span>
                <span className="font-mono">{Math.round(blurStrength * 100)}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={Math.round(blurStrength * 100)}
                onChange={e => setBlurStrength(Number(e.target.value) / 100)}
                className="w-full accent-indigo-600"
              />
            </div>
          </>
        )}

        {/* 仿制图章 */}
        {tool === 'clone' && (
          <>
            <div className="flex items-center justify-between rounded-lg bg-gray-100 dark:bg-gray-800/80 px-2.5 py-1.5 text-xs">
              <span className="flex items-center gap-1.5 text-gray-600 dark:text-gray-300">
                <Crosshair className="h-3.5 w-3.5 text-indigo-500" />
                {t('取样源')}
              </span>
              <span className="font-mono text-gray-800 dark:text-gray-200">
                {cloneSource ? `${Math.round(cloneSource.x)}, ${Math.round(cloneSource.y)}` : t('Alt+点击')}
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300">
                <span>{t('大小')}</span>
                <span className="font-mono">{cloneSize}px</span>
              </div>
              <input
                type="range"
                min={4}
                max={256}
                value={cloneSize}
                onChange={e => setCloneSize(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300">
                <span>{t('不透明度')}</span>
                <span className="font-mono">{Math.round(cloneOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                value={Math.round(cloneOpacity * 100)}
                onChange={e => setCloneOpacity(Number(e.target.value) / 100)}
                className="w-full accent-indigo-600"
              />
            </div>

            <label className="flex items-center justify-between text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
              <span>{t('按合成图层取样')}</span>
              <input
                type="checkbox"
                checked={cloneSampleAll}
                onChange={e => setCloneSampleAll(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-indigo-600"
              />
            </label>
          </>
        )}

        {/* 几何形状 */}
        {tool === 'shape' && (
          <>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-gray-100 dark:bg-gray-800/80 p-1">
              {([
                { id: 'line', label: t('直线'), icon: <Slash className="h-3.5 w-3.5" /> },
                { id: 'rect', label: t('矩形'), icon: <Square className="h-3.5 w-3.5" /> },
                { id: 'ellipse', label: t('椭圆'), icon: <Circle className="h-3.5 w-3.5" /> },
              ] as const).map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setShapeKind(item.id)}
                  className={`flex items-center justify-center gap-1 rounded-md py-1 text-xs font-medium transition-colors ${
                    shapeKind === item.id
                      ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            {shapeKind !== 'line' && (
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 dark:bg-gray-800/80 p-1">
                <button
                  type="button"
                  onClick={() => setShapeFilled(false)}
                  className={`rounded-md py-1 text-xs font-medium ${
                    !shapeFilled
                      ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-gray-600 dark:text-gray-300'
                  }`}
                >
                  {t('仅描边')}
                </button>
                <button
                  type="button"
                  onClick={() => setShapeFilled(true)}
                  className={`rounded-md py-1 text-xs font-medium ${
                    shapeFilled
                      ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-gray-600 dark:text-gray-300'
                  }`}
                >
                  {t('填充')}
                </button>
              </div>
            )}

            {(!shapeFilled || shapeKind === 'line') && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300">
                  <span>{t('线宽')}</span>
                  <span className="font-mono">{shapeStrokeWidth}px</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={64}
                  value={shapeStrokeWidth}
                  onChange={e => setShapeStrokeWidth(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300">
                <span>{t('不透明度')}</span>
                <span className="font-mono">{Math.round(shapeOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                value={Math.round(shapeOpacity * 100)}
                onChange={e => setShapeOpacity(Number(e.target.value) / 100)}
                className="w-full accent-indigo-600"
              />
            </div>
          </>
        )}

        {/* 选区工具操作 */}
        {(tool === 'rect-select' || tool === 'lasso-select') && (
          <div className="space-y-2">
            {displayedSelectionRect ? (
              <>
                <div className="flex items-center justify-between rounded-lg bg-gray-100 dark:bg-gray-800/80 px-2.5 py-1.5 text-xs font-mono text-gray-700 dark:text-gray-200">
                  <span>{Math.round(displayedSelectionRect.width)} × {Math.round(displayedSelectionRect.height)}</span>
                  <span className="text-gray-500 dark:text-gray-400">
                    {Math.round(displayedSelectionRect.x)}, {Math.round(displayedSelectionRect.y)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => commitSelectionIfNeeded(true)}
                    className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1.5 text-xs font-medium text-white"
                  >
                    {t('落定')}
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelection}
                    className="rounded-lg border border-red-300 dark:border-red-800/70 bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/60 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                  >
                    {t('清空区域')}
                  </button>
                </div>
              </>
            ) : (
              <div className="rounded-lg bg-gray-100 dark:bg-gray-800/60 px-2.5 py-2 text-xs text-gray-500 dark:text-gray-400">
                {tool === 'rect-select' ? t('矩形选区') : t('套索选区')}
              </div>
            )}
          </div>
        )}

        {/* 裁剪属性 */}
        {tool === 'crop' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-4 gap-1">
              {CROP_ASPECT_PRESETS.map(preset => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setCropAspectId(preset.id);
                    setCropRect(prev => clampCropRectToAspect(prev, canvasWidth, canvasHeight, preset.ratio));
                  }}
                  className={`rounded-md py-1 text-xs font-medium transition-colors ${
                    cropAspectId === preset.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                  }`}
                >
                  {t(preset.label)}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {([
                { key: 'x', label: 'X', value: cropRect.x, max: Math.max(0, canvasWidth - cropRect.width) },
                { key: 'y', label: 'Y', value: cropRect.y, max: Math.max(0, canvasHeight - cropRect.height) },
                { key: 'width', label: t('宽'), value: cropRect.width, max: canvasWidth - cropRect.x },
                { key: 'height', label: t('高'), value: cropRect.height, max: canvasHeight - cropRect.y },
              ] as const).map(field => (
                <label
                  key={field.key}
                  className="flex items-center justify-between rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/70 px-2 py-1 text-xs"
                >
                  <span className="text-gray-500 dark:text-gray-400">{field.label}</span>
                  <input
                    type="number"
                    min={field.key === 'x' || field.key === 'y' ? 0 : 1}
                    max={field.max}
                    value={Math.round(field.value)}
                    onChange={e => {
                      const num = Number(e.target.value);
                      if (!Number.isFinite(num)) return;
                      setCropRect(prev => {
                        const next = { ...prev, [field.key]: Math.round(num) };
                        next.x = clamp(next.x, 0, Math.max(0, canvasWidth - 1));
                        next.y = clamp(next.y, 0, Math.max(0, canvasHeight - 1));
                        next.width = clamp(next.width, 1, canvasWidth - next.x);
                        next.height = clamp(next.height, 1, canvasHeight - next.y);
                        return next;
                      });
                    }}
                    className="w-14 bg-transparent text-right font-mono text-gray-900 dark:text-gray-100 focus:outline-none"
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setCropAspectId('free');
                  setCropRect(prev => snapCropRectToValidSize(prev, canvasWidth, canvasHeight));
                }}
                className="rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-200"
              >
                {t('贴合 64px')}
              </button>
              <button
                type="button"
                onClick={handleApplyCrop}
                className="rounded-lg bg-indigo-600 hover:bg-indigo-700 py-1.5 text-xs font-medium text-white"
              >
                {t('应用裁剪')}
              </button>
            </div>
          </div>
        )}

        {/* 颜色选择区 */}
        {showColorSection && (
          <div className="space-y-2 pt-1 border-t border-gray-200/80 dark:border-gray-800">
            <div className="flex items-center gap-2">
              <label className="relative h-7 w-9 shrink-0 overflow-hidden rounded-md border border-gray-300 dark:border-gray-700 cursor-pointer">
                <input
                  type="color"
                  value={color}
                  onChange={e => {
                    setColor(e.target.value);
                    recordRecentColor(e.target.value);
                  }}
                  className="absolute -inset-1 h-9 w-11 cursor-pointer border-0 bg-transparent p-0"
                  aria-label={t('选择颜色')}
                />
              </label>
              <input
                type="text"
                value={hexInput}
                onChange={e => {
                  const val = e.target.value;
                  setHexInput(val);
                  if (/^#[0-9a-fA-F]{6}$/.test(val.trim())) {
                    setColor(val.trim().toLowerCase());
                  }
                }}
                onBlur={() => {
                  const normalized = hexInput.trim();
                  if (/^#[0-9a-fA-F]{6}$/.test(normalized)) {
                    setColor(normalized.toLowerCase());
                    recordRecentColor(normalized.toLowerCase());
                  } else {
                    setHexInput(color);
                  }
                }}
                maxLength={7}
                className="w-full rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/80 px-2 py-1 font-mono text-xs uppercase text-gray-900 dark:text-gray-100 focus:border-indigo-500 focus:outline-none"
                aria-label="HEX"
              />
            </div>

            {/* 12 色快捷色盘 */}
            <div className="grid grid-cols-6 gap-1.5">
              {QUICK_PALETTE.map(swatch => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => {
                    setColor(swatch);
                    recordRecentColor(swatch);
                  }}
                  className={`h-5 rounded border transition-transform hover:scale-105 ${
                    color.toLowerCase() === swatch.toLowerCase()
                      ? 'border-indigo-500 ring-2 ring-indigo-500/40'
                      : 'border-gray-300 dark:border-gray-700'
                  }`}
                  style={{ backgroundColor: swatch }}
                  title={swatch}
                />
              ))}
            </div>

            {/* 最近 8 色 */}
            {recentColors.length > 0 && (
              <div className="flex items-center gap-1">
                {recentColors.map(swatch => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColor(swatch)}
                    className={`h-4 flex-1 rounded-xs border ${
                      color.toLowerCase() === swatch.toLowerCase()
                        ? 'border-indigo-500 ring-1 ring-indigo-500/40'
                        : 'border-gray-300/80 dark:border-gray-700'
                    }`}
                    style={{ backgroundColor: swatch }}
                    title={swatch}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 下半区：图层管理 */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 px-3 py-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200">
            <Layers className="h-3.5 w-3.5 text-indigo-500" />
            <span>{t('图层')}</span>
          </div>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={handleAddLayer}
              title={t('新增图层')}
              className="rounded p-1 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleMoveLayer('up')}
              disabled={!canMoveUp}
              title={t('上移图层')}
              className="rounded p-1 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-35"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleMoveLayer('down')}
              disabled={!canMoveDown}
              title={t('下移图层')}
              className="rounded p-1 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-35"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleMergeDown}
              disabled={!canMergeDown}
              title={t('向下合并')}
              className="rounded p-1 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-35"
            >
              <Merge className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleClearActiveLayer}
              disabled={!activeLayer}
              title={t('清空当前层')}
              className="rounded p-1 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-35"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDeleteActiveLayer}
              disabled={!canDeleteLayer}
              title={t('删除图层')}
              className="rounded p-1 text-gray-600 dark:text-gray-300 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400 disabled:opacity-35"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* 当前层不透明度 */}
        {activeLayer && (
          <div className="flex items-center gap-2 border-b border-gray-200/70 dark:border-gray-800/80 px-3 py-1.5 text-xs">
            <span className="shrink-0 text-gray-500 dark:text-gray-400">{t('不透明度')}</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(activeLayer.opacity * 100)}
              onChange={e => handleActiveLayerOpacityChange(Number(e.target.value) / 100)}
              onPointerUp={handleCommitLayerOpacity}
              onKeyUp={handleCommitLayerOpacity}
              className="w-full accent-indigo-600"
            />
            <span className="w-9 shrink-0 text-right font-mono text-gray-600 dark:text-gray-300">
              {Math.round(activeLayer.opacity * 100)}%
            </span>
          </div>
        )}

        {/* 图层列表（顶层在最上方，底图在最下方） */}
        <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
          {[...layers].reverse().map(layer => {
            const isSelected = layer.id === activeLayerId;
            return (
              <div
                key={layer.id}
                onClick={() => {
                  if (layer.id !== activeLayerId) {
                    commitSelectionIfNeeded(true);
                    setActiveLayerId(layer.id);
                    activeLayerIdRef.current = layer.id;
                  }
                }}
                className={`group flex items-center gap-2 rounded-lg px-2 py-1.5 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-indigo-50 dark:bg-indigo-950/50 ring-1 ring-indigo-500/40'
                    : 'hover:bg-gray-100 dark:hover:bg-gray-800/70'
                }`}
              >
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    handleToggleLayerVisibility(layer.id);
                  }}
                  title={layer.visible ? t('隐藏图层') : t('显示图层')}
                  className={`rounded p-0.5 ${
                    layer.visible
                      ? 'text-gray-600 dark:text-gray-300'
                      : 'text-gray-300 dark:text-gray-600'
                  }`}
                >
                  {layer.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>

                <LayerThumbnail canvas={layer.canvas} revision={revision} />

                <div className="min-w-0 flex-1">
                  {editingLayerId === layer.id ? (
                    <input
                      type="text"
                      value={editingLayerName}
                      autoFocus
                      onClick={e => e.stopPropagation()}
                      onChange={e => setEditingLayerName(e.target.value)}
                      onBlur={handleRenameLayerCommit}
                      onKeyDown={e => {
                        if (e.key === 'Enter') handleRenameLayerCommit();
                        if (e.key === 'Escape') setEditingLayerId(null);
                      }}
                      className="w-full rounded border border-indigo-400 bg-white dark:bg-gray-900 px-1 py-0.5 text-xs text-gray-900 dark:text-gray-100 focus:outline-none"
                    />
                  ) : (
                    <div
                      onDoubleClick={e => {
                        e.stopPropagation();
                        setEditingLayerId(layer.id);
                        setEditingLayerName(layer.name);
                      }}
                      className="flex items-center gap-1 truncate text-xs font-medium text-gray-800 dark:text-gray-100"
                    >
                      <span className="truncate">{layer.name}</span>
                      {layer.isBase && (
                        <span className="shrink-0 rounded bg-gray-200 dark:bg-gray-700 px-1 py-0.5 text-[10px] leading-none text-gray-600 dark:text-gray-300">
                          {t('底')}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="text-[10px] font-mono text-gray-400 dark:text-gray-500">
                    {Math.round(layer.opacity * 100)}%
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <ImagePreviewPortal>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('图生图画板')}
        className="fixed inset-0 z-[1400] flex flex-col bg-gray-100 dark:bg-gray-950 text-gray-900 dark:text-gray-100 select-none"
      >
      {/* 顶栏 48px */}
      <header className="relative z-20 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-2.5 sm:px-3">
        {/* 左侧：画布尺寸 + 新建画布浮层 */}
        <div className="relative flex items-center gap-1.5 sm:gap-2">
          <span className="rounded-md bg-gray-100 dark:bg-gray-800 px-2 py-1 font-mono text-xs font-medium text-gray-700 dark:text-gray-200">
            {canvasWidth} × {canvasHeight}
          </span>
          <button
            type="button"
            onClick={() => {
              setBlankWidthInput(String(canvasWidth));
              setBlankHeightInput(String(canvasHeight));
              setBlankPickerOpen(v => !v);
            }}
            className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
              blankPickerOpen
                ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
                : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
            }`}
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t('新建')}</span>
          </button>

          {blankPickerOpen && (
            <div
              data-paint-ui="true"
              className="absolute left-0 top-11 z-40 w-64 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 shadow-xl space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-800 dark:text-gray-100">{t('新建空白画布')}</span>
                <button
                  type="button"
                  onClick={() => setBlankPickerOpen(false)}
                  className="rounded p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1">
                {BLANK_SIZE_PRESETS.map(preset => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setBlankWidthInput(String(preset.width));
                      setBlankHeightInput(String(preset.height));
                    }}
                    className={`rounded-md border px-2 py-1 font-mono text-[11px] transition-colors ${
                      Number(blankWidthInput) === preset.width && Number(blankHeightInput) === preset.height
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300'
                        : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <label className="flex items-center justify-between rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/80 px-2 py-1 text-xs">
                  <span className="text-gray-500">{t('宽')}</span>
                  <input
                    type="number"
                    min={64}
                    max={4096}
                    step={64}
                    value={blankWidthInput}
                    onChange={e => setBlankWidthInput(e.target.value)}
                    className="w-16 bg-transparent text-right font-mono text-gray-900 dark:text-gray-100 focus:outline-none"
                  />
                </label>
                <label className="flex items-center justify-between rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/80 px-2 py-1 text-xs">
                  <span className="text-gray-500">{t('高')}</span>
                  <input
                    type="number"
                    min={64}
                    max={4096}
                    step={64}
                    value={blankHeightInput}
                    onChange={e => setBlankHeightInput(e.target.value)}
                    className="w-16 bg-transparent text-right font-mono text-gray-900 dark:text-gray-100 focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-1 rounded-lg bg-gray-100 dark:bg-gray-800 p-1">
                {([
                  { id: 'white', label: t('白底') },
                  { id: 'gray', label: t('灰底') },
                  { id: 'transparent', label: t('透明') },
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBlankBg(opt.id)}
                    className={`rounded-md py-1 text-xs font-medium ${
                      blankBg === opt.id
                        ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-400 shadow-xs'
                        : 'text-gray-600 dark:text-gray-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => handleCreateBlankCanvas(Number(blankWidthInput), Number(blankHeightInput), blankBg)}
                className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-700 py-1.5 text-xs font-medium text-white"
              >
                {t('创建画布')}
              </button>
            </div>
          )}
        </div>

        {/* 中央：撤销/重做、缩放、旋转/翻转、对比 */}
        <div className="flex items-center gap-0.5 sm:gap-1 overflow-x-auto">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!historyMeta.canUndo}
            title={`${t('撤销')} (Ctrl+Z)`}
            className="rounded-lg p-1.5 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!historyMeta.canRedo}
            title={`${t('重做')} (Ctrl+Shift+Z)`}
            className="rounded-lg p-1.5 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-35"
          >
            <Redo2 className="h-4 w-4" />
          </button>

          <div className="mx-1 h-4 w-px bg-gray-200 dark:bg-gray-700" />

          <button
            type="button"
            onClick={() => setZoom(z => clamp(z / 1.25, MIN_ZOOM, MAX_ZOOM))}
            title={t('缩小')}
            className="rounded-lg p-1.5 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => fitViewport()}
            title={t('适应画布')}
            className="min-w-[46px] rounded-lg px-1.5 py-1 font-mono text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom(z => clamp(z * 1.25, MIN_ZOOM, MAX_ZOOM))}
            title={t('放大')}
            className="rounded-lg p-1.5 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <ZoomIn className="h-4 w-4" />
          </button>

          <div className="mx-1 hidden h-4 w-px bg-gray-200 dark:bg-gray-700 sm:block" />

          <button
            type="button"
            onClick={() => handleTransformCanvas('rotate-ccw')}
            title={t('逆时针旋转 90°')}
            className="hidden sm:inline-flex rounded-lg p-1.5 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => handleTransformCanvas('rotate-cw')}
            title={t('顺时针旋转 90°')}
            className="hidden sm:inline-flex rounded-lg p-1.5 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <RotateCw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => handleTransformCanvas('flip-h')}
            title={t('水平翻转')}
            className="hidden md:inline-flex rounded-lg p-1.5 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <FlipHorizontal2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => handleTransformCanvas('flip-v')}
            title={t('垂直翻转')}
            className="hidden md:inline-flex rounded-lg p-1.5 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <FlipVertical2 className="h-4 w-4" />
          </button>

          {hasOriginalImage && (
            <>
              <div className="mx-1 h-4 w-px bg-gray-200 dark:bg-gray-700" />
              <button
                type="button"
                onPointerDown={() => setIsComparingOriginal(true)}
                onPointerUp={() => setIsComparingOriginal(false)}
                onPointerLeave={() => setIsComparingOriginal(false)}
                onPointerCancel={() => setIsComparingOriginal(false)}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                  isComparingOriginal
                    ? 'bg-indigo-600 text-white'
                    : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('对比')}</span>
              </button>
            </>
          )}
        </div>

        {/* 右侧：手机属性抽屉开关 + 取消 + 保存底图 */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMobilePanelOpen(v => !v)}
            title={t('属性与图层')}
            className={`lg:hidden rounded-lg p-1.5 transition-colors ${
              mobilePanelOpen
                ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
                : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            {t('取消')}
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving || isLoadingBase}
            className="flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-medium text-white shadow-xs disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{isSaving ? t('保存中…') : t('保存底图')}</span>
          </button>
        </div>
      </header>

      {/* 主体三区 */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* 左侧 52px 图标工具条 */}
        <aside className="z-10 flex w-11 sm:w-[52px] shrink-0 flex-col items-center justify-between border-r border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 py-2 overflow-y-auto">
          <div className="flex flex-col items-center gap-1">
            {toolItems.map(item => {
              const active = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTool(item.id)}
                  title={`${item.label} (${item.shortcut})`}
                  aria-label={`${item.label} (${item.shortcut})`}
                  aria-pressed={active}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                    active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
                  }`}
                >
                  {item.icon}
                </button>
              );
            })}
          </div>

          {/* 底部当前色块指示 */}
          <label
            title={color.toUpperCase()}
            className="relative mt-2 h-7 w-7 shrink-0 overflow-hidden rounded-full border-2 border-white dark:border-gray-800 shadow ring-1 ring-gray-300 dark:ring-gray-600 cursor-pointer"
          >
            <input
              type="color"
              value={color}
              onChange={e => {
                setColor(e.target.value);
                recordRecentColor(e.target.value);
              }}
              className="absolute -inset-2 h-11 w-11 cursor-pointer border-0 bg-transparent p-0"
              aria-label={t('当前颜色')}
            />
          </label>
        </aside>

        {/* 中间画布舞台 */}
        <main
          ref={stageRef}
          onWheel={handleStageWheel}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
          onPointerLeave={() => setCursorOverlay(prev => ({ ...prev, visible: false }))}
          onContextMenu={e => e.preventDefault()}
          className={`relative flex-1 overflow-hidden bg-gray-200/80 dark:bg-gray-950 touch-none ${stageCursorClass}`}
        >
          {/* 居中缩放画布容器 */}
          <div
            className="absolute left-1/2 top-1/2"
            style={{
              width: canvasWidth * zoom,
              height: canvasHeight * zoom,
              transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px)`,
            }}
          >
            <div
              data-safe-mode-work="true"
              data-safe-mode-canvas="true"
              className="relative h-full w-full shadow-2xl ring-1 ring-black/15 dark:ring-white/15 bg-white dark:bg-gray-900"
              style={CHECKERBOARD_STYLE}
            >
              <canvas
                ref={displayCanvasRef}
                data-safe-mode-image="true"
                className="block h-full w-full"
                style={{ imageRendering: zoom >= 3 ? 'pixelated' : 'auto' }}
              />

              {/* 选区与草图路径 SVG 叠加层 */}
              {(displayedSelectionRect || draftSelectionRect || draftLassoPoints || (tool === 'clone' && (cloneLiveCursor || cloneSource))) && (
                <svg
                  viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}
                  className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                >
                  {/* 正在拖拽创建的矩形选区 */}
                  {draftSelectionRect && (
                    <rect
                      x={draftSelectionRect.x}
                      y={draftSelectionRect.y}
                      width={draftSelectionRect.width}
                      height={draftSelectionRect.height}
                      fill="rgba(99, 102, 241, 0.12)"
                      stroke="#6366f1"
                      strokeWidth={1.5}
                      strokeDasharray="6 4"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}

                  {/* 正在拖拽创建的套索路径 */}
                  {draftLassoPoints && draftLassoPoints.length >= 2 && (
                    <polyline
                      points={draftLassoPoints.map(p => `${p.x},${p.y}`).join(' ')}
                      fill="rgba(99, 102, 241, 0.1)"
                      stroke="#6366f1"
                      strokeWidth={1.5}
                      strokeDasharray="6 4"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}

                  {/* 已确定的活动选区轮廓 */}
                  {selection && displayedSelectionRect && (
                    <>
                      {selection.kind === 'lasso' && selection.polygon && !selection.floatingCanvas ? (
                        <polygon
                          points={selection.polygon.map(p => `${p.x},${p.y}`).join(' ')}
                          fill="rgba(99, 102, 241, 0.08)"
                          stroke="#ffffff"
                          strokeWidth={2}
                          vectorEffect="non-scaling-stroke"
                        />
                      ) : null}
                      <rect
                        x={displayedSelectionRect.x}
                        y={displayedSelectionRect.y}
                        width={displayedSelectionRect.width}
                        height={displayedSelectionRect.height}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                      />
                      <rect
                        x={displayedSelectionRect.x}
                        y={displayedSelectionRect.y}
                        width={displayedSelectionRect.width}
                        height={displayedSelectionRect.height}
                        fill="none"
                        stroke="#4f46e5"
                        strokeWidth={1.5}
                        strokeDasharray="6 4"
                        vectorEffect="non-scaling-stroke"
                      />
                    </>
                  )}

                  {/* 仿制图章取样准星 */}
                  {tool === 'clone' && (cloneLiveCursor || cloneSource) && (() => {
                    const pt = cloneLiveCursor ?? cloneSource!;
                    const arm = 8 / Math.max(0.25, zoom);
                    return (
                      <g>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={arm * 0.7}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth={2.5}
                          vectorEffect="non-scaling-stroke"
                        />
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={arm * 0.7}
                          fill="none"
                          stroke="#4f46e5"
                          strokeWidth={1.5}
                          vectorEffect="non-scaling-stroke"
                        />
                        <line
                          x1={pt.x - arm}
                          y1={pt.y}
                          x2={pt.x + arm}
                          y2={pt.y}
                          stroke="#4f46e5"
                          strokeWidth={1.5}
                          vectorEffect="non-scaling-stroke"
                        />
                        <line
                          x1={pt.x}
                          y1={pt.y - arm}
                          x2={pt.x}
                          y2={pt.y + arm}
                          stroke="#4f46e5"
                          strokeWidth={1.5}
                          vectorEffect="non-scaling-stroke"
                        />
                      </g>
                    );
                  })()}
                </svg>
              )}

              {/* 活动选区四角缩放控点 */}
              {displayedSelectionRect && (
                <div
                  className="pointer-events-none absolute"
                  style={{
                    left: displayedSelectionRect.x * zoom,
                    top: displayedSelectionRect.y * zoom,
                    width: displayedSelectionRect.width * zoom,
                    height: displayedSelectionRect.height * zoom,
                  }}
                >
                  {([
                    { handle: 'nw', cls: '-left-1.5 -top-1.5 cursor-nwse-resize' },
                    { handle: 'ne', cls: '-right-1.5 -top-1.5 cursor-nesw-resize' },
                    { handle: 'sw', cls: '-left-1.5 -bottom-1.5 cursor-nesw-resize' },
                    { handle: 'se', cls: '-right-1.5 -bottom-1.5 cursor-nwse-resize' },
                  ] as const).map(item => (
                    <div
                      key={item.handle}
                      onPointerDown={e => handleSelectionHandlePointerDown(e, item.handle)}
                      className={`pointer-events-auto absolute h-3 w-3 rounded-xs border border-indigo-600 bg-white shadow ${item.cls}`}
                    />
                  ))}
                </div>
              )}

              {/* 裁剪遮罩与 8 向控点 */}
              {tool === 'crop' && (
                <div className="absolute inset-0">
                  {/* 四周暗化遮罩 */}
                  <div
                    className="pointer-events-none absolute left-0 right-0 top-0 bg-black/50"
                    style={{ height: cropRect.y * zoom }}
                  />
                  <div
                    className="pointer-events-none absolute left-0 right-0 bottom-0 bg-black/50"
                    style={{ height: Math.max(0, (canvasHeight - cropRect.y - cropRect.height) * zoom) }}
                  />
                  <div
                    className="pointer-events-none absolute left-0 bg-black/50"
                    style={{
                      top: cropRect.y * zoom,
                      height: cropRect.height * zoom,
                      width: cropRect.x * zoom,
                    }}
                  />
                  <div
                    className="pointer-events-none absolute right-0 bg-black/50"
                    style={{
                      top: cropRect.y * zoom,
                      height: cropRect.height * zoom,
                      width: Math.max(0, (canvasWidth - cropRect.x - cropRect.width) * zoom),
                    }}
                  />

                  {/* 裁剪框本体 + 三分线 + 8 向控点 */}
                  <div
                    onPointerDown={e => handleCropHandlePointerDown(e, 'move')}
                    className="absolute border-2 border-white shadow-[0_0_0_1px_rgba(79,70,229,0.9)] cursor-move"
                    style={{
                      left: cropRect.x * zoom,
                      top: cropRect.y * zoom,
                      width: cropRect.width * zoom,
                      height: cropRect.height * zoom,
                    }}
                  >
                    <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                      <div className="border-r border-b border-white/35" />
                      <div className="border-r border-b border-white/35" />
                      <div className="border-b border-white/35" />
                      <div className="border-r border-b border-white/35" />
                      <div className="border-r border-b border-white/35" />
                      <div className="border-b border-white/35" />
                      <div className="border-r border-white/35" />
                      <div className="border-r border-white/35" />
                      <div />
                    </div>

                    {([
                      { handle: 'nw', cls: '-left-1.5 -top-1.5 cursor-nwse-resize' },
                      { handle: 'n', cls: 'left-1/2 -top-1.5 -translate-x-1/2 cursor-ns-resize' },
                      { handle: 'ne', cls: '-right-1.5 -top-1.5 cursor-nesw-resize' },
                      { handle: 'e', cls: '-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
                      { handle: 'se', cls: '-right-1.5 -bottom-1.5 cursor-nwse-resize' },
                      { handle: 's', cls: 'left-1/2 -bottom-1.5 -translate-x-1/2 cursor-ns-resize' },
                      { handle: 'sw', cls: '-left-1.5 -bottom-1.5 cursor-nesw-resize' },
                      { handle: 'w', cls: '-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
                    ] as const).map(item => (
                      <div
                        key={item.handle}
                        onPointerDown={e => handleCropHandlePointerDown(e, item.handle)}
                        className={`absolute h-3 w-3 rounded-xs border border-indigo-600 bg-white shadow ${item.cls}`}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 实时笔刷圆环光标 */}
          {showBrushRing && (
            <div
              className="pointer-events-none absolute z-20 rounded-full border border-indigo-500/90 shadow-[0_0_0_1px_rgba(255,255,255,0.85)]"
              style={{
                width: Math.max(4, activeBrushCursorSize * zoom),
                height: Math.max(4, activeBrushCursorSize * zoom),
                left: cursorOverlay.x,
                top: cursorOverlay.y,
                transform: 'translate(-50%, -50%)',
              }}
            />
          )}

          {/* 裁剪底部精简浮条 */}
          {tool === 'crop' && (
            <div
              data-paint-ui="true"
              className="absolute bottom-3 left-1/2 z-30 flex max-w-[94%] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white/95 dark:bg-gray-900/95 px-2.5 py-1.5 shadow-lg backdrop-blur-xs"
            >
              <span className="font-mono text-xs text-gray-600 dark:text-gray-300 px-1">
                {Math.round(cropRect.width)} × {Math.round(cropRect.height)}
              </span>
              <div className="h-4 w-px bg-gray-200 dark:bg-gray-700" />
              {CROP_ASPECT_PRESETS.slice(0, 6).map(preset => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setCropAspectId(preset.id);
                    setCropRect(prev => clampCropRectToAspect(prev, canvasWidth, canvasHeight, preset.ratio));
                  }}
                  className={`rounded-md px-1.5 py-1 text-xs font-medium ${
                    cropAspectId === preset.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
                  }`}
                >
                  {t(preset.label)}
                </button>
              ))}
              <div className="h-4 w-px bg-gray-200 dark:bg-gray-700" />
              <button
                type="button"
                onClick={() => {
                  setCropAspectId('free');
                  setCropRect(prev => snapCropRectToValidSize(prev, canvasWidth, canvasHeight));
                }}
                className="rounded-md border border-gray-300 dark:border-gray-700 px-2 py-1 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                {t('贴合 64px')}
              </button>
              <button
                type="button"
                onClick={handleApplyCrop}
                className="rounded-md bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1 text-xs font-medium text-white"
              >
                {t('应用裁剪')}
              </button>
            </div>
          )}

          {/* 加载遮罩 */}
          {isLoadingBase && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
              <div className="rounded-lg bg-white dark:bg-gray-900 px-4 py-2 text-xs font-medium shadow-lg">
                {t('加载底图中…')}
              </div>
            </div>
          )}
        </main>

        {/* 右侧 260px 面板（桌面端常驻） */}
        <aside className="hidden lg:flex w-[260px] shrink-0 flex-col border-l border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          {renderInspectorContent()}
        </aside>

        {/* 小屏属性与图层抽屉（不挤压画布） */}
        {mobilePanelOpen && (
          <div className="lg:hidden fixed inset-0 z-40 flex justify-end">
            <div
              className="absolute inset-0 bg-black/35"
              onClick={() => setMobilePanelOpen(false)}
            />
            <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-l border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-2xl">
              <div className="flex h-10 shrink-0 items-center justify-between border-b border-gray-200 dark:border-gray-800 px-3">
                <span className="text-xs font-semibold text-gray-800 dark:text-gray-100">{t('属性与图层')}</span>
                <button
                  type="button"
                  onClick={() => setMobilePanelOpen(false)}
                  className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="min-h-0 flex-1">{renderInspectorContent()}</div>
            </div>
          </div>
        )}
      </div>
      </div>
    </ImagePreviewPortal>
  );
};

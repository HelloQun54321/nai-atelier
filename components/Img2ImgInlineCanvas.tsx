import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Brush,
  Check,
  Crop,
  Eraser,
  Eye,
  FileDown,
  FlipHorizontal2,
  FlipVertical2,
  Maximize2,
  Minimize2,
  PaintBucket,
  Pipette,
  Redo2,
  RotateCcw,
  RotateCw,
  Trash2,
  Undo2,
  WandSparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { t, useLanguage } from '../services/i18n';
import {
  canvasToDataUrl,
  createBlankCanvasDataUrl,
  dataUrlToBlob,
  IMAGE_EDIT_MAX_DIMENSION,
  IMAGE_EDIT_MIN_DIMENSION,
  ImageQuickTransform,
  IMG2IMG_DIMENSION_PRESETS,
  transformImageDataUrl,
} from '../services/imageEdit';
import {
  BrushTip,
  clampCropRectToAspect,
  createPaintCanvas,
  CROP_ASPECT_PRESETS,
  CropRect,
  drawBrushSegment,
  floodFillImageData,
  hexToRgba,
  InlinePaintTool,
  rgbaToHex,
  snapCropRectToValidSize,
} from '../services/img2imgCanvasEngine';
import { isTopmostModal } from './useModalA11y';

const QUICK_COLORS = ['#111827', '#ffffff', '#ef4444', '#ec4899', '#3b82f6', '#eab308'] as const;
const MAX_SKETCH_HISTORY = 30;
const CHECKERBOARD_BG: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, rgba(148,163,184,0.18) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.18) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.18) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.18) 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
};

type CropHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move';

/** 与 ImageEditCanvas 一致的无损 Portal 容器：切全屏时仅移动宿主节点，不重建 canvas 也不丢失涂鸦与撤销栈。 */
const InlineCanvasHost: React.FC<{ fullscreen: boolean; children: React.ReactNode }> = ({ fullscreen, children }) => {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [host] = useState<HTMLDivElement | null>(() => {
    if (typeof document === 'undefined') return null;
    const node = document.createElement('div');
    node.className = 'contents';
    return node;
  });

  useLayoutEffect(() => {
    if (!host) return;
    const anchor = anchorRef.current;
    const target = fullscreen
      ? (document.querySelector<HTMLElement>('.agent-stage') || document.body)
      : anchor;
    if (target && host.parentElement !== target) target.appendChild(host);
  }, [fullscreen, host]);

  useEffect(() => () => { host?.remove(); }, [host]);
  return <div ref={anchorRef} className="contents">{host ? createPortal(children, host) : null}</div>;
};

export interface Img2ImgBlankCanvasPickerProps {
  open: boolean;
  defaultWidth?: number;
  defaultHeight?: number;
  onClose: () => void;
  onCreate: (dataUrl: string) => void | Promise<void>;
}

/** 轻量新建空白画布弹层：按常用比例或自定义尺寸选底色直接起稿。 */
export const Img2ImgBlankCanvasPicker: React.FC<Img2ImgBlankCanvasPickerProps> = ({
  open,
  defaultWidth = 832,
  defaultHeight = 1216,
  onClose,
  onCreate,
}) => {
  useLanguage();
  const [width, setWidth] = useState(defaultWidth);
  const [height, setHeight] = useState(defaultHeight);
  const [bg, setBg] = useState<'white' | 'gray' | 'transparent'>('white');

  useEffect(() => {
    if (!open) return;
    setWidth(defaultWidth || 832);
    setHeight(defaultHeight || 1216);
  }, [open, defaultWidth, defaultHeight]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCreate = () => {
    const dataUrl = createBlankCanvasDataUrl(width, height, bg);
    onClose();
    void onCreate(dataUrl);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('新建空白画布')}
      className="fixed inset-0 z-[1350] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="appearance-panel w-full max-w-xs space-y-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-2xl dark:border-gray-800 dark:bg-gray-900"
        onClick={event => event.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-gray-900 dark:text-gray-100">{t('新建画布')}</span>
          <button type="button" onClick={onClose} aria-label={t('关闭')} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {IMG2IMG_DIMENSION_PRESETS.map(preset => {
            const active = width === preset.width && height === preset.height;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => { setWidth(preset.width); setHeight(preset.height); }}
                className={`h-8 rounded-lg border font-mono text-xs font-medium transition ${
                  active
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-200'
                    : 'border-gray-200 bg-white text-gray-700 hover:border-indigo-300 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200'
                }`}
              >
                {preset.width} × {preset.height}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-gray-500 dark:text-gray-400">
            <span>{t('宽')}</span>
            <input
              type="number"
              min={IMAGE_EDIT_MIN_DIMENSION}
              max={IMAGE_EDIT_MAX_DIMENSION}
              step={64}
              value={width}
              onChange={event => setWidth(Number(event.target.value) || 832)}
              className="h-8 w-full rounded-lg border border-gray-200 bg-gray-50 px-2 font-mono text-gray-800 outline-none focus:border-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            />
          </label>
          <label className="flex items-center gap-1.5 text-gray-500 dark:text-gray-400">
            <span>{t('高')}</span>
            <input
              type="number"
              min={IMAGE_EDIT_MIN_DIMENSION}
              max={IMAGE_EDIT_MAX_DIMENSION}
              step={64}
              value={height}
              onChange={event => setHeight(Number(event.target.value) || 1216)}
              className="h-8 w-full rounded-lg border border-gray-200 bg-gray-50 px-2 font-mono text-gray-800 outline-none focus:border-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-lg bg-gray-100 p-1 text-xs font-medium dark:bg-gray-800">
          {([['white', '白底'], ['gray', '灰底'], ['transparent', '透明']] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setBg(key)}
              className={`h-7 rounded-md transition ${
                bg === key
                  ? 'bg-white text-indigo-600 shadow-sm dark:bg-gray-700 dark:text-indigo-300'
                  : 'text-gray-600 hover:text-gray-900 dark:text-gray-300'
              }`}
            >
              {t(label)}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleCreate}
          className="h-9 w-full rounded-lg bg-indigo-600 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-500"
        >
          {t('创建画布')}
        </button>
      </div>
    </div>,
    document.querySelector<HTMLElement>('.agent-stage') || document.body,
  );
};

export interface Img2ImgInlineCanvasProps {
  /** 原底图 DataURL。 */
  baseImage: string;
  /** 父级提交生成用的合成画布 ref；每笔结束立即将 底图+涂鸦 合成同步到此处。 */
  compositeCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  width: number;
  height: number;
  isBusy?: boolean;
  safeMode?: boolean;
  /** 裁剪/旋转/翻转改变了画布本身时回写持久化底图。 */
  onCommitCanvasImage: (dataUrl: string) => void | Promise<void>;
  onSendToInpaint?: () => void;
  onOpenDirectorTools?: () => void;
  onClearBaseImage?: () => void;
  canImportBaseMeta?: boolean;
  onImportBaseMeta?: () => void;
  notify?: (message: string, type?: 'success' | 'error') => void;
}

/**
 * 图生图内嵌双层即时轻画板：
 * - 底层原底图 + 顶层透明涂鸦层，拿笔即画、落笔即实时同步到生成画布；
 * - 橡皮/清空涂鸦不破坏原底图，按住对比瞬看原图；
 * - 点击右上角放大切入纯画布 + 圆角悬浮胶囊全屏精修（无 PS 三栏壳）。
 */
export const Img2ImgInlineCanvas: React.FC<Img2ImgInlineCanvasProps> = ({
  baseImage,
  compositeCanvasRef,
  width,
  height,
  isBusy = false,
  safeMode = false,
  onCommitCanvasImage,
  onSendToInpaint,
  onOpenDirectorTools,
  onClearBaseImage,
  canImportBaseMeta = false,
  onImportBaseMeta,
  notify,
}) => {
  useLanguage();
  const baseCanvasRef = useRef<HTMLCanvasElement>(null);
  const sketchCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  const [canvasSize, setCanvasSize] = useState({ width: width || 0, height: height || 0 });
  const [tool, setTool] = useState<InlinePaintTool>('brush');
  const [tip, setTip] = useState<BrushTip>('round');
  const [color, setColor] = useState('#ec4899');
  const [brushSize, setBrushSize] = useState(24);
  const [fillTolerance, setFillTolerance] = useState(32);
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [comparingOriginal, setComparingOriginal] = useState(false);
  const [displaySize, setDisplaySize] = useState({ width: 0, height: 0 });
  const [hasSketch, setHasSketch] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [isSpacePanning, setIsSpacePanning] = useState(false);
  const [isDraggingPan, setIsDraggingPan] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);

  // 裁剪状态
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [cropAspectId, setCropAspectId] = useState<string>('free');
  const cropDragRef = useRef<{
    handle: CropHandle;
    startX: number;
    startY: number;
    initial: CropRect;
  } | null>(null);

  // 绘制与撤销栈 ref
  const undoStackRef = useRef<ImageData[]>([]);
  const redoStackRef = useRef<ImageData[]>([]);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const strokeSavedRef = useRef(false);
  const panRef = useRef<{ startX: number; startY: number; scrollLeft: number; scrollTop: number } | null>(null);
  const spaceHeldRef = useRef(false);
  const internalCommitRef = useRef<string | null>(null);

  /** 检测涂鸦层是否存在非透明像素。 */
  const checkSketchInk = useCallback((): boolean => {
    const sketch = sketchCanvasRef.current;
    if (!sketch || !sketch.width || !sketch.height) return false;
    const ctx = sketch.getContext('2d', { willReadFrequently: true });
    if (!ctx) return false;
    const data = ctx.getImageData(0, 0, sketch.width, sketch.height).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) return true;
    }
    return false;
  }, []);

  /** 将底层底图与顶层涂鸦实时合成到父组件提交画布（零等待，随时点生成）。 */
  const syncComposite = useCallback((updateInkFlag = true) => {
    const base = baseCanvasRef.current;
    const sketch = sketchCanvasRef.current;
    const target = compositeCanvasRef.current;
    if (!base || !sketch || !target || !base.width || !base.height) return;
    if (target.width !== base.width || target.height !== base.height) {
      target.width = base.width;
      target.height = base.height;
    }
    const ctx = target.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.drawImage(base, 0, 0);
    ctx.drawImage(sketch, 0, 0);
    if (updateInkFlag) setHasSketch(checkSketchInk());
  }, [compositeCanvasRef, checkSketchInk]);

  const syncHistoryFlags = useCallback(() => {
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
  }, []);

  const pushUndoSnapshot = useCallback(() => {
    const sketch = sketchCanvasRef.current;
    if (!sketch || !sketch.width || !sketch.height) return;
    const ctx = sketch.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    undoStackRef.current.push(ctx.getImageData(0, 0, sketch.width, sketch.height));
    if (undoStackRef.current.length > MAX_SKETCH_HISTORY) undoStackRef.current.shift();
    redoStackRef.current = [];
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const handleUndo = useCallback(() => {
    const sketch = sketchCanvasRef.current;
    const prev = undoStackRef.current.pop();
    if (!sketch || !prev) return;
    const ctx = sketch.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    redoStackRef.current.push(ctx.getImageData(0, 0, sketch.width, sketch.height));
    ctx.putImageData(prev, 0, 0);
    syncHistoryFlags();
    syncComposite(true);
  }, [syncComposite, syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    const sketch = sketchCanvasRef.current;
    const next = redoStackRef.current.pop();
    if (!sketch || !next) return;
    const ctx = sketch.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    undoStackRef.current.push(ctx.getImageData(0, 0, sketch.width, sketch.height));
    ctx.putImageData(next, 0, 0);
    syncHistoryFlags();
    syncComposite(true);
  }, [syncComposite, syncHistoryFlags]);

  const handleClearSketch = useCallback(() => {
    const sketch = sketchCanvasRef.current;
    if (!sketch || !sketch.width || !sketch.height || !hasSketch) return;
    pushUndoSnapshot();
    const ctx = sketch.getContext('2d');
    ctx?.clearRect(0, 0, sketch.width, sketch.height);
    syncComposite(true);
  }, [hasSketch, pushUndoSnapshot, syncComposite]);

  // 载入原底图：初始化双层画布并清空旧涂鸦栈（若是由裁剪/旋转自己触发则已在内部同步）
  useEffect(() => {
    if (!baseImage) return;
    if (internalCommitRef.current === baseImage) {
      internalCommitRef.current = null;
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const blob = await dataUrlToBlob(baseImage);
        const bitmap = await createImageBitmap(blob);
        if (cancelled) { bitmap.close(); return; }
        const base = baseCanvasRef.current;
        const sketch = sketchCanvasRef.current;
        if (!base || !sketch) { bitmap.close(); return; }
        base.width = bitmap.width;
        base.height = bitmap.height;
        sketch.width = bitmap.width;
        sketch.height = bitmap.height;
        const bctx = base.getContext('2d');
        const sctx = sketch.getContext('2d');
        bctx?.clearRect(0, 0, bitmap.width, bitmap.height);
        bctx?.drawImage(bitmap, 0, 0);
        sctx?.clearRect(0, 0, bitmap.width, bitmap.height);
        bitmap.close();
        undoStackRef.current = [];
        redoStackRef.current = [];
        setHasSketch(false);
        setCanUndo(false);
        setCanRedo(false);
        setCropRect(null);
        setZoom(1);
        setCanvasSize({ width: base.width, height: base.height });
        syncComposite(false);
      } catch { /* 解码失败由外层错误提示接管 */ }
    })();
    return () => { cancelled = true; };
  }, [baseImage, syncComposite]);

  // 视口自适应基础显示尺寸
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || !canvasSize.width || !canvasSize.height) return;
    const update = () => {
      const pad = fullscreen ? 24 : 16;
      const availW = Math.max(160, stage.clientWidth - pad * 2);
      const maxH = fullscreen
        ? Math.max(240, window.innerHeight - 170)
        : Math.max(260, Math.min(stage.clientHeight - pad * 2 || 420, Math.round(window.innerHeight * 0.5)));
      const scale = Math.min(availW / canvasSize.width, maxH / canvasSize.height, 1);
      setDisplaySize({
        width: Math.max(1, Math.round(canvasSize.width * scale)),
        height: Math.max(1, Math.round(canvasSize.height * scale)),
      });
    };
    update();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    ro?.observe(stage);
    window.addEventListener('resize', update);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [canvasSize.width, canvasSize.height, fullscreen]);

  // 键盘快捷键（Space 漫游、Esc 退出裁剪/全屏、Ctrl+Z/Y 撤销重做、单键切工具仅在全屏激活防抢输入框）
  useEffect(() => {
    const isVisible = () => {
      let node: HTMLElement | null = stageRef.current;
      while (node) {
        if (node.hidden) return false;
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        node = node.parentElement;
      }
      return Boolean(stageRef.current);
    };
    const isEditable = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isVisible()) return;
      if (event.key === 'Escape') {
        if (tool === 'crop') {
          event.preventDefault();
          setTool('brush');
          setCropRect(null);
          return;
        }
        if (fullscreen && isTopmostModal(modalRef.current)) {
          event.preventDefault();
          setFullscreen(false);
          return;
        }
      }
      if (isEditable(event.target)) return;

      if (event.code === 'Space' && !event.repeat && !(event.target instanceof HTMLElement && event.target.closest('button, a'))) {
        event.preventDefault();
        spaceHeldRef.current = true;
        setIsSpacePanning(true);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        if (fullscreen || hasSketch || canUndo || canRedo) {
          event.preventDefault();
          if (event.shiftKey) handleRedo();
          else handleUndo();
        }
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        if (fullscreen || canRedo) {
          event.preventDefault();
          handleRedo();
        }
        return;
      }
      if (!fullscreen || event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'b') setTool('brush');
      else if (key === 'e') setTool('eraser');
      else if (key === 'i') setTool('eyedropper');
      else if (key === 'g') setTool('fill');
      else if (key === 'c') {
        setTool('crop');
        setCropRect({ x: 0, y: 0, width: canvasSize.width, height: canvasSize.height });
      } else if (key === '[') setBrushSize(prev => Math.max(2, prev - 4));
      else if (key === ']') setBrushSize(prev => Math.min(128, prev + 4));
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        spaceHeldRef.current = false;
        setIsSpacePanning(false);
      }
    };
    const onBlur = () => {
      spaceHeldRef.current = false;
      setIsSpacePanning(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [fullscreen, tool, hasSketch, canUndo, canRedo, handleUndo, handleRedo, canvasSize.width, canvasSize.height]);

  const toCanvasCoords = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sketchCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  /** 从合成画面吸取颜色（同时兼容底图色和涂鸦色）。 */
  const pickColorAt = (x: number, y: number) => {
    syncComposite(false);
    const comp = compositeCanvasRef.current;
    if (!comp || !comp.width || !comp.height) return;
    const ctx = comp.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const px = Math.max(0, Math.min(comp.width - 1, Math.floor(x)));
    const py = Math.max(0, Math.min(comp.height - 1, Math.floor(y)));
    const [r, g, b] = ctx.getImageData(px, py, 1, 1).data;
    setColor(rgbaToHex(r, g, b));
  };

  const handleStageWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey && !event.metaKey && !fullscreen) return;
    event.preventDefault();
    const delta = event.deltaY < 0 ? 0.25 : -0.25;
    setZoom(prev => Math.max(fullscreen ? 0.5 : 1, Math.min(fullscreen ? 6 : 4, Math.round((prev + delta) * 100) / 100)));
  };

  const handleStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (!stage) return;
    if (event.button === 1 || event.button === 2 || spaceHeldRef.current) {
      event.preventDefault();
      panRef.current = {
        startX: event.clientX,
        startY: event.clientY,
        scrollLeft: stage.scrollLeft,
        scrollTop: stage.scrollTop,
      };
      setIsDraggingPan(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };

  const handleStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!panRef.current || !stageRef.current) return;
    stageRef.current.scrollLeft = panRef.current.scrollLeft - (event.clientX - panRef.current.startX);
    stageRef.current.scrollTop = panRef.current.scrollTop - (event.clientY - panRef.current.startY);
  };

  const handleStagePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!panRef.current) return;
    panRef.current = null;
    setIsDraggingPan(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleCanvasPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (isBusy || safeMode || tool === 'crop') return;
    if (event.button !== 0 || spaceHeldRef.current) return;
    const pt = toCanvasCoords(event);

    // 吸管工具或绘图时按住 Alt 临时吸色
    if (tool === 'eyedropper' || event.altKey) {
      event.preventDefault();
      pickColorAt(pt.x, pt.y);
      if (tool === 'eyedropper') setTool('brush');
      return;
    }

    const sketch = sketchCanvasRef.current;
    if (!sketch || !sketch.width || !sketch.height) return;

    if (tool === 'fill') {
      event.preventDefault();
      syncComposite(false);
      const comp = compositeCanvasRef.current;
      const sctx = sketch.getContext('2d', { willReadFrequently: true });
      const cctx = comp?.getContext('2d', { willReadFrequently: true });
      if (!sctx || !cctx || !comp) return;
      const sketchImg = sctx.getImageData(0, 0, sketch.width, sketch.height);
      const compImg = cctx.getImageData(0, 0, comp.width, comp.height);
      const before = new ImageData(new Uint8ClampedArray(sketchImg.data), sketch.width, sketch.height);
      const changed = floodFillImageData(
        sketchImg.data,
        sketch.width,
        sketch.height,
        pt.x,
        pt.y,
        hexToRgba(color, 1),
        fillTolerance,
        compImg.data,
      );
      if (changed) {
        undoStackRef.current.push(before);
        if (undoStackRef.current.length > MAX_SKETCH_HISTORY) undoStackRef.current.shift();
        redoStackRef.current = [];
        syncHistoryFlags();
        sctx.putImageData(sketchImg, 0, 0);
        syncComposite(true);
      }
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pushUndoSnapshot();
    strokeSavedRef.current = true;
    drawingRef.current = true;
    lastPointRef.current = pt;

    const sctx = sketch.getContext('2d');
    if (sctx) {
      drawBrushSegment(sctx, pt, pt, {
        size: brushSize,
        opacity: 1,
        color,
        tip,
        eraser: tool === 'eraser',
      });
    }
  };

  const handleCanvasPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setCursorPos({ x: event.clientX - rect.left, y: event.clientY - rect.top });
    if (!drawingRef.current || !lastPointRef.current) return;
    const sketch = sketchCanvasRef.current;
    const sctx = sketch?.getContext('2d');
    if (!sketch || !sctx) return;
    const pt = toCanvasCoords(event);
    drawBrushSegment(sctx, lastPointRef.current, pt, {
      size: brushSize,
      opacity: 1,
      color,
      tip,
      eraser: tool === 'eraser',
    });
    lastPointRef.current = pt;
  };

  const handleCanvasPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (strokeSavedRef.current) {
      strokeSavedRef.current = false;
      syncComposite(true);
    }
  };

  /** 快速旋转 / 翻转：同步变换底层底图与涂鸦层，并回写底图持久化。 */
  const handleQuickTransform = async (kind: ImageQuickTransform) => {
    if (isBusy || !baseCanvasRef.current || !sketchCanvasRef.current) return;
    try {
      const base = baseCanvasRef.current;
      const sketch = sketchCanvasRef.current;
      const [nextBase, nextSketch] = await Promise.all([
        transformImageDataUrl(canvasToDataUrl(base), kind),
        transformImageDataUrl(canvasToDataUrl(sketch), kind),
      ]);
      const [baseBmp, sketchBmp] = await Promise.all([
        createImageBitmap(await dataUrlToBlob(nextBase.dataUrl)),
        createImageBitmap(await dataUrlToBlob(nextSketch.dataUrl)),
      ]);
      base.width = nextBase.width;
      base.height = nextBase.height;
      sketch.width = nextBase.width;
      sketch.height = nextBase.height;
      base.getContext('2d')?.drawImage(baseBmp, 0, 0);
      sketch.getContext('2d')?.drawImage(sketchBmp, 0, 0);
      baseBmp.close();
      sketchBmp.close();
      undoStackRef.current = [];
      redoStackRef.current = [];
      syncHistoryFlags();
      setCanvasSize({ width: nextBase.width, height: nextBase.height });
      syncComposite(true);
      internalCommitRef.current = nextBase.dataUrl;
      await onCommitCanvasImage(nextBase.dataUrl);
    } catch (err) {
      notify?.(err instanceof Error ? err.message : t('底图变换失败'), 'error');
    }
  };

  /** 裁剪交互开始与移动。 */
  const startCropTool = () => {
    if (tool === 'crop') {
      setTool('brush');
      setCropRect(null);
      return;
    }
    setTool('crop');
    setCropAspectId('free');
    setCropRect({ x: 0, y: 0, width: canvasSize.width, height: canvasSize.height });
  };

  const activeCropRatio = CROP_ASPECT_PRESETS.find(item => item.id === cropAspectId)?.ratio ?? null;

  const handleCropPointerDown = (handle: CropHandle) => (event: React.PointerEvent) => {
    if (!cropRect) return;
    event.stopPropagation();
    event.preventDefault();
    cropDragRef.current = {
      handle,
      startX: event.clientX,
      startY: event.clientY,
      initial: { ...cropRect },
    };
    const boxW = displaySize.width * zoom;
    const boxH = displaySize.height * zoom;
    const scaleX = canvasSize.width / Math.max(1, boxW);
    const scaleY = canvasSize.height / Math.max(1, boxH);

    const onMove = (moveEvent: PointerEvent) => {
      const drag = cropDragRef.current;
      if (!drag) return;
      const dx = (moveEvent.clientX - drag.startX) * scaleX;
      const dy = (moveEvent.clientY - drag.startY) * scaleY;
      const init = drag.initial;
      let next: CropRect = { ...init };

      if (drag.handle === 'move') {
        next.x = Math.max(0, Math.min(canvasSize.width - init.width, Math.round(init.x + dx)));
        next.y = Math.max(0, Math.min(canvasSize.height - init.height, Math.round(init.y + dy)));
      } else {
        let left = init.x;
        let top = init.y;
        let right = init.x + init.width;
        let bottom = init.y + init.height;
        if (drag.handle.includes('w')) left = Math.max(0, Math.min(right - 64, init.x + dx));
        if (drag.handle.includes('e')) right = Math.min(canvasSize.width, Math.max(left + 64, init.x + init.width + dx));
        if (drag.handle.includes('n')) top = Math.max(0, Math.min(bottom - 64, init.y + dy));
        if (drag.handle.includes('s')) bottom = Math.min(canvasSize.height, Math.max(top + 64, init.y + init.height + dy));
        next = clampCropRectToAspect(
          { x: left, y: top, width: right - left, height: bottom - top },
          canvasSize.width,
          canvasSize.height,
          activeCropRatio,
        );
      }
      setCropRect(next);
    };
    const onUp = () => {
      cropDragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const applyCrop = async () => {
    const base = baseCanvasRef.current;
    const sketch = sketchCanvasRef.current;
    if (!cropRect || !base || !sketch) return;
    const nextW = Math.max(1, Math.round(cropRect.width));
    const nextH = Math.max(1, Math.round(cropRect.height));
    const rx = Math.max(0, Math.round(cropRect.x));
    const ry = Math.max(0, Math.round(cropRect.y));

    const tempBase = createPaintCanvas(nextW, nextH);
    tempBase.getContext('2d')?.drawImage(base, rx, ry, nextW, nextH, 0, 0, nextW, nextH);
    const tempSketch = createPaintCanvas(nextW, nextH);
    tempSketch.getContext('2d')?.drawImage(sketch, rx, ry, nextW, nextH, 0, 0, nextW, nextH);

    base.width = nextW;
    base.height = nextH;
    sketch.width = nextW;
    sketch.height = nextH;
    base.getContext('2d')?.drawImage(tempBase, 0, 0);
    sketch.getContext('2d')?.drawImage(tempSketch, 0, 0);

    undoStackRef.current = [];
    redoStackRef.current = [];
    syncHistoryFlags();
    setCanvasSize({ width: nextW, height: nextH });
    setCropRect(null);
    setTool('brush');
    syncComposite(true);

    const newBaseUrl = canvasToDataUrl(base);
    internalCommitRef.current = newBaseUrl;
    await onCommitCanvasImage(newBaseUrl);
    notify?.(t('已裁剪为 {0} × {1}', [nextW, nextH]), 'success');
  };

  const boxWidth = Math.max(1, Math.round(displaySize.width * zoom));
  const boxHeight = Math.max(1, Math.round(displaySize.height * zoom));
  const brushCursorDiameter = canvasSize.width > 0 ? Math.max(4, brushSize * (boxWidth / canvasSize.width)) : 12;
  const showBrushCursor = !safeMode && !isSpacePanning && !isDraggingPan && (tool === 'brush' || tool === 'eraser') && cursorPos !== null;

  /** 工具与色笔条（内嵌和全屏悬浮胶囊共用同一套极简控件）。 */
  const renderPaintRibbon = (compactFullscreen = false) => (
    <div className={compactFullscreen ? 'flex flex-wrap items-center justify-center gap-2' : 'flex flex-wrap items-center justify-between gap-2'}>
      {/* 5 个轻量核心工具 */}
      <div className="inline-flex items-center gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-800">
        {([
          ['brush', <Brush key="b" className="h-3.5 w-3.5" />, t('画笔 (B)')],
          ['eraser', <Eraser key="e" className="h-3.5 w-3.5" />, t('橡皮仅擦涂鸦 (E)')],
          ['eyedropper', <Pipette key="i" className="h-3.5 w-3.5" />, t('吸管 (I / Alt)')],
          ['fill', <PaintBucket key="g" className="h-3.5 w-3.5" />, t('油漆桶 (G)')],
          ['crop', <Crop key="c" className="h-3.5 w-3.5" />, t('裁剪 (C)')],
        ] as const).map(([id, icon, label]) => {
          const active = tool === id;
          return (
            <button
              key={id}
              type="button"
              disabled={isBusy || safeMode}
              title={label}
              aria-label={label}
              aria-pressed={active}
              onClick={() => {
                if (id === 'crop') startCropTool();
                else {
                  setTool(id);
                  setCropRect(null);
                }
              }}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition disabled:opacity-40 ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-gray-600 hover:bg-white hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-700 dark:hover:text-white'
              }`}
            >
              {icon}
            </button>
          );
        })}
      </div>

      {/* 颜色点 + 原生取色器（画笔或油漆桶时显示） */}
      {(tool === 'brush' || tool === 'fill') && (
        <div className="inline-flex items-center gap-1">
          <label
            title={t('自定义颜色')}
            className="relative inline-flex h-6 w-6 cursor-pointer overflow-hidden rounded-full border border-gray-300 shadow-sm dark:border-gray-600"
            style={{ backgroundColor: color }}
          >
            <input
              type="color"
              aria-label={t('选择画笔颜色')}
              disabled={isBusy || safeMode}
              value={color}
              onChange={event => setColor(event.target.value)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
          {QUICK_COLORS.map(hex => (
            <button
              key={hex}
              type="button"
              disabled={isBusy || safeMode}
              aria-label={hex}
              onClick={() => setColor(hex)}
              style={{ backgroundColor: hex }}
              className={`h-4 w-4 rounded-full border transition ${
                color.toLowerCase() === hex
                  ? 'scale-110 border-indigo-500 ring-2 ring-indigo-500/35'
                  : 'border-gray-300 hover:scale-110 dark:border-gray-600'
              }`}
            />
          ))}
        </div>
      )}

      {/* 画笔/橡皮大小 + 硬/柔边 */}
      {(tool === 'brush' || tool === 'eraser') && (
        <div className="inline-flex items-center gap-1.5">
          <input
            type="range"
            min={2}
            max={128}
            step={2}
            aria-label={t('笔刷大小')}
            disabled={isBusy || safeMode}
            value={brushSize}
            onChange={event => setBrushSize(Number(event.target.value))}
            className="w-20 cursor-pointer accent-indigo-500"
          />
          <span className="w-7 text-right font-mono text-[11px] tabular-nums text-gray-500 dark:text-gray-400">{brushSize}</span>
          <button
            type="button"
            disabled={isBusy || safeMode}
            onClick={() => setTip(prev => (prev === 'round' ? 'soft' : 'round'))}
            title={tip === 'round' ? t('切换为柔边笔刷') : t('切换为硬圆笔刷')}
            className="h-6 rounded-md border border-gray-200 bg-white px-1.5 text-[11px] font-medium text-gray-600 hover:border-indigo-400 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
          >
            {tip === 'round' ? t('硬') : t('柔')}
          </button>
        </div>
      )}

      {/* 油漆桶容差 */}
      {tool === 'fill' && (
        <div className="inline-flex items-center gap-1.5">
          <span className="text-[11px] text-gray-500 dark:text-gray-400">{t('容差')}</span>
          <input
            type="range"
            min={0}
            max={160}
            step={4}
            aria-label={t('填充容差')}
            disabled={isBusy || safeMode}
            value={fillTolerance}
            onChange={event => setFillTolerance(Number(event.target.value))}
            className="w-20 cursor-pointer accent-indigo-500"
          />
          <span className="w-6 text-right font-mono text-[11px] tabular-nums text-gray-500 dark:text-gray-400">{fillTolerance}</span>
        </div>
      )}

      {/* 全屏胶囊里内联撤销/重做/清空涂鸦 */}
      {compactFullscreen && (
        <div className="inline-flex items-center gap-1 border-l border-gray-200 pl-2 dark:border-gray-700">
          <button type="button" disabled={!canUndo} onClick={handleUndo} title={t('撤销 (Ctrl+Z)')} aria-label={t('撤销')} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-gray-800"><Undo2 className="h-3.5 w-3.5" /></button>
          <button type="button" disabled={!canRedo} onClick={handleRedo} title={t('重做 (Ctrl+Y)')} aria-label={t('重做')} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-gray-800"><Redo2 className="h-3.5 w-3.5" /></button>
          <button type="button" disabled={!hasSketch} onClick={handleClearSketch} title={t('清空涂鸦（保留原底图）')} className="h-7 rounded-md px-2 text-xs font-medium text-gray-600 hover:bg-red-50 hover:text-red-600 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-red-950/40 dark:hover:text-red-400">{t('清涂鸦')}</button>
        </div>
      )}
    </div>
  );

  /** 画布核心舞台（内嵌与全屏复用同一 DOM 节点，绝不丢像素）。 */
  const canvasStage = (
    <div
      ref={stageRef}
      onWheel={handleStageWheel}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onContextMenu={event => event.preventDefault()}
      className={`relative flex min-h-0 flex-1 items-center justify-center overflow-auto ${
        fullscreen ? 'p-6' : 'min-h-[260px] p-3'
      } ${isDraggingPan ? 'cursor-grabbing' : isSpacePanning ? 'cursor-grab' : ''}`}
      style={CHECKERBOARD_BG}
      data-safe-mode-work="true"
      data-safe-mode-canvas="true"
    >
      {/* 非全屏右上角极简缩放+对比+全屏微胶囊 */}
      {!fullscreen && (
        <div className="appearance-panel appearance-overlay absolute right-2 top-2 z-30 flex items-center gap-0.5 rounded-lg border border-gray-200/80 bg-white/90 p-1 shadow-sm backdrop-blur-sm dark:border-gray-700/80 dark:bg-gray-900/90">
          <button type="button" onClick={() => setZoom(prev => Math.max(1, prev - 0.5))} disabled={zoom <= 1} title={t('缩小')} aria-label={t('缩小')} className="inline-flex h-6 w-6 items-center justify-center rounded text-gray-600 hover:bg-gray-100 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-gray-800"><ZoomOut className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => setZoom(1)} title={t('重置缩放')} className="h-6 rounded px-1 font-mono text-[11px] font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800">{zoom === 1 ? t('适应') : `${Math.round(zoom * 100)}%`}</button>
          <button type="button" onClick={() => setZoom(prev => Math.min(4, prev + 0.5))} disabled={zoom >= 4} title={t('放大')} aria-label={t('放大')} className="inline-flex h-6 w-6 items-center justify-center rounded text-gray-600 hover:bg-gray-100 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-gray-800"><ZoomIn className="h-3.5 w-3.5" /></button>
          {hasSketch && (
            <>
              <span className="mx-0.5 h-3.5 w-px bg-gray-200 dark:bg-gray-700" />
              <button
                type="button"
                onPointerDown={() => setComparingOriginal(true)}
                onPointerUp={() => setComparingOriginal(false)}
                onPointerLeave={() => setComparingOriginal(false)}
                title={t('按住对比原底图')}
                aria-label={t('按住对比原底图')}
                className={`inline-flex h-6 w-6 items-center justify-center rounded ${comparingOriginal ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'}`}
              >
                <Eye className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <span className="mx-0.5 h-3.5 w-px bg-gray-200 dark:bg-gray-700" />
          <button type="button" disabled={safeMode} onClick={() => { setZoom(1); setFullscreen(true); }} title={t('全屏精画')} aria-label={t('全屏精画')} className="inline-flex h-6 w-6 items-center justify-center rounded text-gray-600 hover:bg-gray-100 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-gray-800"><Maximize2 className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* 画布双层堆栈 */}
      <div
        className="relative shrink-0 overflow-hidden rounded-lg shadow-lg ring-1 ring-black/10 dark:ring-white/10"
        style={{ width: boxWidth, height: boxHeight }}
      >
        <canvas
          ref={baseCanvasRef}
          data-safe-mode-image="true"
          className="pointer-events-none block h-full w-full"
        />
        <canvas
          ref={sketchCanvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerLeave={() => setCursorPos(null)}
          className={`absolute inset-0 h-full w-full touch-none transition-opacity duration-75 ${
            comparingOriginal ? 'opacity-0' : 'opacity-100'
          } ${
            isSpacePanning || tool === 'crop'
              ? 'pointer-events-none'
              : tool === 'eyedropper' || tool === 'fill'
                ? 'cursor-crosshair'
                : 'cursor-none'
          }`}
        />

        {/* 跟随笔刷圆环光标 */}
        {showBrushCursor && cursorPos && (
          <div
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
            style={{
              left: cursorPos.x,
              top: cursorPos.y,
              width: brushCursorDiameter,
              height: brushCursorDiameter,
            }}
          />
        )}

        {/* 原地裁剪框覆盖层 */}
        {tool === 'crop' && cropRect && canvasSize.width > 0 && canvasSize.height > 0 && (() => {
          const leftPct = (cropRect.x / canvasSize.width) * 100;
          const topPct = (cropRect.y / canvasSize.height) * 100;
          const widthPct = (cropRect.width / canvasSize.width) * 100;
          const heightPct = (cropRect.height / canvasSize.height) * 100;
          return (
            <div className="absolute inset-0 z-20">
              <div
                onPointerDown={handleCropPointerDown('move')}
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  width: `${widthPct}%`,
                  height: `${heightPct}%`,
                  boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.5)',
                }}
                className="absolute cursor-move border-2 border-white"
              >
                <span className="pointer-events-none absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-white">
                  {Math.round(cropRect.width)} × {Math.round(cropRect.height)}
                </span>
                {([
                  ['nw', '-left-1.5 -top-1.5 cursor-nwse-resize'],
                  ['ne', '-right-1.5 -top-1.5 cursor-nesw-resize'],
                  ['sw', '-left-1.5 -bottom-1.5 cursor-nesw-resize'],
                  ['se', '-right-1.5 -bottom-1.5 cursor-nwse-resize'],
                  ['n', 'left-1/2 -top-1.5 -translate-x-1/2 cursor-ns-resize'],
                  ['s', 'left-1/2 -bottom-1.5 -translate-x-1/2 cursor-ns-resize'],
                  ['w', '-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize'],
                  ['e', '-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize'],
                ] as const).map(([handle, posClass]) => (
                  <button
                    key={handle}
                    type="button"
                    aria-label={handle}
                    onPointerDown={handleCropPointerDown(handle)}
                    className={`absolute h-3 w-3 rounded-full border border-indigo-600 bg-white shadow ${posClass}`}
                  />
                ))}
              </div>
            </div>
          );
        })()}
      </div>

      {/* 裁剪确认浮条 */}
      {tool === 'crop' && cropRect && (
        <div className="appearance-panel absolute bottom-3 left-1/2 z-30 flex max-w-[95%] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-xl border border-gray-200/90 bg-white/95 px-2.5 py-1.5 shadow-xl backdrop-blur-md dark:border-gray-700 dark:bg-gray-900/95">
          {CROP_ASPECT_PRESETS.slice(0, 6).map(preset => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setCropAspectId(preset.id);
                setCropRect(prev => prev ? clampCropRectToAspect(prev, canvasSize.width, canvasSize.height, preset.ratio) : prev);
              }}
              className={`h-6 rounded-md px-1.5 text-[11px] font-medium ${
                cropAspectId === preset.id
                  ? 'bg-indigo-600 text-white'
                  : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
              }`}
            >
              {t(preset.label)}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCropRect(prev => prev ? snapCropRectToValidSize(prev, canvasSize.width, canvasSize.height) : prev)}
            className="h-6 rounded-md border border-gray-200 px-1.5 text-[11px] font-medium text-gray-700 hover:border-indigo-400 hover:text-indigo-600 dark:border-gray-700 dark:text-gray-200"
          >
            {t('贴合 64px')}
          </button>
          <button type="button" onClick={() => void applyCrop()} className="inline-flex h-6 items-center gap-1 rounded-md bg-indigo-600 px-2 text-[11px] font-semibold text-white hover:bg-indigo-500"><Check className="h-3 w-3" />{t('裁剪')}</button>
          <button type="button" onClick={() => { setTool('brush'); setCropRect(null); }} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
    </div>
  );

  return (
    <div className="appearance-media mt-4 overflow-hidden rounded-xl border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900">
      {/* 画布舞台：非全屏与全屏共享同一层级容器（contents ↔ fixed inset-0），切换全屏绝不重建 canvas，底图与涂鸦零丢失 */}
      <InlineCanvasHost fullscreen={fullscreen}>
        <div
          ref={modalRef}
          role={fullscreen ? 'dialog' : undefined}
          aria-modal={fullscreen ? 'true' : undefined}
          aria-label={fullscreen ? t('图生图轻画板') : undefined}
          className={fullscreen
            ? 'fixed inset-0 z-[1400] flex flex-col bg-gray-100/95 backdrop-blur-md select-none dark:bg-gray-950/95'
            : 'contents'}
        >
          {/* 全屏顶部居中极简悬浮胶囊 */}
          {fullscreen && (
            <div className="pointer-events-none absolute inset-x-0 top-3 z-40 flex justify-center px-3">
              <div className="appearance-panel pointer-events-auto flex items-center gap-1.5 rounded-full border border-gray-200/90 bg-white/95 px-3 py-1.5 shadow-lg backdrop-blur-md dark:border-gray-700/90 dark:bg-gray-900/95">
                <span className="font-mono text-xs font-semibold text-gray-600 dark:text-gray-300">
                  {canvasSize.width} × {canvasSize.height}
                </span>
                <span className="mx-1 h-3.5 w-px bg-gray-200 dark:bg-gray-700" />
                <button type="button" onClick={() => setZoom(prev => Math.max(0.5, Math.round((prev - 0.25) * 100) / 100))} title={t('缩小')} aria-label={t('缩小')} className="inline-flex h-7 w-7 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"><ZoomOut className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => setZoom(1)} className="h-7 rounded-full px-2 font-mono text-xs font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800">{zoom === 1 ? t('适应') : `${Math.round(zoom * 100)}%`}</button>
                <button type="button" onClick={() => setZoom(prev => Math.min(6, Math.round((prev + 0.25) * 100) / 100))} title={t('放大')} aria-label={t('放大')} className="inline-flex h-7 w-7 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"><ZoomIn className="h-3.5 w-3.5" /></button>
                {hasSketch && (
                  <>
                    <span className="mx-1 h-3.5 w-px bg-gray-200 dark:bg-gray-700" />
                    <button
                      type="button"
                      onPointerDown={() => setComparingOriginal(true)}
                      onPointerUp={() => setComparingOriginal(false)}
                      onPointerLeave={() => setComparingOriginal(false)}
                      className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium ${comparingOriginal ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'}`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>{t('对比')}</span>
                    </button>
                  </>
                )}
                <span className="mx-1 h-3.5 w-px bg-gray-200 dark:bg-gray-700" />
                <button
                  type="button"
                  onClick={() => { setZoom(1); setFullscreen(false); }}
                  className="inline-flex h-7 items-center gap-1 rounded-full bg-indigo-600 px-3 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>{t('完成 (Esc)')}</span>
                </button>
              </div>
            </div>
          )}

          {canvasStage}

          {/* 全屏底部居中悬浮工具胶囊（裁剪态时让位给裁剪条） */}
          {fullscreen && tool !== 'crop' && (
            <div className="pointer-events-none absolute inset-x-0 bottom-4 z-40 flex justify-center px-3">
              <div className="appearance-panel pointer-events-auto max-w-[96vw] rounded-2xl border border-gray-200/90 bg-white/95 px-3 py-2 shadow-2xl backdrop-blur-md dark:border-gray-700/90 dark:bg-gray-900/95">
                {renderPaintRibbon(true)}
              </div>
            </div>
          )}
        </div>
      </InlineCanvasHost>

      {/* 内嵌模式下的双行精简工具条 */}
      <div className="space-y-2 border-t border-gray-200/80 bg-white/95 px-3 py-2.5 dark:border-gray-800 dark:bg-gray-900/95">
        {renderPaintRibbon(false)}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-2 dark:border-gray-800/80">
          {/* 涂鸦撤销 + 旋转翻转 */}
          <div className="flex flex-wrap items-center gap-1">
            <button type="button" disabled={isBusy || !canUndo} onClick={handleUndo} title={t('撤销 (Ctrl+Z)')} aria-label={t('撤销')} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-35 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"><Undo2 className="h-3.5 w-3.5" /></button>
            <button type="button" disabled={isBusy || !canRedo} onClick={handleRedo} title={t('重做 (Ctrl+Y)')} aria-label={t('重做')} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-35 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"><Redo2 className="h-3.5 w-3.5" /></button>
            <button type="button" disabled={isBusy || !hasSketch} onClick={handleClearSketch} title={t('清空涂鸦，保留原底图')} className="h-7 rounded-md border border-gray-200 bg-white px-2 text-xs font-medium text-gray-600 transition hover:border-amber-400 hover:text-amber-700 disabled:opacity-35 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:text-amber-300">{t('清涂鸦')}</button>
            <span className="mx-0.5 h-4 w-px bg-gray-200 dark:bg-gray-700" />
            <button type="button" disabled={isBusy} onClick={() => void handleQuickTransform('rotate-ccw')} title={t('逆时针旋转 90°')} aria-label={t('逆时针旋转 90°')} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"><RotateCcw className="h-3.5 w-3.5" /></button>
            <button type="button" disabled={isBusy} onClick={() => void handleQuickTransform('rotate-cw')} title={t('顺时针旋转 90°')} aria-label={t('顺时针旋转 90°')} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"><RotateCw className="h-3.5 w-3.5" /></button>
            <button type="button" disabled={isBusy} onClick={() => void handleQuickTransform('flip-h')} title={t('水平翻转')} aria-label={t('水平翻转')} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"><FlipHorizontal2 className="h-3.5 w-3.5" /></button>
            <button type="button" disabled={isBusy} onClick={() => void handleQuickTransform('flip-v')} title={t('垂直翻转')} aria-label={t('垂直翻转')} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"><FlipVertical2 className="h-3.5 w-3.5" /></button>
          </div>

          {/* 局部重绘 / 导演工具 / 清空底图 */}
          <div className="flex flex-wrap items-center gap-1.5">
            {onSendToInpaint && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onSendToInpaint}
                title={t('带当前底图切到局部重绘')}
                className="appearance-group inline-flex h-7 items-center gap-1 rounded-md border border-gray-200 bg-white px-2 text-xs font-semibold text-gray-700 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-45 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
              >
                <Brush className="h-3.5 w-3.5" />
                <span>{t('局部重绘')}</span>
              </button>
            )}
            {onOpenDirectorTools && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onOpenDirectorTools}
                className="appearance-group inline-flex h-7 items-center gap-1 rounded-md border border-gray-200 bg-white px-2 text-xs font-semibold text-gray-700 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-45 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
              >
                <WandSparkles className="h-3.5 w-3.5" />
                <span>{t('导演工具')}</span>
              </button>
            )}
            {onClearBaseImage && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onClearBaseImage}
                title={t('清空底图')}
                aria-label={t('清空底图')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-500 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:border-red-800 dark:hover:bg-red-950/40 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 底图尺寸与按需读入原图词参 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-3 py-1.5 text-meta text-gray-500 dark:border-gray-800 dark:text-gray-400">
        <span className="inline-flex items-center gap-1.5">
          <span>{t('当前底图 · {0} × {1}', [canvasSize.width || width, canvasSize.height || height])}</span>
          {hasSketch && <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">{t('已涂鸦')}</span>}
        </span>
        {canImportBaseMeta && onImportBaseMeta && (
          <button
            type="button"
            disabled={isBusy}
            onClick={onImportBaseMeta}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-45 dark:text-indigo-400 dark:hover:bg-indigo-950/50 dark:hover:text-indigo-300"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>{t('读入原图词参')}</span>
          </button>
        )}
      </div>
    </div>
  );
};

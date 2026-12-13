/**
 * 图生图轻量画板纯逻辑引擎：
 * 仅保留高频涂鸦与构图所需的核心算法（画笔/柔边/橡皮、油漆桶洪水填充、比例裁剪与 64px 合法尺寸吸附），
 * 不堆叠重型修图滤镜。
 */
import { IMAGE_EDIT_MIN_DIMENSION, snapImageEditDimensions } from './imageEdit';

export type InlinePaintTool = 'brush' | 'eraser' | 'eyedropper' | 'fill' | 'crop';
export type BrushTip = 'round' | 'soft';

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CropAspectPreset {
  id: string;
  label: string;
  /** 宽 / 高比值；null 表示自由比例。 */
  ratio: number | null;
}

export const CROP_ASPECT_PRESETS: readonly CropAspectPreset[] = [
  { id: 'free', label: '自由', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '2:3', label: '2:3', ratio: 2 / 3 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
];

export const createPaintCanvas = (width: number, height: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};

/** 将 #RGB / #RRGGBB 转为 RGBA 四元组，alpha 范围 0..1。 */
export const hexToRgba = (hex: string, alpha = 1): [number, number, number, number] => {
  let clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  const int = Number.parseInt(clean.slice(0, 6), 16);
  const r = Number.isFinite(int) ? (int >> 16) & 255 : 0;
  const g = Number.isFinite(int) ? (int >> 8) & 255 : 0;
  const b = Number.isFinite(int) ? int & 255 : 0;
  const a = Math.max(0, Math.min(255, Math.round(Math.max(0, Math.min(1, alpha)) * 255)));
  return [r, g, b, a];
};

/** 将 RGB 转成标准小写 6 位十六进制颜色。 */
export const rgbaToHex = (r: number, g: number, b: number): string => {
  const toHex = (value: number) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};

/**
 * 迭代栈 4 连通洪水填充（避免递归爆栈）。
 * 支持按合成画面 `sampleData` 采样边界、而将填充颜色写入独立涂鸦层 `data`。
 */
export const floodFillImageData = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  fillRgba: [number, number, number, number],
  tolerance: number,
  sampleData?: Uint8ClampedArray,
): boolean => {
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return false;
  const source = sampleData ?? data;
  const totalPixels = width * height;
  if (data.length < totalPixels * 4 || source.length < totalPixels * 4) return false;

  const startOffset = (sy * width + sx) * 4;
  const sr = source[startOffset];
  const sg = source[startOffset + 1];
  const sb = source[startOffset + 2];
  const sa = source[startOffset + 3];
  const [fr, fg, fb, fa] = fillRgba;

  if (!sampleData && sr === fr && sg === fg && sb === fb && sa === fa) return false;

  const tol = Math.max(0, Math.min(255, Math.round(tolerance)));
  const visited = new Uint8Array(totalPixels);
  const stack = new Int32Array(totalPixels);
  let top = 0;
  stack[top++] = sy * width + sx;
  visited[sy * width + sx] = 1;

  let changed = false;
  while (top > 0) {
    const idx = stack[--top];
    const offset = idx * 4;
    if (
      Math.abs(source[offset] - sr) > tol
      || Math.abs(source[offset + 1] - sg) > tol
      || Math.abs(source[offset + 2] - sb) > tol
      || Math.abs(source[offset + 3] - sa) > tol
    ) {
      continue;
    }

    if (data[offset] !== fr || data[offset + 1] !== fg || data[offset + 2] !== fb || data[offset + 3] !== fa) {
      data[offset] = fr;
      data[offset + 1] = fg;
      data[offset + 2] = fb;
      data[offset + 3] = fa;
      changed = true;
    }

    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0 && !visited[idx - 1]) { visited[idx - 1] = 1; stack[top++] = idx - 1; }
    if (x + 1 < width && !visited[idx + 1]) { visited[idx + 1] = 1; stack[top++] = idx + 1; }
    if (y > 0 && !visited[idx - width]) { visited[idx - width] = 1; stack[top++] = idx - width; }
    if (y + 1 < height && !visited[idx + width]) { visited[idx + width] = 1; stack[top++] = idx + width; }
  }
  return changed;
};

/** 沿两点线段绘制硬圆或柔边画笔/橡皮擦笔触。 */
export const drawBrushSegment = (
  ctx: CanvasRenderingContext2D,
  from: { x: number; y: number },
  to: { x: number; y: number },
  options: {
    size: number;
    opacity: number;
    color: string;
    tip: BrushTip;
    eraser?: boolean;
  },
): void => {
  const diameter = Math.max(1, options.size);
  const radius = diameter / 2;
  const opacity = Math.max(0.02, Math.min(1, options.opacity));
  const [r, g, b] = hexToRgba(options.color, 1);

  ctx.save();
  ctx.globalCompositeOperation = options.eraser ? 'destination-out' : 'source-over';

  if (options.tip === 'round') {
    ctx.globalAlpha = opacity;
    ctx.strokeStyle = options.eraser ? '#000000' : options.color;
    ctx.fillStyle = options.eraser ? '#000000' : options.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = diameter;
    ctx.beginPath();
    if (Math.hypot(to.x - from.x, to.y - from.y) < 0.5) {
      ctx.arc(to.x, to.y, radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // 柔边笔触按间距打径向渐变圆点，保证羽化平滑
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const step = Math.max(1, radius * 0.28);
  const count = Math.max(1, Math.ceil(dist / step));
  const dotAlpha = Math.min(1, opacity * 0.65);

  for (let i = 0; i <= count; i += 1) {
    const tVal = count === 0 ? 1 : i / count;
    const x = from.x + (to.x - from.x) * tVal;
    const y = from.y + (to.y - from.y) * tVal;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
    if (options.eraser) {
      grad.addColorStop(0, `rgba(0,0,0,${dotAlpha})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      grad.addColorStop(0, `rgba(${r},${g},${b},${dotAlpha})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
};

/** 将裁剪框限制在画布内并按给定宽高比对齐。 */
export const clampCropRectToAspect = (
  rect: CropRect,
  canvasWidth: number,
  canvasHeight: number,
  aspectRatio: number | null,
): CropRect => {
  const minSize = Math.min(IMAGE_EDIT_MIN_DIMENSION, canvasWidth, canvasHeight);
  let width = Math.max(minSize, Math.min(canvasWidth, Math.round(rect.width)));
  let height = Math.max(minSize, Math.min(canvasHeight, Math.round(rect.height)));

  if (aspectRatio && aspectRatio > 0) {
    const candidateH = Math.round(width / aspectRatio);
    if (candidateH <= canvasHeight && candidateH >= minSize) {
      height = candidateH;
    } else {
      height = Math.max(minSize, Math.min(canvasHeight, candidateH));
      width = Math.max(minSize, Math.min(canvasWidth, Math.round(height * aspectRatio)));
    }
  }

  const x = Math.max(0, Math.min(canvasWidth - width, Math.round(rect.x)));
  const y = Math.max(0, Math.min(canvasHeight - height, Math.round(rect.y)));
  return { x, y, width, height };
};

/** 将裁剪框对齐到最近的官方 64px 合法尺寸并保持在画布边界内。 */
export const snapCropRectToValidSize = (
  rect: CropRect,
  canvasWidth: number,
  canvasHeight: number,
): CropRect => {
  const snapped = snapImageEditDimensions(
    Math.min(rect.width, canvasWidth),
    Math.min(rect.height, canvasHeight),
  );
  const maxW = Math.max(IMAGE_EDIT_MIN_DIMENSION, Math.floor(canvasWidth / 64) * 64);
  const maxH = Math.max(IMAGE_EDIT_MIN_DIMENSION, Math.floor(canvasHeight / 64) * 64);
  const width = Math.min(snapped.width, maxW || canvasWidth);
  const height = Math.min(snapped.height, maxH || canvasHeight);
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  const x = Math.max(0, Math.min(canvasWidth - width, Math.round(centerX - width / 2)));
  const y = Math.max(0, Math.min(canvasHeight - height, Math.round(centerY - height / 2)));
  return { x, y, width, height };
};

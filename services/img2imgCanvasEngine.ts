import { snapImageEditDimensions } from './imageEdit';

/** 画板工具类型。 */
export type PaintTool =
  | 'brush'
  | 'eraser'
  | 'eyedropper'
  | 'fill'
  | 'blur'
  | 'clone'
  | 'shape'
  | 'rect-select'
  | 'lasso-select'
  | 'crop';

/** 画笔笔尖形状。 */
export type BrushTip = 'round' | 'soft' | 'square';

/** 几何形状类型。 */
export type ShapeKind = 'line' | 'rect' | 'ellipse';

/** 单个图层数据。 */
export interface PaintLayerData {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  isBase?: boolean;
  canvas: HTMLCanvasElement;
}

/** 同一会话内保留的多图层工程态。 */
export interface Img2ImgPaintProject {
  width: number;
  height: number;
  layers: PaintLayerData[];
  activeLayerId: string;
  baseImageSnapshot?: string;
}

/** 画布像素矩形区域。 */
export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 活动选区及其浮动变换状态。 */
export interface SelectionState {
  kind: 'rect' | 'lasso';
  bounds: CropRect;
  polygon?: { x: number; y: number }[];
  floatingCanvas?: HTMLCanvasElement;
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
}

/** 裁剪比例预设。 */
export interface CropAspectPreset {
  id: string;
  label: string;
  ratio: number | null;
}

export const CROP_ASPECT_PRESETS: CropAspectPreset[] = [
  { id: 'free', label: '自由', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '2:3', label: '2:3', ratio: 2 / 3 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
];

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const clampByte = (value: number) => Math.max(0, Math.min(255, Math.round(Number.isFinite(value) ? value : 0)));

/** 创建指定尺寸的离屏画布。 */
export const createPaintCanvas = (width: number, height: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};

/** 将 HEX 色值转为 RGBA 字节四元组 [0–255]。 */
export const hexToRgba = (hex: string, alpha = 1): [number, number, number, number] => {
  const cleaned = String(hex || '').trim().replace(/^#/, '');
  const normalizedAlpha = clamp(Number.isFinite(alpha) ? alpha : 1, 0, 1);

  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    return [r, g, b, clampByte(normalizedAlpha * 255)];
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    return [r, g, b, clampByte(normalizedAlpha * 255)];
  }
  if (/^[0-9a-fA-F]{8}$/.test(cleaned)) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    const hexAlpha = parseInt(cleaned.slice(6, 8), 16) / 255;
    return [r, g, b, clampByte(hexAlpha * normalizedAlpha * 255)];
  }
  return [0, 0, 0, clampByte(normalizedAlpha * 255)];
};

/** 将 RGB 字节转为标准小写 #rrggbb 字符串。 */
export const rgbaToHex = (r: number, g: number, b: number): string => {
  const toHex = (channel: number) => clampByte(channel).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};

/**
 * 迭代栈 4 连通油漆桶填充（不递归、不爆栈）。
 * 支持通过 `sampleData` 按合成图采样边界，同时将颜色写入当前图层像素 `data`。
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
  const w = Math.floor(width);
  const h = Math.floor(height);
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (w <= 0 || h <= 0 || sx < 0 || sx >= w || sy < 0 || sy >= h) return false;

  const totalPixels = w * h;
  if (data.length < totalPixels * 4) return false;
  const sample = sampleData && sampleData.length >= totalPixels * 4 ? sampleData : data;

  const startPixel = sy * w + sx;
  const startOffset = startPixel * 4;
  const targetR = sample[startOffset];
  const targetG = sample[startOffset + 1];
  const targetB = sample[startOffset + 2];
  const targetA = sample[startOffset + 3];

  const fillR = clampByte(fillRgba[0]);
  const fillG = clampByte(fillRgba[1]);
  const fillB = clampByte(fillRgba[2]);
  const fillA = clampByte(fillRgba[3]);

  // 采样源与写入目标为同一缓冲，且起点颜色与目标色完全一致时直接返回
  if (
    sample === data
    && targetR === fillR
    && targetG === fillG
    && targetB === fillB
    && targetA === fillA
  ) {
    return false;
  }

  const tol = clamp(Math.round(Number.isFinite(tolerance) ? tolerance : 0), 0, 255);
  const matchesTarget = (pixelIndex: number): boolean => {
    const idx = pixelIndex * 4;
    const a = sample[idx + 3];
    // 两个完全透明像素即便隐藏 RGB 不同也视作同色区域
    if (targetA === 0 && a === 0) return true;
    return (
      Math.abs(sample[idx] - targetR) <= tol
      && Math.abs(sample[idx + 1] - targetG) <= tol
      && Math.abs(sample[idx + 2] - targetB) <= tol
      && Math.abs(a - targetA) <= tol
    );
  };

  const visited = new Uint8Array(totalPixels);
  const stack = new Int32Array(totalPixels);
  let stackTop = 0;
  visited[startPixel] = 1;
  stack[stackTop++] = startPixel;

  let changed = false;

  while (stackTop > 0) {
    const pixel = stack[--stackTop];
    const idx = pixel * 4;
    if (
      data[idx] !== fillR
      || data[idx + 1] !== fillG
      || data[idx + 2] !== fillB
      || data[idx + 3] !== fillA
    ) {
      data[idx] = fillR;
      data[idx + 1] = fillG;
      data[idx + 2] = fillB;
      data[idx + 3] = fillA;
      changed = true;
    }

    const x = pixel % w;
    const y = (pixel - x) / w;

    if (x > 0) {
      const left = pixel - 1;
      if (!visited[left] && matchesTarget(left)) {
        visited[left] = 1;
        stack[stackTop++] = left;
      }
    }
    if (x + 1 < w) {
      const right = pixel + 1;
      if (!visited[right] && matchesTarget(right)) {
        visited[right] = 1;
        stack[stackTop++] = right;
      }
    }
    if (y > 0) {
      const up = pixel - w;
      if (!visited[up] && matchesTarget(up)) {
        visited[up] = 1;
        stack[stackTop++] = up;
      }
    }
    if (y + 1 < h) {
      const down = pixel + w;
      if (!visited[down] && matchesTarget(down)) {
        visited[down] = 1;
        stack[stackTop++] = down;
      }
    }
  }

  return changed;
};

/**
 * 局部盒式模糊笔刷印章（预乘 Alpha 分离滤波 + 径向羽化混合），避免透明边缘发黑。
 */
export const applyBoxBlurStamp = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  strength = 0.5,
): void => {
  const canvasWidth = ctx.canvas.width;
  const canvasHeight = ctx.canvas.height;
  if (canvasWidth <= 0 || canvasHeight <= 0) return;

  const r = Math.max(1, radius);
  const clampedStrength = clamp(Number.isFinite(strength) ? strength : 0.5, 0.05, 1);
  const kernelRadius = Math.max(1, Math.min(10, Math.round(1 + clampedStrength * 5)));

  const x0 = Math.max(0, Math.floor(cx - r - kernelRadius));
  const y0 = Math.max(0, Math.floor(cy - r - kernelRadius));
  const x1 = Math.min(canvasWidth, Math.ceil(cx + r + kernelRadius));
  const y1 = Math.min(canvasHeight, Math.ceil(cy + r + kernelRadius));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 1 || h <= 1) return;

  const imageData = ctx.getImageData(x0, y0, w, h);
  const src = imageData.data;
  const pixelCount = w * h;

  // 转为预乘 Alpha 浮点缓冲
  const premul = new Float32Array(pixelCount * 4);
  for (let i = 0; i < pixelCount; i++) {
    const o = i * 4;
    const a = src[o + 3] / 255;
    premul[o] = src[o] * a;
    premul[o + 1] = src[o + 1] * a;
    premul[o + 2] = src[o + 2] * a;
    premul[o + 3] = src[o + 3];
  }

  // 水平一维盒式滤波
  const horiz = new Float32Array(pixelCount * 4);
  for (let y = 0; y < h; y++) {
    const rowOffset = y * w;
    for (let x = 0; x < w; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      let count = 0;
      const startX = Math.max(0, x - kernelRadius);
      const endX = Math.min(w - 1, x + kernelRadius);
      for (let kx = startX; kx <= endX; kx++) {
        const o = (rowOffset + kx) * 4;
        sr += premul[o];
        sg += premul[o + 1];
        sb += premul[o + 2];
        sa += premul[o + 3];
        count++;
      }
      const out = (rowOffset + x) * 4;
      const inv = 1 / Math.max(1, count);
      horiz[out] = sr * inv;
      horiz[out + 1] = sg * inv;
      horiz[out + 2] = sb * inv;
      horiz[out + 3] = sa * inv;
    }
  }

  // 垂直一维盒式滤波并按径向平滑权重写回圆形笔刷范围
  const rSq = r * r;
  for (let y = 0; y < h; y++) {
    const py = y0 + y + 0.5;
    const dy = py - cy;
    const dySq = dy * dy;
    if (dySq >= rSq) continue;

    for (let x = 0; x < w; x++) {
      const px = x0 + x + 0.5;
      const dx = px - cx;
      const distSq = dx * dx + dySq;
      if (distSq >= rSq) continue;

      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      let count = 0;
      const startY = Math.max(0, y - kernelRadius);
      const endY = Math.min(h - 1, y + kernelRadius);
      for (let ky = startY; ky <= endY; ky++) {
        const o = (ky * w + x) * 4;
        sr += horiz[o];
        sg += horiz[o + 1];
        sb += horiz[o + 2];
        sa += horiz[o + 3];
        count++;
      }

      const inv = 1 / Math.max(1, count);
      const blurA = sa * inv;
      const blurAlphaNorm = blurA / 255;
      const blurR = blurAlphaNorm > 1e-4 ? (sr * inv) / blurAlphaNorm : 0;
      const blurG = blurAlphaNorm > 1e-4 ? (sg * inv) / blurAlphaNorm : 0;
      const blurB = blurAlphaNorm > 1e-4 ? (sb * inv) / blurAlphaNorm : 0;

      const tDist = 1 - Math.sqrt(distSq) / r;
      const smoothFalloff = tDist * tDist * (3 - 2 * tDist);
      const blend = clamp(smoothFalloff * clampedStrength, 0, 1);
      const o = (y * w + x) * 4;

      src[o] = clampByte(src[o] + (blurR - src[o]) * blend);
      src[o + 1] = clampByte(src[o + 1] + (blurG - src[o + 1]) * blend);
      src[o + 2] = clampByte(src[o + 2] + (blurB - src[o + 2]) * blend);
      src[o + 3] = clampByte(src[o + 3] + (blurA - src[o + 3]) * blend);
    }
  }

  ctx.putImageData(imageData, x0, y0);
};

/**
 * 绘制画笔或橡皮线段，支持圆/柔/方笔尖、压感缩放与透明度。
 */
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
    pressure?: number;
  },
): void => {
  const baseSize = Math.max(1, Number(options.size) || 1);
  const effectiveSize = options.pressure !== undefined
    ? Math.max(1, baseSize * (0.25 + 0.75 * clamp(options.pressure, 0.05, 1)))
    : baseSize;
  const opacity = clamp(Number.isFinite(options.opacity) ? options.opacity : 1, 0, 1);
  if (opacity <= 0) return;

  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const drawColor = options.eraser ? '#000000' : options.color;

  ctx.save();
  ctx.globalCompositeOperation = options.eraser ? 'destination-out' : 'source-over';

  if (options.tip === 'round') {
    ctx.globalAlpha = opacity;
    if (dist < 0.01) {
      ctx.fillStyle = drawColor;
      ctx.beginPath();
      ctx.arc(to.x, to.y, effectiveSize / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = drawColor;
      ctx.lineWidth = effectiveSize;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
  } else if (options.tip === 'square') {
    ctx.globalAlpha = opacity;
    ctx.fillStyle = drawColor;
    const half = effectiveSize / 2;
    const step = Math.max(1, effectiveSize * 0.14);
    const steps = Math.max(1, Math.ceil(dist / step));
    for (let i = 0; i <= steps; i++) {
      const ratio = steps === 0 ? 1 : i / steps;
      const x = from.x + (to.x - from.x) * ratio;
      const y = from.y + (to.y - from.y) * ratio;
      ctx.fillRect(x - half, y - half, effectiveSize, effectiveSize);
    }
  } else {
    // 柔边笔尖：径向渐变连续盖章
    const radius = Math.max(0.5, effectiveSize / 2);
    const step = Math.max(1, radius * 0.35);
    const steps = Math.max(1, Math.ceil(dist / step));
    const [r, g, b] = options.eraser ? [0, 0, 0] : hexToRgba(options.color, 1);
    const stampAlpha = steps === 1
      ? opacity
      : clamp(1 - Math.pow(1 - opacity, Math.min(1, step / Math.max(1, radius * 1.4))), 0.02, opacity);

    for (let i = 0; i <= steps; i++) {
      const ratio = steps === 0 ? 1 : i / steps;
      const x = from.x + (to.x - from.x) * ratio;
      const y = from.y + (to.y - from.y) * ratio;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${stampAlpha})`);
      gradient.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${stampAlpha * 0.45})`);
      gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
};

/**
 * 仿制图章线段：沿路径将源画布偏移处的圆形像素复制到目标图层。
 */
export const applyCloneStampSegment = (
  targetCtx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  from: { x: number; y: number },
  to: { x: number; y: number },
  offset: { dx: number; dy: number },
  size: number,
  opacity: number,
): void => {
  const effectiveSize = Math.max(1, Number(size) || 1);
  const radius = effectiveSize / 2;
  const clampedOpacity = clamp(Number.isFinite(opacity) ? opacity : 1, 0, 1);
  if (clampedOpacity <= 0 || sourceCanvas.width <= 0 || sourceCanvas.height <= 0) return;

  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const step = Math.max(1, effectiveSize * 0.25);
  const steps = Math.max(1, Math.ceil(dist / step));

  for (let i = 0; i <= steps; i++) {
    const ratio = steps === 0 ? 1 : i / steps;
    const px = from.x + (to.x - from.x) * ratio;
    const py = from.y + (to.y - from.y) * ratio;
    const sx = px + offset.dx;
    const sy = py + offset.dy;

    // 裁切源矩形到合法边界，避免部分运行环境对越界 drawImage 抛错
    const rawSx0 = sx - radius;
    const rawSy0 = sy - radius;
    const clippedSx0 = Math.max(0, rawSx0);
    const clippedSy0 = Math.max(0, rawSy0);
    const clippedSx1 = Math.min(sourceCanvas.width, rawSx0 + effectiveSize);
    const clippedSy1 = Math.min(sourceCanvas.height, rawSy0 + effectiveSize);
    const sw = clippedSx1 - clippedSx0;
    const sh = clippedSy1 - clippedSy0;
    if (sw <= 0 || sh <= 0) continue;

    const dx0 = px - radius + (clippedSx0 - rawSx0);
    const dy0 = py - radius + (clippedSy0 - rawSy0);

    targetCtx.save();
    targetCtx.globalAlpha = clampedOpacity;
    targetCtx.beginPath();
    targetCtx.arc(px, py, radius, 0, Math.PI * 2);
    targetCtx.clip();
    targetCtx.drawImage(sourceCanvas, clippedSx0, clippedSy0, sw, sh, dx0, dy0, sw, sh);
    targetCtx.restore();
  }
};

/** 绘制几何形状（直线、矩形、椭圆）。 */
export const drawShapeOnContext = (
  ctx: CanvasRenderingContext2D,
  kind: ShapeKind,
  from: { x: number; y: number },
  to: { x: number; y: number },
  options: { color: string; strokeWidth: number; filled: boolean; opacity: number },
): void => {
  const opacity = clamp(Number.isFinite(options.opacity) ? options.opacity : 1, 0, 1);
  const strokeWidth = Math.max(1, Number(options.strokeWidth) || 1);
  if (opacity <= 0) return;

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = options.color;
  ctx.fillStyle = options.color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'line') {
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  } else if (kind === 'rect') {
    const x = Math.min(from.x, to.x);
    const y = Math.min(from.y, to.y);
    const w = Math.abs(to.x - from.x);
    const h = Math.abs(to.y - from.y);
    if (options.filled) {
      ctx.fillRect(x, y, w, h);
    } else {
      ctx.strokeRect(x, y, w, h);
    }
  } else {
    const cx = (from.x + to.x) / 2;
    const cy = (from.y + to.y) / 2;
    const rx = Math.abs(to.x - from.x) / 2;
    const ry = Math.abs(to.y - from.y) / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
    if (options.filled) ctx.fill();
    else ctx.stroke();
  }

  ctx.restore();
};

/** 将所有可见图层自底向上压平为单张画布。 */
export const flattenLayers = (
  width: number,
  height: number,
  layers: PaintLayerData[],
): HTMLCanvasElement => {
  const output = createPaintCanvas(width, height);
  const ctx = output.getContext('2d');
  if (!ctx) return output;

  for (const layer of layers) {
    if (!layer.visible || layer.opacity <= 0) continue;
    ctx.save();
    ctx.globalAlpha = clamp(layer.opacity, 0, 1);
    ctx.drawImage(layer.canvas, 0, 0);
    ctx.restore();
  }
  return output;
};

/** 深拷贝图层列表及其底层像素画布（用于历史快照与工程态隔离）。 */
export const clonePaintLayers = (layers: PaintLayerData[]): PaintLayerData[] =>
  layers.map(layer => {
    const clonedCanvas = createPaintCanvas(layer.canvas.width, layer.canvas.height);
    const ctx = clonedCanvas.getContext('2d');
    if (ctx) ctx.drawImage(layer.canvas, 0, 0);
    return {
      ...layer,
      canvas: clonedCanvas,
    };
  });

/** 按指定矩形裁切全部图层，返回新画布尺寸与裁切后图层。 */
export const cropPaintLayers = (
  layers: PaintLayerData[],
  rect: CropRect,
): { width: number; height: number; layers: PaintLayerData[] } => {
  const cropX = Math.round(rect.x);
  const cropY = Math.round(rect.y);
  const nextWidth = Math.max(1, Math.round(rect.width));
  const nextHeight = Math.max(1, Math.round(rect.height));

  const croppedLayers = layers.map(layer => {
    const nextCanvas = createPaintCanvas(nextWidth, nextHeight);
    const ctx = nextCanvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(layer.canvas, -cropX, -cropY);
    }
    return {
      ...layer,
      canvas: nextCanvas,
    };
  });

  return { width: nextWidth, height: nextHeight, layers: croppedLayers };
};

/** 对全部图层执行 90° 旋转或水平/垂直翻转。 */
export const transformPaintLayers = (
  layers: PaintLayerData[],
  width: number,
  height: number,
  kind: 'rotate-cw' | 'rotate-ccw' | 'flip-h' | 'flip-v',
): { width: number; height: number; layers: PaintLayerData[] } => {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const rotated = kind === 'rotate-cw' || kind === 'rotate-ccw';
  const nextWidth = rotated ? h : w;
  const nextHeight = rotated ? w : h;

  const transformedLayers = layers.map(layer => {
    const nextCanvas = createPaintCanvas(nextWidth, nextHeight);
    const ctx = nextCanvas.getContext('2d');
    if (ctx) {
      ctx.save();
      if (kind === 'rotate-cw') {
        ctx.translate(nextWidth, 0);
        ctx.rotate(Math.PI / 2);
      } else if (kind === 'rotate-ccw') {
        ctx.translate(0, nextHeight);
        ctx.rotate(-Math.PI / 2);
      } else if (kind === 'flip-h') {
        ctx.translate(nextWidth, 0);
        ctx.scale(-1, 1);
      } else {
        ctx.translate(0, nextHeight);
        ctx.scale(1, -1);
      }
      ctx.drawImage(layer.canvas, 0, 0);
      ctx.restore();
    }
    return {
      ...layer,
      canvas: nextCanvas,
    };
  });

  return { width: nextWidth, height: nextHeight, layers: transformedLayers };
};

/** 将裁剪框约束在画布范围内，并在指定宽高比时按比例贴合。 */
export const clampCropRectToAspect = (
  rect: CropRect,
  canvasWidth: number,
  canvasHeight: number,
  aspectRatio: number | null,
): CropRect => {
  const maxW = Math.max(1, Math.round(canvasWidth));
  const maxH = Math.max(1, Math.round(canvasHeight));

  let width = clamp(Math.round(rect.width), 1, maxW);
  let height = clamp(Math.round(rect.height), 1, maxH);
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;

  if (aspectRatio && Number.isFinite(aspectRatio) && aspectRatio > 0) {
    if (width / height > aspectRatio) {
      width = Math.max(1, Math.round(height * aspectRatio));
    } else {
      height = Math.max(1, Math.round(width / aspectRatio));
    }
    if (width > maxW) {
      width = maxW;
      height = Math.max(1, Math.round(width / aspectRatio));
    }
    if (height > maxH) {
      height = maxH;
      width = Math.max(1, Math.round(height * aspectRatio));
    }
  }

  const x = clamp(Math.round(centerX - width / 2), 0, Math.max(0, maxW - width));
  const y = clamp(Math.round(centerY - height / 2), 0, Math.max(0, maxH - height));
  return { x, y, width, height };
};

/**
 * 将裁剪框尺寸对齐到 NovelAI 合法的 64px 步进，并确保不超过当前画布范围。
 */
export const snapCropRectToValidSize = (
  rect: CropRect,
  canvasWidth: number,
  canvasHeight: number,
): CropRect => {
  const maxW = Math.max(1, Math.round(canvasWidth));
  const maxH = Math.max(1, Math.round(canvasHeight));
  const snapped = snapImageEditDimensions(rect.width, rect.height);

  // 对齐后不得大于当前画布，超出时向下回退到不越界的 64px 倍数
  let nextWidth = snapped.width;
  let nextHeight = snapped.height;
  if (nextWidth > maxW) {
    nextWidth = maxW >= 64 ? Math.floor(maxW / 64) * 64 : maxW;
  }
  if (nextHeight > maxH) {
    nextHeight = maxH >= 64 ? Math.floor(maxH / 64) * 64 : maxH;
  }
  nextWidth = Math.max(1, Math.min(maxW, nextWidth));
  nextHeight = Math.max(1, Math.min(maxH, nextHeight));

  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  const x = clamp(Math.round(centerX - nextWidth / 2), 0, Math.max(0, maxW - nextWidth));
  const y = clamp(Math.round(centerY - nextHeight / 2), 0, Math.max(0, maxH - nextHeight));
  return { x, y, width: nextWidth, height: nextHeight };
};

/** 在上下文中构建选区路径（矩形或套索多边形）。 */
export const traceSelectionPath = (
  ctx: CanvasRenderingContext2D,
  selection: Pick<SelectionState, 'kind' | 'bounds' | 'polygon'>,
  offsetX = 0,
  offsetY = 0,
): void => {
  ctx.beginPath();
  if (selection.kind === 'lasso' && selection.polygon && selection.polygon.length >= 3) {
    const first = selection.polygon[0];
    ctx.moveTo(first.x + offsetX, first.y + offsetY);
    for (let i = 1; i < selection.polygon.length; i++) {
      ctx.lineTo(selection.polygon[i].x + offsetX, selection.polygon[i].y + offsetY);
    }
    ctx.closePath();
  } else {
    ctx.rect(
      selection.bounds.x + offsetX,
      selection.bounds.y + offsetY,
      selection.bounds.width,
      selection.bounds.height,
    );
  }
};

/** 将选区内容从指定图层提取到独立浮动画布并清空原位置。 */
export const liftSelectionFromLayer = (
  layerCanvas: HTMLCanvasElement,
  selection: Pick<SelectionState, 'kind' | 'bounds' | 'polygon'>,
): HTMLCanvasElement | null => {
  const { bounds } = selection;
  const w = Math.max(1, Math.round(bounds.width));
  const h = Math.max(1, Math.round(bounds.height));
  if (w <= 0 || h <= 0) return null;

  const floating = createPaintCanvas(w, h);
  const floatCtx = floating.getContext('2d');
  const layerCtx = layerCanvas.getContext('2d');
  if (!floatCtx || !layerCtx) return null;

  // 提取选区像素到浮动层
  floatCtx.save();
  traceSelectionPath(floatCtx, selection, -bounds.x, -bounds.y);
  floatCtx.clip();
  floatCtx.drawImage(layerCanvas, -bounds.x, -bounds.y);
  floatCtx.restore();

  // 清空原图层的对应选区
  layerCtx.save();
  traceSelectionPath(layerCtx, selection);
  layerCtx.clip();
  layerCtx.clearRect(bounds.x - 1, bounds.y - 1, bounds.width + 2, bounds.height + 2);
  layerCtx.restore();

  return floating;
};

/** 清空图层上对应选区内的像素。 */
export const clearSelectionOnLayer = (
  layerCanvas: HTMLCanvasElement,
  selection: Pick<SelectionState, 'kind' | 'bounds' | 'polygon'>,
): void => {
  const layerCtx = layerCanvas.getContext('2d');
  if (!layerCtx) return;
  const { bounds } = selection;
  layerCtx.save();
  traceSelectionPath(layerCtx, selection);
  layerCtx.clip();
  layerCtx.clearRect(bounds.x - 1, bounds.y - 1, bounds.width + 2, bounds.height + 2);
  layerCtx.restore();
};

/** 将浮动选区按当前位移与缩放落定回目标图层。 */
export const commitFloatingSelection = (
  layerCanvas: HTMLCanvasElement,
  selection: SelectionState,
): boolean => {
  if (!selection.floatingCanvas) return false;
  const layerCtx = layerCanvas.getContext('2d');
  if (!layerCtx) return false;
  const destX = selection.bounds.x + selection.offsetX;
  const destY = selection.bounds.y + selection.offsetY;
  const destW = Math.max(1, selection.bounds.width * selection.scaleX);
  const destH = Math.max(1, selection.bounds.height * selection.scaleY);
  layerCtx.drawImage(selection.floatingCanvas, destX, destY, destW, destH);
  return true;
};

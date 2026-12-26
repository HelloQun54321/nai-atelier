import { isFullPageBleedEdge } from './comicBleed.mjs';
import { getPanelBoundingBox, getPanelWorldPoints, pointInPolygon } from './comicGeometry';
import type { ComicBreakoutLayer, ComicPanel } from './comicTypes';

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const sourceRects = new WeakMap<HTMLImageElement, { url: string; rect?: Rect }>();

/** 按可见主体适配宿主格，保留边缘半透明细节，忽略远处低透明度的噪点。 */
export function breakoutSourceRect(data: Uint8ClampedArray, width: number, height: number): Rect | undefined {
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (data[(y * width + x) * 4 + 3] < 32) continue;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (right < left) return;
  const x = Math.max(0, left - 8), y = Math.max(0, top - 8);
  return { x, y, width: Math.min(width, right + 9) - x, height: Math.min(height, bottom + 9) - y };
}

function sourceRect(image: HTMLImageElement) {
  const url = image.currentSrc || image.src;
  const cached = sourceRects.get(image);
  if (cached?.url === url) return cached.rect;
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width || !height) throw new Error('图片加载失败');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建图片画布');
    ctx.drawImage(image, 0, 0);
    const rect = breakoutSourceRect(ctx.getImageData(0, 0, width, height).data, width, height);
    sourceRects.set(image, { url, rect });
    return rect;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export function panelEdges(panel: ComicPanel, layer: ComicBreakoutLayer, pageW: number, pageH: number) {
  const points = getPanelWorldPoints(panel, pageW, pageH);
  const sides = layer.allowBreakoutSides ?? { top: true };
  const winding = Math.sign(points.reduce((sum, a, i) => {
    const b = points[(i + 1) % points.length];
    return sum + a.x * b.y - a.y * b.x;
  }, 0));
  const edges = [];
  let concave = false;
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length];
    const c = points[(i + 2) % points.length];
    if (((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) * winding < -1e-9) concave = true;
    if (isFullPageBleedEdge(a, b)) continue;
    const dx = (b.x - a.x) * pageW, dy = (b.y - a.y) * pageH;
    const len = Math.hypot(dx, dy);
    if (!len) continue;
    const nx = -dy / len * winding, ny = dx / len * winding;
    const side = Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 'left' : 'right') : (ny > 0 ? 'top' : 'bottom');
    const ax = a.x * pageW, ay = a.y * pageH;
    edges.push({ ax, ay, dx, dy, nx, ny, offset: nx * ax + ny * ay, open: Boolean(sides[side]) });
  }
  return { edges, points, concave };
}

/**
 * 到最近实色前景的平方欧氏距离。先纵向双扫，再逐行求抛物线下包络。
 * 每像素只进出栈一次，导出倍率或白边加大时也不必遍历整个圆形邻域。
 */
function distanceField(data: Uint8ClampedArray, clip: Uint8ClampedArray, width: number, height: number) {
  const dist = new Float32Array(width * height);
  const far = width + height;
  for (let i = 0; i < dist.length; i++) {
    dist[i] = data[4 * i + 3] * clip[i] >= 105 * 255 ? 0 : i >= width ? dist[i - width] + 1 : far;
  }
  for (let i = dist.length - width - 1; i >= 0; i--) dist[i] = Math.min(dist[i], dist[i + width] + 1);
  const sites = new Int32Array(width);
  const starts = new Float64Array(width);
  const costs = new Float32Array(width);
  for (let row = 0; row < height * width; row += width) {
    let k = -1;
    for (let x = 0; x < width; x++) {
      if (dist[row + x] >= far) continue;
      const cost = dist[row + x] ** 2;
      let start = -Infinity;
      while (k >= 0) {
        const prev = sites[k];
        start = (cost - costs[k] + x * x - prev * prev) / (2 * (x - prev));
        if (start > starts[k]) break;
        k--;
      }
      k++;
      sites[k] = x;
      starts[k] = start;
      costs[k] = cost;
    }
    for (let x = width - 1; x >= 0; x--) {
      while (k > 0 && starts[k] > x) k--;
      dist[row + x] = k < 0 ? Infinity : costs[k] + (x - sites[k]) ** 2;
    }
  }
  return dist;
}

/** 在局部像素缓冲中按整页坐标裁切。白边与前景一起受禁止破出边约束。 */
export function compositeBreakoutPixels(
  data: Uint8ClampedArray, rect: Rect, layer: ComicBreakoutLayer, panel: ComicPanel,
  pageW: number, pageH: number, pixelRatio = 1,
) {
  const { width, height } = rect;
  const { edges, points, concave } = panelEdges(panel, layer, pageW, pageH);
  const half = Math.max(0, panel.borderWidth ?? 2) / 2;
  const radius = layer.rimMode === 'none' ? 0 : layer.rimWidthPx * pixelRatio;
  const clip = new Uint8ClampedArray(width * height);
  const smart = radius > 0 && layer.rimMode === 'smart' ? new Uint8ClampedArray(width * height) : undefined;
  for (let y = 0; y < height; y++) {
    const py = (rect.y + y + 0.5) / pixelRatio;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const px = (rect.x + x + 0.5) / pixelRatio;
      let inside = Infinity, closed = Infinity;
      if (concave) {
        // 历史凹格不能用无限半平面相交。按最近真实边段判定缺口方向，保留格内两翼。
        for (const e of edges) {
          const dx = px - e.ax, dy = py - e.ay;
          const t = Math.max(0, Math.min(1, (dx * e.dx + dy * e.dy) / (e.dx ** 2 + e.dy ** 2)));
          const d2 = (dx - t * e.dx) ** 2 + (dy - t * e.dy) ** 2;
          inside = Math.min(inside, d2);
          if (!e.open) closed = Math.min(closed, d2);
        }
        const inPanel = pointInPolygon({ x: px / pageW, y: py / pageH }, points);
        closed = (inPanel || inside < closed ? 1 : -1) * Math.sqrt(closed) - half;
        inside = (inPanel ? 1 : -1) * Math.sqrt(inside) - half;
      } else {
        for (let j = 0; j < edges.length; j++) {
          const e = edges[j];
          const d = px * e.nx + py * e.ny - e.offset - half;
          inside = Math.min(inside, d);
          if (!e.open) closed = Math.min(closed, d);
        }
      }
      clip[i] = 255 * (0.5 + closed * pixelRatio);
      if (smart) smart[i] = 255 * (0.5 - inside / 2.5);
    }
  }
  const dist = radius > 0 ? distanceField(data, clip, width, height) : undefined;
  for (let i = 0; i < clip.length; i++) {
    const k = i * 4;
    if (!clip[i]) {
      data[k + 3] = 0;
      continue;
    }
    const alpha = data[k + 3] / 255;
    let white = 0;
    if (dist && alpha < 1 && dist[i] < (radius + 0.5) ** 2) {
      const falloff = Math.min(1, radius + 0.5 - Math.sqrt(dist[i]));
      white = (1 - alpha) * falloff * (smart ? smart[i] / 255 : 1);
      if (white) {
        for (let c = 0; c < 3; c++) data[k + c] = (data[k + c] * alpha + 255 * white) / (alpha + white);
      }
    }
    data[k + 3] = (alpha + white) * clip[i];
  }
}

/** 只为静止的可操作前景生成逐行命中区，像素孔洞自然透传给下方画格。 */
function hitPath(data: Uint8ClampedArray, width: number, height: number) {
  const runs: string[] = [];
  for (let y = 0; y < height; y++) {
    let start = -1;
    for (let x = 0; x <= width; x++) {
      if (x < width && data[4 * (y * width + x) + 3] >= 32) {
        if (start < 0) start = x;
      } else if (start >= 0) {
        runs.push(`M${start} ${y}H${x}v1H${start}Z`);
        start = -1;
      }
    }
  }
  return runs.join('');
}

/** 预览和导出共用局部画布，只读取旋转后包围盒与整页的交集。 */
export function renderComicBreakout(
  canvas: HTMLCanvasElement, image: HTMLImageElement, layer: ComicBreakoutLayer, panel: ComicPanel,
  pageW: number, pageH: number, pixelRatio = 1, interactive = false,
) {
  if (layer.visible === false || layer.homePanelId !== panel.id || panel.points.length < 3) return;
  const src = sourceRect(image);
  if (!src) return;
  const host = getPanelBoundingBox(getPanelWorldPoints(panel, pageW, pageH), pageW, pageH);
  const scale = layer.scale * Math.min(0.9 * host.width / src.width, 1.1 * host.height / src.height);
  const w = src.width * scale, h = src.height * scale;
  const cx = layer.x * pageW, cy = layer.y * pageH;
  const angle = layer.rotation * Math.PI / 180;
  const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
  const pad = layer.rimMode === 'none' ? 1 : layer.rimWidthPx + 1;
  const rx = (w * cos + h * sin) / 2 + pad, ry = (w * sin + h * cos) / 2 + pad;
  const x = Math.floor(Math.max(0, cx - rx) * pixelRatio), y = Math.floor(Math.max(0, cy - ry) * pixelRatio);
  const width = Math.ceil(Math.min(pageW, cx + rx) * pixelRatio) - x;
  const height = Math.ceil(Math.min(pageH, cy + ry) * pixelRatio) - y;
  if (!(width > 0 && height > 0)) return;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('无法创建图片合成画布');
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(cx * pixelRatio - x, cy * pixelRatio - y);
  ctx.rotate(angle);
  ctx.drawImage(image, src.x, src.y, src.width, src.height, -w * pixelRatio / 2, -h * pixelRatio / 2, w * pixelRatio, h * pixelRatio);
  ctx.restore();
  const pixels = ctx.getImageData(0, 0, width, height);
  compositeBreakoutPixels(pixels.data, { x, y, width, height }, layer, panel, pageW, pageH, pixelRatio);
  ctx.putImageData(pixels, 0, 0);
  return {
    x: x / pixelRatio, y: y / pixelRatio, width: width / pixelRatio, height: height / pixelRatio,
    cx, cy, w, h, hit: interactive ? hitPath(pixels.data, width, height) : '',
  };
}

export function drawComicBreakout(
  ctx: CanvasRenderingContext2D, image: HTMLImageElement, layer: ComicBreakoutLayer, panel: ComicPanel,
  pageW: number, pageH: number, pixelRatio = 1,
): void {
  const canvas = document.createElement('canvas');
  try {
    const area = renderComicBreakout(canvas, image, layer, panel, pageW, pageH, pixelRatio);
    if (area) ctx.drawImage(canvas, area.x, area.y, area.width, area.height);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

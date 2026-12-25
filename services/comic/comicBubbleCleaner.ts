/**
 * 漫画「魔棒气泡洗白 + 自动内接嵌字 + 拉框洗字 + 消除笔掩码导出」。
 *
 * 纯像素算法核心（`computeLargestInnerRectangle` / `cleanBubblePixelsAtSeed` /
 * `cleanTextPixelsInRect`）不依赖 DOM，可在 Node/Vitest 直接单测；
 * 浏览器 Canvas 包装（`cleanComicBubbleAtPoint` / `cleanComicBubbleInRect` /
 * `renderLamaEraseInputs`）负责图片加载、页面归一化坐标映射与 PNG/JPEG Blob 导出。
 */
import {
  computePageCoverViewport,
  loadImageAsDataUrl,
} from './comicInpaintEngine';

export interface InnerRectResult {
  x: number;
  y: number;
  width: number;
  height: number;
  area: number;
}

export interface BubbleCleanPixelResult {
  ok: boolean;
  reason?: 'no-bubble' | 'bubble-open' | 'empty-region';
  fillColor?: string;
  /** 同尺寸 RGBA，仅内部安全区被洗平，黑边框 0 损伤。 */
  cleanedPixels?: Uint8ClampedArray;
  /** 原图像素坐标系下的安全内接矩形。 */
  innerRect?: InnerRectResult;
  erasedPixelCount?: number;
}

export interface ComicBubbleCleanCanvasResult {
  ok: boolean;
  reason?: 'no-bubble' | 'bubble-open' | 'empty-region' | 'load-failed';
  blob?: Blob;
  width?: number;
  height?: number;
  fillColor?: string;
  /** 页面归一化 0..1 坐标系下的安全嵌字矩形与建议排版。 */
  textPlacement?: {
    x: number;
    y: number;
    width: number;
    height: number;
    cx: number;
    cy: number;
    writingMode: 'horizontal' | 'vertical';
    fontSize: number;
  };
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

const clamp01 = (value: number): number =>
  clamp(Number.isFinite(value) ? value : 0, 0, 1);

const finiteOr = (value: number | undefined, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const roundCoord = (value: number): number =>
  Math.round((Number.isFinite(value) ? value : 0) * 10000) / 10000;

const toHexByte = (value: number): string =>
  clamp(Math.round(value), 0, 255).toString(16).padStart(2, '0');

const rgbToHex = (r: number, g: number, b: number): string =>
  `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;

const medianOf = (values: number[]): number => {
  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  return values[values.length >> 1];
};

/**
 * 标准单调栈 O(W·H) 找二值蒙版（非 0 视为在蒙版内）的最大内接矩形。
 * 面积相同时优先中心更靠近蒙版质心的矩形。
 */
export const computeLargestInnerRectangle = (
  mask: Uint8Array,
  width: number,
  height: number,
): InnerRectResult | null => {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  const w = Math.floor(width);
  const h = Math.floor(height);
  if (w <= 0 || h <= 0 || mask.length < w * h) return null;

  let sumX = 0;
  let sumY = 0;
  let count = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (mask[row + x]) {
        sumX += x + 0.5;
        sumY += y + 0.5;
        count++;
      }
    }
  }
  if (count === 0) return null;
  const centroidX = sumX / count;
  const centroidY = sumY / count;

  const heights = new Int32Array(w);
  const stack = new Int32Array(w + 1);
  let best: InnerRectResult | null = null;
  let bestDist = Infinity;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      heights[x] = mask[row + x] ? heights[x] + 1 : 0;
    }
    let top = 0;
    for (let i = 0; i <= w; i++) {
      const currentHeight = i === w ? 0 : heights[i];
      while (top > 0 && heights[stack[top - 1]] >= currentHeight) {
        const rectHeight = heights[stack[top - 1]];
        top--;
        const left = top === 0 ? 0 : stack[top - 1] + 1;
        const rectWidth = i - left;
        const rectY = y - rectHeight + 1;
        const area = rectHeight * rectWidth;
        if (area > 0) {
          const dx = left + rectWidth / 2 - centroidX;
          const dy = rectY + rectHeight / 2 - centroidY;
          const dist = dx * dx + dy * dy;
          if (!best || area > best.area || (area === best.area && dist < bestDist)) {
            best = {
              x: left,
              y: rectY,
              width: rectWidth,
              height: rectHeight,
              area,
            };
            bestDist = dist;
          }
        }
      }
      if (i < w) stack[top++] = i;
    }
  }
  return best;
};

const isPaperPixel = (r: number, g: number, b: number, minLuma: number, maxChroma: number): boolean => {
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  if (luma < minLuma) return false;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  return maxC - minC <= maxChroma;
};

/**
 * 种子落在暗色错字笔画上时，在给定半径（默认 18px）内按同心螺旋等价的最小半径优先搜索最近纸面像素。
 * 返回像素索引；找不到返回 -1。
 */
const findNearestPaperPixel = (
  paperMask: Uint8Array,
  width: number,
  height: number,
  seedX: number,
  seedY: number,
  radius = 18,
): number => {
  const sx = clamp(Math.round(seedX), 0, width - 1);
  const sy = clamp(Math.round(seedY), 0, height - 1);
  const startIdx = sy * width + sx;
  if (paperMask[startIdx]) return startIdx;

  const radiusSq = radius * radius;
  const minY = Math.max(0, sy - radius);
  const maxY = Math.min(height - 1, sy + radius);
  const minX = Math.max(0, sx - radius);
  const maxX = Math.min(width - 1, sx + radius);
  let best = -1;
  let bestDistSq = Infinity;
  for (let y = minY; y <= maxY; y++) {
    const dy = y - sy;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - sx;
      const distSq = dx * dx + dy * dy;
      if (distSq > radiusSq || distSq >= bestDistSq) continue;
      const idx = y * width + x;
      if (!paperMask[idx]) continue;
      best = idx;
      bestDistSq = distSq;
      if (distSq === 1) return best;
    }
  }
  return best;
};

/**
 * 魔棒洗白：从种子收集纸面连通域，闭合内部文字孔洞，腐蚀保护黑边后洗平，
 * 并在安全区上求最大内接矩形作为嵌字区。
 */
export const cleanBubblePixelsAtSeed = (
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  seedX: number,
  seedY: number,
  options?: { maxAreaRatio?: number; erodePx?: number; minLuma?: number; maxChroma?: number; searchRadius?: number },
): BubbleCleanPixelResult => {
  if (!Number.isFinite(width) || !Number.isFinite(height) || !Number.isFinite(seedX) || !Number.isFinite(seedY)) {
    return { ok: false, reason: 'no-bubble' };
  }
  const w = Math.floor(width);
  const h = Math.floor(height);
  const n = w * h;
  if (w < 3 || h < 3 || rgba.length < n * 4) {
    return { ok: false, reason: 'no-bubble' };
  }

  const minLuma = finiteOr(options?.minLuma, 192);
  const maxChroma = finiteOr(options?.maxChroma, 50);
  const maxAreaRatio = clamp(finiteOr(options?.maxAreaRatio, 0.24), 0.001, 1);
  const maxArea = Math.max(1, Math.floor(n * maxAreaRatio));
  const erodePx = options?.erodePx === undefined
    ? clamp(Math.round(Math.min(w, h) / 450), 2, 4)
    : clamp(Math.round(finiteOr(options.erodePx, 2)), 0, 16);
  const searchRadius = options?.searchRadius === undefined
    ? 18
    : clamp(Math.round(finiteOr(options.searchRadius, 18)), 1, Math.max(w, h));

  const paperMask = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    if (isPaperPixel(rgba[p], rgba[p + 1], rgba[p + 2], minLuma, maxChroma)) {
      paperMask[i] = 1;
    }
  }

  const seedIdx = findNearestPaperPixel(paperMask, w, h, seedX, seedY, searchRadius);
  if (seedIdx < 0) return { ok: false, reason: 'no-bubble' };

  // 1) 4-连通 BFS 收集纸面连通域；触达外图像边界或面积超限都视为开口/背景，绝不洗白整页。
  const region = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  queue[tail++] = seedIdx;
  region[seedIdx] = 1;
  let regionCount = 0;
  let minX = w - 1;
  let maxX = 0;
  let minY = h - 1;
  let maxY = 0;

  while (head < tail) {
    const idx = queue[head++];
    const y = (idx / w) | 0;
    const x = idx - y * w;
    regionCount++;
    if (x === 0 || x === w - 1 || y === 0 || y === h - 1) {
      return { ok: false, reason: 'bubble-open' };
    }
    if (regionCount > maxArea) {
      return { ok: false, reason: 'bubble-open' };
    }
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;

    if (x > 0) {
      const ni = idx - 1;
      if (paperMask[ni] && !region[ni]) {
        region[ni] = 1;
        queue[tail++] = ni;
      }
    }
    if (x < w - 1) {
      const ni = idx + 1;
      if (paperMask[ni] && !region[ni]) {
        region[ni] = 1;
        queue[tail++] = ni;
      }
    }
    if (y > 0) {
      const ni = idx - w;
      if (paperMask[ni] && !region[ni]) {
        region[ni] = 1;
        queue[tail++] = ni;
      }
    }
    if (y < h - 1) {
      const ni = idx + w;
      if (paperMask[ni] && !region[ni]) {
        region[ni] = 1;
        queue[tail++] = ni;
      }
    }
  }

  // 2) 抽样纸面像素通道中位数作为填充色（复用 BFS 队列中的 region 像素索引）。
  const sampleStep = Math.max(1, Math.floor(regionCount / 20000));
  const sampleR: number[] = [];
  const sampleG: number[] = [];
  const sampleB: number[] = [];
  for (let i = 0; i < regionCount; i += sampleStep) {
    const p = queue[i] * 4;
    sampleR.push(rgba[p]);
    sampleG.push(rgba[p + 1]);
    sampleB.push(rgba[p + 2]);
  }
  const fillR = medianOf(sampleR);
  const fillG = medianOf(sampleG);
  const fillB = medianOf(sampleB);

  // 3) 在纸面包围盒外扩 1px 的边界上反向 BFS：外部非纸面像素可达，不可达的内部像素
  //    （被白底包围的文字/乱码/闭合字腔）并入 filledBubble。
  const boxMinX = Math.max(0, minX - 1);
  const boxMaxX = Math.min(w - 1, maxX + 1);
  const boxMinY = Math.max(0, minY - 1);
  const boxMaxY = Math.min(h - 1, maxY + 1);
  const outside = new Uint8Array(n);
  head = 0;
  tail = 0;
  const enqueueOutside = (x: number, y: number): void => {
    const idx = y * w + x;
    if (!region[idx] && !outside[idx]) {
      outside[idx] = 1;
      queue[tail++] = idx;
    }
  };
  for (let x = boxMinX; x <= boxMaxX; x++) {
    enqueueOutside(x, boxMinY);
    if (boxMaxY !== boxMinY) enqueueOutside(x, boxMaxY);
  }
  for (let y = boxMinY; y <= boxMaxY; y++) {
    enqueueOutside(boxMinX, y);
    if (boxMaxX !== boxMinX) enqueueOutside(boxMaxX, y);
  }
  while (head < tail) {
    const idx = queue[head++];
    const y = (idx / w) | 0;
    const x = idx - y * w;
    if (x > boxMinX) enqueueOutside(x - 1, y);
    if (x < boxMaxX) enqueueOutside(x + 1, y);
    if (y > boxMinY) enqueueOutside(x, y - 1);
    if (y < boxMaxY) enqueueOutside(x, y + 1);
  }

  const filled = new Uint8Array(n);
  for (let y = boxMinY; y <= boxMaxY; y++) {
    const row = y * w;
    for (let x = boxMinX; x <= boxMaxX; x++) {
      const idx = row + x;
      if (region[idx] || !outside[idx]) filled[idx] = 1;
    }
  }

  // 4) 8-邻域形态学腐蚀 erodePx 次：安全区严格停在气泡黑边内侧。
  let current = filled;
  let next = new Uint8Array(n);
  let safeCount = 0;
  for (let step = 0; step <= erodePx; step++) {
    if (step === erodePx) {
      for (let i = 0; i < n; i++) safeCount += current[i];
      break;
    }
    next.fill(0);
    let any = false;
    for (let y = boxMinY; y <= boxMaxY; y++) {
      const row = y * w;
      for (let x = boxMinX; x <= boxMaxX; x++) {
        if (x <= boxMinX || x >= boxMaxX || y <= boxMinY || y >= boxMaxY) continue;
        const idx = row + x;
        if (!current[idx]) continue;
        if (
          current[idx - 1] && current[idx + 1] &&
          current[idx - w] && current[idx + w] &&
          current[idx - w - 1] && current[idx - w + 1] &&
          current[idx + w - 1] && current[idx + w + 1]
        ) {
          next[idx] = 1;
          any = true;
        }
      }
    }
    const swap = current;
    current = next;
    next = swap;
    if (!any) break;
  }
  const safeMask = current;
  if (safeCount === 0) return { ok: false, reason: 'empty-region' };

  // 5) 洗平安全区，最外 1px 与原像素 50% 混合防止硬锯齿。
  const cleaned = new Uint8ClampedArray(rgba);
  let erasedPixelCount = 0;
  let safeMinX = w;
  let safeMaxX = -1;
  let safeMinY = h;
  let safeMaxY = -1;
  for (let y = boxMinY; y <= boxMaxY; y++) {
    const row = y * w;
    for (let x = boxMinX; x <= boxMaxX; x++) {
      const idx = row + x;
      if (!safeMask[idx]) continue;
      erasedPixelCount++;
      if (x < safeMinX) safeMinX = x;
      if (x > safeMaxX) safeMaxX = x;
      if (y < safeMinY) safeMinY = y;
      if (y > safeMaxY) safeMaxY = y;
      const isEdge =
        x === boxMinX || x === boxMaxX || y === boxMinY || y === boxMaxY ||
        !safeMask[idx - 1] || !safeMask[idx + 1] ||
        !safeMask[idx - w] || !safeMask[idx + w];
      const p = idx * 4;
      if (isEdge) {
        cleaned[p] = Math.round((cleaned[p] + fillR) * 0.5);
        cleaned[p + 1] = Math.round((cleaned[p + 1] + fillG) * 0.5);
        cleaned[p + 2] = Math.round((cleaned[p + 2] + fillB) * 0.5);
      } else {
        cleaned[p] = fillR;
        cleaned[p + 1] = fillG;
        cleaned[p + 2] = fillB;
      }
    }
  }
  if (erasedPixelCount === 0 || safeMaxX < safeMinX || safeMaxY < safeMinY) {
    return { ok: false, reason: 'empty-region' };
  }

  // 6) 在安全区包围盒裁剪后的 safeMask 上求最大内接矩形，再平移回原图坐标。
  const subW = safeMaxX - safeMinX + 1;
  const subH = safeMaxY - safeMinY + 1;
  const subMask = new Uint8Array(subW * subH);
  for (let y = 0; y < subH; y++) {
    const srcRow = (safeMinY + y) * w + safeMinX;
    const dstRow = y * subW;
    for (let x = 0; x < subW; x++) {
      subMask[dstRow + x] = safeMask[srcRow + x];
    }
  }
  const rect = computeLargestInnerRectangle(subMask, subW, subH);
  if (!rect) return { ok: false, reason: 'empty-region' };
  const innerRect: InnerRectResult = {
    x: rect.x + safeMinX,
    y: rect.y + safeMinY,
    width: rect.width,
    height: rect.height,
    area: rect.area,
  };

  return {
    ok: true,
    fillColor: rgbToHex(fillR, fillG, fillB),
    cleanedPixels: cleaned,
    innerRect,
    erasedPixelCount,
  };
};

/**
 * 拉框洗字：严格采样选框内沿 3px 环带最亮 60% 像素的中位 RGB 作背景色，
 * 把框内与背景色最大通道差 > 14 的连通域视为文字候选；排除接触选框四边边界
 * 或呈中空闭合气泡边框特征（包围盒大而像素占比低）的连通域以保护黑边与线稿，
 * 剩余文字连通域膨胀 1px 后填成背景色。
 */
export const cleanTextPixelsInRect = (
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  rect: { x: number; y: number; width: number; height: number },
): BubbleCleanPixelResult => {
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    return { ok: false, reason: 'empty-region' };
  }
  const w = Math.floor(width);
  const h = Math.floor(height);
  const n = w * h;
  if (w < 2 || h < 2 || rgba.length < n * 4) {
    return { ok: false, reason: 'empty-region' };
  }
  if (
    !Number.isFinite(rect.x) || !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) || !Number.isFinite(rect.height) ||
    rect.width <= 0 || rect.height <= 0
  ) {
    return { ok: false, reason: 'empty-region' };
  }
  const x0 = clamp(Math.round(rect.x), 0, w - 1);
  const y0 = clamp(Math.round(rect.y), 0, h - 1);
  const x1 = clamp(Math.round(rect.x + rect.width), x0 + 1, w);
  const y1 = clamp(Math.round(rect.y + rect.height), y0 + 1, h);
  const rw = x1 - x0;
  const rh = y1 - y0;
  if (rw < 2 || rh < 2) return { ok: false, reason: 'empty-region' };

  const band = 4;
  const sampleBand = 3;

  // 背景采样严格取选框内沿 3px 环带，不向外取框外底色，避免框外深色线稿/底色污染背景估计。
  const samples: Array<{ r: number; g: number; b: number; luma: number }> = [];
  for (let y = y0; y < y1; y++) {
    const row = y * w;
    const edgeY = y < y0 + sampleBand || y >= y1 - sampleBand;
    for (let x = x0; x < x1; x++) {
      if (!edgeY && x >= x0 + sampleBand && x < x1 - sampleBand) continue;
      const p = (row + x) * 4;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      samples.push({ r, g, b, luma: 0.299 * r + 0.587 * g + 0.114 * b });
    }
  }
  if (samples.length === 0) return { ok: false, reason: 'no-bubble' };
  samples.sort((a, b) => b.luma - a.luma);
  const take = Math.max(1, Math.ceil(samples.length * 0.6));
  const bgR: number[] = [];
  const bgG: number[] = [];
  const bgB: number[] = [];
  for (let i = 0; i < take; i++) {
    bgR.push(samples[i].r);
    bgG.push(samples[i].g);
    bgB.push(samples[i].b);
  }
  const fillR = medianOf(bgR);
  const fillG = medianOf(bgG);
  const fillB = medianOf(bgB);

  // 框内标记文字候选：与背景色最大通道差 > 14。
  const candidate = new Uint8Array(n);
  for (let y = y0; y < y1; y++) {
    const row = y * w;
    for (let x = x0; x < x1; x++) {
      const p = (row + x) * 4;
      const diff = Math.max(
        Math.abs(rgba[p] - fillR),
        Math.abs(rgba[p + 1] - fillG),
        Math.abs(rgba[p + 2] - fillB),
      );
      if (diff > 14) candidate[row + x] = 1;
    }
  }

  // 4-连通域标记：接触选框四边的连通域整域排除（保护黑边框/线稿），其余记为待洗文字。
  const visited = new Uint8Array(n);
  const excluded = new Uint8Array(n);
  const textMask = new Uint8Array(n);
  const stack = new Int32Array(rw * rh);
  let hasText = false;
  for (let sy = y0; sy < y1; sy++) {
    const row = sy * w;
    for (let sx = x0; sx < x1; sx++) {
      const start = row + sx;
      if (!candidate[start] || visited[start]) continue;
      let head = 0;
      let tail = 0;
      stack[tail++] = start;
      visited[start] = 1;
      let touchesBorder = false;
      let compMinX = x1;
      let compMaxX = x0 - 1;
      let compMinY = y1;
      let compMaxY = y0 - 1;
      while (head < tail) {
        const idx = stack[head++];
        const y = (idx / w) | 0;
        const x = idx - y * w;
        if (x === x0 || x === x1 - 1 || y === y0 || y === y1 - 1) touchesBorder = true;
        if (x < compMinX) compMinX = x;
        if (x > compMaxX) compMaxX = x;
        if (y < compMinY) compMinY = y;
        if (y > compMaxY) compMaxY = y;
        if (x > x0) {
          const ni = idx - 1;
          if (candidate[ni] && !visited[ni]) {
            visited[ni] = 1;
            stack[tail++] = ni;
          }
        }
        if (x < x1 - 1) {
          const ni = idx + 1;
          if (candidate[ni] && !visited[ni]) {
            visited[ni] = 1;
            stack[tail++] = ni;
          }
        }
        if (y > y0) {
          const ni = idx - w;
          if (candidate[ni] && !visited[ni]) {
            visited[ni] = 1;
            stack[tail++] = ni;
          }
        }
        if (y < y1 - 1) {
          const ni = idx + w;
          if (candidate[ni] && !visited[ni]) {
            visited[ni] = 1;
            stack[tail++] = ni;
          }
        }
      }
      const compW = compMaxX - compMinX + 1;
      const compH = compMaxY - compMinY + 1;
      // 中空闭合气泡黑边框特征：包围盒近乎覆盖选框但像素占包围盒面积很低，同样排除绝不清洗。
      const sparseBubbleRing =
        compW >= rw * 0.68 &&
        compH >= rh * 0.68 &&
        tail < compW * compH * 0.35;
      if (touchesBorder || sparseBubbleRing) {
        for (let i = 0; i < tail; i++) excluded[stack[i]] = 1;
      } else {
        hasText = true;
        for (let i = 0; i < tail; i++) textMask[stack[i]] = 1;
      }
    }
  }
  if (!hasText) return { ok: false, reason: 'empty-region' };

  // 剩余文字连通域膨胀 1px（限定选框内、不覆盖触边保护区）后填成背景中位色。
  const dilated = new Uint8Array(n);
  for (let y = y0; y < y1; y++) {
    const row = y * w;
    for (let x = x0; x < x1; x++) {
      if (!textMask[row + x]) continue;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < y0 || ny >= y1) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < x0 || nx >= x1) continue;
          const ni = ny * w + nx;
          if (excluded[ni]) continue;
          dilated[ni] = 1;
        }
      }
    }
  }

  const cleaned = new Uint8ClampedArray(rgba);
  let erasedPixelCount = 0;
  for (let y = y0; y < y1; y++) {
    const row = y * w;
    for (let x = x0; x < x1; x++) {
      const idx = row + x;
      if (!dilated[idx]) continue;
      const p = idx * 4;
      cleaned[p] = fillR;
      cleaned[p + 1] = fillG;
      cleaned[p + 2] = fillB;
      erasedPixelCount++;
    }
  }
  if (erasedPixelCount === 0) return { ok: false, reason: 'empty-region' };

  // 返回整个选框内缩 band 后的安全嵌字区；小选框内缩后无有效尺寸时退回原始选框，绝不丢弃已清洗结果。
  const ix0 = x0 + band;
  const iy0 = y0 + band;
  const ix1 = x1 - band;
  const iy1 = y1 - band;
  const innerRect: InnerRectResult = ix1 > ix0 && iy1 > iy0
    ? { x: ix0, y: iy0, width: ix1 - ix0, height: iy1 - iy0, area: (ix1 - ix0) * (iy1 - iy0) }
    : { x: x0, y: y0, width: rw, height: rh, area: rw * rh };

  return {
    ok: true,
    fillColor: rgbToHex(fillR, fillG, fillB),
    cleanedPixels: cleaned,
    innerRect,
    erasedPixelCount,
  };
};

const loadHtmlImage = (src: string): Promise<HTMLImageElement> => {
  const { promise, resolve, reject } = Promise.withResolvers<HTMLImageElement>();
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('加载漫画底图失败'));
  img.src = src;
  return promise;
};

const dataUrlToBlob = (dataUrl: string): Blob => {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new Error('无效的图片数据');
  const header = dataUrl.slice(0, comma);
  const body = dataUrl.slice(comma + 1);
  const mimeMatch = /^data:([^;]+)/.exec(header);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
};

const canvasToEncodedBlob = (
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> => {
  const { promise, resolve, reject } = Promise.withResolvers<Blob>();
  if (typeof canvas.toBlob !== 'function') {
    try {
      resolve(dataUrlToBlob(canvas.toDataURL(type, quality)));
    } catch (err) {
      reject(err);
    }
    return promise;
  }
  canvas.toBlob((blob) => {
    if (blob) {
      resolve(blob);
      return;
    }
    try {
      resolve(dataUrlToBlob(canvas.toDataURL(type, quality)));
    } catch (err) {
      reject(err);
    }
  }, type, quality);
  return promise;
};

const canvasToPngBlob = (canvas: HTMLCanvasElement): Promise<Blob> =>
  canvasToEncodedBlob(canvas, 'image/png');

const readImagePixels = async (
  imageUrl: string,
): Promise<{ width: number; height: number; rgba: Uint8ClampedArray }> => {
  const loaded = await loadImageAsDataUrl(imageUrl);
  const img = await loadHtmlImage(loaded.dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = loaded.width;
  canvas.height = loaded.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('气泡清理画布初始化失败');
  ctx.drawImage(img, 0, 0, loaded.width, loaded.height);
  const imageData = ctx.getImageData(0, 0, loaded.width, loaded.height);
  return { width: loaded.width, height: loaded.height, rgba: imageData.data };
};

const createCanvasFromPixels = (
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('气泡清理输出画布初始化失败');
  const imageData = ctx.createImageData(width, height);
  imageData.data.set(pixels);
  ctx.putImageData(imageData, 0, 0);
  return canvas;
};

const buildTextPlacement = (
  innerRect: { x: number; y: number; width: number; height: number },
  viewport: { offX: number; offY: number; visW: number; visH: number },
  pageWidth: number,
  pageHeight: number,
): NonNullable<ComicBubbleCleanCanvasResult['textPlacement']> | null => {
  const nx0 = clamp01((innerRect.x - viewport.offX) / viewport.visW);
  const ny0 = clamp01((innerRect.y - viewport.offY) / viewport.visH);
  const nx1 = clamp01((innerRect.x + innerRect.width - viewport.offX) / viewport.visW);
  const ny1 = clamp01((innerRect.y + innerRect.height - viewport.offY) / viewport.visH);
  const width = nx1 - nx0;
  const height = ny1 - ny0;
  if (width <= 0 || height <= 0) return null;
  const pw = Math.max(1, Number.isFinite(pageWidth) ? pageWidth : 1);
  const ph = Math.max(1, Number.isFinite(pageHeight) ? pageHeight : 1);
  const areaW = width * pw;
  const areaH = height * ph;
  const writingMode: 'horizontal' | 'vertical' = height > width * 1.35 ? 'vertical' : 'horizontal';
  const fontSize = Math.round(clamp(Math.min(areaW, areaH) * 0.3, 14, 42));
  return {
    x: roundCoord(nx0),
    y: roundCoord(ny0),
    width: roundCoord(width),
    height: roundCoord(height),
    cx: roundCoord(nx0 + width / 2),
    cy: roundCoord(ny0 + height / 2),
    writingMode,
    fontSize,
  };
};

/**
 * 点选气泡（魔棒）：页面归一化点映射到原图种子，洗白内部并导出 PNG Blob + 页面归一化嵌字区。
 */
export const cleanComicBubbleAtPoint = async (
  imageUrl: string,
  normPoint: { x: number; y: number },
  pageWidth: number,
  pageHeight: number,
): Promise<ComicBubbleCleanCanvasResult> => {
  try {
    const { width, height, rgba } = await readImagePixels(imageUrl);
    const viewport = computePageCoverViewport(width, height, pageWidth, pageHeight);
    const seedX = viewport.offX + clamp01(normPoint.x) * viewport.visW;
    const seedY = viewport.offY + clamp01(normPoint.y) * viewport.visH;
    const safePageWidth = Math.max(1, Number.isFinite(pageWidth) ? pageWidth : 1);
    const searchRadius = Math.max(18, Math.round(18 * (viewport.visW / safePageWidth)));
    const result = cleanBubblePixelsAtSeed(rgba, width, height, seedX, seedY, { searchRadius });
    const cleanedPixels = result.cleanedPixels;
    const innerRect = result.innerRect;
    if (!result.ok || !cleanedPixels || !innerRect) {
      return { ok: false, reason: result.reason ?? 'empty-region' };
    }
    const textPlacement = buildTextPlacement(innerRect, viewport, pageWidth, pageHeight);
    if (!textPlacement) return { ok: false, reason: 'empty-region' };
    const blob = await canvasToPngBlob(createCanvasFromPixels(cleanedPixels, width, height));
    return {
      ok: true,
      blob,
      width,
      height,
      fillColor: result.fillColor,
      textPlacement,
    };
  } catch {
    return { ok: false, reason: 'load-failed' };
  }
};

/**
 * 拉框洗字：页面归一化选框映射到原图，洗净框内文字后导出 PNG Blob + 页面归一化嵌字区。
 */
export const cleanComicBubbleInRect = async (
  imageUrl: string,
  normRect: { x: number; y: number; width: number; height: number },
  pageWidth: number,
  pageHeight: number,
): Promise<ComicBubbleCleanCanvasResult> => {
  try {
    if (
      !Number.isFinite(normRect.x) || !Number.isFinite(normRect.y) ||
      !Number.isFinite(normRect.width) || !Number.isFinite(normRect.height)
    ) {
      return { ok: false, reason: 'empty-region' };
    }
    const nx0 = clamp01(normRect.x);
    const ny0 = clamp01(normRect.y);
    const nx1 = clamp01(normRect.x + normRect.width);
    const ny1 = clamp01(normRect.y + normRect.height);
    if (nx1 <= nx0 || ny1 <= ny0) return { ok: false, reason: 'empty-region' };

    const { width, height, rgba } = await readImagePixels(imageUrl);
    const viewport = computePageCoverViewport(width, height, pageWidth, pageHeight);
    const rx = clamp(Math.round(viewport.offX + nx0 * viewport.visW), 0, width - 1);
    const ry = clamp(Math.round(viewport.offY + ny0 * viewport.visH), 0, height - 1);
    const rx1 = clamp(Math.round(viewport.offX + nx1 * viewport.visW), rx + 1, width);
    const ry1 = clamp(Math.round(viewport.offY + ny1 * viewport.visH), ry + 1, height);
    const result = cleanTextPixelsInRect(rgba, width, height, {
      x: rx,
      y: ry,
      width: rx1 - rx,
      height: ry1 - ry,
    });
    const cleanedPixels = result.cleanedPixels;
    const innerRect = result.innerRect;
    if (!result.ok || !cleanedPixels || !innerRect) {
      return { ok: false, reason: result.reason ?? 'empty-region' };
    }
    const textPlacement = buildTextPlacement(innerRect, viewport, pageWidth, pageHeight);
    if (!textPlacement) return { ok: false, reason: 'empty-region' };
    const blob = await canvasToPngBlob(createCanvasFromPixels(cleanedPixels, width, height));
    return {
      ok: true,
      blob,
      width,
      height,
      fillColor: result.fillColor,
      textPlacement,
    };
  } catch {
    return { ok: false, reason: 'load-failed' };
  }
};

/** 原图像素超过该阈值时改导 JPEG（0.95）：远低于 20 MB 网关上限；常规尺寸仍用无损 PNG。 */
const LAMA_ERASE_JPEG_THRESHOLD_PIXELS = 2_500_000;
const LAMA_ERASE_JPEG_QUALITY = 0.95;

/**
 * 消除笔原料导出：原图（大尺寸自动转 JPEG，常规尺寸 PNG）+ 黑色底白色圆头粗线的同尺寸掩码 PNG。
 * 页面归一化笔迹点经 cover 视口映射到原图像素，线宽按 visW / pageWidth 等比换算。
 */
export const renderLamaEraseInputs = async (
  imageUrl: string,
  strokePoints: Array<{ x: number; y: number }>,
  brushSizePx: number,
  pageWidth: number,
  pageHeight: number,
): Promise<{ imageBlob: Blob; maskBlob: Blob; width: number; height: number }> => {
  const loaded = await loadImageAsDataUrl(imageUrl);
  const imgW = loaded.width;
  const imgH = loaded.height;
  let imageBlob: Blob;
  if (imgW * imgH > LAMA_ERASE_JPEG_THRESHOLD_PIXELS) {
    const img = await loadHtmlImage(loaded.dataUrl);
    const imageCanvas = document.createElement('canvas');
    imageCanvas.width = imgW;
    imageCanvas.height = imgH;
    const imageCtx = imageCanvas.getContext('2d');
    if (!imageCtx) throw new Error('消除笔原图画布初始化失败');
    imageCtx.fillStyle = '#ffffff';
    imageCtx.fillRect(0, 0, imgW, imgH);
    imageCtx.drawImage(img, 0, 0, imgW, imgH);
    imageBlob = await canvasToEncodedBlob(imageCanvas, 'image/jpeg', LAMA_ERASE_JPEG_QUALITY);
  } else {
    imageBlob = dataUrlToBlob(loaded.dataUrl);
  }
  const viewport = computePageCoverViewport(imgW, imgH, pageWidth, pageHeight);

  const canvas = document.createElement('canvas');
  canvas.width = imgW;
  canvas.height = imgH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('消除笔蒙版画布初始化失败');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, imgW, imgH);

  const safePageWidth = Math.max(1, Number.isFinite(pageWidth) ? pageWidth : 1);
  const brush = Math.max(1, finiteOr(brushSizePx, 1));
  const lineWidth = Math.max(1, brush * (viewport.visW / safePageWidth));
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const mapped: Array<{ x: number; y: number }> = [];
  for (const point of strokePoints) {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    mapped.push({
      x: viewport.offX + clamp01(point.x) * viewport.visW,
      y: viewport.offY + clamp01(point.y) * viewport.visH,
    });
  }
  if (mapped.length === 1) {
    // 单点轻点：按映射后笔宽半径（最小 2px）画实心白点，避免后端判定掩码无白像素而原图返回
    const radius = Math.max(2, lineWidth / 2);
    ctx.beginPath();
    ctx.arc(mapped[0].x, mapped[0].y, radius, 0, Math.PI * 2);
    ctx.fill();
  } else if (mapped.length > 1) {
    ctx.beginPath();
    ctx.moveTo(mapped[0].x, mapped[0].y);
    for (let i = 1; i < mapped.length; i++) ctx.lineTo(mapped[i].x, mapped[i].y);
    ctx.stroke();
  }

  const maskBlob = await canvasToPngBlob(canvas);
  return { imageBlob, maskBlob, width: imgW, height: imgH };
};

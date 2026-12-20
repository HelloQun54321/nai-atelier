import { createUuid } from '../id';
import type { ComicAnchor, ComicBubbleItem, ComicBubbleShape, ComicColorMode } from './comicTypes';

export interface DetectedWhiteBubble {
  /** 归一化中心 X (0..1) */
  x: number;
  /** 归一化中心 Y (0..1) */
  y: number;
  /** 归一化宽度 (0..1) */
  width: number;
  /** 归一化高度 (0..1) */
  height: number;
  /** 占整页面积比例 */
  areaRatio: number;
  /** 包围盒填充度 (0..1) */
  fillRatio: number;
  /** 外沿深色描边封闭度 (0..1)，真实气泡通常有明显黑/深色描边包围 */
  borderInkRatio: number;
  /** 综合置信度 (0..1) */
  confidence: number;
}

export interface ComicBubbleCandidate extends DetectedWhiteBubble {
  id: string;
  selected: boolean;
  text: string;
  shape: ComicBubbleShape;
  matchedAnchorId?: string;
}

export interface DetectWhiteBubblesOptions {
  colorMode?: ComicColorMode;
  whiteThreshold?: number;
  maxChroma?: number;
  minAreaRatio?: number;
  maxAreaRatio?: number;
  minBorderInkRatio?: number;
  maxCount?: number;
}

/**
 * 1D 可分离滑动窗口形态学膨胀/腐蚀（纯 JS，O(W*H) 与半径无关）：
 * - 膨胀边界外视为 0，腐蚀边界外视为 1（避免图像边缘像素被人为侵蚀）。
 */
const morph1DPass = (
  src: Uint8Array,
  dst: Uint8Array,
  width: number,
  height: number,
  radius: number,
  horizontal: boolean,
  isDilate: boolean,
): void => {
  if (horizontal) {
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let sum = 0;
      const initEnd = Math.min(width - 1, radius);
      for (let x = 0; x <= initEnd; x++) sum += src[row + x];
      for (let x = 0; x < width; x++) {
        const winLen = Math.min(width - 1, x + radius) - Math.max(0, x - radius) + 1;
        dst[row + x] = isDilate ? (sum > 0 ? 1 : 0) : (sum === winLen ? 1 : 0);
        const removeX = x - radius;
        const addX = x + radius + 1;
        if (removeX >= 0) sum -= src[row + removeX];
        if (addX < width) sum += src[row + addX];
      }
    }
    return;
  }

  for (let x = 0; x < width; x++) {
    let sum = 0;
    const initEnd = Math.min(height - 1, radius);
    for (let y = 0; y <= initEnd; y++) sum += src[y * width + x];
    for (let y = 0; y < height; y++) {
      const winLen = Math.min(height - 1, y + radius) - Math.max(0, y - radius) + 1;
      dst[y * width + x] = isDilate ? (sum > 0 ? 1 : 0) : (sum === winLen ? 1 : 0);
      const removeY = y - radius;
      const addY = y + radius + 1;
      if (removeY >= 0) sum -= src[removeY * width + x];
      if (addY < height) sum += src[addY * width + x];
    }
  }
};

/** 对二值墨线掩码执行形态学闭运算（先膨胀再腐蚀），弥合日漫常见 3~6px 断线/开口且不流失原墨线。 */
const closeBinaryMask = (
  src: Uint8Array,
  width: number,
  height: number,
  dilateRadius: number,
  erodeRadius: number,
): Uint8Array => {
  const size = width * height;
  const bufA = new Uint8Array(size);
  const bufB = new Uint8Array(size);
  morph1DPass(src, bufA, width, height, dilateRadius, true, true);
  morph1DPass(bufA, bufB, width, height, dilateRadius, false, true);
  morph1DPass(bufB, bufA, width, height, erodeRadius, true, false);
  morph1DPass(bufA, bufB, width, height, erodeRadius, false, false);
  return bufB;
};

const computeCandidateIoU = (a: DetectedWhiteBubble, b: DetectedWhiteBubble): number => {
  const ax1 = a.x - a.width / 2;
  const ay1 = a.y - a.height / 2;
  const ax2 = a.x + a.width / 2;
  const ay2 = a.y + a.height / 2;
  const bx1 = b.x - b.width / 2;
  const by1 = b.y - b.height / 2;
  const bx2 = b.x + b.width / 2;
  const by2 = b.y + b.height / 2;
  const ix1 = Math.max(ax1, bx1);
  const iy1 = Math.max(ay1, by1);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);
  const iw = Math.max(0, ix2 - ix1);
  const ih = Math.max(0, iy2 - iy1);
  const inter = iw * ih;
  if (inter <= 0) return 0;
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
};

const isBetterBubbleCandidate = (next: DetectedWhiteBubble, existing: DetectedWhiteBubble): boolean => {
  const inkDiff = next.borderInkRatio - existing.borderInkRatio;
  if (Math.abs(inkDiff) > 0.08) return inkDiff > 0;
  const confDiff = next.confidence - existing.confidence;
  if (Math.abs(confDiff) > 0.06) return confDiff > 0;
  return next.areaRatio < existing.areaRatio;
};

const deduplicateBubbleCandidates = (candidates: DetectedWhiteBubble[]): DetectedWhiteBubble[] => {
  const kept: DetectedWhiteBubble[] = [];
  for (const cand of candidates) {
    let matchedIdx = -1;
    for (let i = 0; i < kept.length; i++) {
      const other = kept[i];
      if (
        computeCandidateIoU(cand, other) > 0.45
        || Math.hypot(cand.x - other.x, cand.y - other.y) < 0.04
      ) {
        matchedIdx = i;
        break;
      }
    }
    if (matchedIdx < 0) {
      kept.push(cand);
    } else if (isBetterBubbleCandidate(cand, kept[matchedIdx])) {
      kept[matchedIdx] = cand;
    }
  }
  return kept;
};

interface BubbleScanConfig {
  width: number;
  height: number;
  minAreaRatio: number;
  maxAreaRatio: number;
  minBorderInkRatio: number;
  minFillRatio: number;
  maxBorderTouches: number;
  checkMarginLeak: boolean;
  /** 可选额外外探半径（当闭运算导致白域边界内缩时用于对齐原墨线） */
  inkProbeExtra?: number;
}

const scanWhiteBubbleComponents = (
  searchWhite: Uint8Array,
  originalWhite: Uint8Array,
  luma: Uint8Array,
  cfg: BubbleScanConfig,
): DetectedWhiteBubble[] => {
  const { width, height } = cfg;
  const totalPixels = width * height;
  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  const results: DetectedWhiteBubble[] = [];
  const maxProbe = 2 + (cfg.inkProbeExtra ?? 0);

  for (let start = 0; start < totalPixels; start++) {
    if (!searchWhite[start] || visited[start]) continue;

    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;

    let count = 0;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    let sumX = 0;
    let sumY = 0;
    let borderTouches = 0;
    let edgePixels = 0;
    let inkedEdgePixels = 0;

    while (head < tail) {
      const idx = queue[head++];
      const px = idx % width;
      const py = (idx - px) / width;

      count += 1;
      sumX += px;
      sumY += py;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      if (px === 0 || py === 0 || px === width - 1 || py === height - 1) {
        borderTouches += 1;
      }

      let isBoundary = false;
      let hasDarkNeighbor = false;

      const checkNeighbor = (nx: number, ny: number) => {
        const nIdx = ny * width + nx;
        if (searchWhite[nIdx]) {
          if (!visited[nIdx]) {
            visited[nIdx] = 1;
            queue[tail++] = nIdx;
          }
        } else {
          isBoundary = true;
          if (luma[nIdx] < 170) hasDarkNeighbor = true;
        }
      };

      if (px > 0) checkNeighbor(px - 1, py);
      if (px + 1 < width) checkNeighbor(px + 1, py);
      if (py > 0) checkNeighbor(px, py - 1);
      if (py + 1 < height) checkNeighbor(px, py + 1);

      if (isBoundary) {
        edgePixels += 1;
        // 若紧邻 1px 是抗锯齿浅灰，多外探 1~2px 核对真实原图描边墨线
        if (!hasDarkNeighbor) {
          for (let d = 2; d <= maxProbe && !hasDarkNeighbor; d++) {
            const probes: ReadonlyArray<[number, number]> = [[-d, 0], [d, 0], [0, -d], [0, d]];
            for (const [dx, dy] of probes) {
              const nx = px + dx;
              const ny = py + dy;
              if (nx >= 0 && nx < width && ny >= 0 && ny < height && luma[ny * width + nx] < 160) {
                hasDarkNeighbor = true;
                break;
              }
            }
          }
        }
        if (hasDarkNeighbor) inkedEdgePixels += 1;
      }
    }

    if (cfg.checkMarginLeak && borderTouches > 0) continue;
    if (!cfg.checkMarginLeak && borderTouches > cfg.maxBorderTouches) continue;
    const areaRatio = count / totalPixels;
    if (areaRatio < cfg.minAreaRatio || areaRatio > cfg.maxAreaRatio) continue;

    const boxW = maxX - minX + 1;
    const boxH = maxY - minY + 1;
    const aspect = boxW / Math.max(1, boxH);
    if (aspect < 0.22 || aspect > 4.5) continue;

    const fillRatio = count / Math.max(1, boxW * boxH);
    if (fillRatio < cfg.minFillRatio) continue;

    const borderInkRatio = edgePixels > 0 ? inkedEdgePixels / edgePixels : 0;
    if (borderInkRatio < cfg.minBorderInkRatio) continue;

    const cxPx = Math.round(sumX / count);
    const cyPx = Math.round(sumY / count);
    let centerWhite = false;
    for (let dy = -2; dy <= 2 && !centerWhite; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = Math.min(width - 1, Math.max(0, cxPx + dx));
        const ny = Math.min(height - 1, Math.max(0, cyPx + dy));
        if (originalWhite[ny * width + nx]) { centerWhite = true; break; }
      }
    }
    if (!centerWhite) continue;

    const confidence = Math.min(
      1,
      Number((borderInkRatio * 0.6 + Math.min(1, fillRatio / 0.75) * 0.4).toFixed(3)),
    );

    results.push({
      x: Number(((minX + boxW / 2) / width).toFixed(4)),
      y: Number(((minY + boxH / 2) / height).toFixed(4)),
      width: Number((boxW / width).toFixed(4)),
      height: Number((boxH / height).toFixed(4)),
      areaRatio: Number(areaRatio.toFixed(4)),
      fillRatio: Number(fillRatio.toFixed(3)),
      borderInkRatio: Number(borderInkRatio.toFixed(3)),
      confidence,
    });
  }

  return results;
};

/**
 * 纯本地气泡连通域检测（彩漫/黑白网点漫自适应，支持封闭气泡与日漫开口/断线气泡）：
 * - 第一轮按原始白域 4 邻域连通检测经典封闭气泡；
 * - 第二轮对深色墨线执行形态学闭运算（弥合 3~6px 常见断线/开口）后再搜索，
 *   并严格回查原始墨线封闭度、中心 5x5 白度与零页边泄漏，避免误检背景留白；
 * - 按 IoU / 中心距去重并保持日漫从上到下、从右到左阅读顺序。
 */
export const detectWhiteBubblesFromPixels = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: DetectWhiteBubblesOptions = {},
): DetectedWhiteBubble[] => {
  if (width < 16 || height < 16 || data.length < width * height * 4) return [];

  const isMono = options.colorMode === 'monochrome';
  const whiteThreshold = options.whiteThreshold ?? (isMono ? 234 : 218);
  const maxChroma = options.maxChroma ?? (isMono ? 18 : 34);
  const minAreaRatio = options.minAreaRatio ?? 0.0035;
  const maxAreaRatio = options.maxAreaRatio ?? 0.22;
  const minBorderInkRatio = options.minBorderInkRatio ?? (isMono ? 0.30 : 0.16);
  const maxCount = options.maxCount ?? 24;

  const totalPixels = width * height;
  const isWhite = new Uint8Array(totalPixels);
  const isInk = new Uint8Array(totalPixels);
  const luma = new Uint8Array(totalPixels);

  for (let i = 0; i < totalPixels; i++) {
    const o = i * 4;
    const a = data[o + 3];
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const y = (r * 77 + g * 150 + b * 29) >> 8;
    luma[i] = y;
    if (a < 200) continue;
    if (y < 160) isInk[i] = 1;
    const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
    const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
    if (minC >= whiteThreshold && maxC - minC <= maxChroma) {
      isWhite[i] = 1;
    }
  }

  // 第一轮：原始封闭气泡检测（保持原有精度 100% 不变）
  const maxBorderTouches = Math.max(8, Math.round(Math.min(width, height) * 0.08));
  const closedResults = scanWhiteBubbleComponents(isWhite, isWhite, luma, {
    width,
    height,
    minAreaRatio,
    maxAreaRatio,
    minBorderInkRatio,
    minFillRatio: 0.36,
    maxBorderTouches,
    checkMarginLeak: false,
  });

  // 第二轮：深色墨线形态学闭运算（r=3 等宽闭运算弥合 <=6px 断线且不增粗墨线、不收缩包围盒）
  const closedInk = closeBinaryMask(isInk, width, height, 3, 3);
  const bridgedWhite = new Uint8Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    if (isWhite[i] && !closedInk[i]) bridgedWhite[i] = 1;
  }

  const openMinBorderInk = Math.max(minBorderInkRatio, isMono ? 0.42 : 0.28);
  const openResults = scanWhiteBubbleComponents(bridgedWhite, isWhite, luma, {
    width,
    height,
    minAreaRatio,
    maxAreaRatio,
    minBorderInkRatio: openMinBorderInk,
    minFillRatio: 0.42,
    maxBorderTouches: 0,
    checkMarginLeak: true,
    inkProbeExtra: 0,
  });

  const merged = deduplicateBubbleCandidates([...closedResults, ...openResults]);
  return merged
    .sort((a, b) => (Math.abs(a.y - b.y) > 0.08 ? a.y - b.y : b.x - a.x))
    .slice(0, maxCount);
};

const loadImage = (url: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('加载成图失败，无法识别气泡'));
  img.src = url;
});

export const detectWhiteBubblesFromImageUrl = async (
  imageUrl: string,
  options?: DetectWhiteBubblesOptions,
): Promise<DetectedWhiteBubble[]> => {
  const img = await loadImage(imageUrl);
  const maxSide = 560;
  const scale = Math.min(1, maxSide / Math.max(1, img.naturalWidth, img.naturalHeight));
  const w = Math.max(32, Math.round(img.naturalWidth * scale));
  const h = Math.max(32, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画布初始化失败');
  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  return detectWhiteBubblesFromPixels(imageData.data, w, h, options);
};

/**
 * 构建可视化校对候选列表：
 * - 先在画布上以候选框展示，默认只勾选命中剧本锚点（或无锚点时高置信度）的气泡；
 * - 用户逐个勾选、改台词并确认后才真正写入画布，彻底避免误检乱塞占位字。
 */
export const prepareBubbleCandidates = (
  detected: DetectedWhiteBubble[],
  bubbleAnchors: ComicAnchor[],
  existingBubbles: ComicBubbleItem[],
): ComicBubbleCandidate[] => {
  const activeAnchors = bubbleAnchors.filter(a => a.enabled && a.kind === 'bubble');
  const pairs: Array<{ dIdx: number; aIdx: number; dist: number }> = [];
  detected.forEach((d, dIdx) => {
    activeAnchors.forEach((a, aIdx) => {
      const dist = Math.hypot(d.x - a.x, d.y - a.y);
      if (dist <= 0.28) pairs.push({ dIdx, aIdx, dist });
    });
  });
  pairs.sort((a, b) => a.dist - b.dist);

  const usedDetected = new Set<number>();
  const usedAnchors = new Set<number>();
  const anchorForDetected = new Map<number, ComicAnchor>();
  for (const pair of pairs) {
    if (usedDetected.has(pair.dIdx) || usedAnchors.has(pair.aIdx)) continue;
    usedDetected.add(pair.dIdx);
    usedAnchors.add(pair.aIdx);
    anchorForDetected.set(pair.dIdx, activeAnchors[pair.aIdx]);
  }

  const isDuplicateAt = (x: number, y: number) => existingBubbles.some(b => Math.hypot(b.x - x, b.y - y) < 0.035);
  const hasScriptAnchors = activeAnchors.length > 0;
  const candidates: ComicBubbleCandidate[] = [];

  detected.forEach((region, dIdx) => {
    if (isDuplicateAt(region.x, region.y)) return;
    const matched = anchorForDetected.get(dIdx);
    candidates.push({
      ...region,
      id: createUuid(),
      selected: matched ? true : (!hasScriptAnchors && region.confidence >= 0.62),
      text: matched?.bubbleText?.trim() || '',
      shape: matched?.bubbleShape || 'oval',
      matchedAnchorId: matched?.id,
    });
  });

  // 未检测到对应白泡但写了台词的锚点，也作为候选供用户勾选补位
  activeAnchors.forEach((anchor, aIdx) => {
    if (usedAnchors.has(aIdx) || !anchor.bubbleText?.trim()) return;
    if (isDuplicateAt(anchor.x, anchor.y)) return;
    candidates.push({
      id: createUuid(),
      x: anchor.x,
      y: anchor.y,
      width: 0.18,
      height: 0.11,
      areaRatio: 0.02,
      fillRatio: 0.78,
      borderInkRatio: 0.5,
      confidence: 0.75,
      selected: true,
      text: anchor.bubbleText.trim(),
      shape: anchor.bubbleShape || 'oval',
      matchedAnchorId: anchor.id,
    });
  });

  return candidates;
};

/** 将用户校对勾选后的候选气泡正式转为透明无框可编辑文字层。 */
export const commitBubbleCandidates = (
  candidates: ComicBubbleCandidate[],
  options: { writingMode?: 'horizontal' | 'vertical'; pageHeight?: number } = {},
): ComicBubbleItem[] => {
  const writingMode = options.writingMode || 'vertical';
  const pageHeight = options.pageHeight || 1216;
  return candidates
    .filter(c => c.selected)
    .map(region => {
      const approxBubblePx = Math.min(region.width * pageHeight, region.height * pageHeight);
      const fontSize = Math.max(15, Math.min(28, Math.round(approxBubblePx * 0.17)));
      return {
        id: createUuid(),
        shape: region.shape || 'oval',
        x: region.x,
        y: region.y,
        width: Math.max(0.08, Number((region.width * 0.84).toFixed(3))),
        height: Math.max(0.06, Number((region.height * 0.84).toFixed(3))),
        hasTail: false,
        tailX: Math.min(0.95, region.x + 0.05),
        tailY: Math.min(0.95, region.y + 0.08),
        text: region.text.trim() || '输入台词…',
        writingMode,
        fontFamily: 'comic-sans',
        fontSize,
        textColor: '#111827',
        fillColor: 'transparent',
        strokeColor: '#111827',
        strokeWidth: 0,
        rotation: 0,
      };
    });
};

/** 兼容直接生成调用：沿用新候选筛选算法。 */
export const buildEmbeddedBubbleTextItems = (
  detected: DetectedWhiteBubble[],
  bubbleAnchors: ComicAnchor[],
  existingBubbles: ComicBubbleItem[],
  options: { writingMode?: 'horizontal' | 'vertical'; pageHeight?: number } = {},
): { items: ComicBubbleItem[]; matchedCount: number; detectedCount: number } => {
  const candidates = prepareBubbleCandidates(detected, bubbleAnchors, existingBubbles);
  const items = commitBubbleCandidates(candidates, options);
  const matchedCount = candidates.filter(c => Boolean(c.matchedAnchorId)).length;
  return { items, matchedCount, detectedCount: detected.length };
};

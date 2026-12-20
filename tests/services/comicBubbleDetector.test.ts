import { describe, expect, it } from 'vitest';
import {
  commitBubbleCandidates,
  detectWhiteBubblesFromPixels,
  prepareBubbleCandidates,
} from '../../services/comic/comicBubbleDetector';
import type { ComicAnchor } from '../../services/comic/comicTypes';

type RGBA = [number, number, number, number];

const createBuffer = (width: number, height: number, fill: RGBA = [255, 255, 255, 255]) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    data[o] = fill[0];
    data[o + 1] = fill[1];
    data[o + 2] = fill[2];
    data[o + 3] = fill[3];
  }
  return data;
};

const setPixel = (data: Uint8ClampedArray, width: number, height: number, x: number, y: number, color: RGBA) => {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= width || iy >= height) return;
  const o = (iy * width + ix) * 4;
  data[o] = color[0];
  data[o + 1] = color[1];
  data[o + 2] = color[2];
  data[o + 3] = color[3];
};

const drawFilledRect = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: RGBA,
) => {
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(height - 1, Math.ceil(y1)); y++) {
    for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(width - 1, Math.ceil(x1)); x++) {
      setPixel(data, width, height, x, y, color);
    }
  }
};

/**
 * 在像素缓冲中绘制椭圆气泡（支持指定开口角度区间模拟日漫断线/开口气泡）。
 */
const drawEllipseBubble = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  options: {
    fill?: RGBA;
    stroke?: RGBA;
    strokeWidth?: number;
    gaps?: Array<[number, number]>; // 弧度区间 [start, end]
  } = {},
) => {
  const fill = options.fill ?? [255, 255, 255, 255];
  const stroke = options.stroke ?? [15, 15, 15, 255];
  const strokeWidth = options.strokeWidth ?? 3;
  const gaps = options.gaps ?? [];

  for (let y = Math.floor(cy - ry - strokeWidth); y <= Math.ceil(cy + ry + strokeWidth); y++) {
    for (let x = Math.floor(cx - rx - strokeWidth); x <= Math.ceil(cx + rx + strokeWidth); x++) {
      const dx = x - cx;
      const dy = y - cy;
      const norm = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
      if (norm <= 1) {
        setPixel(data, width, height, x, y, fill);
      }
      const outer = (dx * dx) / ((rx + strokeWidth) * (rx + strokeWidth))
        + (dy * dy) / ((ry + strokeWidth) * (ry + strokeWidth));
      if (norm >= 0.92 && outer <= 1) {
        let angle = Math.atan2(dy, dx);
        if (angle < 0) angle += Math.PI * 2;
        const inGap = gaps.some(([start, end]) => angle >= start && angle <= end);
        if (!inGap) {
          setPixel(data, width, height, x, y, stroke);
        }
      }
    }
  }
};

/**
 * 绘制带精确像素宽度开口的矩形气泡（便于精确验证 4~6px 断线弥合与 >6px 拒绝泄漏）。
 */
const drawRectBubbleWithGaps = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  options: {
    strokeWidth?: number;
    topGap?: [number, number];
    bottomGap?: [number, number];
    stroke?: RGBA;
    fill?: RGBA;
  } = {},
) => {
  const sw = options.strokeWidth ?? 2;
  const stroke = options.stroke ?? [10, 10, 10, 255];
  const fill = options.fill ?? [255, 255, 255, 255];

  drawFilledRect(data, width, height, x0, y0, x1, y1, fill);
  for (let x = x0; x <= x1; x++) {
    const skipTop = options.topGap && x >= options.topGap[0] && x <= options.topGap[1];
    const skipBot = options.bottomGap && x >= options.bottomGap[0] && x <= options.bottomGap[1];
    for (let t = 0; t < sw; t++) {
      if (!skipTop) setPixel(data, width, height, x, y0 + t, stroke);
      if (!skipBot) setPixel(data, width, height, x, y1 - t, stroke);
    }
  }
  for (let y = y0; y <= y1; y++) {
    for (let t = 0; t < sw; t++) {
      setPixel(data, width, height, x0 + t, y, stroke);
      setPixel(data, width, height, x1 - t, y, stroke);
    }
  }
};

describe('comicBubbleDetector 封闭与开口/断线气泡检测', () => {
  it('能准确识别经典封闭椭圆气泡，并按日漫阅读顺序（从上到下、从右到左）排列', () => {
    const w = 320;
    const h = 320;
    const data = createBuffer(w, h, [70, 80, 95, 255]);
    // 顶部两个气泡（右先左后）
    drawEllipseBubble(data, w, h, 85, 80, 42, 28);
    drawEllipseBubble(data, w, h, 235, 80, 42, 28);
    // 底部一个气泡
    drawEllipseBubble(data, w, h, 160, 225, 48, 30);

    const detected = detectWhiteBubblesFromPixels(data, w, h, { colorMode: 'monochrome' });
    expect(detected).toHaveLength(3);
    // 阅读顺序：右上 -> 左上 -> 底部
    expect(detected[0].x).toBeGreaterThan(0.6);
    expect(detected[0].y).toBeLessThan(0.4);
    expect(detected[1].x).toBeLessThan(0.4);
    expect(detected[1].y).toBeLessThan(0.4);
    expect(detected[2].y).toBeGreaterThan(0.6);
    expect(detected[0].borderInkRatio).toBeGreaterThan(0.8);
    expect(detected[0].confidence).toBeGreaterThan(0.75);
  });

  it('能识别白底上带 1~2 处断线开口（4~6px）的日漫开口气泡且不重复检出', () => {
    const w = 320;
    const h = 320;
    // 周围全白底：无闭运算时 BFS 会直接泄漏到页边距失败
    const data = createBuffer(w, h, [255, 255, 255, 255]);

    // 单开口气泡（顶边 5px 断线）
    drawRectBubbleWithGaps(data, w, h, 40, 50, 130, 120, {
      strokeWidth: 2,
      topGap: [82, 86], // 5px 开口
    });

    // 双开口气泡（顶边 4px + 底边 6px 断线）
    drawRectBubbleWithGaps(data, w, h, 185, 165, 280, 245, {
      strokeWidth: 2,
      topGap: [228, 231], // 4px 开口
      bottomGap: [228, 233], // 6px 开口
    });

    const detected = detectWhiteBubblesFromPixels(data, w, h, { colorMode: 'monochrome' });
    expect(detected).toHaveLength(2);
    // 去重后右上/左上先于右下
    expect(detected[0].x).toBeCloseTo(85 / w, 1);
    expect(detected[0].y).toBeCloseTo(85 / h, 1);
    expect(detected[1].x).toBeCloseTo(232.5 / w, 1);
    expect(detected[1].y).toBeCloseTo(205 / h, 1);
    for (const item of detected) {
      expect(item.borderInkRatio).toBeGreaterThan(0.7);
      expect(item.width).toBeGreaterThan(0.24);
      expect(item.width).toBeLessThan(0.35);
    }
  });

  it('纯白背景页边距、大开口留白与稀疏虚线框不会误检为气泡', () => {
    const w = 320;
    const h = 320;
    const data = createBuffer(w, h, [255, 255, 255, 255]);

    // 1. 仅两条平行黑线（左右完全敞开）
    drawFilledRect(data, w, h, 20, 40, 130, 42, [0, 0, 0, 255]);
    drawFilledRect(data, w, h, 20, 110, 130, 112, [0, 0, 0, 255]);

    // 2. 开口过宽的非气泡 U 形留白（20px 开口超出断线弥合半径）
    drawRectBubbleWithGaps(data, w, h, 180, 40, 270, 110, {
      strokeWidth: 2,
      topGap: [215, 235],
    });

    // 3. 稀疏虚线框（原图墨线封闭度极低，闭运算后仍应被原墨线校验拒绝）
    for (let x = 40; x <= 140; x += 6) {
      setPixel(data, w, h, x, 190, [0, 0, 0, 255]);
      setPixel(data, w, h, x, 260, [0, 0, 0, 255]);
    }
    for (let y = 190; y <= 260; y += 6) {
      setPixel(data, w, h, 40, y, [0, 0, 0, 255]);
      setPixel(data, w, h, 140, y, [0, 0, 0, 255]);
    }

    const detectedMono = detectWhiteBubblesFromPixels(data, w, h, { colorMode: 'monochrome' });
    const detectedColor = detectWhiteBubblesFromPixels(data, w, h, { colorMode: 'color' });
    expect(detectedMono).toHaveLength(0);
    expect(detectedColor).toHaveLength(0);
  });

  it('区分彩漫与黑白漫阈值：暖白气泡在彩漫模式检出，在黑白漫严格阈值下被过滤', () => {
    const w = 240;
    const h = 240;
    const data = createBuffer(w, h, [65, 72, 90, 255]);
    // 暖米白气泡（minC=220, chroma=24）：低于黑白阈值 234/18，但满足彩漫阈值 218/34
    drawEllipseBubble(data, w, h, 120, 120, 45, 32, {
      fill: [244, 236, 220, 255],
      stroke: [30, 25, 20, 255],
      strokeWidth: 3,
    });

    const mono = detectWhiteBubblesFromPixels(data, w, h, { colorMode: 'monochrome' });
    const color = detectWhiteBubblesFromPixels(data, w, h, { colorMode: 'color' });
    expect(mono).toHaveLength(0);
    expect(color).toHaveLength(1);
    expect(color[0].x).toBeCloseTo(0.5, 1);
    expect(color[0].y).toBeCloseTo(0.5, 1);
  });

  it('贴边页框留白在开口检测中严格剔除', () => {
    const w = 240;
    const h = 240;
    const data = createBuffer(w, h, [255, 255, 255, 255]);
    // 仅在左上角画一条直角分隔线，留白贴着页面上/左边缘
    drawFilledRect(data, w, h, 0, 80, 90, 82, [0, 0, 0, 255]);
    drawFilledRect(data, w, h, 90, 0, 92, 82, [0, 0, 0, 255]);

    const detected = detectWhiteBubblesFromPixels(data, w, h, { colorMode: 'monochrome' });
    expect(detected).toHaveLength(0);
  });

  it('保持 prepareBubbleCandidates 与 commitBubbleCandidates 契约兼容', () => {
    const w = 240;
    const h = 240;
    const data = createBuffer(w, h, [80, 80, 80, 255]);
    drawEllipseBubble(data, w, h, 120, 120, 44, 30);

    const detected = detectWhiteBubblesFromPixels(data, w, h, { colorMode: 'monochrome' });
    const anchors: ComicAnchor[] = [
      {
        id: 'anchor-1',
        kind: 'bubble',
        label: '台词',
        prompt: '',
        negativePrompt: '',
        x: 0.5,
        y: 0.5,
        enabled: true,
        bubbleText: '你好！',
        bubbleShape: 'oval',
      },
    ];
    const candidates = prepareBubbleCandidates(detected, anchors, []);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].selected).toBe(true);
    expect(candidates[0].matchedAnchorId).toBe('anchor-1');
    const items = commitBubbleCandidates(candidates, { writingMode: 'vertical', pageHeight: 1216 });
    expect(items).toHaveLength(1);
    expect(items[0].text).toBe('你好！');
  });
});

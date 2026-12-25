import { describe, expect, it } from 'vitest';
import {
  cleanBubblePixelsAtSeed,
  cleanTextPixelsInRect,
  computeLargestInnerRectangle,
} from '../../services/comic/comicBubbleCleaner';

type Rgb = readonly [number, number, number];
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

const createCanvas = (width: number, height: number, fill: Rgb = WHITE): Uint8ClampedArray => {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = fill[0];
    rgba[i * 4 + 1] = fill[1];
    rgba[i * 4 + 2] = fill[2];
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
};

const fillRect = (
  rgba: Uint8ClampedArray,
  width: number,
  x0: number,
  y0: number,
  w: number,
  h: number,
  color: Rgb,
): void => {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const p = (y * width + x) * 4;
      rgba[p] = color[0];
      rgba[p + 1] = color[1];
      rgba[p + 2] = color[2];
      rgba[p + 3] = 255;
    }
  }
};

const pixelAt = (rgba: Uint8ClampedArray, width: number, x: number, y: number): number[] => {
  const p = (y * width + x) * 4;
  return [rgba[p], rgba[p + 1], rgba[p + 2], rgba[p + 3]];
};

/** 240×240 白底 + 3px 黑框矩形气泡（内部 114×114，占比 22.6% 低于默认 24% 上限）。 */
const drawClosedBubble = (): { rgba: Uint8ClampedArray; width: number; height: number } => {
  const width = 240;
  const height = 240;
  const rgba = createCanvas(width, height);
  fillRect(rgba, width, 40, 40, 120, 3, BLACK);
  fillRect(rgba, width, 40, 157, 120, 3, BLACK);
  fillRect(rgba, width, 40, 40, 3, 120, BLACK);
  fillRect(rgba, width, 157, 40, 3, 120, BLACK);
  return { rgba, width, height };
};

const expectBlackFrameIntact = (
  original: Uint8ClampedArray,
  cleaned: Uint8ClampedArray,
  width: number,
): void => {
  const framePixels: Array<[number, number]> = [];
  for (let x = 40; x < 160; x++) {
    for (let y = 40; y < 43; y++) framePixels.push([x, y]);
    for (let y = 157; y < 160; y++) framePixels.push([x, y]);
  }
  for (let y = 40; y < 160; y++) {
    for (let x = 40; x < 43; x++) framePixels.push([x, y]);
    for (let x = 157; x < 160; x++) framePixels.push([x, y]);
  }
  for (const [x, y] of framePixels) {
    expect(pixelAt(cleaned, width, x, y), `frame (${x},${y})`).toEqual(pixelAt(original, width, x, y));
  }
};

describe('computeLargestInnerRectangle', () => {
  it('返回标准矩形蒙版的最大内接矩形', () => {
    const width = 10;
    const height = 6;
    const mask = new Uint8Array(width * height).fill(1);
    expect(computeLargestInnerRectangle(mask, width, height)).toEqual({
      x: 0,
      y: 0,
      width: 10,
      height: 6,
      area: 60,
    });
  });

  it('L 形蒙版同面积时优先中心更靠近质心的矩形', () => {
    // 6×4 画布：左竖条 3×4 与底横条 6×2 面积同为 12；底横条中心更靠近 L 形质心。
    const width = 6;
    const height = 4;
    const mask = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (x < 3 || y >= 2) mask[y * width + x] = 1;
      }
    }
    expect(computeLargestInnerRectangle(mask, width, height)).toEqual({
      x: 0,
      y: 2,
      width: 6,
      height: 2,
      area: 12,
    });
  });

  it('空蒙版或非法尺寸返回 null', () => {
    expect(computeLargestInnerRectangle(new Uint8Array(12), 4, 3)).toBeNull();
    expect(computeLargestInnerRectangle(new Uint8Array(4), 0, 4)).toBeNull();
    expect(computeLargestInnerRectangle(new Uint8Array(4), Number.NaN, 4)).toBeNull();
  });
});

describe('cleanBubblePixelsAtSeed', () => {
  it('点击白底洗白气泡内暗字，黑框 0 损伤并返回合理 innerRect', () => {
    const { rgba, width, height } = drawClosedBubble();
    fillRect(rgba, width, 90, 90, 12, 12, BLACK);
    const original = new Uint8ClampedArray(rgba);

    const result = cleanBubblePixelsAtSeed(rgba, width, height, 50, 50);

    expect(result.ok).toBe(true);
    expect(result.reason).toBeUndefined();
    expect(result.cleanedPixels).toBeInstanceOf(Uint8ClampedArray);
    expect(result.cleanedPixels!.length).toBe(rgba.length);
    expect(result.fillColor).toBe('#ffffff');
    expect(result.erasedPixelCount).toBeGreaterThan(0);
    // 暗字中心被洗白
    expect(pixelAt(result.cleanedPixels!, width, 96, 96)).toEqual([255, 255, 255, 255]);
    // 黑框像素完全不变
    expectBlackFrameIntact(original, result.cleanedPixels!, width);
    // innerRect 落在气泡内部安全区
    const rect = result.innerRect!;
    expect(rect).toBeTruthy();
    expect(rect.x).toBeGreaterThanOrEqual(43);
    expect(rect.y).toBeGreaterThanOrEqual(43);
    expect(rect.x + rect.width).toBeLessThanOrEqual(157);
    expect(rect.y + rect.height).toBeLessThanOrEqual(157);
    expect(rect.width).toBeGreaterThan(50);
    expect(rect.height).toBeGreaterThan(50);
    expect(rect.area).toBe(rect.width * rect.height);
  });

  it('点击暗字笔画上时在 18px 内螺旋寻种并成功洗白', () => {
    const { rgba, width, height } = drawClosedBubble();
    fillRect(rgba, width, 90, 90, 12, 12, BLACK);
    const original = new Uint8ClampedArray(rgba);

    // 种子落在 12×12 暗字块中心，最近白底距离 6px < 18px
    const result = cleanBubblePixelsAtSeed(rgba, width, height, 96, 96);

    expect(result.ok).toBe(true);
    expect(pixelAt(result.cleanedPixels!, width, 96, 96)).toEqual([255, 255, 255, 255]);
    expectBlackFrameIntact(original, result.cleanedPixels!, width);
    expect(result.innerRect!.area).toBeGreaterThan(0);
  });

  it('闭合字腔（圆圈字内白洞）一并洗白', () => {
    const { rgba, width, height } = drawClosedBubble();
    // 黑色圆环：中心 (100,100)，外半径 14、内半径 10，环内为白色字腔
    for (let y = 80; y <= 120; y++) {
      for (let x = 80; x <= 120; x++) {
        const dist = Math.hypot(x - 100, y - 100);
        if (dist <= 14 && dist >= 10) {
          const p = (y * width + x) * 4;
          rgba[p] = 0;
          rgba[p + 1] = 0;
          rgba[p + 2] = 0;
        }
      }
    }
    const original = new Uint8ClampedArray(rgba);

    const result = cleanBubblePixelsAtSeed(rgba, width, height, 50, 50);

    expect(result.ok).toBe(true);
    // 圆环顶部笔画（100,86）与字腔中心（100,100）都被洗白
    expect(pixelAt(result.cleanedPixels!, width, 100, 86)).toEqual([255, 255, 255, 255]);
    expect(pixelAt(result.cleanedPixels!, width, 100, 100)).toEqual([255, 255, 255, 255]);
    expectBlackFrameIntact(original, result.cleanedPixels!, width);
  });

  it('全白画布与开口气泡返回 bubble-open，防止误洗整图', () => {
    const blank = createCanvas(240, 240);
    expect(cleanBubblePixelsAtSeed(blank, 240, 240, 120, 120)).toEqual({
      ok: false,
      reason: 'bubble-open',
    });

    const width = 240;
    const height = 240;
    const open = createCanvas(width, height);
    fillRect(open, width, 40, 40, 120, 3, BLACK);
    fillRect(open, width, 40, 157, 120, 3, BLACK);
    fillRect(open, width, 40, 40, 3, 120, BLACK);
    // 右边框只画上半段，留下开口让内部白底连通到画布外
    fillRect(open, width, 157, 40, 3, 60, BLACK);
    expect(cleanBubblePixelsAtSeed(open, width, height, 50, 50)).toEqual({
      ok: false,
      reason: 'bubble-open',
    });
  });

  it('点击纯黑区域返回 no-bubble', () => {
    const black = createCanvas(240, 240, BLACK);
    expect(cleanBubblePixelsAtSeed(black, 240, 240, 120, 120)).toEqual({
      ok: false,
      reason: 'no-bubble',
    });
  });
});

describe('cleanTextPixelsInRect', () => {
  it('洗掉框内孤立文字，保留接触选框边缘的黑线稿，并返回内缩安全区', () => {
    const width = 200;
    const height = 200;
    const rgba = createCanvas(width, height);
    // 框内孤立暗字
    fillRect(rgba, width, 90, 90, 10, 10, BLACK);
    // 接触选框左边缘的黑线稿（气泡边）
    fillRect(rgba, width, 60, 60, 3, 80, BLACK);
    const original = new Uint8ClampedArray(rgba);

    const result = cleanTextPixelsInRect(rgba, width, height, { x: 60, y: 60, width: 80, height: 80 });

    expect(result.ok).toBe(true);
    expect(result.fillColor).toBe('#ffffff');
    expect(result.erasedPixelCount).toBeGreaterThan(0);
    // 孤立文字中心被洗白
    expect(pixelAt(result.cleanedPixels!, width, 95, 95)).toEqual([255, 255, 255, 255]);
    // 接触选框边缘的线稿保持原样
    expect(pixelAt(result.cleanedPixels!, width, 61, 100)).toEqual(pixelAt(original, width, 61, 100));
    expect(pixelAt(result.cleanedPixels!, width, 61, 100)).toEqual([0, 0, 0, 255]);
    expect(result.innerRect).toEqual({ x: 64, y: 64, width: 72, height: 72, area: 5184 });
  });

  it('纯白空框返回 empty-region', () => {
    const rgba = createCanvas(200, 200);
    expect(cleanTextPixelsInRect(rgba, 200, 200, { x: 60, y: 60, width: 80, height: 80 })).toEqual({
      ok: false,
      reason: 'empty-region',
    });
  });
});

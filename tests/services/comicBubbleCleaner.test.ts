// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanBubblePixelsAtSeed,
  cleanTextPixelsInRect,
  computeLargestInnerRectangle,
  detectComicEmptyBubbleAtPoint,
  cleanComicBubbleAtPoint,
  renderLamaEraseInputs,
} from '../../services/comic/comicBubbleCleaner';
import { loadImageAsDataUrl } from '../../services/comic/comicInpaintEngine';
import type * as ComicInpaintEngineModule from '../../services/comic/comicInpaintEngine';

vi.mock('../../services/comic/comicInpaintEngine', async importOriginal => {
  const actual = await importOriginal<typeof ComicInpaintEngineModule>();
  return {
    ...actual,
    loadImageAsDataUrl: vi.fn(async () => ({
      dataUrl: 'data:image/png;base64,AQID',
      width: 200,
      height: 200,
    })),
  };
});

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

type FakeLineCap = 'butt' | 'round' | 'square';
type FakeLineJoin = 'miter' | 'round' | 'bevel';

interface FakeRasterContext {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineCap: FakeLineCap;
  lineJoin: FakeLineJoin;
  pixels: Uint8Array;
  arcCalls: Array<{ x: number; y: number; r: number }>;
  strokeCalls: Array<{
    points: Array<{ x: number; y: number }>;
    lineWidth: number;
    lineCap: FakeLineCap;
    lineJoin: FakeLineJoin;
    strokeStyle: string;
  }>;
  fillRect: (x: number, y: number, w: number, h: number) => void;
  beginPath: () => void;
  moveTo: (x: number, y: number) => void;
  lineTo: (x: number, y: number) => void;
  arc: (x: number, y: number, r: number, startAngle: number, endAngle: number) => void;
  fill: () => void;
  stroke: () => void;
  getPixel: (x: number, y: number) => boolean;
}

const isWhitePaint = (color: string): boolean => color.toLowerCase() === '#ffffff';

/** 最小 2D 光栅替身：只追踪白色掩码绘制，验证 renderLamaEraseInputs 的真实落点。 */
const createFakeRasterContext = (canvas: HTMLCanvasElement): FakeRasterContext => {
  const width = canvas.width;
  const height = canvas.height;
  const pixels = new Uint8Array(width * height);
  let pathPoints: Array<{ x: number; y: number }> = [];
  let pendingArc: { x: number; y: number; r: number } | null = null;

  const paint = (x: number, y: number): void => {
    if (x >= 0 && x < width && y >= 0 && y < height) pixels[y * width + x] = 1;
  };

  const paintDisk = (cx: number, cy: number, radius: number): void => {
    for (let y = Math.max(0, Math.floor(cy - radius - 1)); y <= Math.min(height - 1, Math.ceil(cy + radius + 1)); y++) {
      for (let x = Math.max(0, Math.floor(cx - radius - 1)); x <= Math.min(width - 1, Math.ceil(cx + radius + 1)); x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (dx * dx + dy * dy <= radius * radius) paint(x, y);
      }
    }
  };

  const paintSegment = (ax: number, ay: number, bx: number, by: number, radius: number): void => {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - radius - 1)); y <= Math.min(height - 1, Math.ceil(Math.max(ay, by) + radius + 1)); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - radius - 1)); x <= Math.min(width - 1, Math.ceil(Math.max(ax, bx) + radius + 1)); x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
        const cx = ax + t * dx;
        const cy = ay + t * dy;
        if ((px - cx) * (px - cx) + (py - cy) * (py - cy) <= radius * radius) paint(x, y);
      }
    }
  };

  const ctx: FakeRasterContext = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    pixels,
    arcCalls: [],
    strokeCalls: [],
    fillRect(x, y, w, h) {
      if (!isWhitePaint(this.fillStyle)) return;
      const x1 = Math.min(width, Math.ceil(x + w));
      const y1 = Math.min(height, Math.ceil(y + h));
      for (let py = Math.max(0, Math.floor(y)); py < y1; py++) {
        for (let px = Math.max(0, Math.floor(x)); px < x1; px++) paint(px, py);
      }
    },
    beginPath() {
      pathPoints = [];
      pendingArc = null;
    },
    moveTo(x, y) {
      pathPoints.push({ x, y });
    },
    lineTo(x, y) {
      pathPoints.push({ x, y });
    },
    arc(x, y, r) {
      pendingArc = { x, y, r };
      this.arcCalls.push({ x, y, r });
    },
    fill() {
      if (!pendingArc || !isWhitePaint(this.fillStyle)) return;
      paintDisk(pendingArc.x, pendingArc.y, pendingArc.r);
    },
    stroke() {
      this.strokeCalls.push({
        points: pathPoints.map(point => ({ ...point })),
        lineWidth: this.lineWidth,
        lineCap: this.lineCap,
        lineJoin: this.lineJoin,
        strokeStyle: this.strokeStyle,
      });
      if (!isWhitePaint(this.strokeStyle) || pathPoints.length < 2) return;
      const radius = this.lineWidth / 2;
      for (let i = 1; i < pathPoints.length; i++) {
        paintSegment(pathPoints[i - 1].x, pathPoints[i - 1].y, pathPoints[i].x, pathPoints[i].y, radius);
      }
    },
    getPixel(x, y) {
      return x >= 0 && x < width && y >= 0 && y < height && pixels[y * width + x] === 1;
    },
  };
  return ctx;
};

const createdMaskContexts: FakeRasterContext[] = [];

beforeEach(() => {
  createdMaskContexts.length = 0;
  vi.mocked(loadImageAsDataUrl).mockResolvedValue({
    dataUrl: 'data:image/png;base64,AQID',
    width: 200,
    height: 200,
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    function (this: HTMLCanvasElement, contextId: string): CanvasRenderingContext2D | null {
      if (contextId !== '2d') return null;
      const ctx = createFakeRasterContext(this);
      createdMaskContexts.push(ctx);
      return ctx as unknown as CanvasRenderingContext2D;
    } as unknown as HTMLCanvasElement['getContext'],
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
    function (this: HTMLCanvasElement, callback: BlobCallback): void {
      callback(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }));
    } as unknown as HTMLCanvasElement['toBlob'],
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AQID');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('detectComicEmptyBubbleAtPoint', () => {
  const { width, height } = drawClosedBubble();
  let rgba: Uint8ClampedArray;
  const detect = (x: number, y: number) =>
    detectComicEmptyBubbleAtPoint('page.png', { x: x / width, y: y / height }, width, height);

  beforeEach(() => {
    rgba = drawClosedBubble().rgba;
    vi.stubGlobal('Image', class {
      naturalWidth = width;
      naturalHeight = height;
      onload?: () => void;
      set src(_url: string) { this.onload?.(); }
    });
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
      drawImage: vi.fn(),
      getImageData: () => ({ data: rgba }),
      createImageData: () => ({ data: new Uint8ClampedArray(rgba.length) }),
      putImageData: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
  });

  afterEach(() => { vi.unstubAllGlobals(); });

  it('只读检测按可见视口映射，和点洗使用相同内接区，不编码也不改图', async () => {
    // 页面宽高比 1:2，原图可见部分为 x=60..180，纵向长泡按实际像素判断排版。
    fillRect(rgba, width, 43, 43, 40, 114, BLACK);
    const before = rgba.slice();
    const point = { x: 0.25, y: 0.25 };
    const placement = await detectComicEmptyBubbleAtPoint('page.png', point, 240, 480);
    expect(placement).toMatchObject({ cx: 0.5, cy: 0.4167, writingMode: 'vertical' });
    expect(HTMLCanvasElement.prototype.toDataURL).not.toHaveBeenCalled();
    expect(HTMLCanvasElement.prototype.toBlob).not.toHaveBeenCalled();
    expect(rgba.every((value, i) => value === before[i])).toBe(true);
    const washed = await cleanComicBubbleAtPoint('page.png', point, 240, 480);
    expect(placement).toEqual(washed.textPlacement);
  });

  it('接受椭圆黑描边空泡，排除浅色背景上的同形高光', async () => {
    const oval = (background: Rgb) => {
      const pixels = createCanvas(width, height, background);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (Math.hypot((x - 100) / 32, (y - 115) / 56) <= 1) {
            fillRect(pixels, width, x, y, 1, 1, WHITE);
          }
        }
      }
      return pixels;
    };
    rgba = oval(BLACK);
    const placement = await detect(85, 89);
    expect(placement?.cx).toBeCloseTo(100 / 240);
    expect(placement?.cy).toBeCloseTo(115 / 240);
    rgba = oval([210, 210, 210]);
    expect(await detect(85, 89)).toBeNull();
  });

  it('背景、点在线稿上、泡内已有文字及开口均不吸附', async () => {
    expect(await detect(15, 15)).toBeNull();
    expect(await detect(42, 80)).toBeNull();
    fillRect(rgba, width, 90, 90, 10, 10, BLACK);
    expect(await detect(55, 55)).toBeNull();
    fillRect(rgba, width, 90, 90, 10, 10, WHITE);
    fillRect(rgba, width, 157, 80, 3, 25, WHITE);
    expect(await detect(55, 55)).toBeNull();
  });

  it('过小的白点与读图失败回退到普通文字', async () => {
    rgba = createCanvas(width, height, BLACK);
    fillRect(rgba, width, 60, 60, 10, 10, WHITE);
    expect(await detect(65, 65)).toBeNull();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    expect(await detect(65, 65)).toBeNull();
  });
});

describe('renderLamaEraseInputs', () => {
  it('多点涂抹按 cover 视口映射坐标并输出圆头白色描边掩码', async () => {
    // 原图 400×200 与 200×200 页面按 cover 居中裁切：可见区 x 从 100 起，宽 200
    vi.mocked(loadImageAsDataUrl).mockResolvedValue({
      dataUrl: 'data:image/png;base64,AQID',
      width: 400,
      height: 200,
    });

    const result = await renderLamaEraseInputs(
      'data:image/png;base64,AQID',
      [{ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }],
      12,
      200,
      200,
    );

    expect(result.width).toBe(400);
    expect(result.height).toBe(200);
    expect(result.maskBlob.size).toBeGreaterThan(0);
    expect(result.maskBlob.type).toBe('image/png');
    const maskCtx = createdMaskContexts[0];
    expect(maskCtx.strokeCalls).toHaveLength(1);
    const stroke = maskCtx.strokeCalls[0];
    expect(stroke.strokeStyle).toBe('#ffffff');
    expect(stroke.lineCap).toBe('round');
    expect(stroke.lineJoin).toBe('round');
    expect(stroke.lineWidth).toBe(12);
    expect(stroke.points).toEqual([{ x: 150, y: 100 }, { x: 250, y: 100 }]);
    // 两端圆头 + 中间线段均为白；远离路径处保持黑
    expect(maskCtx.getPixel(150, 100)).toBe(true);
    expect(maskCtx.getPixel(200, 100)).toBe(true);
    expect(maskCtx.getPixel(250, 100)).toBe(true);
    expect(maskCtx.getPixel(146, 100)).toBe(true);
    expect(maskCtx.getPixel(143, 100)).toBe(false);
    expect(maskCtx.getPixel(100, 100)).toBe(false);
    expect(maskCtx.getPixel(300, 100)).toBe(false);
    expect(maskCtx.getPixel(150, 60)).toBe(false);
    expect(maskCtx.pixels.some(value => value === 1)).toBe(true);
  });

  it('单点轻点以半径 brushSizePx / 2 画实心白点掩码', async () => {
    const result = await renderLamaEraseInputs(
      'data:image/png;base64,AQID',
      [{ x: 0.3, y: 0.7 }],
      20,
      200,
      200,
    );

    expect(result.maskBlob.size).toBeGreaterThan(0);
    const maskCtx = createdMaskContexts[0];
    expect(maskCtx.strokeCalls).toHaveLength(0);
    expect(maskCtx.arcCalls).toHaveLength(1);
    expect(maskCtx.arcCalls[0]).toEqual({ x: 60, y: 140, r: 10 });
    expect(maskCtx.getPixel(60, 140)).toBe(true);
    expect(maskCtx.getPixel(60, 149)).toBe(true);
    expect(maskCtx.getPixel(69, 140)).toBe(true);
    expect(maskCtx.getPixel(60, 150)).toBe(false);
    expect(maskCtx.getPixel(70, 140)).toBe(false);
    expect(maskCtx.getPixel(0, 0)).toBe(false);
    expect(maskCtx.pixels.some(value => value === 1)).toBe(true);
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

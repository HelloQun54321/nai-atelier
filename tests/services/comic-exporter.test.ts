import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawSticker, drawWrappedText, renderComicPageToBlob } from '../../services/comic/comicExporter';
import {
  collectHardLockedZoneBubbles,
  drawHardLockedBubbleOnCanvas,
} from '../../services/comic/comicLayoutTemplateRenderer';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import { rectToPolygon } from '../../services/comic/comicLayoutTemplates';
import type { ComicBubbleShape, ComicStickerItem } from '../../services/comic/comicTypes';

vi.mock('../../services/comic/comicFonts', async () => {
  const actual = await vi.importActual<typeof import('../../services/comic/comicFonts')>('../../services/comic/comicFonts');
  return {
    ...actual,
    ensureComicFontsReady: vi.fn(async () => {}),
  };
});

interface DrawRecord {
  text: string;
  x: number;
  y: number;
  rotated: number;
  baseline: string;
}

const createMockContext = (initialAlpha = 1) => {
  const stack: Array<{ tx: number; ty: number; rot: number; baseline: string; alpha: number; op: string }> = [];
  let tx = 0;
  let ty = 0;
  let rot = 0;
  let baseline = 'alphabetic';
  let alpha = initialAlpha;
  let op = 'source-over';
  const records: DrawRecord[] = [];
  const paintOrder: string[] = [];
  const strokes: Array<{ color: string | CanvasGradient | CanvasPattern; width: number; points: number[][] }> = [];
  let points: number[][] = [];
  const pixelWrites: ImageData[] = [];
  const alphasAtFill: number[] = [];
  const alphasAtStroke: number[] = [];
  const opsAtDrawImage: string[] = [];
  const drawImageCalls: Array<{ img: unknown; x: number; y: number; w: number; h: number; scaleX: number; scaleY: number }> = [];
  let scaleX = 1;
  let scaleY = 1;
  const scaleStack: Array<{ sx: number; sy: number }> = [];
  let strokeCalls = 0;
  let clearRectCalls = 0;

  const ctx = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    textAlign: 'start',
    get globalAlpha() { return alpha; },
    set globalAlpha(value: number) { alpha = value; },
    get globalCompositeOperation() { return op; },
    set globalCompositeOperation(value: string) { op = value; },
    get textBaseline() { return baseline; },
    set textBaseline(value: string) { baseline = value; },
    save() {
      stack.push({ tx, ty, rot, baseline, alpha, op });
      scaleStack.push({ sx: scaleX, sy: scaleY });
    },
    restore() {
      const prev = stack.pop();
      const prevScale = scaleStack.pop();
      if (!prev || !prevScale) throw new Error('restore without matching save');
      tx = prev.tx;
      ty = prev.ty;
      rot = prev.rot;
      baseline = prev.baseline;
      alpha = prev.alpha;
      op = prev.op;
      scaleX = prevScale.sx;
      scaleY = prevScale.sy;
    },
    setTransform() {},
    translate(x: number, y: number) { tx += x; ty += y; },
    rotate(rad: number) { rot += rad; },
    scale(sx: number, sy: number) { scaleX *= sx; scaleY *= sy; },
    beginPath() { points = []; },
    closePath() { if (points.length) points.push(points[0]); },
    moveTo(x: number, y: number) { points.push([x, y]); },
    lineTo(x: number, y: number) { points.push([x, y]); },
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    rect() {},
    clip() {},
    clearRect() { clearRectCalls += 1; },
    fillRect() { alphasAtFill.push(alpha); },
    fill() { alphasAtFill.push(alpha); },
    stroke() {
      strokes.push({ color: ctx.strokeStyle, width: ctx.lineWidth, points });
      alphasAtStroke.push(alpha);
    },
    getImageData(_x: number, _y: number, width: number, height: number) {
      return { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
    },
    putImageData(pixels: ImageData) { pixelWrites.push(pixels); },
    drawImage(img: unknown, x: number, y: number, w = 0, h = 0) {
      paintOrder.push((img as { src?: string }).src || 'canvas');
      opsAtDrawImage.push(op);
      drawImageCalls.push({ img, x, y, w, h, scaleX, scaleY });
    },
    measureText(text: string) {
      return {
        width: Array.from(text).length * 20,
        actualBoundingBoxAscent: 16,
        actualBoundingBoxDescent: 4,
      };
    },
    fillText(text: string, x: number, y: number) {
      paintOrder.push(text);
      alphasAtFill.push(alpha);
      records.push({ text, x: tx + x, y: ty + y, rotated: rot, baseline });
    },
    strokeText() {
      alphasAtStroke.push(alpha);
      strokeCalls += 1;
    },
  } as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    strokes,
    paintOrder,
    pixelWrites,
    records,
    alphasAtFill,
    alphasAtStroke,
    opsAtDrawImage,
    drawImageCalls,
    getStackDepth: () => stack.length,
    getStrokeCalls: () => strokeCalls,
    getClearRectCalls: () => clearRectCalls,
  };
};

describe('comicExporter drawWrappedText 排版与对齐', () => {
  it('单列竖排精确居中在 cx，不再向右偏移', () => {
    const { ctx, records, getStackDepth } = createMockContext();
    drawWrappedText(ctx, '你好世界', 150, 200, 120, 400, 24, 'vertical', '#111827');
    expect(records.map(r => r.text)).toEqual(['你', '好', '世', '界']);
    for (const r of records) {
      expect(r.x).toBe(150);
      expect(r.rotated).toBe(0);
    }
    expect(getStackDepth()).toBe(0);
  });

  it('多列竖排自右向左对称居中于 cx', () => {
    const { ctx, records, getStackDepth } = createMockContext();
    drawWrappedText(ctx, '第一列\n第二列', 200, 300, 200, 400, 20, 'vertical', '#111827');
    const colGap = 20 * 1.22;
    const col1 = records.filter(r => ['第', '一', '列'].includes(r.text)).slice(0, 3);
    const col2 = records.slice(3);
    expect(col1[0].x).toBeCloseTo(200 + colGap / 2, 5);
    expect(col2[0].x).toBeCloseTo(200 - colGap / 2, 5);
    expect((col1[0].x + col2[0].x) / 2).toBeCloseTo(200, 5);
    expect(getStackDepth()).toBe(0);
  });

  it('竖排括号/破折号/省略号/拉丁字符顺时针旋转 90 度，顿号句号右上偏置', () => {
    const { ctx, records, getStackDepth } = createMockContext();
    drawWrappedText(ctx, '「A—。、」', 100, 200, 200, 600, 20, 'vertical', '#000', '#fff', true);
    const rotated = records.filter(r => ['「', 'A', '—', '」'].includes(r.text));
    expect(rotated).toHaveLength(4);
    for (const item of rotated) {
      expect(item.x).toBeCloseTo(100, 5);
      expect(item.rotated).toBeCloseTo(Math.PI / 2, 5);
    }
    const punct = records.filter(r => ['。', '、'].includes(r.text));
    expect(punct).toHaveLength(2);
    for (const item of punct) {
      expect(item.x).toBeCloseTo(100 + 20 * 0.28, 5);
      expect(item.rotated).toBe(0);
    }
    expect(getStackDepth()).toBe(0);
  });

  it('横排单行与多行居中于 cx/cy，save/restore 平衡', () => {
    const { ctx, records, getStackDepth, getStrokeCalls } = createMockContext();
    drawWrappedText(ctx, '第一行\n第二行', 300, 400, 200, 300, 20, 'horizontal', '#111', '#fff', false);
    expect(records).toHaveLength(2);
    expect(records[0].x).toBe(300);
    expect(records[1].x).toBe(300);
    expect((records[0].y + records[1].y) / 2).toBeCloseTo(400, 5);
    expect(getStrokeCalls()).toBe(2);
    expect(getStackDepth()).toBe(0);
  });
});

describe('comicExporter 贴纸不透明度、离屏画布池化与自定义素材容错', () => {
  const hadDocument = 'document' in globalThis;
  const originalDocument = globalThis.document;
  const originalImage = globalThis.Image;

  afterEach(() => {
    vi.restoreAllMocks();
    if (hadDocument) {
      Object.defineProperty(globalThis, 'document', { value: originalDocument, configurable: true, writable: true });
    } else {
      Reflect.deleteProperty(globalThis, 'document');
    }
    if (originalImage) {
      globalThis.Image = originalImage;
    } else {
      Reflect.deleteProperty(globalThis, 'Image');
    }
  });

  const installCanvasMock = () => {
    const created: Array<{ width: number; height: number; mock: ReturnType<typeof createMockContext> }> = [];
    const fakeDocument = {
      createElement: (tagName: string) => {
        if (tagName.toLowerCase() === 'canvas') {
          const mock = createMockContext(1);
          const canvas = {
            width: 0,
            height: 0,
            getContext: () => mock.ctx,
            toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(['png'], { type: 'image/png' })),
          };
          created.push({
            get width() { return canvas.width; },
            get height() { return canvas.height; },
            mock,
          });
          return canvas as unknown as HTMLCanvasElement;
        }
        throw new Error(`Unexpected tag: ${tagName}`);
      },
    };
    Object.defineProperty(globalThis, 'document', { value: fakeDocument, configurable: true, writable: true });
    return created;
  };

  it('双倍导出沿用安全区换行，不绘制空白占位，也不忽略用户输入的“台词”', async () => {
    const created = installCanvasMock();
    const page = createInitialComicDraft();
    page.width = 300;
    page.height = 200;
    const text = {
      x: 0.5, y: 0.5, writingMode: 'horizontal' as const, fontSize: 20,
      color: '#111', strokeColor: '#fff', rotation: 0, bold: false,
    };
    page.texts = [
      { ...text, id: 'empty', text: '' },
      { ...text, id: 'fitted', text: '甲乙丙丁戊己', fitBox: { cx: 0.5, cy: 0.5, width: 0.22, height: 0.3 } },
      { ...text, id: 'literal', text: '台词' },
    ];
    page.bubbles = [{
      ...text, id: 'air', text: '', shape: 'rounded', width: 0.4, height: 0.2, hasTail: false,
      tailX: 0.5, tailY: 0.6, textColor: '#111', fillColor: '#fff', strokeWidth: 2,
    }];
    await renderComicPageToBlob(page, { scale: 2 });
    const { records } = created[0].mock;
    expect(records.map(r => r.text)).toEqual(['甲乙丙', '丁戊己', '台词']);
    expect(records[1].y - records[0].y).toBeCloseTo(20 * 1.22);
  });

  it('drawSticker 精确与父级 globalAlpha 相乘（不覆盖、不二次乘算）', () => {
    const { ctx, alphasAtFill, getStackDepth } = createMockContext(0.5);
    const sticker: ComicStickerItem = {
      id: 'st-1',
      kind: 'sparkle',
      x: 0.5,
      y: 0.5,
      width: 0.2,
      height: 0.2,
      rotation: 0,
      color: '#111827',
      opacity: 0.6,
    };
    drawSticker(ctx, sticker, 400, 400);
    expect(alphasAtFill.length).toBeGreaterThan(0);
    for (const a of alphasAtFill) {
      expect(a).toBeCloseTo(0.3, 5);
    }
    expect(ctx.globalAlpha).toBeCloseTo(0.5, 5);
    expect(getStackDepth()).toBe(0);
  });

  it('出血格导出只描内侧框，回忆模式默认白线，用户指定的叠框色与框宽保留', async () => {
    const created = installCanvasMock();
    const page = createInitialComicDraft();
    page.width = 400;
    page.height = 600;
    page.aiPage.gutterStyle = 'black-flashback';
    const panel = page.panels[0];
    page.panels = [
      { ...panel, id: 'top', points: rectToPolygon(0, 0, 1, 0.5), borderColor: '#111827', borderWidth: 2 },
      { ...panel, id: 'full', points: rectToPolygon(0, 0, 1, 1), borderWidth: 4 },
      { ...panel, id: 'open', points: rectToPolygon(0.1, 0.1, 0.8, 0.8), borderWidth: 0 },
      { ...panel, id: 'inset', points: rectToPolygon(0.5, 0.25, 0.5, 0.5), inset: true, borderColor: '#aa5533', borderWidth: 3 },
    ];
    await renderComicPageToBlob(page);
    expect(created[0].mock.strokes).toEqual([
      { color: '#ffffff', width: 2, points: [[400, 300], [0, 300]] },
      { color: '#aa5533', width: 3, points: [[400, 450], [200, 450], [200, 150], [400, 150]] },
    ]);
    page.aiPage.layoutLockMode = 'txt2img';
    await renderComicPageToBlob(page);
    expect(created[1].mock.strokes).toEqual([]);
  });

  it('双倍导出复用前景图解码，按成图、透明前景、文字顺序合成，失效或隐藏的关联不加载', async () => {
    const created = installCanvasMock();
    const requests: string[] = [];
    class LayerImage {
      naturalWidth = 100;
      naturalHeight = 100;
      onload?: () => void;
      onerror?: () => void;
      url = '';
      get src() { return this.url; }
      set src(url: string) {
        this.url = url;
        requests.push(url);
        queueMicrotask(() => url === 'broken' ? this.onerror?.() : this.onload?.());
      }
    }
    globalThis.Image = LayerImage as unknown as typeof Image;
    const page = createInitialComicDraft();
    page.width = page.height = 100;
    page.panels = [{ ...page.panels[0], id: 'host', points: rectToPolygon(0, 0, 1, 1) }];
    page.aiPage.generatedPageImage = { url: 'base', width: 100, height: 100 };
    const layer = {
      id: 'hero', homePanelId: 'host', imageUrl: 'hero.png', prompt: 'hero',
      x: 0.5, y: 0.5, scale: 1, rotation: 0, rimMode: 'none' as const, rimWidthPx: 2.5,
    };
    page.aiPage.breakoutLayers = [
      layer,
      { ...layer, id: 'hidden', visible: false, imageUrl: 'hidden.png' },
      { ...layer, id: 'orphan', homePanelId: 'missing', imageUrl: 'orphan.png' },
      { ...layer, id: 'copy' },
    ];
    page.texts = [{
      id: 'caption', x: 0.5, y: 0.5, text: '字', writingMode: 'horizontal', fontSize: 16,
      color: '#111827', strokeColor: '', rotation: 0, bold: false,
    }];
    await renderComicPageToBlob(page, { scale: 2 });
    expect(requests).toEqual(['base', 'hero.png']);
    expect(created[0].mock.paintOrder).toEqual(['base', 'canvas', 'canvas', '字']);
    const writes = created.flatMap(item => item.mock.pixelWrites);
    expect(writes).toHaveLength(2);
    expect(writes[0].width).toBe(created[0].mock.drawImageCalls[1].w * 2);
    expect(page.aiPage.breakoutLayers).toHaveLength(4);

    page.aiPage.breakoutLayers = [{ ...layer, imageUrl: 'broken' }];
    const index = created.length;
    await expect(renderComicPageToBlob(page)).rejects.toThrow('破格前景加载失败，无法导出');
    expect(created[index].width).toBe(0);
  });

  it('有整页成图时导出整页底图，不再逐格覆盖白色格底或重描框线', async () => {
    const created = installCanvasMock();
    class FakeImage {
      crossOrigin = '';
      naturalWidth = 832;
      naturalHeight = 1216;
      complete = true;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_url: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = FakeImage as unknown as typeof Image;

    const page = createInitialComicDraft();
    page.width = 832;
    page.height = 1216;
    page.panels = page.panels.map(panel => ({ ...panel, backgroundColor: '#ff00ff' }));
    page.aiPage.generatedPageImage = {
      url: 'https://example.invalid/full-page.png',
      width: 832,
      height: 1216,
    };
    page.bubbles = [];
    page.texts = [];
    page.drawingLayers = [];
    page.stickers = [];
    page.imageLayers = [];
    page.layerStack = [];

    const blob = await renderComicPageToBlob(page);
    expect(blob.size).toBeGreaterThan(0);
    const main = created[0].mock;
    // 仅纸张底色一次 fill；整页成图走 drawImage，绝不再逐格填充格底色或描边
    expect(main.alphasAtFill).toHaveLength(1);
    expect(main.alphasAtStroke).toHaveLength(0);
    expect(main.drawImageCalls).toHaveLength(1);
    expect(main.drawImageCalls[0]).toMatchObject({ x: 0, y: 0, w: 832, h: 1216 });
  });

  it('无整页成图时旧 panel.image 仍按逐格路径正常导出', async () => {
    const created = installCanvasMock();
    class FakeImage {
      crossOrigin = '';
      naturalWidth = 200;
      naturalHeight = 120;
      complete = true;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_url: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = FakeImage as unknown as typeof Image;

    const page = createInitialComicDraft();
    page.title = 'legacy-panel-export';
    page.width = 400;
    page.height = 400;
    page.panels = page.panels.slice(0, 2).map((panel, index) => (
      index === 0
        ? { ...panel, backgroundColor: '#ffeeee', image: { url: 'https://example.invalid/panel.png', offsetX: 0, offsetY: 0, scale: 1 } }
        : { ...panel, backgroundColor: '#eeeeff' }
    ));
    page.bubbles = [];
    page.texts = [];
    page.drawingLayers = [];
    page.stickers = [];
    page.imageLayers = [];
    page.layerStack = [];

    const blob = await renderComicPageToBlob(page);
    expect(blob.size).toBeGreaterThan(0);
    const main = created[0].mock;
    // 纸张白底 + 两个分镜格底色各一次 fill，并逐格描边
    expect(main.alphasAtFill).toHaveLength(3);
    expect(main.alphasAtStroke).toHaveLength(2);
    expect(main.drawImageCalls).toHaveLength(1);
    expect(main.drawImageCalls[0].w).toBeGreaterThan(0);
    expect(main.drawImageCalls[0].h).toBeGreaterThan(0);
  });

  it('renderComicPageToBlob 中贴纸最终不透明度严格等于 sticker.opacity * eff.opacity（含编组继承）', async () => {
    const created = installCanvasMock();
    const page = createInitialComicDraft();
    page.title = 'opacity-test';
    page.width = 400;
    page.height = 400;
    page.panels = [];
    page.bubbles = [];
    page.texts = [];
    page.drawingLayers = [];
    page.stickers = [
      {
        id: 'st-group',
        kind: 'heart',
        x: 0.5,
        y: 0.5,
        width: 0.2,
        height: 0.2,
        rotation: 0,
        color: '#ef4444',
        opacity: 0.5,
      },
    ];
    page.layerStack = [
      {
        id: 'grp-1',
        kind: 'group',
        name: '贴纸组',
        visible: true,
        locked: false,
        opacity: 0.5,
        blendMode: 'normal',
      },
      {
        id: 'node-st',
        kind: 'sticker',
        refId: 'st-group',
        name: '爱心',
        visible: true,
        locked: false,
        opacity: 0.8,
        blendMode: 'normal',
        parentId: 'grp-1',
      },
    ];

    const blob = await renderComicPageToBlob(page);
    expect(blob.size).toBeGreaterThan(0);
    // 第一个 fillRect 是白底（alpha=1），其后绘制贴纸 heart 的 alpha 必须为 0.5 * 0.8 * 0.5 = 0.2
    const mainMock = created[0].mock;
    expect(mainMock.alphasAtFill.length).toBeGreaterThan(1);
    expect(mainMock.alphasAtFill[1]).toBeCloseTo(0.2, 5);
  });

  it('长条漫多手绘层复用单一离屏 Canvas 并在导出后释放宽高内存', async () => {
    const created = installCanvasMock();
    const page = createInitialComicDraft();
    page.title = 'pool-test';
    page.width = 832;
    page.height = 2048;
    page.panels = [];
    page.bubbles = [];
    page.texts = [];
    page.stickers = [];
    page.drawingLayers = [
      { id: 'd1', strokes: [{ id: 's1', tool: 'brush', color: '#000', size: 4, opacity: 1, points: [{ x: 0.1, y: 0.1 }] }] },
      { id: 'd2', strokes: [{ id: 's2', tool: 'brush', color: '#f00', size: 6, opacity: 0.8, points: [{ x: 0.2, y: 0.2 }] }] },
      { id: 'd3', strokes: [{ id: 's3', tool: 'eraser', color: '#000', size: 10, opacity: 1, points: [{ x: 0.3, y: 0.3 }] }] },
      { id: 'd4', strokes: [] },
    ];
    page.layerStack = [
      { id: 'n1', kind: 'drawing', refId: 'd1', name: '线稿1', visible: true, locked: false, opacity: 1, blendMode: 'normal' },
      { id: 'n2', kind: 'drawing', refId: 'd2', name: '线稿2', visible: true, locked: false, opacity: 1, blendMode: 'normal' },
      { id: 'n3', kind: 'drawing', refId: 'd3', name: '线稿3', visible: true, locked: false, opacity: 1, blendMode: 'normal' },
      { id: 'n4', kind: 'drawing', refId: 'd4', name: '空图层', visible: true, locked: false, opacity: 1, blendMode: 'normal' },
    ];

    const blob = await renderComicPageToBlob(page);
    expect(blob.size).toBeGreaterThan(0);
    // 仅创建 2 张画布：1 张主输出画布 + 1 张复用离屏手绘画布（空图层不分配）
    expect(created).toHaveLength(2);
    expect(created[1].mock.getClearRectCalls()).toBe(3);
    // 导出结束 finally 阶段必须将主画布与池化画布宽高归零释放显存/内存
    expect(created[0].width).toBe(0);
    expect(created[0].height).toBe(0);
    expect(created[1].width).toBe(0);
    expect(created[1].height).toBe(0);
  });

  it('自定义气泡图导出时仅翻转底图不翻转文字；图片加载失败时优雅回退', async () => {
    const created = installCanvasMock();
    class FakeImage {
      crossOrigin = '';
      naturalWidth = 200;
      naturalHeight = 120;
      complete = true;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(url: string) {
        queueMicrotask(() => {
          if (url.includes('fail')) this.onerror?.();
          else this.onload?.();
        });
      }
    }
    globalThis.Image = FakeImage as unknown as typeof Image;

    const page = createInitialComicDraft();
    page.title = 'custom-asset-test';
    page.width = 500;
    page.height = 500;
    page.panels = [];
    page.drawingLayers = [];
    page.stickers = [];
    page.texts = [];
    page.imageLayers = [
      {
        id: 'img-broken',
        name: '失效图',
        url: 'https://example.invalid/fail-layer.png',
        x: 0.5,
        y: 0.5,
        width: 0.3,
        height: 0.3,
        rotation: 0,
      },
    ];
    page.bubbles = [
      {
        id: 'b-ok',
        shape: 'oval',
        customImageUrl: 'https://example.invalid/ok-bubble.png',
        flipX: true,
        flipY: false,
        textInsetX: 0.2,
        textInsetY: 0.18,
        textOffsetX: 0.05,
        textOffsetY: 0,
        x: 0.5,
        y: 0.35,
        width: 0.4,
        height: 0.2,
        hasTail: false,
        tailX: 0.5,
        tailY: 0.5,
        text: '测试',
        writingMode: 'horizontal',
        fontSize: 20,
        textColor: '#111827',
        fillColor: 'transparent',
        strokeColor: '#111827',
        strokeWidth: 0,
        rotation: 0,
      },
      {
        id: 'b-fail',
        shape: 'oval',
        customImageUrl: 'https://example.invalid/fail-bubble.png',
        x: 0.5,
        y: 0.7,
        width: 0.4,
        height: 0.2,
        hasTail: false,
        tailX: 0.5,
        tailY: 0.8,
        text: '回退',
        writingMode: 'horizontal',
        fontSize: 20,
        textColor: '#111827',
        fillColor: 'transparent',
        strokeColor: '#111827',
        strokeWidth: 0,
        rotation: 0,
      },
    ];
    page.layerStack = [
      { id: 'ni', kind: 'image', refId: 'img-broken', name: '失效图', visible: true, locked: false, opacity: 1, blendMode: 'normal' },
      { id: 'nb1', kind: 'bubble', refId: 'b-ok', name: '气泡1', visible: true, locked: false, opacity: 1, blendMode: 'normal' },
      { id: 'nb2', kind: 'bubble', refId: 'b-fail', name: '气泡2', visible: true, locked: false, opacity: 1, blendMode: 'normal' },
    ];

    const blob = await renderComicPageToBlob(page);
    expect(blob.size).toBeGreaterThan(0);
    const mainMock = created[0].mock;
    // b-ok 底图以 scaleX=-1 水平翻转绘制，但文字绘制已恢复正常，b-fail 优雅回退矢量填充与文字
    expect(mainMock.drawImageCalls).toHaveLength(1);
    expect(mainMock.drawImageCalls[0].scaleX).toBe(-1);
    expect(mainMock.records.map(r => r.text)).toEqual(['测试', '回退']);
  });

  it('AI 出气泡模式下导出跳过历史矢量气泡，后期加气泡模式正常导出', async () => {
    const created = installCanvasMock();
    const page = createInitialComicDraft();
    page.title = 'ai-bubble-export-test';
    page.width = 400;
    page.height = 400;
    page.panels = [];
    page.texts = [];
    page.drawingLayers = [];
    page.stickers = [];
    page.layerStack = [];
    page.bubbles = [
      {
        id: 'b-history',
        shape: 'rounded',
        x: 0.5,
        y: 0.5,
        width: 0.4,
        height: 0.2,
        hasTail: false,
        tailX: 0.5,
        tailY: 0.62,
        text: '历史气泡',
        writingMode: 'horizontal',
        fontSize: 20,
        textColor: '#111827',
        fillColor: '#ffffff',
        strokeColor: '#111827',
        strokeWidth: 2,
        rotation: 0,
      },
    ];
    page.layerStack = [
      { id: 'n-history-bubble', kind: 'bubble', refId: 'b-history', name: '历史气泡', visible: true, locked: false, opacity: 1, blendMode: 'normal' },
    ];

    page.dialogueMode = 'ai-bubble';
    await renderComicPageToBlob(page);
    const aiRecords = created[0].mock.records.map(r => r.text).join('');
    expect(aiRecords).not.toContain('历史气泡');
    expect(created[0].mock.getStackDepth()).toBe(0);

    created.length = 0;
    page.dialogueMode = 'clean-vector';
    await renderComicPageToBlob(page);
    const vectorRecords = created[0].mock.records.map(r => r.text).join('');
    expect(vectorRecords).toContain('历史气泡');
    expect(created[0].mock.getStackDepth()).toBe(0);
  });
});

describe('comicLayoutTemplateRenderer 自定义气泡与未知形状兼容', () => {
  it('未知 shape 字符串安全回退，透明底自定义气泡仍纳入硬锁列表并支持 alpha 轮廓绘制', () => {
    const page = createInitialComicDraft();
    // 硬锁只是旧 guidePanels 草稿（无统一 page.panels）的兼容路径
    page.panels = [];
    page.title = 'infill-compat';
    page.dialogueMode = 'clean-vector';
    page.aiPage.carveBubbleHoles = true;
    // 旧草稿硬锁要求 aiPage.anchors 非空；禁用占位锚点不进入硬锁列表
    page.aiPage.anchors = [
      {
        id: 'legacy-bubble-placeholder',
        kind: 'bubble',
        label: '占位',
        prompt: '',
        negativePrompt: '',
        x: 0.1,
        y: 0.1,
        enabled: false,
      },
    ];
    page.bubbles = [
      {
        id: 'custom-b1',
        shape: 'future-experimental-shape' as ComicBubbleShape,
        customAssetId: 'asset-99',
        customImageUrl: 'https://example.invalid/bubble.png',
        flipX: true,
        x: 0.5,
        y: 0.5,
        width: 0.3,
        height: 0.2,
        hasTail: false,
        tailX: 0.5,
        tailY: 0.6,
        text: '',
        writingMode: 'vertical',
        fontSize: 18,
        textColor: '#111',
        fillColor: 'transparent',
        strokeColor: '#111',
        strokeWidth: 0,
        rotation: 0,
      },
    ];
    page.layerStack = [
      { id: 'n-cb1', kind: 'bubble', refId: 'custom-b1', name: '自定义气泡', visible: true, locked: false, opacity: 1, blendMode: 'normal' },
    ];

    const specs = collectHardLockedZoneBubbles(page, { x: 0, y: 0, width: 1, height: 1 }, 512, 512);
    expect(specs).toHaveLength(1);
    expect(specs[0].customAssetId).toBe('asset-99');
    expect(specs[0].model.shape).toBe('rounded');

    // 无预加载图片时优雅回退矢量绘制，不抛错
    const fallbackMock = createMockContext(1);
    expect(() => drawHardLockedBubbleOnCanvas(fallbackMock.ctx, specs[0], 'base')).not.toThrow();
    expect(fallbackMock.getStackDepth()).toBe(0);

    // 传入预加载自定义图片时，trim-cut 使用 destination-out 透明通道抠图，base 绘制原图
    const fakeImg = { complete: true, naturalWidth: 160, naturalHeight: 100 } as HTMLImageElement;
    const imgMap = new Map<string, HTMLImageElement>([['custom-b1', fakeImg]]);
    const trimMock = createMockContext(1);
    drawHardLockedBubbleOnCanvas(trimMock.ctx, specs[0], 'trim-cut', { customBubbleImages: imgMap });
    expect(trimMock.drawImageCalls).toHaveLength(1);
    expect(trimMock.opsAtDrawImage[0]).toBe('destination-out');
    expect(trimMock.drawImageCalls[0].scaleX).toBe(-1);
    expect(trimMock.getStackDepth()).toBe(0);

    // 验证 mask-cut 在有 Canvas 环境时使用 source-in 提取 alpha 剪影并及时释放临时画布
    const prevDoc = 'document' in globalThis ? globalThis.document : undefined;
    const hadDoc = 'document' in globalThis;
    const scratchList: Array<{ width: number; height: number; ops: string[] }> = [];
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      writable: true,
      value: {
        createElement: () => {
          const sMock = createMockContext(1);
          const c = { width: 0, height: 0, getContext: () => sMock.ctx };
          scratchList.push({
            get width() { return c.width; },
            get height() { return c.height; },
            ops: sMock.opsAtDrawImage,
          });
          return c;
        },
      },
    });
    try {
      const maskMock = createMockContext(1);
      drawHardLockedBubbleOnCanvas(maskMock.ctx, specs[0], 'mask-cut', { customBubbleImages: imgMap });
      expect(maskMock.drawImageCalls).toHaveLength(1);
      expect(scratchList).toHaveLength(1);
      expect(scratchList[0].width).toBe(0);
      expect(scratchList[0].height).toBe(0);
      expect(maskMock.getStackDepth()).toBe(0);
    } finally {
      if (hadDoc) {
        Object.defineProperty(globalThis, 'document', { value: prevDoc, configurable: true, writable: true });
      } else {
        Reflect.deleteProperty(globalThis, 'document');
      }
    }

    // 验证锚点携带 customAssetId 与未知 shape 时也能安全纳入硬锁列表
    page.bubbles = [];
    page.layerStack = [];
    page.aiPage.anchors = [
      {
        id: 'anchor-custom',
        kind: 'bubble',
        label: '自定义锚点',
        prompt: '',
        negativePrompt: '',
        x: 0.5,
        y: 0.5,
        enabled: true,
        bubbleShape: 'unknown-future-shape' as ComicBubbleShape,
        customAssetId: 'asset-anchor-1',
        bubbleWidth: 0.25,
        bubbleHeight: 0.16,
      },
    ];
    const anchorSpecs = collectHardLockedZoneBubbles(page, { x: 0, y: 0, width: 1, height: 1 }, 512, 512);
    expect(anchorSpecs).toHaveLength(1);
    expect(anchorSpecs[0].customAssetId).toBe('asset-anchor-1');
    expect(anchorSpecs[0].model.shape).toBe('rounded');
  });
});

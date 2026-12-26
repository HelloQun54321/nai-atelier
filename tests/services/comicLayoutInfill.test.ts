// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialComicDraft, rectToPolygon } from '../../services/comic/comicGeometry';
import {
  clipComicPolygonToZone,
  getGuidePanelPolygon,
  panelToLayoutGuide,
  renderComicZoneInfillTemplate,
} from '../../services/comic/comicLayoutTemplateRenderer';
import { validatePanelTrimComposition } from '../../services/comic/comicPanelTrim.mjs';

const fullPage = { x: 0, y: 0, width: 1, height: 1 };
const resolution = { width: 128, height: 128 };

// 直接记录描边覆盖的线段，验证底图和掩码都绕开纸边。
function recordStrokes() {
  const strokes: { color: string; width: number; segment: number[] }[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['png'])));
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA==');
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const image = () => ({ data: new Uint8ClampedArray(this.width * this.height * 4) });
    let start: number[] = [];
    let current: number[] = [];
    let lines: number[][] = [];
    const ctx = {
      strokeStyle: '',
      lineWidth: 1,
      save() {}, restore() {}, fill() {}, fillRect() {}, drawImage() {}, putImageData() {},
      getImageData: image, createImageData: image,
      createLinearGradient: () => ({ addColorStop() {} }),
      quadraticCurveTo() {},
      beginPath() { lines = []; },
      moveTo(x: number, y: number) { current = start = [x, y]; },
      lineTo(x: number, y: number) { lines.push([...current, x, y]); current = [x, y]; },
      closePath() { lines.push([...current, ...start]); },
      stroke() {
        for (const segment of lines) strokes.push({ color: ctx.strokeStyle, width: ctx.lineWidth, segment });
      },
    };
    return ctx as unknown as CanvasRenderingContext2D;
  });
  return strokes;
}

afterEach(() => { vi.restoreAllMocks(); });

describe('漫画锁框底图与逐格裁切描述', () => {
  it('显式顶点不受旧 bleed 外扩，越界斜边按交点裁切，跳过无面积格', () => {
    const page = createInitialComicDraft('single-splash');
    const points = rectToPolygon(0.04, 0, 0.96, 0.5);
    const guide = panelToLayoutGuide({ ...page.panels[0], points, bleed: true }, 128, 128);
    expect(getGuidePanelPolygon(guide)).toEqual(points);
    const triangle = [{ x: -0.25, y: 0 }, { x: 0.25, y: 0.5 }, { x: 0.25, y: 1 }];
    expect(clipComicPolygonToZone(triangle)).toEqual([
      { x: 0, y: 0.5 }, { x: 0, y: 0.25 }, triangle[1], triangle[2],
    ]);
    expect(clipComicPolygonToZone(rectToPolygon(0, 0.5, 1, 0.5), { ...fullPage, height: 0.5 })).toEqual([]);
    expect(clipComicPolygonToZone(rectToPolygon(0.2, 0.1, 0, 0.5))).toEqual([]);
  });

  it('上下分区均只在中缝生成保护带、接缝和掩码外扩，纸边完全放行', async () => {
    const strokes = recordStrokes();
    const page = createInitialComicDraft('single-splash');
    page.width = 128;
    page.height = 256;
    page.gutterPx = 14;
    page.aiPage.gutterStyle = 'black-flashback';
    page.panels = [0, 1].map(i => ({
      ...page.panels[0], id: String(i), points: rectToPolygon(0, i / 2, 1, 0.5), borderWidth: 3.5,
    }));
    for (const i of [0, 1]) {
      strokes.length = 0;
      const { preparedEdit } = await renderComicZoneInfillTemplate(page, {
        resolution, rect: { x: 0, y: i / 2, width: 1, height: 0.5 },
      });
      const spec = validatePanelTrimComposition(preparedEdit.panelTrimComposition);
      expect(preparedEdit.compositeMask).toBeUndefined();
      expect(spec).toMatchObject({
        mode: 'full-page', gutterColor: '#08080a', isFlashback: true,
        panels: [{
          id: String(i), borderWidth: 3.5, borderColor: '#ffffff',
          points: [[0, 0], [1, 0], [1, 1], [0, 1]],
          pageBleedEdges: { top: i === 0, right: true, left: true, bottom: i === 1 },
        }],
      });
      expect(strokes.map(s => s.width).sort((a, b) => a - b)).toEqual([2, 5, 16]);
      for (const { segment, color } of strokes) {
        expect(color).toBe('#ffffff');
        expect(segment).toEqual(i === 0 ? [128, 128, 0, 128] : [0, 0, 128, 0]);
      }
    }
  });

  it('无框格跳过保护带、接缝与外扩，叠框留 14px 纸色隔离带且外侧无深色稳边', async () => {
    const strokes = recordStrokes();
    const page = createInitialComicDraft('single-splash');
    Object.assign(page, resolution, { gutterPx: 14 });
    const base = page.panels[0];
    page.panels = [
      { ...base, id: 'inset', inset: true, points: rectToPolygon(0.5, 0.25, 0.25, 0.25), borderWidth: 4, borderColor: '#fca' },
      { ...base, id: 'open', points: rectToPolygon(0.1, 0.1, 0.8, 0.8), borderWidth: 0 },
    ];
    const result = await renderComicZoneInfillTemplate(page, { resolution, rect: fullPage });
    expect(result.preparedEdit.panelTrimComposition?.panels).toMatchObject([
      { id: 'open', borderWidth: 0 },
      { id: 'inset', inset: true, insetHaloPx: 14, borderWidth: 4, borderColor: '#fca' },
    ]);
    expect(strokes.every(s => Math.min(s.segment[0], s.segment[2]) >= 64)).toBe(true);
    expect(strokes.some(s => s.width === 28 && s.color === '#ffffff')).toBe(true);
    const darkWidths = strokes.filter(s => s.color === '#0a0a0a').map(s => s.width);
    expect(new Set(darkWidths)).toEqual(new Set([2, 16]));
  });

  it('横纵格缝独立设置时，按分区缩放后较窄的方向限制掩码外扩', async () => {
    recordStrokes();
    const page = createInitialComicDraft('single-splash');
    Object.assign(page, { width: 128, height: 256, gutterX: 10, gutterY: 24, gutterPx: 17 });
    const narrow = await renderComicZoneInfillTemplate(page, { resolution, rect: fullPage });
    expect(narrow.maskParams).toMatchObject({ guideOutPx: 6, maskExpandPx: 1, covThreshold: 0.28 });
    const scaled = await renderComicZoneInfillTemplate(page, {
      resolution: { width: 256, height: 128 }, rect: fullPage,
    });
    expect(scaled.maskParams).toMatchObject({ guideOutPx: 8, maskExpandPx: 2.5, covThreshold: 0.24 });
  });

  it('历史无框引导格默认不画线，关闭自动修边不附带回贴，旧破格区保留原位蒙版', async () => {
    const strokes = recordStrokes();
    const page = createInitialComicDraft('single-splash');
    page.panels = [];
    const guide = { id: 'old', label: '', summary: '', x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
    page.aiPage.guidePanels = [{ ...guide, borderless: true }];
    const render = () => renderComicZoneInfillTemplate(page, { resolution, rect: fullPage });
    expect((await render()).preparedEdit.panelTrimComposition?.panels[0].borderWidth).toBe(0);
    expect(strokes).toHaveLength(0);
    page.aiPage.guidePanels = [guide];
    expect((await render()).preparedEdit.panelTrimComposition?.panels[0]).toMatchObject({
      borderWidth: 2, borderColor: '#0a0a0a',
    });
    page.aiPage.autoTrimFrames = false;
    const raw = await render();
    expect(raw.preparedEdit.panelTrimComposition).toBeUndefined();
    expect(raw.preparedEdit.compositeMask).toBeUndefined();
    page.aiPage.autoTrimFrames = true;
    page.aiPage.breakoutZones = [{ id: 'zone', label: '', x: 0.25, y: 0.25, width: 0.5, height: 0.5 }];
    const legacy = await render();
    expect(legacy.preparedEdit.panelTrimComposition).toBeUndefined();
    expect(legacy.preparedEdit.compositeMask).toBeInstanceOf(Blob);
  });
});

it('整页外延只改变生成引导，成品保留画格坐标、框宽和颜色', async () => {
  const strokes = recordStrokes();
  const page = createInitialComicDraft('grid-six');
  page.panels = [0, 1].map(i => ({
    ...page.panels[0], id: String(i), points: rectToPolygon(0.04, 0.04 + i * 0.48, 0.92, 0.44),
    borderWidth: 5, borderColor: '#123456',
  }));
  const before = JSON.stringify(page.panels);
  const zone = { rect: fullPage, resolution: { width: 512, height: 512 } };
  const { preparedEdit } = await renderComicZoneInfillTemplate(page, zone);
  expect(strokes.some(s => s.segment[0] === 8 && s.segment[1] === 8)).toBe(true);
  expect(strokes.every(s => s.width === 2)).toBe(true);
  expect(preparedEdit.panelTrimComposition).toMatchObject({ axisCropPx: 2, slantedCropPx: 4 });
  expect(preparedEdit.panelTrimComposition?.panels[0]).toMatchObject({
    borderWidth: 5, borderColor: '#123456', points: page.panels[0].points.map(p => [p.x, p.y]),
  });
  expect(JSON.stringify(page.panels)).toBe(before);
  page.panels[1].points = rectToPolygon(0.04, 0.4, 0.92, 0.45);
  const overlapping = await renderComicZoneInfillTemplate(page, zone);
  expect(overlapping.preparedEdit.panelTrimComposition?.axisCropPx).toBeUndefined();
});

it('满页叠框保留纸色隔离带，主画面出血不变，小窗不铺粗黑带', async () => {
  const strokes = recordStrokes();
  const page = createInitialComicDraft('bleed-inset');
  const { preparedEdit } = await renderComicZoneInfillTemplate(page, { resolution, rect: fullPage });
  expect(preparedEdit.panelTrimComposition?.panels).toMatchObject([
    { pageBleedEdges: { top: true, bottom: true, left: true, right: true } },
    { inset: true, insetHaloPx: 14 },
  ]);
  expect(strokes.some(s => s.width === 28 && s.color === '#ffffff')).toBe(true);
  expect(strokes.filter(s => s.color === '#0a0a0a').map(s => s.width)).toEqual([2, 2, 2, 2]);
});

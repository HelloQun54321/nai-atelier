// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { getBuiltinTemplatePreviewPanels } from '../../components/comic/ComicTemplatePreview';
import { getPageBleedEdges } from '../../services/comic/comicBleed.mjs';
import {
  exportComicTemplatesBundle,
  importComicTemplatesBundle,
  instantiateCustomTemplatePanels,
  saveCustomComicTemplate,
} from '../../services/comic/comicCustomTemplates';
import {
  buildTemplatePanelsForScope,
  COMIC_LAYOUT_TEMPLATES,
  createInitialComicDraft,
  createSingleFramePanel,
  getPanelWorldPoints,
  rectToPolygon,
  reflowPanelsToMargins,
  rescalePanelOnCanvasResize,
  setPanelBleed,
  snapComicPoint,
  unrotatePanelPoints,
} from '../../services/comic/comicGeometry';
import { mapPanelLocalAnchorToPage } from '../../services/comic/comicPageEngine';
import { isUsablePolygonPx } from '../../services/comic/comicSnapping';
import type { ComicPanel } from '../../services/comic/comicTypes';

describe('分镜四向出血', () => {
  it('页边距重排精确钉住贴边坐标的单一分量，旧 bleed 不冻结整格', () => {
    const panel = {
      ...createSingleFramePanel(), bleed: true,
      points: [{ x: 0.002, y: 0.04 }, { x: 0.96, y: 0.001 }, { x: 0.998, y: 0.96 }, { x: 0.04, y: 1 }],
    };
    const [reflowed] = reflowPanelsToMargins([panel], 0.04, 0.04, 0.08, 0.12);
    expect(reflowed.points).toEqual([
      { x: 0, y: 0.12 }, { x: 0.92, y: 0 }, { x: 1, y: 0.88 }, { x: 0.08, y: 1 },
    ]);
    expect(snapComicPoint({ x: -0.01, y: 1.01 }, [], false).point).toEqual({ x: 0, y: 1 });
    expect(snapComicPoint({ x: 0.021, y: 0.98 }, [], true).point).toEqual({ x: 0, y: 1 });
  });

  it('四边独立开关，关闭时只缩回对应方向的当前边距，保留定位点纸面位置', () => {
    const page = { ...createInitialComicDraft(), marginX: 0.06, marginY: 0.08 };
    const panel: ComicPanel = {
      ...createSingleFramePanel(0.06, 0.08),
      anchors: [{
        id: 'anchor', label: '人', kind: 'character', prompt: 'girl', negativePrompt: '',
        enabled: true, x: 0.5, y: 0.5,
      }],
    };
    let current = panel;
    const states = { top: false, right: false, bottom: false, left: false };
    for (const enabled of [true, false]) {
      for (const side of ['left', 'bottom', 'top', 'right'] as const) {
        current = setPanelBleed(current, side, enabled, page);
        states[side] = enabled;
        expect(getPageBleedEdges(current.points)).toEqual(states);
        expect(setPanelBleed(current, side, enabled, page)).toBe(current);
        const point = mapPanelLocalAnchorToPage(current, current.anchors[0], page.width, page.height);
        expect(point.x).toBeCloseTo(0.5, 2);
        expect(point.y).toBeCloseTo(0.5, 2);
      }
    }
    expect(current.points[0]).toEqual({ x: 0.06, y: 0.08 });
    expect(current.points[2]).toEqual({ x: 0.94, y: 0.92 });
    expect(current.bleed).toBe(false);
    expect(panel.bleed).toBeUndefined();
  });

  it('斜切格沿原边斜率外延，关闭出血时回到原交点，禁止缩成倒置格', () => {
    const page = createInitialComicDraft();
    const panel = {
      ...createSingleFramePanel(),
      points: [{ x: 0.04, y: 0.61 }, { x: 0.96, y: 0.84 }, { x: 0.96, y: 1 }, { x: 0.04, y: 1 }],
    };
    const left = setPanelBleed(panel, 'left', true, page);
    const both = setPanelBleed(left, 'right', true, page);
    expect(both.points[0].y).toBeCloseTo(0.60, 6);
    expect(both.points[1].y).toBeCloseTo(0.85, 6);
    expect(getPageBleedEdges(both.points)).toEqual({ left: true, right: true, bottom: true, top: false });
    expect(setPanelBleed(both, 'left', false, page).points[0].y).toBeCloseTo(0.61, 6);
    const thin = { ...panel, points: rectToPolygon(0, 0.1, 0.03, 0.8) };
    expect(setPanelBleed(thin, 'left', false, page)).toBe(thin);
  });

  it('旋转异形格按实际视觉方向计算出血，改变边距后仍贴合纸边', () => {
    const page = createInitialComicDraft();
    const panel = { ...createSingleFramePanel(), points: rectToPolygon(0.2, 0.2, 0.6, 0.5), rotation: 12 };
    const getPoints = (item: ComicPanel) => getPanelWorldPoints(item, page.width, page.height);
    const top = setPanelBleed(panel, 'top', true, page);
    expect(getPageBleedEdges(getPoints(top)).top).toBe(true);
    const [moved] = reflowPanelsToMargins([top], 0.04, 0.04, 0.08, 0.1, page.width, page.height);
    expect(getPageBleedEdges(getPoints(moved)).top).toBe(true);
    const shape = [{ x: 0, y: 0 }, { x: 0.8, y: 0.25 }, { x: 0.1, y: 0.7 }];
    const local = unrotatePanelPoints(shape, 20, page.width, page.height);
    const actual = getPoints({ ...panel, rotation: 20, points: local });
    shape.forEach((pt, index) => {
      expect(actual[index].x).toBeCloseTo(pt.x, 8);
      expect(actual[index].y).toBeCloseTo(pt.y, 8);
    });
  });

  it('换纸保留已出血坐标，缩纸不能把画格翻转或压扁', () => {
    const panel = { ...createSingleFramePanel(), points: rectToPolygon(0.6, 0.25, 0.4, 0.75) };
    const larger = rescalePanelOnCanvasResize(panel, 800, 1200, 1600, 2400);
    expect(larger.points).toEqual(rectToPolygon(0.3, 0.125, 0.7, 0.875));
    const smaller = rescalePanelOnCanvasResize(panel, 800, 1200, 400, 600);
    expect(smaller.points).toEqual(panel.points);
  });

  it('旋转出血格保存纸面内顶点，重导入并套用到横页或半页时恢复角度和纸边', () => {
    localStorage.clear();
    const page = createInitialComicDraft();
    const panel = { ...createSingleFramePanel(), points: rectToPolygon(0.2, 0.2, 0.6, 0.5), rotation: 12 };
    const top = setPanelBleed(panel, 'top', true, page);
    const [saved] = saveCustomComicTemplate('旋转出血', [{ ...top, rotationAspect: page.width / page.height }]);
    const coords = saved.panels[0].points.flatMap(pt => [pt.x, pt.y]);
    expect(Math.min(...coords)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...coords)).toBeLessThanOrEqual(1);
    const bundle = exportComicTemplatesBundle();
    localStorage.clear();
    const [imported] = importComicTemplatesBundle(bundle).templates;
    const [applied] = instantiateCustomTemplatePanels(imported, 1216, 832);
    expect(applied.rotation).toBe(12);
    expect(getPageBleedEdges(getPanelWorldPoints(applied, 1216, 832)).top).toBe(true);
    const [lower] = instantiateCustomTemplatePanels(imported, 1216, 832, 'bottom');
    expect(getPageBleedEdges(getPanelWorldPoints(lower, 1216, 832)).top).toBe(false);
    localStorage.clear();
  });
});

describe('出血预设与缩略图几何', () => {
  it.each(['bleed-slanted-4', 'bleed-inset', 'bleed-open-4'])('%s 预览与实际模板同形，改边距保留出血、无框和叠框', id => {
    const template = COMIC_LAYOUT_TEMPLATES.find(t => t.id === id)!;
    const preview = getBuiltinTemplatePreviewPanels(template);
    const panels = buildTemplatePanelsForScope(id);
    const adapted = buildTemplatePanelsForScope(id, 832, 1216, 14, 'full', {
      marginX: 0.09, marginY: 0.08, borderWidth: 5,
    });
    expect(preview).toHaveLength(template.panelCount);
    for (const [i, panel] of panels.entries()) {
      expect(preview[i].points).toEqual(panel.points);
      expect(getPageBleedEdges(adapted[i].points)).toEqual(getPageBleedEdges(panel.points));
      expect(isUsablePolygonPx(adapted[i].points.map(pt => ({ x: pt.x * 832, y: pt.y * 1216 })))).toBe(true);
    }
    if (id === 'bleed-slanted-4') {
      expect(getPageBleedEdges(panels[0].points)).toEqual({ top: true, left: true, right: true, bottom: false });
      expect(getPageBleedEdges(panels[3].points)).toEqual({ top: false, left: true, right: true, bottom: true });
      expect(panels[1].points[0].x).not.toBe(panels[1].points[3].x);
    } else if (id === 'bleed-inset') {
      expect(panels[0].points).toEqual(rectToPolygon(0, 0, 1, 1));
      expect(preview[1].inset).toBe(true);
      expect(adapted[1].inset).toBe(true);
    } else {
      expect(getPageBleedEdges(panels[0].points)).toEqual({ top: true, right: true, left: false, bottom: false });
      expect(preview[2].borderless).toBe(true);
      expect(adapted.map(p => p.borderWidth)).toEqual([5, 5, 0, 5]);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { buildStoryboardPanelsFromPlan } from '../../services/comic/comicStoryboardApply';
import { appendComicAnchor } from '../../services/comic/comicAnchorPlacement';
import { createInitialComicDraft, pointInPolygon } from '../../services/comic/comicGeometry';
import type { ComicAnchor } from '../../services/comic/comicTypes';

const make = (id: string, patch: Partial<ComicAnchor> = {}): ComicAnchor => ({
  id, kind: 'character', label: id, prompt: '', negativePrompt: '',
  enabled: true, autoPosition: true, x: 0.5, y: 0.5, ...patch,
});

describe('分镜新增定位点', () => {
  it('自动点均分，旧稿与手动点不移动，不修改原记录', () => {
    const page = createInitialComicDraft();
    const panel = page.panels[0];
    const first = appendComicAnchor(panel, make('1'), page);
    expect(first[0].x).toBe(0.5);
    const both = appendComicAnchor({ ...panel, anchors: first }, make('2'), page);
    expect(both.map(p => p.x)).toEqual([1 / 3, 2 / 3]);
    expect(first[0].x).toBe(0.5);
    const fixed = [make('1', { autoPosition: false }), make('2', { autoPosition: undefined, x: 0.25 })];
    const next = appendComicAnchor({ ...panel, anchors: fixed }, make('3'), page);
    expect(next.slice(0, 2)).toEqual(fixed);
    expect(next[2].x).not.toBe(0.5);
  });

  it('助手整页安排与保留现有画格时都避让显式坐标', () => {
    const page = createInitialComicDraft('single-splash');
    const script = { x: 0, y: 0, width: 1, height: 1, anchors: [
      { kind: 'character' as const, prompt: 'A', x: 0.5, y: 0.5 },
      { kind: 'character' as const, prompt: 'B' },
    ] };
    for (const preserveExistingPanels of [true, false]) {
      const result = buildStoryboardPanelsFromPlan(page, { preserveExistingPanels, panels: [script, script] });
      for (const panel of result.panels) {
        expect(panel.anchors[0]).toMatchObject({ x: 0.5, y: 0.5 });
        expect(panel.anchors[1]).not.toMatchObject({ x: 0.5, y: 0.5 });
      }
    }
  });

  it('三角格内的气泡始终在上半部，人物、气泡分开布置', () => {
    const page = createInitialComicDraft();
    const panel = page.panels[0];
    panel.points = [{ x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    panel.anchors = appendComicAnchor(panel, make('character'), page);
    const original = panel.anchors[0];
    for (let i = 0; i < 4; i++) panel.anchors = appendComicAnchor(panel, make(String(i), { kind: 'bubble' }), page);
    expect(panel.anchors[0]).toEqual(original);
    expect(panel.anchors.every(a => pointInPolygon(a, panel.points))).toBe(true);
    expect(panel.anchors.slice(1).every(a => a.y < 0.5)).toBe(true);
    expect(new Set(panel.anchors.map(a => [a.x, a.y].join(','))).size).toBe(5);
  });
});

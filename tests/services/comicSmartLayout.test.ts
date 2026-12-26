import { describe, expect, it } from 'vitest';
import {
  createSingleFramePanel,
  rectToPolygon,
  reflowPanelsToMargins,
  sortPanelsByReadingOrder,
} from '../../services/comic/comicGeometry';
import {
  DEFAULT_COMIC_PREFERENCES,
  normalizeComicPreferences,
  resolveDraftGutters,
  resolveDraftMargins,
} from '../../services/comic/comicPreferences';
import {
  computeOrthogonalSliceLine,
  divideNormalizedPolygonEqually,
  findEmptyRectAtPoint,
  isAxisAlignedRectangle,
  moveNormalizedEdgeWithLinkedSiblings,
  resizeNormalizedRectangleCorner,
  snapComicPanelDrag,
  snapSmartNewPanelPoint,
} from '../../services/comic/comicSnapping';
import type { ComicPanel } from '../../services/comic/comicTypes';

const makeRectPanel = (id: string, name: string, x: number, y: number, w: number, h: number, extra: Partial<ComicPanel> = {}): ComicPanel => ({
  id,
  name,
  points: rectToPolygon(x, y, w, h),
  rotation: 0,
  zIndex: 1,
  borderColor: '#111827',
  borderWidth: 3,
  backgroundColor: '#ffffff',
  prompt: '',
  negativePrompt: '',
  anchors: [],
  useCoords: true,
  ...extra,
});

describe('comic smart layout & preferences', () => {
  it.each(['move', 'vertex', 'edge'] as const)('拖动 %s 越过边距吸附纸边，退回安全区后恢复常规磁吸', kind => {
    const options = {
      kind, points: rectToPolygon(0.04, 0.2, 0.4, 0.5),
      index: kind === 'edge' ? 3 : 0,
      pageW: 1000, pageH: 1200, siblingPolygons: [],
      marginGuides: resolveDraftMargins({ marginX: 0.04, marginY: 0.06 }).bounds,
      constrainToMargins: true,
    };
    const snap = (x: number) => snapComicPanelDrag({ ...options, deltaNorm: { x, y: 0 } });
    const hit = snap(-0.019);
    expect(hit.delta.x).toBe(-0.04);
    expect(hit.guides.some(g => g.bleed && g.a.x === 0 && g.b.x === 0)).toBe(true);
    expect(snap(-0.017).delta.x).toBe(0);
    expect(snap(0.025).guides.some(g => g.bleed)).toBe(false);
    expect(snap(0.025).delta.x).toBeCloseTo(0.025);
    const unlocked = snapComicPanelDrag({
      ...options, enabled: false, deltaNorm: { x: -0.019, y: 0 },
    });
    expect(unlocked.delta.x).toBeCloseTo(-0.019);
    expect(unlocked.guides).toHaveLength(0);
  });

  it('新建画格按横纵独立边距吸附到角点，未进入吸附范围则保留边距约束', () => {
    const options = {
      pageW: 1000, pageH: 1200, siblingPolygons: [], gutterX: 14, gutterY: 14,
      marginGuides: resolveDraftMargins({ marginX: 0.04, marginY: 0.08 }).bounds,
      constrainToMargins: true,
    };
    const corner = snapSmartNewPanelPoint({ ...options, point: { x: 0.979, y: 0.04 } });
    expect(corner).toEqual({ point: { x: 1, y: 0 }, guideX: 1, guideY: 0 });
    const margin = snapSmartNewPanelPoint({ ...options, point: { x: 0.977, y: 0.05 } });
    expect(margin.point).toEqual({ x: 0.96, y: 0.08 });
    const free = snapSmartNewPanelPoint({ ...options, snapEnabled: false, point: { x: 0.99, y: 0 } });
    expect(free.point).toEqual({ x: 0.99, y: 0 });
  });

  it('normalizes preferences with RTL default and linked/unlinked margins & gutters', () => {
    const def = normalizeComicPreferences(null);
    expect(def.readingDirection).toBe('rtl');
    expect(def.constrainToMargins).toBe(true);
    expect(def.allowFreeVertexEdit).toBe(false);
    expect(def.defaultMarginX).toBe(DEFAULT_COMIC_PREFERENCES.defaultMarginX);

    const custom = normalizeComicPreferences({
      marginLinked: false,
      defaultMarginX: 0.06,
      defaultMarginY: 0.08,
      gutterLinked: false,
      defaultGutterX: 12,
      defaultGutterY: 22,
      readingDirection: 'ltr',
      exportScale: 2,
      exportFormat: 'webp',
    });
    expect(custom.defaultMarginX).toBe(0.06);
    expect(custom.defaultMarginY).toBe(0.08);
    expect(custom.defaultGutterX).toBe(12);
    expect(custom.defaultGutterY).toBe(22);
    expect(custom.readingDirection).toBe('ltr');
    expect(custom.exportScale).toBe(2);
    expect(custom.exportFormat).toBe('webp');
  });

  it('keeps rectangle corners strictly axis-aligned and clamped to page margins', () => {
    const rect = rectToPolygon(0.1, 0.1, 0.4, 0.3);
    expect(isAxisAlignedRectangle(rect)).toBe(true);

    const bounds = { minX: 0.05, minY: 0.05, maxX: 0.95, maxY: 0.95 };
    // Try dragging top-left corner past margin to (0.0, 0.0)
    const resized = resizeNormalizedRectangleCorner(rect, 0, { x: 0.0, y: 0.0 }, 832, 1216, bounds);
    expect(resized).not.toBeNull();
    expect(isAxisAlignedRectangle(resized!)).toBe(true);
    expect(resized![0].x).toBe(0.05);
    expect(resized![0].y).toBe(0.05);
    // Adjacent corners stay aligned (bottom-right stays fixed at 0.5, 0.4)
    expect(resized![1].y).toBe(0.05);
    expect(resized![3].x).toBe(0.05);
    expect(resized![2]).toEqual({ x: 0.5, y: 0.4 });
  });

  it('pushes and pulls adjacent sibling panel when dragging shared gutter edge', () => {
    const pageW = 1000;
    const pageH = 1000;
    const gutterX = 20; // 0.02 normalized
    const left = makeRectPanel('left', '左格', 0.04, 0.04, 0.45, 0.92); // right edge = 0.49
    const right = makeRectPanel('right', '右格', 0.51, 0.04, 0.45, 0.92); // left edge = 0.51 (gap = 0.02 = 20px)

    // Drag right edge (edgeIndex = 1) of left panel right by +0.05
    const res = moveNormalizedEdgeWithLinkedSiblings({
      targetId: left.id,
      origPoints: left.points,
      edgeIndex: 1,
      deltaNorm: { x: 0.05, y: 0.02 },
      siblings: [{ id: right.id, points: right.points }],
      pageW,
      pageH,
      gutterX,
      gutterY: 20,
      bounds: { minX: 0.04, minY: 0.04, maxX: 0.96, maxY: 0.96 },
      linkedResize: true,
    });

    expect(res).not.toBeNull();
    // Primary right edge moved 0.49 -> 0.54
    expect(res!.primaryPoints[1].x).toBeCloseTo(0.54, 3);
    expect(res!.primaryPoints[2].x).toBeCloseTo(0.54, 3);
    // Sibling left edge moved 0.51 -> 0.56 (gutter stays exact 20px!)
    expect(res!.siblingUpdates).toHaveLength(1);
    expect(res!.siblingUpdates[0].id).toBe('right');
    expect(res!.siblingUpdates[0].points[0].x).toBeCloseTo(0.56, 3);
    expect(res!.siblingUpdates[0].points[3].x).toBeCloseTo(0.56, 3);
  });

  it('locks orthogonal slice line horizontally or vertically and snaps to 1/2 midpoint', () => {
    const panel = rectToPolygon(0.04, 0.04, 0.92, 0.92);
    // Slightly crooked horizontal drag near vertical center (0.502)
    const slice = computeOrthogonalSliceLine({
      panelPoints: panel,
      startPt: { x: 0.1, y: 0.498 },
      currentPt: { x: 0.85, y: 0.505 },
      siblingPolygons: [],
      pageW: 832,
      pageH: 1216,
      snapEnabled: true,
    });
    expect(slice).not.toBeNull();
    expect(slice!.axis).toBe('horizontal');
    expect(slice!.snapLabel).toBe('1/2');
    expect(slice!.start.y).toBeCloseTo(0.5, 3);
    expect(slice!.end.y).toBeCloseTo(0.5, 3);
    expect(slice!.start.x).toBeCloseTo(0.04, 3);
    expect(slice!.end.x).toBeCloseTo(0.96, 3);
  });

  it('equally divides a panel into 2 or 3 crisp strips with exact gutter spacing', () => {
    const panel = rectToPolygon(0.04, 0.04, 0.92, 0.92);
    const thirds = divideNormalizedPolygonEqually(panel, 'horizontal', 3, 18, 832, 1216);
    expect(thirds).not.toBeNull();
    expect(thirds!).toHaveLength(3);
    expect(thirds!.every(p => isAxisAlignedRectangle(p))).toBe(true);
  });

  it('snaps new panel edges to sibling outward gutter and 1-click fills empty space', () => {
    const pageW = 1000;
    const pageH = 1000;
    const bounds = { minX: 0.04, minY: 0.04, maxX: 0.96, maxY: 0.96 };
    const topPanel = rectToPolygon(0.04, 0.04, 0.92, 0.42); // bottom = 0.46

    // Point near 0.46 + 0.02 (gutter 20px) = 0.48 snaps cleanly to 0.48
    const snapped = snapSmartNewPanelPoint({
      point: { x: 0.042, y: 0.483 },
      siblingPolygons: [topPanel],
      pageW,
      pageH,
      gutterX: 20,
      gutterY: 20,
      bounds,
      snapEnabled: true,
    });
    expect(snapped.point.x).toBe(0.04);
    expect(snapped.point.y).toBe(0.48);

    // 1-click in the lower empty half fills from y=0.48..0.96, x=0.04..0.96
    const filled = findEmptyRectAtPoint({
      point: { x: 0.5, y: 0.7 },
      siblingPolygons: [topPanel],
      pageW,
      pageH,
      gutterX: 20,
      gutterY: 20,
      bounds,
    });
    expect(filled).not.toBeNull();
    expect(filled!.x).toBeCloseTo(0.04, 3);
    expect(filled!.y).toBeCloseTo(0.48, 3);
    expect(filled!.width).toBeCloseTo(0.92, 3);
    expect(filled!.height).toBeCloseTo(0.48, 3);
  });

  it('sorts panels by RTL vs LTR reading order and reflows non-bleed panels to new margins', () => {
    const topLeft = makeRectPanel('tl', '第 1 格', 0.04, 0.04, 0.44, 0.44);
    const topRight = makeRectPanel('tr', '第 2 格', 0.52, 0.04, 0.44, 0.44);
    const bottom = makeRectPanel('b', '第 3 格', 0.04, 0.52, 0.92, 0.44);

    const rtl = sortPanelsByReadingOrder([topLeft, topRight, bottom], 'rtl');
    expect(rtl.map(p => p.id)).toEqual(['tr', 'tl', 'b']);
    expect(rtl.map(p => p.name)).toEqual(['第 1 格', '第 2 格', '第 3 格']);

    const ltr = sortPanelsByReadingOrder(rtl, 'ltr');
    expect(ltr.map(p => p.id)).toEqual(['tl', 'tr', 'b']);

    const single = createSingleFramePanel(0.04, 0.04);
    const bleed = makeRectPanel('bleed', '出血格', 0, 0, 1, 1, { bleed: true });
    const reflowed = reflowPanelsToMargins([single, bleed], 0.04, 0.04, 0.08, 0.1);
    expect(reflowed[0].points[0]).toEqual({ x: 0.08, y: 0.1 });
    expect(reflowed[0].points[2]).toEqual({ x: 0.92, y: 0.9 });
    // Bleed panel stays untouched at 0..1
    expect(reflowed[1].points[0]).toEqual({ x: 0, y: 0 });
    expect(reflowed[1].points[2]).toEqual({ x: 1, y: 1 });

    expect(resolveDraftMargins({ marginX: 0.06, marginY: 0.08 }).bounds).toEqual({
      minX: 0.06,
      minY: 0.08,
      maxX: 0.94,
      maxY: 0.92,
    });
    expect(resolveDraftGutters({ gutterPx: 14, gutterX: 12, gutterY: 20 })).toEqual({
      gutterX: 12,
      gutterY: 20,
    });
  });
});

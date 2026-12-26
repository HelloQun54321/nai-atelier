import { getPanelBoundingBox, pointInPolygon } from './comicGeometry';
import type { ComicAnchor, ComicPanel, ComicPoint } from './comicTypes';

/** 沿画格内部的水平截线选点，避免三角格和细长斜格在包围盒里取到格外。 */
function rowPoints(polygon: ComicPoint[], y: number, count: number): ComicPoint[] {
  const xs: number[] = [];
  polygon.forEach((p, i) => {
    const q = polygon[(i + 1) % polygon.length];
    if ((p.y > y) !== (q.y > y)) xs.push(p.x + (q.x - p.x) * (y - p.y) / (q.y - p.y));
  });
  xs.sort((a, b) => a - b);
  const result: ComicPoint[] = [];
  for (let k = 0; k + 1 < xs.length; k += 2) {
    for (let i = 1; i <= count; i++) {
      result.push({ x: xs[k] + (xs[k + 1] - xs[k]) * i / (count + 1), y });
    }
  }
  return result;
}

/** 仅为用户新增的默认定位点排布。手动、旧稿、外部导入及其他类型的点不移动。 */
export function appendComicAnchor(panel: ComicPanel, anchor: ComicAnchor, page: { width: number; height: number }): ComicAnchor[] {
  const anchors = [...panel.anchors, anchor];
  return anchor.autoPosition ? arrangeDefaultAnchors({ ...panel, anchors }, anchor.kind, page) : anchors;
}

export function arrangeDefaultAnchors(panel: ComicPanel, kind: ComicAnchor['kind'], page: { width: number; height: number }): ComicAnchor[] {
  const all = panel.anchors;
  if (kind !== 'character' && kind !== 'bubble') return all;
  const automatic = all.filter(a => a.enabled && a.autoPosition && a.kind === kind);
  if (!automatic.length) return all;
  const bounds = getPanelBoundingBox(panel.points, 1, 1);
  const polygon = panel.points.map(p => ({ x: (p.x - bounds.minX) / bounds.width, y: (p.y - bounds.minY) / bounds.height }));
  const taken: ComicPoint[] = all.filter(a => a.enabled && !automatic.includes(a));
  const bubble = kind === 'bubble';
  const w = bounds.width * page.width, h = bounds.height * page.height;
  const distance = (p: ComicPoint, q: ComicPoint) => Math.hypot((p.x - q.x) * w, (p.y - q.y) * h);
  const separation = (p: ComicPoint) => Math.min(...taken.map(q => distance(p, q)));
  const rows = Math.ceil(automatic.length / 4);
  const candidates = Array.from({ length: 9 }, (_, i) =>
    rowPoints(polygon, bubble ? 0.08 + 0.045 * i : 0.1 + 0.1 * i, 11)).flat();
  const placement = new Map<string, ComicPoint>();
  automatic.forEach((a, index) => {
    const row = Math.floor(index / 4);
    const count = Math.min(4, automatic.length - row * 4);
    const y = bubble ? (rows === 1 ? 0.18 : (row + 1) * 0.48 / (rows + 1)) : (row + 1) / (rows + 1);
    const ideal = { x: bubble && count === 1 ? 0.25 : (index % 4 + 1) / (count + 1), y };
    let choice = ideal;
    const minGap = Math.min(56, w / (count + 1) * 0.85, h * 0.24);
    if (!pointInPolygon(ideal, polygon) || separation(ideal) < minGap) {
      let cost = Infinity;
      for (const p of candidates) {
        const score = distance(ideal, p) + 8 * Math.max(0, minGap - separation(p));
        if (score < cost) { choice = p; cost = score; }
      }
    }
    placement.set(a.id, choice);
    taken.push(choice);
  });
  return all.map(a => placement.has(a.id) ? { ...a, ...placement.get(a.id) } : a);
}

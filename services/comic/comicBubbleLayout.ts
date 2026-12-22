import { requireBubbleIds } from './comicAgentLayout';
import { computeAutoFitFontSize, resolveComicFont, resolveComicTextWeight } from './comicArtwork';
import { resolveBubbleTextBox } from './comicAssets';
import { doesSegmentIntersectPolygon, getPanelBoundingBox, pointInPolygon, rotatePointAround } from './comicGeometry';
import { resolveEffectiveLayerProps } from './comicLayers';
import type { ComicBubbleItem, ComicPageDraft, ComicPoint } from './comicTypes';

// --- 内部统一用页面像素。气泡坐标为中心，避让框坐标为左上角。 ---
type Box = ComicPoint & { width: number; height: number };
type Obstacle = { box: Box; tail?: ComicPoint };
type Placement = Box & { fontSize: number; tailX?: number; tailY?: number };
const GAP = 8;
const MIN_FONT = 12;
const DEFAULT_FONT_SIZE = 22;

function bubbleFontSize(b: ComicBubbleItem) {
  return typeof b.fontSize === 'number' && Number.isFinite(b.fontSize) && b.fontSize > 0
    ? b.fontSize
    : DEFAULT_FONT_SIZE;
}

function isLayerVisible(page: ComicPageDraft, kind: 'bubble' | 'text', id: string) {
  const stack = page.layerStack || [];
  const node = stack.find(item => item.kind === kind && item.refId === id);
  if (node) {
    const props = resolveEffectiveLayerProps(node, stack);
    return props.visible && props.opacity > 0;
  }
  return kind === 'bubble' ? page.layers?.bubbles?.visible !== false : true;
}
const corners = ({ x, y, width, height }: Box) => [
  { x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height },
];
const centered = (p: ComicPoint, width: number, height: number): Box => ({ x: p.x - width / 2, y: p.y - height / 2, width, height });
const center = (r: Box) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const distance = (a: ComicPoint, b: ComicPoint) => Math.hypot(a.x - b.x, a.y - b.y);

function envelope(p: ComicPoint, width: number, height: number, rotation: number, padding: number) {
  const rad = rotation * Math.PI / 180;
  const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
  return centered(p, width * c + height * s + padding * 2, width * s + height * c + padding * 2);
}

function point(page: ComicPageDraft, p: ComicPoint) {
  return { x: p.x * page.width, y: p.y * page.height };
}

function panelFor(page: ComicPageDraft, origin: ComicPoint) {
  const polygons = page.creationMode === 'ai-page'
    ? [...page.aiPage.guidePanels].sort((a, b) => Number(!!b.inset) - Number(!!a.inset))
      .map(panel => (panel.points?.length ? panel.points : corners(panel)).map(p => point(page, p)))
    : [...page.panels].sort((a, b) => b.zIndex - a.zIndex).map(panel => {
      const points = panel.points.map(p => point(page, p));
      const { cx: x, cy: y } = getPanelBoundingBox(points, 1, 1);
      return points.map(p => rotatePointAround(p, { x, y }, panel.rotation));
    });
  if (!polygons.length) return corners({ x: 0, y: 0, width: page.width, height: page.height });
  return polygons.find(poly => pointInPolygon(origin, poly));
}

// 四角在格内还不足以排除凹多边形的缺口。
function inside(box: Box, panel: ComicPoint[], page: ComicPageDraft) {
  if (box.x < 0 || box.y < 0 || box.x + box.width > page.width || box.y + box.height > page.height) return false;
  const rect = corners(box);
  return pointInPolygon(rect[0], panel) && !panel.some((p, i) => doesSegmentIntersectPolygon(p, panel[(i + 1) % panel.length], rect));
}

function readHints(page: ComicPageDraft, ids: string[], { avoid = [], speakers = [] }: Record<string, unknown>) {
  if (!Array.isArray(avoid) || avoid.length > 100 || !Array.isArray(speakers) || speakers.length > ids.length) throw new Error('请检查避让框和说话者数组');
  const unit = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
  const obstacles: Obstacle[] = avoid.map(r => {
    if (!unit(r?.x) || !unit(r.y) || !unit(r.width) || !unit(r.height) || !r.width || !r.height || r.x + r.width > 1 || r.y + r.height > 1) {
      throw new Error('避让框需用整页 0..1 的左上角与正宽高，不能越界');
    }
    return { box: { ...point(page, r), width: r.width * page.width, height: r.height * page.height } };
  });
  const targets = new Map<string, ComicPoint>();
  for (const p of speakers) {
    if (!ids.includes(p?.id) || targets.has(p.id) || !unit(p.x) || !unit(p.y)) throw new Error('说话者需指定唯一的目标气泡 ID 和整页 0..1 坐标');
    const target = point(page, p);
    targets.set(p.id, target);
    obstacles.push({ box: centered(target, GAP * 2, GAP * 2) });
  }
  return { obstacles, targets, avoidCount: avoid.length };
}

// --- 先测台词，再用画布与导出共用的字号算法复核 ---
function sizeOptions(b: ComicBubbleItem, page: ComicPageDraft, ctx?: CanvasRenderingContext2D | null) {
  const vertical = b.writingMode === 'vertical';
  const lines = b.text.trim().split('\n');
  const requested = Math.round(Math.max(MIN_FONT, Math.min(512, bubbleFontSize(b))));
  const min = Math.min(requested, Math.max(MIN_FONT, Math.round(Math.min(page.width, page.height) / 80)));
  const font = resolveComicFont(b.fontFamily);
  const custom = b.customImageUrl && Number.isFinite(b.width) && Number.isFinite(b.height) && b.width > 0 && b.height > 0;
  const aspect = custom ? b.width * page.width / (b.height * page.height) : vertical ? 0.72 : 1.65;
  const safe = resolveBubbleTextBox(b, 0, 0, 500, 500);
  const options: { width: number; height: number; fontSize: number; shapeCost: number }[] = [];
  for (const fontSize of new Set([requested, Math.max(min, Math.round(requested * 0.85)), Math.max(min, Math.round(requested * 0.68)), min])) {
    if (ctx?.measureText) ctx.font = `${resolveComicTextWeight(font)} ${fontSize}px ${font.cssFamily}`;
    const lengths = lines.map(line => {
      if (vertical) return Math.max(1, line.length) * 1.08;
      const estimate = Array.from(line).reduce((total, ch) => total + (ch.charCodeAt(0) < 128 ? 0.56 : 1.02), 0);
      return Math.max(1, estimate, (ctx?.measureText?.(line).width || 0) / fontSize);
    });
    const longest = Math.max(...lengths) * fontSize;
    const ideal = Math.sqrt(lengths.reduce((a, n) => a + n, 0) * 1.26 * (vertical ? 1 / aspect : aspect));
    for (const factor of [1, 0.68, 1.5, 2.2, 0.45]) {
      const span = Math.max(2, Math.ceil(ideal * factor));
      const capacity = vertical ? Math.max(1, Math.floor(span / 1.08)) * 1.08 : span;
      const cross = lengths.reduce((n, length) => n + Math.ceil(length / capacity), 0) * 1.26;
      let width = Math.ceil((vertical ? cross : span) * fontSize / (safe.width / 1000 * 0.72)) + 2;
      let height = Math.ceil((vertical ? span : cross) * fontSize / (safe.height / 1000 * 0.72)) + 2;
      // 短句只差一个字就能整行放下时，给句末标点留出空间。
      const available = vertical ? height * safe.height / 1000 : width * safe.width / 1000;
      if (longest > available && longest - available <= fontSize * 1.1) {
        if (vertical) height = Math.ceil(longest * 1000 / safe.height) + 2;
        else width = Math.ceil(longest * 1000 / safe.width) + 2;
      }
      if (custom) {
        width = Math.max(width, height * aspect);
        height = width / aspect;
      }
      if (width > page.width || height > page.height) continue;
      const box = resolveBubbleTextBox(b, 0, 0, width / 2, height / 2);
      if (computeAutoFitFontSize(b.text, fontSize, box.width, box.height, b.writingMode) !== fontSize) continue;
      // 只按面积和移动距离评分会把竖排挤成横条。用实际像素比例衡量偏差。
      const shapeCost = custom ? 0 : 0.4 * Math.abs(Math.log(width / height / aspect));
      options.push({ width, height, fontSize, shapeCost });
    }
  }
  return options;
}

function visibleTail(b: ComicBubbleItem) {
  return b.hasTail && !b.customImageUrl && b.fillColor && b.fillColor !== 'transparent';
}

// 尾尖只指向说话者，不延伸到脸上。未提供说话者时沿用原方向。
function tailTip(p: ComicPoint, box: Box, target: ComicPoint, panel: ComicPoint[], obstacles: Obstacle[], page: ComicPageDraft) {
  const dx = target.x - p.x, dy = target.y - p.y;
  const length = Math.hypot(dx, dy);
  if (!length) return;
  const edge = 0.5 / Math.max(Math.abs(dx) / box.width, Math.abs(dy) / box.height);
  for (const extra of [42, 24, 10]) {
    const scale = Math.min(edge + extra / length, 1);
    if (scale <= edge) continue;
    const tip = { x: p.x + dx * scale, y: p.y + dy * scale };
    const corridor = centered({ x: (tip.x + p.x) / 2, y: (tip.y + p.y) / 2 }, Math.abs(tip.x - p.x) + GAP, Math.abs(tip.y - p.y) + GAP);
    if (!inside(corridor, panel, page) || obstacles.some(o => overlaps(corridor, o.box))) continue;
    return tip;
  }
}

function place(page: ComicPageDraft, b: ComicBubbleItem, obstacles: Obstacle[], speaker?: ComicPoint, ctx?: CanvasRenderingContext2D | null, signal?: AbortSignal) {
  const origin = point(page, b);
  const panel = panelFor(page, origin);
  if (!panel) throw new Error(`气泡 ${b.id} 中心不在画格内，请先移入目标格`);
  const bounds = getPanelBoundingBox(panel, 1, 1);
  const oldTail = point(page, { x: b.tailX, y: b.tailY });
  const direction = { x: oldTail.x - origin.x, y: oldTail.y - origin.y };
  const diagonal = Math.hypot(bounds.width, bounds.height);
  const directionLength = Math.hypot(direction.x, direction.y);
  let best: { score: number; placement: Placement; obstacle: Obstacle } | undefined;
  for (const size of sizeOptions(b, page, ctx)) {
    signal?.throwIfAborted();
    const { width, height, fontSize } = size;
    const footprint = envelope(origin, width, height, b.rotation, GAP + b.strokeWidth);
    const roomX = bounds.width - footprint.width - 2, roomY = bounds.height - footprint.height - 2;
    if (roomX < 0 || roomY < 0) continue;
    const baseScore = size.shapeCost + 2 * (1 - fontSize / Math.max(MIN_FONT, bubbleFontSize(b))) + 0.25 * width * height / (bounds.width * bounds.height);
    if (best && baseScore >= best.score) continue;
    const candidates = [origin];
    for (let row = 0; row <= 10; row++) {
      signal?.throwIfAborted();
      for (let col = 0; col <= 10; col++) {
        candidates.push({ x: bounds.minX + 1 + footprint.width / 2 + roomX * col / 10, y: bounds.minY + 1 + footprint.height / 2 + roomY * row / 10 });
      }
    }
    for (const p of candidates) {
      // 优先放在说话者这一侧，避免左右角色的气泡互换位置。
      const speakerCost = speaker ? (0.45 * distance(p, speaker) + Math.abs(p.x - speaker.x)) / diagonal : 0;
      const score = baseScore + distance(p, origin) / diagonal + speakerCost;
      if (best && score >= best.score) continue;
      const box = centered(p, footprint.width, footprint.height);
      if (!inside(box, panel, page)) continue;
      if (obstacles.some(o => overlaps(o.box, box) || (o.tail && doesSegmentIntersectPolygon(center(o.box), o.tail, corners(box))))) continue;
      let tail: ComicPoint | undefined;
      if (visibleTail(b)) {
        const scale = diagonal / (directionLength || 1);
        const target = speaker ?? { x: p.x + direction.x * scale, y: p.y + direction.y * scale };
        tail = !speaker && directionLength < 1 ? p : tailTip(p, box, target, panel, obstacles, page);
        if (!tail) continue;
      }
      const placement: Placement = { x: p.x / page.width, y: p.y / page.height, width: width / page.width, height: height / page.height, fontSize,
        ...(tail ? { tailX: tail.x / page.width, tailY: tail.y / page.height } : {}) };
      best = { score, placement, obstacle: { box, tail } };
    }
  }
  if (!best) throw new Error(`气泡 ${b.id} 在当前格没有足够空间，请缩短台词或调整避让范围；整批未写入`);
  return best;
}

export function bubbleLayoutBlocker(page: ComicPageDraft, b: ComicBubbleItem) {
  const stack = page.layerStack || [];
  const node = stack.find(n => n.kind === 'bubble' && n.refId === b.id);
  const props = node ? resolveEffectiveLayerProps(node, stack) : page.layers.bubbles;
  if (props.locked || !props.visible || ('opacity' in props && props.opacity <= 0)) return '已锁定或隐藏';
  if (!b.text.trim()) return '没有台词';
  if (b.text.length > 2000) return '台词过长，请拆分';
  if (!b.customImageUrl && b.fillColor === 'transparent' && (!b.strokeWidth || b.strokeColor === 'transparent')) {
    return '透明嵌字，请保留原图位置并单独调整字号';
  }
}

export function planComicBubbles(
  page: ComicPageDraft,
  args: Record<string, unknown>,
  ctx?: CanvasRenderingContext2D | null,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  if (args.pageId !== page.id) throw new Error('当前页与目标页不同，请重新读取漫画页');
  const ids = requireBubbleIds(args.ids);
  const { obstacles, targets, avoidCount } = readHints(page, ids, args);
  signal?.throwIfAborted();
  const selected = ids.map(id => {
    const b = page.bubbles.find(item => item.id === id);
    if (!b) throw new Error(`找不到气泡 ${id}`);
    const reason = bubbleLayoutBlocker(page, b);
    if (reason) throw new Error(`气泡 ${id}：${reason}`);
    return b;
  });
  for (const b of page.bubbles) {
    if (ids.includes(b.id)) continue;
    // 隐藏图层、空文本与零尺寸元素不参与避让，避免不可见内容把气泡挤出画格。
    if (!b.text.trim() || !isLayerVisible(page, 'bubble', b.id)) continue;
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
    if (!Number.isFinite(b.width) || !Number.isFinite(b.height) || b.width <= 0 || b.height <= 0) continue;
    const box = envelope(point(page, b), b.width * page.width, b.height * page.height, b.rotation, b.strokeWidth);
    obstacles.push({ box, tail: visibleTail(b) ? point(page, { x: b.tailX, y: b.tailY }) : undefined });
  }
  for (const t of page.texts) {
    if (typeof t.text !== 'string' || !t.text.trim() || !isLayerVisible(page, 'text', t.id)) continue;
    if (!Number.isFinite(t.x) || !Number.isFinite(t.y)) continue;
    if (typeof t.fontSize !== 'number' || !Number.isFinite(t.fontSize) || t.fontSize <= 0) continue;
    const lines = t.text.split('\n');
    const long = Math.max(...lines.map(line => line.length)) * t.fontSize, short = lines.length * t.fontSize * 1.26;
    const vertical = t.writingMode === 'vertical';
    const rotation = Number.isFinite(t.rotation) ? t.rotation : 0;
    obstacles.push({ box: envelope(point(page, t), vertical ? short : long, vertical ? long : short, rotation, 0) });
  }
  // 先安放长台词，后续气泡避让已选位置。全部成功才返回写入参数。
  const items = selected.sort((a, b) => b.text.length - a.text.length).map(b => {
    signal?.throwIfAborted();
    const { placement, obstacle } = place(page, b, obstacles, targets.get(b.id), ctx, signal);
    obstacles.push(obstacle);
    return { kind: 'bubble', id: b.id, ...placement };
  });
  return { pageId: page.id, items, avoidCount, speakerIds: [...targets.keys()] };
}

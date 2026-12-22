import { createUuid } from '../id';
import { COMIC_BUBBLE_SHAPES } from './comicArtwork';
import { resolveEffectiveLayerProps } from './comicLayers';
import type { ComicBubbleItem, ComicPageDraft, ComicTextItem } from './comicTypes';

const MAX_LAYER_TEXT_LENGTH = 2000;

function numberIn(value: unknown, min: number, max: number, field: string) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(field + ' 超出范围 ' + min + '..' + max);
  }
  return value;
}

function bubbleColor(value: unknown, field: 'fillColor' | 'strokeColor' | 'textColor') {
  if (field !== 'textColor' && value === 'transparent') return value;
  if (typeof value !== 'string' || !/^#[\da-f]{6}$/i.test(value)) throw new Error(`${field} 需要 #RRGGBB 颜色`);
  return value;
}

const bubbleStyleKeys = new Set(['shape', 'width', 'height', 'fontSize', 'fillColor', 'strokeColor', 'textColor', 'strokeWidth']);

export function requireBubbleIds(ids: unknown): string[] {
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some(id => typeof id !== 'string' || !id.trim())) {
    throw new Error('请提供 1 至 100 个已有气泡 ID');
  }
  return [...new Set(ids)];
}

// --- 样式命令只定位已有气泡，不接受台词、坐标或新建操作 ---
export function bubbleStyleLayout({ pageId, ids, style }: Record<string, unknown>) {
  if (!style || typeof style !== 'object' || Array.isArray(style) || !Object.keys(style).length) throw new Error('请提供气泡样式 style');
  for (const [key, value] of Object.entries(style)) {
    if (!bubbleStyleKeys.has(key) || value == null) throw new Error(`无效的气泡样式字段：${key}`);
  }
  return { pageId, items: requireBubbleIds(ids).map(id => ({ ...style, kind: 'bubble', id })) };
}

export function applyComicLayout(page: ComicPageDraft, args: Record<string, unknown>, font: string) {
  if (page.id !== args.pageId) throw new Error('当前页与目标页不同，请先用 switch_comic_page 切换到目标页');
  if (!Array.isArray(args.items) || !args.items.length || args.items.length > 100) throw new Error('请提供 1 至 100 个嵌字操作');
  const bubbles: ComicBubbleItem[] = [...page.bubbles], texts: ComicTextItem[] = [...page.texts];
  const ids: string[] = [];
  for (const item of args.items) {
    if (!item || !['bubble', 'text'].includes(item.kind)) throw new Error('图层类型应为 bubble 或 text');
    const bubble = item.kind === 'bubble';
    const old = (bubble ? bubbles : texts).find(layer => layer.id === item.id);
    if (item.id !== undefined && !old) throw new Error('找不到指定图层');
    const stack = page.layerStack || [];
    const node = old && stack.find(layer => layer.kind === item.kind && layer.refId === old.id);
    if (node && resolveEffectiveLayerProps(node, stack).locked) throw new Error('图层已锁定');
    const id = old?.id ?? createUuid();
    const x = numberIn(item.x === undefined ? old?.x : item.x, 0, 1, 'x');
    const y = numberIn(item.y === undefined ? old?.y : item.y, 0, 1, 'y');
    const text = item.text === undefined ? old?.text : item.text;
    if (typeof text !== 'string') throw new Error('新增图层需要 text');
    if (text.length > MAX_LAYER_TEXT_LENGTH) throw new Error(`图层文字最多 ${MAX_LAYER_TEXT_LENGTH} 个字符`);
    const writingMode = item.writingMode ?? old?.writingMode ?? (bubble ? 'vertical' : 'horizontal');
    if (!['horizontal', 'vertical'].includes(writingMode)) throw new Error('无效的书写方向');
    const fontSize = numberIn(item.fontSize ?? old?.fontSize ?? (bubble ? 22 : 38), 1, 512, 'fontSize');
    const common = { id, x, y, text, writingMode, fontSize };
    if (bubble) {
      const index = bubbles.findIndex(layer => layer.id === id);
      const previous = index < 0 ? undefined : bubbles[index];
      const shapeId = item.shape === undefined ? previous?.shape ?? 'soft' : item.shape;
      const shape = COMIC_BUBBLE_SHAPES.find(meta => meta.id === shapeId);
      if (!shape) throw new Error('未知气泡形状');
      if (previous?.customImageUrl && item.shape === undefined && (item.fillColor !== undefined || item.strokeColor !== undefined || item.strokeWidth !== undefined)) {
        throw new Error(`气泡 ${id} 使用图片底图，不能直接改填色或边框；换成内置气泡需明确指定 shape`);
      }
      const layer: ComicBubbleItem = {
        rotation: 0, fontFamily: font, ...previous, ...common,
        ...(item.shape !== undefined && (previous?.customImageUrl || previous?.customAssetId)
          ? { customImageUrl: undefined, customAssetId: undefined } : {}),
        shape: shape.id, hasTail: shape.supportsTail && (previous?.hasTail ?? true),
        fillColor: item.fillColor === undefined ? previous?.fillColor ?? '#ffffff' : bubbleColor(item.fillColor, 'fillColor'),
        strokeColor: item.strokeColor === undefined ? previous?.strokeColor ?? '#111827' : bubbleColor(item.strokeColor, 'strokeColor'),
        textColor: item.textColor === undefined ? previous?.textColor ?? '#111827' : bubbleColor(item.textColor, 'textColor'),
        strokeWidth: item.strokeWidth === undefined ? previous?.strokeWidth ?? 3 : numberIn(item.strokeWidth, 0, 10, 'strokeWidth'),
        width: numberIn(item.width ?? previous?.width ?? 0.28, 0.001, 1, 'width'),
        height: numberIn(item.height ?? previous?.height ?? 0.15, 0.001, 1, 'height'),
        tailX: numberIn(item.tailX ?? previous?.tailX ?? Math.min(1, x + 0.08), 0, 1, 'tailX'),
        tailY: numberIn(item.tailY ?? previous?.tailY ?? Math.min(1, y + 0.12), 0, 1, 'tailY'),
      };
      if (index < 0) bubbles.push(layer);
      else bubbles[index] = layer;
    } else {
      const index = texts.findIndex(layer => layer.id === id);
      const layer: ComicTextItem = { rotation: 0, fontFamily: font, bold: true, color: '#111827', strokeColor: '#ffffff', ...(index < 0 ? undefined : texts[index]), ...common };
      if (index < 0) texts.push(layer);
      else texts[index] = layer;
    }
    ids.push(id);
  }
  return { next: { ...page, bubbles, texts }, ids };
}

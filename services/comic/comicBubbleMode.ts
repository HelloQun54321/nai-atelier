import { createUuid } from '../id';
import { COMIC_ANCHOR_HARD_LIMIT } from './comicPromptBuilder';
import { getPanelBoundingBox, hitTestPanel, toPanelLocalPoint } from './comicGeometry';
import type { ComicAnchor, ComicBubbleItem, ComicPageDraft, ComicPanel, ComicPoint } from './comicTypes';

/** 新建气泡的默认占位台词：未改写的占位文本转气泡定位时按空泡处理。 */
const BUBBLE_CREATE_PLACEHOLDER = '输入台词…';

/** 气泡定位点安全区：与新增气泡定位点一致，限定画格上半区（y 0.15..0.35）。 */
const AI_BUBBLE_SAFE_X_MIN = 0.15;
const AI_BUBBLE_SAFE_X_MAX = 0.85;
const AI_BUBBLE_SAFE_Y_MIN = 0.15;
const AI_BUBBLE_SAFE_Y_MAX = 0.35;
/** 与原手工气泡位置或已有定位点过近时的错开候选位（仍在上半区安全区内）。 */
const AI_BUBBLE_FALLBACK_SLOTS: ReadonlyArray<ComicPoint> = [
  { x: 0.25, y: 0.18 },
  { x: 0.75, y: 0.18 },
  { x: 0.5, y: 0.26 },
  { x: 0.25, y: 0.32 },
  { x: 0.75, y: 0.32 },
];
const ANCHOR_SLOT_MIN_DISTANCE = 0.18;

/** 查找手工气泡已转换出的气泡定位点；定位点被删除后视为未转换，可再次转换。 */
export const resolveBubbleConvertedAnchor = (
  page: Pick<ComicPageDraft, 'panels'>,
  bubble: Pick<ComicBubbleItem, 'convertedAnchorId'>,
): ComicAnchor | undefined => {
  const anchorId = bubble.convertedAnchorId;
  if (!anchorId) return undefined;
  for (const panel of page.panels) {
    const anchor = panel.anchors.find(item => item.id === anchorId && item.kind === 'bubble');
    if (anchor) return anchor;
  }
  return undefined;
};

/** 在 AI 出气泡模式下仍待处理（未转换）的历史手工气泡。 */
export const getPendingAiBubbleConversions = (
  page: Pick<ComicPageDraft, 'panels' | 'bubbles' | 'dialogueMode'>,
): ComicBubbleItem[] => {
  if (page.dialogueMode !== 'ai-bubble') return [];
  return page.bubbles.filter(bubble => !resolveBubbleConvertedAnchor(page, bubble));
};

/** 找到气泡所属画格：优先取中心命中的画格（含旋转），否则取包围盒中心最近的画格。 */
const findPanelForBubble = (
  page: Pick<ComicPageDraft, 'panels' | 'width' | 'height'>,
  bubble: Pick<ComicBubbleItem, 'x' | 'y'>,
): ComicPanel | undefined => {
  const center = { x: bubble.x, y: bubble.y };
  const hit = page.panels.find(panel => hitTestPanel(center, panel, page.width, page.height));
  if (hit) return hit;
  let closest: ComicPanel | undefined;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (const panel of page.panels) {
    if (!panel.points.length) continue;
    const bounds = getPanelBoundingBox(panel.points, 1, 1);
    const distance = Math.hypot(center.x - bounds.cx, center.y - bounds.cy);
    if (distance < closestDistance) {
      closestDistance = distance;
      closest = panel;
    }
  }
  return closest;
};

const normalizeAnchorBubbleText = (text: string): string => {
  const trimmed = text.trim();
  return !trimmed || trimmed === BUBBLE_CREATE_PLACEHOLDER ? '' : text;
};

const pickAnchorPosition = (
  page: Pick<ComicPageDraft, 'width' | 'height'>,
  panel: ComicPanel,
  bubble: Pick<ComicBubbleItem, 'x' | 'y'>,
): ComicPoint => {
  const existing = panel.anchors.filter(anchor => anchor.kind === 'bubble');
  const bounds = getPanelBoundingBox(panel.points, 1, 1);
  const local = toPanelLocalPoint({ x: bubble.x, y: bubble.y }, panel, page.width, page.height);
  const localX = Math.min(
    AI_BUBBLE_SAFE_X_MAX,
    Math.max(AI_BUBBLE_SAFE_X_MIN, (local.x - bounds.minX) / Math.max(1e-6, bounds.width)),
  );
  const localY = Math.min(
    AI_BUBBLE_SAFE_Y_MAX,
    Math.max(AI_BUBBLE_SAFE_Y_MIN, (local.y - bounds.minY) / Math.max(1e-6, bounds.height)),
  );
  const tooClose = (point: ComicPoint) => existing.some(anchor => Math.hypot(anchor.x - point.x, anchor.y - point.y) < ANCHOR_SLOT_MIN_DISTANCE);
  const preferred = { x: localX, y: localY };
  if (!tooClose(preferred)) return preferred;
  const freeSlot = AI_BUBBLE_FALLBACK_SLOTS.find(slot => !tooClose(slot));
  return freeSlot || AI_BUBBLE_FALLBACK_SLOTS[existing.length % AI_BUBBLE_FALLBACK_SLOTS.length];
};

const createConvertedAnchor = (
  page: Pick<ComicPageDraft, 'width' | 'height'>,
  panel: ComicPanel,
  bubble: ComicBubbleItem,
): ComicAnchor => {
  const bubbleCount = panel.anchors.filter(anchor => anchor.kind === 'bubble').length;
  const position = pickAnchorPosition(page, panel, bubble);
  return {
    id: createUuid(),
    kind: 'bubble',
    label: `气泡 ${bubbleCount + 1}`,
    prompt: '',
    negativePrompt: '',
    x: position.x,
    y: position.y,
    enabled: true,
    bubbleShape: undefined,
    bubbleText: normalizeAnchorBubbleText(bubble.text),
    bubbleWritingMode: 'vertical',
  };
};

export interface ComicBubbleConversionResult {
  next: ComicPageDraft;
  convertedBubbleIds: string[];
  skippedBubbleIds: string[];
}

/**
 * 将历史手工气泡转为气泡定位点（保留原手工气泡并记下 convertedAnchorId，切回后期模式可原样恢复）。
 * 未指定 bubbleIds 时转换全部未转气泡；定位点已达硬上限或页面没有画格时跳过该气泡。
 */
export const convertBubblesToAnchors = (
  page: ComicPageDraft,
  bubbleIds?: ReadonlyArray<string>,
): ComicBubbleConversionResult => {
  const idFilter = bubbleIds ? new Set(bubbleIds) : null;
  const targets = page.bubbles.filter(bubble => (
    (!idFilter || idFilter.has(bubble.id))
    && !resolveBubbleConvertedAnchor(page, bubble)
  ));
  if (targets.length === 0) {
    return { next: page, convertedBubbleIds: [], skippedBubbleIds: [] };
  }

  const panels = page.panels.map(panel => ({ ...panel, anchors: [...panel.anchors] }));
  const bubbles = page.bubbles.map(bubble => ({ ...bubble }));
  const convertedBubbleIds: string[] = [];
  const skippedBubbleIds: string[] = [];

  for (const target of targets) {
    const workingPage = { ...page, panels };
    const panel = findPanelForBubble(workingPage, target);
    if (!panel) {
      skippedBubbleIds.push(target.id);
      continue;
    }
    const panelIndex = panels.findIndex(item => item.id === panel.id);
    if (panelIndex < 0 || panels[panelIndex].anchors.length >= COMIC_ANCHOR_HARD_LIMIT) {
      skippedBubbleIds.push(target.id);
      continue;
    }
    const anchor = createConvertedAnchor(workingPage, panels[panelIndex], target);
    panels[panelIndex].anchors = [...panels[panelIndex].anchors, anchor];
    const bubbleIndex = bubbles.findIndex(item => item.id === target.id);
    if (bubbleIndex >= 0) {
      bubbles[bubbleIndex] = { ...bubbles[bubbleIndex], convertedAnchorId: anchor.id };
    }
    convertedBubbleIds.push(target.id);
  }

  if (convertedBubbleIds.length === 0) {
    return { next: page, convertedBubbleIds: [], skippedBubbleIds };
  }
  return {
    next: { ...page, panels, bubbles },
    convertedBubbleIds,
    skippedBubbleIds,
  };
};

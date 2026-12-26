import { createUuid } from '../id';
import { arrangeDefaultAnchors } from './comicAnchorPlacement';
import { COMIC_BUBBLE_SHAPES } from './comicArtwork';
import {
  clampAnchorCoord,
  getPanelBoundingBox,
  normalizeComicDialogueMode,
  pointInPolygon,
  polygonArea,
  rectToPolygon,
} from './comicGeometry';
import { DEFAULT_COMIC_PREFERENCES } from './comicPreferences';
import { COMIC_ANCHOR_HARD_LIMIT } from './comicPromptBuilder';
import type {
  ComicAiLayoutLockMode,
  ComicAnchor,
  ComicAnchorKind,
  ComicBookCastMember,
  ComicBubbleShape,
  ComicDialogueMode,
  ComicPageDraft,
  ComicPanel,
  ComicPoint,
} from './comicTypes';

const LOCAL_ANCHOR_MIN = 0.06;
const LOCAL_ANCHOR_MAX = 0.94;
const VALID_BUBBLE_SHAPES = new Set<string>(COMIC_BUBBLE_SHAPES.map(item => item.id));

export interface ComicApplyStoryboardGuidePanelInput {
  id?: string;
  label?: string;
  name?: string;
  summary?: string;
  visualNote?: string;
  prompt?: string;
  negativePrompt?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  points?: ComicPoint[];
  bleed?: boolean;
  inset?: boolean;
  borderless?: boolean;
  fillColor?: string;
  customAssetId?: string;
  aiPromptTags?: string;
  aiDescription?: string;
  meta?: Record<string, unknown>;
}

export interface ComicApplyStoryboardAnchorInput {
  id?: string;
  /** 仅 character / bubble 为正式类型，其余历史类型原样保留但不会自动生成。 */
  kind?: ComicAnchorKind | string;
  label?: string;
  prompt?: string;
  negativePrompt?: string;
  x?: number;
  y?: number;
  enabled?: boolean;
  bubbleShape?: ComicBubbleShape | string;
  bubbleText?: string;
  bubbleWidth?: number;
  bubbleHeight?: number;
  bubbleTailX?: number;
  bubbleTailY?: number;
  bubbleWritingMode?: 'horizontal' | 'vertical';
  bubbleFontSize?: number;
  castId?: string;
  sourceCharacterId?: string;
  customAssetId?: string;
  aiPromptTags?: string;
  aiDescription?: string;
  meta?: Record<string, unknown>;
}

export interface ComicApplyStoryboardPanelInput extends ComicApplyStoryboardGuidePanelInput {
  anchors?: ComicApplyStoryboardAnchorInput[];
}

export interface ComicApplyStoryboardInput {
  title?: string;
  layoutHint?: string;
  guidePanels?: ComicApplyStoryboardGuidePanelInput[];
  anchors?: ComicApplyStoryboardAnchorInput[];
  panels?: ComicApplyStoryboardPanelInput[];
  preserveExistingPanels?: boolean;
  dialogueMode?: ComicDialogueMode | string;
  layoutLockMode?: ComicAiLayoutLockMode | string;
}

export interface ComicStoryboardApplyResult {
  panels: ComicPanel[];
  panelCount: number;
  anchorCount: number;
  title?: string;
  layoutLockMode?: ComicAiLayoutLockMode;
  dialogueMode: ComicDialogueMode;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const round4 = (value: number): number => Math.round(value * 10000) / 10000;
const round3 = (value: number): number => Math.round(value * 1000) / 1000;

const readFiniteNumber = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return undefined;
};

const clampNumber = (value: unknown, min: number, max: number, fallback: number): number => {
  const num = readFiniteNumber(value);
  if (num === undefined) return fallback;
  return Math.min(max, Math.max(min, num));
};

const clampLocalAnchorCoord = (value: number): number => {
  const safe = Number.isFinite(value) ? value : 0.5;
  return round3(Math.min(LOCAL_ANCHOR_MAX, Math.max(LOCAL_ANCHOR_MIN, safe)));
};

const clampPageAnchorCoord = (value: unknown, fallback = 0.5): number => {
  const num = readFiniteNumber(value);
  return clampAnchorCoord(num === undefined ? fallback : num);
};

const normalizePoints = (points: unknown): ComicPoint[] | null => {
  if (!Array.isArray(points) || points.length < 3) return null;
  const cleaned: ComicPoint[] = [];
  for (const item of points) {
    if (!item || typeof item !== 'object') return null;
    const x = readFiniteNumber((item as ComicPoint).x);
    const y = readFiniteNumber((item as ComicPoint).y);
    if (x === undefined || y === undefined) return null;
    cleaned.push({ x: round4(clamp01(x)), y: round4(clamp01(y)) });
  }
  return polygonArea(cleaned) > 1e-5 ? cleaned : null;
};

const buildPanelPoints = (raw: ComicApplyStoryboardGuidePanelInput): ComicPoint[] => {
  const points = normalizePoints(raw.points);
  if (points) return points;
  const x = clampNumber(raw.x, 0, 0.96, 0.04);
  const y = clampNumber(raw.y, 0, 0.96, 0.04);
  const maxWidth = Math.max(0.02, 1 - x);
  const maxHeight = Math.max(0.02, 1 - y);
  const width = clampNumber(raw.width, 0.02, maxWidth, Math.min(maxWidth, 0.92));
  const height = clampNumber(raw.height, 0.02, maxHeight, Math.min(maxHeight, 0.25));
  return rectToPolygon(x, y, width, height).map(point => ({
    x: round4(clamp01(point.x)),
    y: round4(clamp01(point.y)),
  }));
};

const buildPanelPrompt = (raw: ComicApplyStoryboardGuidePanelInput): string => {
  if (typeof raw.prompt === 'string' && raw.prompt.trim()) return raw.prompt.trim();
  const parts = [raw.visualNote, raw.summary]
    .map(value => (typeof value === 'string' ? value.trim() : ''))
    .filter(Boolean);
  return parts.join(', ');
};

const normalizeKind = (raw: unknown): ComicAnchorKind => {
  if (raw === 'bubble' || raw === 'scene' || raw === 'inset' || raw === 'character') return raw;
  return 'character';
};

const findCastMember = (
  raw: ComicApplyStoryboardAnchorInput,
  members: ComicBookCastMember[],
): ComicBookCastMember | undefined => {
  if (!members.length) return undefined;
  const match = (needle: string) => members.find(member => (
    member.id === needle
    || member.label === needle
    || (typeof member.characterChainId === 'string' && member.characterChainId === needle)
  ));
  const castId = typeof raw.castId === 'string' ? raw.castId.trim() : '';
  if (castId) return match(castId);
  const sourceId = typeof raw.sourceCharacterId === 'string' ? raw.sourceCharacterId.trim() : '';
  if (sourceId) return match(sourceId);
  const label = typeof raw.label === 'string' ? raw.label.trim() : '';
  return label ? match(label) : undefined;
};

interface BuildAnchorOptions {
  dialogueMode: ComicDialogueMode;
  castMembers: ComicBookCastMember[];
  x: number;
  y: number;
  sequence: number;
  usedIds: Set<string>;
}

const buildAnchor = (raw: ComicApplyStoryboardAnchorInput, options: BuildAnchorOptions): ComicAnchor | null => {
  const kind = normalizeKind(raw.kind);
  if (options.dialogueMode === 'clean-vector' && kind === 'bubble') return null;
  const member = findCastMember(raw, options.castMembers);
  const explicitLabel = typeof raw.label === 'string' ? raw.label.trim() : '';
  const explicitPrompt = typeof raw.prompt === 'string' ? raw.prompt.trim() : undefined;
  const explicitNegative = typeof raw.negativePrompt === 'string' ? raw.negativePrompt.trim() : undefined;
  const defaultPrefix = kind === 'bubble' ? '气泡' : kind === 'scene' ? '场景' : kind === 'inset' ? '叠框' : '角色';
  const label = explicitLabel || (member?.label || '').trim() || `${defaultPrefix} ${options.sequence}`;
  const prompt = explicitPrompt !== undefined ? explicitPrompt : (member?.prompt || '');
  const negativePrompt = explicitNegative !== undefined ? explicitNegative : (member?.negativePrompt || '');
  const explicitSource = typeof raw.sourceCharacterId === 'string' ? raw.sourceCharacterId.trim() : '';
  const sourceCharacterId = explicitSource || (member ? (member.characterChainId || member.id) : '');
  let id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createUuid();
  while (options.usedIds.has(id)) id = createUuid();
  options.usedIds.add(id);
  const anchor: ComicAnchor = {
    id,
    kind,
    label,
    prompt,
    negativePrompt,
    x: clampLocalAnchorCoord(options.x),
    y: clampLocalAnchorCoord(options.y),
    enabled: raw.enabled !== false,
    ...(sourceCharacterId ? { sourceCharacterId } : {}),
    ...(typeof raw.customAssetId === 'string' && raw.customAssetId.trim() ? { customAssetId: raw.customAssetId.trim() } : {}),
    ...(typeof raw.aiPromptTags === 'string' && raw.aiPromptTags.trim() ? { aiPromptTags: raw.aiPromptTags.trim() } : {}),
    ...(typeof raw.aiDescription === 'string' && raw.aiDescription.trim() ? { aiDescription: raw.aiDescription.trim() } : {}),
    ...(raw.meta && typeof raw.meta === 'object' && !Array.isArray(raw.meta) ? { meta: { ...raw.meta } } : {}),
  };
  if (kind === 'bubble') {
    const shape = typeof raw.bubbleShape === 'string' && VALID_BUBBLE_SHAPES.has(raw.bubbleShape)
      ? raw.bubbleShape as ComicBubbleShape
      : 'oval';
    anchor.bubbleShape = shape;
    anchor.bubbleText = typeof raw.bubbleText === 'string' ? raw.bubbleText : '';
    anchor.bubbleWritingMode = raw.bubbleWritingMode === 'horizontal' ? 'horizontal' : 'vertical';
    const bubbleWidth = readFiniteNumber(raw.bubbleWidth);
    if (bubbleWidth !== undefined) anchor.bubbleWidth = round3(Math.min(1, Math.max(0.02, bubbleWidth)));
    const bubbleHeight = readFiniteNumber(raw.bubbleHeight);
    if (bubbleHeight !== undefined) anchor.bubbleHeight = round3(Math.min(1, Math.max(0.02, bubbleHeight)));
    const bubbleTailX = readFiniteNumber(raw.bubbleTailX);
    if (bubbleTailX !== undefined) anchor.bubbleTailX = round3(Math.min(1, Math.max(0, bubbleTailX)));
    const bubbleTailY = readFiniteNumber(raw.bubbleTailY);
    if (bubbleTailY !== undefined) anchor.bubbleTailY = round3(Math.min(1, Math.max(0, bubbleTailY)));
    const fontSize = readFiniteNumber(raw.bubbleFontSize);
    if (fontSize !== undefined) anchor.bubbleFontSize = Math.round(Math.min(512, Math.max(1, fontSize)));
  }
  return anchor;
};

const findPanelForPagePoint = (panels: ComicPanel[], point: ComicPoint): ComicPanel | undefined => {
  if (!panels.length) return undefined;
  const hits = panels.filter(panel => panel.points.length >= 3 && pointInPolygon(point, panel.points));
  if (hits.length) {
    // 叠框/嵌套格优先命中面积更小的多边形
    return hits.reduce((best, panel) => {
      const bestBox = getPanelBoundingBox(best.points, 1, 1);
      const box = getPanelBoundingBox(panel.points, 1, 1);
      return box.width * box.height < bestBox.width * bestBox.height ? panel : best;
    });
  }
  let nearest = panels[0];
  let nearestDistance = Infinity;
  for (const panel of panels) {
    const box = getPanelBoundingBox(panel.points, 1, 1);
    const dx = point.x - box.cx;
    const dy = point.y - box.cy;
    const distance = dx * dx + dy * dy;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = panel;
    }
  }
  return nearest;
};

const readDialogueMode = (input: ComicApplyStoryboardInput, draft: ComicPageDraft): ComicDialogueMode =>
  normalizeComicDialogueMode(input.dialogueMode ?? draft.dialogueMode ?? 'clean-vector');

const readLayoutLockMode = (input: ComicApplyStoryboardInput): ComicAiLayoutLockMode | undefined => (
  input.layoutLockMode === 'infill' || input.layoutLockMode === 'txt2img' ? input.layoutLockMode : undefined
);

const readSourcePanels = (input: ComicApplyStoryboardInput): ComicApplyStoryboardPanelInput[] => {
  if (Array.isArray(input.panels) && input.panels.length > 0) return input.panels;
  if (Array.isArray(input.guidePanels)) return input.guidePanels;
  return [];
};

interface PagePanelStyle {
  borderWidth: number;
  borderColor: string;
  backgroundColor: string;
}

const resolvePagePanelStyle = (draft: ComicPageDraft): PagePanelStyle => {
  // 草稿未单存页级边框字段，沿用现有首格样式并回退工坊默认偏好。
  const sample = draft.panels[0];
  return {
    borderWidth: typeof sample?.borderWidth === 'number' ? sample.borderWidth : DEFAULT_COMIC_PREFERENCES.defaultBorderWidth,
    borderColor: sample?.borderColor || DEFAULT_COMIC_PREFERENCES.defaultBorderColor,
    backgroundColor: draft.backgroundColor || DEFAULT_COMIC_PREFERENCES.defaultBackgroundColor,
  };
};

const createPanelFromInput = (
  raw: ComicApplyStoryboardPanelInput,
  index: number,
  style: PagePanelStyle,
  usedPanelIds: Set<string>,
): ComicPanel => {
  let id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createUuid();
  while (usedPanelIds.has(id)) id = createUuid();
  usedPanelIds.add(id);
  const label = (typeof raw.label === 'string' && raw.label.trim())
    || (typeof raw.name === 'string' && raw.name.trim())
    || `第 ${index + 1} 格`;
  const meta = raw.meta && typeof raw.meta === 'object' && !Array.isArray(raw.meta) ? { ...raw.meta } : undefined;
  return {
    id,
    name: label,
    points: buildPanelPoints(raw),
    rotation: 0,
    zIndex: index + 1,
    borderColor: style.borderColor,
    borderWidth: raw.borderless === true ? 0 : style.borderWidth,
    backgroundColor: style.backgroundColor,
    ...(raw.bleed === true ? { bleed: true } : {}),
    ...(raw.inset === true ? { inset: true } : {}),
    prompt: buildPanelPrompt(raw),
    negativePrompt: typeof raw.negativePrompt === 'string' ? raw.negativePrompt.trim() : '',
    anchors: [],
    useCoords: true,
    ...(typeof raw.customAssetId === 'string' && raw.customAssetId.trim() ? { customAssetId: raw.customAssetId.trim() } : {}),
    ...(typeof raw.aiPromptTags === 'string' && raw.aiPromptTags.trim() ? { aiPromptTags: raw.aiPromptTags.trim() } : {}),
    ...(typeof raw.aiDescription === 'string' && raw.aiDescription.trim() ? { aiDescription: raw.aiDescription.trim() } : {}),
    ...(meta ? { meta } : {}),
  };
};

export function buildStoryboardPanelsFromPlan(
  draft: ComicPageDraft,
  input: ComicApplyStoryboardInput,
  bookCastMembers: ComicBookCastMember[] = [],
): ComicStoryboardApplyResult {
  const dialogueMode = readDialogueMode(input, draft);
  const layoutLockMode = readLayoutLockMode(input);
  const title = typeof input.title === 'string' && input.title.trim() ? input.title.trim() : undefined;
  const castMembers = Array.isArray(bookCastMembers) ? bookCastMembers : [];
  const style = resolvePagePanelStyle(draft);
  const usedPanelIds = new Set<string>();
  const usedAnchorIds = new Set<string>();
  let anchorSequence = 0;

  const buildAnchors = (
    rawAnchors: ComicApplyStoryboardAnchorInput[],
    resolveLocal: (raw: ComicApplyStoryboardAnchorInput) => { x: number; y: number; panelId: string } | null,
  ): Map<string, ComicAnchor[]> => {
    const buckets = new Map<string, ComicAnchor[]>();
    for (const raw of rawAnchors) {
      if (!raw || typeof raw !== 'object') continue;
      const placed = resolveLocal(raw);
      if (!placed) continue;
      const bucket = buckets.get(placed.panelId) || [];
      if (bucket.length >= COMIC_ANCHOR_HARD_LIMIT) continue;
      const anchor = buildAnchor(raw, {
        dialogueMode,
        castMembers,
        x: placed.x,
        y: placed.y,
        sequence: anchorSequence + 1,
        usedIds: usedAnchorIds,
      });
      if (!anchor) continue;
      anchorSequence += 1;
      if (raw.x == null && raw.y == null) anchor.autoPosition = true;
      bucket.push(anchor);
      buckets.set(placed.panelId, bucket);
    }
    return buckets;
  };

  const distributePageAnchors = (panels: ComicPanel[]): Map<string, ComicAnchor[]> => (
    buildAnchors(Array.isArray(input.anchors) ? input.anchors : [], raw => {
      if (!panels.length) return null;
      const pagePoint = {
        x: clampPageAnchorCoord(raw.x, 0.5),
        y: clampPageAnchorCoord(raw.y, 0.5),
      };
      const target = findPanelForPagePoint(panels, pagePoint);
      if (!target) return null;
      const bounds = getPanelBoundingBox(target.points, 1, 1);
      const localX = bounds.width > 1e-6 ? (pagePoint.x - bounds.minX) / bounds.width : 0.5;
      const localY = bounds.height > 1e-6 ? (pagePoint.y - bounds.minY) / bounds.height : 0.5;
      return { x: localX, y: localY, panelId: target.id };
    })
  );

  const placeDefaults = (panel: ComicPanel, anchors: ComicAnchor[]) => {
    const people = arrangeDefaultAnchors({ ...panel, anchors }, 'character', draft);
    return arrangeDefaultAnchors({ ...panel, anchors: people }, 'bubble', draft);
  };

  const sourcePanels = readSourcePanels(input);
  const preserveExisting = input.preserveExistingPanels === true && draft.panels.length > 0;

  if (preserveExisting) {
    const panels: ComicPanel[] = draft.panels.map(panel => ({
      ...panel,
      points: panel.points.map(point => ({ ...point })),
      anchors: panel.anchors.map(anchor => ({ ...anchor })),
      ...(panel.meta ? { meta: { ...panel.meta } } : {}),
    }));
    for (let index = 0; index < sourcePanels.length; index += 1) {
      const raw = sourcePanels[index];
      let targetIndex = -1;
      const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
      if (rawId) targetIndex = panels.findIndex(panel => panel.id === rawId);
      if (targetIndex < 0 && index < panels.length) targetIndex = index;
      if (targetIndex < 0) {
        targetIndex = panels.length;
        panels.push(createPanelFromInput(raw, targetIndex, style, usedPanelIds));
      }
      const target = panels[targetIndex];
      const updated: ComicPanel = { ...target };
      const hasExplicitPrompt = typeof raw.prompt === 'string';
      const prompt = buildPanelPrompt(raw);
      if (hasExplicitPrompt || prompt) updated.prompt = prompt;
      if (typeof raw.negativePrompt === 'string') updated.negativePrompt = raw.negativePrompt.trim();
      if (Array.isArray(raw.anchors)) {
        const perPanel = buildAnchors(raw.anchors, anchor => ({
          x: readFiniteNumber(anchor.x) ?? 0.5,
          y: readFiniteNumber(anchor.y) ?? 0.5,
          panelId: target.id,
        }));
        updated.anchors = placeDefaults(updated, perPanel.get(target.id) || []);
      }
      panels[targetIndex] = updated;
    }
    const pageAnchors = distributePageAnchors(panels);
    if (pageAnchors.size > 0) {
      for (let index = 0; index < panels.length; index += 1) {
        const mapped = pageAnchors.get(panels[index].id);
        if (mapped && mapped.length > 0) {
          panels[index] = { ...panels[index], anchors: placeDefaults(panels[index], mapped) };
        }
      }
    }
    if (!panels.length) throw new Error('分镜规划未包含任何有效分镜格，请检查 guidePanels 或 panels');
    return {
      panels,
      panelCount: panels.length,
      anchorCount: panels.reduce((sum, panel) => sum + panel.anchors.length, 0),
      ...(title ? { title } : {}),
      ...(layoutLockMode ? { layoutLockMode } : {}),
      dialogueMode,
    };
  }

  const panels: ComicPanel[] = sourcePanels.map((raw, index) => createPanelFromInput(raw, index, style, usedPanelIds));

  sourcePanels.forEach((raw, index) => {
    if (!Array.isArray(raw.anchors) || raw.anchors.length === 0) return;
    const panel = panels[index];
    const perPanel = buildAnchors(raw.anchors, anchor => ({
      x: readFiniteNumber(anchor.x) ?? 0.5,
      y: readFiniteNumber(anchor.y) ?? 0.5,
      panelId: panel.id,
    }));
    const anchors = perPanel.get(panel.id) || [];
    if (anchors.length > 0) panel.anchors = anchors.slice(0, COMIC_ANCHOR_HARD_LIMIT);
  });

  const pageAnchors = distributePageAnchors(panels);
  for (const panel of panels) {
    const mapped = pageAnchors.get(panel.id);
    const combined = [...panel.anchors, ...(mapped || [])].slice(0, COMIC_ANCHOR_HARD_LIMIT);
    panel.anchors = placeDefaults(panel, combined);
  }

  if (!panels.length) throw new Error('分镜规划未包含任何有效分镜格，请检查 guidePanels 或 panels');
  return {
    panels,
    panelCount: panels.length,
    anchorCount: panels.reduce((sum, panel) => sum + panel.anchors.length, 0),
    ...(title ? { title } : {}),
    ...(layoutLockMode ? { layoutLockMode } : {}),
    dialogueMode,
  };
}

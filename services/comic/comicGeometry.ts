import {
  GENERATION_MAX_DIMENSION,
  GENERATION_MIN_DIMENSION,
  OPUS_FREE_PIXEL_LIMIT,
  RESOLUTION_STEP,
} from '../aspectRatio';
import { createUuid } from '../id';
import {
  COMIC_LAYOUT_TEMPLATES,
  COMIC_LAYOUT_TEMPLATE_CATEGORIES,
  rectToPolygon,
  type ComicLayoutTemplate,
  type ComicLayoutTemplateCategory,
  type ComicLayoutTemplateCategoryMeta,
} from './comicLayoutTemplates';
import type {
  ComicAiGuidePanel,
  ComicAiPagePlan,
  ComicBookSpec,
  ComicCreationMode,
  ComicDialogueMode,
  ComicLayerState,
  ComicNewPageLayout,
  ComicPageDraft,
  ComicPanel,
  ComicPaperPreset,
  ComicPoint,
  ComicReadingDirection,
  ComicStudioPreferences,
} from './comicTypes';
import { getPageBleedEdges, pageBleedSide, type ComicSide } from './comicBleed.mjs';
import { DEFAULT_COMIC_MARGIN, DEFAULT_COMIC_PREFERENCES, resolveDraftMargins } from './comicPreferences';
import { isUsablePolygonPx, rescaleNormalizedPointsOnCanvasResize, signedAreaPx, snapPaperBoundary } from './comicSnapping';

export {
  COMIC_LAYOUT_TEMPLATES,
  COMIC_LAYOUT_TEMPLATE_CATEGORIES,
  rectToPolygon,
  type ComicLayoutTemplate,
  type ComicLayoutTemplateCategory,
  type ComicLayoutTemplateCategoryMeta,
};

export const COMIC_PANEL_SOFT_MAX = 24;

export const COMIC_PAPER_PRESETS: ComicPaperPreset[] = [
  { id: 'manga-portrait', label: '日漫竖页', description: '经典单页 2:3（832×1216）', width: 832, height: 1216 },
  { id: 'manga-spread', label: '跨页横版', description: '双页跨幅 3:2（1216×832）', width: 1216, height: 832 },
  { id: 'webtoon-strip', label: '竖条漫', description: '长条分镜（832×2048）', width: 832, height: 2048 },
  { id: 'square-page', label: '方形画幅', description: '四格/绘本 1:1（1024×1024）', width: 1024, height: 1024 },
];

export const createDefaultLayers = (): ComicLayerState => ({
  panels: { visible: true, locked: false, order: 0 },
  drawing: { visible: true, locked: false, order: 1 },
  bubbles: { visible: true, locked: false, order: 2 },
  stickers: { visible: true, locked: false, order: 3 },
});

/** 2 档气泡方式归一化：历史 `empty-bubble` / `ai-text` 统一迁移为 `ai-bubble`。 */
export const normalizeComicDialogueMode = (raw: unknown): ComicDialogueMode =>
  (raw === 'ai-bubble' || raw === 'empty-bubble' || raw === 'ai-text' ? 'ai-bubble' : 'clean-vector');

/** 历史 `ai-page` 创作模式统一按单画布分格模式加载。 */
export const normalizeComicCreationMode = (_raw: unknown): ComicCreationMode => 'manual';

export type ComicTemplateScope = 'full' | 'left' | 'right' | 'top' | 'bottom';

export const isPointInTemplateScope = (
  cx: number,
  cy: number,
  scope: ComicTemplateScope = 'full',
): boolean => {
  if (scope === 'left') return cx < 0.5;
  if (scope === 'right') return cx >= 0.5;
  if (scope === 'top') return cy < 0.5;
  if (scope === 'bottom') return cy >= 0.5;
  return true;
};

export const remapNormalizedPointsToScope = (
  points: ComicPoint[],
  scope: ComicTemplateScope = 'full',
  gutterX = 0.012,
  gutterY = gutterX,
): ComicPoint[] => {
  if (scope === 'full') return points.map(pt => ({ ...pt }));
  if (scope === 'left' || scope === 'right') {
    const halfSpan = Math.max(0.2, 0.5 - gutterX * 0.6);
    const startX = scope === 'left' ? 0 : 1 - halfSpan;
    return points.map(pt => ({
      x: Math.round((startX + pt.x * halfSpan) * 10000) / 10000,
      y: pt.y,
    }));
  }
  const halfSpanY = Math.max(0.2, 0.5 - gutterY * 0.6);
  const startY = scope === 'top' ? 0 : 1 - halfSpanY;
  return points.map(pt => ({
    x: pt.x,
    y: Math.round((startY + pt.y * halfSpanY) * 10000) / 10000,
  }));
};

export interface ComicTemplateBuildOptions {
  marginX?: number;
  marginY?: number;
  gutterX?: number;
  gutterY?: number;
  readingDirection?: ComicReadingDirection;
  borderWidth?: number;
  borderColor?: string;
}

const DEFAULT_TEMPLATE_NAME_RE = /^第\s*\d+\s*格$/;
const DEFAULT_PAGE_TITLE_RE = /^第\s*\d+\s*页$/;

/** 页标题是否仍为系统默认的「第 N 页」（自定义标题返回 false）。 */
export const isDefaultComicPageTitle = (title: string): boolean =>
  DEFAULT_PAGE_TITLE_RE.test(title.trim());

/** 仅把仍是默认「第 N 页」的页标题同步到当前页序，自定义标题原样保留；无变化时返回原数组。 */
export const syncDefaultComicPageTitles = (pages: ComicPageDraft[]): ComicPageDraft[] => {
  let changed = false;
  const next = pages.map((page, index) => {
    if (!DEFAULT_PAGE_TITLE_RE.test(page.title.trim())) return page;
    const expected = `第 ${index + 1} 页`;
    if (page.title === expected) return page;
    changed = true;
    return { ...page, title: expected };
  });
  return changed ? next : pages;
};

/**
 * 按阅读方向（日漫 RTL / 条漫 LTR）将分镜格从上到下分组（行 Tier）、行内按左右方向排序，
 * 并仅更新未自定义的「第 N 格」默认名称。
 */
export const sortPanelsByReadingOrder = (
  panels: ComicPanel[],
  direction: ComicReadingDirection = 'rtl',
): ComicPanel[] => {
  if (panels.length <= 1) return panels;
  const entries = panels.map((panel, origIdx) => {
    const b = getPanelBoundingBox(panel.points, 1, 1);
    return { panel, origIdx, minX: b.minX, maxX: b.maxX, minY: b.minY, maxY: b.maxY, cx: b.cx, cy: b.cy, h: b.height };
  });

  // 按顶边 Y 排序，再把纵向明显重叠的格归入同一行（Tier）
  entries.sort((a, b) => a.minY - b.minY || a.origIdx - b.origIdx);
  const rows: Array<typeof entries> = [];
  for (const item of entries) {
    let placed = false;
    for (const row of rows) {
      const rowMinY = Math.min(...row.map(r => r.minY));
      const rowMaxY = Math.max(...row.map(r => r.maxY));
      const overlap = Math.min(item.maxY, rowMaxY) - Math.max(item.minY, rowMinY);
      const minH = Math.max(0.02, Math.min(item.h, rowMaxY - rowMinY));
      if (overlap >= minH * 0.45) {
        row.push(item);
        placed = true;
        break;
      }
    }
    if (!placed) rows.push([item]);
  }

  // 行按行顶边从上到下，行内按阅读方向（rtl 从右到左，ltr 从左到右）排序
  rows.sort((a, b) => Math.min(...a.map(r => r.minY)) - Math.min(...b.map(r => r.minY)));
  const ordered: ComicPanel[] = [];
  for (const row of rows) {
    row.sort((a, b) => (direction === 'rtl' ? b.cx - a.cx : a.cx - b.cx) || a.cy - b.cy);
    for (const item of row) {
      ordered.push(item.panel);
    }
  }

  return ordered.map((panel, index) => ({
    ...panel,
    name: DEFAULT_TEMPLATE_NAME_RE.test(panel.name.trim()) ? `第 ${index + 1} 格` : panel.name,
  }));
};

/** 仅钉住已贴纸边的坐标分量。即使画格已有出血，其余顶点也要跟随新边距。 */
export const reflowPanelsToMargins = (
  panels: ComicPanel[],
  oldMarginX: number,
  oldMarginY: number,
  newMarginX: number,
  newMarginY: number,
  pageWidth = 832,
  pageHeight = 1216,
): ComicPanel[] => {
  const clampM = (v: number) => Math.max(0, Math.min(0.2, v));
  const ox = clampM(oldMarginX);
  const oy = clampM(oldMarginY);
  const nx = clampM(newMarginX);
  const ny = clampM(newMarginY);
  const oldSpanX = Math.max(0.2, 1 - ox * 2);
  const oldSpanY = Math.max(0.2, 1 - oy * 2);
  const newSpanX = Math.max(0.2, 1 - nx * 2);
  const newSpanY = Math.max(0.2, 1 - ny * 2);
  const remap = (value: number, oldMargin: number, oldSpan: number, margin: number, span: number) => {
    if (value <= 0.002) return 0;
    if (value >= 0.998) return 1;
    const ratio = Math.max(0, Math.min(1, (value - oldMargin) / oldSpan));
    return Math.round((margin + ratio * span) * 10000) / 10000;
  };
  return panels.map(panel => {
    const world = getPanelWorldPoints(panel, pageWidth, pageHeight).map(pt => ({
      x: remap(pt.x, ox, oldSpanX, nx, newSpanX),
      y: remap(pt.y, oy, oldSpanY, ny, newSpanY),
    }));
    return { ...panel, points: unrotatePanelPoints(world, panel.rotation, pageWidth, pageHeight) };
  });
};

/** 创建铺满当前安全页边距的单一大底格（方便直接用「切格」几刀切出整页）。 */
export const createSingleFramePanel = (
  marginX = DEFAULT_COMIC_MARGIN,
  marginY = DEFAULT_COMIC_MARGIN,
  options?: { borderWidth?: number; borderColor?: string },
): ComicPanel => {
  const mx = Math.max(0, Math.min(0.2, marginX));
  const my = Math.max(0, Math.min(0.2, marginY));
  return {
    id: createUuid(),
    name: '第 1 格',
    points: rectToPolygon(mx, my, Math.max(0.1, 1 - mx * 2), Math.max(0.1, 1 - my * 2)),
    rotation: 0,
    zIndex: 1,
    borderColor: options?.borderColor || '#111827',
    borderWidth: options?.borderWidth ?? DEFAULT_COMIC_PREFERENCES.defaultBorderWidth,
    backgroundColor: '#ffffff',
    prompt: '',
    negativePrompt: '',
    anchors: [],
    useCoords: true,
  };
};

export const buildTemplatePanelsForScope = (
  templateId = 'classic-4-121',
  pageWidth = 832,
  pageHeight = 1216,
  gutterPx = 14,
  scope: ComicTemplateScope = 'full',
  options?: ComicTemplateBuildOptions,
): ComicPanel[] => {
  const effGutterX = options?.gutterX ?? gutterPx;
  const effGutterY = options?.gutterY ?? gutterPx;
  const gx = effGutterX / Math.max(1, pageWidth);
  const gy = effGutterY / Math.max(1, pageHeight);
  const template = COMIC_LAYOUT_TEMPLATES.find(item => item.id === templateId) || COMIC_LAYOUT_TEMPLATES[0];
  const localGx = scope === 'left' || scope === 'right' ? gx * 2 : gx;
  const localGy = scope === 'top' || scope === 'bottom' ? gy * 2 : gy;
  let panels = template.buildPanels(localGx, localGy).map(panel => ({
    ...panel,
    points: remapNormalizedPointsToScope(panel.points, scope, gx, gy),
    ...(options?.borderWidth !== undefined && panel.borderWidth > 0 ? { borderWidth: options.borderWidth } : {}),
    ...(options?.borderColor ? { borderColor: options.borderColor } : {}),
  }));
  if (
    scope === 'full'
    && (
      (options?.marginX !== undefined && Math.abs(options.marginX - DEFAULT_COMIC_MARGIN) > 1e-4)
      || (options?.marginY !== undefined && Math.abs(options.marginY - DEFAULT_COMIC_MARGIN) > 1e-4)
    )
  ) {
    panels = reflowPanelsToMargins(
      panels,
      DEFAULT_COMIC_MARGIN,
      DEFAULT_COMIC_MARGIN,
      options?.marginX ?? DEFAULT_COMIC_MARGIN,
      options?.marginY ?? DEFAULT_COMIC_MARGIN,
      pageWidth,
      pageHeight,
    );
  }
  if (options?.readingDirection) {
    panels = sortPanelsByReadingOrder(panels, options.readingDirection);
  }
  return panels;
};

export const createGuidePanelsFromTemplate = (
  templateId = 'classic-4-121',
  pageWidth = 832,
  pageHeight = 1216,
  gutterPx = 14,
  scope: ComicTemplateScope = 'full',
): ComicAiGuidePanel[] => {
  return buildTemplatePanelsForScope(templateId, pageWidth, pageHeight, gutterPx, scope).map((panel, idx) => {
    const b = getPanelBoundingBox(panel.points, 1, 1);
    const roundedPoints = panel.points.map(pt => ({
      x: Math.round(pt.x * 1000) / 1000,
      y: Math.round(pt.y * 1000) / 1000,
    }));
    return {
      id: createUuid(),
      label: panel.name || `第 ${idx + 1} 格`,
      summary: '',
      x: Math.round(b.minX * 1000) / 1000,
      y: Math.round(b.minY * 1000) / 1000,
      width: Math.round(b.width * 1000) / 1000,
      height: Math.round(b.height * 1000) / 1000,
      points: roundedPoints,
      borderWidth: panel.borderWidth,
      borderColor: panel.borderColor,
      ...(panel.bleed ? { bleed: true } : {}),
      ...(panel.inset ? { inset: true } : {}),
      ...(panel.borderWidth === 0 ? { borderless: true } : {}),
    };
  });
};

export const createInitialAiPagePlan = (
  pageWidth = 832,
  pageHeight = 1216,
  gutterPx = 14,
): ComicAiPagePlan => ({
  storyPrompt: '',
  targetPanelCount: 4,
  castCharacterIds: [],
  splitMode: 'auto',
  layoutHint: '4-panel manga page, 1-2-1 layout, crisp white gutters',
  guidePanels: createGuidePanelsFromTemplate('classic-4-121', pageWidth, pageHeight, gutterPx),
  anchors: [],
  showGuideOverlay: true,
  layoutLockMode: 'infill',
  autoTrimFrames: true,
  gutterStyle: 'white',
  carveBubbleHoles: true,
  projectSketchLayer: false,
  projectSfxText: false,
  sceneAtmosphere: '',
  breakoutZones: [],
});

export const createInitialComicDraft = (
  templateId = 'classic-4-121',
  prefs?: Partial<ComicStudioPreferences>,
): ComicPageDraft => {
  const merged = { ...DEFAULT_COMIC_PREFERENCES, ...(prefs || {}) };
  const preset = COMIC_PAPER_PRESETS.find(p => p.id === merged.newPagePaperMode) || COMIC_PAPER_PRESETS[0];
  const gutterX = merged.defaultGutterX;
  const gutterY = merged.gutterLinked ? merged.defaultGutterX : merged.defaultGutterY;
  const gutterPx = Math.round((gutterX + gutterY) / 2);
  const marginX = merged.defaultMarginX;
  const marginY = merged.marginLinked ? merged.defaultMarginX : merged.defaultMarginY;

  let panels: ComicPanel[];
  if (prefs?.newPageLayout === 'blank' && templateId === 'classic-4-121') {
    panels = [];
  } else if (prefs?.newPageLayout === 'single-frame' && templateId === 'classic-4-121') {
    panels = [createSingleFramePanel(marginX, marginY, { borderWidth: merged.defaultBorderWidth, borderColor: merged.defaultBorderColor })];
  } else {
    panels = buildTemplatePanelsForScope(templateId, preset.width, preset.height, gutterPx, 'full', {
      marginX,
      marginY,
      gutterX,
      gutterY,
      readingDirection: prefs ? merged.readingDirection : undefined,
      borderWidth: merged.defaultBorderWidth,
      borderColor: merged.defaultBorderColor,
    });
  }
  return {
    version: 1,
    id: createUuid(),
    title: '未命名漫画页',
    paperPresetId: preset.id,
    width: preset.width,
    height: preset.height,
    backgroundColor: merged.defaultBackgroundColor,
    gutterPx,
    gutterX,
    gutterY,
    marginX,
    marginY,
    readingDirection: merged.readingDirection,
    creationMode: 'manual',
    dialogueMode: 'clean-vector',
    v5Model: 'nai-diffusion-5-full',
    globalBasePrompt: '',
    globalNegativePrompt: '',
    steps: 23,
    scale: 5,
    sampler: 'k_euler_ancestral',
    noiseSchedule: 'karras',
    cfgRescale: 0,
    variety: false,
    qualityPresetId: 'standard',
    ucPresetId: 'light',
    panels,
    aiPage: createInitialAiPagePlan(preset.width, preset.height, gutterPx),
    strokes: [],
    bubbles: [],
    texts: [],
    stickers: [],
    layers: createDefaultLayers(),
    snapEnabled: true,
    updatedAt: Date.now(),
  };
};

/** 依据作品原稿规格构建标准初始化漫画页（用于新建作品首页与作品内新建页）。 */
export const createComicDraftFromSpec = (
  spec: ComicBookSpec,
  options: {
    title?: string;
    layout?: ComicNewPageLayout;
    templateId?: string;
    paperPresetIdOverride?: string;
  } = {},
): ComicPageDraft => {
  const overridePreset = options.paperPresetIdOverride
    ? COMIC_PAPER_PRESETS.find(p => p.id === options.paperPresetIdOverride)
    : undefined;
  const paperPresetId = overridePreset?.id || spec.paperPresetId || 'manga-portrait';
  const width = Math.max(256, Math.min(4096, Math.round(overridePreset?.width || spec.width || 832)));
  const height = Math.max(256, Math.min(4096, Math.round(overridePreset?.height || spec.height || 1216)));
  const marginX = spec.marginX;
  const marginY = spec.marginLinked ? spec.marginX : spec.marginY;
  const gutterX = spec.gutterX;
  const gutterY = spec.gutterLinked ? spec.gutterX : spec.gutterY;
  const gutterPx = Math.round((gutterX + gutterY) / 2);
  const templateId = options.templateId || 'classic-4-121';
  const layout = options.layout || 'classic-4-121';

  let panels: ComicPanel[];
  if (layout === 'blank') {
    panels = [];
  } else if (layout === 'single-frame') {
    panels = [createSingleFramePanel(marginX, marginY, { borderWidth: spec.borderWidth, borderColor: spec.borderColor })];
  } else {
    panels = buildTemplatePanelsForScope(templateId, width, height, gutterPx, 'full', {
      marginX,
      marginY,
      gutterX,
      gutterY,
      readingDirection: spec.readingDirection,
      borderWidth: spec.borderWidth,
      borderColor: spec.borderColor,
    });
  }

  const aiPage = createInitialAiPagePlan(width, height, gutterPx);
  if (spec.backgroundColor.toLowerCase() === '#0f172a') {
    aiPage.gutterStyle = 'black-flashback';
  }

  return {
    version: 1,
    id: createUuid(),
    title: options.title || '未命名漫画页',
    paperPresetId,
    width,
    height,
    backgroundColor: spec.backgroundColor || '#ffffff',
    gutterPx,
    gutterX,
    gutterY,
    marginX,
    marginY,
    readingDirection: spec.readingDirection,
    creationMode: normalizeComicCreationMode(spec.creationMode),
    dialogueMode: normalizeComicDialogueMode(spec.dialogueMode),
    ...(spec.colorMode ? { colorMode: spec.colorMode } : {}),
    v5Model: 'nai-diffusion-5-full',
    ...(spec.styleChainId ? { styleChainId: spec.styleChainId } : {}),
    globalBasePrompt: spec.globalBasePrompt || '',
    globalNegativePrompt: spec.globalNegativePrompt || '',
    steps: 23,
    scale: 5,
    sampler: 'k_euler_ancestral',
    noiseSchedule: 'karras',
    cfgRescale: 0,
    variety: false,
    qualityPresetId: 'standard',
    ucPresetId: 'light',
    panels,
    aiPage,
    strokes: [],
    bubbles: [],
    texts: [],
    stickers: [],
    layers: createDefaultLayers(),
    snapEnabled: true,
    updatedAt: Date.now(),
  };
};

export interface PanelPixelBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export const getPanelBoundingBox = (
  points: ComicPoint[],
  pageWidth: number,
  pageHeight: number,
): PanelPixelBounds => {
  if (!points.length) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, cx: 0, cy: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    const px = point.x * pageWidth;
    const py = point.y * pageHeight;
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  const minExtent = Math.min(pageWidth, pageHeight) <= 2 ? 1e-6 : 1;
  const width = Math.max(minExtent, maxX - minX);
  const height = Math.max(minExtent, maxY - minY);
  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    cx: minX + width / 2,
    cy: minY + height / 2,
  };
};

/**
 * 根据单个分镜框的像素宽高比例，自动匹配最贴近且面积最大化的 Opus 免费分辨率：
 * - 宽高均为 64 的倍数；
 * - 总像素 width * height <= 1,048,576 (1MP)；
 * - 单边范围 [64, 2048]，极端细长格也自动钳位到免费合理长宽比。
 */
export const matchFreeOpusResolution = (
  panelWidthPx: number,
  panelHeightPx: number,
): { width: number; height: number } => {
  const safeW = Math.max(1, Number.isFinite(panelWidthPx) ? panelWidthPx : 832);
  const safeH = Math.max(1, Number.isFinite(panelHeightPx) ? panelHeightPx : 1216);
  const targetRatio = Math.min(4.5, Math.max(1 / 4.5, safeW / safeH));

  let bestW = 1024;
  let bestH = 1024;
  let bestScore = Infinity;

  // 枚举所有满足免费像素上限且接近满像素区的 64 对齐候选（最多 ~32×32 = 1024 次，微秒级）
  for (let w = RESOLUTION_STEP * 4; w <= GENERATION_MAX_DIMENSION; w += RESOLUTION_STEP) {
    const maxH = Math.min(
      GENERATION_MAX_DIMENSION,
      Math.floor(OPUS_FREE_PIXEL_LIMIT / w / RESOLUTION_STEP) * RESOLUTION_STEP,
    );
    if (maxH < RESOLUTION_STEP * 4) continue;
    // 对该宽度只需考察最接近目标比例的 1~2 个高像素候选
    const idealH = Math.round(w / targetRatio / RESOLUTION_STEP) * RESOLUTION_STEP;
    const candidates = new Set<number>([
      Math.min(maxH, Math.max(RESOLUTION_STEP * 4, idealH)),
      Math.min(maxH, Math.max(RESOLUTION_STEP * 4, idealH - RESOLUTION_STEP)),
      Math.min(maxH, Math.max(RESOLUTION_STEP * 4, idealH + RESOLUTION_STEP)),
      maxH,
    ]);
    for (const h of candidates) {
      const area = w * h;
      if (area > OPUS_FREE_PIXEL_LIMIT || h < GENERATION_MIN_DIMENSION || h > GENERATION_MAX_DIMENSION) continue;
      // 尽量保持高清晰度（优先 ≥ 75% 免费面积）同时严格贴合画框比例
      const ratioError = Math.abs(Math.log((w / h) / targetRatio));
      const areaPenalty = (1 - area / OPUS_FREE_PIXEL_LIMIT) * 0.25;
      const score = ratioError + areaPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestW = w;
        bestH = h;
      }
    }
  }
  return { width: bestW, height: bestH };
};

export const getPanelTargetResolution = (
  panel: ComicPanel,
  pageWidth: number,
  pageHeight: number,
): { width: number; height: number; isCustom: boolean } => {
  if (panel.customWidth && panel.customHeight) {
    return { width: panel.customWidth, height: panel.customHeight, isCustom: true };
  }
  const bounds = getPanelBoundingBox(panel.points, pageWidth, pageHeight);
  const matched = matchFreeOpusResolution(bounds.width, bounds.height);
  return { ...matched, isCustom: false };
};

const clipPolygonHalfPlane = (
  polygon: ComicPoint[],
  origin: ComicPoint,
  normal: ComicPoint,
): ComicPoint[] => {
  if (polygon.length < 3) return [];
  const signedDist = (p: ComicPoint) => (p.x - origin.x) * normal.x + (p.y - origin.y) * normal.y;
  const output: ComicPoint[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const curr = polygon[i];
    const prev = polygon[(i + polygon.length - 1) % polygon.length];
    const currD = signedDist(curr);
    const prevD = signedDist(prev);
    const currInside = currD >= -1e-6;
    const prevInside = prevD >= -1e-6;
    if (currInside !== prevInside) {
      const denom = prevD - currD;
      if (Math.abs(denom) > 1e-9) {
        const t = prevD / denom;
        output.push({
          x: prev.x + (curr.x - prev.x) * t,
          y: prev.y + (curr.y - prev.y) * t,
        });
      }
    }
    if (currInside) output.push({ ...curr });
  }
  // 去掉几乎重合的相邻顶点
  return output.filter((pt, idx, arr) => {
    const prev = arr[(idx + arr.length - 1) % arr.length];
    return Math.hypot(pt.x - prev.x, pt.y - prev.y) > 1e-4;
  });
};

export const polygonArea = (points: ComicPoint[]): number => {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
};

/**
 * 判断线段 (a -> b) 是否与多边形相交（任一端点在内部或线段与多边形任一边相交）。
 * 用于「两点一刀切分」只切分用户切线实际划过的画格，不误伤页面其他区域的无关分镜。
 */
const segmentsIntersect = (p1: ComicPoint, p2: ComicPoint, p3: ComicPoint, p4: ComicPoint): boolean => {
  const cross = (o: ComicPoint, a: ComicPoint, b: ComicPoint) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const d1 = cross(p3, p4, p1);
  const d2 = cross(p3, p4, p2);
  const d3 = cross(p1, p2, p3);
  const d4 = cross(p1, p2, p4);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  const onSegment = (a: ComicPoint, b: ComicPoint, p: ComicPoint) =>
    Math.min(a.x, b.x) - 1e-6 <= p.x && p.x <= Math.max(a.x, b.x) + 1e-6
    && Math.min(a.y, b.y) - 1e-6 <= p.y && p.y <= Math.max(a.y, b.y) + 1e-6;
  if (Math.abs(d1) < 1e-7 && onSegment(p3, p4, p1)) return true;
  if (Math.abs(d2) < 1e-7 && onSegment(p3, p4, p2)) return true;
  if (Math.abs(d3) < 1e-7 && onSegment(p1, p2, p3)) return true;
  if (Math.abs(d4) < 1e-7 && onSegment(p1, p2, p4)) return true;
  return false;
};

export const doesSegmentIntersectPolygon = (
  start: ComicPoint,
  end: ComicPoint,
  polygon: ComicPoint[],
): boolean => {
  if (polygon.length < 3) return false;
  if (pointInPolygon(start, polygon) || pointInPolygon(end, polygon)) return true;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (segmentsIntersect(start, end, a, b)) return true;
  }
  return false;
};

/**
 * 两点一刀切分多边形：沿 lineStart -> lineEnd 将凸多边形切为两块，
 * 并在切缝法线方向各退让半个 gutter 形成自然漫画留白间距。
 * 仅当切线段实际划过该多边形时才执行切分。
 */
export const slicePolygonByLine = (
  polygon: ComicPoint[],
  lineStart: ComicPoint,
  lineEnd: ComicPoint,
  gutterNormX: number,
  gutterNormY: number,
): [ComicPoint[], ComicPoint[]] | null => {
  const dx = lineEnd.x - lineStart.x;
  const dy = lineEnd.y - lineStart.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return null;
  if (!doesSegmentIntersectPolygon(lineStart, lineEnd, polygon)) return null;

  // 单位法线
  const nx = -dy / len;
  const ny = dx / len;
  const halfGapX = (gutterNormX * 0.5) * nx;
  const halfGapY = (gutterNormY * 0.5) * ny;

  const posOrigin = { x: lineStart.x + halfGapX, y: lineStart.y + halfGapY };
  const negOrigin = { x: lineStart.x - halfGapX, y: lineStart.y - halfGapY };

  const polyA = clipPolygonHalfPlane(polygon, posOrigin, { x: nx, y: ny });
  const polyB = clipPolygonHalfPlane(polygon, negOrigin, { x: -nx, y: -ny });

  if (polyA.length < 3 || polyB.length < 3) return null;
  if (polygonArea(polyA) < 0.002 || polygonArea(polyB) < 0.002) return null;
  return [polyA, polyB];
};

export const rotatePointAround = (
  point: ComicPoint,
  center: ComicPoint,
  angleDeg: number,
  aspectRatio = 1,
): ComicPoint => {
  if (!angleDeg) return point;
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // 按像素纵横比旋转避免非正方形页面拉扁
  const dx = (point.x - center.x) * aspectRatio;
  const dy = point.y - center.y;
  return {
    x: center.x + (dx * cos - dy * sin) / aspectRatio,
    y: center.y + (dx * sin + dy * cos),
  };
};

export const getPanelWorldPoints = (
  panel: Pick<ComicPanel, 'points' | 'rotation'>,
  pageWidth: number,
  pageHeight: number,
): ComicPoint[] => {
  if (!panel.rotation) return panel.points;
  const { cx, cy } = getPanelBoundingBox(panel.points, 1, 1);
  return panel.points.map(pt => rotatePointAround(pt, { x: cx, y: cy }, panel.rotation, pageWidth / pageHeight));
};

/** 围绕原点反转后重建包围盒中心。异形格旋转后的外接框中心不一定等于原旋转中心。 */
export const unrotatePanelPoints = (
  worldPoints: ComicPoint[],
  rotation: number,
  pageWidth: number,
  pageHeight: number,
): ComicPoint[] => {
  if (!rotation) return worldPoints;
  const origin = { x: 0, y: 0 };
  const aspect = pageWidth / pageHeight;
  const local = worldPoints.map(pt => rotatePointAround(pt, origin, -rotation, aspect));
  const { cx, cy } = getPanelBoundingBox(local, 1, 1);
  const center = rotatePointAround({ x: cx, y: cy }, origin, rotation, aspect);
  return local.map(pt => ({ x: pt.x - cx + center.x, y: pt.y - cy + center.y }));
};

/** 修改有内容的页面尺寸时保留旧像素位置，已出血的顶点跟随新纸边。 */
export const rescalePanelOnCanvasResize = (
  panel: ComicPanel,
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
): ComicPanel => {
  const world = getPanelWorldPoints(panel, oldW, oldH);
  const atEdge = (v: number) => Math.abs(v) <= 0.002 || Math.abs(v - 1) <= 0.002;
  if (!world.some(pt => atEdge(pt.x) || atEdge(pt.y))) {
    return { ...panel, points: rescaleNormalizedPointsOnCanvasResize(panel.points, oldW, oldH, newW, newH) };
  }
  const scaled = rescaleNormalizedPointsOnCanvasResize(world, oldW, oldH, newW, newH);
  const next = world.map((pt, i) => ({
    x: atEdge(pt.x) ? Math.round(pt.x) : scaled[i].x,
    y: atEdge(pt.y) ? Math.round(pt.y) : scaled[i].y,
  }));
  // 缩纸时原像素布局可能越界或翻转，保留原纸面的归一化轮廓。
  const fits = next.every(pt => pt.x >= 0 && pt.x <= 1 && pt.y >= 0 && pt.y <= 1)
    && Math.sign(signedAreaPx(world)) === Math.sign(signedAreaPx(next))
    && isUsablePolygonPx(next.map(pt => ({ x: pt.x * newW, y: pt.y * newH })));
  return { ...panel, points: unrotatePanelPoints(fits ? next : world, panel.rotation, newW, newH) };
};

/** 按纸面方向开关一侧出血。相邻斜边沿原直线延长；若会翻转或自交，保留原格。 */
export const setPanelBleed = (
  panel: ComicPanel,
  side: ComicSide,
  enabled: boolean,
  page: ComicPageDraft,
): ComicPanel => {
  const world = getPanelWorldPoints(panel, page.width, page.height);
  const before = getPageBleedEdges(world);
  if (before[side] === enabled || world.length < 3) return panel;
  const axis = side === 'left' || side === 'right' ? 'x' : 'y';
  const cross = axis === 'x' ? 'y' : 'x';
  const near = side === 'left' || side === 'top';
  const { bounds } = resolveDraftMargins(page);
  const marginLine = { left: bounds.minX, right: bounds.maxX, top: bounds.minY, bottom: bounds.maxY };
  const target = enabled ? (near ? 0 : 1) : marginLine[side];
  const winding = Math.sign(signedAreaPx(world));
  const count = world.length;
  const moved = new Set<number>();
  if (enabled) {
    // 只在朝向指定纸边的边中，选择中点最近的一条，避免误选邻边。
    let best = Infinity;
    for (let i = 0; i < count; i++) {
      const a = world[i];
      const b = world[(i + 1) % count];
      const normal = (b[cross] - a[cross]) * winding * (axis === 'x' ? 1 : -1);
      if ((near ? -normal : normal) <= 1e-6) continue;
      const distance = Math.abs((a[axis] + b[axis]) / 2 - target);
      if (distance >= best) continue;
      best = distance;
      moved.clear();
      moved.add(i);
      moved.add((i + 1) % count);
    }
  } else {
    world.forEach((pt, i) => {
      const next = (i + 1) % count;
      if (pageBleedSide(pt, world[next]) === side) {
        moved.add(i);
        moved.add(next);
      }
    });
  }
  if (!moved.size) return panel;
  const nextWorld = world.map((point, i) => {
    if (!moved.has(i)) return point;
    const adjacent = [(i + count - 1) % count, (i + 1) % count].find(index => !moved.has(index));
    const ref = adjacent === undefined ? point : world[adjacent];
    const run = point[axis] - ref[axis];
    const slope = Math.abs(run) > 1e-8 ? (point[cross] - ref[cross]) / run : 0;
    const offset = point[cross] + (target - point[axis]) * slope;
    return { ...point, [axis]: target, [cross]: Math.max(0, Math.min(1, offset)) };
  });
  const edges = getPageBleedEdges(nextWorld);
  if (edges[side] !== enabled || Math.sign(signedAreaPx(nextWorld)) !== winding) return panel;
  for (const key of Object.keys(before) as ComicSide[]) {
    if (key !== side && before[key] && !edges[key]) return panel;
  }
  const pixels = nextWorld.map(pt => ({ x: pt.x * page.width, y: pt.y * page.height }));
  if (!isUsablePolygonPx(pixels)) return panel;

  // 调整边框不挪动已有定位点，将原纸面位置重新映射到新格的局部坐标。
  const points = unrotatePanelPoints(nextWorld, panel.rotation, page.width, page.height);
  const oldBox = getPanelBoundingBox(panel.points, 1, 1);
  const box = getPanelBoundingBox(points, 1, 1);
  const anchors = panel.anchors.map(anchor => {
    const position = rotatePointAround({
      x: oldBox.minX + anchor.x * oldBox.width,
      y: oldBox.minY + anchor.y * oldBox.height,
    }, { x: oldBox.cx, y: oldBox.cy }, panel.rotation, page.width / page.height);
    const local = toPanelLocalPoint(position, { points, rotation: panel.rotation }, page.width, page.height);
    return {
      ...anchor,
      x: clampAnchorCoord((local.x - box.minX) / box.width),
      y: clampAnchorCoord((local.y - box.minY) / box.height),
    };
  });
  return { ...panel, points, anchors, bleed: Object.values(edges).some(Boolean) };
};

/**
 * 分镜边缩放光标：按边法线方向映射到四向/斜向 resize 光标。
 * 水平边沿上下拖动（↑↓），垂直边沿左右拖动（←→），斜边与旋转后的边取最近方向。
 */
export const resolvePanelEdgeResizeCursor = (
  start: ComicPoint,
  end: ComicPoint,
  aspectRatio = 1,
): string => {
  const dx = (end.x - start.x) * aspectRatio;
  const dy = end.y - start.y;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return 'cursor-move';
  const sector = ((Math.round((Math.atan2(dy, dx) + Math.PI / 2) / (Math.PI / 4)) % 8) + 8) % 8;
  if (sector === 0 || sector === 4) return 'cursor-ew-resize';
  if (sector === 2 || sector === 6) return 'cursor-ns-resize';
  if (sector === 1 || sector === 5) return 'cursor-nwse-resize';
  return 'cursor-nesw-resize';
};

export const pointInPolygon = (point: ComicPoint, polygon: ComicPoint[]): boolean => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect = (yi > point.y) !== (yj > point.y)
      && point.x < ((xj - xi) * (point.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
};

/**
 * 将页面归一化坐标还原为分镜格未旋转局部坐标（归一化量纲，与 hitTestPanel 同源）。
 * 旋转中心取归一化包围盒中心并传入页面纵横比，避免像素/归一化量纲混用。
 */
export const toPanelLocalPoint = (
  point: ComicPoint,
  panel: Pick<ComicPanel, 'points' | 'rotation'>,
  pageWidth: number,
  pageHeight: number,
): ComicPoint => {
  if (!panel.rotation || !panel.points.length) return point;
  const bounds = getPanelBoundingBox(panel.points, 1, 1);
  return rotatePointAround(point, { x: bounds.cx, y: bounds.cy }, -panel.rotation, pageWidth / pageHeight);
};

export const hitTestPanel = (
  point: ComicPoint,
  panel: ComicPanel,
  pageWidth: number,
  pageHeight: number,
): boolean => {
  if (!panel.points.length) return false;
  if (!panel.rotation) return pointInPolygon(point, panel.points);
  const unrotated = toPanelLocalPoint(point, panel, pageWidth, pageHeight);
  return pointInPolygon(unrotated, panel.points);
};

export interface SnapResult {
  point: ComicPoint;
  guideX?: number;
  guideY?: number;
}

/** 网格、页边距与兄弟分镜边缘吸附。 */
export const snapComicPoint = (
  point: ComicPoint,
  siblingPanels: ComicPanel[],
  enabled: boolean,
  threshold = 0.015,
): SnapResult => {
  const clamped = {
    x: Math.min(1, Math.max(0, point.x)),
    y: Math.min(1, Math.max(0, point.y)),
  };
  if (!enabled) return { point: clamped };

  const margin = DEFAULT_COMIC_MARGIN;
  for (const axis of ['x', 'y'] as const) {
    const hit = snapPaperBoundary(clamped[axis], clamped[axis], 0, margin, 1 - margin);
    if (hit) clamped[axis] = hit.target;
  }
  const xTargets = new Set<number>([0, margin, 0.5, 1 - margin, 1]);
  const yTargets = new Set<number>([0, margin, 0.5, 1 - margin, 1]);
  for (const panel of siblingPanels) {
    for (const vertex of panel.points) {
      xTargets.add(vertex.x);
      yTargets.add(vertex.y);
    }
  }

  let bestX = clamped.x;
  let guideX: number | undefined;
  let minDx = threshold;
  for (const target of xTargets) {
    const dx = Math.abs(clamped.x - target);
    if (dx < minDx) {
      minDx = dx;
      bestX = target;
      guideX = target;
    }
  }

  let bestY = clamped.y;
  let guideY: number | undefined;
  let minDy = threshold;
  for (const target of yTargets) {
    const dy = Math.abs(clamped.y - target);
    if (dy < minDy) {
      minDy = dy;
      bestY = target;
      guideY = target;
    }
  }

  // 若未吸附到参考线，轻微吸附到 2% 细网格
  if (guideX === undefined) {
    const gridX = Math.round(clamped.x * 50) / 50;
    if (Math.abs(clamped.x - gridX) < 0.006) bestX = gridX;
  }
  if (guideY === undefined) {
    const gridY = Math.round(clamped.y * 50) / 50;
    if (Math.abs(clamped.y - gridY) < 0.006) bestY = gridY;
  }

  return { point: { x: bestX, y: bestY }, guideX, guideY };
};

export const clampAnchorCoord = (value: number): number =>
  Math.round(Math.min(0.98, Math.max(0.02, Number.isFinite(value) ? value : 0.5)) * 1000) / 1000;

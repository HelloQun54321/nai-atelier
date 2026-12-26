import { filterComicStyleReferences } from './comicReferences';
import { isComicBreakoutImageUrl } from './comicBookshelf';
import { createUuid } from '../id';
import {
  createDefaultLayers,
  createInitialAiPagePlan,
  createInitialComicDraft,
  normalizeComicCreationMode,
  normalizeComicDialogueMode,
  rectToPolygon,
} from './comicGeometry';
import { syncComicLayerStack } from './comicLayers';
import { isComicTextFitBox } from './comicTextLayout';
import type { ComicAiPagePlan, ComicAiZoneSplitMode, ComicBreakoutLayer, ComicPageDraft } from './comicTypes';

const COMIC_DRAFT_STORAGE_KEY = 'nai_comic_studio_draft_v1';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));

const preserveObjectItems = <T>(items: unknown): T[] => {
  if (!Array.isArray(items)) return [];
  return items.map(item => (isRecord(item) ? { ...item } as T : item as T));
};

const bounded = (n: unknown, min: number, max: number, fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;

/** 不按当前画格列表过滤，已删除画格的前景仍保有原归属和图片，便于撤销或重新指派。 */
const normalizeBreakoutLayers = (raw: unknown): ComicBreakoutLayer[] => {
  if (!Array.isArray(raw)) return [];
  const layers: ComicBreakoutLayer[] = [];
  const ids = new Set<string>();
  for (const item of raw) {
    if (!isRecord(item) || !isComicBreakoutImageUrl(item.imageUrl)
      || typeof item.homePanelId !== 'string' || !item.homePanelId) continue;
    const id = typeof item.id === 'string' && item.id && !ids.has(item.id) ? item.id : createUuid();
    ids.add(id);
    const sides = item.allowBreakoutSides;
    const allowBreakoutSides = isRecord(sides)
      ? Object.fromEntries(['top', 'right', 'bottom', 'left']
        .filter(side => typeof sides[side] === 'boolean').map(side => [side, sides[side]]))
      : { top: true };
    layers.push({
      ...item,
      id,
      homePanelId: item.homePanelId,
      excludeAnchorIdsOnRedraw: Array.isArray(item.excludeAnchorIdsOnRedraw)
        ? item.excludeAnchorIdsOnRedraw.filter((id): id is string => typeof id === 'string') : undefined,
      imageUrl: item.imageUrl.trim(),
      historyId: typeof item.historyId === 'string' && item.historyId ? item.historyId : undefined,
      x: bounded(item.x, 0, 1, 0.5),
      y: bounded(item.y, 0, 1, 0.5),
      scale: bounded(item.scale, 0.1, 5, 1),
      rotation: bounded(item.rotation, -180, 180, 0),
      rimMode: item.rimMode === 'full' || item.rimMode === 'none' ? item.rimMode : 'smart',
      rimWidthPx: bounded(item.rimWidthPx, 0, 32, 2.5),
      allowBreakoutSides,
      prompt: typeof item.prompt === 'string' ? item.prompt : '',
      negativePrompt: typeof item.negativePrompt === 'string' ? item.negativePrompt : undefined,
      seed: typeof item.seed === 'number' && Number.isSafeInteger(item.seed) && item.seed >= 0 ? item.seed : undefined,
      visible: item.visible !== false,
    });
  }
  return layers;
};

const normalizeAiPage = (raw: unknown, width: number, height: number, gutterPx: number): ComicAiPagePlan => {
  const fallback = createInitialAiPagePlan(width, height, gutterPx);
  if (!isRecord(raw)) return fallback;
  const splitMode: ComicAiZoneSplitMode =
    raw.splitMode === 'single' || raw.splitMode === 'dual-vertical' || raw.splitMode === 'dual-horizontal'
      ? raw.splitMode
      : 'auto';
  const rawGuides = Array.isArray(raw.guidePanels) && raw.guidePanels.length > 0
    ? raw.guidePanels as ComicAiPagePlan['guidePanels']
    : fallback.guidePanels;
  // 自愈修复：若任何引导格越出画纸边界（如旧版 getPanelBoundingBox 产生的 1×1 溢出缓存）或尺寸非法，自动重建
  const hasCorruptedGuides = rawGuides.some(g => {
    const x = Number(g?.x);
    const y = Number(g?.y);
    const w = Number(g?.width);
    const h = Number(g?.height);
    return !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)
      || w <= 0.02 || h <= 0.02
      || x < 0 || y < 0
      || x + w > 1.005 || y + h > 1.005;
  });
  const rawStrength = Number(raw.layoutLockStrength);
  const layoutLockStrength = Number.isFinite(rawStrength) && rawStrength >= 0.6 && rawStrength <= 0.98
    ? Math.round(rawStrength * 100) / 100
    : undefined;
  const normalizedGuides = (hasCorruptedGuides ? fallback.guidePanels : rawGuides).map(g => {
    const validPoints = Array.isArray(g.points) && g.points.length >= 3
      && g.points.every(pt => Number.isFinite(Number(pt?.x)) && Number.isFinite(Number(pt?.y)))
      ? g.points.map(pt => ({ x: Math.max(0, Math.min(1, Number(pt.x))), y: Math.max(0, Math.min(1, Number(pt.y))) }))
      : undefined;
    return {
      ...g,
      ...(validPoints ? { points: validPoints } : {}),
      ...(g.bleed ? { bleed: true } : {}),
      ...(g.bleedCarved ? { bleedCarved: true } : {}),
      ...(g.inset ? { inset: true } : {}),
      ...(g.borderless ? { borderless: true } : {}),
      ...(g.speedlines ? { speedlines: true } : {}),
      ...(typeof g.fillColor === 'string' && g.fillColor.trim() ? { fillColor: g.fillColor.trim() } : {}),
    };
  });
  const breakoutZones = Array.isArray(raw.breakoutZones)
    ? (raw.breakoutZones as Array<Record<string, unknown>>)
      .filter(item => isRecord(item) && typeof item.id === 'string' && Number.isFinite(Number(item.x)) && Number.isFinite(Number(item.y)))
      .map(item => ({
        ...item,
        id: String(item.id),
        label: typeof item.label === 'string' && item.label.trim() ? item.label : '破格前景',
        x: Math.max(0, Math.min(0.95, Number(item.x))),
        y: Math.max(0, Math.min(0.95, Number(item.y))),
        width: Math.max(0.06, Math.min(1, Number(item.width) || 0.3)),
        height: Math.max(0.06, Math.min(1, Number(item.height) || 0.35)),
        ...(typeof item.tintColor === 'string' && item.tintColor.trim() ? { tintColor: item.tintColor.trim() } : {}),
        ...(typeof item.anchorId === 'string' && item.anchorId.trim() ? { anchorId: item.anchorId.trim() } : {}),
      }))
    : [];
  return {
    ...raw,
    storyPrompt: typeof raw.storyPrompt === 'string' ? raw.storyPrompt : '',
    targetPanelCount: Number.isFinite(Number(raw.targetPanelCount)) ? Math.max(2, Math.min(8, Math.round(Number(raw.targetPanelCount)))) : 4,
    castCharacterIds: Array.isArray(raw.castCharacterIds) ? raw.castCharacterIds.filter((id): id is string => typeof id === 'string') : [],
    splitMode,
    layoutHint: typeof raw.layoutHint === 'string' && raw.layoutHint.trim() ? raw.layoutHint : fallback.layoutHint,
    guidePanels: normalizedGuides,
    anchors: preserveObjectItems<ComicAiPagePlan['anchors'][number]>(raw.anchors),
    generatedPageImage: isRecord(raw.generatedPageImage) && typeof raw.generatedPageImage.url === 'string'
      ? { ...raw.generatedPageImage } as unknown as ComicAiPagePlan['generatedPageImage']
      : undefined,
    // 首次整页原图留底与当前成图分别拷贝为独立对象，避免保存/局部重绘期间共享同一可变引用。
    originalGeneratedPageImage: isRecord(raw.originalGeneratedPageImage) && typeof raw.originalGeneratedPageImage.url === 'string'
      ? { ...raw.originalGeneratedPageImage } as unknown as ComicAiPagePlan['originalGeneratedPageImage']
      : undefined,
    zoneImages: isRecord(raw.zoneImages)
      ? raw.zoneImages as unknown as ComicAiPagePlan['zoneImages']
      : undefined,
    showGuideOverlay: raw.showGuideOverlay !== false,
    layoutLockMode: raw.layoutLockMode === 'txt2img' ? 'txt2img' : 'infill',
    autoTrimFrames: raw.autoTrimFrames !== false,
    ...(layoutLockStrength !== undefined ? { layoutLockStrength } : {}),
    gutterStyle: raw.gutterStyle === 'black-flashback' ? 'black-flashback' : 'white',
    carveBubbleHoles: raw.carveBubbleHoles === undefined ? true : raw.carveBubbleHoles === true,
    projectSketchLayer: raw.projectSketchLayer === true,
    projectSfxText: raw.projectSfxText === true,
    sceneAtmosphere: typeof raw.sceneAtmosphere === 'string' ? raw.sceneAtmosphere : '',
    breakoutZones,
    ...(raw.breakoutLayers !== undefined ? { breakoutLayers: normalizeBreakoutLayers(raw.breakoutLayers) } : {}),
  };
};

export const normalizeComicDraft = (raw: unknown): ComicPageDraft => {
  const fallback = createInitialComicDraft();
  if (!isRecord(raw) || raw.version !== 1) return fallback;
  const width = Number(raw.width);
  const height = Number(raw.height);
  const v5Model = raw.v5Model === 'nai-diffusion-5-full-medium' || raw.v5Model === 'nai-diffusion-5-curated'
    ? raw.v5Model
    : 'nai-diffusion-5-full';

  const rawPanels: ComicPageDraft['panels'] = Array.isArray(raw.panels)
    ? preserveObjectItems<ComicPageDraft['panels'][number]>(raw.panels).map(panel => (
      isRecord(panel) && Array.isArray(panel.anchors)
        ? { ...panel, anchors: preserveObjectItems<ComicPageDraft['panels'][number]['anchors'][number]>(panel.anchors) }
        : panel
    ))
    : fallback.panels;

  // 历史 AI 整页草稿迁移：统一按单画布分格模式加载；若旧页无 panels 但保留整页成图，自动迁成 1 个满页大格避免丢图。
  let normalizedPanels: ComicPageDraft['panels'] = rawPanels;
  const legacyAiImage = isRecord(raw.aiPage)
    ? (isRecord(raw.aiPage.generatedPageImage) ? raw.aiPage.generatedPageImage : null)
    : null;
  if (
    raw.creationMode === 'ai-page'
    && rawPanels.length === 0
    && legacyAiImage
    && typeof legacyAiImage.url === 'string'
    && legacyAiImage.url
  ) {
    const imgW = Number(legacyAiImage.width);
    const imgH = Number(legacyAiImage.height);
    normalizedPanels = [
      {
        id: createUuid(),
        name: 'AI 整页原稿',
        points: rectToPolygon(0, 0, 1, 1),
        rotation: 0,
        zIndex: 1,
        borderColor: '#111827',
        borderWidth: 0,
        backgroundColor: '#ffffff',
        bleed: true,
        prompt: '',
        negativePrompt: '',
        anchors: [],
        useCoords: false,
        image: {
          url: legacyAiImage.url,
          ...(typeof legacyAiImage.historyId === 'string' && legacyAiImage.historyId
            ? { historyId: legacyAiImage.historyId }
            : {}),
          ...(Number.isFinite(imgW) && imgW > 0 ? { width: Math.round(imgW) } : {}),
          ...(Number.isFinite(imgH) && imgH > 0 ? { height: Math.round(imgH) } : {}),
          offsetX: 0,
          offsetY: 0,
          scale: 1,
        },
      },
    ];
  }

  return syncComicLayerStack({
    ...fallback,
    ...raw,
    version: 1,
    ...(typeof raw.schemaVersion === 'number' && Number.isFinite(raw.schemaVersion) ? { schemaVersion: Math.floor(raw.schemaVersion) } : {}),
    id: typeof raw.id === 'string' && raw.id ? raw.id : fallback.id,
    title: typeof raw.title === 'string' ? raw.title : fallback.title,
    paperPresetId: typeof raw.paperPresetId === 'string' ? raw.paperPresetId : fallback.paperPresetId,
    width: Number.isFinite(width) && width >= 256 && width <= 4096 ? Math.round(width) : fallback.width,
    height: Number.isFinite(height) && height >= 256 && height <= 4096 ? Math.round(height) : fallback.height,
    backgroundColor: typeof raw.backgroundColor === 'string'
      ? (raw.backgroundColor.toLowerCase() === '#f8fafc' ? '#ffffff' : raw.backgroundColor)
      : fallback.backgroundColor,
    gutterPx: Number.isFinite(Number(raw.gutterPx)) ? Math.max(0, Math.min(64, Number(raw.gutterPx))) : fallback.gutterPx,
    ...(raw.gutterX !== undefined && Number.isFinite(Number(raw.gutterX)) ? { gutterX: Math.max(0, Math.min(64, Math.round(Number(raw.gutterX)))) } : {}),
    ...(raw.gutterY !== undefined && Number.isFinite(Number(raw.gutterY)) ? { gutterY: Math.max(0, Math.min(64, Math.round(Number(raw.gutterY)))) } : {}),
    ...(raw.marginX !== undefined && Number.isFinite(Number(raw.marginX)) ? { marginX: Math.round(Math.max(0, Math.min(0.2, Number(raw.marginX))) * 10000) / 10000 } : {}),
    ...(raw.marginY !== undefined && Number.isFinite(Number(raw.marginY)) ? { marginY: Math.round(Math.max(0, Math.min(0.2, Number(raw.marginY))) * 10000) / 10000 } : {}),
    ...(raw.readingDirection === 'rtl' || raw.readingDirection === 'ltr' ? { readingDirection: raw.readingDirection } : {}),
    creationMode: normalizeComicCreationMode(raw.creationMode),
    dialogueMode: normalizeComicDialogueMode(raw.dialogueMode),
    colorPreference: raw.colorPreference === 'monochrome' || raw.colorPreference === 'color' ? raw.colorPreference : undefined,
    colorMode: raw.colorMode === 'monochrome' || raw.colorMode === 'color' ? raw.colorMode : undefined,
    v5Model,
    styleChainId: typeof raw.styleChainId === 'string' ? raw.styleChainId : undefined,
    globalBasePrompt: typeof raw.globalBasePrompt === 'string' ? raw.globalBasePrompt : '',
    globalNegativePrompt: typeof raw.globalNegativePrompt === 'string' ? raw.globalNegativePrompt : '',
    characterReferences: isRecord(raw.characterReferences) && Array.isArray(raw.characterReferences.slots)
      ? filterComicStyleReferences(raw.characterReferences as unknown as ComicPageDraft['characterReferences'])
      : undefined,
    vibes: isRecord(raw.vibes) && Array.isArray(raw.vibes.slots)
      ? raw.vibes as unknown as ComicPageDraft['vibes']
      : undefined,
    steps: Number.isFinite(Number(raw.steps)) ? Math.max(1, Math.min(50, Number(raw.steps))) : fallback.steps,
    scale: Number.isFinite(Number(raw.scale)) ? Math.max(1, Math.min(20, Number(raw.scale))) : fallback.scale,
    seed: raw.seed !== undefined && raw.seed !== null && Number.isFinite(Number(raw.seed)) && Number(raw.seed) >= 0
      ? Math.floor(Number(raw.seed))
      : undefined,
    sampler: typeof raw.sampler === 'string' && raw.sampler ? raw.sampler : fallback.sampler,
    noiseSchedule: (typeof raw.noiseSchedule === 'string' && raw.noiseSchedule ? raw.noiseSchedule : fallback.noiseSchedule) as ComicPageDraft['noiseSchedule'],
    cfgRescale: Number.isFinite(Number(raw.cfgRescale)) ? Math.max(0, Math.min(1, Number(raw.cfgRescale))) : 0,
    variety: raw.variety === true,
    qualityPresetId: typeof raw.qualityPresetId === 'string' ? raw.qualityPresetId : fallback.qualityPresetId,
    ucPresetId: typeof raw.ucPresetId === 'string' ? raw.ucPresetId : fallback.ucPresetId,
    panels: normalizedPanels,
    aiPage: normalizeAiPage(
      raw.aiPage,
      Number.isFinite(width) && width >= 256 && width <= 4096 ? Math.round(width) : fallback.width,
      Number.isFinite(height) && height >= 256 && height <= 4096 ? Math.round(height) : fallback.height,
      Number.isFinite(Number(raw.gutterPx)) ? Math.max(0, Math.min(64, Number(raw.gutterPx))) : fallback.gutterPx,
    ),
    strokes: Array.isArray(raw.strokes) ? raw.strokes : [],
    bubbles: preserveObjectItems<ComicPageDraft['bubbles'][number]>(raw.bubbles),
    texts: preserveObjectItems<ComicPageDraft['texts'][number]>(raw.texts).map(item => {
      if (item?.fitBox !== undefined && !isComicTextFitBox(item.fitBox)) delete item.fitBox;
      return item;
    }),
    stickers: preserveObjectItems<ComicPageDraft['stickers'][number]>(raw.stickers),
    drawingLayers: Array.isArray(raw.drawingLayers) ? raw.drawingLayers as ComicPageDraft['drawingLayers'] : undefined,
    imageLayers: Array.isArray(raw.imageLayers)
      ? preserveObjectItems<NonNullable<ComicPageDraft['imageLayers']>[number]>(raw.imageLayers)
      : undefined,
    layerStack: Array.isArray(raw.layerStack) ? raw.layerStack as ComicPageDraft['layerStack'] : undefined,
    layers: isRecord(raw.layers) ? { ...createDefaultLayers(), ...(raw.layers as ComicPageDraft['layers']) } : createDefaultLayers(),
    snapEnabled: raw.snapEnabled !== false,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now(),
  });
};

export const loadComicDraft = (): ComicPageDraft => {
  try {
    if (typeof localStorage === 'undefined') return createInitialComicDraft();
    const text = localStorage.getItem(COMIC_DRAFT_STORAGE_KEY);
    if (!text) return createInitialComicDraft();
    return normalizeComicDraft(JSON.parse(text));
  } catch {
    return createInitialComicDraft();
  }
};

export const saveComicDraft = (draft: ComicPageDraft): boolean => {
  try {
    if (typeof localStorage === 'undefined') return false;
    if (draft.aiPage?.breakoutLayers?.some(layer => !isComicBreakoutImageUrl(layer.imageUrl))) return false;
    localStorage.setItem(COMIC_DRAFT_STORAGE_KEY, JSON.stringify({ ...draft, updatedAt: Date.now() }));
    return true;
  } catch {
    return false;
  }
};

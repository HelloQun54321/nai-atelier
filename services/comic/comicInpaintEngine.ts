import type { CharacterParams, NAIParams } from '../../types';
import {
  dataUrlToBlob,
  type PreparedImageEdit,
} from '../imageEdit';
import { getDefaultStepsForModel, getNaiModelFixedSettings } from '../naiModels';
import type { NaiRuntimeConfig } from '../naiRuntime';
import { clampAnchorCoord, getPanelBoundingBox } from './comicGeometry';
import {
  panelToLayoutGuide,
  prepareZoneInfillPanel,
  quantizeCoverageBlockMaskRgba,
  resolveInfillMaskGeometryParams,
  strokeInfillFrame,
  tracePolygon,
  type ZoneInfillPanel,
} from './comicLayoutTemplateRenderer';
import {
  EXPLICIT_BACKGROUND_REGEX,
  mapPanelLocalAnchorToPage,
} from './comicPageEngine';
import {
  COMIC_ANCHOR_HARD_LIMIT,
  evaluateAnchorGuard,
  type ComicAnchorGuardSummary,
} from './comicPromptBuilder';
import {
  comicColorHints,
  assembleV5TextSafePrompt,
  buildComicBubbleSlotPrompt,
  COMIC_AI_BUBBLE_EMPTY_GLOBAL_NEGATIVE_TAGS,
  COMIC_CLEAN_VECTOR_NEGATIVE_TAGS,
  COMIC_CLEAN_VECTOR_POSITIVE_TAGS,
  normalizeComicDialogueText,
  resolveComicBubblePromptTags,
  resolveComicQualityPreset,
  resolveComicTailDirection,
  sanitizeComicNegativeConflicts,
  withComicInfillBorderSuppression,
} from './comicPromptShared';
import { resolveComicGenerationReferences } from './comicReferences';
import type {
  ComicAnchor,
  ComicDialogueMode,
  ComicPageDraft,
  ComicPanel,
} from './comicTypes';

export const COMIC_PANEL_INPAINT_DEFAULT_STRENGTH = 0.88;

export interface ComicPanelInpaintRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CompiledComicPanelInpaintRequest {
  prompt: string;
  negative: string;
  params: NAIParams;
  guard: ComicAnchorGuardSummary;
  warnings: string[];
  strength: number;
  noise: 0;
  rect: ComicPanelInpaintRect;
}

const roundCoord = (value: number): number => Math.round((Number.isFinite(value) ? value : 0) * 1000) / 1000;

/** 归一化格框钳制：宽高最小 0.08，并保证完全落在页面内。 */
const clampPanelInpaintRect = (rect: ComicPanelInpaintRect): ComicPanelInpaintRect => {
  const width = Math.max(0.08, Math.min(1, Number.isFinite(rect.width) ? rect.width : 0.4));
  const height = Math.max(0.08, Math.min(1, Number.isFinite(rect.height) ? rect.height : 0.3));
  const x = Math.max(0, Math.min(1 - width, Number.isFinite(rect.x) ? rect.x : 0.1));
  const y = Math.max(0, Math.min(1 - height, Number.isFinite(rect.y) ? rect.y : 0.1));
  return {
    x: roundCoord(x),
    y: roundCoord(y),
    width: roundCoord(width),
    height: roundCoord(height),
  };
};

/**
 * 计算整页底图在 cover 视口下的可见区域（与 ComicCanvas `xMidYMid slice`、comicExporter `coverScale` 同源）：
 * 页面归一化点 (nx, ny) → 原图像素点 (offX + nx * visW, offY + ny * visH)；
 * 原图归一化点 ((offX + nx * visW) / baseWidth, (offY + ny * visH) / baseHeight)。
 */
export const computePageCoverViewport = (
  baseWidth: number,
  baseHeight: number,
  pageWidth: number,
  pageHeight: number,
): { offX: number; offY: number; visW: number; visH: number } => {
  const bw = Math.max(1, Number.isFinite(baseWidth) ? baseWidth : 1);
  const bh = Math.max(1, Number.isFinite(baseHeight) ? baseHeight : 1);
  const pw = Math.max(1, Number.isFinite(pageWidth) ? pageWidth : 1);
  const ph = Math.max(1, Number.isFinite(pageHeight) ? pageHeight : 1);
  const pageAspect = pw / ph;
  const baseAspect = bw / bh;
  if (baseAspect > pageAspect) {
    const visW = bh * pageAspect;
    return { offX: (bw - visW) / 2, offY: 0, visW, visH: bh };
  }
  const visH = bw / pageAspect;
  return { offX: 0, offY: (bh - visH) / 2, visW: bw, visH };
};

export const resolvePanelRedrawStrength = (value: number | undefined): number => {
  const raw = typeof value === 'number' && Number.isFinite(value)
    ? value
    : COMIC_PANEL_INPAINT_DEFAULT_STRENGTH;
  return Math.max(0, Math.min(1, raw));
};

export const clearsPanelBeforeRedraw = (strength?: number): boolean => resolvePanelRedrawStrength(strength) >= 0.98;

const findNearestSpeakerAnchor = (
  bubble: ComicAnchor,
  characterAnchors: ComicAnchor[],
): ComicAnchor | undefined => {
  let nearest: ComicAnchor | undefined;
  let bestDist = Infinity;
  for (const candidate of characterAnchors) {
    if (!candidate.enabled || candidate.kind !== 'character') continue;
    const dx = Number(candidate.x) - Number(bubble.x);
    const dy = Number(candidate.y) - Number(bubble.y);
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) continue;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      nearest = candidate;
    }
  }
  return nearest;
};

/**
 * 单锚点 V5 编译：
 * - clean-vector 气泡锚点在上游已跳过，不会进入这里；
 * - ai-bubble 带台词气泡通过 `assembleV5TextSafePrompt` 的 explicitText 生成，`Text:` 严格置尾；
 * - 空泡追加槽位级文字负向。
 */
const compileAnchorCaption = (
  anchor: ComicAnchor,
  dialogueMode: ComicDialogueMode,
  characterAnchors: ComicAnchor[],
): { prompt: string; negative: string } => {
  const baseNeg = sanitizeComicNegativeConflicts((anchor.negativePrompt || '').trim());

  if (anchor.kind === 'bubble') {
    if (dialogueMode !== 'ai-bubble') return { prompt: '', negative: '' };

    const shape = resolveComicBubblePromptTags({ shape: anchor.bubbleShape });
    const speaker = findNearestSpeakerAnchor(anchor, characterAnchors);
    const tailDir = resolveComicTailDirection(anchor, speaker);
    const tailCue = tailDir ? `speech bubble tail pointing ${tailDir} toward speaker` : '';
    return buildComicBubbleSlotPrompt({
      shapeTags: shape,
      suffixParts: [tailCue, anchor.prompt],
      literalText: anchor.bubbleText?.trim() || '',
      baseNegative: baseNeg,
    });
  }

  if (anchor.kind === 'inset') {
    return {
      prompt: assembleV5TextSafePrompt([
        'inset panel, white bordered close-up box, picture-in-picture',
        anchor.prompt,
      ]),
      negative: baseNeg,
    };
  }

  return {
    prompt: assembleV5TextSafePrompt([anchor.prompt]),
    negative: baseNeg,
  };
};

/** 单格仅借用整页上下文，不带参考图和跨格防裂词。 */
export const buildComicPanelInpaintRequest = (
  page: ComicPageDraft,
  panel: ComicPanel,
  options?: {
    strength?: number;
    baseWidth?: number;
    baseHeight?: number;
    forceEmptySeed?: boolean;
    runtime?: NaiRuntimeConfig | null;
  },
): CompiledComicPanelInpaintRequest => {
  const baseWidth = Math.max(1, options?.baseWidth || page.aiPage?.generatedPageImage?.width || page.width);
  const baseHeight = Math.max(1, options?.baseHeight || page.aiPage?.generatedPageImage?.height || page.height);
  const viewport = computePageCoverViewport(baseWidth, baseHeight, page.width, page.height);
  const toBasePixel = (pageX: number, pageY: number): { x: number; y: number } => ({
    x: viewport.offX + pageX * viewport.visW,
    y: viewport.offY + pageY * viewport.visH,
  });
  const guide = panelToLayoutGuide(panel, page.width, page.height);
  const pageRect = clampPanelInpaintRect({
    x: guide.x,
    y: guide.y,
    width: guide.width,
    height: guide.height,
  });
  // B2：页面归一化格框映射到原图坐标系，保证非页面比例整页底图（cover 视口）掩码与锚点精确对齐
  const rectTopLeft = toBasePixel(pageRect.x, pageRect.y);
  const rectBottomRight = toBasePixel(pageRect.x + pageRect.width, pageRect.y + pageRect.height);
  const rect: ComicPanelInpaintRect = {
    x: roundCoord(rectTopLeft.x / baseWidth),
    y: roundCoord(rectTopLeft.y / baseHeight),
    width: roundCoord((rectBottomRight.x - rectTopLeft.x) / baseWidth),
    height: roundCoord((rectBottomRight.y - rectTopLeft.y) / baseHeight),
  };
  const strength = resolvePanelRedrawStrength(options?.strength);
  const dialogueMode: ComicDialogueMode = page.dialogueMode === 'ai-bubble' ? 'ai-bubble' : 'clean-vector';
  const warnings: string[] = [];

  const excluded = new Set(page.aiPage?.breakoutLayers?.flatMap(layer =>
    layer.homePanelId === panel.id && layer.visible !== false ? layer.excludeAnchorIdsOnRedraw ?? [] : []));
  const panelAnchors = (panel.anchors || []).filter(anchor => anchor.kind !== 'character' || !excluded.has(anchor.id));
  const enabledAnchors = panelAnchors.filter(anchor => anchor.enabled);
  const hasCharacter = enabledAnchors.some(anchor => anchor.kind === 'character');

  // 铁律：有人格的格子禁止另发独立 no humans 纯背景槽，避免幽灵克隆。
  const mergedSceneNotes: string[] = [];
  const keptAnchors: ComicAnchor[] = [];
  for (const anchor of enabledAnchors) {
    if (hasCharacter && anchor.kind === 'scene' && /\bno\s+humans\b/i.test(anchor.prompt)) {
      const cleanedScene = anchor.prompt.replace(/\bno\s+humans\b/gi, '').trim();
      if (cleanedScene) mergedSceneNotes.push(cleanedScene);
      continue;
    }
    if (dialogueMode === 'clean-vector' && anchor.kind === 'bubble') continue;
    keptAnchors.push(anchor);
  }
  if (mergedSceneNotes.length > 0) {
    warnings.push('已自动将有人格内的纯背景描述合并，避免幽灵克隆');
  }

  // 与 comicPageEngine 同源背景检测：格内已有明确背景词时不重复注入全页氛围，否则补齐光影氛围。
  const sceneAtmosphere = (page.aiPage?.sceneAtmosphere || '').trim();
  const hasExplicitBackground = EXPLICIT_BACKGROUND_REGEX.test(panel.prompt || '')
    || keptAnchors.some(anchor => anchor.kind !== 'bubble' && EXPLICIT_BACKGROUND_REGEX.test(anchor.prompt || ''));
  const extraAtmosphere = sceneAtmosphere && !hasExplicitBackground ? sceneAtmosphere : '';

  const guard = evaluateAnchorGuard(panelAnchors, dialogueMode);
  const cappedAnchors = keptAnchors.slice(0, COMIC_ANCHOR_HARD_LIMIT);
  const enabledBubbleAnchors = enabledAnchors.filter(anchor => anchor.kind === 'bubble');
  const hasTextBubble = dialogueMode === 'ai-bubble'
    && enabledBubbleAnchors.some(anchor => Boolean(normalizeComicDialogueText(anchor.bubbleText)));

  const modeFramingTags: string[] = [];
  const color = comicColorHints(page.colorPreference);
  const negParts: string[] = [
    sanitizeComicNegativeConflicts(page.globalNegativePrompt || ''), color.negative,
    sanitizeComicNegativeConflicts(panel.negativePrompt || ''),
  ];

  if (dialogueMode === 'clean-vector') {
    modeFramingTags.push(COMIC_CLEAN_VECTOR_POSITIVE_TAGS);
    negParts.push(COMIC_CLEAN_VECTOR_NEGATIVE_TAGS);
  } else if (enabledBubbleAnchors.length > 0 && !hasTextBubble) {
    // 全部启用气泡均为空泡时追加全局文字负向；通篇不加抗裂格词。
    negParts.push(COMIC_AI_BUBBLE_EMPTY_GLOBAL_NEGATIVE_TAGS);
  }

  const quality = resolveComicQualityPreset(page.qualityPresetId, dialogueMode, hasTextBubble);
  const promptParts: Array<string | undefined> = [
    page.globalBasePrompt, color.positive,
    ...modeFramingTags,
    quality.extraQualityTags,
    panel.prompt,
    ...mergedSceneNotes,
    extraAtmosphere,
  ];

  const mapAnchorToBaseCoords = (anchor: ComicAnchor): { x: number; y: number } => {
    const pagePoint = mapPanelLocalAnchorToPage(panel, anchor, page.width, page.height);
    const basePoint = toBasePixel(pagePoint.x, pagePoint.y);
    return {
      x: clampAnchorCoord(basePoint.x / baseWidth),
      y: clampAnchorCoord(basePoint.y / baseHeight),
    };
  };

  const characterAnchors = enabledAnchors.filter(anchor => anchor.kind === 'character');
  const characters: CharacterParams[] = cappedAnchors
    .map(anchor => {
      const compiled = compileAnchorCaption(anchor, dialogueMode, characterAnchors);
      if (!compiled.prompt) return null;
      const baseCoords = mapAnchorToBaseCoords(anchor);
      return {
        id: anchor.id,
        name: anchor.label,
        enabled: true,
        prompt: compiled.prompt,
        negativePrompt: sanitizeComicNegativeConflicts(compiled.negative),
        x: baseCoords.x,
        y: baseCoords.y,
      } satisfies CharacterParams;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const fixed = getNaiModelFixedSettings(page.v5Model, options?.runtime ?? undefined);
  const steps = fixed?.steps ?? (page.steps || getDefaultStepsForModel(page.v5Model));
  const effectiveSeed = options?.forceEmptySeed ? undefined : page.seed;
  const params: NAIParams = {
    model: page.v5Model,
    width: baseWidth,
    height: baseHeight,
    steps,
    scale: page.scale || 5,
    sampler: fixed?.sampler ?? (page.sampler || 'k_euler_ancestral'),
    noiseSchedule: page.noiseSchedule || 'karras',
    cfgRescale: fixed ? 0 : (page.cfgRescale ?? 0),
    variety: page.variety === true,
    qualityPresetId: quality.qualityPresetId,
    ucPresetId: fixed?.ucPresetId ?? (page.ucPresetId || 'light'),
    ...(effectiveSeed !== undefined ? { seed: effectiveSeed } : {}),
    ...resolveComicGenerationReferences(page, { inpainting: true, runtime: options?.runtime }),
    useCoords: Boolean(panel.useCoords) && characters.length > 0,
    characters,
  };

  return {
    prompt: assembleV5TextSafePrompt(promptParts),
    negative: withComicInfillBorderSuppression(negParts.join(', ')),
    params,
    guard,
    warnings,
    strength,
    noise: 0,
    rect,
  };
};

/**
 * 将已生成的整页图片 URL 转为 PNG DataURL 并读出真实像素尺寸，供蒙版精确对齐。
 */
export const loadImageAsDataUrl = async (url: string): Promise<{ dataUrl: string; width: number; height: number }> => {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('加载底图失败，无法启动局部重绘'));
    el.src = url;
  });
  const width = Math.max(64, img.naturalWidth || 832);
  const height = Math.max(64, img.naturalHeight || 1216);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('重绘底图画布初始化失败');
  ctx.drawImage(img, 0, 0, width, height);
  return { dataUrl: canvas.toDataURL('image/png'), width, height };
};

interface PanelInpaintInput {
  baseWidth: number;
  baseHeight: number;
  panel: ComicPanel;
  panels: ComicPanel[];
  pageWidth: number;
  pageHeight: number;
  strength: number;
  isFlashback: boolean;
}

/** 在整页坐标系中确定目标格、保护带与掩码，强度只决定是否清空格内旧图。 */
export const planComicPanelInpaint = (input: PanelInpaintInput) => {
  const { baseWidth: width, baseHeight: height, pageWidth, pageHeight, isFlashback } = input;
  const { offX, offY, visW, visH } = computePageCoverViewport(width, height, pageWidth, pageHeight);
  // 单格没有相邻重绘区域，统一使用常规格缝的外扩与量化参数。
  const params = resolveInfillMaskGeometryParams(14);
  const mapPanel = (panel: ComicPanel) => {
    const region = prepareZoneInfillPanel(
      panelToLayoutGuide(panel, pageWidth, pageHeight),
      { x: 0, y: 0, width: 1, height: 1 },
      visW, visH, params, isFlashback,
    );
    if (!region) return undefined;
    // 先在整页判定出血，再把裁好的多边形与回贴坐标同步映射到原图可见区。
    region.pts = region.pts.map(({ x, y }) => ({ x: offX + x, y: offY + y }));
    region.spec.points = region.pts.map(({ x, y }) => [
      Math.min(1, Math.max(0, x / width)), Math.min(1, Math.max(0, y / height)),
    ]);
    return region;
  };
  const target = mapPanel(input.panel);
  if (!target) throw new Error('单格重绘失败');

  // 包围盒只作粗筛，保护区最终由合成器按真实多边形、边框和叠框光环裁定。
  const paddedBounds = ({ pts, spec }: ZoneInfillPanel) => {
    const box = getPanelBoundingBox(pts, 1, 1);
    const pad = Math.max(spec.borderWidth / 2, spec.insetHaloPx ?? 0) + 3;
    return { left: box.minX - pad, top: box.minY - pad, right: box.maxX + pad, bottom: box.maxY + pad };
  };
  const bounds = paddedBounds(target);
  const targetIndex = input.panels.findIndex(panel => panel.id === input.panel.id);
  const protectedPanels = input.panels.flatMap((panel, index) => {
    if (panel.id === input.panel.id) return [];
    // 叠框在所有主格之上；重绘叠框时不能用其下方的主格或较低叠框覆盖新图。
    if (input.panel.inset) {
      const z = (panel.zIndex || 0) - (input.panel.zIndex || 0);
      if (!panel.inset || z < 0 || (z === 0 && index < targetIndex)) return [];
    }
    const other = mapPanel(panel);
    if (!other) return [];
    const box = paddedBounds(other);
    if (box.right < bounds.left || box.bottom < bounds.top || box.left > bounds.right || box.top > bounds.bottom) return [];
    return [other.spec];
  });

  return {
    target,
    protectedPanels,
    params,
    guideColor: isFlashback ? '#ffffff' : '#0a0a0a',
    clearInterior: clearsPanelBeforeRedraw(input.strength),
  };
};

/** 单格始终保留原生整页上下文，合成时以未加保护带的成品为底，只替换目标多边形。 */
export const prepareComicPanelInpaintEdit = async (
  input: PanelInpaintInput & { baseDataUrl: string },
): Promise<PreparedImageEdit> => {
  const { baseWidth: width, baseHeight: height, isFlashback } = input;
  const { target, protectedPanels, params, guideColor, clearInterior } = planComicPanelInpaint(input);
  const image = document.createElement('canvas');
  const mask = document.createElement('canvas');
  image.width = mask.width = width;
  image.height = mask.height = height;
  const ctx = image.getContext('2d');
  const maskCtx = mask.getContext('2d');
  if (!ctx) throw new Error('无法初始化局部重绘底图画布');
  if (!maskCtx) throw new Error('无法初始化局部重绘掩码画布');
  const originalImage = await dataUrlToBlob(input.baseDataUrl);
  const bitmap = await createImageBitmap(originalImage);
  try {
    ctx.drawImage(bitmap, 0, 0, width, height);
  } finally {
    bitmap.close();
  }

  // 普通白底微调沿用原图的框线。清空时仅保留细引导，避免在邻格一侧再铺黑带。
  const fineGuide = !isFlashback && !target.spec.inset && target.spec.borderWidth > 0;
  if (!fineGuide) {
    ctx.save();
    tracePolygon(ctx, target.pts);
    ctx.rect(0, 0, width, height);
    ctx.clip('evenodd');
    strokeInfillFrame(ctx, target, guideColor, params.guideOutPx * 2);
    ctx.restore();
  }
  if (clearInterior) {
    tracePolygon(ctx, target.pts);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    strokeInfillFrame(ctx, target, guideColor, fineGuide ? 2 : params.seamWidth * 2);
  }

  tracePolygon(maskCtx, target.pts);
  maskCtx.fillStyle = '#ffffff';
  maskCtx.fill();
  const seal = clearInterior && !isFlashback && target.spec.borderWidth > 0
    ? maskCtx.getImageData(0, 0, width, height).data
    : undefined;
  strokeInfillFrame(maskCtx, target, '#ffffff', params.maskExpandPx * 2);
  const coverage = maskCtx.getImageData(0, 0, width, height);
  const { maskBinary, maskRgba } = quantizeCoverageBlockMaskRgba(coverage.data, width, height, params.covThreshold);
  coverage.data.set(maskRgba);
  maskCtx.putImageData(coverage, 0, 0);

  // 只封住整格清空后被量化漏掉的白点，回忆页的保护色与清空色相同。
  if (seal) {
    const base = ctx.getImageData(0, 0, width, height);
    for (let i = 0; i < maskBinary.length; i++) {
      const p = i * 4;
      if (maskBinary[i] || seal[p + 3] <= 127) continue;
      base.data[p] = base.data[p + 1] = base.data[p + 2] = 10;
      base.data[p + 3] = 255;
    }
    ctx.putImageData(base, 0, 0);
  }

  return {
    image: image.toDataURL('image/png'),
    mask: mask.toDataURL('image/png'),
    originalImage,
    panelTrimComposition: {
      mode: 'single-panel-patch',
      basePageImage: input.baseDataUrl,
      gutterColor: isFlashback ? '#08080a' : '#ffffff',
      isFlashback,
      panels: [target.spec],
      protectedPanels,
    },
    requestWidth: width,
    requestHeight: height,
    sourceWidth: width,
    sourceHeight: height,
  };
};

import type { CharacterParams, NAIParams } from '../../types';
import {
  dataUrlToBlob,
  getFocusedImageEditGeometry,
  type ImageEditRect,
  type PreparedImageEdit,
} from '../imageEdit';
import { getDefaultStepsForModel, isNaiMediumModel } from '../naiModels';
import type { NaiRuntimeConfig } from '../naiRuntime';
import {
  clampAnchorCoord,
  matchFreeOpusResolution,
} from './comicGeometry';
import {
  buildReversePixelLockMaskAlpha,
  panelToLayoutGuide,
  quantizeCoverageBlockMaskRgba,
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
  assembleV5TextSafePrompt,
  cleanCommaList,
  COMIC_AI_BUBBLE_EMPTY_GLOBAL_NEGATIVE_TAGS,
  COMIC_CLEAN_VECTOR_NEGATIVE_TAGS,
  COMIC_CLEAN_VECTOR_POSITIVE_TAGS,
  COMIC_EMPTY_BUBBLE_CAPTION,
  COMIC_EMPTY_BUBBLE_NEGATIVE_TAGS,
  resolveComicBubblePromptTags,
  resolveComicQualityPreset,
  resolveComicTailDirection,
  sanitizeComicNegativeConflicts,
} from './comicPromptShared';
import {
  resolveComicGenerationReferences,
  resolveComicReferenceCapabilities,
} from './comicReferences';
import type {
  ComicAnchor,
  ComicDialogueMode,
  ComicPageDraft,
  ComicPanel,
  ComicPoint,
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
  focused: boolean;
  rect: ComicPanelInpaintRect;
  focusedRect: ImageEditRect;
  skippedPreciseRefs: boolean;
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

const resolveStrength = (value: number | undefined): number => {
  const raw = typeof value === 'number' && Number.isFinite(value)
    ? value
    : COMIC_PANEL_INPAINT_DEFAULT_STRENGTH;
  return Math.max(0.4, Math.min(0.99, raw));
};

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
    const bubbleText = anchor.bubbleText?.trim() || '';

    if (bubbleText) {
      return {
        prompt: assembleV5TextSafePrompt([shape, tailCue, anchor.prompt], { explicitText: bubbleText }),
        negative: baseNeg,
      };
    }

    return {
      prompt: assembleV5TextSafePrompt([shape, tailCue, COMIC_EMPTY_BUBBLE_CAPTION, anchor.prompt]),
      negative: cleanCommaList([baseNeg, COMIC_EMPTY_BUBBLE_NEGATIVE_TAGS].filter(Boolean).join(', ')),
    };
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

const resolvePanelRawPoints = (panel: ComicPanel): ComicPoint[] => (
  panel.points && panel.points.length >= 3
    ? panel.points
    : [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]
);

/**
 * 编译单格「逆向像素锁局部重绘」V5 请求：
 * - 只针对当前 ComicPanel，消费旋转后的多边形与包围盒；
 * - 绝不加入 `single panel` / `multiple views` 等跨格防裂词（局部蒙版已限定单格，防裂词会干扰单格构图）；
 * - 精准参考按模型 inpainting 能力判断，关闭能力时返回 `skippedPreciseRefs: true`。
 */
export const buildComicPanelInpaintRequest = (
  page: ComicPageDraft,
  panel: ComicPanel,
  options?: {
    strength?: number;
    focused?: boolean;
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
  const focused = options?.focused !== false;
  const strength = resolveStrength(options?.strength);
  const dialogueMode: ComicDialogueMode = page.dialogueMode === 'ai-bubble' ? 'ai-bubble' : 'clean-vector';
  const warnings: string[] = [];

  const panelAnchors = panel.anchors || [];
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
    && enabledBubbleAnchors.some(anchor => Boolean(anchor.bubbleText?.trim()));

  const modeFramingTags: string[] = [];
  const negParts: string[] = [
    sanitizeComicNegativeConflicts(page.globalNegativePrompt || ''),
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
    page.globalBasePrompt,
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

  const isMedium = isNaiMediumModel(page.v5Model);
  const steps = isMedium ? 14 : (page.steps || getDefaultStepsForModel(page.v5Model));
  const targetRes = focused
    ? matchFreeOpusResolution(page.width * pageRect.width, page.height * pageRect.height)
    : matchFreeOpusResolution(page.width, page.height);

  // 围绕页面格框向外扩 12% 上下文边距，再经 cover 视口映射到底图原图像素坐标。
  const padX = pageRect.width * 0.12;
  const padY = pageRect.height * 0.12;
  const fx = Math.max(0, pageRect.x - padX);
  const fy = Math.max(0, pageRect.y - padY);
  const fw = Math.min(1 - fx, pageRect.width + padX * 2);
  const fh = Math.min(1 - fy, pageRect.height + padY * 2);
  const focusedTopLeft = toBasePixel(fx, fy);
  const focusedBottomRight = toBasePixel(fx + fw, fy + fh);
  const focusedRect: ImageEditRect = {
    x: Math.round(focusedTopLeft.x),
    y: Math.round(focusedTopLeft.y),
    width: Math.max(64, Math.round(focusedBottomRight.x - focusedTopLeft.x)),
    height: Math.max(64, Math.round(focusedBottomRight.y - focusedTopLeft.y)),
  };

  const capabilities = resolveComicReferenceCapabilities(page.v5Model, options?.runtime);
  const preciseRefsRequested = Boolean(
    page.characterReferences?.enabled
    && page.characterReferences.slots.length > 0,
  );
  const skippedPreciseRefs = preciseRefsRequested && !capabilities.preciseInpainting;
  if (skippedPreciseRefs) {
    warnings.push('当前模型局部重绘不支持精准参考，已自动跳过');
  }

  const effectiveSeed = options?.forceEmptySeed ? undefined : page.seed;
  const params: NAIParams = {
    model: page.v5Model,
    width: targetRes.width,
    height: targetRes.height,
    steps,
    scale: page.scale || 5,
    sampler: isMedium ? 'k_euler_ancestral' : (page.sampler || 'k_euler_ancestral'),
    noiseSchedule: page.noiseSchedule || 'karras',
    cfgRescale: isMedium ? 0 : (page.cfgRescale ?? 0),
    variety: page.variety === true,
    qualityPresetId: quality.qualityPresetId,
    ucPresetId: isMedium ? 'heavy' : (page.ucPresetId || 'light'),
    ...(effectiveSeed !== undefined ? { seed: effectiveSeed } : {}),
    ...resolveComicGenerationReferences(page, { inpainting: true, runtime: options?.runtime }),
    useCoords: Boolean(panel.useCoords) && characters.length > 0,
    characters,
  };

  return {
    prompt: assembleV5TextSafePrompt(promptParts),
    negative: cleanCommaList(negParts.filter(Boolean).join(', ')),
    params,
    guard,
    warnings,
    strength,
    noise: 0,
    focused,
    rect,
    focusedRect,
    skippedPreciseRefs,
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

const canvasToPngBlob = async (canvas: HTMLCanvasElement): Promise<Blob> => {
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(v => resolve(v), 'image/png'));
    if (blob) return blob;
  }
  return dataUrlToBlob(canvas.toDataURL('image/png'));
};

/**
 * 构建单格「旋转多边形 1/8 二值块掩码 + 逆向像素锁」局部重绘原料：
 * - Focused 时按 getFocusedImageEditGeometry 裁剪放大；
 * - 以旋转后多边形绘制 4px 外扩描边掩码，1/8 块量化后生成严格二值蒙版；
 * - compositeMask 中 mask=0 像素 alpha=0（整页/邻格 100% 比特保留原图），重绘内缘 2px 羽化。
 */
export const prepareComicPanelInpaintEdit = async (input: {
  baseDataUrl: string;
  baseWidth: number;
  baseHeight: number;
  panel: ComicPanel;
  pageWidth: number;
  pageHeight: number;
  focused: boolean;
  focusedRect?: ImageEditRect;
}): Promise<PreparedImageEdit> => {
  const originalImage = await dataUrlToBlob(input.baseDataUrl);
  const bitmap = await createImageBitmap(originalImage);
  const focusedGeometry = input.focused && input.focusedRect
    ? getFocusedImageEditGeometry(input.baseWidth, input.baseHeight, input.focusedRect, undefined)
    : undefined;
  const crop = focusedGeometry?.crop ?? { x: 0, y: 0, width: input.baseWidth, height: input.baseHeight };
  const reqW = focusedGeometry?.requestWidth ?? input.baseWidth;
  const reqH = focusedGeometry?.requestHeight ?? input.baseHeight;

  // 1. 请求分辨率底图：Focused 时裁剪放大，全页模式使用原底图。
  const reqImgCanvas = document.createElement('canvas');
  reqImgCanvas.width = reqW;
  reqImgCanvas.height = reqH;
  const rCtx = reqImgCanvas.getContext('2d');
  if (!rCtx) {
    bitmap.close();
    throw new Error('无法初始化局部重绘底图画布');
  }
  rCtx.imageSmoothingQuality = 'high';
  rCtx.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, reqW, reqH);
  bitmap.close();

  // 2. 在请求分辨率下绘制旋转后的多边形掩码（白=重绘，黑=保留）。
  const interiorCanvas = document.createElement('canvas');
  interiorCanvas.width = reqW;
  interiorCanvas.height = reqH;
  const mCtx = interiorCanvas.getContext('2d');
  if (!mCtx) throw new Error('无法初始化局部重绘掩码画布');
  mCtx.fillStyle = '#000000';
  mCtx.fillRect(0, 0, reqW, reqH);

  const mapOrigPxToReq = (ox: number, oy: number) => ({
    x: ((ox - crop.x) / Math.max(1, crop.width)) * reqW,
    y: ((oy - crop.y) / Math.max(1, crop.height)) * reqH,
  });

  const viewport = computePageCoverViewport(input.baseWidth, input.baseHeight, input.pageWidth, input.pageHeight);
  const guide = panelToLayoutGuide(input.panel, input.pageWidth, input.pageHeight);
  const points = guide.points && guide.points.length >= 3
    ? guide.points
    : resolvePanelRawPoints(input.panel);
  const pts = points.map(pt => mapOrigPxToReq(
    viewport.offX + pt.x * viewport.visW,
    viewport.offY + pt.y * viewport.visH,
  ));
  if (pts.length >= 3) {
    mCtx.save();
    mCtx.beginPath();
    pts.forEach((pt, index) => {
      if (index === 0) mCtx.moveTo(pt.x, pt.y);
      else mCtx.lineTo(pt.x, pt.y);
    });
    mCtx.closePath();
    mCtx.fillStyle = '#ffffff';
    mCtx.fill();
    mCtx.strokeStyle = '#ffffff';
    mCtx.lineWidth = 4;
    mCtx.lineJoin = 'miter';
    mCtx.stroke();
    mCtx.restore();
  }

  // 3. 1/8 严格二值块量化 + 2px 内缘羽化逆向像素锁。
  const intImg = mCtx.getImageData(0, 0, reqW, reqH);
  const { maskBinary, maskRgba } = quantizeCoverageBlockMaskRgba(intImg.data, reqW, reqH, 0.3);

  const reqMaskCanvas = document.createElement('canvas');
  reqMaskCanvas.width = reqW;
  reqMaskCanvas.height = reqH;
  const rmCtx = reqMaskCanvas.getContext('2d');
  if (!rmCtx) throw new Error('无法写入重绘掩码画布');
  const rmData = rmCtx.createImageData(reqW, reqH);
  rmData.data.set(maskRgba);
  rmCtx.putImageData(rmData, 0, 0);

  const revAlpha = buildReversePixelLockMaskAlpha(maskBinary, reqW, reqH, 2);
  const compCanvas = document.createElement('canvas');
  compCanvas.width = reqW;
  compCanvas.height = reqH;
  const cCtx = compCanvas.getContext('2d');
  if (!cCtx) throw new Error('无法写入逆向像素锁回贴蒙版');
  const compImg = cCtx.createImageData(reqW, reqH);
  for (let i = 0; i < reqW * reqH; i++) {
    const p = i * 4;
    compImg.data[p] = 255;
    compImg.data[p + 1] = 255;
    compImg.data[p + 2] = 255;
    compImg.data[p + 3] = revAlpha[i];
  }
  cCtx.putImageData(compImg, 0, 0);

  return {
    image: focusedGeometry ? reqImgCanvas.toDataURL('image/png') : input.baseDataUrl,
    mask: reqMaskCanvas.toDataURL('image/png'),
    originalImage,
    compositeMask: await canvasToPngBlob(compCanvas),
    requestWidth: reqW,
    requestHeight: reqH,
    sourceWidth: input.baseWidth,
    sourceHeight: input.baseHeight,
    focusedGeometry,
  };
};

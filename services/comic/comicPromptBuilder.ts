import type { CharacterParams, NAIParams } from '../../types';
import { getDefaultStepsForModel, isNaiMediumModel } from '../naiModels';
import { resolveComicGenerationReferences } from './comicReferences';
import { clampAnchorCoord, getPanelTargetResolution } from './comicGeometry';
import {
  assembleV5TextSafePrompt,
  cleanCommaList,
  COMIC_BUBBLE_SHAPE_PROMPT_MAP,
  MONOCHROME_NEGATIVE_TAGS,
  registerComicBubbleShapePromptTags,
  resolveComicAssetPromptTags,
  resolveComicBubblePromptTags,
  resolveComicElementPromptTags,
  resolveComicQualityPreset,
  sanitizeComicNegativeConflicts,
  stripColorTagsForMonochrome,
  type ComicAssetLookup,
  type ComicPromptCompileOptions,
} from './comicPromptShared';
import type {
  ComicAnchor,
  ComicPageDraft,
  ComicPanel,
  ComicV5ModelId,
} from './comicTypes';

export {
  assembleV5TextSafePrompt,
  cleanCommaList,
  COMIC_BUBBLE_SHAPE_PROMPT_MAP,
  MONOCHROME_NEGATIVE_TAGS,
  registerComicBubbleShapePromptTags,
  resolveComicAssetPromptTags,
  resolveComicBubblePromptTags,
  resolveComicElementPromptTags,
  resolveComicQualityPreset,
  sanitizeComicNegativeConflicts,
  stripColorTagsForMonochrome,
};

/** 全精画质单次生图推荐锚点上限（实测 4~12 槽为全精甜点区）。 */
export const COMIC_ANCHOR_SOFT_LIMIT = 12;

/** 网关单次生图锚点硬红线（实测 24 槽全中，32 槽触发 422 拒收）。 */
export const COMIC_ANCHOR_HARD_LIMIT = 24;

export const COMIC_V5_MODELS: Array<{ id: ComicV5ModelId; label: string; badge: string }> = [
  { id: 'nai-diffusion-5-full', label: 'V5 Full (High)', badge: '全精 23 步' },
  { id: 'nai-diffusion-5-full-medium', label: 'V5 Full (Medium)', badge: '快速 14 步' },
  { id: 'nai-diffusion-5-curated', label: 'V5 Curated', badge: '精选 23 步' },
];

const compileAnchorCaption = (
  anchor: ComicAnchor,
  dialogueMode: ComicPageDraft['dialogueMode'],
  monochrome: boolean,
  assetLookup?: ComicAssetLookup,
): { prompt: string; negative: string } => {
  const baseNeg = anchor.negativePrompt.trim();

  if (anchor.kind === 'bubble') {
    const shape = resolveComicBubblePromptTags({
      shape: anchor.bubbleShape,
      customAssetId: anchor.customAssetId,
      aiPromptTags: anchor.aiPromptTags,
      assetLookup,
    });
    if (dialogueMode === 'ai-text' && anchor.bubbleText?.trim()) {
      return {
        prompt: assembleV5TextSafePrompt([shape, anchor.prompt], {
          monochrome,
          explicitText: anchor.bubbleText.trim(),
        }),
        negative: baseNeg,
      };
    }
    return {
      prompt: assembleV5TextSafePrompt(
        [shape, 'empty speech bubble, blank speech bubble, no text inside bubble', anchor.prompt],
        { monochrome },
      ),
      negative: cleanCommaList([baseNeg, 'text, letters, gibberish, watermark'].filter(Boolean).join(', ')),
    };
  }

  const extraAssetTags = resolveComicElementPromptTags(anchor, assetLookup);

  if (anchor.kind === 'inset') {
    return {
      prompt: assembleV5TextSafePrompt(
        ['inset panel, white bordered close-up box, picture-in-picture', anchor.prompt, extraAssetTags],
        { monochrome },
      ),
      negative: monochrome ? cleanCommaList([baseNeg, MONOCHROME_NEGATIVE_TAGS].filter(Boolean).join(', ')) : baseNeg,
    };
  }

  if (anchor.kind === 'scene') {
    return {
      prompt: assembleV5TextSafePrompt([anchor.prompt, extraAssetTags], { monochrome }),
      negative: monochrome ? cleanCommaList([baseNeg, MONOCHROME_NEGATIVE_TAGS].filter(Boolean).join(', ')) : baseNeg,
    };
  }

  // character
  return {
    prompt: assembleV5TextSafePrompt([anchor.prompt, extraAssetTags], { monochrome }),
    negative: monochrome ? cleanCommaList([baseNeg, MONOCHROME_NEGATIVE_TAGS].filter(Boolean).join(', ')) : baseNeg,
  };
};

export interface ComicAnchorGuardSummary {
  activeCount: number;
  softLimit: number;
  hardLimit: number;
  level: 'ok' | 'soft-warning' | 'hard-exceeded';
  mergedGhostBgCount: number;
}

export const evaluateAnchorGuard = (anchors: ComicAnchor[]): ComicAnchorGuardSummary => {
  const enabled = anchors.filter(item => item.enabled);
  const hasCharacter = enabled.some(item => item.kind === 'character');
  const mergedGhostBgCount = hasCharacter
    ? enabled.filter(item => item.kind === 'scene' && /\bno\s+humans\b/i.test(item.prompt)).length
    : 0;
  const activeCount = enabled.length - mergedGhostBgCount;
  const level = activeCount > COMIC_ANCHOR_HARD_LIMIT
    ? 'hard-exceeded'
    : activeCount > COMIC_ANCHOR_SOFT_LIMIT
      ? 'soft-warning'
      : 'ok';
  return {
    activeCount,
    softLimit: COMIC_ANCHOR_SOFT_LIMIT,
    hardLimit: COMIC_ANCHOR_HARD_LIMIT,
    level,
    mergedGhostBgCount,
  };
};

export interface CompiledComicPanelRequest {
  prompt: string;
  negative: string;
  params: NAIParams;
  guard: ComicAnchorGuardSummary;
  warnings: string[];
}

/**
 * 编译单格手动精控 V5 生成请求（应用全部实测避坑铁律，绝不改写原草稿或角色库）。
 */
export const buildComicPanelGenerationInput = (
  page: ComicPageDraft,
  panel: ComicPanel,
  options?: ComicPromptCompileOptions,
): CompiledComicPanelRequest => {
  const warnings: string[] = [];
  const monochrome = page.colorMode === 'monochrome';
  const resolution = getPanelTargetResolution(panel, page.width, page.height);
  const enabledAnchors = panel.anchors.filter(item => item.enabled);
  const hasCharacter = enabledAnchors.some(item => item.kind === 'character');

  // 铁律 ① 防幽灵克隆：有人格的格子禁止另发独立 no humans 纯背景槽，自动并入该格总描述。
  const mergedSceneNotes: string[] = [];
  const keptAnchors: ComicAnchor[] = [];
  for (const anchor of enabledAnchors) {
    if (hasCharacter && anchor.kind === 'scene' && /\bno\s+humans\b/i.test(anchor.prompt)) {
      const cleanedScene = anchor.prompt.replace(/\bno\s+humans\b/gi, '').trim();
      if (cleanedScene) mergedSceneNotes.push(cleanedScene);
      continue;
    }
    // 无气泡纯画面模式下忽略气泡锚点，省出槽位名额
    if (page.dialogueMode === 'clean-vector' && anchor.kind === 'bubble') {
      continue;
    }
    keptAnchors.push(anchor);
  }

  if (mergedSceneNotes.length > 0) {
    warnings.push('已自动将有人格内的纯背景描述合并，避免幽灵克隆');
  }

  const guard = evaluateAnchorGuard(panel.anchors);
  const cappedAnchors = keptAnchors.slice(0, COMIC_ANCHOR_HARD_LIMIT);

  const modeFramingTags: string[] = [];
  if (monochrome) {
    modeFramingTags.push('monochrome, greyscale, manga, screentone, crisp ink lineart');
  }
  if (page.dialogueMode === 'clean-vector') {
    modeFramingTags.push('no speech bubbles, no text');
  }

  const quality = resolveComicQualityPreset(page.qualityPresetId, page.dialogueMode);

  const panelAssetTags = resolveComicElementPromptTags(panel, options?.assetLookup);

  const promptParts = [
    page.globalBasePrompt,
    ...modeFramingTags,
    quality.extraQualityTags,
    panel.prompt,
    panelAssetTags,
    ...mergedSceneNotes,
  ];

  const globalNeg = sanitizeComicNegativeConflicts(page.globalNegativePrompt, monochrome);
  const panelNeg = sanitizeComicNegativeConflicts(panel.negativePrompt, monochrome);
  const negParts = [globalNeg, panelNeg];
  if (monochrome) negParts.push(MONOCHROME_NEGATIVE_TAGS);
  if (page.dialogueMode === 'clean-vector') negParts.push('speech bubble, dialogue, text, watermark, caption');
  if (page.dialogueMode === 'empty-bubble') negParts.push('text, letters, gibberish, speech text');

  const characters: CharacterParams[] = cappedAnchors
    .map(anchor => {
      const compiled = compileAnchorCaption(anchor, page.dialogueMode, monochrome, options?.assetLookup);
      if (!compiled.prompt) return null;
      return {
        id: anchor.id,
        name: anchor.label,
        enabled: true,
        prompt: compiled.prompt,
        negativePrompt: compiled.negative,
        x: clampAnchorCoord(anchor.x),
        y: clampAnchorCoord(anchor.y),
      } satisfies CharacterParams;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const isMedium = isNaiMediumModel(page.v5Model);
  const steps = isMedium ? 14 : (page.steps || getDefaultStepsForModel(page.v5Model));

  const params: NAIParams = {
    model: page.v5Model,
    width: resolution.width,
    height: resolution.height,
    steps,
    scale: page.scale || 5,
    sampler: isMedium ? 'k_euler_ancestral' : (page.sampler || 'k_euler_ancestral'),
    noiseSchedule: page.noiseSchedule || 'karras',
    cfgRescale: isMedium ? 0 : (page.cfgRescale ?? 0),
    variety: page.variety === true,
    qualityPresetId: quality.qualityPresetId,
    ucPresetId: isMedium ? 'heavy' : (page.ucPresetId || 'light'),
    ...(page.seed !== undefined ? { seed: page.seed } : {}),
    ...resolveComicGenerationReferences(page),
    useCoords: panel.useCoords && characters.length > 0,
    characters,
  };

  return {
    prompt: assembleV5TextSafePrompt(promptParts, { monochrome }),
    negative: cleanCommaList(negParts.filter(Boolean).join(', ')),
    params,
    guard,
    warnings,
  };
};

const DANBOORU_CAST_PREFIX = 'danbooru:';

/** 将 Danbooru 词库角色编码为稳定的 castCharacterIds 项。 */
export const encodeDanbooruCastId = (tagName: string, chineseLabel?: string): string => {
  const cleanTag = tagName.trim();
  const cleanLabel = (chineseLabel || '').trim();
  return cleanLabel ? `${DANBOORU_CAST_PREFIX}${cleanTag}|${cleanLabel}` : `${DANBOORU_CAST_PREFIX}${cleanTag}`;
};

/** 解析 castCharacterIds 中的 Danbooru 词库角色项；非词库项返回 null。 */
export const parseDanbooruCastId = (id: string): { tag: string; label: string; prompt: string } | null => {
  if (!id.startsWith(DANBOORU_CAST_PREFIX)) return null;
  const rest = id.slice(DANBOORU_CAST_PREFIX.length);
  const sep = rest.indexOf('|');
  const tag = (sep >= 0 ? rest.slice(0, sep) : rest).trim();
  if (!tag) return null;
  const label = (sep >= 0 ? rest.slice(sep + 1) : '').trim() || tag.replace(/_/g, ' ');
  return {
    tag,
    label,
    prompt: tag.replace(/_/g, ' '),
  };
};

import type { CharacterParams, NAIParams } from '../../types';
import { getDefaultStepsForModel, isNaiMediumModel } from '../naiModels';
import { resolveComicGenerationReferences } from './comicReferences';
import { clampAnchorCoord, getPanelTargetResolution } from './comicGeometry';
import {
  assembleV5TextSafePrompt,
  cleanCommaList,
  COMIC_AI_BUBBLE_ANTI_SPLIT_NEGATIVE_TAGS,
  COMIC_AI_BUBBLE_ANTI_SPLIT_POSITIVE_TAGS,
  COMIC_AI_BUBBLE_EMPTY_GLOBAL_NEGATIVE_TAGS,
  COMIC_BUBBLE_SHAPE_PROMPT_MAP,
  COMIC_CLEAN_VECTOR_NEGATIVE_TAGS,
  COMIC_CLEAN_VECTOR_POSITIVE_TAGS,
  COMIC_EMPTY_BUBBLE_CAPTION,
  COMIC_EMPTY_BUBBLE_NEGATIVE_TAGS,
  registerComicBubbleShapePromptTags,
  resolveComicBubblePromptTags,
  resolveComicQualityPreset,
  resolveComicTailDirection,
  sanitizeComicNegativeConflicts,
  type ComicPromptCompileOptions,
} from './comicPromptShared';
import type {
  ComicAnchor,
  ComicDialogueMode,
  ComicPageDraft,
  ComicPanel,
  ComicV5ModelId,
} from './comicTypes';

export {
  assembleV5TextSafePrompt,
  cleanCommaList,
  COMIC_AI_BUBBLE_ANTI_SPLIT_NEGATIVE_TAGS,
  COMIC_AI_BUBBLE_ANTI_SPLIT_POSITIVE_TAGS,
  COMIC_AI_BUBBLE_EMPTY_GLOBAL_NEGATIVE_TAGS,
  COMIC_BUBBLE_SHAPE_PROMPT_MAP,
  COMIC_CLEAN_VECTOR_NEGATIVE_TAGS,
  COMIC_CLEAN_VECTOR_POSITIVE_TAGS,
  COMIC_EMPTY_BUBBLE_CAPTION,
  COMIC_EMPTY_BUBBLE_NEGATIVE_TAGS,
  registerComicBubbleShapePromptTags,
  resolveComicBubblePromptTags,
  resolveComicQualityPreset,
  resolveComicTailDirection,
  sanitizeComicNegativeConflicts,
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

const compileAnchorCaption = (
  anchor: ComicAnchor,
  dialogueMode: ComicDialogueMode,
  characterAnchors: ComicAnchor[],
): { prompt: string; negative: string } => {
  const baseNeg = anchor.negativePrompt.trim();

  if (anchor.kind === 'bubble') {
    // clean-vector 模式气泡锚点已被忽略，不会走到这里
    if (dialogueMode !== 'ai-bubble') return { prompt: '', negative: '' };

    const shape = resolveComicBubblePromptTags({ shape: anchor.bubbleShape });
    const speaker = findNearestSpeakerAnchor(anchor, characterAnchors);
    const tailDir = resolveComicTailDirection(anchor, speaker);
    const tailCue = tailDir ? `speech bubble tail pointing ${tailDir} toward speaker` : '';
    const bubbleText = anchor.bubbleText?.trim() || '';

    if (bubbleText) {
      // 带台词：走 V5 `Text:` 协议直出文字（严格置于 caption 末尾）
      return {
        prompt: assembleV5TextSafePrompt([shape, tailCue, anchor.prompt], { explicitText: bubbleText }),
        negative: baseNeg,
      };
    }

    // 空泡：强约束空白气泡，槽位级追加文字负向保护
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

export interface ComicAnchorGuardSummary {
  activeCount: number;
  softLimit: number;
  hardLimit: number;
  level: 'ok' | 'soft-warning' | 'hard-exceeded';
  mergedGhostBgCount: number;
}

export const evaluateAnchorGuard = (
  anchors: ComicAnchor[],
  dialogueMode: ComicDialogueMode = 'clean-vector',
): ComicAnchorGuardSummary => {
  // clean-vector 模式忽略全部气泡锚点，也不把它们计入活跃槽位
  const enabled = anchors.filter(item => (
    item.enabled && !(dialogueMode === 'clean-vector' && item.kind === 'bubble')
  ));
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
  _options?: ComicPromptCompileOptions,
): CompiledComicPanelRequest => {
  const warnings: string[] = [];
  const dialogueMode: ComicDialogueMode = page.dialogueMode === 'ai-bubble' ? 'ai-bubble' : 'clean-vector';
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
    // clean-vector 模式忽略全部气泡锚点，省出槽位名额
    if (dialogueMode === 'clean-vector' && anchor.kind === 'bubble') {
      continue;
    }
    keptAnchors.push(anchor);
  }

  if (mergedSceneNotes.length > 0) {
    warnings.push('已自动将有人格内的纯背景描述合并，避免幽灵克隆');
  }

  const guard = evaluateAnchorGuard(panel.anchors, dialogueMode);
  const cappedAnchors = keptAnchors.slice(0, COMIC_ANCHOR_HARD_LIMIT);

  const enabledBubbleAnchors = enabledAnchors.filter(anchor => anchor.kind === 'bubble');
  const hasTextBubble = dialogueMode === 'ai-bubble'
    && enabledBubbleAnchors.some(anchor => Boolean(anchor.bubbleText?.trim()));

  const modeFramingTags: string[] = [];
  const negParts: string[] = [
    sanitizeComicNegativeConflicts(page.globalNegativePrompt),
    sanitizeComicNegativeConflicts(panel.negativePrompt),
  ];

  if (dialogueMode === 'clean-vector') {
    // 实测 6/6 100% 压死 comic 爆泡与裂格
    modeFramingTags.push(COMIC_CLEAN_VECTOR_POSITIVE_TAGS);
    negParts.push(COMIC_CLEAN_VECTOR_NEGATIVE_TAGS);
  } else if (enabledBubbleAnchors.length > 0) {
    // ai-bubble 抗裂格 & 抗黑边配方
    modeFramingTags.push(COMIC_AI_BUBBLE_ANTI_SPLIT_POSITIVE_TAGS);
    negParts.push(COMIC_AI_BUBBLE_ANTI_SPLIT_NEGATIVE_TAGS);
    // 全部启用气泡均为空泡 → 全局追加文字负向；存在带台词气泡时不追加
    if (!hasTextBubble) negParts.push(COMIC_AI_BUBBLE_EMPTY_GLOBAL_NEGATIVE_TAGS);
  }

  const quality = resolveComicQualityPreset(page.qualityPresetId, dialogueMode, hasTextBubble);

  const promptParts = [
    page.globalBasePrompt,
    ...modeFramingTags,
    quality.extraQualityTags,
    panel.prompt,
    ...mergedSceneNotes,
  ];

  const characterAnchors = enabledAnchors.filter(anchor => anchor.kind === 'character');

  const characters: CharacterParams[] = cappedAnchors
    .map(anchor => {
      const compiled = compileAnchorCaption(anchor, dialogueMode, characterAnchors);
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
    prompt: assembleV5TextSafePrompt(promptParts),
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

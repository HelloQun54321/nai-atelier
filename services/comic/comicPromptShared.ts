import { joinNaiTextPrompt, splitNaiTextPrompt } from '../transparentBackground.mjs';
import type {
  ComicColorMode,
  ComicAnchor,
  ComicBubbleShape,
  ComicDialogueMode,
} from './comicTypes';

/** 旧 colorMode 不参与生图，偏好只作用于本次请求的全局词。 */
export const comicColorHints = (mode?: ComicColorMode) => {
  if (mode === 'monochrome') return { positive: 'monochrome, greyscale, screentone', negative: 'full color' };
  if (mode === 'color') return { positive: 'full color', negative: 'monochrome, greyscale' };
  return { positive: '', negative: '' };
};

const COMIC_CONFLICT_NEGATIVE_PATTERNS = [
  /\bscreentone\b/gi,
  /\bhalftone\b/gi,
  /\bmultiple views\b/gi,
  /\bmanga\b/gi,
  /\bcomic\b/gi,
  /\bmonochrome\b/gi,
  /\bgreyscale\b/gi,
  /\bgrayscale\b/gi,
];

/** 规整逗号分隔的英文 Tag 列表，去除多余空白与空段。 */
export const cleanCommaList = (text: string): string => text
  .split(',')
  .map(part => part.replace(/\s+/g, ' ').trim())
  .filter(Boolean)
  .join(', ');

/** 清理负面提示词中会压制漫画网点与分镜表现的冲突词。 */
export const sanitizeComicNegativeConflicts = (negative: string): string => {
  let result = negative;
  for (const pattern of COMIC_CONFLICT_NEGATIVE_PATTERNS) {
    result = result.replace(pattern, '');
  }
  return cleanCommaList(result);
};

export const COMIC_INFILL_BORDER_SUPPRESSION_NEGATIVE_TAGS =
  'white border, border, frame, picture frame, panel border, double border, black border, comic border, margin, inner border, thick border';

/** 仅给局部重绘补齐抑制词，其他手写词的重复次数与顺序保持不变。 */
export const withComicInfillBorderSuppression = (negative: string): string => {
  const tags = COMIC_INFILL_BORDER_SUPPRESSION_NEGATIVE_TAGS.split(', ');
  const remaining = new Set(tags);
  const original = cleanCommaList(negative).split(', ').filter(tag => {
    const key = tag.toLowerCase();
    return tag && (!tags.includes(key) || remaining.delete(key));
  });
  return [...original, ...remaining].join(', ');
};

/** 台词只去掉包裹整句的引号，保留正文内引号、标点和手动断行。 */
export const normalizeComicDialogueText = (raw?: string): string => {
  const text = (raw || '').replace(/\r\n?/g, '\n').trim().replace(/^text:(?!:)\s*/i, '');
  if (text.length >= 2 && (
    (text.startsWith('"') && text.endsWith('"')) || (text.startsWith('“') && text.endsWith('”'))
  )) return text.slice(1, -1).trim();
  return text;
};

/**
 * V5 `Text:` 提示词语法硬约束：
 * 使用 `splitNaiTextPrompt` / `joinNaiTextPrompt` 拆分所有片段中的 `Text:` 画面字，
 * 确保任意普通 Tag（含氛围词 / 质量词）永远拼在描述区，
 * `Text: ...` 永远位于整段 caption 绝对末尾，绝不被 V5 当成画面字原样印出。
 */
export const assembleV5TextSafePrompt = (
  parts: Array<string | undefined | null>,
  options?: { explicitText?: string },
): string => {
  const descriptions: string[] = [];
  const textClauses: string[] = [];
  for (const raw of parts) {
    const trimmed = (raw || '').trim();
    if (!trimmed) continue;
    const { description, text } = splitNaiTextPrompt(trimmed);
    const cleanedDesc = description.trim();
    if (cleanedDesc) descriptions.push(cleanedDesc);
    const literal = normalizeComicDialogueText(text);
    if (literal) textClauses.push('Text: ' + literal);
  }
  const explicit = normalizeComicDialogueText(options?.explicitText);
  if (explicit) {
    const clause = 'Text: ' + explicit;
    if (!textClauses.includes(clause)) textClauses.push(clause);
  }
  const mergedDesc = cleanCommaList(descriptions.join(', '));
  if (!textClauses.length) return mergedDesc;
  const mergedText = textClauses.join('\n');
  return mergedDesc ? joinNaiTextPrompt(mergedDesc, mergedText) : mergedText;
};

/**
 * 当本格存在直出短台词（ai-bubble 模式且至少 1 个带台词气泡）时，剥离默认质量预设里的 `no text`
 * （保留原本美感质量词），防止全局 `no text` 与 `Text:` 锚点互相打架。
 * 空泡或无台词时保持 qualityPresetId 原样。
 */
export const resolveComicQualityPreset = (
  requestedQualityId: string | undefined,
  dialogueMode: ComicDialogueMode,
  hasDialogueText = false,
): { qualityPresetId: string; extraQualityTags: string } => {
  const id = (requestedQualityId || '').trim() || 'standard';
  if (dialogueMode === 'ai-bubble' && hasDialogueText) {
    if (id === 'standard') {
      return { qualityPresetId: 'none', extraQualityTags: 'very aesthetic, masterpiece' };
    }
    if (id === 'light') {
      return { qualityPresetId: 'none', extraQualityTags: 'very aesthetic, amazing quality' };
    }
  }
  return { qualityPresetId: id, extraQualityTags: '' };
};

/** V5 编译器的通用可选参数（默认缺省，保持旧调用 100% 兼容）。 */
export type ComicPromptCompileOptions = Record<string, never>;

/** 内置 12 款漫画气泡的 V5 英文视觉词映射（统一黑描边白底，杜绝彩色厚环怪泡）。 */
export const COMIC_BUBBLE_SHAPE_PROMPT_MAP: Record<ComicBubbleShape, string> = {
  soft: 'soft rounded speech bubble, hand-drawn speech bubble, black outline, solid white fill',
  oval: 'oval speech bubble, black outline, solid white fill',
  rounded: 'rounded rectangular speech bubble, black outline, solid white fill',
  caption: 'rectangular narration box, white caption box, black outline, solid white fill',
  shout: 'jagged speech bubble, spiky shout bubble, black outline, solid white fill',
  harsh: 'spiky starburst speech bubble, sharp jagged shock bubble, black outline, solid white fill',
  thought: 'cloud thought bubble, fluffy thought bubble, black outline, solid white fill',
  'ellipse-mind': 'oval thought bubble, trailing dots thought bubble, black outline, solid white fill',
  polygon: 'angular polygonal speech bubble, sharp corner speech bubble, black outline, solid white fill',
  concentration: 'radial speedline speech bubble, sunburst focus bubble, dramatic speech bubble, black outline, solid white fill',
  strokes: 'sketchy hand-drawn speech bubble, loose single-stroke outline bubble, black outline, solid white fill',
  'double-strokes': 'double-outlined speech bubble, psychological sketch bubble, layered ink outline bubble, black outline, solid white fill',
};

/** 面向未来自定义/扩展气泡形状的可注册映射表。 */
const dynamicBubbleShapePromptRegistry = new Map<string, string>();

/**
 * 注册或覆盖指定气泡形状 ID 的英文 V5 提示词，供未来扩展新气泡类型或插件使用。
 */
export const registerComicBubbleShapePromptTags = (shapeId: string, tags: string): void => {
  const cleanId = (shapeId || '').trim();
  const cleanTags = cleanCommaList(tags || '');
  if (!cleanId || !cleanTags) return;
  dynamicBubbleShapePromptRegistry.set(cleanId, cleanTags);
};

/** 读取某个气泡形状 ID 当前生效的英文提示词（动态注册表优先于内置 12 款）。 */
const lookupBubbleShapePromptTags = (shapeId: string | undefined): string | undefined => {
  const key = (shapeId || '').trim();
  if (!key) return undefined;
  const custom = dynamicBubbleShapePromptRegistry.get(key);
  if (custom) return custom;
  if (Object.prototype.hasOwnProperty.call(COMIC_BUBBLE_SHAPE_PROMPT_MAP, key)) {
    return COMIC_BUBBLE_SHAPE_PROMPT_MAP[key as ComicBubbleShape];
  }
  return undefined;
};

/**
 * 统一解析气泡锚点的英文 V5 形状提示词。
 * 优先级：内置 12 款/注册表形状映射 -> `'speech bubble, black outline, solid white fill'`。
 */
export const resolveComicBubblePromptTags = (input: {
  shape?: ComicBubbleShape | string;
}): string => {
  const shapeTags = lookupBubbleShapePromptTags(input.shape);
  if (shapeTags) return shapeTags;
  return 'speech bubble, black outline, solid white fill';
};

/** 2 档气泡方式对应的实测配方常量。 */
export const COMIC_CLEAN_VECTOR_POSITIVE_TAGS = 'no speech bubbles, no text';
export const COMIC_CLEAN_VECTOR_NEGATIVE_TAGS = 'speech bubble, dialogue, text, watermark, caption';
export const COMIC_AI_BUBBLE_ANTI_SPLIT_POSITIVE_TAGS = 'single panel, continuous scene';
export const COMIC_AI_BUBBLE_ANTI_SPLIT_NEGATIVE_TAGS =
  'multiple views, split screen, comic, 2koma, 4koma, manga panels, panel border, black border, white border, letterbox, grid';
export const COMIC_EMPTY_BUBBLE_CAPTION =
  'empty white speech bubble, blank white interior, no person inside, no text inside bubble';
/** 带台词气泡正面的非人物提示：明确只有文字，防止 V5 在定位点中心补画角色小头像。 */
export const COMIC_TEXT_BUBBLE_CAPTION = 'white speech bubble, plain white interior, text only';
/** 所有气泡定位槽强制并入的去人物 / 去头像负面词。 */
export const COMIC_BUBBLE_NO_PERSON_NEGATIVE_TAGS =
  '1girl, 1boy, human, person, character, face, portrait, head, chibi, eyes, hair, upper body, icon, avatar';
export const COMIC_EMPTY_BUBBLE_NEGATIVE_TAGS =
  'text, letters, words, writing, dialogue, signature, watermark';
export const COMIC_AI_BUBBLE_EMPTY_GLOBAL_NEGATIVE_TAGS = 'text, letters, gibberish, speech text';

/**
 * 合并气泡定位槽负面词：
 * - 所有气泡槽（空泡 / 带词泡）强制并入去人物、去头像词；
 * - 仅空泡追加去字词，带词泡绝不误加去字词；
 * - 沿用 `sanitizeComicNegativeConflicts` 清理与漫画表现形式冲突的词。
 */
export const mergeComicBubbleNegativeTags = (
  baseNegative: string | undefined,
  options: { empty: boolean },
): string => {
  const merged = cleanCommaList([
    sanitizeComicNegativeConflicts(baseNegative || ''),
    COMIC_BUBBLE_NO_PERSON_NEGATIVE_TAGS,
    ...(options.empty ? [COMIC_EMPTY_BUBBLE_NEGATIVE_TAGS] : []),
  ].filter(Boolean).join(', '));
  // 按逗号拆分后不区分大小写去重，避免用户手写 1girl/face 等词时重复叠词
  const seen = new Set<string>();
  return merged
    .split(',')
    .map(part => part.trim())
    .filter(Boolean)
    .filter(tag => {
      const key = tag.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(', ');
};

/**
 * 编译单个气泡定位槽的 V5 正面词与负面词：
 * - 带台词：保留 `Text:` 协议直出，追加 `text only` 类非人物正面约束；
 * - 空泡：追加空泡 + `no person inside` 约束，并合并去字词；
 * - 两者统一走去人物负面词，避免模型在气泡中心画出 Q 版小头像。
 */
export const buildComicBubbleSlotPrompt = (input: {
  shapeTags: string;
  prefixParts?: Array<string | undefined | null>;
  suffixParts?: Array<string | undefined | null>;
  literalText?: string;
  baseNegative?: string;
}): { prompt: string; negative: string } => {
  const literalText = normalizeComicDialogueText(input.literalText);
  const prefix = (input.prefixParts || []).filter((part): part is string => Boolean(part && part.trim()));
  const suffix = (input.suffixParts || []).filter((part): part is string => Boolean(part && part.trim()));
  if (literalText) {
    return {
      prompt: assembleV5TextSafePrompt([
        ...prefix,
        input.shapeTags,
        COMIC_TEXT_BUBBLE_CAPTION,
        ...suffix,
      ], { explicitText: input.literalText }),
      negative: mergeComicBubbleNegativeTags(input.baseNegative, { empty: false }),
    };
  }
  return {
    prompt: assembleV5TextSafePrompt([
      ...prefix,
      input.shapeTags,
      COMIC_EMPTY_BUBBLE_CAPTION,
      ...suffix,
    ]),
    negative: mergeComicBubbleNegativeTags(input.baseNegative, { empty: true }),
  };
};

export type ComicTailDirection =
  | 'up'
  | 'up-right'
  | 'right'
  | 'down-right'
  | 'down'
  | 'down-left'
  | 'left'
  | 'up-left';

/**
 * 按最近说话角色锚点计算气泡尾巴方位（页面 y 轴向下）。
 * 返回 `down-left` / `down-right` 等 8 方位，无角色时返回 undefined。
 */
export const resolveComicTailDirection = (
  bubble: Pick<ComicAnchor, 'x' | 'y'>,
  speaker: Pick<ComicAnchor, 'x' | 'y'> | undefined,
): ComicTailDirection | undefined => {
  if (!speaker) return undefined;
  const dx = Number(speaker.x) - Number(bubble.x);
  const dy = Number(speaker.y) - Number(bubble.y);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return undefined;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return 'down';
  let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  if (deg >= 337.5 || deg < 22.5) return 'right';
  if (deg < 67.5) return 'down-right';
  if (deg < 112.5) return 'down';
  if (deg < 157.5) return 'down-left';
  if (deg < 202.5) return 'left';
  if (deg < 247.5) return 'up-left';
  if (deg < 292.5) return 'up';
  return 'up-right';
};

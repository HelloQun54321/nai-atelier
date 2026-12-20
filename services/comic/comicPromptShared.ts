import { joinNaiTextPrompt, splitNaiTextPrompt } from '../transparentBackground.mjs';
import type {
  ComicAssetAiMetadata,
  ComicBubbleShape,
  ComicDialogueMode,
} from './comicTypes';

/** 黑白网点漫专用色相负面压制词（仅作用于发送副本）。 */
export const MONOCHROME_NEGATIVE_TAGS =
  'color, colored, colorful, vibrant colors, full color, chromatic, red, blue, green, yellow, pink, purple, orange';

const MONOCHROME_HUE_WORDS = [
  'red', 'crimson', 'scarlet', 'vermilion', 'burgundy', 'maroon',
  'blue', 'navy', 'azure', 'cobalt', 'cyan', 'turquoise', 'teal', 'indigo', 'sky blue', 'light blue', 'dark blue', 'aqua',
  'green', 'emerald', 'lime', 'olive', 'mint', 'dark green', 'light green',
  'yellow', 'gold', 'golden', 'amber', 'blonde', 'blond',
  'orange', 'peach', 'coral', 'ginger', 'auburn',
  'purple', 'violet', 'lavender', 'lilac', 'magenta', 'plum',
  'pink', 'rose', 'salmon',
  'brown', 'beige', 'tan', 'chestnut', 'khaki', 'cream', 'caramel',
  'rainbow', 'multicolored', 'colorful', 'vibrant colors', 'full color', 'colored',
];

const MONOCHROME_HUE_REGEX = new RegExp(
  `\\b(?:${MONOCHROME_HUE_WORDS.sort((a, b) => b.length - a.length).join('|')})\\b`,
  'gi',
);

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

/**
 * 黑白网点漫发送副本净色：剥离纯色相词（保留 black / white / grey / silver 等明度词），
 * 仅作用于发送给 V5 的临时副本，绝不修改用户角色库或草稿原词。
 */
export const stripColorTagsForMonochrome = (text: string): string => {
  if (!text.trim()) return '';
  const stripped = text
    .split(',')
    .map(segment => {
      const cleaned = segment
        .replace(MONOCHROME_HUE_REGEX, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      if (!cleaned || /^[-_:/\\|&+\s{}[\]]+$/.test(cleaned)) return '';
      return cleaned;
    })
    .filter(Boolean)
    .join(', ');
  return cleanCommaList(stripped);
};

/** 清理负面提示词中会压制漫画网点与分镜表现的冲突词。 */
export const sanitizeComicNegativeConflicts = (negative: string, monochrome: boolean): string => {
  let result = negative;
  for (const pattern of COMIC_CONFLICT_NEGATIVE_PATTERNS) {
    if (!monochrome && (pattern.source.includes('monochrome') || pattern.source.includes('greyscale') || pattern.source.includes('grayscale'))) {
      continue;
    }
    result = result.replace(pattern, '');
  }
  return cleanCommaList(result);
};

/**
 * V5 `Text:` 提示词语法硬约束：
 * 使用 `splitNaiTextPrompt` / `joinNaiTextPrompt` 拆分所有片段中的 `Text:` 画面字，
 * 确保任意普通 Tag（含 monochrome / greyscale / 氛围词 / 质量词）永远拼在描述区，
 * `Text: ...` 永远位于整段 caption 绝对末尾，绝不被 V5 当成画面字原样印出。
 */
export const assembleV5TextSafePrompt = (
  parts: Array<string | undefined | null>,
  options?: { monochrome?: boolean; explicitText?: string },
): string => {
  const descriptions: string[] = [];
  const textClauses: string[] = [];
  for (const raw of parts) {
    const trimmed = (raw || '').trim();
    if (!trimmed) continue;
    const { description, text } = splitNaiTextPrompt(trimmed);
    const cleanedDesc = options?.monochrome ? stripColorTagsForMonochrome(description) : description.trim();
    if (cleanedDesc) descriptions.push(cleanedDesc);
    if (text.trim()) textClauses.push(text.trim());
  }
  if (options?.explicitText?.trim()) {
    const rawExplicit = options.explicitText.trim();
    const clause = /^text:/i.test(rawExplicit) ? rawExplicit : `Text: ${rawExplicit}`;
    if (!textClauses.includes(clause)) textClauses.push(clause);
  }
  const mergedDesc = cleanCommaList(descriptions.join(', '));
  if (!textClauses.length) return mergedDesc;
  const mergedText = textClauses.join('\n');
  return mergedDesc ? joinNaiTextPrompt(mergedDesc, mergedText) : mergedText;
};

/**
 * 当分格或整页启用 `ai-text` 直出短台词/拟声词时，剥离默认质量预设里的 `no text`
 * （保留原本美感质量词），防止全局 `no text` 与 `Text:` 锚点互相打架。
 */
export const resolveComicQualityPreset = (
  requestedQualityId: string | undefined,
  dialogueMode: ComicDialogueMode,
): { qualityPresetId: string; extraQualityTags: string } => {
  const id = (requestedQualityId || '').trim() || 'standard';
  if (dialogueMode === 'ai-text') {
    if (id === 'standard') {
      return { qualityPresetId: 'none', extraQualityTags: 'very aesthetic, masterpiece' };
    }
    if (id === 'light') {
      return { qualityPresetId: 'none', extraQualityTags: 'very aesthetic, amazing quality' };
    }
  }
  return { qualityPresetId: id, extraQualityTags: '' };
};

/** 可查询的自定义素材元数据视图（兼容 ComicAssetRecord 与精简对象）。 */
export type ComicCustomAssetLookupItem = ComicAssetAiMetadata & {
  id?: string;
  name?: string;
  kind?: string;
};

/** 按素材 ID 解析自定义素材 AI 元数据的查找函数。 */
export type ComicAssetLookup = (id: string) => ComicCustomAssetLookupItem | undefined;

/** V5 编译器的通用可选参数（默认缺省，保持旧调用 100% 兼容）。 */
export interface ComicPromptCompileOptions {
  assetLookup?: ComicAssetLookup;
}

/** 全部 12 款 FramePlanner2 内置漫画气泡的 V5 英文视觉词映射。 */
export const COMIC_BUBBLE_SHAPE_PROMPT_MAP: Record<ComicBubbleShape, string> = {
  soft: 'soft rounded speech bubble, hand-drawn speech bubble, white opaque speech bubble',
  oval: 'oval speech bubble, white opaque speech bubble',
  rounded: 'rounded rectangular speech bubble, white opaque speech bubble',
  caption: 'rectangular narration box, white caption box',
  shout: 'jagged speech bubble, spiky shout bubble, white opaque bubble',
  harsh: 'spiky starburst speech bubble, sharp jagged shock bubble, white opaque bubble',
  thought: 'cloud thought bubble, fluffy thought bubble, white opaque bubble',
  'ellipse-mind': 'oval thought bubble, trailing dots thought bubble, white opaque bubble',
  polygon: 'angular polygonal speech bubble, sharp corner speech bubble, white opaque bubble',
  concentration: 'radial speedline speech bubble, sunburst focus bubble, dramatic speech bubble',
  strokes: 'sketchy hand-drawn speech bubble, loose single-stroke outline bubble, white opaque bubble',
  'double-strokes': 'double-outlined speech bubble, psychological sketch bubble, layered ink outline bubble',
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

const hasEnglishWord = (text: string): boolean => /[a-zA-Z]{2,}/.test(text);

/** 从混合中英文文本中安全提取英文线索，避免纯中文或文件扩展名误入 V5 英文 Tag 区。 */
const extractEnglishCueFromText = (raw: string | undefined): string => {
  const withoutExt = (raw || '').trim().replace(/\.(?:png|webp|svg|jpe?g|gif|avif|bmp)$/i, '');
  if (!withoutExt || !hasEnglishWord(withoutExt)) return '';
  // 若本身包含 CJK 字符，只提取其中的英文短语段
  if (/[\u3040-\u30ff\u3400-\u9fff]/.test(withoutExt)) {
    const matches = withoutExt.match(/[a-zA-Z][a-zA-Z0-9\s_'-]{1,}/g);
    if (!matches) return '';
    return cleanCommaList(matches.map(m => m.replace(/[_-]+/g, ' ').trim()).join(', '));
  }
  return cleanCommaList(withoutExt.replace(/[_-]+/g, ' '));
};

/**
 * 解析自定义图片/边框/叠加素材对应的英文 V5 提示词。
 * 优先级：显式 `aiPromptTags` -> 英文安全的 `tags` -> 英文安全的 `name`。
 */
export const resolveComicAssetPromptTags = (
  asset: ComicCustomAssetLookupItem | undefined | null,
): string => {
  if (!asset) return '';
  if (typeof asset.aiPromptTags === 'string' && asset.aiPromptTags.trim()) {
    return cleanCommaList(asset.aiPromptTags);
  }
  const tagCues: string[] = [];
  if (Array.isArray(asset.tags)) {
    for (const tag of asset.tags) {
      if (typeof tag !== 'string') continue;
      const cue = extractEnglishCueFromText(tag);
      if (cue) tagCues.push(cue);
    }
  }
  if (tagCues.length > 0) return cleanCommaList(tagCues.join(', '));
  return extractEnglishCueFromText(asset.name);
};

/**
 * 统一解析非气泡元素（人物/场景/特写锚点、分镜格、AI 引导格）关联的自定义素材英文提示词。
 * 优先级：显式 `aiPromptTags` -> `customAssetId` 对应素材的 `aiPromptTags` / 英文安全线索。
 */
export const resolveComicElementPromptTags = (
  element: { customAssetId?: string; aiPromptTags?: string } | undefined | null,
  assetLookup?: ComicAssetLookup,
): string => {
  if (!element) return '';
  if (typeof element.aiPromptTags === 'string' && element.aiPromptTags.trim()) {
    return cleanCommaList(element.aiPromptTags);
  }
  if (element.customAssetId && assetLookup) {
    return resolveComicAssetPromptTags(assetLookup(element.customAssetId));
  }
  return '';
};

/**
 * 统一解析气泡锚点的英文 V5 形状提示词。
 * 优先级：显式 `aiPromptTags` -> `customAssetId` 对应自定义素材的英文线索 -> 内置 12 款/注册表形状映射 -> `'speech bubble'`。
 */
export const resolveComicBubblePromptTags = (input: {
  shape?: ComicBubbleShape | string;
  customAssetId?: string;
  aiPromptTags?: string;
  assetLookup?: ComicAssetLookup;
}): string => {
  if (typeof input.aiPromptTags === 'string' && input.aiPromptTags.trim()) {
    return cleanCommaList(input.aiPromptTags);
  }
  if (input.customAssetId && input.assetLookup) {
    const asset = input.assetLookup(input.customAssetId);
    const assetTags = resolveComicAssetPromptTags(asset);
    if (assetTags) return assetTags;
  }
  const shapeTags = lookupBubbleShapePromptTags(input.shape);
  if (shapeTags) return shapeTags;
  return 'speech bubble';
};

export interface ComicCustomAssetCatalogEntry {
  id: string;
  kind: string;
  name: string;
  aiDescription?: string;
  aiPromptTags?: string;
  tags?: string[];
}

/**
 * 为分镜 AI 生成简洁、受限长度的自定义素材摘要目录。
 */
export const buildComicCustomAssetCatalogForAi = (
  assets: Array<ComicCustomAssetLookupItem & { id?: string }> | undefined,
): ComicCustomAssetCatalogEntry[] => {
  if (!Array.isArray(assets) || assets.length === 0) return [];
  const entries: ComicCustomAssetCatalogEntry[] = [];
  for (const raw of assets) {
    if (!raw || typeof raw !== 'object') continue;
    const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 80) : '';
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 60) : '';
    if (!id || !name) continue;
    const kind = typeof raw.kind === 'string' && raw.kind.trim() ? raw.kind.trim().slice(0, 24) : 'asset';
    const aiDescription = typeof raw.aiDescription === 'string' && raw.aiDescription.trim()
      ? raw.aiDescription.trim().slice(0, 240)
      : undefined;
    const aiPromptTags = typeof raw.aiPromptTags === 'string' && raw.aiPromptTags.trim()
      ? cleanCommaList(raw.aiPromptTags).slice(0, 240)
      : undefined;
    const tags = Array.isArray(raw.tags)
      ? raw.tags
        .filter((t): t is string => typeof t === 'string' && Boolean(t.trim()))
        .map(t => t.trim().slice(0, 32))
        .slice(0, 12)
      : undefined;
    entries.push({
      id,
      kind,
      name,
      ...(aiDescription ? { aiDescription } : {}),
      ...(aiPromptTags ? { aiPromptTags } : {}),
      ...(tags && tags.length > 0 ? { tags } : {}),
    });
    if (entries.length >= 30) break;
  }
  return entries;
};

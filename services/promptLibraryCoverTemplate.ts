import type { CharacterParams, NAIParams, PromptChain } from '../types';
import { combinationPicks, librarySectionOf } from './promptLibraryEntries';
import { isContentRecord, isDirectorySectionKey, rollSectionKey } from './contentRoll';
import { createDefaultRollTemplate, type RollTemplate } from './styleRoll';
import { DEFAULT_NAI_RUNTIME, type NaiRuntimeConfig } from './naiRuntime';
import { getActiveCharacters } from './characterPrompts';
import { compilePrompt } from './promptUtils';
import {
  getEntryPurposes, isPurposeSectionKey, normalizePromptPurposeId, PROMPT_PURPOSE_IDS,
  type PromptPurposeId,
} from './promptPurposes.mjs';
import { getPromptLibraryDirectoryPurpose, type PromptLibraryTreeState } from './promptLibraryDirectories';

export type PromptLibraryCoverSceneMode = 'empty' | 'with-lead';

/** 提示词库封面生成模板；与画师／Roll 模板独立存储。 */
export interface PromptLibraryCoverTemplate extends RollTemplate {
  /** 按条目用途自动适配底板与默认主角/多人搭档角色槽；缺省视为 true 兼容旧配置。 */
  autoAdaptByPurpose?: boolean;
  /** 纯场景地点封面模式：默认 empty 清场空镜，with-lead 带主角背影参照。 */
  sceneCoverMode?: PromptLibraryCoverSceneMode;
}

export interface CompiledPromptLibraryCoverRequest {
  prompt: string;
  params: NAIParams;
}

export const PROMPT_LIBRARY_COVER_CHANGED = 'nai-prompt-library-cover-changed';

const MAX_COVER_TEXT_LENGTH = 32_000;
const MAX_COVER_CHARACTERS = 6;
const PLACEHOLDER_PATTERN = /\{(?:content|character)\}/;
const DEFAULT_FALLBACK_LEAD_PROMPT = '1girl, solo';

const LEGACY_PICK_TO_PURPOSE: Record<string, PromptPurposeId> = {
  appearance: 'appearance',
  wardrobe: 'clothing',
  pose: 'pose',
  expression: 'pose',
  scene: 'place',
  camera: 'camera',
};

const VALID_PURPOSE_SET = new Set<string>(PROMPT_PURPOSE_IDS);

/** 检测人物条目正文是否已显式包含背景或场景描述，避免覆盖用户原有背景并防止误伤发色/瞳色词（如 sky blue eyes）。 */
const BACKGROUND_CUE_PATTERNS = [
  /\b(?:background|backdrop|indoors|outdoors|scenery|landscape|cityscape|interior|exterior)\b/i,
  /\b(?:night|starry|blue|cloudy|evening|clear|open)\s+sky\b/i,
  /\b(?:classroom|bedroom|hallway|rooftop|balcony|street|beach|garden|castle|ruins|library|shrine|temple|church|cafe|kitchen|office|courtyard|alley|meadow|desert|canyon|waterfall|mountains?)\b/i,
  /背景|场景|风景|室内|室外/,
];

const hasBackgroundCue = (content: string): boolean => BACKGROUND_CUE_PATTERNS.some(pattern => pattern.test(content));

/** 清理替换占位符或拼接后可能产生的空逗号与首尾多余逗号。 */
const cleanPromptText = (raw: string): string => raw
  .replace(/\s+,/g, ',')
  .replace(/,\s*(?:,\s*)+/g, ', ')
  .replace(/,[ \t]+/g, ', ')
  .replace(/^\s*,\s*/, '')
  .replace(/\s*,\s*$/, '')
  .trim();

const joinPromptParts = (...parts: Array<string | undefined>): string => cleanPromptText(
  parts.map(part => cleanPromptText(String(part || ''))).filter(Boolean).join(', '),
);

const isValidText = (value: unknown): value is string => typeof value === 'string' && value.length <= MAX_COVER_TEXT_LENGTH;

const validateCharacterSectionMap = (value: unknown): void => {
  if (value === undefined) return;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('角色提示词列表无效，最多支持 6 个角色且不能包含替换位');
  }
  for (const entry of Object.values(value as Record<string, unknown>)) {
    if (entry !== undefined && (!isValidText(entry) || PLACEHOLDER_PATTERN.test(entry))) {
      throw new Error('角色提示词列表无效，最多支持 6 个角色且不能包含替换位');
    }
  }
};

const validateTemplateCharacters = (characters: unknown): void => {
  if (characters === undefined) return;
  if (!Array.isArray(characters) || characters.length > MAX_COVER_CHARACTERS) {
    throw new Error('角色提示词列表无效，最多支持 6 个角色且不能包含替换位');
  }
  for (const item of characters) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('角色提示词列表无效，最多支持 6 个角色且不能包含替换位');
    }
    const person = item as Record<string, unknown>;
    if (person.id !== undefined && (typeof person.id !== 'string' || !person.id || person.id.length > 100)) {
      throw new Error('角色提示词列表无效，最多支持 6 个角色且不能包含替换位');
    }
    if (person.enabled !== undefined && typeof person.enabled !== 'boolean') {
      throw new Error('角色提示词列表无效，最多支持 6 个角色且不能包含替换位');
    }
    if (person.prompt !== undefined && (!isValidText(person.prompt) || PLACEHOLDER_PATTERN.test(person.prompt))) {
      throw new Error('角色提示词列表无效，最多支持 6 个角色且不能包含替换位');
    }
    if (person.negativePrompt !== undefined && (!isValidText(person.negativePrompt) || PLACEHOLDER_PATTERN.test(person.negativePrompt))) {
      throw new Error('角色提示词列表无效，最多支持 6 个角色且不能包含替换位');
    }
    if (person.uc !== undefined && (!isValidText(person.uc) || PLACEHOLDER_PATTERN.test(person.uc))) {
      throw new Error('角色提示词列表无效，最多支持 6 个角色且不能包含替换位');
    }
    if (person.x !== undefined && (typeof person.x !== 'number' || !Number.isFinite(person.x) || person.x < 0 || person.x > 1)) {
      throw new Error('角色提示词列表无效，最多支持 6 个角色且不能包含替换位');
    }
    if (person.y !== undefined && (typeof person.y !== 'number' || !Number.isFinite(person.y) || person.y < 0 || person.y > 1)) {
      throw new Error('角色提示词列表无效，最多支持 6 个角色且不能包含替换位');
    }
    validateCharacterSectionMap(person.sections);
    validateCharacterSectionMap(person.sectionNegatives);
  }
};

export const broadcastPromptLibraryCoverChanged = (chainId: string, previewImage: string) => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PROMPT_LIBRARY_COVER_CHANGED, { detail: { chainId, previewImage } }));
};

/** 默认从 Roll 推荐模板派生，仅把 `{style}` 换成 `{content}`，避免空配置无法生成。 */
export const getDefaultPromptLibraryCoverTemplate = (runtime: NaiRuntimeConfig = DEFAULT_NAI_RUNTIME): PromptLibraryCoverTemplate => {
  const template = createDefaultRollTemplate(runtime);
  return {
    ...template,
    prompt: template.prompt.replace('{style}', '{content}'),
    autoAdaptByPurpose: true,
    sceneCoverMode: 'empty',
  };
};

/** 片段用 basePrompt；组合把已填栏位正词拼成一段；角色汇总正文与变量主体。 */
export function promptLibraryCoverContent(chain: PromptChain): string {
  const source = isContentRecord(chain) || librarySectionOf(chain) === 'saved' ? chain : null;
  if (source) {
    return Object.values(combinationPicks(source))
      .filter(row => row?.filled && String(row.text || '').trim())
      .map(row => String(row.text).trim())
      .join(', ');
  }
  if (chain.type === 'character') {
    return compilePrompt(chain, chain.variableValues?.subject || '').trim() || String(chain.basePrompt || '').trim();
  }
  return String(chain.basePrompt || '').trim();
}

export function validatePromptLibraryCoverPlaceholders(template: PromptLibraryCoverTemplate): void {
  const prompt = template?.prompt;
  const character = template?.characterPrompt;
  if (typeof prompt !== 'string' || prompt.length > MAX_COVER_TEXT_LENGTH || typeof template.negativePrompt !== 'string' || template.negativePrompt.length > MAX_COVER_TEXT_LENGTH ||
    (character !== undefined && (typeof character !== 'string' || character.length > MAX_COVER_TEXT_LENGTH)) ||
    prompt.split('{content}').length !== 2 || prompt.split('{character}').length > 2 ||
    (typeof character === 'string' && PLACEHOLDER_PATTERN.test(character))) {
    throw new Error('公共提示词需要且只能包含一个 {content} 占位符，角色提示词不能包含替换位');
  }
}

export function validatePromptLibraryCoverTemplate(template: PromptLibraryCoverTemplate): void {
  validatePromptLibraryCoverPlaceholders(template);
  if (template.autoAdaptByPurpose !== undefined && typeof template.autoAdaptByPurpose !== 'boolean') {
    throw new Error('按用途自动适配设置无效');
  }
  if (template.sceneCoverMode !== undefined && template.sceneCoverMode !== 'empty' && template.sceneCoverMode !== 'with-lead') {
    throw new Error('场景封面模式设置无效');
  }
  const params = template.params;
  if (!params || typeof params !== 'object' || Array.isArray(params)) {
    throw new Error('请设置有效的文生图参数与固定 Seed');
  }
  validateTemplateCharacters(params.characters);
  if (typeof params.model !== 'string' || !/^nai-diffusion-(?:4|4-5|5)-/.test(params.model) || params.model.endsWith('-inpainting') ||
    !Number.isSafeInteger(params.seed) || params.seed! < 0 || params.seed! > 4294967295 ||
    ![params.width, params.height].every(value => Number.isSafeInteger(value) && value >= 64 && value <= 4096 && value % 64 === 0) ||
    !Number.isSafeInteger(params.steps) || params.steps < 1 || params.steps > 50 || !Number.isFinite(params.scale) || params.scale < 0 || params.scale > 10 ||
    typeof params.sampler !== 'string' || params.sampler.length > 100) throw new Error('请设置有效的文生图参数与固定 Seed');
}

/** 模板自带负面／参数；条目负面不覆盖模板 UC。 */
export function buildPromptLibraryCoverPrompt(template: PromptLibraryCoverTemplate, content: string): string {
  validatePromptLibraryCoverPlaceholders(template);
  const body = content.trim();
  if (!body) throw new Error('这条记录还没有正文，无法生成封面');
  const character = template.characterPrompt?.trim() || '';
  return cleanPromptText(template.prompt.includes('{character}')
    ? template.prompt.replace('{character}', () => character).replace('{content}', () => body)
    : template.prompt.replace('{content}', () => (character ? `${body}, ${character}` : body)));
}

const resolvePickPurposeId = (rawKey: string, directoryId?: string, directories?: PromptLibraryTreeState): PromptPurposeId | undefined => {
  const key = rollSectionKey(rawKey);
  if (key in LEGACY_PICK_TO_PURPOSE) return LEGACY_PICK_TO_PURPOSE[key];
  if (isPurposeSectionKey(key)) {
    const normalized = normalizePromptPurposeId(key.slice(8));
    if (VALID_PURPOSE_SET.has(normalized)) return normalized as PromptPurposeId;
  }
  const dirId = directoryId || (isDirectorySectionKey(key) ? key.slice('directory:'.length) : '');
  if (dirId && directories) {
    const inferred = getPromptLibraryDirectoryPurpose(directories, dirId);
    if (inferred) {
      const normalized = normalizePromptPurposeId(inferred);
      if (VALID_PURPOSE_SET.has(normalized)) return normalized as PromptPurposeId;
    }
  }
  return undefined;
};

const collectCoverPurposes = (chain: PromptChain, directories?: PromptLibraryTreeState): { isCombination: boolean; purposes: Set<PromptPurposeId> } => {
  const purposes = new Set<PromptPurposeId>(getEntryPurposes(chain, directories));
  const source = isContentRecord(chain) || librarySectionOf(chain) === 'saved' ? chain : null;
  if (!source) return { isCombination: false, purposes };
  for (const [key, row] of Object.entries(combinationPicks(source))) {
    if (!row?.filled || !String(row.text || '').trim()) continue;
    const fromKey = resolvePickPurposeId(key, row.directoryId, directories);
    if (fromKey) purposes.add(fromKey);
    if (row.kind) {
      const fromKind = resolvePickPurposeId(String(row.kind), row.directoryId, directories);
      if (fromKind) purposes.add(fromKind);
    }
  }
  return { isCombination: true, purposes };
};

const makeLeadCharacter = (id: string, prompt: string, name?: string): CharacterParams => ({
  id,
  ...(name ? { name } : {}),
  enabled: true,
  prompt,
  negativePrompt: '',
  x: 0.5,
  y: 0.5,
});

const resolveTemplateActors = (template: PromptLibraryCoverTemplate): CharacterParams[] => {
  const active = getActiveCharacters(template.params.characters);
  if (active.length > 0) return active.map(actor => structuredClone(actor));
  const legacy = template.characterPrompt?.trim();
  if (legacy) return [makeLeadCharacter('cover-legacy-lead', legacy, '默认主角')];
  return [];
};

const renderTemplateWithoutCharacter = (templatePrompt: string, insertion: string): string => cleanPromptText(
  cleanPromptText(templatePrompt.replace('{character}', () => ''))
    .replace('{content}', () => cleanPromptText(insertion)),
);

export const COVER_UPLOAD_MAX_BYTES = 20 * 1024 * 1024;
const COVER_UPLOAD_MIME = /^image\/(png|jpe?g|webp)$/i;
const COVER_UPLOAD_EXT = /\.(png|jpe?g|webp)$/i;

/** 读取本地图片为 Worker 可直接入库转存的 Data URL（PNG / JPEG / WebP，≤ 20 MB）。 */
export async function readLocalCoverImageFile(file: File): Promise<string> {
  const mimeMatch = COVER_UPLOAD_MIME.exec(file.type || '');
  const extMatch = COVER_UPLOAD_EXT.exec(file.name || '');
  if (!mimeMatch && !extMatch) {
    throw new Error('仅支持 PNG、JPEG、WebP 图片作为封面');
  }
  if (file.size > COVER_UPLOAD_MAX_BYTES) {
    throw new Error('封面图片不能超过 20 MB');
  }
  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取本地图片失败，请重试'));
    reader.readAsDataURL(file);
  });
  if (/^data:image\/(?:png|jpe?g|webp);base64,.+/i.test(raw)) return raw;
  const base64Index = raw.indexOf(';base64,');
  if (base64Index > 0) {
    const rawExt = (mimeMatch?.[1] || extMatch?.[1] || 'png').toLowerCase();
    const normalizedMime = rawExt === 'jpg' ? 'image/jpeg' : `image/${rawExt}`;
    return `data:${normalizedMime}${raw.slice(base64Index)}`;
  }
  throw new Error('无法解析所选图片，请换一张 PNG、JPEG 或 WebP 图片');
}

/**
 * 按条目用途编译封面生成请求（公共正向 + 独立深拷贝的 NAIParams 与原生角色槽）。
 * 关闭 autoAdaptByPurpose 时严格回退旧模板行为；开启（缺省）时自动适配底板与主角/多人搭档。
 */
export function compilePromptLibraryCoverRequest(
  template: PromptLibraryCoverTemplate,
  chain: PromptChain,
  directories?: PromptLibraryTreeState,
): CompiledPromptLibraryCoverRequest {
  validatePromptLibraryCoverTemplate(template);
  const content = promptLibraryCoverContent(chain).trim();
  if (!content) throw new Error('这条记录还没有正文，无法生成封面');

  const nextParams: NAIParams = structuredClone(template.params);
  // 角色条目自身即为主体，禁止注入模板默认主角（lead），仅复用模板画风前后缀与参数。
  if (chain.type === 'character') {
    nextParams.characters = [];
    return {
      prompt: renderTemplateWithoutCharacter(template.prompt, content),
      params: nextParams,
    };
  }
  if (template.autoAdaptByPurpose === false) {
    return {
      prompt: buildPromptLibraryCoverPrompt(template, content),
      params: nextParams,
    };
  }

  const actors = resolveTemplateActors(template);
  const lead = (): CharacterParams => structuredClone(actors[0] || makeLeadCharacter('cover-fallback-lead', DEFAULT_FALLBACK_LEAD_PROMPT));
  const multiCast = actors.length >= 2 ? actors.map(actor => structuredClone(actor)) : [];
  const sceneMode: PromptLibraryCoverSceneMode = template.sceneCoverMode === 'with-lead' ? 'with-lead' : 'empty';
  const { isCombination, purposes } = collectCoverPurposes(chain, directories);

  let insertion = content;

  if (!isCombination && purposes.size === 1) {
    const [purpose] = [...purposes];
    switch (purpose) {
      case 'appearance':
        nextParams.characters = [];
        insertion = hasBackgroundCue(content)
          ? content
          : joinPromptParts(content, 'simple clean neutral background, upper body portrait');
        break;
      case 'clothing':
        nextParams.characters = [lead()];
        insertion = joinPromptParts('full body standing pose, simple clean studio background', content);
        break;
      case 'pose':
        nextParams.characters = [lead()];
        insertion = joinPromptParts('simple clean neutral background', content);
        break;
      case 'interaction':
        nextParams.characters = multiCast.length >= 2 ? multiCast : [];
        insertion = joinPromptParts('simple clean neutral background', content);
        break;
      case 'place':
        if (sceneMode === 'with-lead') {
          nextParams.characters = [lead()];
          insertion = joinPromptParts('wide scenic view, solitary figure from behind as scale reference', content);
        } else {
          nextParams.characters = [];
          insertion = joinPromptParts('no humans, scenery, wide atmospheric view', content);
        }
        break;
      case 'atmosphere':
        nextParams.characters = [lead()];
        insertion = joinPromptParts('minimal stone architectural backdrop', content);
        break;
      case 'camera':
        nextParams.characters = [lead()];
        insertion = joinPromptParts('minimal architectural space backdrop', content);
        break;
    }
  } else if (purposes.size === 0) {
    nextParams.characters = actors.length > 0 ? [structuredClone(actors[0])] : [];
    insertion = content;
  } else if (purposes.has('appearance') || purposes.has('interaction')) {
    nextParams.characters = [];
    insertion = content;
  } else if (purposes.has('clothing') || purposes.has('pose')) {
    nextParams.characters = [lead()];
    insertion = content;
  } else if (purposes.has('place') && sceneMode !== 'with-lead') {
    nextParams.characters = [];
    insertion = joinPromptParts('no humans, scenery', content);
  } else {
    nextParams.characters = [lead()];
    insertion = content;
  }

  return {
    prompt: renderTemplateWithoutCharacter(template.prompt, insertion),
    params: nextParams,
  };
}

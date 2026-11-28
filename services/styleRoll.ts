import type { CharacterParams, NAIParams, PromptChain, PromptSections } from '../types';
import type { LabSectionLayout } from './labSections';
import { createUuid } from './id';
import { applyNaiModelSettings, DEFAULT_NAI_MODEL } from './naiModels';
import type { NaiRuntimeConfig } from './naiRuntime';
import { normalizeRollArtistKey } from './styleRollSeed';

export interface RollArtist { tag: string; weight: number; locked: boolean; excluded: boolean }
/** 候选只记录本次抽到的画师与权重，不保存来源关系或代数。 */
export interface RollTag { tag: string; weight: number }
export type RollSourceWeightMode = 'balanced' | 'uniform' | 'linear';
export type RollRepeatCooldown = 'off' | 'round' | 'recent';
export interface RollRules {
  minArtists: number;
  maxArtists: number;
  minWeight: number;
  maxWeight: number;
  preferredMultiplier?: number;
  preferredMinArtists?: number;
  preferredOnly?: boolean;
  /** 来源风格串出现次数的加权方式（默认旧记录缺省按 linear，新建记录默认 balanced）。 */
  sourceWeightMode?: RollSourceWeightMode;
  /** 防扎堆软冷却：off 关闭，round 仅本轮降权，recent 本轮＋近 2 轮降权。 */
  repeatCooldown?: RollRepeatCooldown;
  /** 开启后按画师集合去重（忽略精确权重差）；全部槽位固定时自动退回按画师＋权重判重。 */
  dedupeByArtists?: boolean;
}
/** 所选来源及当时提取次数；抽样范围独立于每张图片的人数上限。 */
export interface RollChainArtistSource { chainIds: string[]; artists: { tag: string; count: number }[] }
export interface RollTemplate {
  prompt: string;
  negativePrompt: string;
  /** v1 的单角色提示词。存在 characters 时只为兼容旧记录保留，不再参与组装。 */
  characterPrompt?: string;
  /**
   * 多角色：与实验室普通模式同构（各自的分区正面／负面、位置、启用状态）。
   * 画师串仍只替换全局 `{style}`，不会进入角色内容——角色与画风是两个独立的维度。
   */
  characters?: CharacterParams[];
  /** 与实验室同构的分区内容（角色栏之外的场景／补充等）；缺省时只用手写的 prompt。 */
  sections?: PromptSections;
  /** 分区布局，随 sections 一起保存。 */
  sectionLayout?: LabSectionLayout;
  params: NAIParams;
}
export interface RollPreset { id: string; name: string; template: RollTemplate; revision: number; createdAt: number; updatedAt: number }
/** 只读取旧记录的模式字段；新轮次统一使用固定 Tag 列表。 */
interface LegacyRollDrawPlan {
  mode: 'random' | 'pinnedArtists' | 'fixedWeight';
  pinnedArtists?: string[];
}
export interface RollRoundSnapshot {
  rules: RollRules;
  /** 旧格式：完整内联当时的来源画师清单，保留读取兼容，不再写入。 */
  chainArtistSource?: RollChainArtistSource;
  /** 内联格式：只记当时的来源串 ID。重复的来源集合仍然逐轮复制，保存时会提升为记录级集合。 */
  sourceChainIds?: string[];
  /**
   * 引用格式：指向 `RollExperiment.sourceChainSets` 里的来源串 ID 集合。
   * 2000 条来源串约 88 KB，逐轮复制会让记录随轮次线性膨胀并最终撞上本地 D1 的单行上限，
   * 所以相同集合在一份记录里只存一份；「沿用这轮条件」时按 ID 从风格串重新提取画师。
   */
  sourceChainSetId?: string;
  mode?: LegacyRollDrawPlan['mode'];
  pinnedArtists?: string[];
  sampledOnly?: boolean;
}
/** 一份被多个轮次复用的来源串 ID 集合；ID 由内容决定，相同列表只存一份。 */
export interface RollSourceChainSet { id: string; chainIds: string[] }
export interface RollCandidate {
  id: string;
  tags: RollTag[];
  createdAt: number;
  archived: boolean;
  savedChainId?: string;
  /**
   * 生成这一串时所用模板的指纹。Roll 允许中途改配置，靠它把「旧图」和「当前配置」
   * 区分开：模板变了以后旧候选图仍能正确归位，不会被当成不匹配而隐藏。
   */
  configKey?: string;
}
export interface RollRound {
  id: string; candidateIds: string[]; createdAt: number; closedAt?: number;
  /** 这一轮实际使用的抽取条件，用于回看与复现。 */
  snapshot?: RollRoundSnapshot;
}
export interface RollExperiment {
  version: 1;
  id: string;
  name: string;
  revision: number;
  createdAt: number;
  updatedAt: number;
  template: RollTemplate;
  artists: RollArtist[];
  rules: RollRules;
  pinnedArtists?: string[];
  chainArtistSource?: RollChainArtistSource;
  drawPlan?: LegacyRollDrawPlan;
  /** 轮次快照引用的来源串集合；没有引用格式的轮次时不出现。 */
  sourceChainSets?: RollSourceChainSet[];
  /** 只从有样张的画师中抽取；不影响已锁定的覆盖项。 */
  sampledOnly?: boolean;
  candidates: RollCandidate[];
  rounds: RollRound[];
  archived?: boolean;
}

/** 只含身份与计数的列表摘要：一条记录可以很大，列表不搬运完整候选与轮次。 */
export interface RollExperimentSummary {
  id: string;
  name: string;
  revision: number;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
  rounds: number;
  candidates: number;
}

/** 摘要只用于列表选择，不参与保存；任何一项损坏都停止读取，避免用空列表覆盖。 */
export function validateRollExperimentSummary(value: unknown): asserts value is RollExperimentSummary {
  const summary = value as RollExperimentSummary;
  if (!summary || typeof summary.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(summary.id) ||
    typeof summary.name !== 'string' || !summary.name.trim() || summary.name.length > 120 ||
    !Number.isSafeInteger(summary.revision) || summary.revision < 0 || typeof summary.archived !== 'boolean' ||
    ![summary.createdAt, summary.updatedAt].every(Number.isFinite) ||
    !Number.isSafeInteger(summary.rounds) || summary.rounds < 0 ||
    !Number.isSafeInteger(summary.candidates) || summary.candidates < 0) throw new Error('Roll 串画风记录资料无效');
}

export const rollExperimentSummary = (experiment: RollExperiment): RollExperimentSummary => ({
  id: experiment.id, name: experiment.name, revision: experiment.revision, archived: experiment.archived === true,
  createdAt: experiment.createdAt, updatedAt: experiment.updatedAt,
  rounds: experiment.rounds.length, candidates: experiment.candidates.length,
});

export const DEFAULT_ROLL_RULES: RollRules = { minArtists: 4, maxArtists: 4, minWeight: 0.7, maxWeight: 1.4 };
/** 新建 Roll 记录默认启用的多样性与防重复配置；未显式设置的旧记录缺省保持历史抽取行为。 */
export const DEFAULT_NEW_ROLL_RULES: RollRules = {
  ...DEFAULT_ROLL_RULES,
  sourceWeightMode: 'balanced',
  repeatCooldown: 'recent',
  dedupeByArtists: true,
};
/** 推荐的通用质量、渲染和背景归公共栏，人物与姿态独立编辑。 */
export const DEFAULT_ROLL_PROMPT = 'masterpiece, very aesthetic, best quality, absurdres, highres, no text, intricate details, ultra-detailed, depth of field, shiny skin, realistic skin surface, cinematic lighting, year 2025, simple background, {style}';
export const DEFAULT_ROLL_CHARACTER_PROMPT = '1girl, solo, upper body, looking at viewer';
export const DEFAULT_ROLL_NEGATIVE = 'worst quality, lowres, bad quality, jpeg artifacts, very displeasing, logo, chromatic aberration, scan artifacts, film grain, artistic error, multiple views, dithering, halftone, too many watermarks, blank page, screentone, negative space, watermark, signature, bad anatomy, bad hands, blurry';
export function createDefaultRollTemplate(runtime: NaiRuntimeConfig): RollTemplate {
  return { prompt: DEFAULT_ROLL_PROMPT, characterPrompt: DEFAULT_ROLL_CHARACTER_PROMPT, negativePrompt: DEFAULT_ROLL_NEGATIVE,
    characters: [],
    params: applyNaiModelSettings({ model: DEFAULT_NAI_MODEL, width: 832, height: 1216, steps: runtime.freeMaxSteps, scale: 5, sampler: 'k_euler_ancestral', qualityToggle: false, ucPreset: 4, seed: 0, characters: [] }, runtime) };
}

/** 预设只保存生成模板，抽取规则与历史仍属于各自的 Roll 记录。 */
export function validateRollPreset(value: unknown): asserts value is RollPreset {
  const preset = value as RollPreset;
  if (!preset || typeof preset.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(preset.id) ||
    typeof preset.name !== 'string' || !preset.name.trim() || preset.name.length > 120 ||
    !Number.isSafeInteger(preset.revision) || preset.revision < 0 ||
    ![preset.createdAt, preset.updatedAt].every(Number.isFinite)) throw new Error('Roll 预设资料无效');
  validateRollTemplate(preset.template);
}
/** 单条 Roll 配方最多包含的画师数；足够覆盖较长的风格串，同时保留数据与界面安全边界。 */
export const ROLL_MAX_ARTISTS = 64;
const tenth = (value: number) => Math.round(value * 10) / 10;
const tagKey = (tag: string) => tag.trim().replaceAll('_', ' ').replace(/\s+/g, ' ').toLowerCase();
const sourceTagKey = (tag: string) => normalizeRollArtistKey(tag.normalize('NFKC').replace(/\\([()])/g, '$1'));
const validTag = (tag: unknown): tag is string => typeof tag === 'string' && tag.trim().length > 0 && tag.length <= 200 && !/[,\n\r:{}\[\]<>]/.test(tag);
const validWeight = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0.1 && value <= 3 && Math.abs(value * 10 - Math.round(value * 10)) < 1e-8;

/** 兼容粘贴的加权 Tag；读到的原权重不参与后续随机抽取。 */
export function parseRollArtists(text: string): RollArtist[] {
  const result: RollArtist[] = [], seen = new Set<string>();
  for (const part of text.split(/[,，\n\r]+/).map(value => value.trim()).filter(Boolean)) {
    const weighted = part.match(/^([\d.]+)::\s*(.*?)\s*::$/);
    const tag = (weighted ? weighted[2] : part).replace(/^artists?\s*:\s*/i, '').trim();
    const weight = weighted ? Number(weighted[1]) : 1;
    if (!validTag(tag) || !validWeight(weight)) throw new Error('请填写画师 Tag，权重使用 0.1～3.0 的一位小数');
    if (!seen.has(tagKey(tag))) { seen.add(tagKey(tag)); result.push({ tag, weight, locked: false, excluded: false }); }
  }
  if (result.length > 1000) throw new Error('每个画风记录最多指定 1000 位画师');
  return result;
}

export function mergeRollArtists(current: RollArtist[], incoming: RollArtist[]): RollArtist[] {
  const keys = new Set(current.map(artist => tagKey(artist.tag)));
  const added = incoming.filter(artist => { const key = tagKey(artist.tag); if (keys.has(key)) return false; keys.add(key); return true; });
  if (current.length + added.length > 1000) throw new Error('每个画风记录最多指定 1000 位画师');
  return [...current, ...added];
}

/** 直接从完整画师词库抽取；实验只保存锁定／排除等覆盖项，不复制整份词库。 */
export function resolveRollArtists(library: string[], overrides: RollArtist[]): RollArtist[] {
  const artists = new Map<string, RollArtist>();
  for (const tag of library) if (validTag(tag) && !artists.has(tagKey(tag))) artists.set(tagKey(tag), { tag, weight: 1, locked: false, excluded: false });
  for (const artist of overrides) artists.set(tagKey(artist.tag), artist);
  return [...artists.values()];
}

export const formatRollStyle = (tags: RollTag[]) => tags.map(item => `${item.weight.toFixed(1)}::artist:${item.tag} ::`).join(', ');
export const rollSignature = (tags: RollTag[]) => JSON.stringify(tags.map(item => [tagKey(item.tag), tenth(item.weight)]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
export const rollSourceId = (experimentId: string) => `style-roll:${experimentId}`;
export const rollCandidateModuleId = (candidateId: string) => `style-roll:${candidateId}`;
/** 多角色模板不看 `characterPrompt`：角色内容由 characters 各自的分区编译，画师串只替换全局 {style}。 */
export const rollHasCharacters = (template: RollTemplate) => Array.isArray(template.characters) && template.characters.length > 0;
/** 画师串后紧跟独立的角色提示词；模板可用 {character} 指定位置。 */
export const rollPrompt = (template: RollTemplate, tags: RollTag[]) => {
  const style = formatRollStyle(tags);
  // 多角色模式下角色正文走请求的 characters 字段，全局提示词只保留画风与画面描述。
  const character = rollHasCharacters(template) ? '' : template.characterPrompt?.trim() || '';
  if (template.prompt.includes('{character}')) return template.prompt.replace('{character}', character).replace('{style}', style);
  if (!character) return template.prompt.replace('{style}', style);
  return template.prompt.replace('{style}', `${style}, ${character}`);
};

/** 生成用的参数：模板上的多角色优先，其次沿用参数里已有的角色；两者都会在请求前编译成分区正文。 */
export const rollGenerationParams = (template: RollTemplate): NAIParams => {
  const base = structuredClone(template.params);
  const characters = template.characters?.length ? structuredClone(template.characters) : (base.characters || []);
  return { ...base, characters };
};

/**
 * 模板指纹：只覆盖影响出图结果的字段。
 * 候选记录生成时的指纹后，中途修改模板不会让已出的图失去归属（旧实现靠比对完整 prompt，
 * 模板一改旧图就匹配不上并整批消失）。
 */
export const rollTemplateSignature = (template: RollTemplate): string => {
  const characters = (template.characters || []).map(person => [
    person.id, person.prompt || '', person.negativePrompt || '', person.enabled !== false, person.x, person.y,
    JSON.stringify(person.sections || null), JSON.stringify(person.sectionNegatives || null),
  ]);
  const { model, seed, steps, scale, width, height, sampler } = template.params;
  const payload = JSON.stringify([template.prompt, template.negativePrompt, template.characterPrompt || '', characters, model, seed, steps, scale, width, height, sampler]);
  let hash = 2166136261;
  for (let index = 0; index < payload.length; index++) { hash ^= payload.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(36);
};

export function validateRollTemplate(template: RollTemplate): void {
  const character = template?.characterPrompt;
  if (!template || typeof template.prompt !== 'string' || template.prompt.length > 32000 || template.prompt.split('{style}').length !== 2 ||
    template.prompt.split('{character}').length > 2 ||
    (character !== undefined && typeof character !== 'string') || (typeof character === 'string' && character.length > 32000) ||
    typeof template.negativePrompt !== 'string' || template.negativePrompt.length > 32000) throw new Error('公共提示词需要且只能包含一个 {style} 占位符');
  if (template.characters !== undefined) {
    if (!Array.isArray(template.characters) || template.characters.length > 6) throw new Error('Roll 模板的角色数量需要在 0～6 之间');
    for (const person of template.characters) {
      if (!person || typeof person !== 'object') throw new Error('Roll 角色资料无效');
      if (typeof person.id !== 'string' || !person.id || person.id.length > 100) throw new Error('Roll 角色资料无效');
      if (person.prompt !== undefined && typeof person.prompt !== 'string') throw new Error('Roll 角色资料无效');
      if (person.negativePrompt !== undefined && typeof person.negativePrompt !== 'string') throw new Error('Roll 角色资料无效');
      if (!Number.isFinite(person.x) || !Number.isFinite(person.y) || person.x < 0 || person.x > 1 || person.y < 0 || person.y > 1) throw new Error('Roll 角色的位置需要在 0～1 之间');
    }
  }
  const p = template.params;
  if (!p || typeof p.model !== 'string' || !/^nai-diffusion-(?:4|4-5|5)-/.test(p.model) || p.model.endsWith('-inpainting') ||
    !Number.isSafeInteger(p.seed) || p.seed! < 0 || p.seed! > 4294967295 ||
    ![p.width, p.height].every(value => Number.isSafeInteger(value) && value >= 64 && value <= 4096 && value % 64 === 0) ||
    !Number.isSafeInteger(p.steps) || p.steps < 1 || p.steps > 50 || !Number.isFinite(p.scale) || p.scale < 0 || p.scale > 10 ||
    typeof p.sampler !== 'string' || p.sampler.length > 100) throw new Error('请设置有效的文生图参数与固定 Seed');
}

function validateRuleRanges(rules: RollRules): void {
  if (!rules || !Number.isSafeInteger(rules.minArtists) || !Number.isSafeInteger(rules.maxArtists) ||
    rules.minArtists < 1 || rules.maxArtists > ROLL_MAX_ARTISTS || rules.minArtists > rules.maxArtists ||
    !validWeight(rules.minWeight) || !validWeight(rules.maxWeight) || rules.minWeight > rules.maxWeight) throw new Error('请检查画师数量和权重范围');
  if (rules.preferredOnly !== undefined && typeof rules.preferredOnly !== 'boolean') throw new Error('只抽取收藏画师设置无效');
  if ((rules.preferredMultiplier !== undefined && (!Number.isFinite(rules.preferredMultiplier) || rules.preferredMultiplier < 1 || rules.preferredMultiplier > Number.MAX_SAFE_INTEGER)) ||
    (rules.preferredMinArtists !== undefined && (!Number.isSafeInteger(rules.preferredMinArtists) || rules.preferredMinArtists < 0 || rules.preferredMinArtists > (rules.preferredOnly ? ROLL_MAX_ARTISTS : rules.maxArtists)))) throw new Error('请检查偏好抽中倍率和保底人数');
  if (rules.sourceWeightMode !== undefined && !['balanced', 'uniform', 'linear'].includes(rules.sourceWeightMode)) throw new Error('来源频次加权设置无效');
  if (rules.repeatCooldown !== undefined && !['off', 'round', 'recent'].includes(rules.repeatCooldown)) throw new Error('防扎堆冷却设置无效');
  if (rules.dedupeByArtists !== undefined && typeof rules.dedupeByArtists !== 'boolean') throw new Error('画师组合去重设置无效');
}

export function validateRollPinnedArtists(tags: string[]): void {
  if (!Array.isArray(tags) || tags.length > ROLL_MAX_ARTISTS || tags.some(tag => !validTag(tag)) || new Set(tags.map(tagKey)).size !== tags.length) throw new Error(`固定画师需要至多 ${ROLL_MAX_ARTISTS} 个不重复的画师 Tag`);
}

export function validateRollChainArtistSource(value: unknown): asserts value is RollChainArtistSource {
  const source = value as RollChainArtistSource;
  if (!source || !Array.isArray(source.chainIds) ||
    source.chainIds.some(id => typeof id !== 'string' || !id || id.length > 100) || new Set(source.chainIds).size !== source.chainIds.length ||
    !Array.isArray(source.artists) ||
    source.artists.some(artist => !artist || !validTag(artist.tag) || !Number.isSafeInteger(artist.count) || artist.count < 1 || artist.count > source.chainIds.length) ||
    new Set(source.artists.map(artist => sourceTagKey(artist.tag))).size !== source.artists.length) throw new Error('风格串画师抽取来源无效');
}

/** 快照里的来源串 ID 只做身份校验；画师清单在沿用条件时按 ID 重新提取。 */
export function validateRollSourceChainIds(value: unknown): asserts value is string[] {
  if (!Array.isArray(value) || value.some(id => typeof id !== 'string' || !id || id.length > 100) || new Set(value).size !== value.length) throw new Error('画风轮次资料无效');
}

/** 稳定序列化：对象键排序后比较，轮次条件不受字面书写顺序影响。 */
export const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(item => stableJson(item)).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).filter(key => record[key] !== undefined).sort()
      .map(key => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
};

/** 集合 ID 由内容决定：同一份来源串列表在任何一次保存里都落到同一个 ID。 */
const fnv1a = (text: string): string => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
};
const chainSetContent = (chainIds: string[]) => chainIds.join('\u0000');
export const rollSourceChainSetId = (chainIds: string[]): string => `c${fnv1a(chainSetContent(chainIds))}`;

/** 读取轮次当时的来源串 ID；内联与引用两种写法都认，未记录时返回 undefined。 */
export function rollRoundSourceChainIds(snapshot: RollRoundSnapshot | undefined, sets: RollSourceChainSet[] | undefined): string[] | undefined {
  if (!snapshot) return undefined;
  if (snapshot.sourceChainIds !== undefined) return snapshot.sourceChainIds;
  if (snapshot.sourceChainSetId === undefined) return undefined;
  return sets?.find(set => set.id === snapshot.sourceChainSetId)?.chainIds;
}

/**
 * 把轮次里的内联来源串列表提升为记录级集合，同一份列表只保留一份。
 * 幂等：已经引用集合的记录原样返回；旧记录在下一次保存时自动变瘦，不需要单独迁移。
 */
export function compactRollExperiment(experiment: RollExperiment): RollExperiment {
  const sets: RollSourceChainSet[] = [];
  const contents = new Map<string, string>();
  for (const set of experiment.sourceChainSets ?? []) {
    if (contents.has(set.id)) continue;
    contents.set(set.id, chainSetContent(set.chainIds));
    sets.push({ id: set.id, chainIds: [...set.chainIds] });
  }
  let changed = false;
  const rounds = experiment.rounds.map(round => {
    const inline = round.snapshot?.sourceChainIds;
    if (!round.snapshot || inline === undefined) return round;
    changed = true;
    const { sourceChainIds, ...rest } = round.snapshot;
    // 空来源本身很小，直接内联，免得为一个空集合建表项。
    if (!inline.length) return { ...round, snapshot: { ...rest, sourceChainIds: [] } };
    const content = chainSetContent(inline);
    let id = rollSourceChainSetId(inline);
    // 极罕见的哈希碰撞：换一个确定性后缀，避免两份不同列表共用同一个集合。
    if (contents.has(id) && contents.get(id) !== content) {
      let suffix = 2;
      while (contents.has(`${id}-${suffix}`)) suffix += 1;
      id = `${id}-${suffix}`;
    }
    if (!contents.has(id)) { contents.set(id, content); sets.push({ id, chainIds: [...inline] }); }
    return { ...round, snapshot: { ...rest, sourceChainSetId: id } };
  });
  if (!changed) return experiment;
  const next: RollExperiment = { ...experiment, rounds };
  if (sets.length) next.sourceChainSets = sets; else delete next.sourceChainSets;
  return next;
}

/** 比较轮次条件用：先把内联与引用解析成同一份来源串 ID，再稳定序列化。 */
export function rollRoundConditionKey(snapshot: RollRoundSnapshot | undefined, sets: RollSourceChainSet[] | undefined): string {
  if (!snapshot) return '';
  const { sourceChainIds, sourceChainSetId, ...rest } = snapshot;
  return stableJson({ ...rest, sourceChainIds: rollRoundSourceChainIds(snapshot, sets) ?? null });
}

/** 本地 D1 单行约 2.1 MB（实测 2,199,995 字符），压缩后仍逼近上限时提前拒绝，避免落库报 SQLITE_TOOBIG。 */
export const ROLL_EXPERIMENT_MAX_CHARS = 1_900_000;

/** 显式空列表可清除旧记录的锁定；旧权重与旧候选保持原样。 */
export function getRollPinnedArtists(experiment: Pick<RollExperiment, 'artists' | 'drawPlan' | 'pinnedArtists'>): string[] {
  if (experiment.pinnedArtists !== undefined) return experiment.pinnedArtists;
  const tags = [...(experiment.drawPlan?.mode === 'pinnedArtists' ? experiment.drawPlan.pinnedArtists ?? [] : []), ...experiment.artists.filter(artist => artist.locked && !artist.excluded).map(artist => artist.tag)];
  return [...new Map(tags.map(tag => [tagKey(tag), tag])).values()];
}

/** 只为旧版超长固定组补足人数；保留用户设置的范围。 */
export const getRollArtistRange = (experiment: RollExperiment) => {
  const legacySize = experiment.pinnedArtists === undefined ? getRollPinnedArtists(experiment).length : 0;
  return { minArtists: Math.max(experiment.rules.minArtists, legacySize), maxArtists: Math.max(experiment.rules.maxArtists, legacySize) };
};

function validateLegacyRollPlan(plan: LegacyRollDrawPlan | undefined, rules: RollRules): void {
  if (plan === undefined) return;
  if (!plan || !['random', 'pinnedArtists', 'fixedWeight'].includes(plan.mode)) throw new Error('抽取方式无效');
  if (plan.mode === 'pinnedArtists') {
    if (!Array.isArray(plan.pinnedArtists) || !plan.pinnedArtists.length || plan.pinnedArtists.length > ROLL_MAX_ARTISTS ||
      plan.pinnedArtists.some(tag => !validTag(tag)) ||
      new Set(plan.pinnedArtists.map(tagKey)).size !== plan.pinnedArtists.length) throw new Error(`固定画师需要 1～${ROLL_MAX_ARTISTS} 个不重复的画师 Tag`);
  } else if (plan.pinnedArtists !== undefined) throw new Error('当前抽取方式不接受固定画师');
  if (plan.mode === 'fixedWeight' && rules.minWeight !== rules.maxWeight) throw new Error('固定权重需要最低与最高权重相同');
}

/** 全局屏蔽名单：所有记录抽取时都不会抽到这些画师。 */
export function validateRollBlocklist(value: unknown): asserts value is string[] {
  if (!Array.isArray(value) || value.length > 1000 || value.some(tag => !validTag(tag))) throw new Error('屏蔽画师列表无效');
}

/** 保存／导入是信任边界，资料读坏时停止，不能用空数据覆盖。 */
export function validateRollExperiment(value: unknown): asserts value is RollExperiment {
  const e = value as RollExperiment;
  const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id);
  if (!e || e.version !== 1 || !validId(e.id) || typeof e.name !== 'string' || !e.name.trim() || e.name.length > 120 ||
    !Number.isSafeInteger(e.revision) || e.revision < 0 || ![e.createdAt, e.updatedAt].every(Number.isFinite) ||
    !Array.isArray(e.artists) || e.artists.length > 1000 || !Array.isArray(e.candidates) ||
    (e.archived !== undefined && typeof e.archived !== 'boolean') || (e.sampledOnly !== undefined && typeof e.sampledOnly !== 'boolean')) throw new Error('Roll 串画风记录资料无效');
  validateRollTemplate(e.template);
  if (e.chainArtistSource !== undefined) validateRollChainArtistSource(e.chainArtistSource);
  const keys = new Set<string>();
  for (const artist of e.artists) {
    if (!artist || !validTag(artist.tag) || !validWeight(artist.weight) || typeof artist.locked !== 'boolean' || typeof artist.excluded !== 'boolean' ||
      keys.has(tagKey(artist.tag))) throw new Error('指定画师包含无效或重复条目');
    keys.add(tagKey(artist.tag));
  }
  // 未指定覆盖项时直接使用画师库；实际组串时再检查可用数量。
  validateRuleRanges(e.rules);
  validateLegacyRollPlan(e.drawPlan, e.rules);
  if (e.pinnedArtists !== undefined) {
    validateRollPinnedArtists(e.pinnedArtists);
    if (e.pinnedArtists.length > e.rules.maxArtists) throw new Error('固定画师数量不能超过每串总人数');
  }
  const ids = new Set<string>();
  for (const candidate of e.candidates) {
    if (!candidate || !validId(candidate.id) || ids.has(candidate.id) || !Array.isArray(candidate.tags) || !candidate.tags.length || candidate.tags.length > ROLL_MAX_ARTISTS ||
      !candidate.tags.every(tag => tag && validTag(tag.tag) && validWeight(tag.weight)) || new Set(candidate.tags.map(tag => tagKey(tag.tag))).size !== candidate.tags.length ||
      !Number.isFinite(candidate.createdAt) || typeof candidate.archived !== 'boolean' ||
      (candidate.savedChainId !== undefined && !validId(candidate.savedChainId))) throw new Error('候选串资料无效');
    ids.add(candidate.id);
  }
  // 来源集合是轮次的引用目标，读取快照前先确认它自洽：ID 合法、不重复、内容可校验。
  const sourceChainSets = new Set<string>();
  if (e.sourceChainSets !== undefined) {
    if (!Array.isArray(e.sourceChainSets)) throw new Error('画风来源集合资料无效');
    for (const set of e.sourceChainSets) {
      if (!set || typeof set !== 'object' || !validId(set.id) || sourceChainSets.has(set.id)) throw new Error('画风来源集合资料无效');
      validateRollSourceChainIds(set.chainIds);
      sourceChainSets.add(set.id);
    }
  }
  const rounds = new Set<string>();
  if (!Array.isArray(e.rounds)) throw new Error('画风轮次资料无效');
  for (const round of e.rounds) {
    if (!round || !validId(round.id) || rounds.has(round.id) ||
      !Number.isFinite(round.createdAt) || (round.closedAt !== undefined && !Number.isFinite(round.closedAt)) ||
      !Array.isArray(round.candidateIds) || !round.candidateIds.length || round.candidateIds.length > 24 || new Set(round.candidateIds).size !== round.candidateIds.length || round.candidateIds.some(id => !ids.has(id))) throw new Error('画风轮次资料无效');
    if (round.snapshot !== undefined) {
      const snapshot = round.snapshot as RollRoundSnapshot;
      if (!snapshot || typeof snapshot !== 'object') throw new Error('画风轮次资料无效');
      validateRuleRanges(snapshot.rules);
      if (snapshot.chainArtistSource !== undefined) validateRollChainArtistSource(snapshot.chainArtistSource);
      if (snapshot.sourceChainIds !== undefined) {
        // 两种写法互斥：内联与引用同时出现时无从判断哪份才是当时的条件。
        if (snapshot.sourceChainSetId !== undefined) throw new Error('画风轮次资料无效');
        validateRollSourceChainIds(snapshot.sourceChainIds);
      } else if (snapshot.sourceChainSetId !== undefined && !sourceChainSets.has(snapshot.sourceChainSetId)) throw new Error('画风轮次资料无效');
      if (snapshot.mode !== undefined) validateLegacyRollPlan({ mode: snapshot.mode, pinnedArtists: snapshot.pinnedArtists }, snapshot.rules);
      else {
        validateRollPinnedArtists(snapshot.pinnedArtists ?? []);
        if ((snapshot.pinnedArtists?.length ?? 0) > snapshot.rules.maxArtists) throw new Error('画风轮次资料无效');
      }
      if (snapshot.sampledOnly !== undefined && typeof snapshot.sampledOnly !== 'boolean') throw new Error('画风轮次资料无效');
    }
    rounds.add(round.id);
  }
}

export function rollCandidates(experiment: RollExperiment, count: number, options: { random?: () => number; blockedTags?: string[]; preferredTags?: string[] } = {}): RollCandidate[] {
  validateRuleRanges(experiment.rules);
  if (experiment.chainArtistSource !== undefined) validateRollChainArtistSource(experiment.chainArtistSource);
  const frequencies = experiment.chainArtistSource === undefined ? null : new Map(experiment.chainArtistSource.artists.map(artist => [sourceTagKey(artist.tag), artist.count]));
  const keyOf = frequencies ? sourceTagKey : tagKey;
  const rawPinnedTags = getRollPinnedArtists(experiment);
  const pinnedTags = frequencies ? [...new Map(rawPinnedTags.map(tag => [keyOf(tag), tag])).values()] : rawPinnedTags;
  validateRollPinnedArtists(pinnedTags);
  if (pinnedTags.length > experiment.rules.maxArtists) throw new Error('固定画师数量不能超过每串总人数');
  if (!Number.isSafeInteger(count) || count < 1 || count > 24) throw new Error('每轮可生成 1～24 张图片');
  const random = options.random || Math.random, rules = experiment.rules;
  const blocked = new Set((options.blockedTags || []).map(keyOf));
  const excluded = new Set(experiment.artists.filter(artist => artist.excluded).map(artist => keyOf(artist.tag)));
  const unavailable = pinnedTags.find(tag => blocked.has(keyOf(tag)) || excluded.has(keyOf(tag)));
  if (unavailable) throw new Error(`固定画师不可用：${unavailable}（已排除或屏蔽）`);
  const preferred = new Set((options.preferredTags || []).map(keyOf));
  const unpreferredPinned = rules.preferredOnly && pinnedTags.find(tag => !preferred.has(keyOf(tag)));
  if (unpreferredPinned) throw new Error(`固定画师未收藏：${unpreferredPinned}，请先收藏或取消固定`);
  const pinnedKeys = new Set(pinnedTags.map(keyOf));
  const drawArtists = frequencies ? [...new Map(experiment.artists.map(artist => [keyOf(artist.tag), artist])).values()] : experiment.artists;
  const pool = drawArtists.filter(artist => !artist.excluded && !excluded.has(keyOf(artist.tag)) && !blocked.has(keyOf(artist.tag)) && !pinnedKeys.has(keyOf(artist.tag)) && (!frequencies || frequencies.has(keyOf(artist.tag))) && (!rules.preferredOnly || preferred.has(keyOf(artist.tag))));
  if (pool.length + pinnedTags.length < rules.maxArtists) throw new Error(rules.preferredOnly ? '可用收藏画师不足，请调整收藏、屏蔽、样张或来源范围，或降低每串总人数' : '可用画师不足，请调整排除项或降低每串总人数');
  const preferredPool = pool.filter(artist => preferred.has(keyOf(artist.tag)));
  const ordinaryPool = pool.filter(artist => !preferred.has(keyOf(artist.tag)));
  const needed = rules.preferredOnly ? 0 : Math.max(0, (rules.preferredMinArtists ?? 0) - pinnedTags.filter(tag => preferred.has(keyOf(tag))).length);
  if (needed > preferredPool.length) throw new Error('可用偏好画师不足，请减少保底人数或调整屏蔽与样张过滤');
  const minimum = Math.max(rules.minArtists, pinnedTags.length + needed);
  if (minimum > rules.maxArtists) throw new Error('固定画师与偏好保底超出人数上限，请调整抽取条件');
  const sourceWeightMode = rules.sourceWeightMode ?? 'linear';
  const repeatCooldown = rules.repeatCooldown ?? 'off';
  // 全部槽位都已固定（只随机权重）时自动退回按画师+权重去重，避免第 2 张起无法产出新组合。
  const dedupeByArtists = rules.dedupeByArtists === true && pinnedTags.length < rules.maxArtists;
  const sourceFrequencyWeight = (rawCount: number): number => {
    if (sourceWeightMode === 'uniform') return 1;
    if (sourceWeightMode === 'balanced') return 1 + Math.log(Math.max(1, rawCount));
    return rawCount;
  };
  const prevRound1 = new Map<string, number>();
  const prevRound2 = new Map<string, number>();
  if (repeatCooldown === 'recent' && experiment.rounds.length > 0) {
    const activeById = new Map(experiment.candidates.filter(candidate => !candidate.archived).map(candidate => [candidate.id, candidate]));
    const recentRounds = experiment.rounds.filter(round => round.candidateIds.some(id => activeById.has(id))).slice(-2);
    const collectRound = (round: RollRound | undefined, target: Map<string, number>) => {
      if (!round) return;
      for (const id of round.candidateIds) {
        const candidate = activeById.get(id);
        if (!candidate) continue;
        for (const item of candidate.tags) {
          const key = keyOf(item.tag);
          target.set(key, (target.get(key) ?? 0) + 1);
        }
      }
    };
    if (recentRounds.length === 2) {
      collectRound(recentRounds[0], prevRound2);
      collectRound(recentRounds[1], prevRound1);
    } else if (recentRounds.length === 1) {
      collectRound(recentRounds[0], prevRound1);
    }
  }
  const inRoundCounts = new Map<string, number>();
  const hasCooldown = () => repeatCooldown !== 'off' && (inRoundCounts.size > 0 || prevRound1.size > 0 || prevRound2.size > 0);
  const cooldownFactor = (key: string): number => {
    if (repeatCooldown === 'off') return 1;
    let factor = 1;
    const inRound = inRoundCounts.get(key) ?? 0;
    if (inRound > 0) factor *= Math.pow(0.15, inRound);
    if (repeatCooldown === 'recent') {
      const r1 = prevRound1.get(key) ?? 0;
      if (r1 > 0) factor *= Math.pow(0.35, r1);
      const r2 = prevRound2.get(key) ?? 0;
      if (r2 > 0) factor *= Math.pow(0.6, r2);
    }
    return factor;
  };
  const choose = <T,>(items: T[]): T => items[Math.min(items.length - 1, Math.floor(random() * items.length))];
  const chooseWeighted = (items: RollArtist[], weightOf: (artist: RollArtist) => number): RollArtist => {
    const weights = items.map(weightOf);
    let remaining = random() * weights.reduce((sum, value) => sum + value, 0);
    for (let index = 0; index < items.length; index++) { remaining -= weights[index]; if (remaining < 0) return items[index]; }
    return items.at(-1)!;
  };
  const chooseFromSource = (items: RollArtist[], applyPreference: boolean): RollArtist => {
    // 先除以最大倍率再累计，保留平滑后来源频次 × 偏好倍率 × 冷却因子的比例，不使极大偏好数值溢出。
    const preference = applyPreference ? rules.preferredMultiplier ?? 1 : 1;
    return chooseWeighted(items, artist => {
      const key = keyOf(artist.tag);
      const base = sourceFrequencyWeight(frequencies?.get(key) ?? 1);
      return base * (preferred.has(key) ? 1 : 1 / preference) * cooldownFactor(key);
    });
  };
  const chooseFromLibrary = (items: RollArtist[]): RollArtist => hasCooldown()
    ? chooseWeighted(items, artist => cooldownFactor(keyOf(artist.tag)))
    : choose(items);
  const poolCooldownWeight = (items: RollArtist[]): number => {
    if (!hasCooldown()) return items.length;
    let sum = 0;
    for (const artist of items) sum += cooldownFactor(keyOf(artist.tag));
    return sum;
  };
  const integer = (min: number, max: number) => min + Math.min(max - min, Math.floor(random() * (max - min + 1)));
  const weight = () => integer(Math.round(rules.minWeight * 10), Math.round(rules.maxWeight * 10)) / 10;
  const signatureOf = (tags: RollTag[]) => dedupeByArtists
    ? JSON.stringify(tags.map(item => tagKey(item.tag)).sort((a, b) => a.localeCompare(b)))
    : rollSignature(tags);
  const signatures = new Set(experiment.candidates.map(candidate => signatureOf(candidate.tags))), result: RollCandidate[] = [];
  for (let attempts = 0; result.length < count && attempts < count * 100; attempts++) {
    const target = integer(minimum, rules.maxArtists);
    const tags: RollTag[] = pinnedTags.map(tag => ({ tag, weight: weight() }));
    const favorites = [...preferredPool], others = [...ordinaryPool];
    const take = (items: RollArtist[], applyPreference = false) => { const artist = frequencies ? chooseFromSource(items, applyPreference) : chooseFromLibrary(items); tags.push({ tag: artist.tag, weight: weight() }); items.splice(items.indexOf(artist), 1); };
    for (let index = 0; index < needed; index++) take(favorites);
    const remainingSource = frequencies ? [...favorites, ...others] : null;
    while (tags.length < target) {
      if (remainingSource) { take(remainingSource, true); continue; }
      // 用相对权重选池，再在池内按冷却权重抽取；每次移除已选项，倍率不改变提示词权重。
      const favoriteWeight = poolCooldownWeight(favorites);
      const ordinaryWeight = poolCooldownWeight(others) / (rules.preferredMultiplier ?? 1);
      take(favorites.length && (!others.length || random() * (favoriteWeight + ordinaryWeight) < favoriteWeight) ? favorites : others);
    }
    const signature = signatureOf(tags);
    if (signatures.has(signature)) continue;
    signatures.add(signature);
    if (repeatCooldown !== 'off') {
      for (const item of tags) {
        const key = keyOf(item.tag);
        if (!pinnedKeys.has(key)) inRoundCounts.set(key, (inRoundCounts.get(key) ?? 0) + 1);
      }
    }
    result.push({ id: createUuid(), tags, createdAt: Date.now() + result.length, archived: false, configKey: rollTemplateSignature(experiment.template) });
  }
  if (!result.length) throw new Error('当前规则下没有新的组合，请调整画师数量、锁定项或权重范围');
  return result;
}

/**
 * 删除候选并同步移除轮次引用；空轮随之删除。
 * Roll 的「丢弃」就是彻底删除（没有回收站、没有还原），调用方负责二次确认。
 */
export function removeRollCandidates(experiment: RollExperiment, ids: readonly string[]): RollExperiment {
  const remove = new Set(ids);
  if (!remove.size) return experiment;
  const candidates = experiment.candidates.filter(candidate => !remove.has(candidate.id));
  const rounds = experiment.rounds
    .map(round => ({ ...round, candidateIds: round.candidateIds.filter(id => !remove.has(id)) }))
    .filter(round => round.candidateIds.length > 0);
  return { ...experiment, candidates, rounds };
}

/** 保存后的风格串名带 1～2 位主权重画师，便于在风格串列表里回想配方。 */
export function rollCandidateToChain(experiment: RollExperiment, candidate: RollCandidate, imageUrl?: string): PromptChain {
  const index = experiment.candidates.indexOf(candidate) + 1;
  const leadArtists = [...candidate.tags].sort((a, b) => b.weight - a.weight).slice(0, 2).map(item => item.tag).join(' / ');
  const name = `${experiment.name} · ${index}${leadArtists ? ` · ${leadArtists}` : ''}`.slice(0, 120);
  return {
    id: '', userId: '', name, description: 'Roll 串',
    type: 'style', basePrompt: rollPrompt(experiment.template, candidate.tags), negativePrompt: experiment.template.negativePrompt,
    params: structuredClone(experiment.template.params), modules: [], variableValues: { subject: '' }, tags: [],
    previewImage: imageUrl, createdAt: Date.now(), updatedAt: Date.now(),
  };
}

const ROLL_NUMBERED_NAME_RE = /^(?:Roll|画风记录)\s*#?(\d+)$/i;

/**
 * 计算下一条默认 Roll 名称（如 `Roll 43`）：
 * 扫描所有已有名称（兼容历史 `画风记录 N` 与 `Roll N`）的最大编号 + 1，
 * 避免删除旧记录后再次新建时发生序号碰撞。
 */
export function nextRollRecordName(existingNames: Iterable<string>): string {
  const used = new Set<string>();
  let maxNumber = 0;
  let count = 0;
  for (const raw of existingNames) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    count += 1;
    used.add(trimmed.toLowerCase());
    const match = trimmed.match(ROLL_NUMBERED_NAME_RE);
    if (match) {
      const value = Number(match[1]);
      if (Number.isSafeInteger(value) && value > maxNumber) maxNumber = value;
    }
  }
  let seq = Math.max(count, maxNumber) + 1;
  while (used.has(`roll ${seq}`)) seq += 1;
  return `Roll ${seq}`;
}

/**
 * 为「固定画师新建」生成简短可辨识名称：取第一位画师主名（去掉括号别名后缀），
 * 多人时显示「dino 等 5 位」；若与已有名称重复自动追加递增序号。
 */
export function makePinnedRollRecordName(
  tags: readonly string[],
  existingNames: Iterable<string>,
  formatMulti: (lead: string, total: number) => string = (lead, total) => `${lead} 等 ${total} 位`,
): string {
  const used = new Set<string>();
  for (const raw of existingNames) {
    const trimmed = raw.trim();
    if (trimmed) used.add(trimmed.toLowerCase());
  }
  const firstRaw = (tags[0] || '').trim();
  const stripped = firstRaw.replace(/\s*\([^)]*\)\s*$/, '').trim() || firstRaw;
  const lead = stripped.slice(0, 32);
  if (!lead) return nextRollRecordName(existingNames);
  const base = (tags.length > 1 ? formatMulti(lead, tags.length) : lead).slice(0, 110);
  if (!used.has(base.toLowerCase())) return base;
  let suffix = 2;
  while (used.has(`${base} ${suffix}`.toLowerCase())) suffix += 1;
  return `${base} ${suffix}`.slice(0, 120);
}

export type RollAutoPruneKeepRounds = 0 | 1 | 2 | 3;

export function normalizeRollAutoPruneKeepRounds(value: unknown): RollAutoPruneKeepRounds {
  const num = Number(value);
  return num === 1 || num === 2 || num === 3 ? num : 0;
}

/**
 * 收集可安全清理的未保留候选 ID：
 * 永远跳过已归档、已存为风格串（savedChainId）或已收藏（favoriteIds）的候选；
 * keepRecentRounds > 0 时额外保护最近 N 个非空轮次内的全部候选。
 */
export function collectPrunableRollCandidateIds(
  experiment: RollExperiment,
  favoriteIds: ReadonlySet<string>,
  keepRecentRounds = 0,
): string[] {
  const protectedIds = new Set<string>();
  const keepCount = Math.max(0, Math.floor(keepRecentRounds));
  if (keepCount > 0 && experiment.rounds.length > 0) {
    const activeIds = new Set(experiment.candidates.filter(candidate => !candidate.archived).map(candidate => candidate.id));
    const nonEmptyRounds = experiment.rounds.filter(round => round.candidateIds.some(id => activeIds.has(id)));
    for (const round of nonEmptyRounds.slice(-keepCount)) {
      for (const id of round.candidateIds) protectedIds.add(id);
    }
  }
  return experiment.candidates
    .filter(candidate => !candidate.archived && !candidate.savedChainId && !favoriteIds.has(candidate.id) && !protectedIds.has(candidate.id))
    .map(candidate => candidate.id);
}

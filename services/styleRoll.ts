import type { CharacterParams, NAIParams, PromptChain, PromptSections } from '../types';
import type { LabSectionLayout } from './labSections';
import { createUuid } from './id';
import { applyNaiModelSettings, DEFAULT_NAI_MODEL } from './naiModels';
import type { GenerationJobDescriptorInput } from './naiService';
import type { NaiRuntimeConfig } from './naiRuntime';
import {
  DEFAULT_ROLL_CHARACTER_PROMPT, DEFAULT_ROLL_NEGATIVE, DEFAULT_ROLL_PROMPT, ROLL_MAX_ARTISTS,
  drawRollCandidates, formatRollStyle, rollCandidateModuleId, rollSourceId, legacyRollArtistKey, normalizeRollArtistKey, prepareRollPool, rollGenerationParams, rollPrompt,
  validTag, validWeight, validateRollChainArtistSource, validateRollPinnedArtists, validateRuleRanges, type RollPoolOptions,
} from './styleRollCore.mjs';
export { DEFAULT_ROLL_RULES, DEFAULT_NEW_ROLL_RULES, DEFAULT_ROLL_CHARACTER_PROMPT, DEFAULT_ROLL_NEGATIVE, DEFAULT_ROLL_PROMPT, formatRollStyle, getRollArtistRange, getRollPinnedArtists, resolveRollArtists, ROLL_MAX_ARTISTS, rollCandidateModuleId, rollGenerationParams, rollHasCharacters, rollPrompt, rollSignature, rollSourceId, rollTemplateSignature, validateRollChainArtistSource, validateRollPinnedArtists } from './styleRollCore.mjs';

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
  /** 自动清理只保留最近两轮的画师出现次数，避免旧卡消失同时抹掉降权依据。 */
  recentArtistCounts?: [string, number][][];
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
// 保留旧记录的校验口径，历史上等价别名可以共存。抽取和新增时统一用规范名。
const tagKey = legacyRollArtistKey;

/** 兼容粘贴的加权 Tag；读到的原权重不参与后续随机抽取。 */
export function parseRollArtists(text: string): RollArtist[] {
  const result: RollArtist[] = [], seen = new Set<string>();
  for (const part of text.split(/[,，\n\r]+/).map(value => value.trim()).filter(Boolean)) {
    const weighted = part.match(/^([\d.]+)::\s*(.*?)\s*::$/);
    const tag = (weighted ? weighted[2] : part).replace(/^artists?\s*:\s*/i, '').trim();
    const weight = weighted ? Number(weighted[1]) : 1;
    if (!validTag(tag) || !validWeight(weight)) throw new Error('请填写画师 Tag，权重使用 0.1～3.0 的一位小数');
    const key = normalizeRollArtistKey(tag);
    if (!seen.has(key)) { seen.add(key); result.push({ tag, weight, locked: false, excluded: false }); }
  }
  if (result.length > 1000) throw new Error('每个画风记录最多指定 1000 位画师');
  return result;
}

export function mergeRollArtists(current: RollArtist[], incoming: RollArtist[]): RollArtist[] {
  const keys = new Set(current.map(artist => normalizeRollArtistKey(artist.tag)));
  const added = incoming.filter(artist => { const key = normalizeRollArtistKey(artist.tag); if (keys.has(key)) return false; keys.add(key); return true; });
  if (current.length + added.length > 1000) throw new Error('每个画风记录最多指定 1000 位画师');
  return [...current, ...added];
}

/** 画师仅替换全局画风，历史标记跟随候选 ID，补图时不借用其他候选的身份。 */
export function rollGenerationInput(experiment: RollExperiment, candidate: RollCandidate, params = rollGenerationParams(experiment.template)): GenerationJobDescriptorInput {
  const prompt = rollPrompt(experiment.template, candidate.tags);
  return {
    operation: 'text-to-image', prompt, negative: experiment.template.negativePrompt, params, approvedCost: 0,
    history: { basePrompt: prompt, subjectPrompt: '',
      modules: [{ id: rollCandidateModuleId(candidate.id), name: 'Roll 串', content: formatRollStyle(candidate.tags), isActive: false }],
      sourceChainId: rollSourceId(experiment.id), sourceChainName: experiment.name, sourceChainType: 'style' },
  };
}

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
  if (e.recentArtistCounts !== undefined && (!Array.isArray(e.recentArtistCounts) || e.recentArtistCounts.length > 2 ||
    e.recentArtistCounts.some(counts => !Array.isArray(counts) || counts.length > 24 * ROLL_MAX_ARTISTS ||
      counts.some(entry => !Array.isArray(entry) || entry.length !== 2 || !validTag(entry[0]) || !Number.isSafeInteger(entry[1]) || entry[1] < 1 || entry[1] > 24)))) {
    throw new Error('画风轮次资料无效');
  }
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

export function rollCandidates(experiment: RollExperiment, count: number, options: RollPoolOptions = {}): RollCandidate[] {
  return drawRollCandidates(prepareRollPool(experiment, undefined, options), count, createUuid, options.random);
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
    params: rollGenerationParams(experiment.template), modules: [], variableValues: { subject: '' }, tags: [],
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

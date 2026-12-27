/** 网页、抽取线程与创作助手共用的纯计算。这里不读取数据、不生成图片，也不决定费用授权。 */
export const normalizeRollArtistKey = tag => tag.normalize('NFKC').replace(/\\([()])/g, '$1')
  .replaceAll('_', ' ').replace(/\s*\(/g, ' (').replace(/\s+/g, ' ').trim().toLowerCase();

export const DEFAULT_ROLL_RULES = { minArtists: 4, maxArtists: 4, minWeight: 0.7, maxWeight: 1.4 };
/** 新建 Roll 记录默认启用的多样性与防重复配置；未显式设置的旧记录缺省保持历史抽取行为。 */
export const DEFAULT_NEW_ROLL_RULES = {
  ...DEFAULT_ROLL_RULES,
  sourceWeightMode: 'balanced',
  repeatCooldown: 'recent',
  dedupeByArtists: true,
};
/** 推荐的通用质量、渲染和背景归公共栏，人物与姿态独立编辑。 */
export const DEFAULT_ROLL_PROMPT = 'masterpiece, very aesthetic, best quality, absurdres, highres, no text, intricate details, ultra-detailed, depth of field, shiny skin, realistic skin surface, cinematic lighting, year 2025, simple background, {style}';
export const DEFAULT_ROLL_CHARACTER_PROMPT = '1girl, solo, upper body, looking at viewer';
export const DEFAULT_ROLL_NEGATIVE = 'worst quality, lowres, bad quality, jpeg artifacts, very displeasing, logo, chromatic aberration, scan artifacts, film grain, artistic error, multiple views, dithering, halftone, too many watermarks, blank page, screentone, negative space, watermark, signature, bad anatomy, bad hands, blurry';
export function createRollTemplateDefaults(steps, model = 'nai-diffusion-4-5-full') {
  return { prompt: DEFAULT_ROLL_PROMPT, characterPrompt: DEFAULT_ROLL_CHARACTER_PROMPT, negativePrompt: DEFAULT_ROLL_NEGATIVE, characters: [],
    params: { model, width: 832, height: 1216, steps, scale: 5, sampler: 'k_euler_ancestral', qualityToggle: false, ucPreset: 4, seed: 0, characters: [] } };
}

/** 单条 Roll 配方最多包含的画师数；足够覆盖较长的风格串，同时保留数据与界面安全边界。 */
export const ROLL_MAX_ARTISTS = 64;
const tenth = (value) => Math.round(value * 10) / 10;
export const legacyRollArtistKey = (tag) => tag.trim().replaceAll('_', ' ').replace(/\s+/g, ' ').toLowerCase();

export const validTag = (tag) => typeof tag === 'string' && tag.trim().length > 0 && tag.length <= 200 && !/[,\n\r:{}\[\]<>]/.test(tag);
export const validWeight = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0.1 && value <= 3 && Math.abs(value * 10 - Math.round(value * 10)) < 1e-8;

/** 直接从完整画师词库抽取；实验只保存锁定／排除等覆盖项，不复制整份词库。 */
export function resolveRollArtists(library, overrides) {
  const artists = new Map([...indexRollLibrary(library)].map(([key, tag]) => [key, { tag, weight: 1, locked: false, excluded: false }]));
  for (const artist of overrides) {
    const key = normalizeRollArtistKey(artist.tag);
    if (!artists.get(key)?.excluded) artists.set(key, artist);
  }
  return [...artists.values()];
}

export const formatRollStyle = (tags) => tags.map(item => `${item.weight.toFixed(1)}::artist:${item.tag} ::`).join(', ');
export const rollSignature = (tags) => JSON.stringify(tags.map(item => [normalizeRollArtistKey(item.tag), tenth(item.weight)]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
export const rollSourceId = (experimentId) => `style-roll:${experimentId}`;
export const rollCandidateModuleId = (candidateId) => `style-roll:${candidateId}`;
/** 多角色模板不看 `characterPrompt`：角色内容由 characters 各自的分区编译，画师串只替换全局 {style}。 */
export const rollHasCharacters = (template) => Array.isArray(template.characters) && template.characters.length > 0;
/** 画师串后紧跟独立的角色提示词；模板可用 {character} 指定位置。 */
export const rollPrompt = (template, tags) => {
  const style = formatRollStyle(tags);
  // 多角色模式下角色正文走请求的 characters 字段，全局提示词只保留画风与画面描述。
  const character = rollHasCharacters(template) ? '' : template.characterPrompt?.trim() || '';
  if (template.prompt.includes('{character}')) return template.prompt.replace('{character}', character).replace('{style}', style);
  if (!character) return template.prompt.replace('{style}', style);
  return template.prompt.replace('{style}', `${style}, ${character}`);
};

/** 生成用的参数：模板上的多角色优先，其次沿用参数里已有的角色；两者都会在请求前编译成分区正文。 */
export const rollGenerationParams = (template) => {
  const base = structuredClone(template.params);
  const characters = template.characters?.length ? structuredClone(template.characters) : (base.characters || []);
  return { ...base, characters };
};

/**
 * 模板指纹：只覆盖影响出图结果的字段。
 * 候选记录生成时的指纹后，中途修改模板不会让已出的图失去归属（旧实现靠比对完整 prompt，
 * 模板一改旧图就匹配不上并整批消失）。
 */
export const rollTemplateSignature = (template) => {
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

export function validateRuleRanges(rules) {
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

export function validateRollPinnedArtists(tags) {
  if (!Array.isArray(tags) || tags.length > ROLL_MAX_ARTISTS || tags.some(tag => !validTag(tag)) || new Set(tags.map(legacyRollArtistKey)).size !== tags.length) throw new Error(`固定画师需要至多 ${ROLL_MAX_ARTISTS} 个不重复的画师 Tag`);
}

export function validateRollChainArtistSource(source) {
  if (!source || !Array.isArray(source.chainIds) ||
    source.chainIds.some(id => typeof id !== 'string' || !id || id.length > 100) || new Set(source.chainIds).size !== source.chainIds.length ||
    !Array.isArray(source.artists) ||
    source.artists.some(artist => !artist || !validTag(artist.tag) || !Number.isSafeInteger(artist.count) || artist.count < 1 || artist.count > source.chainIds.length) ||
    new Set(source.artists.map(artist => normalizeRollArtistKey(artist.tag))).size !== source.artists.length) throw new Error('风格串画师抽取来源无效');
}

/** 显式空列表可清除旧记录的锁定；旧权重与旧候选保持原样。 */
export function getRollPinnedArtists(experiment) {
  if (experiment.pinnedArtists !== undefined) return experiment.pinnedArtists;
  const tags = [...(experiment.drawPlan?.mode === 'pinnedArtists' ? experiment.drawPlan.pinnedArtists ?? [] : []), ...experiment.artists.filter(artist => artist.locked && !artist.excluded).map(artist => artist.tag)];
  return [...new Map(tags.map(tag => [normalizeRollArtistKey(tag), tag])).values()];
}

/** 只为旧版超长固定组补足人数；保留用户设置的范围。 */
export const getRollArtistRange = (experiment) => {
  const legacySize = experiment.pinnedArtists === undefined ? getRollPinnedArtists(experiment).length : 0;
  return { minArtists: Math.max(experiment.rules.minArtists, legacySize), maxArtists: Math.max(experiment.rules.maxArtists, legacySize) };
};

/** 只在词库更新时建立索引，保留首次遇到的写法，实际提示词不使用规范名替换原名。 */
export function indexRollLibrary(library) {
  const index = new Map();
  for (const tag of library) {
    if (!validTag(tag)) continue;
    const key = normalizeRollArtistKey(tag);
    if (key && !index.has(key)) index.set(key, tag);
  }
  return index;
}

function countArtists(candidates) {
  const counts = new Map();
  for (const candidate of candidates) {
    const seen = new Set();
    for (const { tag } of candidate.tags) {
      const key = normalizeRollArtistKey(tag);
      if (seen.has(key)) continue;
      seen.add(key);
      const previous = counts.get(key);
      counts.set(key, [tag, (previous?.[1] ?? 0) + 1]);
    }
  }
  return [...counts.values()];
}

/** 最近一轮在前。旧记录里补图曾经引用已有候选，只有首次出现的抽取轮参与统计。 */
export function recentRollArtistCounts(experiment) {
  if (experiment.recentArtistCounts) return experiment.recentArtistCounts;
  const byId = new Map(experiment.candidates.filter(item => !item.archived).map(item => [item.id, item]));
  const rounds = [];
  for (const round of experiment.rounds) {
    const unique = [];
    for (const id of round.candidateIds) {
      const candidate = byId.get(id);
      if (!candidate) continue;
      unique.push(candidate);
      byId.delete(id);
    }
    if (unique.length) rounds.push(unique);
  }
  return rounds.slice(-2).reverse().map(countArtists);
}

// 只需知道能否再抽满 24 张，组合数达到上限后立即返回，避免大池整数溢出。
function combinations(n, k, cap) {
  if (k < 0 || k > n) return 0;
  let count = 1;
  for (let i = 1; i <= Math.min(k, n - k); i++) {
    count = Math.round(count * (n - i + 1) / i);
    if (count >= cap) return cap;
  }
  return count;
}

function capacity(favorites, others, slots, needed, variants, cap) {
  let count = 0;
  for (let n = Math.max(0, needed, slots - others); n <= Math.min(slots, favorites); n++) {
    count += combinations(favorites, n, cap) * combinations(others, slots - n, cap) * variants;
    if (count >= cap) return cap;
  }
  return count;
}

const noCombinations = '当前规则下没有新的组合，请调整画师数量、锁定项或权重范围';

/** 屏蔽、固定、仅样张、来源、收藏和去重在一个地方求交集，设置面板与实际抽取共用结果。 */
export function prepareRollPool(experiment, library, options = {}) {
  const { rules, chainArtistSource: source } = experiment;
  validateRuleRanges(rules);
  if (source !== undefined) validateRollChainArtistSource(source);
  const rawPins = getRollPinnedArtists(experiment);
  validateRollPinnedArtists(rawPins);
  const pins = new Map(rawPins.map(tag => [normalizeRollArtistKey(tag), tag]));
  const fixed = pins.size;
  const blocked = new Set((options.blockedTags ?? []).map(normalizeRollArtistKey));
  const preferred = new Set((options.preferredTags ?? []).map(normalizeRollArtistKey));
  const overrides = new Map();
  for (const artist of experiment.artists) {
    const key = normalizeRollArtistKey(artist.tag);
    if (artist.excluded) blocked.add(key);
    else overrides.set(key, artist.tag);
  }
  const favorites = [], others = [], byKey = new Map();
  const index = library instanceof Map ? library : indexRollLibrary(library ?? []);
  const sampled = options.sampledOnly ? options.sampledTags ? new Set([...options.sampledTags].map(normalizeRollArtistKey)) : index : null;
  const recent = rules.repeatCooldown === 'recent' ? recentRollArtistCounts(experiment) : [];
  const penalties = new Map();
  recent.forEach((round, i) => {
    for (const [tag, count] of round) {
      const key = normalizeRollArtistKey(tag);
      penalties.set(key, (penalties.get(key) ?? 1) * Math.pow(i === 0 ? 0.35 : 0.6, count));
    }
  });
  function add(key, tag, frequency = 1) {
    if (blocked.has(key) || pins.has(key) || byKey.has(key) || (sampled && !sampled.has(key))) return;
    const favorite = preferred.has(key);
    if (rules.preferredOnly && !favorite) return;
    const base = rules.sourceWeightMode === 'uniform' ? 1 : rules.sourceWeightMode === 'balanced' ? 1 + Math.log(frequency) : frequency;
    const entry = { key, tag, favorite, weight: base * (penalties.get(key) ?? 1) };
    byKey.set(key, entry);
    (favorite ? favorites : others).push(entry);
  }
  if (source) {
    for (const artist of source.artists) {
      const key = normalizeRollArtistKey(artist.tag);
      add(key, key, artist.count);
    }
  } else {
    for (const [key, tag] of index) add(key, overrides.get(key) ?? tag);
    for (const [key, tag] of overrides) add(key, tag);
  }
  const available = byKey.size + fixed;
  const fail = error => ({ summary: { available, fixed, possible: 0, error } });
  if (fixed > rules.maxArtists) return fail('固定画师数量不能超过每串总人数');
  for (const [key, tag] of pins) {
    if (blocked.has(key)) return fail(`固定画师不可用：${tag}（已排除或屏蔽）`);
    if (rules.preferredOnly && !preferred.has(key)) return fail(`固定画师未收藏：${tag}，请先收藏或取消固定`);
  }
  if (available < rules.maxArtists) return fail(rules.preferredOnly ? '可用收藏画师不足，请调整收藏、屏蔽、样张或来源范围，或降低每串总人数' : '可用画师不足，请调整排除项或降低每串总人数');
  const needed = rules.preferredOnly ? 0 : Math.max(0, (rules.preferredMinArtists ?? 0) - [...pins.keys()].filter(key => preferred.has(key)).length);
  if (needed > favorites.length) return fail('可用偏好画师不足，请减少保底人数或调整屏蔽与样张过滤');
  const minimum = Math.max(rules.minArtists, fixed + needed);
  if (minimum > rules.maxArtists) return fail('固定画师与偏好保底超出人数上限，请调整抽取条件');
  const byArtists = rules.dedupeByArtists === true && fixed < rules.maxArtists;
  const levels = Math.round(rules.maxWeight * 10) - Math.round(rules.minWeight * 10) + 1;
  const cap = experiment.candidates.length + 24;
  const sizes = new Map();
  for (let size = minimum; size <= rules.maxArtists; size++) {
    const variants = byArtists ? 1 : Math.min(cap, Math.pow(levels, size));
    const total = capacity(favorites.length, others.length, size - fixed, needed, variants, cap);
    sizes.set(size, { size, variants, total, used: [] });
  }
  // 只有当前条件下能抽到的旧配方才占名额；历史上的重复引用或不同权重不重复扣减同一组。
  const seen = new Set();
  for (const candidate of experiment.candidates) {
    const group = sizes.get(candidate.tags.length);
    if (!group) continue;
    const weights = new Map(candidate.tags.map(({ tag, weight }) => [normalizeRollArtistKey(tag), Math.round(weight * 10)]));
    if (weights.size !== group.size || [...pins.keys()].some(key => !weights.has(key))) continue;
    const keys = [...weights.keys()].sort();
    if (keys.some(key => !pins.has(key) && !byKey.has(key)) || keys.filter(key => byKey.get(key)?.favorite).length < needed) continue;
    if (!byArtists && keys.some(key => weights.get(key) < Math.round(rules.minWeight * 10) || weights.get(key) > Math.round(rules.maxWeight * 10))) continue;
    const signature = JSON.stringify(byArtists ? keys : keys.map(key => [key, weights.get(key)]));
    if (seen.has(signature)) continue;
    seen.add(signature);
    group.used.push(weights);
  }
  const possible = Math.min(24, [...sizes.values()].reduce((n, group) => n + group.total - group.used.length, 0));
  if (!possible) return fail(noCombinations);
  return { summary: { available, fixed, possible, error: '' }, pins, favorites, others, needed, sizes, levels, byArtists, rules, template: experiment.template };
}

// 权重和保存在二叉树中。抽中、放回或降权只重算一条路径，避免每个槽位都遍历整份词库。
// 每层由左右子树重新求和，极小的冷却权重也不会在反复加减中被抵消。
class WeightedPool {
  constructor(artists) {
    this.artists = artists;
    this.count = artists.length;
    const base = this.base = 2 ** Math.ceil(Math.log2(Math.max(1, artists.length)));
    const sums = this.sums = new Float64Array(base * 2);
    for (let i = 0; i < artists.length; i++) sums[base + i] = artists[i].weight;
    for (let i = base - 1; i > 0; i--) sums[i] = sums[2 * i] + sums[2 * i + 1];
  }

  get total() { return this.sums[1]; }

  update(index, value) {
    let node = this.base + index;
    this.count += Number(value > 0) - Number(this.sums[node] > 0);
    this.sums[node] = value;
    for (node >>= 1; node > 0; node >>= 1) this.sums[node] = this.sums[2 * node] + this.sums[2 * node + 1];
  }

  take(offset) {
    let node = 1;
    while (node < this.base) {
      node *= 2;
      if (offset >= this.sums[node] && this.sums[node + 1] > 0) {
        offset -= this.sums[node];
        node++;
      }
    }
    const index = node - this.base;
    const chosen = { pool: this, index, artist: this.artists[index], weight: this.sums[node] };
    this.update(index, 0);
    return chosen;
  }
}

const randomIndex = (random, length) => Math.min(length - 1, Math.floor(random() * length));

/** 高倍偏好下重复时，只排除已无任何合法补位的前缀。仍按原相对权重抽取，既不降低人数也不放宽名单。 */
function sampleArtists(group, pool, favorites, others, random, constrained) {
  const { needed, rules, pins } = pool;
  const chosen = [];
  let matches = group.used;
  const slots = group.size - pins.size;
  for (let slot = 0; slot < slots; slot++) {
    const skipped = [];
    const beforeFav = favorites.count, beforeOther = others.count;
    const multiplier = rules.preferredMultiplier ?? 1;
    for (;;) {
      const favoriteMass = favorites.total;
      const otherMass = slot < needed ? 0 : others.total / multiplier;
      if (!favoriteMass && !otherMass) throw new Error(noCombinations);
      const value = random() * (favoriteMass + otherMass);
      const pick = !otherMass || value < favoriteMass ? favorites.take(value) : others.take((value - favoriteMass) * multiplier);
      if (constrained && matches.length) {
        const fav = Number(pick.artist.favorite);
        const max = capacity(beforeFav - fav, beforeOther - (1 - fav), slots - slot - 1, needed - slot - 1, group.variants, matches.length + 1);
        const remaining = matches.filter(item => item.has(pick.artist.key));
        if (remaining.length >= max) { skipped.push(pick); continue; }
        matches = remaining;
      }
      chosen.push(pick);
      break;
    }
    for (const item of skipped) item.pool.update(item.index, item.weight);
  }
  return chosen;
}

function sampleWeights(artists, pool, used, random) {
  const start = Math.round(pool.rules.minWeight * 10);
  const weights = new Map();
  // 全固定或剩余可选权重很少时，直接按每个权重的可用后缀数分配概率。
  let matching = used;
  for (const [index, artist] of artists.entries()) {
    let digit = randomIndex(random, pool.levels);
    if (matching.length) {
      const suffixes = Math.pow(pool.levels, artists.length - 1 - index);
      if (suffixes * pool.levels <= Number.MAX_SAFE_INTEGER) {
        const occupied = new Array(pool.levels).fill(0);
        for (const previous of matching) occupied[previous.get(artist.key) - start]++;
        let offset = randomIndex(random, suffixes * pool.levels - matching.length);
        digit = 0;
        while (digit < pool.levels - 1 && offset >= suffixes - occupied[digit]) {
          offset -= suffixes - occupied[digit++];
        }
      }
      matching = matching.filter(previous => previous.get(artist.key) === start + digit);
    }
    weights.set(artist.key, start + digit);
  }
  return weights;
}

/** 普通抽样保留逐位无放回的分布。连撞后切换到可行前缀，保证在有限步内拿满实际可用张数。 */
export function drawRollCandidates(pool, count, createId, random = Math.random) {
  if (!Number.isSafeInteger(count) || count < 1 || count > 24) throw new Error('每轮可生成 1～24 张图片');
  if (pool.summary.error) throw new Error(pool.summary.error);
  const limit = Math.min(count, pool.summary.possible);
  const favorites = new WeightedPool(pool.favorites), others = new WeightedPool(pool.others);
  const sizes = [...pool.sizes.values()].map(group => ({ ...group, used: [...group.used] }));
  const pins = [...pool.pins].map(([key, tag]) => ({ key, tag }));
  const configKey = rollTemplateSignature(pool.template);
  const result = [];
  let repeats = 0;
  while (result.length < limit) {
    const viable = sizes.filter(group => group.used.length < group.total);
    const group = viable[randomIndex(random, viable.length)];
    const constrained = repeats >= 16;
    const chosen = sampleArtists(group, pool, favorites, others, random, constrained);
    const artists = [...pins, ...chosen.map(item => item.artist)];
    const matches = group.used.filter(previous => artists.every(artist => previous.has(artist.key)));
    const weights = sampleWeights(artists, pool, constrained && !pool.byArtists ? matches : [], random);
    const duplicate = matches.some(previous => pool.byArtists || artists.every(artist => previous.get(artist.key) === weights.get(artist.key)));
    const cooldown = !duplicate && (pool.rules.repeatCooldown ?? 'off') !== 'off' ? 0.15 : 1;
    for (const pick of chosen) pick.pool.update(pick.index, pick.weight * cooldown);
    if (duplicate && constrained) throw new Error('抽取未完成，请重新抽取');
    if (duplicate) { repeats++; continue; }
    repeats = 0;
    group.used.push(weights);
    const tags = artists.map(({ key, tag }) => ({ tag, weight: weights.get(key) / 10 }));
    result.push({ id: createId(), tags, createdAt: Date.now() + result.length, archived: false, configKey });
  }
  return result;
}

/** 将候选加入一轮。补图不会调用这里，助手和页面也不把词库拷入记录。 */
export function appendRollRound(experiment, added, sampledOnly, createId) {
  const pinnedArtists = getRollPinnedArtists(experiment);
  const rules = { ...experiment.rules, ...getRollArtistRange(experiment) };
  const round = {
    id: createId(), candidateIds: added.map(candidate => candidate.id), createdAt: Date.now(),
    snapshot: {
      rules: { ...rules }, pinnedArtists: [...pinnedArtists],
      ...(experiment.chainArtistSource === undefined ? {} : { sourceChainIds: [...experiment.chainArtistSource.chainIds] }),
      ...(sampledOnly ? { sampledOnly: true } : {}),
    },
  };
  return {
    ...experiment, rules, pinnedArtists, drawPlan: undefined,
    candidates: [...experiment.candidates, ...added], rounds: [...experiment.rounds, round],
    ...(experiment.recentArtistCounts ? { recentArtistCounts: [countArtists(added), ...experiment.recentArtistCounts.slice(0, 1)] } : {}),
  };
}

export function rollCandidateChainName(experiment, candidate) {
  const index = experiment.candidates.indexOf(candidate) + 1;
  const leadArtists = [...candidate.tags].sort((a, b) => b.weight - a.weight).slice(0, 2).map(item => item.tag).join(' / ');
  return `${experiment.name} · ${index}${leadArtists ? ` · ${leadArtists}` : ''}`.slice(0, 120);
}

export function validateRollHistoryOrder(order) {
  if (!Array.isArray(order?.ids) || !order.ids.every(id => typeof id === 'string' && id) || new Set(order.ids).size !== order.ids.length) throw new Error('Roll 历史读取回执无效');
}

/** 任何一页缺图或缺候选标记都不可当成尚未生成。调用方按索引顺序拿回完整的一页。 */
export function readRollHistoryPage(ids, items) {
  if (!Array.isArray(items)) throw new Error('Roll 历史读取回执无效');
  const byId = new Map(items.map(item => [item?.id, item]));
  return ids.map(id => {
    const item = byId.get(id);
    if (!item) throw new Error('Roll 历史已变化，请刷新后重试');
    if (!item.sourceChainId || !Number.isFinite(item.createdAt) || (!item.edit && (!Array.isArray(item.modules) || !item.modules.length ||
      !item.modules.every(module => typeof module?.id === 'string' && module.id)))) throw new Error('Roll 历史读取回执无效');
    return item;
  });
}

/** 页面和助手按原图的候选标记归位。旧助手标记只读，改模板或 Seed 不影响已出图候选。 */
export function rollCandidateImages(experiment, history) {
  const images = new Map();
  const byModule = new Map();
  for (const candidate of experiment.candidates) {
    byModule.set(rollCandidateModuleId(candidate.id), candidate.id);
    byModule.set(`roll-candidate:${candidate.id}`, candidate.id);
  }
  for (const item of [...history].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))) {
    if (item.sourceChainId !== rollSourceId(experiment.id) || item.edit) continue;
    const id = item.modules?.map(module => byModule.get(module.id)).find(Boolean);
    if (id && !images.has(id)) images.set(id, item);
  }
  return images;
}

/** 展示按钮与实际提交使用同一范围，不把历史缺图冒充成本轮待生成。 */
export function rollPendingCandidates(experiment, images, ids) {
  const round = experiment.rounds.at(-1);
  const scope = ids ?? (round && !round.closedAt ? round.candidateIds : []);
  const byId = new Map(experiment.candidates.map(candidate => [candidate.id, candidate]));
  const pending = [];
  for (const id of new Set(scope)) {
    const candidate = byId.get(id);
    if (candidate && !candidate.archived && !images.has(id)) pending.push(candidate);
  }
  return pending;
}

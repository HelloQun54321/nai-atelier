import { createHash, randomUUID } from 'node:crypto';
import {
  DEFAULT_NEW_ROLL_RULES, appendRollRound, createRollTemplateDefaults, drawRollCandidates, formatRollStyle,
  getRollArtistRange, getRollPinnedArtists, indexRollLibrary, normalizeRollArtistKey, prepareRollPool,
  rollCandidateChainName, rollCandidateModuleId, rollPendingCandidates, rollSourceId, validTag,
} from '../services/styleRollCore.mjs';
import {
  getAvailableArtistSampleCatalogTags, isArtistOwnSampleForPack, isArtistOwnSampleRemoved, isArtistSampleSourceForPack,
} from '../services/artistSampleAvailability.mjs';
import { readRollCandidateImages } from './agent-creative-read.mjs';
import { ensureRollBalance, ROLL_SERIES_STOP_LABELS } from './agent-roll-jobs.mjs';

const ROOT = '/api/style-roll';
const presets = ROOT + '/presets';
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id);
const validRevision = revision => Number.isSafeInteger(revision) && revision > 0;
const changedRecord = () => Object.assign(new Error(ROLL_SERIES_STOP_LABELS.record_changed), { code: 'record_changed' });
const uniqueIds = (ids, limit) => {
  if (!Array.isArray(ids) || ids.length > limit || !ids.every(validId)) throw new Error(`请提供不超过 ${limit} 个有效候选 ID`);
  return [...new Set(ids)];
};
const numberInRange = (value, min, max) => {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`数量必须为 ${min}～${max} 的整数`);
  return value;
};

export const artistTag = value => {
  const tag = typeof value === 'string' ? value.trim().replace(/^artists?\s*:\s*/i, '').trim() : '';
  if (!validTag(tag)) throw new Error('请提供有效的画师 Tag');
  return tag;
};

export async function readRollBlocklist(readProject) {
  const result = await readProject(ROOT + '/blocklist');
  if (!Array.isArray(result?.tags) || !result.tags.every(validTag)) throw new Error('屏蔽画师列表读取失败');
  return result.tags;
}

// 收藏接口一次返回完整列表，不支持 limit/offset。只操作当前用户的画师偏好。
async function artistFavorites(readProject) {
  const [user, items] = await Promise.all([readProject('/api/auth/me'), readProject('/api/inspirations')]);
  if (!user?.id || !Array.isArray(items)) throw new Error('收藏画师列表读取失败');
  return items.filter(item => item.userId === user.id && item.sourceType === 'artist' && item.sourceId);
}

export async function listArtistFavoritesBackend(readProject) {
  const items = (await artistFavorites(readProject)).filter(item => !item.archived)
    .map(item => ({ id: item.id, tag: artistTag(item.sourceId), title: item.title }));
  return { count: items.length, items };
}

async function archiveArtistFavorites(readProject, items, changed) {
  for (const item of items) {
    const res = await readProject(`/api/inspirations/${encodeURIComponent(item.id)}`, { method: 'PUT', body: { archived: true } });
    if (!res?.success) throw new Error('未收到取消画师偏好的回执');
    changed?.('inspirations');
  }
}

export async function setArtistFavoriteBackend(readProject, value, favorite, changed) {
  const tag = artistTag(value), key = normalizeRollArtistKey(tag);
  const matched = (await artistFavorites(readProject)).filter(item => normalizeRollArtistKey(artistTag(item.sourceId)) === key);
  const active = matched.filter(item => !item.archived);
  if (!favorite) {
    await archiveArtistFavorites(readProject, active, changed);
    return { ok: true, action: 'remove', tag, updated: active.length };
  }
  if (active.length) return { ok: true, action: 'add', tag, id: active[0].id, existing: true };
  if (matched.length) {
    const id = matched[0].id;
    const res = await readProject(`/api/inspirations/${encodeURIComponent(id)}`, { method: 'PUT', body: { archived: false } });
    if (!res?.success) throw new Error('未收到恢复画师偏好的回执');
    changed?.('inspirations');
    return { ok: true, action: 'add', tag, id, restored: true };
  }
  let imageUrl = '';
  try {
    const data = await readProject('/api/artist-sample-data');
    imageUrl = data.samples.find(sample => sample.imageUrl && normalizeRollArtistKey(sample.tag) === key &&
      isArtistOwnSampleForPack(sample) && !isArtistOwnSampleRemoved(sample, data.removedSamples))?.imageUrl || '';
  } catch { /* 收藏允许没有封面。 */ }
  const created = await readProject('/api/inspirations', {
    method: 'POST', body: { title: tag, prompt: 'artist:' + tag, negativePrompt: '', sourceType: 'artist', sourceId: tag, imageUrl, tags: [] },
  });
  if (!created?.id) throw new Error('未收到收藏画师的回执');
  changed?.('inspirations');
  return { ok: true, action: 'add', tag, id: created.id };
}

export async function saveArtistBlocklist(readProject, values, changed, append = false) {
  if (!Array.isArray(values)) throw new Error('请提供屏蔽名单，清空时明确传入空数组');
  const before = await readRollBlocklist(readProject);
  const old = new Set(before.map(normalizeRollArtistKey));
  const byKey = new Map();
  for (const value of [...(append ? before : []), ...values]) {
    const tag = artistTag(value);
    byKey.set(normalizeRollArtistKey(tag), tag);
  }
  const tags = [...byKey.values()];
  if (tags.length > 1000) throw new Error('屏蔽名单最多 1000 位画师');
  const added = new Set([...byKey.keys()].filter(key => !old.has(key)));
  const favorites = added.size ? (await artistFavorites(readProject)).filter(item => !item.archived && added.has(normalizeRollArtistKey(artistTag(item.sourceId)))) : [];
  const saved = await readProject(ROOT + '/blocklist', { method: 'PUT', body: { tags } });
  if (JSON.stringify(saved?.tags) !== JSON.stringify(tags)) throw new Error('屏蔽名单保存回执无效');
  changed?.('roll_blocklist');
  try { await archiveArtistFavorites(readProject, favorites, changed); }
  catch (error) { throw new Error(`屏蔽名单已保存，但未能取消全部偏好：${error.message}`); }
  return saved;
}

async function loadSamples(project, readProject, sampledOnly, needsLibrary) {
  const sampledTags = new Set(), catalogTags = [];
  if (sampledOnly) {
    const data = await readProject('/api/artist-sample-data');
    if (!Array.isArray(data?.samples) || !Array.isArray(data.removedSamples ?? [])) throw new Error('画师样张名单读取失败');
    for (const sample of data.samples) {
      if (isArtistOwnSampleForPack(sample) && !isArtistOwnSampleRemoved(sample, data.removedSamples)) sampledTags.add(sample.tag);
    }
    if (!project?.readArtistPacks) throw new Error('画师样张服务不可用');
    await readPacks(data.removedSamples);
  } else if (needsLibrary && project?.readArtistPacks) await readPacks();
  return { sampledTags, catalogTags };

  async function readPacks(removals) {
    const status = await project.readArtistPacks();
    if (!Array.isArray(status?.packs)) throw new Error('画师样张包状态读取失败');
    for (const item of status.packs) {
      if (!['v45', 'v5'].includes(item.id) || item.phase !== 'ready' || !isArtistSampleSourceForPack(item.id, item)) continue;
      const catalog = await project.readArtistCatalog(item.id);
      if (catalog?.pack !== item.id || !Array.isArray(catalog.tags) || !isArtistSampleSourceForPack(item.id, catalog)) throw new Error('画师样张目录读取失败');
      if (needsLibrary) for (const tag of catalog.tags) catalogTags.push(tag);
      if (sampledOnly) for (const tag of getAvailableArtistSampleCatalogTags(catalog, removals)) sampledTags.add(tag);
    }
  }
}

/** 初次取完整词库，连续任务只复用词库索引，每轮重新读取屏蔽、偏好和样张。 */
async function preparePool(experiment, { project, readProject, loadLibrary, libraryCache, signal }) {
  const rules = experiment.rules;
  const needsLibrary = !experiment.chainArtistSource && experiment.pinnedArtists.length < rules.maxArtists;
  const favorites = rules.preferredOnly || rules.preferredMinArtists || (rules.preferredMultiplier ?? 1) !== 1;
  let index = libraryCache?.index;
  if (needsLibrary && !index) {
    const library = await loadLibrary?.();
    if (!Array.isArray(library) || !library.length) throw new Error('画师词库尚未就绪');
    index = indexRollLibrary(library);
    if (!index.size) throw new Error('画师词库为空');
    if (libraryCache) libraryCache.index = index;
  }
  signal?.throwIfAborted();
  const { sampledTags, catalogTags } = await loadSamples(project, readProject, experiment.sampledOnly, needsLibrary);
  if (catalogTags.length) {
    index = new Map(index);
    for (const [key, tag] of indexRollLibrary(catalogTags)) if (!index.has(key)) index.set(key, tag);
  }
  const preferredTags = favorites ? (await listArtistFavoritesBackend(readProject)).items.map(item => item.tag) : [];
  const blockedTags = await readRollBlocklist(readProject);
  signal?.throwIfAborted();
  const pool = prepareRollPool(experiment, index, { blockedTags, preferredTags, sampledOnly: experiment.sampledOnly, sampledTags });
  if (pool.summary.error) throw new Error(pool.summary.error);
  return pool;
}

async function putRecord(readProject, value, preset = false) {
  const response = await readProject(preset ? presets : ROOT, { method: 'PUT', body: value });
  const saved = preset ? response?.preset : response?.experiment;
  if (!saved || saved.id !== value.id || saved.revision !== value.revision + 1) throw new Error('Roll 保存回执无效，请重新读取状态');
  return saved;
}

export async function readRollRecord(readProject, id, preset = false) {
  if (!validId(id)) throw new Error('请提供有效的 Roll 记录或预设 ID');
  const value = preset ? (await readProject(presets))?.presets?.find(item => item.id === id)
    : (await readProject(ROOT + '/' + id))?.experiment;
  if (value?.id !== id || !validRevision(value.revision)) throw new Error('找不到指定的 Roll 记录或预设');
  return value;
}

export async function deleteRollRecord(readProject, id, revision, preset) {
  if (!validId(id) || !validRevision(revision)) throw new Error('缺少已确认的 Roll 记录版本');
  const result = await readProject(`${preset ? presets : ROOT}/${id}?revision=${revision}`, { method: 'DELETE' });
  if (result?.deleted !== id) throw new Error('Roll 删除回执无效');
  return { ok: true, deleted: id };
}

/** 配置更新不能覆盖历史候选、轮次或身份，删除走独立确认。 */
export async function writeRollRecord({ readProject, project, changed }, { id, name, payload = {}, preset, create }) {
  const current = create ? null : await readRollRecord(readProject, id, preset);
  const fields = ['name', 'template', ...(preset ? [] : ['artists', 'rules', 'pinnedArtists', 'chainArtistSource', 'sampledOnly'])];
  for (const key of Object.keys(payload)) {
    if (key === 'revision' && current) {
      if (payload.revision !== current.revision) throw changedRecord();
    } else if (!fields.includes(key)) throw new Error(`不支持修改 Roll 字段：${key}`);
  }
  const now = Date.now();
  const next = current || {
    id: randomUUID(), name: preset ? 'Roll 预设' : 'Roll', createdAt: now, updatedAt: now, revision: 0,
    template: createRollTemplateDefaults(project?.getNaiRuntime?.().freeMaxSteps ?? 28),
    ...(preset ? {} : { version: 1, artists: [], rules: { ...DEFAULT_NEW_ROLL_RULES }, candidates: [], rounds: [] }),
  };
  const value = { ...next, name: String(name ?? payload.name ?? next.name).trim().slice(0, 120) };
  if (payload.template !== undefined) {
    if (!payload.template || typeof payload.template !== 'object' || Array.isArray(payload.template)) throw new Error('Roll 模板无效');
    value.template = { ...next.template, ...payload.template, params: { ...next.template.params, ...payload.template.params } };
  }
  if (!preset) {
    if (payload.rules !== undefined) value.rules = { ...next.rules, ...payload.rules };
    if (payload.artists !== undefined) value.artists = payload.artists.map(item => typeof item === 'string'
      ? { tag: artistTag(item), locked: false, excluded: false, weight: 1 }
      : { locked: false, excluded: false, weight: 1, ...item, tag: artistTag(item.tag) });
    if (payload.pinnedArtists !== undefined) {
      value.pinnedArtists = payload.pinnedArtists.map(artistTag);
      value.drawPlan = undefined;
    }
    if (payload.sampledOnly !== undefined) value.sampledOnly = payload.sampledOnly;
    if (payload.chainArtistSource !== undefined) value.chainArtistSource = payload.chainArtistSource ?? undefined;
  }
  const saved = await putRecord(readProject, value, preset);
  changed?.(preset ? 'roll_presets' : 'style_roll');
  return { ok: true, id: saved.id, name: saved.name, revision: saved.revision };
}

const descriptorPath = experiment => ROOT + '/' + experiment.id + '/prepare-generation';

const noPending = experiment => ({
  ok: true, headless: true, experimentId: experiment.id, candidateIds: [], requestedCount: 0, completedCount: 0,
  generatedCount: 0, historyIds: [], note: '没有待生成候选',
});

function assertReady(options) {
  options.signal?.throwIfAborted();
  options.checkPermission?.();
}

async function quoteRoll(experiment, { project, readProject, forceEmptySeed, forceFreeResolution }, limits) {
  if (!project?.keyHash || !project.runRollJob || !project.quoteRollGeneration || !project.getNaiRuntime) throw new Error('请先设置 NovelAI Key 并连接本机生成队列');
  const { payload } = await readProject(descriptorPath(experiment), { method: 'POST', body: {
    revision: experiment.revision, quoteOnly: true, runtime: project.getNaiRuntime(), forceEmptySeed, forceFreeResolution,
  } });
  if (!payload?.parameters || payload.action !== 'generate') throw new Error('费用预估参数无效');
  const { balance, channel, cost } = await project.quoteRollGeneration(payload);
  if (!['standard', 'pool', 'per-use'].includes(channel) || !Number.isFinite(cost) || cost < 0) throw new Error('无法估算本次 Roll 费用');
  if (limits && channel === 'per-use') throw new Error('按次渠道无法核实停止线，请改用单轮 Roll');
  if (limits) ensureRollBalance(balance, limits, cost);
  return { channel, approvedCost: cost };
}

async function generateCandidates(experiment, candidates, options) {
  const { project, signal, readProject, changed, approvedCost, limits } = options;
  const historyIds = [];
  let failure;
  for (const candidate of candidates) {
    try {
      assertReady(options);
      const { descriptor } = await readProject(descriptorPath(experiment), { method: 'POST', body: {
        revision: experiment.revision, candidateId: candidate.id, runtime: project.getNaiRuntime(),
        forceEmptySeed: options.forceEmptySeed, forceFreeResolution: options.forceFreeResolution,
      } });
      if (descriptor?.history?.sourceChainId !== rollSourceId(experiment.id) ||
        descriptor.history.modules?.[0]?.id !== rollCandidateModuleId(candidate.id)) throw new Error('Roll 生成配方与候选不符');
      assertReady(options);
      const receipt = await project.runRollJob(descriptor, { approvedCost, channel: options.channel, signal, limits, checkPermission: options.checkPermission });
      if (receipt?.historyId) {
        historyIds.push(receipt.historyId);
        changed?.('history');
      }
      if (receipt?.error || !receipt?.historyId) throw Object.assign(new Error(receipt?.error || '没有收到生成历史回执'), { code: receipt?.code });
    } catch (error) {
      failure = { candidateId: candidate.id, error: error.message || 'Roll 生成失败', code: error.code || 'generation_error' };
      break;
    }
  }
  return {
    ok: !failure, headless: true, experimentId: experiment.id, revision: experiment.revision, candidateIds: candidates.map(item => item.id),
    requestedCount: candidates.length, generatedCount: historyIds.length, completedCount: historyIds.length, historyIds,
    ...(failure ? { errors: [failure], error: failure.error, code: failure.code,
      partial: historyIds.length > 0, failedCount: candidates.length - historyIds.length } : {}),
  };
}

export function rollExecutionContext(project, agent, readProject, changed, requireFull = false) {
  return {
    project, readProject, changed, signal: project.signal, keyHash: project.keyHash || 'default',
    loadLibrary: async () => (await agent.directoryCatalogMembers('artists')).map(item => item.name),
    checkPermission: () => {
      const mode = agent?.config?.permissionMode;
      if (mode === 'read_only' || (requireFull && mode !== 'full')) throw new Error('助手权限已变化，请重新确认');
    },
  };
}

export function executeRollGeneration(rollEngine, operation, context, bound) {
  if (!validId(bound.experimentId) || !validRevision(bound.revision) || !Number.isFinite(bound.approvedCost) || bound.approvedCost < 0) {
    throw new Error('缺少已确认的 Roll 版本或费用授权');
  }
  const options = { ...bound, ...context };
  context.checkPermission();
  if (operation === 'generate_roll_pending') {
    if (!Array.isArray(bound.ids)) throw new Error('缺少已确认的候选范围');
    return rollEngine.generatePending(options);
  }
  if (operation === 'run_roll_series') return rollEngine.startSeries({ ...options, ...context.project.rollSeries });
  if (operation === 'run_roll_round') return rollEngine.runRound({ ...options, generate: true });
  throw new Error('不支持的 Roll 生成操作');
}

export class HeadlessStyleRollEngine {
  seriesByKey = new Map();
  busy = new Set();

  async resolveExperiment(readProject, experimentId, revision) {
    if (!experimentId) {
      const { experiments } = await readProject(ROOT);
      if (!Array.isArray(experiments)) throw new Error('Roll 记录列表读取失败');
      experimentId = experiments.find(item => !item.archived)?.id;
      if (!experimentId) throw new Error('当前没有可用的 Roll 串记录，请先创建记录');
    }
    const experiment = await readRollRecord(readProject, experimentId);
    if (revision !== undefined && experiment.revision !== revision) throw changedRecord();
    if (experiment.archived) throw new Error('Roll 记录已归档');
    return experiment;
  }

  async withExperiment(options, action) {
    const experiment = await this.resolveExperiment(options.readProject, options.experimentId, options.revision);
    if (this.busy.has(experiment.id)) throw new Error('当前 Roll 记录已有任务在执行');
    this.busy.add(experiment.id);
    try { assertReady(options); return await action(experiment); }
    finally { this.busy.delete(experiment.id); }
  }

  async pending(experiment, readProject, ids) {
    const scope = ids === undefined ? undefined : uniqueIds(ids, 24);
    if (!rollPendingCandidates(experiment, new Map(), scope).length) return [];
    const images = await readRollCandidateImages(readProject, experiment);
    return rollPendingCandidates(experiment, images, scope).slice(0, 24);
  }

  /** 接受确认前只读。把具体记录、版本、补图 ID 和单价绑定在这次操作上。 */
  async planGeneration({ project, readProject, experimentId, ids, count, sampledOnly, limits, pending = false }) {
    const experiment = await this.resolveExperiment(readProject, experimentId);
    const bound = { experimentId: experiment.id, revision: experiment.revision,
      forceEmptySeed: project?.rollPreferences?.forceEmptySeed === true, forceFreeResolution: project?.rollPreferences?.forceFreeResolution === true };
    if (pending) {
      const selected = (await this.pending(experiment, readProject, ids)).slice(0, numberInRange(count ?? 24, 1, 24));
      if (!selected.length) return { result: noPending(experiment) };
      bound.ids = selected.map(item => item.id);
    } else {
      bound.count = numberInRange(count, 1, 24);
      if (typeof sampledOnly === 'boolean') bound.sampledOnly = sampledOnly;
    }
    Object.assign(bound, await quoteRoll(experiment, { project, readProject, ...bound }, limits));
    return { bound, name: experiment.name };
  }

  async runRound(options) {
    const { readProject, count = 1, generate = true, sampledOnly, changed } = options;
    return this.withExperiment(options, async experiment => {
      const requested = numberInRange(count, 1, 24);
      if (generate && (!options.project?.runRollJob || !Number.isFinite(options.approvedCost) || options.approvedCost < 0)) throw new Error('缺少本次 Roll 生成费用授权');
      const source = { ...experiment, rules: { ...experiment.rules, ...getRollArtistRange(experiment) },
        pinnedArtists: getRollPinnedArtists(experiment), drawPlan: undefined, sampledOnly: sampledOnly ?? experiment.sampledOnly ?? false };
      const pool = await preparePool(source, options);
      const added = drawRollCandidates(pool, requested, randomUUID);
      const previous = source.rounds.at(-1);
      if (previous && previous.closedAt === undefined) source.rounds = [...source.rounds.slice(0, -1), { ...previous, closedAt: Date.now() }];
      const next = appendRollRound(source, added, source.sampledOnly, randomUUID);
      assertReady(options);
      const saved = await putRecord(readProject, next);
      changed?.('style_roll');
      const round = saved.rounds.at(-1);
      const result = generate ? await generateCandidates(saved, added, options) : {
        ok: true, headless: true, experimentId: saved.id, revision: saved.revision, candidateIds: round.candidateIds,
        requestedCount: requested, completedCount: added.length, generatedCount: 0, historyIds: [],
      };
      return { ...result, roundId: round.id, requestedCount: requested, drawnCount: added.length, available: pool.summary.available,
        ...(added.length < requested ? { note: `按当前条件只剩 ${added.length} 套可用配方` } : {}) };
    });
  }

  async generatePending(options) {
    return this.withExperiment(options, async experiment => {
      const pending = await this.pending(experiment, options.readProject, options.ids);
      if (!pending.length) return noPending(experiment);
      if (!options.project?.runRollJob || !Number.isFinite(options.approvedCost) || options.approvedCost < 0) throw new Error('缺少本次 Roll 生成费用授权');
      return generateCandidates(experiment, pending, options);
    });
  }

  async saveCandidates(options) {
    const { candidateIds, readProject, changed } = options;
    const ids = uniqueIds(candidateIds, 8);
    if (!ids.length) throw new Error('请指定要保存为风格串的候选');
    return this.withExperiment(options, async experiment => {
      const images = await readRollCandidateImages(readProject, experiment);
      const saved = [];
      for (const id of ids) {
        const candidate = experiment.candidates.find(item => item.id === id && !item.archived);
        if (!candidate) throw new Error(`候选 ${id} 不存在`);
        if (!candidate.savedChainId && !images.has(id)) throw new Error(`候选 ${id} 尚未出图，无法保存为风格串`);
      }
      for (const id of ids) {
        const candidate = experiment.candidates.find(item => item.id === id);
        const stylePrompt = formatRollStyle(candidate.tags);
        let chainId = candidate.savedChainId;
        if (!chainId) {
          const image = images.get(id);
          // 生成图与当前模板可能不同。让 Worker 复制原图作独立封面，并以稳定创建 ID 接续写回失败的操作。
          const identity = createHash('sha256').update(JSON.stringify(['style-roll', experiment.id, id, image.id])).digest('hex');
          const result = await readProject('/api/chains', { method: 'POST', body: {
            id: 'agent-' + identity, type: 'style', name: rollCandidateChainName(experiment, candidate),
            description: 'Roll 串', basePrompt: image.prompt, negativePrompt: image.negativePrompt ?? '', params: image.params,
            previewImage: `/api/local-history/${encodeURIComponent(image.id)}/image`, coverHistoryId: image.id,
            modules: [], variableValues: { subject: '' }, tags: [],
          } });
          if (result?.id !== 'agent-' + identity) throw new Error('未收到风格串保存回执');
          chainId = result.id;
          changed?.('chains');
          experiment = await putRecord(readProject, { ...experiment,
            candidates: experiment.candidates.map(item => item.id === id ? { ...item, savedChainId: chainId } : item) });
          changed?.('style_roll');
        }
        saved.push({ candidateId: id, chainId, stylePrompt });
      }
      return { ok: true, experimentId: experiment.id, saved };
    });
  }

  getSeriesState(keyHash = 'default') {
    const state = this.seriesByKey.get(keyHash);
    if (!state) return { running: false, experimentId: '', rounds: 0, maxRounds: 0, stopAtPercent: 5, stopAtPoints: 0, stopReason: '', stopLabel: '', lastError: '', roundInFlight: false };
    const { running, experimentId, rounds, maxRounds, stopAtPercent, stopAtPoints, stopReason, lastError, roundInFlight, generatedCount } = state;
    return { running, experimentId, rounds, maxRounds, stopAtPercent, stopAtPoints, stopReason, lastError, roundInFlight, generatedCount, stopLabel: ROLL_SERIES_STOP_LABELS[stopReason] || '' };
  }

  /** 只有启动这轮任务的页面、会话与 Key 才能续接观察，迟到的停止不能取消新任务。 */
  observeSeries(sessionId, keyHash, seriesId, stop = false) {
    const state = this.seriesByKey.get(keyHash);
    if (!state || !seriesId || state.seriesId !== seriesId || state.sessionId !== sessionId) {
      throw Object.assign(new Error('连续 Roll 任务已变化'), { status: 409 });
    }
    if (stop) this.stopSeries(keyHash);
    else if (state.running) {
      this.watchPage(keyHash, state);
      state.release?.();
      state.release = undefined;
    }
    return { ...this.getSeriesState(keyHash), revision: state.revision };
  }

  watchPage(keyHash, state) {
    clearTimeout(state.expiry);
    state.expiry = setTimeout(() => {
      if (this.seriesByKey.get(keyHash) === state) this.stopSeries(keyHash, 'page_closed');
    }, 120_000);
    state.expiry.unref?.();
  }

  stopSeries(keyHash = 'default', reason = 'user_stop') {
    const state = this.seriesByKey.get(keyHash);
    if (state?.running) {
      state.running = false;
      state.stopReason = reason;
      state.controller.abort(new Error(ROLL_SERIES_STOP_LABELS[reason]));
      state.release?.();
    }
    return this.getSeriesState(keyHash);
  }

  startSeries(options) {
    const { keyHash = 'default', project, readProject, count = 4, maxRounds = 500, stopAtPercent = 5, stopAtPoints = 0 } = options;
    const current = this.seriesByKey.get(keyHash);
    if (current?.running || current?.roundInFlight) throw new Error('连续 Roll 已在进行中，请先停止');
    numberInRange(maxRounds, 1, 5000);
    numberInRange(count, 1, 24);
    if (!Number.isFinite(stopAtPercent) || stopAtPercent < 0 || stopAtPercent > 100 || !Number.isSafeInteger(stopAtPoints) || stopAtPoints < 0) throw new Error('连续 Roll 停止条件无效');
    const controller = new AbortController();
    const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
    signal.throwIfAborted();
    const limits = { stopAtPercent, stopAtPoints };
    const state = { running: true, experimentId: options.experimentId || '', rounds: 0, maxRounds, ...limits,
      stopReason: '', lastError: '', roundInFlight: false, generatedCount: 0, controller };
    this.seriesByKey.set(keyHash, state);
    const onAbort = () => {
      if (this.seriesByKey.get(keyHash) === state && state.running) this.stopSeries(keyHash, 'aborted');
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });
    state.done = (async () => {
      try {
        if (project.watchRoll) {
          state.seriesId = randomUUID();
          state.sessionId = project.agentSessionId;
          const connected = new Promise(resolve => { state.release = resolve; });
          this.watchPage(keyHash, state);
          project.watchRoll(state.seriesId);
          await connected;
          signal.throwIfAborted();
        }
        const experiment = await this.resolveExperiment(readProject, options.experimentId, options.revision);
        state.experimentId = experiment.id;
        let revision = experiment.revision;
        const libraryCache = {};
        // 对话可能先结束。进度由发起页读取，不向已结束的助手响应写入任何内容。
        const changed = resource => {
          if (resource === 'history') state.generatedCount++;
          if (resource === 'style_roll') state.revision = revision + 1;
        };
        while (state.running && state.rounds < maxRounds) {
          signal.throwIfAborted();
          options.checkPermission?.();
          const quote = await quoteRoll({ ...experiment, revision }, options, limits);
          if (quote.channel !== options.channel || quote.approvedCost > options.approvedCost) throw new Error('费用或计费渠道已变化，请重新确认');
          signal.throwIfAborted();
          state.roundInFlight = true;
          const result = await this.runRound({ ...options, experimentId: experiment.id, revision, count, generate: true, signal, limits, libraryCache, changed });
          state.roundInFlight = false;
          revision = result.revision;
          if (!result.ok) throw Object.assign(new Error(result.error), { code: result.code });
          state.rounds++;
        }
        state.stopReason ||= 'max_rounds';
      } catch (error) {
        if (!state.stopReason) {
          state.stopReason = signal.aborted ? 'aborted' : Object.hasOwn(ROLL_SERIES_STOP_LABELS, error.code) ? error.code
            : error.status === 413 ? 'record_full' : error.status === 409 ? 'record_changed' : 'generation_error';
          state.lastError = error.message || '连续 Roll 已停止';
        }
      } finally {
        state.running = false;
        state.roundInFlight = false;
        options.signal?.removeEventListener('abort', onAbort);
        state.controller = undefined;
        state.release = undefined;
        clearTimeout(state.expiry);
        state.expiry = undefined;
      }
    })();
    return { ...this.getSeriesState(keyHash), headless: true, note: '已启动连续 Roll，遇错或达到停止线后停止。' };
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import '../support/node-environment.mjs';
import { PromptAgentService } from '../../scripts/prompt-agent.mjs';
import { createAgentRollJobs, rollBalanceFromSubscription } from '../../scripts/agent-roll-jobs.mjs';
import { getNaiRuntime } from '../../scripts/media-gateway.mjs';
import { generationHistoryForm } from '../../scripts/generation-output.mjs';
import { GenerationTasks } from '../../worker/generationTasks.mjs';
import { GenerationJobs } from '../../worker/generationJobs.mjs';

// 内存中装载真实 Worker，避免手写替身恰好复刻助手误用的 URL、返回字段和版本规则。
const worker = { exports: {} };
const bundle = buildSync({
  stdin: { resolveDir: fileURLToPath(new URL('../../', import.meta.url)), contents: `
    export { INIT_SQL } from './worker/routes/types';
    export { handleHistoryRoute } from './worker/routes/historyRoutes';
    export { handleSettingsRoute } from './worker/routes/settingsRoutes';
    export { handleStyleRollRoute } from './worker/routes/styleRollRoutes';
    export { handleArtistSampleRoute } from './worker/routes/artistSampleRoutes';
  ` },
  platform: 'node', bundle: true, write: false, format: 'cjs', logLevel: 'silent',
});
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(worker, worker.exports, createRequire(import.meta.url));
const { INIT_SQL, handleHistoryRoute, handleStyleRollRoute, handleSettingsRoute, handleArtistSampleRoute } = worker.exports;
const account = (percent = 90, points = 100) => ({
  active: true, tier: 3, usage: { percent, isNegative: false }, trainingStepsLeft: { fixedTrainingStepsLeft: points, purchasedTrainingSteps: 0 },
});
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFAAH/VscvDQAAAABJRU5ErkJggg==', 'base64');

function fixture(t, permissionMode = 'full') {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(INIT_SQL);
  const db = {
    prepare(query) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        async first() { return sqlite.prepare(query).get(...args) ?? null; },
        async all() { return { results: sqlite.prepare(query).all(...args) }; },
        async run() { return { success: true, meta: sqlite.prepare(query).run(...args) }; },
      };
    },
    async batch(statements) { return Promise.all(statements.map(item => item.run())); },
    async exec(sql) { sqlite.exec(sql); },
  };
  const copies = [], events = [], sent = [], paths = [];
  const assets = new Map();
  const env = { DB: db, LOCAL_HISTORY_ENABLED: 'true', BUCKET: {
    get: async key => assets.has(key) ? { body: assets.get(key), writeHttpMetadata: headers => headers.set('content-type', 'image/png') } : null,
    put: async (key, bytes) => { assets.set(key, bytes); if (key.startsWith('covers/')) copies.push(key); },
    delete: async key => { assets.delete(key); },
  } };
  async function requestJson(path, { method = 'GET', body } = {}) {
    paths.push({ path, method });
    const url = new URL(path, 'http://localhost');
    const request = new Request(url, { method, ...(body === undefined ? {} : { body: body instanceof FormData ? body : JSON.stringify(body) }) });
    const ctx = { request, method, url, path: url.pathname, db, env, currentUser: { id: 'owner', username: '测试', role: 'admin' }, initDB: async () => {} };
    if (path === '/api/auth/me') return ctx.currentUser;
    const response = await handleStyleRollRoute(ctx) || await handleArtistSampleRoute(ctx) || await handleHistoryRoute(ctx) || await handleSettingsRoute(ctx);
    assert.ok(response, '未找到路由 ' + path);
    const value = await response.json();
    if (!response.ok) throw Object.assign(new Error(value.error), { status: response.status });
    return value;
  }
  const opts = { cost: 0, actual: 0, subscription: account(), library: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] };
  const tasks = new GenerationTasks({ intervalSeconds: 0 });
  const jobs = new GenerationJobs({
    tasks, validate: () => {}, readCleanup: () => undefined, sleep: async () => {},
    estimate: async job => {
      const cost = job.token ? opts.actual : opts.cost;
      const channel = job.token ? opts.actualChannel ?? opts.channel : opts.channel;
      if (!job.token) opts.quote = job.descriptor.payload.parameters;
      job.context.checkRollQuota(channel === 'per-use' ? null : opts.subscription, cost, channel);
      return cost;
    },
    generate: async (job, payload) => {
      sent.push({ payload, history: job.descriptor.history });
      return opts.onGenerate ? opts.onGenerate(job) : {};
    },
    save: async (_, output, item) => {
      if (opts.saveError) throw new Error('历史存储失败');
      return (await requestJson('/api/local-history', { method: 'POST', body: generationHistoryForm({ bytes: png }, item) })).item;
    },
  });
  const service = new PromptAgentService({});
  service.config = { ...service.config, permissionMode };
  service.appendAuditLog = async () => {};
  service.directoryCatalogMembers = async scope => {
    assert.equal(scope, 'artists');
    return opts.library.map(name => ({ name }));
  };
  const project = {
    keyHash: 'synthetic-account', agentSessionId: 'synthetic', requestJson, getNaiRuntime,
    readNaiBalance: async () => rollBalanceFromSubscription(opts.subscription),
    readArtistPacks: async () => ({ packs: [] }),
    ...createAgentRollJobs({ jobs, key: 'synthetic-account', context: { authorization: 'Bearer synthetic' }, setInterval: () => {},
      keepAlive: (token, active) => opts.keepAlive?.(token, active) }),
  };
  const tools = () => Object.fromEntries(service.createTools({ params: {} }, {}, event => events.push(event), project, { imageInput: true }).map(tool => [tool.name, tool]));
  const invoke = async (name, args) => JSON.parse((await tools()[name].execute('test', args)).content[0].text);
  const roll = (action, args = {}) => invoke('manage_style_roll', { action, ...args });
  const artist = (action, args = {}) => invoke('manage_artists', { action, ...args });
  const create = async (payload = {}) => (await roll('create_experiment', { name: '合成记录', payload })).id;
  const read = async id => (await requestJson('/api/style-roll/' + id)).experiment;
  const finished = async () => {
    await service.rollEngine.seriesByKey.get(project.keyHash)?.done;
    return service.rollEngine.getSeriesState(project.keyHash);
  };
  t.after(async () => {
    service.rollEngine.stopSeries(project.keyHash);
    await finished();
    service.cancelPendingConfirmations(project.agentSessionId);
    jobs.close();
    sqlite.close();
  });
  return { opts, service, project, jobs, sent, sqlite, paths, copies, events, requestJson, roll, artist, create, read, finished };
}

test('真实 Worker 创建、修改、抽取与预设保存，拒绝过期配置和覆盖历史', async t => {
  const f = fixture(t);
  const id = await f.create({ template: { prompt: 'sky, {style}' } });
  const first = await f.roll('run_round', { experimentId: id, count: 2, generate: false });
  assert.equal(first.candidateIds.length, 2);
  const second = await f.roll('run_round', { generate: false });
  assert.equal(second.experimentId, id);
  const state = await f.read(id);
  assert.equal(state.revision, 3);
  assert.equal(state.candidates.length, 3);
  assert.ok(state.rounds[0].closedAt);
  assert.equal(state.rounds[1].closedAt, undefined);
  assert.deepEqual(state.rounds[0].candidateIds, first.candidateIds);
  assert.equal(state.rounds[0].snapshot.rules.repeatCooldown, 'recent');
  await f.roll('update_experiment', { id, name: '新名', payload: { rules: { preferredMultiplier: 3 } } });
  const after = await f.read(id);
  assert.equal(after.template.prompt, 'sky, {style}');
  assert.deepEqual(after.candidates, state.candidates);
  assert.deepEqual(after.rounds, state.rounds);
  await assert.rejects(f.roll('update_experiment', { id, payload: { revision: 1 } }), /更新/);
  await assert.rejects(f.roll('update_experiment', { id, payload: { candidates: [] } }), /不支持/);
  const preset = await f.roll('create_preset', { name: '预设', payload: { template: after.template } });
  await f.roll('update_preset', { id: preset.id, payload: { template: { negativePrompt: 'rain' } } });
  assert.equal((await f.roll('list_presets')).presets[0].template.prompt, 'sky, {style}');
  assert.equal((await f.roll('list_presets')).presets[0].template.negativePrompt, 'rain');
  assert.equal(f.sent.length, 0);
});

test('全库抽取与屏蔽、收藏、固定和同名别称共用规则，不读取失败名单的替代值', async t => {
  const f = fixture(t);
  f.opts.library = [...Array.from({ length: 1200 }, (_, i) => 'artist' + i), 'cat (abc)'];
  const id = await f.create({ rules: { minArtists: 1, maxArtists: 1, preferredOnly: true }, pinnedArtists: ['cat(abc)'] });
  await assert.rejects(f.roll('run_round', { id, generate: false }), /固定画师未收藏/);
  await f.artist('set_favorite', { tag: 'artist:CAT （ABC）' });
  assert.equal((await f.artist('get_favorites')).count, 1);
  await f.roll('run_round', { id, generate: false });
  await f.artist('set_blocklist', { artists: ['cat_(abc)', 'Cat(abc)'] });
  assert.equal((await f.artist('get_favorites')).count, 0);
  assert.equal((await f.artist('get_blocklist')).tags.length, 1);
  await assert.rejects(f.artist('set_blocklist'), /明确传入/);
  await assert.rejects(f.roll('run_round', { id, generate: false }), /屏蔽/);
  await f.roll('update_experiment', { id, payload: { pinnedArtists: [], rules: { preferredOnly: false } } });
  const result = await f.roll('run_round', { id, generate: false });
  assert.equal(result.available, 1200);
  const revision = (await f.read(id)).revision;
  f.project.requestJson = (path, init) => path.endsWith('blocklist') ? Promise.reject(new Error('读取失败')) : f.requestJson(path, init);
  await assert.rejects(f.roll('run_round', { id, generate: false }), /读取失败/);
  assert.equal((await f.read(id)).revision, revision);
  assert.equal(f.sent.length, 0);
});

test('只用可用样张，过滤错误的 V5 图包、已移除样张和错误来源，不回落所有画师', async t => {
  const f = fixture(t);
  const id = await f.create({ sampledOnly: true, rules: { minArtists: 1, maxArtists: 1 } });
  await assert.rejects(f.roll('run_round', { id, generate: false }), /不足/);
  f.project.readArtistPacks = async () => ({ packs: [{ id: 'v5', phase: 'ready', model: 'nai-diffusion-5-curated' }, { id: 'v45', phase: 'ready' }] });
  f.project.readArtistCatalog = async pack => {
    assert.equal(pack, 'v45');
    return { pack, revision: 'v1', tags: ['b', 'c', 'only-in-pack'] };
  };
  f.project.requestJson = (path, init) => path === '/api/artist-sample-data' ? {
    samples: [{ pack: 'v45', tag: 'a', id: 'one' }, { pack: 'v5', tag: 'd', id: 'two', params: { model: 'nai-diffusion-5-curated' } }],
    removedSamples: [{ source: 'own', pack: 'v45', id: 'one' }, { source: 'pack', pack: 'v45', revision: 'v1', tag: 'b', imageCount: 1, index: 0 }],
  } : f.requestJson(path, init);
  const result = await f.roll('run_round', { id, generate: false, count: 8 });
  assert.equal(result.drawnCount, 2);
  assert.deepEqual((await f.read(id)).candidates.map(item => item.tags[0].tag).sort(), ['c', 'only-in-pack']);
});

test('助手补图只提交指定缺图的候选，旧图改过模板仍归位并用原参数与独立封面存串', async t => {
  const f = fixture(t);
  const id = await f.create({ template: { characterPrompt: '', characters: [{ id: 'person', prompt: 'solo', negativePrompt: 'sad', x: 0.2, y: 0.4 }] } });
  const { candidateIds: [a, b, c] } = await f.roll('run_round', { id, count: 3, generate: false });
  assert.equal((await f.roll('generate_pending', { id, ids: [] })).generatedCount, 0);
  const result = await f.roll('generate_pending', { id, ids: [c, c, a] });
  assert.equal(result.generatedCount, 2);
  assert.deepEqual(f.sent.map(item => item.history.modules[0].id), ['style-roll:' + c, 'style-roll:' + a]);
  assert.equal(f.sent[0].payload.parameters.v4_prompt.caption.char_captions[0].char_caption, 'solo');
  assert.equal(f.sent[0].payload.parameters.seed, 0);
  assert.equal((await f.read(id)).rounds.length, 1);
  await f.roll('update_experiment', { id, payload: { template: { prompt: 'changed, {style}', params: { seed: 7 } } } });
  const again = await f.roll('generate_pending', { id, ids: [c, a] });
  assert.equal(again.generatedCount, 0);
  const state = await f.roll('get_state', { experimentId: id });
  assert.equal(state.items.find(item => item.id === c).history.id, result.historyIds[0]);
  const { saved } = await f.roll('save_candidates', { id, candidateIds: [c, c] });
  assert.equal(saved.length, 1);
  const original = f.sqlite.prepare('SELECT * FROM chains WHERE id = ?').get(saved[0].chainId);
  const artists = (await f.read(id)).candidates[2].tags.sort((a, b) => b.weight - a.weight);
  assert.equal(original.name, '合成记录 · 3 · ' + artists.slice(0, 2).map(item => item.tag).join(' / '));
  assert.equal(original.base_prompt, f.sent[0].history.prompt);
  assert.equal(original.negative_prompt, f.sent[0].history.negativePrompt);
  assert.equal(JSON.parse(original.params).seed, 0);
  assert.equal(JSON.parse(original.variable_values)._coverHistoryId, result.historyIds[0]);
  assert.match(original.preview_image, /^\/api\/assets\/covers\//);
  await f.roll('save_candidates', { id, candidateIds: [c] });
  assert.equal(f.copies.length, 1);
  await f.roll('run_round', { id, generate: false });
  const fill = await f.roll('generate_pending', { id });
  assert.equal(fill.generatedCount, 1);
  assert.notEqual(fill.candidateIds[0], b);
  assert.equal(f.sent.length, 3);
});

test('按真实 Opus 百分比与点数停止，低额、等值、负数、缺字段及读取失败均不提交新轮', async t => {
  const f = fixture(t);
  const id = await f.create();
  for (const [balance, reason] of [
    [{ available: true, opus: { percent: 1 }, points: 80 }, 'opus_percent'],
    [{ available: true, opus: { percent: 5 }, points: 80 }, 'opus_percent'],
    [{ available: true, opus: { percent: 88, isNegative: true }, points: 80 }, 'opus_percent'],
    [{ available: true, opus: { percent: 80 }, points: 1 }, 'points'],
    [{ available: true, opus: null, points: 70 }, 'quota_unknown'],
    [{ available: true, opus: { percent: 70 }, points: null }, 'quota_unknown'],
    [{ available: false }, 'quota_unknown'],
    [null, 'quota_unknown'],
  ]) {
    f.project.quoteRollGeneration = async () => {
      if (!balance) throw Object.assign(new Error('无法核实当前额度'), { code: 'quota_unknown' });
      return { cost: 0, channel: 'standard', balance };
    };
    f.service.rollEngine.startSeries({ project: f.project, keyHash: f.project.keyHash, readProject: f.requestJson, experimentId: id,
      approvedCost: 0, channel: 'standard', count: 1, maxRounds: 2, stopAtPercent: 5, stopAtPoints: 1 });
    const state = await f.finished();
    assert.equal(state.stopReason, reason);
    assert.equal(state.rounds, 0);
  }
  assert.equal(f.sent.length, 0);
  assert.equal((await f.read(id)).revision, 1);
});

test('每张生成前都按实际账户重新核对停止线，跨过点数下限前就停止', async t => {
  const f = fixture(t);
  const id = await f.create();
  f.opts.onGenerate = () => { f.opts.subscription = account(1); return {}; };
  await f.roll('run_series', { id, count: 3, maxRounds: 2, stopAtPercent: 5 });
  assert.equal((await f.finished()).stopReason, 'opus_percent');
  assert.equal(f.sent.length, 1);
  assert.equal((await f.read(id)).rounds.length, 1);
  f.opts.cost = f.opts.actual = 5;
  f.opts.subscription = account(90, 12);
  f.opts.onGenerate = () => { f.opts.subscription = account(90, 7); return {}; };
  await f.roll('run_series', { id, count: 3, maxRounds: 2, stopAtPoints: 4 });
  assert.equal((await f.finished()).stopReason, 'points');
  assert.equal(f.sent.length, 2);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM local_generation_history').get().n, 2);
});

test('费用上涨拒绝额外授权，记账异常保图，生成失败及落盘失败都不自动重发', async t => {
  const f = fixture(t);
  const id = await f.create();
  f.opts.actual = 1;
  const increased = await f.roll('run_round', { id, count: 2 });
  assert.equal(increased.ok, false);
  assert.match(increased.error, /费用高于/);
  assert.equal(f.sent.length, 0);
  f.opts.actual = 0;
  f.opts.onGenerate = () => ({ accountingFailed: true, accountingError: '记账失败' });
  const failed = await f.roll('generate_pending', { id });
  assert.equal(failed.ok, false);
  assert.equal(failed.historyIds.length, 1);
  assert.equal(f.sent.length, 1);
  f.opts.onGenerate = () => { throw new Error('生图失败'); };
  await f.roll('run_series', { id, count: 4, maxRounds: 5 });
  const stopped = await f.finished();
  assert.equal(stopped.stopReason, 'generation_error');
  assert.equal(stopped.lastError, '生图失败');
  assert.equal(f.sent.length, 2);
  f.opts.onGenerate = null;
  f.opts.saveError = true;
  const saveFailed = await f.roll('generate_pending', { id });
  assert.equal(saveFailed.generatedCount, 0);
  assert.equal(saveFailed.code, 'history_save_failed');
  assert.equal(f.sent.length, 3);
});

test('手动停止只终止后续图，在途图片仍保存。未停止时严格遵守轮数并保持原记录', async t => {
  const f = fixture(t);
  const id = await f.create();
  f.opts.onGenerate = () => { f.service.rollEngine.stopSeries(f.project.keyHash); return {}; };
  await f.roll('run_series', { id, count: 4, maxRounds: 3 });
  const state = await f.finished();
  assert.equal(state.stopReason, 'user_stop');
  assert.equal(state.generatedCount, 1);
  assert.equal(f.sent.length, 1);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM local_generation_history').get().n, 1);
  f.opts.onGenerate = null;
  await f.roll('run_series', { id, count: 2, maxRounds: 2 });
  const limit = await f.finished();
  assert.equal(limit.stopReason, 'max_rounds');
  assert.equal(limit.rounds, 2);
  assert.equal(limit.generatedCount, 4);
  assert.equal((await f.read(id)).candidates.length, 8);
});

async function confirmation(f, action, args) {
  const sessionId = f.project.agentSessionId, keyHash = f.project.keyHash;
  f.service.runs.set(sessionId, { keyHash, state: { runId: 'test' }, controller: new AbortController() });
  f.service.activeAgents.set(sessionId, {});
  const start = f.events.length;
  const pending = f.roll(action, args);
  pending.catch(() => {});
  for (let step = 0; step < 30 && !f.events.slice(start).some(item => item.action?.kind === 'request_project_action'); step++) await new Promise(resolve => setImmediate(resolve));
  const patch = f.events.slice(start).find(item => item.action?.kind === 'request_project_action')?.action.patch;
  if (!patch) { await pending; assert.fail('没有发起确认'); }
  const request = { sessionId, confirmationRequestId: patch.requestId, resourceId: patch.resourceId, action: patch.action, payload: patch.payload };
  const confirm = accepted => f.service.controlSession(sessionId, 'confirm', '', { requestId: patch.requestId, accepted, keyHash });
  const execute = project => f.service.executeConfirmedProjectAction(request, project || f.project);
  return { request, patch, pending, confirm, execute };
}

test('标准权限生成绑定记录、版本、Key 和单价，拒绝或确认失效时不保存新轮', async t => {
  const f = fixture(t, 'standard');
  const id = await f.create();
  f.opts.cost = f.opts.actual = 3;
  const declined = await confirmation(f, 'run_round', { count: 3 });
  assert.equal(declined.patch.resourceId, id);
  assert.equal(declined.patch.payload.revision, 1);
  assert.match(declined.patch.consequence, /9 Anlas/);
  await assert.rejects(declined.execute(), /令牌/);
  declined.confirm(false);
  await assert.rejects(declined.pending, /取消/);
  assert.equal((await f.read(id)).revision, 1);
  const changed = await confirmation(f, 'run_round', { count: 2 });
  changed.confirm(true);
  await assert.rejects(changed.execute({ ...f.project, keyHash: 'different' }), /Key/);
  await f.roll('update_experiment', { id, name: '另一个窗口修改了记录' });
  await assert.rejects(changed.execute(), /更新/);
  await assert.rejects(changed.pending, /更新/);
  assert.equal(f.sent.length, 0);
  const accepted = await confirmation(f, 'run_round', { id, count: 2 });
  accepted.confirm(true);
  const result = await accepted.execute();
  assert.equal(result.completedCount, 2);
  assert.equal((await accepted.pending).ok, true);
  await assert.rejects(accepted.execute(), /令牌/);
  assert.equal(f.sent.length, 2);
  const wait = await f.roll('run_round', { id, count: 3, generate: false });
  const fill = await confirmation(f, 'generate_pending', { id, candidateIds: [wait.candidateIds[2]] });
  assert.deepEqual(fill.request.payload.ids, [wait.candidateIds[2]]);
  fill.confirm(true);
  await fill.execute();
  assert.equal((await fill.pending).ok, true);
  assert.equal(f.sent.length, 3);
  assert.equal(f.sent[2].history.modules[0].id, 'style-roll:' + wait.candidateIds[2]);
  const series = await confirmation(f, 'run_series', { id, count: 1, maxRounds: 2 });
  series.confirm(true);
  await series.execute();
  assert.equal((await series.pending).ok, true);
  assert.equal((await f.finished()).stopReason, 'max_rounds');
  assert.equal(f.sent.length, 5);
});

test('记录与预设删除使用确认时的真实版本，不能误删其他窗口新配置', async t => {
  const f = fixture(t);
  const id = await f.create();
  const outdated = await confirmation(f, 'delete_experiment', { id, name: '不可信的别名' });
  assert.match(outdated.patch.title, /合成记录/);
  await f.roll('update_experiment', { id, name: '新名' });
  outdated.confirm(true);
  await assert.rejects(outdated.execute(), /更新/);
  await assert.rejects(outdated.pending, /更新/);
  assert.equal((await f.read(id)).name, '新名');
  const preset = await f.roll('create_preset', { name: '草稿' });
  for (const [action, record] of [['delete_preset', preset.id], ['delete_experiment', id]]) {
    const deletion = await confirmation(f, action, { id: record });
    deletion.confirm(true);
    assert.equal((await deletion.execute()).deleted, record);
    assert.equal((await deletion.pending).ok, true);
  }
  assert.deepEqual((await f.roll('list_presets')).presets, []);
  assert.deepEqual((await f.requestJson('/api/style-roll')).experiments, []);
});

test('连续 Roll 必须先接到发起页，旧观察或停止消息不能影响新任务和其他 Key', async t => {
  const f = fixture(t);
  const id = await f.create();
  const session = f.project.agentSessionId;
  let seriesId;
  f.project.watchRoll = value => { seriesId = value; };
  const send = (action, extra = {}) => f.service.controlSession(session, action, '', { keyHash: f.project.keyHash, seriesId, ...extra });
  await f.roll('run_series', { id, count: 1, maxRounds: 1 });
  assert.ok(seriesId);
  const first = seriesId;
  assert.equal(f.sent.length, 0);
  assert.throws(() => send('observe_roll', { keyHash: 'other' }), /任务已变化/);
  send('stop_roll');
  assert.equal((await f.finished()).stopReason, 'user_stop');
  assert.equal(f.sent.length, 0);
  await f.roll('run_series', { id, count: 1, maxRounds: 1 });
  assert.notEqual(first, seriesId);
  assert.throws(() => send('stop_roll', { seriesId: first }), /任务已变化/);
  assert.equal(send('observe_roll').running, true);
  assert.equal((await f.finished()).stopReason, 'max_rounds');
  assert.equal(f.sent.length, 1);
  assert.equal(send('observe_roll').revision, 2);
});

test('补图确认期间已有其他窗口出图时缩减范围，历史不可读时一个也不补', async t => {
  const f = fixture(t, 'standard');
  const id = await f.create();
  const { candidateIds } = await f.roll('run_round', { id, count: 3, generate: false });
  const fill = await confirmation(f, 'generate_pending', { id, ids: [candidateIds[2], candidateIds[0]] });
  const { descriptor } = await f.requestJson('/api/style-roll/' + id + '/prepare-generation', {
    method: 'POST', body: { revision: 2, runtime: getNaiRuntime(), candidateId: candidateIds[2] },
  });
  await f.requestJson('/api/local-history', { method: 'POST', body: generationHistoryForm({ bytes: png }, descriptor.history) });
  fill.confirm(true);
  await fill.execute();
  assert.equal((await fill.pending).ok, true);
  assert.deepEqual(f.sent.map(item => item.history.modules[0].id), ['style-roll:' + candidateIds[0]]);
  f.project.requestJson = (path, init) => path.includes('browse-page') ? Promise.resolve({ items: [] }) : f.requestJson(path, init);
  await assert.rejects(f.roll('generate_pending', { id }), /历史已变化/);
  assert.equal(f.sent.length, 1);
});

test('保存风格串后若记录写回冲突，重试沿用已创建的风格串和独立封面', async t => {
  const f = fixture(t);
  const id = await f.create();
  const { candidateIds } = await f.roll('run_round', { id, count: 1 });
  f.project.requestJson = (path, init) => path === '/api/style-roll' && init?.method === 'PUT' ? Promise.reject(new Error('写回冲突')) : f.requestJson(path, init);
  await assert.rejects(f.roll('save_candidates', { id, candidateIds }), /写回冲突/);
  f.project.requestJson = f.requestJson;
  const { saved } = await f.roll('save_candidates', { id, candidateIds });
  assert.equal((await f.read(id)).candidates[0].savedChainId, saved[0].chainId);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM chains').get().n, 1);
  assert.equal(f.copies.length, 1);
});

test('完整权限的连续 Roll 与单次对话超时分离，明确中止则立即释放等待发起页的任务', async t => {
  const f = fixture(t);
  const id = await f.create();
  const chat = new AbortController(), controller = new AbortController();
  let seriesId;
  f.project.signal = chat.signal;
  f.project.rollSeries = { signal: controller.signal, readProject: f.requestJson };
  f.project.watchRoll = token => { seriesId = token; };
  await f.roll('run_series', { id, count: 1, maxRounds: 1 });
  chat.abort();
  f.service.controlSession(f.project.agentSessionId, 'observe_roll', '', { keyHash: f.project.keyHash, seriesId });
  assert.equal((await f.finished()).stopReason, 'max_rounds');
  assert.equal(f.sent.length, 1);
  f.project.signal = new AbortController().signal;
  await f.roll('run_series', { id, count: 1, maxRounds: 1 });
  controller.abort();
  assert.equal((await f.finished()).stopReason, 'aborted');
  assert.equal(f.sent.length, 1);
});

test('强制免费尺寸和空 Seed 同时用于估价和实发，确认后不被覆盖，补图按张数上限执行', async t => {
  const f = fixture(t, 'standard');
  const id = await f.create({ template: { params: { seed: 73, width: 1536, height: 1536 } } });
  const initial = await f.roll('run_round', { id, count: 3, generate: false });
  await assert.rejects(f.roll('run_series', { id, generate: false }), /只抽取/);
  await assert.rejects(f.roll('generate_pending', { id, generate: false }), /只抽取/);
  f.project.rollPreferences = { forceEmptySeed: true, forceFreeResolution: true };
  const next = await confirmation(f, 'generate_pending', { id, count: 1 });
  assert.deepEqual(next.patch.payload.ids, [initial.candidateIds[0]]);
  f.project.rollPreferences = {};
  next.confirm(true);
  await next.execute();
  assert.equal((await next.pending).ok, true);
  assert.equal(f.sent.length, 1);
  const { width, height } = f.sent[0].payload.parameters;
  assert.ok(width * height <= getNaiRuntime().freeMaxArea);
  const quoted = f.opts.quote;
  assert.deepEqual([quoted.width, quoted.height], [width, height]);
  assert.equal(quoted.seed, undefined);
  assert.notEqual(f.sent[0].payload.parameters.seed, 73);
  const original = (await f.read(id)).template.params;
  assert.deepEqual([original.width, original.height, original.seed], [1536, 1536, 73]);
});

test('按次渠道按调用次数确认，不虚报免费或读取余额，单轮与补图可用，无法核实停止线时不启动连续 Roll', async t => {
  const f = fixture(t, 'standard');
  const id = await f.create();
  f.opts.channel = 'per-use';
  f.project.readNaiBalance = () => assert.fail('按次渠道不能查询订阅');
  const round = await confirmation(f, 'run_round', { id, count: 2 });
  assert.match(round.patch.consequence, /最多请求 2 次/);
  assert.doesNotMatch(round.patch.consequence, /Anlas/);
  assert.equal(f.sent.length, 0);
  round.confirm(true);
  await round.execute();
  assert.equal((await round.pending).ok, true);
  const pending = await f.roll('run_round', { id, count: 1, generate: false });
  const fill = await confirmation(f, 'generate_pending', { id, ids: pending.candidateIds });
  fill.confirm(true);
  await fill.execute();
  assert.equal((await fill.pending).ok, true);
  await assert.rejects(f.roll('run_series', { id, count: 1, maxRounds: 3 }), /按次渠道无法核实停止线/);
  assert.equal(f.sent.length, 3);
  assert.equal((await f.read(id)).rounds.length, 2);
});

test('确认后渠道改变、领取任务时权限降低或后台保活失败，均不发图且释放保活', async t => {
  const f = fixture(t);
  const id = await f.create();
  const retained = new Set();
  let released = 0;
  f.opts.keepAlive = (token, active) => {
    if (!active) { assert.equal(retained.delete(token), true); released++; return; }
    retained.add(token);
    if (released === 1) f.service.config.permissionMode = 'standard';
    if (released === 2) throw new Error('保活不可用');
  };
  f.opts.channel = 'pool';
  f.opts.actualChannel = 'per-use';
  const first = await f.roll('run_round', { id });
  assert.match(first.error, /渠道已变化/);
  f.opts.actualChannel = 'pool';
  const second = await f.roll('generate_pending', { id });
  assert.match(second.error, /助手权限已变化/);
  f.service.config.permissionMode = 'full';
  const third = await f.roll('generate_pending', { id });
  assert.match(third.error, /未允许后台生成/);
  assert.equal(released, 3);
  assert.equal(retained.size, 0);
  assert.equal(f.sent.length, 0);
  assert.equal((await f.roll('generate_pending', { id })).ok, true);
  assert.equal(retained.size, 0);
  assert.equal(released, 4);
  assert.equal(f.sent.length, 1);
});

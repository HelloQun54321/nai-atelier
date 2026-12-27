import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, it } from 'vitest';
import { handleStyleRollRoute } from '../../worker/routes/styleRollRoutes';
import { INIT_SQL, type D1Database, type RouteContext } from '../../worker/routes/types';
import { candidateFixture, rollFixture } from '../fixtures/styleRoll';
import { beginRollRound } from '../../services/styleRollWorkflow';
import { DEFAULT_NAI_RUNTIME } from '../../services/naiRuntime';
import { buildTextGenerationDescriptor } from '../../services/naiTextGeneration';
import { ROLL_MAX_ARTISTS, rollGenerationInput, rollRoundSourceChainIds, type RollPreset } from '../../services/styleRoll';

const databases: DatabaseSync[] = [];
afterEach(() => { databases.splice(0).forEach(db => db.close()); });
const fixture = () => {
  const sqlite = new DatabaseSync(':memory:'); databases.push(sqlite); sqlite.exec(INIT_SQL);
  const db = { prepare(query: string) { let values: any[] = []; return { bind(...next: any[]) { values = next; return this; },
    async first() { return sqlite.prepare(query).get(...values) || null; }, async all() { return { results: sqlite.prepare(query).all(...values) }; },
    async run() { return { success: true, meta: sqlite.prepare(query).run(...values) }; } }; } } as unknown as D1Database;
  const invoke = (body?: unknown, id = 'owner', role = 'admin', method = body === undefined ? 'GET' : 'PUT', path = '/api/style-roll') => {
    const request = new Request('http://localhost' + path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return handleStyleRollRoute({ path: new URL(request.url).pathname, method, request, db, currentUser: { id, role } } as RouteContext);
  };
  const readExperiment = async (id: string) => (await (await invoke(undefined, 'owner', 'admin', 'GET', `/api/style-roll/${id}`))!.json() as any).experiment;
  return { sqlite, invoke, readExperiment };
};

const presetFixture = (id = 'one'): RollPreset => ({ id, name: `质量词 ${id}`, template: { ...rollFixture().template, characterPrompt: '独立角色提示词',
  params: { ...rollFixture().template.params, qualityToggle: true, ucPreset: 2, cfgRescale: 0.25, characters: [{ id: 'role', prompt: 'person', negativePrompt: 'sad', x: 0.2, y: 0.7 }] } }, revision: 0, createdAt: 1, updatedAt: 1 });
const presetPath = '/api/style-roll/presets';

it('超过单图人数的提取来源完整保存，清除当前来源不改历史轮次且空来源不回落', async () => {
  const f = fixture(), e = { ...rollFixture(), revision: 0 };
  e.pinnedArtists = ['alpha'];
  e.chainArtistSource = { chainIds: ['source-a', 'source-b'], artists: Array.from({ length: 70 }, (_, index) => ({ tag: `source artist ${index}`, count: index ? 1 : 2 })) };
  const first = await f.invoke(e); expect(first!.status).toBe(200);
  const { experiment: saved } = await first!.json() as any;
  const next = beginRollRound(saved, ['outside'], 2);
  expect(next.candidates.every(candidate => candidate.tags.length === 4 && candidate.tags.some(artist => artist.tag === 'alpha') && candidate.tags.every(artist => artist.tag === 'alpha' || artist.tag.startsWith('source artist ')))).toBe(true);
  const second = await f.invoke(next); expect(second!.status).toBe(200);
  const { experiment: withRound } = await second!.json() as any;
  expect(withRound.chainArtistSource).toEqual(e.chainArtistSource);
  // 轮次快照引用记录级来源集合：同一份来源列表在一条记录里只存一份。
  expect(withRound.sourceChainSets).toHaveLength(1);
  expect(rollRoundSourceChainIds(withRound.rounds[0].snapshot, withRound.sourceChainSets)).toEqual(e.chainArtistSource.chainIds);
  const changed = structuredClone(withRound); changed.sourceChainSets[0].chainIds.push('source-c');
  expect((await f.invoke(changed))!.status).toBe(400);
  const { experiment: cleared } = await (await f.invoke({ ...withRound, chainArtistSource: undefined }))!.json() as any;
  expect(cleared.chainArtistSource).toBeUndefined();
  expect(rollRoundSourceChainIds(cleared.rounds[0].snapshot, cleared.sourceChainSets)).toEqual(e.chainArtistSource.chainIds);
  expect((await f.invoke({ ...cleared, chainArtistSource: { chainIds: [], artists: [] } }))!.status).toBe(200);
  const restored = await f.readExperiment(e.id);
  expect(restored.chainArtistSource).toEqual({ chainIds: [], artists: [] });
  expect(() => beginRollRound(restored, e.artists.map(artist => artist.tag), 1)).toThrow('可用画师不足');
});

it.each([0, 1.5, 3])('来源次数必须是独立所选串数量内的正整数，坏次数=%s不写库', async count => {
  const f = fixture();
  const response = await f.invoke({ ...rollFixture(), revision: 0, chainArtistSource: { chainIds: ['source-a', 'source-b'], artists: [{ tag: 'alpha', count }] } });
  expect(response!.status).toBe(400);
  expect(f.sqlite.prepare('SELECT count(*) AS n FROM settings').get()?.n).toBe(0);
});

it('多套预设完整回读与独立更新删除，不携带抽取规则或影响记录和其他用户', async () => {
  const f = fixture(), first = presetFixture(), second = presetFixture('two');
  const invoke = (body?: unknown, owner = 'owner', method = body === undefined ? 'GET' : 'PUT', path = presetPath) => f.invoke(body, owner, 'admin', method, path);
  const saved = (await (await invoke({ ...first, rules: rollFixture().rules, candidates: [] }))!.json() as any).preset as RollPreset;
  await invoke(second);
  await f.invoke({ ...rollFixture(), revision: 0 });
  expect(saved.revision).toBe(1);
  expect(saved.template).toEqual(first.template);
  expect(saved).not.toHaveProperty('rules'); expect(saved).not.toHaveProperty('candidates');
  const updated = (await (await invoke({ ...saved, name: '更新', template: { ...saved.template, negativePrompt: 'new negative' } }))!.json() as any).preset as RollPreset;
  const presets = (await (await invoke())!.json() as any).presets as RollPreset[];
  expect(presets).toHaveLength(2);
  expect(presets.find(preset => preset.id === 'two')!.template).toEqual(second.template);
  expect(updated.revision).toBe(2); expect(updated.createdAt).toBe(first.createdAt);
  expect(await (await invoke(undefined, 'other'))!.json()).toEqual({ presets: [] });
  expect((await invoke(undefined, 'other', 'DELETE', `${presetPath}/one?revision=2`))!.status).toBe(404);
  expect(await (await invoke(undefined, 'owner', 'DELETE', `${presetPath}/one?revision=2`))!.json()).toEqual({ deleted: 'one' });
  expect((await (await invoke())!.json() as any).presets.map((preset: RollPreset) => preset.id)).toEqual(['two']);
  expect((await (await f.invoke())!.json() as any).experiments).toHaveLength(1);
});

it('预设旧版本覆盖或删除均冲突，CAS阻止同时更新静默覆盖', async () => {
  const f = fixture(), preset = presetFixture();
  const invoke = (body?: unknown, method = body === undefined ? 'GET' : 'PUT', path = presetPath) => f.invoke(body, 'owner', 'admin', method, path);
  const saved = (await (await invoke(preset))!.json() as any).preset as RollPreset;
  expect((await invoke(preset))!.status).toBe(409);
  expect((await invoke(undefined, 'DELETE', `${presetPath}/one?revision=0`))!.status).toBe(409);
  const results = await Promise.all([invoke({ ...saved, name: '同时更新一' }), invoke({ ...saved, name: '同时更新二' })]);
  expect(results.map(result => result!.status).sort()).toEqual([200, 409]);
  expect((await invoke(undefined, 'DELETE', `${presetPath}/one?revision=1`))!.status).toBe(409);
  expect((await (await invoke())!.json() as any).presets).toHaveLength(1);
});

it('预设无效模板、访客、坏存档和缺少删除版本均拒绝且不破坏资料', async () => {
  const f = fixture(), preset = presetFixture();
  expect((await f.invoke(preset, 'owner', 'guest', 'PUT', presetPath))!.status).toBe(403);
  expect((await f.invoke(undefined, 'owner', 'guest', 'GET', presetPath))!.status).toBe(403);
  expect((await f.invoke(undefined, 'owner', 'guest', 'DELETE', `${presetPath}/one?revision=1`))!.status).toBe(403);
  expect((await f.invoke({ ...preset, template: { ...preset.template, prompt: 'missing style' } }, 'owner', 'admin', 'PUT', presetPath))!.status).toBe(400);
  expect((await f.invoke(undefined, 'owner', 'admin', 'DELETE', `${presetPath}/one`))!.status).toBe(400);
  f.sqlite.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('style_roll_preset_v1:owner:one', '{');
  expect((await f.invoke(undefined, 'owner', 'admin', 'GET', presetPath))!.status).toBe(500);
  expect((await f.invoke(preset, 'owner', 'admin', 'PUT', presetPath))!.status).toBe(500);
  expect((await f.invoke(undefined, 'owner', 'admin', 'DELETE', `${presetPath}/one?revision=1`))!.status).toBe(500);
  expect(f.sqlite.prepare('SELECT value FROM settings').get()?.value).toBe('{');
});

it('人数范围与偏好条件持久保存，无效保底和倍率被拒绝', async () => {
  const f = fixture(), experiment = { ...rollFixture(), revision: 0 };
  experiment.rules = { ...experiment.rules, minArtists: 4, maxArtists: 6, preferredMultiplier: 2.5, preferredMinArtists: 2, preferredOnly: true, sourceWeightMode: 'balanced', repeatCooldown: 'recent', dedupeByArtists: true };
  const candidate = candidateFixture('strict');
  experiment.candidates = [candidate];
  experiment.rounds = [{ id: 'strict-round', candidateIds: [candidate.id], createdAt: 1, snapshot: { rules: { ...experiment.rules }, pinnedArtists: [] } }];
  const saved = await (await f.invoke(experiment))!.json() as any;
  expect(saved.experiment.rules).toEqual(experiment.rules);
  expect(saved.experiment.rounds[0].snapshot.rules.preferredOnly).toBe(true);
  expect(saved.experiment.rounds[0].snapshot.rules).toMatchObject({ sourceWeightMode: 'balanced', repeatCooldown: 'recent', dedupeByArtists: true });
  const restored = await f.readExperiment(experiment.id);
  expect(restored.rules.preferredOnly).toBe(true);
  expect(restored.rounds[0].snapshot.rules.preferredOnly).toBe(true);
  expect((await f.invoke({ ...restored, rules: { ...restored.rules, preferredOnly: 'true' } }))!.status).toBe(400);
  expect((await f.invoke({ ...restored, rules: { ...restored.rules, sourceWeightMode: 'invalid' } }))!.status).toBe(400);
  expect((await f.invoke({ ...restored, rules: { ...restored.rules, repeatCooldown: 'week' } }))!.status).toBe(400);
  expect((await f.invoke({ ...restored, rules: { ...restored.rules, dedupeByArtists: 'true' } }))!.status).toBe(400);
  expect((await f.invoke({ ...saved.experiment, rules: { ...experiment.rules, preferredMinArtists: ROLL_MAX_ARTISTS + 1 } }))!.status).toBe(400);
  expect((await f.invoke({ ...saved.experiment, rules: { ...experiment.rules, preferredMultiplier: 0 } }))!.status).toBe(400);
});

it('实验存在私人 settings，创建及更新回传版本号，其他工坊用户不可见', async () => {
  const f = fixture(), experiment = { ...rollFixture(), revision: 0 };
  const saved = await (await f.invoke(experiment))!.json() as any;
  expect(saved.experiment.revision).toBe(1);
  expect((await f.invoke({ ...saved.experiment, name: '改名' }))!.status).toBe(200);
  const list = await (await f.invoke())!.json() as any;
  expect(list.experiments[0].name).toBe('改名'); expect(list.experiments[0].revision).toBe(2);
  expect(await (await f.invoke(undefined, 'other'))!.json()).toEqual({ experiments: [] });
  expect(f.sqlite.prepare('SELECT count(*) AS n FROM settings').get()?.n).toBe(1);
});

it('旧版本写入和重复创建返回冲突，不覆盖已保存的记录或规则', async () => {
  const f = fixture(), experiment = { ...rollFixture(), revision: 0 };
  await f.invoke(experiment);
  expect((await f.invoke({ ...experiment, name: '旧页面' }))!.status).toBe(409);
  const list = await (await f.invoke())!.json() as any;
  expect(list.experiments[0].name).toBe(experiment.name);
});

it('已有候选的配方不可改写但可删除，模板可改且不回写旧候选，归档可逆', async () => {
  const f = fixture(), experiment = { ...rollFixture(), revision: 0, candidates: [candidateFixture('one')] };
  const { experiment: saved } = await (await f.invoke(experiment))!.json() as any;
  expect((await f.invoke({ ...saved, candidates: [{ ...saved.candidates[0], tags: [{ tag: 'changed', weight: 1 }] }] }))!.status).toBe(400);
  const { experiment: retemplated } = await (await f.invoke({ ...saved, template: { ...saved.template, prompt: '{style}, different' } }))!.json() as any;
  expect(retemplated.template.prompt).toBe('{style}, different');
  // 旧候选不被回写：图片靠历史里的候选 ID 归位，模板指纹只属于新抽的候选。
  expect(retemplated.candidates).toEqual(saved.candidates);
  const { experiment: archived } = await (await f.invoke({ ...retemplated, candidates: [{ ...retemplated.candidates[0], archived: true }] }))!.json() as any;
  expect(archived.candidates[0].archived).toBe(true);
  const { experiment: emptied } = await (await f.invoke({ ...archived, candidates: [] }))!.json() as any;
  expect(emptied.candidates).toEqual([]);
});

it('无效输入、访客、坏存档与未知方法均明确拒绝，不写空默认值', async () => {
  const f = fixture(), experiment = { ...rollFixture(), revision: 0 };
  expect((await f.invoke(experiment, 'owner', 'guest'))!.status).toBe(403);
  expect((await f.invoke(undefined, 'owner', 'guest'))!.status).toBe(403);
  expect((await f.invoke({ ...experiment, template: { ...experiment.template, params: { ...experiment.template.params, seed: -1 } } }))!.status).toBe(400);
  expect((await f.invoke(undefined, 'owner', 'admin', 'DELETE'))!.status).toBe(405);
  f.sqlite.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('style_roll_v1:owner:broken', '{');
  expect((await f.invoke())!.status).toBe(500);
  expect(f.sqlite.prepare('SELECT value FROM settings').get()?.value).toBe('{');
});

it('普通轮次配方不可改写，但候选删光后的空轮可以移除，关闭后不能重新打开', async () => {
  const f = fixture(), e = { ...rollFixture(), revision: 0 };
  e.candidates = [candidateFixture('one'), candidateFixture('two')];
  e.rounds = [{ id: 'round', candidateIds: ['one'], createdAt: 1 }];
  const { experiment: saved } = await (await f.invoke(e))!.json() as any;
  expect((await f.invoke({ ...saved, rounds: [{ ...saved.rounds[0], candidateIds: ['two'] }] }))!.status).toBe(400);
  const { experiment: closed } = await (await f.invoke({ ...saved, rounds: [{ ...saved.rounds[0], closedAt: 2 }] }))!.json() as any;
  expect((await f.invoke({ ...closed, rounds: [{ ...closed.rounds[0], closedAt: undefined }] }))!.status).toBe(400);
  expect((await f.invoke({ ...closed, rounds: [{ ...closed.rounds[0], closedAt: 3 }] }))!.status).toBe(400);
  const { experiment: cleared } = await (await f.invoke({ ...closed, rounds: [] }))!.json() as any;
  expect(cleared.rounds).toEqual([]);
  expect(cleared.candidates).toEqual(closed.candidates);
});

it('删除候选时轮次引用随之收缩，轮次内容与关闭时间仍不可改写', async () => {
  const f = fixture(), e = { ...rollFixture(), revision: 0 };
  e.candidates = [candidateFixture('one'), candidateFixture('two')];
  e.rounds = [{ id: 'round', candidateIds: ['one', 'two'], createdAt: 1 }];
  const { experiment: saved } = await (await f.invoke(e))!.json() as any;
  // 删除 one 后，轮次引用收缩成 ['two']：这是删除候选的连带结果，必须放行（否则丢弃必报「轮次不可改写」）。
  const { experiment: shrunk } = await (await f.invoke({
    ...saved,
    candidates: saved.candidates.filter((candidate: any) => candidate.id !== 'one'),
    rounds: [{ ...saved.rounds[0], candidateIds: ['two'] }],
  }))!.json() as any;
  expect(shrunk.rounds[0].candidateIds).toEqual(['two']);
  // 反向加回来仍拒绝：轮次不能靠保存长出新引用。
  expect((await f.invoke({ ...shrunk, rounds: [{ ...shrunk.rounds[0], candidateIds: ['one', 'two'] }] }))!.status).toBe(400);
});

it('普通出图批次沿用原私人存储，可保存偏好并完整回读', async () => {
  const f = fixture(), e = { ...rollFixture(), revision: 0, candidates: [candidateFixture('a')], rounds: [{ id: 'batch', candidateIds: ['a'], createdAt: 1 }] };
  const { experiment: saved } = await (await f.invoke(e))!.json() as any;
  expect((await f.invoke({ ...saved, candidates: [{ ...saved.candidates[0], savedChainId: 'kept-chain' }] }))!.status).toBe(200);
  const detail = await f.readExperiment(e.id); expect(detail.candidates[0].savedChainId).toBe('kept-chain'); expect(detail.rounds[0].candidateIds).toEqual(['a']);
});

it('当前记录可继续追加普通批次，原配方和轮次保留', async () => {
  const f = fixture(), e = { ...rollFixture(), revision: 0, candidates: [candidateFixture('a')] };
  e.rounds = [{ id: 'first', candidateIds: ['a'], createdAt: 1 }];
  const { experiment: saved } = await (await f.invoke(e))!.json() as any;
  const next = beginRollRound(saved, e.artists.map(artist => artist.tag), 4);
  expect((await f.invoke(next))!.status).toBe(200);
  const restored = await f.readExperiment(e.id);
  expect(restored.candidates.slice(0, e.candidates.length)).toEqual(e.candidates);
  expect(restored.rounds.slice(0, e.rounds.length)).toEqual(e.rounds); expect(restored.rounds.at(-1).candidateIds).toHaveLength(4);
});

it('整条记录可移入和恢复回收站，候选、轮次和原存储键完整保留，坏标记拒绝写入', async () => {  const f = fixture(), e = { ...rollFixture(), revision: 0, candidates: [candidateFixture('a')] };
  const { experiment: saved } = await (await f.invoke(e))!.json() as any;
  const { experiment: archived } = await (await f.invoke({ ...saved, archived: true }))!.json() as any;
  expect(archived.archived).toBe(true); expect(archived.candidates).toEqual(e.candidates);
  expect((await f.invoke({ ...archived, archived: 'true' }))!.status).toBe(400);
  const { experiment: restored } = await (await f.invoke({ ...archived, archived: false }))!.json() as any;
  expect(restored.archived).toBe(false); expect(restored.candidates).toEqual(e.candidates);
  expect(f.sqlite.prepare('SELECT count(*) AS n FROM settings').get()?.n).toBe(1);
});

it('全局屏蔽名单独立保存，按用户隔离且坏数据拒绝', async () => {
  const f = fixture();
  expect((await f.invoke({ tags: ['deg', 'zill'] }, 'owner', 'admin', 'PUT', '/api/style-roll/blocklist'))!.status).toBe(200);
  expect(await (await f.invoke(undefined, 'owner', 'admin', 'GET', '/api/style-roll/blocklist'))!.json()).toEqual({ tags: ['deg', 'zill'] });
  expect(await (await f.invoke(undefined, 'other', 'admin', 'GET', '/api/style-roll/blocklist'))!.json()).toEqual({ tags: [] });
  expect((await f.invoke({ tags: ['bad,tag'] }, 'owner', 'admin', 'PUT', '/api/style-roll/blocklist'))!.status).toBe(400);
  expect((await f.invoke({ tags: ['deg'] }, 'owner', 'admin', 'PUT', '/api/style-roll/blocklist'))!.status).toBe(200);
  expect(await (await f.invoke(undefined, 'owner', 'admin', 'GET', '/api/style-roll/blocklist'))!.json()).toEqual({ tags: ['deg'] });
  expect((await f.invoke(undefined, 'owner', 'guest', 'GET', '/api/style-roll/blocklist'))!.status).toBe(403);
});

it('轮次快照随轮次一起不可改写', async () => {
  const f = fixture(), e = { ...rollFixture(), revision: 0 };
  e.candidates = [candidateFixture('one')];
  e.rounds = [{ id: 'round', candidateIds: ['one'], createdAt: 1, snapshot: { rules: e.rules, mode: 'random' } }];
  const { experiment: saved } = await (await f.invoke(e))!.json() as any;
  expect((await f.invoke({ ...saved, rounds: [{ ...saved.rounds[0], snapshot: { ...saved.rounds[0].snapshot, rules: { ...saved.rounds[0].snapshot.rules, minArtists: 5 } } }] }))!.status).toBe(400);
});

it('旧模式记录可追加统一 Roll，历史快照及原配方不变，新固定项按总人数校验', async () => {
  const f = fixture(), e = { ...rollFixture(), revision: 0 };
  e.drawPlan = { mode: 'pinnedArtists', pinnedArtists: ['alpha', 'beta'] };
  e.artists[0].locked = true; e.artists[0].weight = 3;
  e.candidates = [candidateFixture('old')];
  e.rounds = [{ id: 'old-round', candidateIds: ['old'], createdAt: 1, snapshot: { rules: e.rules, mode: 'pinnedArtists', pinnedArtists: ['alpha', 'beta'] } }];
  const { experiment: saved } = await (await f.invoke(e))!.json() as any;
  const next = beginRollRound(saved, e.artists.map(artist => artist.tag), 3);
  expect((await f.invoke(next))!.status).toBe(200);
  const restored = await f.readExperiment(e.id);
  expect(restored.rounds[0]).toEqual(e.rounds[0]); expect(restored.candidates[0]).toEqual(e.candidates[0]);
  expect(restored.pinnedArtists).toEqual(['alpha', 'beta']); expect(restored.drawPlan).toBeUndefined();
  expect(restored.candidates.slice(1).every((candidate: any) => candidate.tags.length === 4 && candidate.tags[0].weight <= 1.4)).toBe(true);
  expect((await f.invoke({ ...restored, pinnedArtists: ['alpha', 'beta', 'gamma', 'delta', 'epsilon'] }))!.status).toBe(400);
  expect((await f.invoke({ ...restored, pinnedArtists: ['alpha', 'ALPHA'] }))!.status).toBe(400);
});

it('助手直接读取分页记录、轮次和候选精确历史条件，原接口与跨用户隔离保持', async () => {
  const f = fixture(), experiment = { ...rollFixture(), revision: 0, candidates: [candidateFixture('first', 'alpha'), candidateFixture('second', 'beta')], rounds: [{ id: 'round-one', candidateIds: ['first', 'second'], createdAt: 1 }] };
  expect((await f.invoke(experiment))!.status).toBe(200);
  const read = async (query: string, owner = 'owner') => (await f.invoke(undefined, owner, 'admin', 'GET', '/api/style-roll?agentRead=1&' + query))!;
  const list = await (await read('limit=1')).json() as any;
  expect(list.kind).toBe('experiments'); expect(list.items[0]).toMatchObject({ id: experiment.id, candidates: 2, rounds: 1 });
  expect(list.items[0].template).toBeUndefined();
  const first = await (await read('experimentId=' + experiment.id + '&limit=1')).json() as any;
  expect(first.nextOffset).toBe(1); expect(first.total).toBe(2);
  expect(first.items[0].expectedHistory).toEqual({ sourceChainId: 'style-roll:' + experiment.id, moduleId: 'style-roll:first' });
  const second = await (await read('experimentId=' + experiment.id + '&offset=1&limit=1')).json() as any;
  expect(second.items[0].id).toBe('second'); expect(second.nextOffset).toBeNull();
  const byId = await (await read('experimentId=' + experiment.id + '&itemId=second')).json() as any;
  expect(byId.items).toHaveLength(1); expect(byId.items[0].id).toBe('second');
  const rounds = await (await read('experimentId=' + experiment.id + '&section=rounds')).json() as any;
  expect(rounds.items[0].candidateIds).toEqual(['first', 'second']);
  expect((await read('experimentId=' + experiment.id, 'other')).status).toBe(404);
  expect((await read('limit=31')).status).toBe(400); expect((await read('offset=-1')).status).toBe(400);
  const original = await f.readExperiment(experiment.id);
  expect(original.candidates[0]).toEqual(experiment.candidates[0]);
  // 列表本身只回摘要：候选与轮次在选中记录后按 ID 读取。
  const summaries = await (await f.invoke())!.json() as any;
  expect(summaries.experiments[0]).toMatchObject({ id: experiment.id, candidates: 2, rounds: 1 });
  expect(summaries.experiments[0].candidates).toBe(2);
  expect(summaries.experiments[0]).not.toHaveProperty('template');
});

it('记录体积与候选数量都不设上限：超过旧的 240 上限且记录超过 1MB 仍能保存并读回', async () => {
  const f = fixture(), e = { ...rollFixture(), revision: 0 };
  const tag = (index: number, slot: number) => `artist ${index} slot ${slot} ${'x'.repeat(40)}`;
  const count = 300;
  e.candidates = Array.from({ length: count }, (_, index) => ({
    id: `candidate-${index}`, createdAt: index, archived: false,
    tags: Array.from({ length: ROLL_MAX_ARTISTS }, (_, slot) => ({ tag: tag(index, slot), weight: 1 })),
  }));
  const raw = JSON.stringify(e);
  expect(raw.length).toBeGreaterThan(1_000_000);
  expect((await f.invoke(e))!.status).toBe(200);
  const restored = await f.readExperiment(e.id);
  expect(restored.candidates).toHaveLength(count);
  expect(JSON.stringify(restored).length).toBeGreaterThan(1_000_000);
});

it('旧记录逐轮内联的来源串在保存时归一化，重复集合只存一份且明显变小', async () => {
  const f = fixture(), e = { ...rollFixture(), revision: 0 };
  const sourceChains = Array.from({ length: 300 }, (_, index) => `source-chain-${index}`);
  e.candidates = Array.from({ length: 20 }, (_, index) => candidateFixture(`candidate-${index}`));
  e.rounds = Array.from({ length: 20 }, (_, index) => ({ id: `round-${index}`, candidateIds: [`candidate-${index}`], createdAt: index,
    snapshot: { rules: { ...e.rules }, pinnedArtists: [], sourceChainIds: [...sourceChains] } }));
  const raw = JSON.stringify(e);
  const response = await f.invoke(e);
  expect(response!.status).toBe(200);
  const { experiment: saved } = await response!.json() as any;
  expect(saved.sourceChainSets).toHaveLength(1);
  expect(saved.sourceChainSets[0].chainIds).toEqual(sourceChains);
  expect(JSON.stringify(saved).length).toBeLessThan(raw.length / 5);
  const stored = f.sqlite.prepare('SELECT value FROM settings').get()?.value as string;
  expect(stored.length).toBeLessThan(raw.length / 5);
  const restored = await f.readExperiment(e.id);
  for (const round of restored.rounds) expect(rollRoundSourceChainIds(round.snapshot, restored.sourceChainSets)).toEqual(sourceChains);
  // 归一化不算改写：同一份记录再次保存仍然通过。
  expect((await f.invoke({ ...restored, name: '改名' }))!.status).toBe(200);
});

it('归一化后仍超过本地数据库单行上限时提前拒绝，不落库也不抛 D1 错误', async () => {
  const f = fixture(), e = { ...rollFixture(), revision: 0 };
  e.candidates = Array.from({ length: 400 }, (_, index) => ({
    id: `candidate-${index}`, createdAt: index, archived: false,
    tags: Array.from({ length: ROLL_MAX_ARTISTS }, (_, slot) => ({ tag: `artist ${index} slot ${slot} ${'x'.repeat(80)}`, weight: 1 })),
  }));
  expect(JSON.stringify(e).length).toBeGreaterThan(2_000_000);
  const response = await f.invoke(e);
  expect(response!.status).toBe(413);
  expect(await response!.json()).toMatchObject({ error: expect.stringContaining('单条上限') });
  expect(f.sqlite.prepare('SELECT count(*) AS n FROM settings').get()?.n).toBe(0);
});

it('旧记录的轮次快照继续读取内联来源清单，新快照只记来源串 ID', async () => {
  const f = fixture(), e = { ...rollFixture(), revision: 0 };
  e.candidates = [candidateFixture('one')];
  e.chainArtistSource = { chainIds: ['source-a'], artists: [{ tag: 'alpha', count: 1 }] };
  e.rounds = [{ id: 'legacy', candidateIds: ['one'], createdAt: 1, snapshot: { rules: e.rules, pinnedArtists: [], chainArtistSource: structuredClone(e.chainArtistSource) } }];
  expect((await f.invoke(e))!.status).toBe(200);
  const restored = await f.readExperiment(e.id);
  expect(restored.rounds[0].snapshot.chainArtistSource).toEqual(e.chainArtistSource);
});

it('删除记录是彻底的：按版本移除后列表不再返回，版本不符或缺少版本都拒绝', async () => {
  const f = fixture(), id = 'synthetic-experiment';
  const created = await f.invoke({ ...rollFixture(), revision: 0 });
  expect(created!.status).toBe(200);
  const { experiment: saved } = await created!.json() as any;
  const missingRevision = await f.invoke(undefined, 'owner', 'admin', 'DELETE', `/api/style-roll/${id}`);
  expect(missingRevision!.status).toBe(400);
  const stale = await f.invoke(undefined, 'owner', 'admin', 'DELETE', `/api/style-roll/${id}?revision=0`);
  expect(stale!.status).toBe(409);
  const deleted = await f.invoke(undefined, 'owner', 'admin', 'DELETE', `/api/style-roll/${id}?revision=${saved.revision}`);
  expect(deleted!.status).toBe(200);
  expect((await deleted!.json() as any).deleted).toBe(id);
  const listed = await (await f.invoke())!.json() as any;
  expect(listed.experiments.some((item: any) => item.id === id)).toBe(false);
  const gone = await f.invoke(undefined, 'owner', 'admin', 'GET', `/api/style-roll/${id}`);
  expect(gone!.status).toBe(404);
  // 删除后同名记录可以重新创建，不会被旧键拦住。
  const recreated = await f.invoke({ ...rollFixture(), revision: 0 });
  expect(recreated!.status).toBe(200);
});

it.each(['nai-diffusion-4-5-full', 'nai-diffusion-5-full', 'nai-diffusion-5-full-medium'])('助手只读编译与页面共用 %s 的文生图请求，保留角色和 Seed 0', async model => {
  const f = fixture(), e = rollFixture(), candidate = candidateFixture('alpha');
  e.revision = 0;
  e.candidates = [candidate];
  e.template.params.model = model;
  e.template.characterPrompt = '不应混入全局';
  e.template.characters = [{ id: 'role', prompt: 'independent', negativePrompt: 'sad', x: 0.3, y: 0.6 }];
  expect((await f.invoke(e))?.status).toBe(200);
  const path = `/api/style-roll/${e.id}/prepare-generation`;
  const prepare = (changes: object = {}, user = 'owner') => f.invoke({ runtime: { ...DEFAULT_NAI_RUNTIME, health: { ok: true } }, revision: 1, candidateId: candidate.id, ...changes }, user, 'admin', 'POST', path);
  const res = await prepare();
  expect(res?.status).toBe(200);
  const { descriptor } = await res!.json() as any;
  expect(descriptor).toEqual(JSON.parse(JSON.stringify(buildTextGenerationDescriptor(rollGenerationInput(e, candidate), DEFAULT_NAI_RUNTIME))));
  expect(descriptor.history).toMatchObject({ sourceChainId: 'style-roll:' + e.id, modules: [{ id: 'style-roll:alpha' }], params: { seed: 0 } });
  expect(descriptor.payload.parameters).toMatchObject({ seed: 0, n_samples: 1, v4_prompt: { caption: { char_captions: [{ char_caption: 'independent' }] } } });
  expect(descriptor.payload.input).not.toContain(e.template.characterPrompt);
  expect(descriptor.randomSeed).toBe(false);
  if (model.endsWith('medium')) {
    expect(descriptor.history.negativePrompt).toBe('');
    expect(descriptor.payload.parameters.steps).toBe(14);
  }
  const quote = await (await prepare({ quoteOnly: true, candidateId: undefined }))!.json() as any;
  expect(quote.payload.parameters.steps).toBe(descriptor.payload.parameters.steps);
  expect(quote.descriptor).toBeUndefined();
  expect((await prepare({ revision: 0 }))?.status).toBe(409);
  expect((await prepare({ candidateId: 'other' }))?.status).toBe(404);
  expect((await prepare({}, 'other'))?.status).toBe(404);
  expect((await prepare({ runtime: null }))?.status).toBe(400);
  expect((await f.readExperiment(e.id)).revision).toBe(1);
});

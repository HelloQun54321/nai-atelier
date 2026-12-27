// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import { candidateFixture, rollFixture, rollImageFixture } from '../fixtures/styleRoll';
const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), delete: vi.fn(), getBrowseOrder: vi.fn(), getPage: vi.fn() }));
vi.mock('../../services/api', () => ({ api: { get: mocks.get, put: mocks.put, delete: mocks.delete } }));
vi.mock('../../services/localHistory', () => ({ localHistory: mocks }));
import { deleteRollPreset, loadRollPresets, saveRollPreset, loadRollExperiment, loadRollExperiments, loadRollHistory, rollCandidateImages, saveRollExperiment, saveRollBlocklist, ROLL_BLOCKLIST_CHANGED } from '../../services/styleRollApi';
beforeEach(() => vi.clearAllMocks());

it('预设列表不缓存、完整模板保存并带版本独立删除', async () => {
  const preset = { id: 'one', name: '质量词', revision: 0, createdAt: 1, updatedAt: 1, template: { ...rollFixture().template, characterPrompt: '角色原文' } };
  mocks.get.mockResolvedValue({ presets: [preset] });
  expect(await loadRollPresets()).toEqual([preset]);
  expect(mocks.get).toHaveBeenCalledWith('/style-roll/presets', { cache: 'no-store' });
  const saved = { ...preset, revision: 1 };
  mocks.put.mockResolvedValue({ preset: saved });
  expect(await saveRollPreset(preset)).toEqual(saved);
  expect(mocks.put).toHaveBeenCalledWith('/style-roll/presets', preset);
  mocks.delete.mockResolvedValue({ deleted: preset.id });
  await deleteRollPreset(saved);
  expect(mocks.delete).toHaveBeenCalledWith('/style-roll/presets/one?revision=1');
});

it('预设坏回执和请求错误均抛出，不转成空列表或成功删除', async () => {
  const preset = { id: 'one', name: '质量词', revision: 1, createdAt: 1, updatedAt: 1, template: rollFixture().template };
  mocks.get.mockResolvedValueOnce({ presets: [null] }); await expect(loadRollPresets()).rejects.toThrow();
  mocks.get.mockResolvedValueOnce({}); await expect(loadRollPresets()).rejects.toThrow('Roll 预设读取失败');
  mocks.get.mockRejectedValueOnce(new Error('读取失败')); await expect(loadRollPresets()).rejects.toThrow('读取失败');
  mocks.put.mockResolvedValueOnce({ preset: null }); await expect(saveRollPreset(preset)).rejects.toThrow();
  mocks.put.mockRejectedValueOnce(new Error('版本冲突')); await expect(saveRollPreset(preset)).rejects.toThrow('版本冲突');
  mocks.delete.mockResolvedValueOnce({ deleted: 'other' }); await expect(deleteRollPreset(preset)).rejects.toThrow('删除回执无效');
  mocks.delete.mockRejectedValueOnce(new Error('删除冲突')); await expect(deleteRollPreset(preset)).rejects.toThrow('删除冲突');
});

it('全局屏蔽只在保存成功并校验回执后通知画师库和 Roll', async () => {
  const changed = vi.fn(); window.addEventListener(ROLL_BLOCKLIST_CHANGED, changed);
  try {
    mocks.put.mockRejectedValueOnce(new Error('合成失败'));
    await expect(saveRollBlocklist(['alpha'])).rejects.toThrow('合成失败'); expect(changed).not.toHaveBeenCalled();
    mocks.put.mockResolvedValueOnce({ tags: ['alpha'] });
    await saveRollBlocklist(['alpha']); expect(changed).toHaveBeenCalledOnce();
    expect(changed.mock.calls[0][0].detail).toEqual(['alpha']);
  } finally { window.removeEventListener(ROLL_BLOCKLIST_CHANGED, changed); }
});

it('只按实验与历史里的候选 ID 归位图片：改提示词或 Seed 后旧图仍归位，同一候选固定最早一张', () => {
  const e = rollFixture(); e.candidates = [candidateFixture('a'), candidateFixture('b')];
  const first = rollImageFixture(e, e.candidates[0]), late = { ...first, id: 'later', createdAt: 2 };
  // 关联依据是历史 modules 里的候选 UUID，不是 prompt 文本或 Seed：
  // 所以改过提示词以后旧图不会从 Roll 页消失。
  const rewritten = { ...e, template: { ...e.template, prompt: '{style}, rewritten', params: { ...e.template.params, seed: 9 } } };
  expect([...rollCandidateImages(rewritten, [late, first]).values()]).toEqual([first]);
  const duplicate = { ...first, id: 'duplicate', createdAt: 3 };
  expect([...rollCandidateImages(e, [first, duplicate]).values()]).toEqual([first]);
  expect(rollCandidateImages(e, [{ ...first, sourceChainId: 'other' }]).size).toBe(0);
  expect(rollCandidateImages(e, [{ ...first, modules: [] }]).size).toBe(0);
  const legacy = { ...first, modules: first.modules!.map(module => ({ ...module, id: module.id.replace('style-roll:', 'roll-candidate:') })) };
  expect([...rollCandidateImages(e, [legacy]).values()]).toEqual([legacy]);
});
it('读取全部候选历史时复用轻量索引分页，超过旧入口 200 张上限仍能完整恢复', async () => {
  const ids = Array.from({ length: 240 }, (_, index) => `image-${index}`); mocks.getBrowseOrder.mockResolvedValue({ ids });
  const image = rollImageFixture(rollFixture(), candidateFixture('a'));
  mocks.getPage.mockImplementation(async (page: number, size: number) => ({ items: ids.slice(page * size, (page + 1) * size).map(id => ({ ...image, id })) }));
  expect(await loadRollHistory('e')).toHaveLength(240); expect(mocks.getPage).toHaveBeenCalledTimes(3);
  expect(mocks.getBrowseOrder).toHaveBeenCalledWith({ source: 'style-roll:e', sort: 'oldest' });
});
it('历史缺页或缺失候选标记时不能退化为空白待生成', async () => {
  const image = rollImageFixture(rollFixture(), candidateFixture('a'));
  mocks.getBrowseOrder.mockResolvedValue({ ids: [image.id] });
  mocks.getPage.mockResolvedValueOnce({ items: [] });
  await expect(loadRollHistory('e')).rejects.toThrow(/历史已变化/);
  mocks.getPage.mockResolvedValueOnce({ items: [{ ...image, modules: [] }] });
  await expect(loadRollHistory('e')).rejects.toThrow(/回执无效/);
});
it('坏响应不转为空实验，保存失败直接交给页面保留原状态', async () => {
  mocks.get.mockResolvedValue({ experiments: [null] }); await expect(loadRollExperiments()).rejects.toThrow();
  mocks.put.mockRejectedValue(new Error('冲突')); await expect(saveRollExperiment(rollFixture())).rejects.toThrow('冲突');
});

it('普通记录列表只回摘要，选中后按 ID 读取完整内容，保存不丢风格串关联与轮次', async () => {
  const e = rollFixture(); e.candidates = [{ ...candidateFixture('a'), savedChainId: 'kept-chain' }];
  e.rounds = [{ id: 'batch', candidateIds: ['a'], createdAt: 1 }];
  mocks.get.mockResolvedValue({ experiments: [{ id: e.id, name: e.name, revision: e.revision, archived: false, createdAt: e.createdAt, updatedAt: e.updatedAt, rounds: 1, candidates: 1 }] });
  const [summary] = await loadRollExperiments();
  expect(summary).toEqual({ id: e.id, name: e.name, revision: e.revision, archived: false, createdAt: e.createdAt, updatedAt: e.updatedAt, rounds: 1, candidates: 1 });
  mocks.get.mockResolvedValue({ experiment: e });
  expect(await loadRollExperiment(e.id)).toEqual(e);
  expect(mocks.get).toHaveBeenLastCalledWith(`/style-roll/${e.id}`, { cache: 'no-store' });
  mocks.put.mockResolvedValue({ experiment: { ...e, revision: e.revision + 1 } });
  const saved = await saveRollExperiment(e);
  expect(mocks.put).toHaveBeenCalledWith('/style-roll', e);
  expect(saved.candidates).toEqual(e.candidates); expect(saved.rounds).toEqual(e.rounds);
});

it('提取来源与频次快照完整往返，清除当前来源不改旧轮次', async () => {
  const e = rollFixture();
  e.chainArtistSource = { chainIds: ['source-a', 'source-b'], artists: [{ tag: 'alpha', count: 2 }, { tag: 'beta', count: 1 }] };
  e.candidates = [candidateFixture('one')];
  e.rounds = [{ id: 'round', candidateIds: ['one'], createdAt: 1, snapshot: { rules: e.rules, chainArtistSource: structuredClone(e.chainArtistSource) } }];
  mocks.put.mockResolvedValue({ experiment: { ...e, revision: 2 } });
  const saved = await saveRollExperiment(e);
  expect(saved.chainArtistSource).toEqual(e.chainArtistSource);
  expect(mocks.put).toHaveBeenCalledWith('/style-roll', e);
  mocks.get.mockResolvedValue({ experiment: saved });
  expect((await loadRollExperiment(saved.id)).rounds[0].snapshot?.chainArtistSource).toEqual(e.chainArtistSource);
  const cleared = { ...saved, chainArtistSource: undefined };
  mocks.put.mockResolvedValue({ experiment: JSON.parse(JSON.stringify({ ...cleared, revision: 3 })) });
  const updated = await saveRollExperiment(cleared);
  expect(updated.chainArtistSource).toBeUndefined();
  expect(updated.rounds[0].snapshot?.chainArtistSource).toEqual(e.chainArtistSource);
});

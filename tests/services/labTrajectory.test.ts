import { describe, expect, it } from 'vitest';
import type { LocalGenItem } from '../../types';
import type { GenerationJobDescriptor } from '../../worker/generationJobs.mjs';
import { TrajectoryLane } from '../../services/trajectoryLane';
import { readTrajectoryLink, relatedHistoryIds, trajectoryCoverId, trajectoryRow, withTrajectory } from '../../services/labTrajectory';

const base: LocalGenItem = {
  id: 'pic-7', prompt: 'lake', imageUrl: '/seven', createdAt: 12,
  params: { width: 832, height: 1216, sampler: 'k_euler', steps: 28, scale: 5, seed: 567, _local_generation_duration_ms: 1800 },
  trajectory: { groupId: 'lake-group', parentId: 'pic-3' },
};
function draft(changes: Partial<LocalGenItem> = {}): GenerationJobDescriptor {
  return {
    history: { prompt: 'lake', params: { width: 832, height: 1216, sampler: 'k_euler', steps: 28, scale: 5 }, ...changes },
    payload: { model: 'test', action: 'generate', parameters: { n_samples: 1 } }, approvedCost: 0, stream: false, randomSeed: true,
  };
}

describe('实验室创作轨迹', () => {
  it('独立封面按串和图片区分，四模式的第一张都可以接在它下面，不写入真实底图编号', async () => {
    const id = trajectoryCoverId('style', '/cover.png');
    const cover = { ...base, id, trajectory: undefined };
    expect(trajectoryCoverId('style', '/next.png')).not.toBe(id);
    expect(trajectoryCoverId('other', '/cover.png')).not.toBe(id);
    for (const operation of [undefined, 'image-to-image', 'inpaint', 'outpaint'] as const) {
      const job = await withTrajectory(draft(operation ? { edit: { operation } } : {}), cover, 'first', false);
      expect(job.history.trajectory).toEqual({ groupId: 'first', parentId: id });
      expect(job.history.edit?.parentHistoryId).toBeUndefined();
      expect(JSON.stringify(job.payload)).not.toContain(id);
    }
    const job = await withTrajectory(draft({ edit: { operation: 'inpaint', parentHistoryId: 'other-base' } }), cover, 'new', false);
    expect(job.history.trajectory?.parentId).toBe('other-base');
    const rows = [{ id: 'first', parentId: id }, { id: 'next', parentId: 'first' }];
    expect(relatedHistoryIds(rows, id)).toEqual(['first', 'next']);
    expect(relatedHistoryIds([...rows, { id }], 'next')).toEqual(['next', 'first', id]);
    expect(relatedHistoryIds(rows, trajectoryCoverId('style', '/next.png'))).toEqual([]);
  });
  it('相同配方随机种子和耗时不同仍成组，来源只进历史，不能进入请求体', async () => {
    const job = draft();
    const result = await withTrajectory(job, base, 'next', true);
    expect(result.history.trajectory).toEqual({ groupId: 'lake-group', parentId: 'pic-3', assistant: true });
    expect(result.payload).toBe(job.payload);
    expect(result.history.params).toBe(job.history.params);
    expect(job.history.trajectory).toBeUndefined();
  });
  it('修改参数从明确选择的那张图分支，清空草稿后不继承上一张', async () => {
    expect((await withTrajectory(draft({ prompt: 'lake, snow' }), base, 'snow', false)).history.trajectory)
      .toEqual({ groupId: 'snow', parentId: 'pic-7' });
    expect((await withTrajectory(draft(), undefined, 'new', false)).history.trajectory).toEqual({ groupId: 'new' });
  });
  it('改图换底图后只继承实际底图，上传图片不会串到上次选择的历史', async () => {
    const previous = { ...base, edit: { operation: 'inpaint' as const, parentHistoryId: 'source' } };
    const edit = { operation: 'inpaint' as const, parentHistoryId: 'changed' };
    expect((await withTrajectory(draft({ edit }), previous, 'edit', false)).history.trajectory?.parentId).toBe('changed');
    expect((await withTrajectory(draft({ edit: { operation: 'inpaint' } }), previous, 'upload', false)).history.trajectory?.parentId).toBeUndefined();
  });
  it('只沿可见历史、同一批图片和已保存的来源追踪，容错环路与丢失来源', () => {
    const rows = [
      { id: 'old' }, { id: 'a', groupId: 'one', parentId: 'b' }, { id: 'b', parentId: 'a' },
      { id: 'c', groupId: 'one' }, { id: 'd', parentId: 'deleted' }, { id: 'e', parentId: 'deleted' },
    ];
    expect(relatedHistoryIds(rows, 'b').sort()).toEqual(['a', 'b', 'c']);
    expect(relatedHistoryIds(rows, 'deleted')).toEqual([]);
    expect(relatedHistoryIds(rows, 'e')).toEqual(['e']);
    expect(readTrajectoryLink({ groupId: 'ok', parentId: '__chain_cover__', unwanted: 'unused' })).toEqual({ groupId: 'ok' });
  });
});

describe('抽卡实际配方', () => {
  const role = { id: 'one', name: '角色一', prompt: 'blue hair', x: 0.5, y: 0.5 };
  const prior = { ...base, params: { ...base.params, characters: [role] } };
  it('编辑器布局、角色名、锁、停用内容与 Key 变化不会拆组', async () => {
    const job = draft({
      basePrompt: '', subjectPrompt: 'lake', modules: [{ id: 'm', isActive: false, content: 'cloud', name: '天空' }],
      params: { ...base.params, _promptLibraryDirectoryIds: ['id'], _promptSections: { scene: 'lake' },
        seed: 100, characters: [{ ...role, name: '主角', locked: true, id: 'new', x: 0.9 }, { ...role, enabled: false }],
        characterReferences: { enabled: false, slots: [] } },
    });
    expect((await withTrajectory(job, prior, 'next', true)).history.trajectory?.groupId).toBe('lake-group');
    const edit = { operation: 'image-to-image' as const, parentHistoryId: 'source' };
    const next = await withTrajectory(draft({ edit: { ...edit, keyHash: 'changed', estimatedCost: 2 } }),
      { ...base, edit: { ...edit, keyHash: 'old', actualCost: 1 } }, 'next', false);
    expect(next.history.trajectory?.groupId).toBe('lake-group');
  });
  it('新旧预设字段等价、固定档不生效的负面与关闭的参考不另分组', async () => {
    const old = { ...base, params: { ...base.params, qualityToggle: true, ucPreset: 4 } };
    const next = draft({ params: { ...base.params, qualityPresetId: 'standard', ucPresetId: 'none', model: 'nai-diffusion-4-5-full' } });
    expect((await withTrajectory(next, old, 'new', false)).history.trajectory?.groupId).toBe('lake-group');
    const medium = { ...base, params: { ...base.params, model: 'nai-diffusion-5-full-medium' } };
    const changed = draft({ params: { ...medium.params, _promptSections: { scene: 'lake', sectionNegatives: { scene: 'ignored' } } } });
    expect((await withTrajectory(changed, medium, 'new', false)).history.trajectory?.groupId).toBe('lake-group');
  });
  it('改角色、正负词、分栏负面、模型、CFG、尺寸、参考图都接在上一张之后', async () => {
    for (const params of [
      { characters: [{ ...role, prompt: 'pink hair' }] }, { model: 'nai-diffusion-5' }, { scale: 6 }, { width: 1024 },
      { _promptSections: { scene: 'lake', sectionNegatives: { scene: 'fog' } } },
      { characterReferences: { enabled: true, slots: [{ assetId: 'ref', type: 'character' as const, strength: 1, fidelity: 1 }] } },
    ]) {
      const edited = draft({ params: { ...prior.params, ...params } });
      expect((await withTrajectory(edited, prior, 'v2', false)).history.trajectory).toEqual({ groupId: 'v2', parentId: prior.id });
    }
    for (const change of [{ prompt: 'lake, best quality' }, { negativePrompt: 'fog' }]) {
      expect((await withTrajectory(draft(change), base, 'v2', false)).history.trajectory?.parentId).toBe(base.id);
    }
  });
  it('主动新起点仍保留底图，重复生成不恢复编辑来源，改蒙版才分支', async () => {
    const edit = { operation: 'inpaint' as const, parentHistoryId: 'base-image', maskAvailable: true };
    const job = { ...draft({ edit }), editMask: 'mask-one' };
    const first = await withTrajectory(job, null, 'fresh', false);
    const saved = { ...base, ...first.history };
    expect(saved.edit?.parentHistoryId).toBe('base-image');
    expect(trajectoryRow(saved).parentId).toBeUndefined();
    const repeated = await withTrajectory(job, saved, 'other', false);
    expect(repeated.history.trajectory).toMatchObject({ groupId: 'fresh', detached: true });
    const changed = await withTrajectory({ ...job, editMask: 'mask-two' }, saved, 'changed', false);
    expect(changed.history.trajectory).toMatchObject({ groupId: 'changed', parentId: saved.id });
  });
});

describe('实验室的任务归属', () => {
  it('恢复未完成就点生成，等待该草稿的图片后才连线，其他模式互不影响', async () => {
    const lane = new TrajectoryLane();
    let resolve!: (item: LocalGenItem) => void;
    const loaded = lane.restore(new Promise<LocalGenItem>(done => { resolve = done; }));
    const pending = lane.prepare(draft({ prompt: 'tree' }), false);
    const other = new TrajectoryLane();
    expect((await other.prepare(draft(), false)).job.history.trajectory?.parentId).toBeUndefined();
    resolve(base);
    await loaded;
    expect((await pending).job.history.trajectory?.parentId).toBe(base.id);
  });
  it('未出图的同配方抢先归组，前序明确标记，迟到结果无法覆盖较新起点', async () => {
    const lane = new TrajectoryLane(base);
    const one = await lane.prepare(draft({ prompt: 'morning' }), false);
    one.track('first');
    const two = await lane.prepare(draft({ prompt: 'morning' }), true);
    two.track('second');
    expect(two.job.history.trajectory?.groupId).toBe(one.job.history.trajectory?.groupId);
    expect(two.job.trajectoryQueue?.prior).toEqual([{ token: 'first', same: true }]);
    const three = await lane.prepare(draft({ prompt: 'sunset' }), false);
    expect(three.job.trajectoryQueue?.prior).toEqual([{ token: 'second', same: false }, { token: 'first', same: false }]);
    three.track('third');
    expect(lane.record('third', { ...base, id: '3' })).toBe(true);
    expect(lane.record('first', { ...base, id: '1' })).toBe(false);
    expect(lane.record('third', { ...base, id: '4' })).toBe(true);
    expect(lane.origin?.id).toBe('4');
    const chosen = new TrajectoryLane(base);
    expect(chosen.record('third', { ...base, id: 'old' })).toBe(false);
    expect(chosen.origin).toBe(base);
    lane.finish('third');
    expect(lane.record('third', { ...base, id: 'late' })).toBe(false);
  });
});

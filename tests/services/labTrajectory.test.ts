import { describe, expect, it } from 'vitest';
import type { LocalGenItem } from '../../types';
import type { GenerationJobDescriptor } from '../../worker/generationJobs.mjs';
import { readTrajectoryLink, relatedHistoryIds, withTrajectory } from '../../services/labTrajectory';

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

import { describe, expect, it } from 'vitest';
import type { LocalGenItem } from '../../types';
import { CARD_HEIGHT, layoutTrajectory, zoomAt } from '../../services/trajectoryGraph';
import { trajectorySummary } from '../../services/trajectorySummary';
import { diffTags, trajectoryDiff } from '../../services/trajectoryDiff';

function picture(id: string, groupId: string, parentId?: string): LocalGenItem {
  return { id, createdAt: Number(id), trajectory: { groupId, parentId }, prompt: 'lake', imageUrl: '/img/' + id,
    params: { width: 512, height: 512, scale: 6, seed: Number(id), steps: 24, sampler: 'test' } };
}

describe('轨迹排布与比较', () => {
  it('同组可精确追溯到一张，分支不相交，折叠保持原版本编号', () => {
    const history = [picture('3', 'b', '1'), picture('2', 'a'), picture('1', 'a'), picture('4', 'c', '2'), picture('5', 'd', '4')];
    const layout = layoutTrajectory(history, new Set());
    expect(layout.visible).toHaveLength(4);
    expect(layout.byImage.get('4')!.parent?.items.map(item => item.id)).toEqual(['1', '2']);
    expect(layout.byImage.get('4')!.y - layout.byImage.get('3')!.y).toBeGreaterThan(CARD_HEIGHT);
    const folded = layoutTrajectory(history, new Set(['group:c']));
    expect(folded.visible).toHaveLength(3);
    expect(folded.byImage.get('5')!.version).toBe(4);
    expect(folded.byImage.get('4')!.hiddenCount).toBe(1);
  });
  it('缺失父图、自指和相互引用可以显示，旧图不按时间或同词归并', () => {
    const a = picture('1', 'a', '2'), b = picture('2', 'b', '1'), c = picture('3', 'c', '3');
    const result = layoutTrajectory([a, b, c, { ...a, id: 'old', trajectory: undefined }, { ...a, id: 'old2', trajectory: undefined }], new Set());
    expect(result.visible).toHaveLength(5);
  });
  it('围绕指针缩放，指向的画面坐标不动', () => {
    const next = zoomAt({ x: 100, y: 200, scale: 1 }, { x: 250, y: 340 }, 2);
    expect(next).toEqual({ x: -50, y: 60, scale: 2 });
  });
  it('重复 Tag 优先匹配相同权重，兼容花括号与负权重', () => {
    expect(diffTags('artist:a, 1.1::artist:a::, {{sky}}, fog', '1.1::artist:a::, 1.4::artist:a::, sky, -2::mist::')).toEqual([
      { label: 'artist:a', before: '1', after: '1.4' }, { label: 'sky', before: '1.1025', after: '1' },
      { label: 'mist', before: '', after: '-2' }, { label: 'fog', before: '1', after: '' },
    ]);
  });
  it('结构化画风、角色坐标、种子和参考均可比较，不输出内部摘要、图像及本机字段', () => {
    const left = picture('1', 'a'), right = picture('2', 'b');
    left.basePrompt = left.prompt;
    right.basePrompt = right.prompt = '1.2::lake::';
    left.params.characters = [{ id: 'a', name: '小白', prompt: 'cat', x: 0.5, y: 0.5 }];
    right.params.characters = [{ ...left.params.characters[0], x: 0.3 }];
    left.params._local_generation_duration_ms = 678912;
    left.params.vibes = { slots: [], normalizeStrengths: true, enabled: true, embedded: { model: 'x', encodings: ['private-test'], strengths: [0.5] } };
    const rows = trajectoryDiff(left, right);
    expect(rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ section: '画风', label: 'lake', after: '1.2' }),
      expect.objectContaining({ label: 'X', before: '0.5', after: '0.3' }),
      expect.objectContaining({ label: 'Seed', before: '1', after: '2' }),
      expect.objectContaining({ label: '内嵌氛围参考', kind: 'removed' }),
    ]));
    expect(JSON.stringify(trajectoryDiff(left, right, true))).not.toMatch(/private-test|678912/);
  });
});

describe('节点摘要依据实际创作变化', () => {
  const summary = (left: LocalGenItem, right: LocalGenItem) =>
    trajectorySummary(layoutTrajectory([left, right], new Set()).byImage.get(right.id)!);

  it('正面加质量词和删词按数量展示，调权不算成两个词', () => {
    const left = picture('1', 'a'), right = picture('2', 'b', '1');
    left.basePrompt = left.prompt = 'artist:a, tree, lake';
    right.basePrompt = right.prompt = left.prompt + ', best quality, detailed, highres';
    expect(summary(left, right)).toMatchObject({ label: '+3 个词', more: 0, kind: 'prompt' });
    right.basePrompt = right.prompt = 'artist:a, tree, sea';
    expect(summary(left, right)).toMatchObject({ label: '替换 1 个词', more: 0 });
    right.basePrompt = right.prompt = 'artist:a';
    expect(summary(left, right)).toMatchObject({ label: '−2 个词', more: 0 });
    right.basePrompt = right.prompt = '1.3::artist:a::, tree, lake';
    expect(summary(left, right)).toMatchObject({ label: '画师权重', more: 0 });
    right.basePrompt = right.prompt = left.prompt;
    right.negativePrompt = 'mist, fog';
    expect(summary(left, right)).toMatchObject({ label: '+2 个负面词', more: 0 });
    left.negativePrompt = 'mist, smoke';
    expect(summary(left, right)).toMatchObject({ label: '替换 1 个负面词', more: 0 });
  });
  it('角色用生效词比较，不显示内部信息，多项变化折叠计数', () => {
    const left = picture('1', 'a'), right = picture('2', 'b', '1');
    const role = { id: 'private-id', name: 'private-name', x: 0.5, y: 0.5, prompt: 'private-prompt' };
    right.params.characters = [role];
    expect(summary(left, right).label).toBe('角色 +1');
    left.params.characters = [{ ...role, prompt: 'different' }];
    right.params.scale = 7;
    right.params.steps = 32;
    expect(summary(left, right)).toEqual({
      kind: 'character', label: '调整角色', more: 2, detail: '调整角色 · CFG 6 → 7 · 24 → 32 步',
    });
    left.params.characters = [{ ...role, locked: true, id: 'another' }];
    expect(summary(left, right)).toMatchObject({ label: 'CFG 6 → 7', more: 1 });
    right.params.scale = 6;
    expect(summary(left, right)).toMatchObject({ label: '24 → 32 步', more: 0 });
  });
  it('同组父图按来源编号取用，改模型、蒙版、参考图都能明确区分', () => {
    const first = picture('1', 'a'), second = picture('2', 'a'), right = picture('3', 'b', '2');
    first.params.steps = 30;
    second.params.model = 'nai-diffusion-4-5-full';
    right.params.model = 'nai-diffusion-5-full';
    expect(trajectorySummary(layoutTrajectory([first, second, right], new Set()).byImage.get('3')!))
      .toMatchObject({ label: 'V4.5 → V5', more: 0 });
    right.params.model = second.params.model;
    right.edit = { operation: 'inpaint', parentHistoryId: '1' };
    expect(summary(second, right).label).toBe('局部重绘');
    second.edit = { ...right.edit };
    right.trajectory!.maskMark = 'b'.repeat(32);
    second.trajectory!.maskMark = 'a'.repeat(32);
    expect(summary(second, right).label).toBe('修改蒙版');
    right.trajectory!.maskMark = second.trajectory!.maskMark;
    right.params.characterReferences = { enabled: true, slots: [{ assetId: 'private-asset', strength: 0.9, type: 'character', fidelity: 1 }] };
    expect(summary(second, right).detail).toBe('精准参考');
    right.trajectory!.detached = true;
    expect(summary(second, right).label).toBe('已断开');
  });
});

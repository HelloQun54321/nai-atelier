import { describe, expect, it } from 'vitest';
import type { LocalGenItem } from '../../types';
import { CARD_HEIGHT, layoutTrajectory, zoomAt } from '../../services/trajectoryGraph';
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

import { describe, expect, it } from 'vitest';
import { aspectFrameBox, buildHeatScale, filterDistinctiveTags, formatCharacterLabel, summarizeRhythm } from '../../services/footprintInsights';
import type { PromptChain } from '../../types';

describe('footprintInsights', () => {
  it('动态分位色阶在高产分布下能清晰拉开 5 个活跃档位与峰值日', () => {
    const counts = [0, 0, 10, 15, 22, 30, 45, 60, 75, 90, 110, 140, 200, 320];
    const scale = buildHeatScale(counts);
    expect(scale.levelFor(0)).toBe(0);
    expect(scale.levelFor(10)).toBe(1);
    expect(scale.levelFor(45)).toBeGreaterThanOrEqual(2);
    expect(scale.levelFor(110)).toBeGreaterThanOrEqual(3);
    expect(scale.levelFor(320)).toBe(5);
    expect(scale.isPeak(320)).toBe(true);
    expect(scale.isPeak(15)).toBe(false);
  });

  it('过滤画质起手式与年份词，保留真正体现审美的题材标签', () => {
    const result = filterDistinctiveTags([
      { name: 'masterpiece', images: 8000 },
      { name: 'best quality', images: 7800 },
      { name: 'very aesthetic', images: 7200 },
      { name: 'year 2025', images: 6000 },
      { name: 'cinematic lighting', images: 1400 },
      { name: 'gothic', images: 800 },
      { name: '1girl', images: 7900 },
    ]);
    expect(result.boilerplateCount).toBe(5);
    expect(result.distinctive.map(item => item.name)).toEqual(['cinematic lighting', 'gothic']);
  });

  it('优先使用角色库命名，其次提炼作品括号角色名与外观特征词', () => {
    const chains = [{
      id: 'c-1',
      userId: 'u',
      type: 'character',
      name: '白毛剑士',
      description: '',
      tags: [],
      basePrompt: 'girl, silver hair, amber eyes, knight armor',
      negativePrompt: '',
      modules: [],
      params: { model: 'nai-diffusion-5-full', width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral' },
      createdAt: 1,
      updatedAt: 1,
    }] as PromptChain[];

    expect(formatCharacterLabel('girl, silver hair, amber eyes, knight armor, standing', chains)).toMatchObject({
      title: '白毛剑士',
    });

    expect(formatCharacterLabel('girl, 2b (nier:automata), no blindfold, blue eyes, white hair')).toEqual({
      title: '2B',
      subtitle: 'Nier: Automata · no blindfold · blue eyes',
    });

    expect(formatCharacterLabel('mature female, slender, red eyes, black lace dress, moonlit balcony')).toEqual({
      title: 'red eyes · black lace dress',
      subtitle: 'moonlit balcony',
    });
  });

  it('准确识别 7×24 创作生物钟类型与峰值时段', () => {
    const weekdayHours = Array.from({ length: 168 }, () => 0);
    // 周六（索引 5）23:00 放 80 张，周日 00:00 放 40 张
    weekdayHours[5 * 24 + 23] = 80;
    weekdayHours[6 * 24 + 0] = 40;
    const summary = summarizeRhythm({ weekdayHours, peakWeekday: 5, peakHour: 23, peakCount: 80 });
    expect(summary).toMatchObject({
      archetypeKey: '深夜灵感型',
      peakWeekday: 5,
      peakHour: 23,
      peakCount: 80,
      maxCell: 80,
    });
  });

  it('按真实画幅比例输出竖幅、横幅与方图剪影尺寸', () => {
    const portrait = aspectFrameBox(832, 1216, 40);
    expect(portrait.label).toBe('竖幅');
    expect(portrait.h).toBe(40);
    expect(portrait.w).toBeLessThan(portrait.h);

    const landscape = aspectFrameBox(1216, 832, 40);
    expect(landscape.label).toBe('横幅');
    expect(landscape.w).toBe(40);
    expect(landscape.h).toBeLessThan(landscape.w);

    const square = aspectFrameBox(1024, 1024, 40);
    expect(square.label).toBe('方图');
    expect(square.w).toBe(square.h);
  });
});

import { describe, expect, it } from 'vitest';
import { randomUnbiasedIndex, shuffleItemsUnbiased } from '../../services/randomShuffle';

describe('无偏随机洗牌', () => {
  it('拒绝采样会跳过高位余数区间的样本以消除取模偏差', () => {
    // bound = 3 时 2^32 % 3 === 1，有效上限为 0xffffffff，恰好会拒绝 0xffffffff。
    const samples = [0xffffffff, 0xffffffff, 5];
    let cursor = 0;
    const result = randomUnbiasedIndex(3, buffer => {
      buffer[0] = samples[cursor++];
    });
    expect(result).toBe(2);
    expect(cursor).toBe(3);
  });

  it('洗牌保留全部元素、不修改原数组且支持空与单元素边界', () => {
    const source = Array.from({ length: 40 }, (_, index) => `chain-${index}`);
    const snapshot = [...source];
    const shuffled = shuffleItemsUnbiased(source);

    expect(source).toEqual(snapshot);
    expect(shuffled).toHaveLength(source.length);
    expect([...new Set(shuffled)].sort()).toEqual([...source].sort());
    expect(shuffleItemsUnbiased([])).toEqual([]);
    expect(shuffleItemsUnbiased(['only'])).toEqual(['only']);
  });

  it('大样本下各元素落入每个位置的频次均匀无明显偏置', () => {
    const items = ['a', 'b', 'c', 'd'];
    const trials = 4000;
    const counts = Array.from({ length: items.length }, () => new Map<string, number>());

    for (let run = 0; run < trials; run++) {
      const shuffled = shuffleItemsUnbiased(items);
      shuffled.forEach((item, pos) => {
        counts[pos].set(item, (counts[pos].get(item) || 0) + 1);
      });
    }

    // 期望频次 1000，宽松 4σ 区间外不会因随机波动误报，足以捕获明显偏置算法。
    for (const positionMap of counts) {
      for (const item of items) {
        const hit = positionMap.get(item) || 0;
        expect(hit).toBeGreaterThan(800);
        expect(hit).toBeLessThan(1200);
      }
    }
  });
});

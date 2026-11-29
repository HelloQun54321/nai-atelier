/**
 * 生成 `[0, bound)` 区间内的无偏随机整数。
 * 优先使用 Web Crypto（操作系统 CSPRNG）配合拒绝采样，消除取模偏差；
 * 仅在缺少 `crypto.getRandomValues` 的运行环境下回退到 `Math.random`。
 */
export const randomUnbiasedIndex = (
  bound: number,
  fillUint32?: (buffer: Uint32Array) => void,
): number => {
  if (!Number.isSafeInteger(bound) || bound <= 1) return 0;
  const uint32Max = 0x100000000;
  const fill = fillUint32
    || (typeof globalThis.crypto?.getRandomValues === 'function'
      ? (buffer: Uint32Array) => { globalThis.crypto.getRandomValues(buffer); }
      : null);
  if (!fill || bound > uint32Max) return Math.floor(Math.random() * bound);

  const limit = uint32Max - (uint32Max % bound);
  const sample = new Uint32Array(1);
  while (true) {
    fill(sample);
    const value = sample[0];
    if (value < limit) return value % bound;
  }
};

/**
 * 标准 Fisher–Yates 洗牌：不修改原数组，每一步交换独立采样，
 * 覆盖全部 `N!` 种排列且不存在位置偏置或取模偏置。
 */
export const shuffleItemsUnbiased = <T>(
  items: readonly T[],
  fillUint32?: (buffer: Uint32Array) => void,
): T[] => {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const target = randomUnbiasedIndex(index + 1, fillUint32);
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
};

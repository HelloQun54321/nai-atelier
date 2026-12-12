// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearCachedImageRatios,
  getCachedImageRatio,
  readCachedImageRatios,
  setCachedImageRatio,
} from '../../services/imageRatioCache';

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  clearCachedImageRatios();
});

afterEach(() => {
  vi.useRealTimers();
  clearCachedImageRatios();
  localStorage.clear();
});

describe('imageRatioCache', () => {
  it('按防抖批量落盘并在重新读取或按命名空间恢复时返回精确比例', () => {
    expect(setCachedImageRatio('chain:a', 832, 1216)).toBeCloseTo(832 / 1216, 4);
    expect(setCachedImageRatio('history:b', 1200, 800)).toBe(1.5);
    expect(setCachedImageRatio('chain:bad', 0, 100)).toBeUndefined();
    expect(getCachedImageRatio('chain:a')).toBeCloseTo(832 / 1216, 4);
    expect(readCachedImageRatios('chain')).toEqual({ a: Math.round((832 / 1216) * 10000) / 10000 });
    expect(localStorage.getItem('nai_image_ratio_cache_v1')).toBeNull();
    vi.advanceTimersByTime(1600);
    expect(localStorage.getItem('nai_image_ratio_cache_v1')).toContain('chain:a');
    expect(localStorage.getItem('nai_image_ratio_cache_v1')).toContain('history:b');
  });

  it('localStorage.clear() 后自动清掉进程内旧缓存，避免跨会话或测试串台', () => {
    setCachedImageRatio('history:x', 1600, 900);
    expect(getCachedImageRatio('history:x')).toBeCloseTo(1600 / 900, 4);
    localStorage.clear();
    expect(getCachedImageRatio('history:x')).toBeUndefined();
    expect(readCachedImageRatios('history')).toEqual({});
  });
});

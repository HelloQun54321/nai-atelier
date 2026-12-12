// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CreationFootprint } from '../../components/CreationFootprint';
import type { UsageStats } from '../../services/usageStats';

const mocks = vi.hoisted(() => ({
  getStats: vi.fn(),
  getDayPreview: vi.fn(),
}));

vi.mock('../../services/usageStats', async original => ({
  ...await original<typeof import('../../services/usageStats')>(),
  getUsageStats: mocks.getStats,
  getUsageDayPreview: mocks.getDayPreview,
}));

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const today = new Date();
const todayKey = dayKey(today);
const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
const yesterdayKey = dayKey(yesterday);
const now = Date.now();

const stats = (overrides: Partial<UsageStats> = {}): UsageStats => ({
  totals: { images: 120, activeDays: 12, favoriteImages: 8, firstAt: now - 30 * 86400000, lastAt: now, currentStreak: 3 },
  daily: [{ date: todayKey, images: 4 }, { date: yesterdayKey, images: 2 }],
  dailyCovers: { [todayKey]: '/api/local-history/img-1/image' },
  dailyFavorites: { [todayKey]: 1 },
  highlights: [
    { id: 'img-1', imageUrl: '/api/local-history/img-1/image', createdAt: today.getTime(), isFavorite: true, chainName: '厚涂冷色' },
    { id: 'img-2', imageUrl: '/api/local-history/img-2/image', createdAt: yesterday.getTime(), isFavorite: false, chainName: '赛璐璐' },
  ],
  covers: {
    chains: { 'chain-a': '/api/local-history/img-1/image' },
    artists: { alpha_artist: '/api/local-history/img-2/image' },
    characters: {},
  },
  chains: [{ id: 'chain-a', name: '厚涂冷色', images: 80, lastAt: now }],
  artists: [{ name: 'alpha_artist', images: 60, lastAt: now }],
  characters: [{ id: 'character-a', name: '1girl, 2b, blue eyes', images: 20, lastAt: now }],
  tags: [{ name: 'masterpiece', images: 118 }],
  characterUsage: { images: 30, slots: 45 },
  vibeUsage: { images: 12, slots: 18 },
  referenceUsage: { images: 8, slots: 10 },
  models: [{ model: 'nai-diffusion-5-full', images: 120 }],
  sizes: [{ width: 832, height: 1216, images: 120 }],
  steps: [{ steps: 28, images: 120 }],
  operations: [{ operation: 'text-to-image', images: 120 }],
  uniqueChains: 1,
  uniqueArtists: 1,
  uniqueCharacters: 1,
  artistScan: { scanned: 120, truncated: false },
  generatedAt: now,
  ...overrides,
});

const setup = (overrides: Partial<UsageStats> = {}) => {
  const onBack = vi.fn();
  const onOpenHistory = vi.fn();
  mocks.getStats.mockResolvedValue(stats(overrides));
  const view = render(<CreationFootprint active chains={[]} onBack={onBack} onOpenHistory={onOpenHistory} />);
  return { ...view, onBack, onOpenHistory };
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  mocks.getDayPreview.mockResolvedValue({
    items: [
      { id: 'img-1', imageUrl: '/api/local-history/img-1/image', isFavorite: true, createdAt: now, chainName: '厚涂冷色', model: 'nai-diffusion-5-full', width: 832, height: 1216 },
    ],
    total: 4,
    favoriteCount: 1,
    topChainName: '厚涂冷色',
  });
});
afterEach(cleanup);

it('精炼展示热力图、精选、常用画师与风格串，支持返回历史与侧栏回跳', async () => {
  const { onBack, onOpenHistory } = setup();

  expect(await screen.findByText('120')).toBeTruthy();
  expect(screen.getByRole('grid', { name: '创作活动热力图' })).toBeTruthy();
  expect(screen.getByRole('region', { name: '精选' })).toBeTruthy();
  expect(screen.getByRole('region', { name: '常用画师' })).toBeTruthy();
  expect(screen.getByRole('region', { name: '常用风格串' })).toBeTruthy();

  // 已精简砍掉的冗余模块不再出现在足迹页
  expect(screen.queryByText('创作资产')).toBeNull();
  expect(screen.queryByText('常用标签')).toBeNull();
  expect(screen.queryByText('角色使用排行')).toBeNull();
  expect(screen.queryByText('Key 使用量')).toBeNull();

  // 顶栏返回历史
  fireEvent.click(screen.getByRole('button', { name: '返回历史' }));
  expect(onBack).toHaveBeenCalledOnce();

  // 画师与风格串点击落到真实历史筛选
  fireEvent.click(screen.getByRole('button', { name: /alpha_artist/ }));
  expect(onOpenHistory).toHaveBeenLastCalledWith({ search: 'artist:alpha_artist', sort: 'newest' });

  fireEvent.click(screen.getByRole('button', { name: /厚涂冷色\s*80 张/ }));
  expect(onOpenHistory).toHaveBeenLastCalledWith({ search: '厚涂冷色', sort: 'newest' });

  // 点击热力图某天 → 打开右侧共用 DetailSidePanel → 一键跳回当天历史
  const cell = screen.getByRole('gridcell', { name: `${todayKey} · 4 张` });
  fireEvent.click(cell);
  const jumpButton = await screen.findByRole('button', { name: '查看历史' });
  expect(mocks.getDayPreview).toHaveBeenCalledOnce();
  fireEvent.click(jumpButton);
  expect(onOpenHistory).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'newest' }));
  const lastQuery = onOpenHistory.mock.calls.at(-1)![0];
  expect(lastQuery.from).toBeLessThanOrEqual(now);
  expect(lastQuery.to).toBeGreaterThanOrEqual(lastQuery.from);
});

it('点击精选作品定位到对应日期并展开当日详情侧栏', async () => {
  setup();
  await screen.findByText('120');

  const highlightBtn = screen.getByRole('button', { name: /赛璐璐/ });
  fireEvent.click(highlightBtn);

  await waitFor(() => expect(mocks.getDayPreview).toHaveBeenCalled());
  expect(await screen.findByRole('button', { name: '查看历史' })).toBeTruthy();
});

it('切换周、月、年周期向后端请求对应时间范围', async () => {
  setup();
  await screen.findByText('120');
  expect(mocks.getStats).toHaveBeenLastCalledWith('365', expect.any(AbortSignal), undefined, String(today.getFullYear()), undefined);

  fireEvent.click(screen.getByRole('button', { name: '月' }));
  const currentMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('month', expect.any(AbortSignal), currentMonth, undefined, undefined));

  fireEvent.click(screen.getByRole('button', { name: '周' }));
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('7', expect.any(AbortSignal), undefined, undefined, expect.objectContaining({ start: expect.any(Number), end: expect.any(Number) })));
});

it('无创作记录时展示干净空状态，离开页面时取消未完成请求并在返回时刷新', async () => {
  const onBack = vi.fn();
  const onOpenHistory = vi.fn();
  mocks.getStats.mockResolvedValueOnce(stats({
    totals: { images: 0, activeDays: 0, favoriteImages: 0, firstAt: null, lastAt: null, currentStreak: 0 },
    daily: [],
    highlights: [],
    artists: [],
    chains: [],
  }));
  const { rerender } = render(<CreationFootprint active chains={[]} onBack={onBack} onOpenHistory={onOpenHistory} />);
  expect(await screen.findByText('暂无创作记录')).toBeTruthy();

  let capturedSignal: AbortSignal | undefined;
  mocks.getStats.mockImplementationOnce((_r, signal) => {
    capturedSignal = signal;
    return new Promise(() => {});
  });
  rerender(<CreationFootprint active={false} chains={[]} onBack={onBack} onOpenHistory={onOpenHistory} />);
  rerender(<CreationFootprint active chains={[]} onBack={onBack} onOpenHistory={onOpenHistory} />);
  await waitFor(() => expect(capturedSignal).toBeDefined());
  rerender(<CreationFootprint active={false} chains={[]} onBack={onBack} onOpenHistory={onOpenHistory} />);
  expect(capturedSignal?.aborted).toBe(true);
});

it('加载失败时展示错误提示并支持重试', async () => {
  const onBack = vi.fn();
  const onOpenHistory = vi.fn();
  mocks.getStats.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(stats());
  render(<CreationFootprint active chains={[]} onBack={onBack} onOpenHistory={onOpenHistory} />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(await screen.findByText('120')).toBeTruthy();
});

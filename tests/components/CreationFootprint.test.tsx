// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CreationFootprint } from '../../components/CreationFootprint';
import type { UsageAssets, UsageStats } from '../../services/usageStats';

const mocks = vi.hoisted(() => ({
  getStats: vi.fn(),
  getDayPreview: vi.fn(),
  getEvents: vi.fn(),
  getAssets: vi.fn(),
  getSessions: vi.fn(),
  ensureCollection: vi.fn(),
  collectionRevision: 0,
  collectionListeners: new Set<() => void>(),
  collection: [] as { sourceType: string; sourceId: string; archived?: boolean; boardId?: string; boardIds?: string[] }[],
}));

vi.mock('../../services/usageStats', async original => ({
  ...await original<typeof import('../../services/usageStats')>(),
  getUsageStats: mocks.getStats,
  getUsageAssets: mocks.getAssets,
  getUsageDayPreview: mocks.getDayPreview,
}));
vi.mock('../../services/collectionFavorites', () => ({
  ensureCollection: mocks.ensureCollection,
  collectionSnapshot: () => mocks.collection,
  subscribeCollection: (listener: () => void) => { mocks.collectionListeners.add(listener); return () => mocks.collectionListeners.delete(listener); },
  collectionRevision: () => mocks.collectionRevision,
}));
vi.mock('../../services/anlasBudget', () => ({ getActiveKeyHash: async () => '' }));
vi.mock('../../services/naiUsage', () => ({ useNovelaiUsage: () => ({ info: null }) }));
vi.mock('../../services/promptAgent', () => ({ promptAgentService: { listSessions: mocks.getSessions } }));
vi.mock('../../services/usageEvents', () => ({ getUsageEventStats: mocks.getEvents }));

const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const today = new Date();
const todayKey = dayKey(today);
const yesterdayKey = dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));
const weekStart = (time: number) => {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date.getTime();
};
const previousMonth = (() => {
  const date = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
})();
const now = Date.now();

const stats = (overrides: Partial<UsageStats> = {}): UsageStats => ({
  totals: { images: 120, activeDays: 12, favoriteImages: 8, firstAt: now - 30 * 86400000, lastAt: now, currentStreak: 3 },
  daily: [{ date: todayKey, images: 4 }, { date: yesterdayKey, images: 2 }],
  chains: [{ id: 'chain-a', name: '厚涂冷色', images: 80, lastAt: now }],
  artists: [{ name: 'alpha_artist', images: 60, lastAt: now }],
  characters: [{ id: 'character-a', name: '角色甲', images: 20, lastAt: now }],
  tags: [{ name: '1girl', images: 100 }, { name: 'solo', images: 90 }],
  characterUsage: { images: 30, slots: 45 },
  vibeUsage: { images: 12, slots: 18 },
  referenceUsage: { images: 8, slots: 10 },
  models: [{ model: 'nai-diffusion-4-5-full', images: 100 }],
  sizes: [{ width: 832, height: 1216, images: 90 }],
  steps: [{ steps: 28, images: 70 }],
  operations: [{ operation: 'text-to-image', images: 100 }, { operation: 'inpaint', images: 20 }],
  uniqueChains: 2,
  uniqueArtists: 5,
  uniqueCharacters: 3,
  artistScan: { scanned: 120, truncated: false },
  generatedAt: now,
  ...overrides,
});

const setup = (overrides: Partial<UsageStats> = {}) => {
  const onOpenHistory = vi.fn(), onOpenCollection = vi.fn(), onOpenLab = vi.fn(), onOpenRoll = vi.fn();
  mocks.getStats.mockResolvedValue(stats(overrides));
  const view = render(<CreationFootprint active chains={[]} onOpenHistory={onOpenHistory} onOpenCollection={onOpenCollection} onOpenLab={onOpenLab} onOpenRoll={onOpenRoll} />);
  return { ...view, onOpenHistory, onOpenCollection, onOpenLab, onOpenRoll };
};

beforeEach(() => {
  localStorage.clear(); vi.clearAllMocks(); mocks.collection = []; mocks.collectionRevision = 0; mocks.collectionListeners.clear();
  mocks.getDayPreview.mockResolvedValue({ items: [], total: 4, favoriteCount: 1, topChainName: '厚涂冷色' });
  mocks.getEvents.mockResolvedValue({ totals: [], daily: [], keys: [], generatedAt: 0 });
  mocks.getAssets.mockResolvedValue({ roll: [], vibes: [], vibeGroups: [] });
  mocks.getSessions.mockResolvedValue([]);
  mocks.ensureCollection.mockResolvedValue(undefined);
});
afterEach(cleanup);

it('显示年鉴概览、活体热力图、三视角切换，并落到真实历史筛选', async () => {
  const { onOpenHistory } = setup({
    tags: [
      { name: 'masterpiece', images: 118 },
      { name: '1girl', images: 100 },
      { name: 'cinematic lighting', images: 42 },
    ],
    rhythm: {
      weekdayHours: Array.from({ length: 168 }, (_, index) => (index === 5 * 24 + 23 ? 12 : 0)),
      peakWeekday: 5,
      peakHour: 23,
      peakCount: 12,
    },
  });
  expect(await screen.findByText('作品总数')).toBeTruthy();
  expect(screen.getByText('120')).toBeTruthy();
  expect(screen.getByRole('grid', { name: '创作活动热力图' })).toBeTruthy();
  expect(screen.getAllByRole('gridcell').length).toBeGreaterThanOrEqual(365);
  expect(screen.getByText('风格串使用排行')).toBeTruthy();
  expect(screen.getByText('画师使用排行')).toBeTruthy();
  expect(screen.getByText('角色使用排行')).toBeTruthy();
  expect(screen.getByText('创作指纹')).toBeTruthy();
  // 默认过滤画质起手词，只显示真实题材标签，点开关可展开全部
  expect(screen.getByText('cinematic lighting')).toBeTruthy();
  expect(screen.queryByText('masterpiece')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /查看全部/ }));
  expect(screen.getByText('masterpiece')).toBeTruthy();

  fireEvent.click(screen.getAllByRole('button', { name: /厚涂冷色/ }).at(-1)!);
  expect(onOpenHistory).toHaveBeenLastCalledWith({ search: '厚涂冷色', sort: 'newest' });
  fireEvent.click(screen.getAllByRole('button', { name: /alpha_artist/ }).at(-1)!);
  expect(onOpenHistory).toHaveBeenLastCalledWith({ search: 'artist:alpha_artist', sort: 'newest' });

  // 单击活跃格子就地展开当日画卷，再点击直达当日历史
  const cell = screen.getByRole('gridcell', { name: `${todayKey} · 4 张` });
  fireEvent.click(cell);
  const jumpButton = await screen.findByRole('button', { name: /查看当日全部历史/ });
  expect(mocks.getDayPreview).toHaveBeenCalled();
  fireEvent.click(jumpButton);
  expect(onOpenHistory).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'newest' }));
  expect(onOpenHistory.mock.calls.at(-1)![0].from).toBeLessThanOrEqual(now);

  // 切换到作息节律热力图
  fireEvent.click(screen.getByRole('button', { name: /作息/ }));
  expect(screen.getByRole('grid', { name: '创作作息节律热力图' })).toBeTruthy();

  // 切换到用量与账单 / 创作仓库视角
  fireEvent.click(screen.getByRole('tab', { name: /用量与账单/ }));
  expect(screen.getByText('Key 使用量')).toBeTruthy();
  expect(screen.getByText('生成结果')).toBeTruthy();

  fireEvent.click(screen.getByRole('tab', { name: /创作仓库/ }));
  expect(screen.getByText('创作资产')).toBeTruthy();
  expect(screen.getByText('创作助手')).toBeTruthy();
});

it('周视图使用下拉选择，只列到本周', async () => {
  localStorage.setItem('nai_footprint_granularity_v2', 'week');
  setup();
  expect(await screen.findByText('作品总数')).toBeTruthy();
  expect(screen.getAllByRole('gridcell')).toHaveLength(7);
  const select = screen.getByLabelText('选择周') as HTMLSelectElement;
  const currentWeek = weekStart(now);
  expect(Number(select.value)).toBe(currentWeek);
  const options = [...select.options].map(option => Number(option.value));
  expect(Math.max(...options)).toBe(currentWeek);
  const previousWeek = currentWeek - 7 * 86400000;
  fireEvent.change(select, { target: { value: String(previousWeek) } });
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('7', expect.any(AbortSignal), expect.any(String), undefined, expect.objectContaining({ start: previousWeek, end: previousWeek + 7 * 86400000 - 1 })));
  fireEvent.click(screen.getByRole('button', { name: '月' }));
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('month', expect.any(AbortSignal), expect.any(String), undefined, undefined));
  expect(localStorage.getItem('nai_footprint_granularity_v2')).toBe('month');
});

it('可以按月下拉切换，统计与热力图切换到该月', async () => {
  setup();
  await screen.findByText('作品总数');
  fireEvent.click(screen.getByRole('button', { name: '月' }));
  const select = screen.getByLabelText('选择月份') as HTMLSelectElement;
  fireEvent.change(select, { target: { value: previousMonth } });
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('month', expect.any(AbortSignal), previousMonth, undefined, undefined));
  expect(localStorage.getItem('nai_footprint_month')).toBe(previousMonth);
  expect(screen.getAllByRole('gridcell')).toHaveLength(new Date(today.getFullYear(), today.getMonth(), 0).getDate());
});

it('年模式下拉选择年份，全部年份回到全历史', async () => {
  setup();
  await screen.findByText('作品总数');
  fireEvent.click(screen.getByRole('button', { name: '年' }));
  const select = await screen.findByLabelText('选择年份') as HTMLSelectElement;
  const year = String(new Date().getFullYear());
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('all', expect.any(AbortSignal), expect.any(String), year, undefined));
  expect(select.value).toBe(year);
  fireEvent.change(select, { target: { value: '' } });
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('all', expect.any(AbortSignal), expect.any(String), undefined, undefined));
  fireEvent.change(select, { target: { value: year } });
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('all', expect.any(AbortSignal), expect.any(String), year, undefined));
  expect(localStorage.getItem('nai_footprint_year')).toBe(year);
});

it('总数与收藏来自本地统计与收藏快照，不把收藏当成生成量', async () => {
  mocks.collection = [
    { sourceType: 'chain', sourceId: 'chain-a' },
    { sourceType: 'artist', sourceId: 'alpha_artist' },
    { sourceType: 'history', sourceId: 'one' },
    { sourceType: 'history', sourceId: 'two', archived: true },
  ];
  setup();
  await screen.findByText('作品总数');
  expect(screen.getByText('120')).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: /创作仓库/ }));
  expect(screen.getByText('收藏的风格串')).toBeTruthy();
  expect(screen.getAllByText('1').length).toBeGreaterThan(0);
});

it('收藏夹统计覆盖每张作品的所有归属，重复归属不重复计数', async () => {
  mocks.collection = [
    { sourceType: 'chain', sourceId: 'one', boardId: 'a', boardIds: ['a', 'b'] },
    { sourceType: 'chain', sourceId: 'two', boardId: 'b', boardIds: ['b', 'c'] },
    { sourceType: 'chain', sourceId: 'old', boardId: 'legacy' },
    { sourceType: 'chain', sourceId: 'empty', boardId: 'stale', boardIds: [] },
    { sourceType: 'chain', sourceId: 'archived', boardIds: ['removed'], archived: true },
  ];
  setup();
  await screen.findByText('作品总数');
  fireEvent.click(screen.getByRole('tab', { name: /创作仓库/ }));
  const label = await screen.findByText('收藏夹');
  expect(within(label.parentElement!).getByText('4')).toBeTruthy();
  expect(within(label.parentElement!).getByText('收藏 4')).toBeTruthy();
});

it('没有记录时给出空态与去实验室入口', async () => {
  const { onOpenLab } = setup({ totals: { images: 0, activeDays: 0, favoriteImages: 0, firstAt: null, lastAt: null, currentStreak: 0 }, daily: [], chains: [], artists: [], characters: [], tags: [], characterUsage: { images: 0, slots: 0 }, vibeUsage: { images: 0, slots: 0 }, referenceUsage: { images: 0, slots: 0 }, models: [], sizes: [], steps: [], operations: [], uniqueChains: 0, uniqueArtists: 0, uniqueCharacters: 0, artistScan: { scanned: 0, truncated: false } });
  expect(await screen.findByText('还没有创作记录')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '去实验室创作' }));
  expect(onOpenLab).toHaveBeenCalledOnce();
});

it('统计读取失败时显示错误并可重试', async () => {
  mocks.getStats.mockRejectedValueOnce(new Error('合成统计失败')).mockResolvedValueOnce(stats());
  render(<CreationFootprint active chains={[]} onOpenHistory={() => {}} onOpenCollection={() => {}} onOpenLab={() => {}} onOpenRoll={() => {}} />);
  expect(await screen.findByText('合成统计失败')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(await screen.findByText('作品总数')).toBeTruthy();
});

it('Key 用量跟随周期且忽略迟到结果', async () => {
  let oldEvents!: (value: unknown) => void;
  mocks.getEvents.mockImplementationOnce(() => new Promise(resolve => { oldEvents = resolve; }));
  setup();
  expect(mocks.getStats).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '月' }));
  const select = screen.getByLabelText('选择月份');
  fireEvent.change(select, { target: { value: previousMonth } });
  await waitFor(() => expect(mocks.getEvents).toHaveBeenLastCalledWith('month', expect.any(AbortSignal), previousMonth, undefined, undefined));
  await act(async () => { oldEvents({ totals: [], daily: [], keys: [{ keyHash: 'a'.repeat(64), name: '过期别名' }], generatedAt: 0 }); });
  await waitFor(() => expect(screen.queryByText('过期别名')).toBeNull());
  expect(mocks.getStats.mock.calls.every(call => call[0] === 'month')).toBe(true);
});

it('先读取并显示 Key 用量，再发起历史和资产统计，不等待重查询完成', async () => {
  let resolveEvents!: (value: unknown) => void;
  let resolveStats!: (value: UsageStats) => void;
  mocks.getEvents.mockImplementationOnce(() => new Promise(resolve => { resolveEvents = resolve; }));
  mocks.getStats.mockImplementationOnce(() => new Promise(resolve => { resolveStats = resolve; }));
  setup();
  for (const mock of [mocks.getStats, mocks.getAssets, mocks.getSessions, mocks.ensureCollection]) expect(mock).not.toHaveBeenCalled();
  await act(async () => { resolveEvents({ totals: [], daily: [], keys: [{
    keyHash: 'a'.repeat(64), name: '优先显示的 Key', images: 7,
    models: [{ model: 'nai-diffusion-5-full', images: 7 }], generationAnlas: 0, encodingAnlas: 0, opusImages: 7, unknownBillingImages: 0, lifetime: null,
  }], generatedAt: now }); });
  expect(await screen.findByText('优先显示的 Key')).toBeTruthy();
  expect(screen.queryByText('作品总数')).toBeNull();
  for (const mock of [mocks.getStats, mocks.getAssets, mocks.getSessions, mocks.ensureCollection]) expect(mock).toHaveBeenCalledOnce();
  await act(async () => { resolveStats(stats()); });
  expect(await screen.findByText('作品总数')).toBeTruthy();
  expect(mocks.getAssets).toHaveBeenCalledOnce();
});

it('Key 用量读取失败仍继续加载其他统计', async () => {
  mocks.getEvents.mockRejectedValueOnce(new Error('合成用量错误'));
  setup();
  expect(await screen.findByText('用量读取失败，请重试')).toBeTruthy();
  expect(await screen.findByText('作品总数')).toBeTruthy();
  expect(mocks.getAssets).toHaveBeenCalledOnce();
});

it('离开页面后，迟到的 Key 请求不会继续发起重查询', async () => {
  let resolveEvents!: (value: unknown) => void;
  mocks.getEvents.mockImplementationOnce(() => new Promise(resolve => { resolveEvents = resolve; }));
  const view = setup();
  view.rerender(<CreationFootprint active={false} chains={[]} onOpenHistory={() => {}} onOpenCollection={() => {}} onOpenLab={() => {}} onOpenRoll={() => {}} />);
  await act(async () => { resolveEvents({ totals: [], daily: [], keys: [], generatedAt: 0 }); });
  expect(mocks.getEvents.mock.calls[0][1].aborted).toBe(true);
  for (const mock of [mocks.getStats, mocks.getAssets, mocks.getSessions, mocks.ensureCollection]) expect(mock).not.toHaveBeenCalled();
});

it('摘要沿用资产周期口径，切换周期不重读资产，重新进入页面重读且离页取消请求', async () => {
  const old = new Date(today.getFullYear() - 1, 0, 1).getTime();
  mocks.getAssets.mockResolvedValue({ roll: [
    { id: 'roll', name: '当前资产排行', updatedAt: now, candidates: [{ createdAt: now, savedChainId: 'saved' }, { createdAt: old, archived: true }], rounds: [{ createdAt: now }] },
    { id: 'archived', name: '归档资产排行', updatedAt: now, archived: true, candidates: [{ createdAt: now }], rounds: [] },
  ], vibes: [{ createdAt: now, encodings: [{ model: 'nai-diffusion-4-5-full', createdAt: now }] }, { createdAt: old, encodings: [] }], vibeGroups: [{ createdAt: now }, { createdAt: old }] });
  const view = setup();
  await screen.findByText('作品总数');
  fireEvent.click(screen.getByRole('tab', { name: /创作仓库/ }));
  expect(await screen.findByText('当前资产排行')).toBeTruthy();
  expect(screen.queryByText('归档资产排行')).toBeNull();
  expect(screen.getByText('1 候选 · 1 保存')).toBeTruthy();
  const select = screen.getByLabelText('选择年份');
  fireEvent.change(select, { target: { value: '' } });
  expect(await screen.findByText('2 候选 · 1 保存')).toBeTruthy();
  expect(mocks.getAssets).toHaveBeenCalledOnce();
  // 顶栏刷新已去掉：重新进入页面（active 由 false 变 true）触发重读。
  const props = { chains: [], onOpenHistory: () => {}, onOpenCollection: () => {}, onOpenLab: () => {}, onOpenRoll: () => {} };
  view.rerender(<CreationFootprint {...props} active={false} />);
  view.rerender(<CreationFootprint {...props} active />);
  await waitFor(() => expect(mocks.getAssets).toHaveBeenCalledTimes(2));
  const signal = mocks.getAssets.mock.calls[1][0] as AbortSignal;
  view.rerender(<CreationFootprint {...props} active={false} />);
  expect(signal.aborted).toBe(true);
});

it('统计未返回时先显示首屏骨架，Key 用量仍可先显示，避免整页空白加载与下方内容割裂', async () => {
  let finishStats!: (value: UsageStats) => void;
  mocks.getStats.mockImplementationOnce(() => new Promise(resolve => { finishStats = resolve; }));
  setup();
  await waitFor(() => expect(mocks.getStats).toHaveBeenCalled());
  expect(screen.getByText('正在读取创作记录…')).toBeTruthy();
  expect(screen.queryByText('作品总数')).toBeNull();
  expect(screen.getByText('Key 使用量')).toBeTruthy();
  await act(async () => { finishStats(stats()); });
  await screen.findByText('作品总数');
  expect(screen.queryByText('正在读取创作记录…')).toBeNull();
});

it('收藏与资产独立加载，未就绪不显示零或暂无，成功空资产才显示暂无', async () => {
  let finishAssets!: (value: UsageAssets) => void, finishCollection!: () => void;
  mocks.getAssets.mockImplementationOnce(() => new Promise(resolve => { finishAssets = resolve; }));
  mocks.ensureCollection.mockImplementationOnce(() => new Promise<void>(resolve => { finishCollection = resolve; }));
  setup();
  await screen.findByText('作品总数');
  fireEvent.click(screen.getByRole('tab', { name: /创作仓库/ }));
  await screen.findByText('创作资产');
  const collection = screen.getByText('收藏概览').closest('section')!;
  expect(within(collection).getByRole('status').textContent).toContain('正在读取收藏库…'); expect(within(collection).getByText('收藏的图片').previousElementSibling?.textContent).toBe('—');
  const ranking = screen.getByText('Roll 实验排行').parentElement!;
  expect(ranking.textContent).toContain('加载中…'); expect(ranking.textContent).not.toContain('暂无');
  expect(screen.getByText('素材与收藏来源').parentElement!.textContent).not.toContain('暂无');
  await act(async () => { mocks.collection = [{ sourceType: 'history', sourceId: 'one' }]; finishAssets({ roll: [], vibes: [], vibeGroups: [] }); finishCollection(); });
  expect(within(collection).getByText('收藏的图片').previousElementSibling?.textContent).toBe('1'); expect(ranking.textContent).toContain('暂无');
});

it('收藏或资产读取失败保持未知并可重试，失败不转成空排行或零收藏', async () => {
  mocks.getAssets.mockRejectedValueOnce(new Error('合成资产失败')); mocks.ensureCollection.mockRejectedValueOnce(new Error('合成收藏失败'));
  setup();
  await screen.findByText('作品总数');
  fireEvent.click(screen.getByRole('tab', { name: /创作仓库/ }));
  await screen.findByText('资产读取失败，请重试'); await screen.findByText('收藏读取失败，请重试');
  expect(screen.getByText('Roll 实验排行').parentElement!.textContent).not.toContain('暂无'); expect(screen.getByText('素材与收藏来源').parentElement!.textContent).not.toContain('暂无');
  const collection = screen.getByText('收藏概览').closest('section')!; expect(within(collection).getByText('收藏的图片').previousElementSibling?.textContent).toBe('—');
  fireEvent.click(within(collection).getByRole('button', { name: '重试' }));
  await waitFor(() => expect(screen.queryByText('收藏读取失败，请重试')).toBeNull());
  await waitFor(() => expect(within(collection).getByText('收藏的图片').previousElementSibling?.textContent).toBe('0'));
});

it('链库尚未读取或失败时足迹资产不把空数组当零，可沿用父层重试', async () => {
  mocks.getStats.mockResolvedValue(stats()); const retry = vi.fn();
  const props = { chains: [], onOpenHistory: vi.fn(), onOpenCollection: vi.fn(), onOpenLab: vi.fn(), onOpenRoll: vi.fn(), onRetryChains: retry };
  const view = render(<CreationFootprint {...props} chainsLoading />);
  await screen.findByText('作品总数');
  fireEvent.click(screen.getByRole('tab', { name: /创作仓库/ }));
  await screen.findByText('创作资产');
  expect(screen.getByText('风格串').parentElement!.textContent).toBe('风格串—');
  view.rerender(<CreationFootprint {...props} chainsError="合成链库失败" />); fireEvent.click(within(screen.getByText('合成链库失败').closest('[role="alert"]')!).getByRole('button', { name: '重试' })); expect(retry).toHaveBeenCalledOnce();
  view.rerender(<CreationFootprint {...props} />); expect(screen.getByText('风格串').parentElement!.textContent).toBe('风格串0');
});

it('统计刷新失败保留已知内容，收藏初次失败在共享快照成功刷新后恢复', async () => {
  mocks.ensureCollection.mockRejectedValueOnce(new Error('初次收藏失败'));
  const view = setup();
  await screen.findByText('作品总数');
  fireEvent.click(screen.getByRole('tab', { name: /创作仓库/ }));
  await screen.findByText('收藏读取失败，请重试');
  act(() => { mocks.collection = [{ sourceType: 'history', sourceId: 'fresh' }]; mocks.collectionRevision++; mocks.collectionListeners.forEach(listener => listener()); });
  await waitFor(() => expect(screen.queryByText('收藏读取失败，请重试')).toBeNull());
  expect(within(screen.getByText('收藏概览').closest('section')!).getByText('收藏的图片').previousElementSibling?.textContent).toBe('1');
  fireEvent.click(screen.getByRole('tab', { name: /创作年鉴/ }));
  mocks.getStats.mockRejectedValueOnce(new Error('合成统计刷新失败'));
  const props = { chains: [], onOpenHistory: () => {}, onOpenCollection: () => {}, onOpenLab: () => {}, onOpenRoll: () => {} };
  view.rerender(<CreationFootprint {...props} active={false} />);
  view.rerender(<CreationFootprint {...props} active />);
  expect(await screen.findByText('合成统计刷新失败')).toBeTruthy(); expect(screen.getByText('作品总数')).toBeTruthy(); expect(screen.getByText('120')).toBeTruthy(); expect(screen.queryByText('还没有创作记录')).toBeNull();
});

it('失败的资产分组显示未知，成功读取的空分组仍显示零', async () => {
  mocks.getAssets.mockResolvedValue({ vibes: [], vibeGroups: [] });
  setup();
  await screen.findByText('作品总数');
  fireEvent.click(screen.getByRole('tab', { name: /创作仓库/ }));
  await screen.findByText('创作资产');
  await waitFor(() => expect(mocks.getAssets).toHaveBeenCalledOnce());
  expect(screen.getByText('Roll 候选').parentElement!.textContent).toBe('Roll 候选—');
  expect(screen.getByText('氛围参考分组').parentElement!.textContent).toBe('氛围参考分组0');
});

it('资产摘要先到先显示，不等待收藏加载或助手会话扫描', async () => {
  let resolveCollection!: () => void, resolveSessions!: (value: unknown[]) => void;
  mocks.ensureCollection.mockImplementationOnce(() => new Promise<void>(resolve => { resolveCollection = resolve; }));
  mocks.getSessions.mockImplementationOnce(() => new Promise(resolve => { resolveSessions = resolve; }));
  mocks.getAssets.mockResolvedValue({ roll: [{ id: 'roll', name: '立即显示的资产', updatedAt: now, candidates: [], rounds: [] }], vibes: [], vibeGroups: [] });
  setup();
  await screen.findByText('作品总数');
  fireEvent.click(screen.getByRole('tab', { name: /创作仓库/ }));
  expect(await screen.findByText('立即显示的资产')).toBeTruthy();
  expect(screen.getByText('正在读取…')).toBeTruthy();
  await act(async () => { resolveCollection(); resolveSessions([]); });
  await waitFor(() => expect(screen.queryByText('正在读取…')).toBeNull());
});

it('没有保留历史图片时也能看到独立用量，并导出带周期的模型与费用而不含指纹', async () => {
  const firstYear = new Date().getFullYear() - 2;
  mocks.getEvents.mockResolvedValue({ totals: [], daily: [], keyUsageFirstAt: new Date(firstYear, 0, 1).getTime(), keys: [{
    keyHash: 'a'.repeat(64), name: '主号', images: 3, models: [{ model: 'nai-diffusion-5-full', images: 3 }],
    generationAnlas: 4, encodingAnlas: 2, opusImages: 2, unknownBillingImages: 0, lifetime: null,
  }, { keyHash: 'b'.repeat(64), name: null, images: 1, models: [{ model: 'nai-diffusion-4-full', images: 1 }],
    generationAnlas: 0, encodingAnlas: 0, opusImages: 0, unknownBillingImages: 0, lifetime: null },
  { keyHash: 'c'.repeat(64), name: null, images: 0, models: [], generationAnlas: 0, encodingAnlas: 0, opusImages: 0,
    unknownBillingImages: 0, lifetime: { anlasSpent: 150, opusImages: 20 } }], generatedAt: 0 });
  setup({ totals: { images: 0, activeDays: 0, favoriteImages: 0, firstAt: null, lastAt: null, currentStreak: 0 } });
  expect(await screen.findByText('主号')).toBeTruthy();
  expect(screen.getByText('还没有创作记录')).toBeTruthy();
  let saved!: Blob;
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn((blob: Blob) => { saved = blob; return 'blob:synthetic'; }) });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  try {
    fireEvent.click(screen.getByRole('button', { name: '导出 CSV' }));
    const text = await new Promise<string>(resolve => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsText(saved); });
    expect(text).toContain('"key_model","主号 · nai-diffusion-5-full","3","","' + new Date().getFullYear() + '"');
    expect(text).toContain('"key_encoding_anlas_estimate","主号","2"');
    expect(text).not.toContain('a'.repeat(64));
    expect(text).not.toContain('bbbbbb');
    expect(text).toContain('历史用量 2');
    expect(text).toContain('"key_cumulative_anlas_estimate","历史用量 3","150","","累计（含旧版）"');
    expect(text).not.toContain('"key_images","历史用量 3","0"');
    const select = screen.getByLabelText('选择年份') as HTMLSelectElement;
    expect([...select.options].map(option => option.value)).toContain(String(firstYear));
    fireEvent.change(select, { target: { value: String(firstYear) } });
    await waitFor(() => expect(mocks.getEvents).toHaveBeenLastCalledWith('all', expect.any(AbortSignal), expect.any(String), String(firstYear), undefined));
    fireEvent.click(screen.getByRole('button', { name: '月' }));
    const month = screen.getByLabelText('选择月份') as HTMLSelectElement;
    expect([...month.options].map(option => option.value)).toContain(`${firstYear}-01`);
  } finally { click.mockRestore(); }
});

it('用量失败在独立统计区重试，不把失败显示为零', async () => {
  mocks.getEvents.mockRejectedValueOnce(new Error('synthetic usage failure'));
  setup();
  expect(await screen.findByText('用量读取失败，请重试')).toBeTruthy();
  expect(screen.getByText('作品总数')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  await screen.findByText('暂无 Key 用量记录');
});

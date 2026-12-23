// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CreationFootprint } from '../../components/CreationFootprint';
import { ConfirmDialogProvider } from '../../components/ConfirmDialog';
import type { FootprintGallery, FootprintShot, UsageAssets, UsageStats } from '../../services/usageStats';

const mocks = vi.hoisted(() => ({
  getStats: vi.fn(),
  getEvents: vi.fn(),
  getAssets: vi.fn(),
  getGallery: vi.fn(),
  getDayShots: vi.fn(),
  getSessions: vi.fn(),
  ensureCollection: vi.fn(),
  downloadFile: vi.fn(async (_blob: Blob, _filename: string, _target?: unknown, _options?: unknown) => ({ saved: true, cancelled: false })),
  collectionRevision: 0,
  collectionListeners: new Set<() => void>(),
  collection: [] as { sourceType: string; sourceId: string; archived?: boolean; boardId?: string; boardIds?: string[] }[],
}));

vi.mock('../../services/usageStats', async original => ({
  ...await original<typeof import('../../services/usageStats')>(),
  getUsageStats: mocks.getStats, getUsageAssets: mocks.getAssets, getFootprintGallery: mocks.getGallery, getFootprintDayShots: mocks.getDayShots,
}));
vi.mock('../../components/SmartImage', async original => ({ ...await original<typeof import('../../components/SmartImage')>(), SmartImage: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} /> }));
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
vi.mock('../../services/fileDownload', () => ({ downloadFile: mocks.downloadFile }));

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
const shot = (id: string, favorite = false, createdAt = now): FootprintShot => ({ id, imageUrl: `/api/local-history/${id}/image`, createdAt, favorite });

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
const emptyStats = (): Partial<UsageStats> => ({ totals: { images: 0, activeDays: 0, favoriteImages: 0, firstAt: null, lastAt: null, currentStreak: 0 }, daily: [], chains: [], artists: [], characters: [], tags: [], models: [], sizes: [], steps: [], operations: [], uniqueChains: 0, uniqueArtists: 0, uniqueCharacters: 0 });
const rhythm = () => Array.from({ length: 7 }, (_, weekday) => Array.from({ length: 24 }, (_, hour) => weekday === 2 && hour === 23 ? 5 : 0));
const gallery = (overrides: Partial<FootprintGallery> = {}): FootprintGallery => ({
  highlights: [shot('fav-1', true), shot('recent-1')],
  days: [{ date: todayKey, shots: [shot('cover-today')] }],
  months: [],
  peak: { date: todayKey, images: 4, shots: [shot('peak-1'), shot('peak-2')] },
  rhythm: rhythm(),
  chains: [{ key: '厚涂冷色', shots: [shot('chain-cover')] }],
  artists: [{ name: 'alpha_artist', shot: shot('artist-cover') }],
  characters: [],
  tags: [],
  favorites: [shot('fav-old', true, now - 60 * 86400000), shot('fav-new', true, now)],
  memory: { date: dayKey(new Date(today.getFullYear() - 1, today.getMonth(), today.getDate())), yearsAgo: 1, shots: [shot('memory')] },
  ...overrides,
});

const props = () => ({ chains: [], onOpenHistory: vi.fn(), onOpenCollection: vi.fn(), onOpenLab: vi.fn(), onOpenRoll: vi.fn() });
const wrapWithDialog = (element: React.ReactElement) => <ConfirmDialogProvider>{element}</ConfirmDialogProvider>;
const mountWithDialog = (element: React.ReactElement) => render(wrapWithDialog(element));
const setup = (overrides: Partial<UsageStats> = {}, extra: Partial<React.ComponentProps<typeof CreationFootprint>> = {}) => {
  const handlers = props();
  mocks.getStats.mockResolvedValue(stats(overrides));
  const view = mountWithDialog(<CreationFootprint active {...handlers} {...extra} />);
  return { ...view, ...handlers };
};
const openTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));

beforeEach(() => {
  localStorage.clear(); vi.clearAllMocks(); mocks.collection = []; mocks.collectionRevision = 0; mocks.collectionListeners.clear();
  mocks.getEvents.mockResolvedValue({ totals: [], daily: [], keys: [], generatedAt: 0 });
  mocks.getAssets.mockResolvedValue({ roll: [], vibes: [], vibeGroups: [] });
  mocks.getGallery.mockResolvedValue(gallery());
  mocks.getDayShots.mockResolvedValue([shot('day-1'), shot('day-2', true)]);
  mocks.getSessions.mockResolvedValue([]);
  mocks.ensureCollection.mockResolvedValue(undefined);
});
afterEach(cleanup);

it('概览以作品为主：精选墙、核心数字、峰值日、收藏精选与那年今日都可回到对应历史', async () => {
  const { onOpenHistory } = setup();
  expect(await screen.findByText('作品总数')).toBeTruthy();
  expect(screen.getAllByText('120').length).toBeGreaterThan(0);
  const wall = await screen.findByRole('region', { name: '精选' });
  expect(within(wall).getAllByRole('img').length).toBeGreaterThan(0);
  expect(screen.getByText('最高产的一天')).toBeTruthy();
  expect(screen.getByRole('region', { name: '收藏精选' })).toBeTruthy();
  expect(screen.getByText('1 年前的今天')).toBeTruthy();
  expect(mocks.getGallery).toHaveBeenCalledWith({ start: new Date(today.getFullYear(), 0, 1).getTime(), end: new Date(today.getFullYear(), 11, 31, 23, 59, 59, 999).getTime() }, expect.any(AbortSignal));

  fireEvent.click(screen.getByRole('button', { name: '查看全部收藏' }));
  expect(onOpenHistory).toHaveBeenLastCalledWith(expect.objectContaining({ favoriteFilter: 'favorite', sort: 'newest' }));

  fireEvent.click(within(wall).getAllByRole('button')[0]);
  const call = onOpenHistory.mock.calls.at(-1)![0];
  expect(call).toEqual(expect.objectContaining({ sort: 'newest' }));
  expect(call.to - call.from).toBe(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - 1);
});

it('配方页展示风格串、画师、角色与标签并落到真实历史筛选', async () => {
  const { onOpenHistory } = setup();
  await screen.findByText('作品总数');
  openTab('配方');
  fireEvent.click(screen.getByRole('button', { name: /厚涂冷色/ }));
  expect(onOpenHistory).toHaveBeenLastCalledWith({ search: '厚涂冷色', sort: 'newest' });
  fireEvent.click(screen.getByRole('button', { name: /alpha_artist/ }));
  expect(onOpenHistory).toHaveBeenLastCalledWith({ search: 'artist:alpha_artist', sort: 'newest' });
  fireEvent.click(screen.getByRole('button', { name: /角色甲/ }));
  expect(onOpenHistory).toHaveBeenLastCalledWith({ search: '角色甲', sort: 'newest' });
  fireEvent.click(screen.getByRole('button', { name: /1girl/ }));
  expect(onOpenHistory).toHaveBeenLastCalledWith({ search: '1girl', sort: 'newest' });
  expect(localStorage.getItem('nai_footprint_tab')).toBe('recipes');
});

it('年日历按用户自己的分布分档，选中某天展开当日胶片再进入历史', async () => {
  const { onOpenHistory } = setup();
  await screen.findByText('作品总数');
  openTab('日历');
  expect(screen.getAllByRole('gridcell').length).toBeGreaterThanOrEqual(365);
  // 默认选中最近一个有作品的日子并读取当日胶片。
  await waitFor(() => expect(mocks.getDayShots).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('gridcell', { name: `${yesterdayKey} · 2 张` }));
  await waitFor(() => expect(mocks.getDayShots).toHaveBeenCalledTimes(2));
  expect(onOpenHistory).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('button', { name: /在历史中打开/ }));
  expect(onOpenHistory.mock.calls.at(-1)![0]).toEqual(expect.objectContaining({ sort: 'newest' }));
  expect(screen.getByText('创作时钟')).toBeTruthy();
  // 月份墙下钻到月视图。
  fireEvent.click(screen.getAllByRole('button', { name: /^查看/ }).at(-1)!);
  expect(localStorage.getItem('nai_footprint_granularity_v2')).toBe('month');
});

it('周视图使用下拉选择，只列到本周', async () => {
  localStorage.setItem('nai_footprint_granularity_v2', 'week');
  localStorage.setItem('nai_footprint_tab', 'calendar');
  setup();
  await waitFor(() => expect(screen.getAllByRole('gridcell')).toHaveLength(7));
  const select = screen.getByLabelText('选择周') as HTMLSelectElement;
  const currentWeek = weekStart(now);
  expect(Number(select.value)).toBe(currentWeek);
  expect(Math.max(...[...select.options].map(option => Number(option.value)))).toBe(currentWeek);
  const previousWeek = currentWeek - 7 * 86400000;
  fireEvent.change(select, { target: { value: String(previousWeek) } });
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('7', expect.any(AbortSignal), expect.any(String), undefined, expect.objectContaining({ start: previousWeek, end: previousWeek + 7 * 86400000 - 1 })));
  await waitFor(() => expect(mocks.getGallery).toHaveBeenLastCalledWith({ start: previousWeek, end: previousWeek + 7 * 86400000 - 1 }, expect.any(AbortSignal)));
  fireEvent.click(screen.getByRole('button', { name: '月' }));
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('month', expect.any(AbortSignal), expect.any(String), undefined, undefined));
  expect(localStorage.getItem('nai_footprint_granularity_v2')).toBe('month');
});

it('可以按月下拉切换，统计与日历切换到该月', async () => {
  localStorage.setItem('nai_footprint_tab', 'calendar');
  setup();
  await screen.findByText('创作时钟');
  fireEvent.click(screen.getByRole('button', { name: '月' }));
  fireEvent.change(screen.getByLabelText('选择月份'), { target: { value: previousMonth } });
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('month', expect.any(AbortSignal), previousMonth, undefined, undefined));
  expect(localStorage.getItem('nai_footprint_month')).toBe(previousMonth);
  expect(screen.getAllByRole('gridcell')).toHaveLength(new Date(today.getFullYear(), today.getMonth(), 0).getDate());
});

it('年模式下拉选择年份，全部年份回到全历史', async () => {
  setup();
  await screen.findByText('作品总数');
  const select = screen.getByLabelText('选择年份') as HTMLSelectElement;
  const year = String(new Date().getFullYear());
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('all', expect.any(AbortSignal), expect.any(String), year, undefined));
  expect(select.value).toBe(year);
  fireEvent.change(select, { target: { value: '' } });
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('all', expect.any(AbortSignal), expect.any(String), undefined, undefined));
  await waitFor(() => expect(mocks.getGallery.mock.calls.at(-1)![0].start).toBe(0));
  fireEvent.change(select, { target: { value: year } });
  await waitFor(() => expect(mocks.getStats).toHaveBeenLastCalledWith('all', expect.any(AbortSignal), expect.any(String), year, undefined));
  expect(localStorage.getItem('nai_footprint_year')).toBe(year);
});

it('图片层失败不影响数字，并可单独重试', async () => {
  mocks.getGallery.mockRejectedValueOnce(new Error('synthetic')).mockResolvedValueOnce(gallery());
  setup();
  expect(await screen.findByText('作品读取失败')).toBeTruthy();
  expect(screen.getByText('作品总数')).toBeTruthy();
  fireEvent.click(within(screen.getByRole('region', { name: '精选' })).getByRole('button', { name: '重试' }));
  await waitFor(() => expect(screen.queryByText('作品读取失败')).toBeNull());
  expect(mocks.getGallery).toHaveBeenCalledTimes(2);
});

it('没有记录时给出空态与去实验室入口，仍显示独立的 Key 用量', async () => {
  const { onOpenLab } = setup(emptyStats());
  expect(await screen.findByText('还没有创作记录')).toBeTruthy();
  expect(screen.getByRole('region', { name: 'Key 使用量' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '去实验室创作' }));
  expect(onOpenLab).toHaveBeenCalledOnce();
});

it('统计读取失败时显示错误并可重试', async () => {
  mocks.getStats.mockRejectedValueOnce(new Error('合成统计失败')).mockResolvedValueOnce(stats());
  mountWithDialog(<CreationFootprint active {...props()} />);
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog.textContent).toContain('合成统计失败');
  fireEvent.click(within(dialog).getByRole('button', { name: '重试' }));
  expect(await screen.findByText('作品总数')).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
});

it('统计未返回时首读显示加载圈，工坊页的 Key 用量不等待统计', async () => {
  let finishStats!: (value: UsageStats) => void;
  mocks.getStats.mockImplementationOnce(() => new Promise(resolve => { finishStats = resolve; }));
  setup();
  await waitFor(() => expect(mocks.getStats).toHaveBeenCalled());
  expect(screen.getByText('正在读取创作记录…')).toBeTruthy();
  openTab('工坊');
  expect(screen.getByRole('region', { name: 'Key 使用量' })).toBeTruthy();
  await act(async () => { finishStats(stats()); });
  expect(await screen.findByText('模型')).toBeTruthy();
  expect(screen.queryByText('正在读取创作记录…')).toBeNull();
});

it('Key 用量跟随周期且忽略迟到结果', async () => {
  let oldEvents!: (value: unknown) => void;
  mocks.getEvents.mockImplementationOnce(() => new Promise(resolve => { oldEvents = resolve; }));
  localStorage.setItem('nai_footprint_tab', 'workshop');
  setup();
  expect(mocks.getStats).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '月' }));
  fireEvent.change(screen.getByLabelText('选择月份'), { target: { value: previousMonth } });
  await waitFor(() => expect(mocks.getEvents).toHaveBeenLastCalledWith('month', expect.any(AbortSignal), previousMonth, undefined, undefined));
  await act(async () => { oldEvents({ totals: [], daily: [], keys: [{ keyHash: 'a'.repeat(64), name: '过期别名' }], generatedAt: 0 }); });
  await waitFor(() => expect(screen.queryByText('过期别名')).toBeNull());
  expect(mocks.getStats.mock.calls.every(call => call[0] === 'month')).toBe(true);
});

it('先读取并显示 Key 用量，再发起历史、图片和资产统计，不等待重查询完成', async () => {
  let resolveEvents!: (value: unknown) => void;
  let resolveStats!: (value: UsageStats) => void;
  mocks.getEvents.mockImplementationOnce(() => new Promise(resolve => { resolveEvents = resolve; }));
  mocks.getStats.mockImplementationOnce(() => new Promise(resolve => { resolveStats = resolve; }));
  localStorage.setItem('nai_footprint_tab', 'workshop');
  setup();
  for (const mock of [mocks.getStats, mocks.getAssets, mocks.getSessions, mocks.ensureCollection, mocks.getGallery]) expect(mock).not.toHaveBeenCalled();
  await act(async () => { resolveEvents({ totals: [], daily: [], keys: [{
    keyHash: 'a'.repeat(64), name: '优先显示的 Key', images: 7,
    models: [{ model: 'nai-diffusion-5-full', images: 7 }], generationAnlas: 0, encodingAnlas: 0, opusImages: 7, unknownBillingImages: 0, lifetime: null,
  }], generatedAt: now }); });
  expect(await screen.findByText('优先显示的 Key')).toBeTruthy();
  for (const mock of [mocks.getStats, mocks.getAssets, mocks.getSessions, mocks.ensureCollection]) expect(mock).toHaveBeenCalledOnce();
  expect(mocks.getGallery).not.toHaveBeenCalled();
  await act(async () => { resolveStats(stats()); });
  await waitFor(() => expect(mocks.getGallery).toHaveBeenCalledOnce());
  expect(mocks.getAssets).toHaveBeenCalledOnce();
});

it('Key 用量读取失败仍继续加载其他统计，并在独立统计区重试', async () => {
  mocks.getEvents.mockRejectedValueOnce(new Error('合成用量错误'));
  localStorage.setItem('nai_footprint_tab', 'workshop');
  setup();
  expect(await screen.findByText('用量读取失败，请重试')).toBeTruthy();
  expect(await screen.findByText('模型')).toBeTruthy();
  expect(mocks.getAssets).toHaveBeenCalledOnce();
  const outcomes = screen.getByRole('region', { name: '生成结果' });
  expect(within(outcomes).getByText('失败').previousElementSibling?.textContent).toBe('—');
  fireEvent.click(within(screen.getByRole('region', { name: 'Key 使用量' })).getByRole('button', { name: '重试' }));
  await screen.findByText('暂无 Key 用量记录');
  await waitFor(() => expect(within(outcomes).getByText('失败').previousElementSibling?.textContent).toBe('0'));
});

it('离开页面后，迟到的 Key 请求不会继续发起重查询', async () => {
  let resolveEvents!: (value: unknown) => void;
  mocks.getEvents.mockImplementationOnce(() => new Promise(resolve => { resolveEvents = resolve; }));
  const view = setup();
  view.rerender(wrapWithDialog(<CreationFootprint active={false} {...props()} />));
  await act(async () => { resolveEvents({ totals: [], daily: [], keys: [], generatedAt: 0 }); });
  expect(mocks.getEvents.mock.calls[0][1].aborted).toBe(true);
  for (const mock of [mocks.getStats, mocks.getAssets, mocks.getSessions, mocks.ensureCollection, mocks.getGallery]) expect(mock).not.toHaveBeenCalled();
});

it('资产沿用周期口径，切换周期不重读资产，重新进入页面重读且离页取消请求', async () => {
  const old = new Date(today.getFullYear() - 1, 0, 1).getTime();
  mocks.getAssets.mockResolvedValue({ roll: [
    { id: 'roll', name: '当前资产排行', updatedAt: now, candidates: [{ createdAt: now, savedChainId: 'saved' }, { createdAt: old, archived: true }], rounds: [{ createdAt: now }] },
    { id: 'archived', name: '归档资产排行', updatedAt: now, archived: true, candidates: [{ createdAt: now }], rounds: [] },
  ], vibes: [{ createdAt: now, encodings: [{ model: 'nai-diffusion-4-5-full', createdAt: now }] }, { createdAt: old, encodings: [] }], vibeGroups: [{ createdAt: now }, { createdAt: old }] });
  localStorage.setItem('nai_footprint_tab', 'workshop');
  const view = setup();
  expect(await screen.findByText('当前资产排行')).toBeTruthy();
  expect(screen.queryByText('归档资产排行')).toBeNull();
  expect(screen.getByText('1 候选 · 1 保存')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('选择年份'), { target: { value: '' } });
  expect(await screen.findByText('2 候选 · 1 保存')).toBeTruthy();
  expect(mocks.getAssets).toHaveBeenCalledOnce();
  const handlers = props();
  view.rerender(wrapWithDialog(<CreationFootprint {...handlers} active={false} />));
  view.rerender(wrapWithDialog(<CreationFootprint {...handlers} active />));
  await waitFor(() => expect(mocks.getAssets).toHaveBeenCalledTimes(2));
  const signal = mocks.getAssets.mock.calls[1][0] as AbortSignal;
  view.rerender(wrapWithDialog(<CreationFootprint {...handlers} active={false} />));
  expect(signal.aborted).toBe(true);
});

it('收藏与资产独立加载，未就绪显示未知，成功空资产才显示暂无', async () => {
  let finishAssets!: (value: UsageAssets) => void, finishCollection!: () => void;
  mocks.getAssets.mockImplementationOnce(() => new Promise(resolve => { finishAssets = resolve; }));
  mocks.ensureCollection.mockImplementationOnce(() => new Promise<void>(resolve => { finishCollection = resolve; }));
  localStorage.setItem('nai_footprint_tab', 'workshop');
  setup();
  const assetsPanel = await screen.findByRole('region', { name: '创作资产' });
  await waitFor(() => expect(mocks.getAssets).toHaveBeenCalled());
  expect(within(assetsPanel).getByText('收藏的图片').previousElementSibling?.textContent).toBe('—');
  const ranking = screen.getByRole('region', { name: 'Roll 实验排行' });
  expect(ranking.textContent).toContain('加载中…'); expect(ranking.textContent).not.toContain('暂无');
  expect(screen.getByRole('region', { name: '素材与收藏来源' }).textContent).not.toContain('暂无');
  await act(async () => { mocks.collection = [{ sourceType: 'history', sourceId: 'one' }]; finishAssets({ roll: [], vibes: [], vibeGroups: [] }); finishCollection(); });
  expect(within(assetsPanel).getByText('收藏的图片').previousElementSibling?.textContent).toBe('1');
  expect(ranking.textContent).toContain('暂无');
});

it('收藏夹统计覆盖每张作品的所有归属，重复归属不重复计数', async () => {
  mocks.collection = [
    { sourceType: 'chain', sourceId: 'one', boardId: 'a', boardIds: ['a', 'b'] },
    { sourceType: 'chain', sourceId: 'two', boardId: 'b', boardIds: ['b', 'c'] },
    { sourceType: 'chain', sourceId: 'old', boardId: 'legacy' },
    { sourceType: 'chain', sourceId: 'empty', boardId: 'stale', boardIds: [] },
    { sourceType: 'chain', sourceId: 'archived', boardIds: ['removed'], archived: true },
  ];
  localStorage.setItem('nai_footprint_tab', 'workshop');
  setup();
  const label = await screen.findByText('收藏夹');
  await waitFor(() => expect(label.previousElementSibling?.textContent).toBe('4'));
  expect(screen.getByText('收藏的图片').previousElementSibling?.textContent).toBe('4');
});

it('收藏或资产读取失败保持未知并可重试，失败不转成空排行或零收藏', async () => {
  mocks.getAssets.mockRejectedValueOnce(new Error('合成资产失败')); mocks.ensureCollection.mockRejectedValueOnce(new Error('合成收藏失败'));
  localStorage.setItem('nai_footprint_tab', 'workshop');
  setup();
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog.textContent).toContain('资产读取失败，请重试');
  expect(dialog.textContent).toContain('收藏读取失败，请重试');
  expect(screen.getByRole('region', { name: 'Roll 实验排行' }).textContent).not.toContain('暂无');
  expect(screen.getByRole('region', { name: '素材与收藏来源' }).textContent).not.toContain('暂无');
  expect(screen.getByText('收藏的图片').previousElementSibling?.textContent).toBe('—');
  fireEvent.click(within(dialog).getByRole('button', { name: '重试' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  await waitFor(() => expect(screen.getByText('收藏的图片').previousElementSibling?.textContent).toBe('0'));
});

it('链库尚未读取或失败时资产不把空数组当零，可沿用父层重试', async () => {
  localStorage.setItem('nai_footprint_tab', 'workshop');
  mocks.getStats.mockResolvedValue(stats()); const retry = vi.fn();
  const handlers = { ...props(), onRetryChains: retry };
  const view = mountWithDialog(<CreationFootprint active {...handlers} chainsLoading />);
  await screen.findByRole('region', { name: '创作资产' });
  expect(screen.getByText('风格串').previousElementSibling?.textContent).toBe('—');
  view.rerender(wrapWithDialog(<CreationFootprint active {...handlers} chainsError="合成链库失败" />));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog.textContent).toContain('合成链库失败');
  fireEvent.click(within(dialog).getByRole('button', { name: '重试' }));
  expect(retry).toHaveBeenCalledOnce();
  view.rerender(wrapWithDialog(<CreationFootprint {...handlers} />));
  await waitFor(() => expect(screen.getByText('风格串').previousElementSibling?.textContent).toBe('0'));
});

it('统计刷新失败保留已知内容，收藏初次失败在共享快照成功刷新后恢复', async () => {
  mocks.ensureCollection.mockRejectedValueOnce(new Error('初次收藏失败'));
  localStorage.setItem('nai_footprint_tab', 'workshop');
  const view = setup();
  const firstDialog = await screen.findByRole('alertdialog');
  expect(firstDialog.textContent).toContain('收藏读取失败，请重试');
  fireEvent.click(within(firstDialog).getByRole('button', { name: '知道了' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  act(() => { mocks.collection = [{ sourceType: 'history', sourceId: 'fresh' }]; mocks.collectionRevision++; mocks.collectionListeners.forEach(listener => listener()); });
  await waitFor(() => expect(screen.getByText('收藏的图片').previousElementSibling?.textContent).toBe('1'));
  mocks.getStats.mockRejectedValueOnce(new Error('合成统计刷新失败'));
  const handlers = props();
  view.rerender(wrapWithDialog(<CreationFootprint {...handlers} active={false} />));
  view.rerender(wrapWithDialog(<CreationFootprint {...handlers} active />));
  const nextDialog = await screen.findByRole('alertdialog');
  expect(nextDialog.textContent).toContain('合成统计刷新失败');
  fireEvent.click(within(nextDialog).getByRole('button', { name: '知道了' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  openTab('概览');
  expect(screen.getByText('作品总数')).toBeTruthy(); expect(screen.queryByText('还没有创作记录')).toBeNull();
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
  setup(emptyStats());
  expect(await screen.findByText('主号')).toBeTruthy();
  expect(screen.getByText('还没有创作记录')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '导出 CSV' }));
  await waitFor(() => expect(mocks.downloadFile).toHaveBeenCalledOnce());
  const call = mocks.downloadFile.mock.calls[0];
  expect(call[1]).toMatch(/^creation-footprint-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(call[3]).toEqual({ category: 'backups' });
  const saved = call[0];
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
  expect([...(screen.getByLabelText('选择月份') as HTMLSelectElement).options].map(option => option.value)).toContain(`${firstYear}-01`);
});

it('工坊页模型与创作方式落到真实历史筛选', async () => {
  localStorage.setItem('nai_footprint_tab', 'workshop');
  const { onOpenHistory } = setup();
  await screen.findByText('模型');
  fireEvent.click(screen.getByRole('button', { name: /局部重绘/ }));
  expect(onOpenHistory).toHaveBeenLastCalledWith({ operation: 'inpaint', sort: 'newest' });
  fireEvent.click(screen.getByRole('button', { name: /NAI Diffusion V4\.5|V4\.5/ }));
  expect(onOpenHistory).toHaveBeenLastCalledWith({ model: 'nai-diffusion-4-5-full', sort: 'newest' });
});

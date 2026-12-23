// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DanbooruCover } from '../../components/DanbooruCover';
import { danbooruService, type DanbooruCoverCandidate } from '../../services/danbooruService';
import { ImageActivityContext } from '../../components/SmartImage';
import { ApiError } from '../../services/api';
import { copySharedImage, downloadSharedImage } from '../../services/imageSharing';
import { getMobileOriginalUrl } from '../../services/mobileImageCache';
import * as collectionFavorites from '../../services/collectionFavorites';
vi.mock('../../services/imageSharing', async original => ({ ...await original<typeof import('../../services/imageSharing')>(), copySharedImage: vi.fn(async () => {}), downloadSharedImage: vi.fn(async () => {}) }));

vi.mock('../../services/danbooruService', () => ({ danbooruService: { getCoverSet: vi.fn(), getCoverCandidatePage: vi.fn(), getCoverFallback: vi.fn() } }));
vi.mock('../../components/SmartImage', () => ({ ImageActivityContext: React.createContext(true), SmartImage: ({ src, alt, className, onError, onLoad }: { src: string; alt: string; className?: string; onError: () => void; onLoad?: React.ReactEventHandler<HTMLImageElement> }) => <img src={src} alt={alt} className={className} onError={onError} onLoad={onLoad} /> }));
const covers = vi.mocked(danbooruService.getCoverSet);
const pages = vi.mocked(danbooruService.getCoverCandidatePage);
const fallback = vi.mocked(danbooruService.getCoverFallback);
const candidate = (id: number): DanbooruCoverCandidate => ({ id, score: 20, width: 1200, height: 800, previewUrl: `https://cdn.donmai.us/preview/${id}.jpg`, sampleUrl: `https://cdn.donmai.us/sample/${id}.webp`, postUrl: '' });
const set = (candidates = [candidate(1)], hasMore = false, nextPage = 1) => ({ candidates, representative: candidates[0] || null, hasMore, nextPage });
const image = () => screen.getByRole('img') as HTMLImageElement;
const failImage = () => fireEvent.error(image());
it('封面接受瀑布流图片适配类并在加载后回报真实尺寸', async () => {
  const onImageLoad = vi.fn();
  render(<DanbooruCover tag="sizing" kind="artist" alt="封面" imageClassName="h-full w-full object-contain" onImageLoad={onImageLoad} />);
  await waitFor(() => expect(image().src).toBe(candidate(1).sampleUrl));
  expect(image().className).toBe('h-full w-full object-contain');
  Object.defineProperties(image(), { naturalWidth: { configurable: true, value: 1200 }, naturalHeight: { configurable: true, value: 800 } });
  fireEvent.load(image());
  expect(onImageLoad).toHaveBeenCalledWith(1200, 800);
});

it('封面预取和可见性取同批最后记录，先离开后进入仍检索，最后离开时及时取消', async () => {
  const callbacks: IntersectionObserverCallback[] = [];
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) { callbacks.push(callback); }
    observe() {} disconnect() {}
  });
  render(<DanbooruCover tag="synthetic-batched" kind="artist" alt="封面" />);
  expect(covers).not.toHaveBeenCalled();
  const emit = (callback: IntersectionObserverCallback, ...states: boolean[]) => callback(states.map(isIntersecting => ({ isIntersecting } as IntersectionObserverEntry)), {} as IntersectionObserver);
  act(() => { emit(callbacks[0], false, true); emit(callbacks[1], false, true); });
  await waitFor(() => expect(image().src).toBe(candidate(1).sampleUrl));
  const signal = covers.mock.calls[0][2]?.signal;
  act(() => { emit(callbacks[0], true, false); emit(callbacks[1], true, false); });
  expect(signal?.aborted).toBe(true);
});
it('保存封面直接展示，一次翻图才检索并立即显示代表图', async () => {
  covers.mockResolvedValue({ ...set([candidate(1), candidate(2)]), representative: candidate(2) });
  render(<DanbooruCover tag="saved" kind="character" alt="封面" fixedSrc="/api/assets/synthetic" />);
  expect(image().getAttribute('src')).toBe('/api/assets/synthetic');
  expect(covers).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '下一张' }));
  await waitFor(() => expect(image().src).toBe(candidate(2).sampleUrl));
  expect(covers).toHaveBeenCalledTimes(1);
});
it('默认显示来源标记，关闭标记后封面和翻页仍可用', async () => {
  covers.mockResolvedValue(set([candidate(1), candidate(2)]));
  const props = { tag: 'badge', kind: 'character' as const, alt: '封面' };
  const view = render(<DanbooruCover {...props} />);
  await waitFor(() => expect(image().src).toBe(candidate(1).sampleUrl));
  expect(screen.getByText('Danbooru').className).toContain('gallery-cover-source');
  view.rerender(<DanbooruCover {...props} showSourceBadge={false} />);
  expect(screen.queryByText('Danbooru')).toBeNull();
  expect(document.querySelector('.gallery-cover-source')).toBeNull();
  expect(image().src).toBe(candidate(1).sampleUrl);
  fireEvent.click(screen.getByRole('button', { name: '下一张' }));
  await waitFor(() => expect(image().src).toBe(candidate(2).sampleUrl));
});
it('离开视图取消查询和预热，回来保留已选图片且不重新查询', async () => {
  covers.mockResolvedValue(set([candidate(1), candidate(2), candidate(3)]));
  const view = (active: boolean) => <ImageActivityContext.Provider value={active}><DanbooruCover tag="retained" kind="artist" alt="封面" /></ImageActivityContext.Provider>;
  const { rerender } = render(view(true));
  await waitFor(() => expect(image().src).toBe(candidate(1).sampleUrl));
  fireEvent.click(screen.getByRole('button', { name: '下一张' })); expect(image().src).toBe(candidate(2).sampleUrl);
  const signal = covers.mock.calls[0][2]?.signal;
  rerender(view(false)); expect(signal?.aborted).toBe(true);
  rerender(view(true)); await act(async () => {});
  expect(image().src).toBe(candidate(2).sampleUrl); expect(covers).toHaveBeenCalledTimes(1);
  const bodies = vi.mocked(fetch).mock.calls.map(call => JSON.parse(String(call[1]?.body)));
  expect(bodies.some(body => body.cancel === true)).toBe(true);
  expect(bodies.filter(body => body.sources).every(body => body.sources.length === 1 && body.variant.startsWith('thumb-'))).toBe(true);
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')));
  covers.mockResolvedValue(set()); pages.mockResolvedValue({ candidates: [], hasMore: false });
  fallback.mockResolvedValue({ representative: null, candidates: [] });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });
it('词库封面编辑共用操作区，无封面时铅笔仍能打开编辑', async () => {
  covers.mockResolvedValue(set([]));
  const edit = vi.fn();
  const parent = vi.fn();
  render(<div onClick={parent}><DanbooruCover tag="editable" kind="character" alt="角色" onEdit={edit} /></div>);
  await screen.findByText('暂无可用的 Danbooru 封面');
  fireEvent.click(screen.getByRole('button', { name: '编辑信息' }));
  expect(edit).toHaveBeenCalledOnce();
  expect(parent).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: '收藏' })).toBeNull();
});
it('变体收藏保留原Tag和个人配方，名单未就绪时不能降级保存单张', async () => {
  const toggle = vi.spyOn(collectionFavorites, 'toggleCollectionTarget').mockResolvedValue(true);
  try {
    const variants = [{ tag: 'sample (series)', title: '原版' }, { tag: 'sample (skin) (series)', title: '服装' }];
    const props = { tag: variants[0].tag, kind: 'character' as const, alt: '角色', favoriteVariants: variants, favoriteRecipe: { prompt: 'sample (series), custom outfit', negativePrompt: 'bad hands' } };
    const view = render(<DanbooruCover {...props} favoritePending />);
    await waitFor(() => expect(image().src).toBe(candidate(1).sampleUrl));
    const button = screen.getByRole('button', { name: '收藏所有变体' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button);
    expect(toggle).not.toHaveBeenCalled();
    view.rerender(<DanbooruCover {...props} />);
    fireEvent.click(screen.getByRole('button', { name: '收藏所有变体' }));
    await waitFor(() => expect(toggle).toHaveBeenCalledOnce());
    expect(toggle.mock.calls[0][0]).toMatchObject({ sourceType: 'character', sourceId: variants[0].tag, imageId: '1', prompt: props.favoriteRecipe.prompt, negativePrompt: 'bad hands', groupSourceIds: variants.map(item => item.tag), getGroup: expect.any(Function) });
  } finally { toggle.mockRestore(); }
});
it.each(['artist', 'character'] as const)('%s 分享跟随当前候选和加载回退，不操作上一张或已保存封面', async kind => {
  covers.mockResolvedValue(set([candidate(1), candidate(2)]));
  const parent = vi.fn();
  render(<div onClick={parent}><DanbooruCover tag="synthetic" kind={kind} alt="封面" fixedSrc="/api/assets/saved" notify={vi.fn()} /></div>);
  fireEvent.click(screen.getByRole('button', { name: '复制图片' }));
  await waitFor(() => expect(copySharedImage).toHaveBeenLastCalledWith('/api/assets/saved', false));
  fireEvent.click(screen.getByRole('button', { name: '下一张' }));
  await waitFor(() => expect(image().src).toBe(candidate(1).sampleUrl));
  fireEvent.click(screen.getByRole('button', { name: '下一张' }));
  fireEvent.click(screen.getByRole('button', { name: '下载图片' }));
  await waitFor(() => expect(downloadSharedImage).toHaveBeenLastCalledWith(getMobileOriginalUrl(candidate(2).sampleUrl), kind + '-synthetic-2.png', false, undefined, { category: kind === 'artist' ? 'images-generated' : 'images-covers' }));
  failImage();
  fireEvent.click(screen.getByRole('button', { name: '复制图片' }));
  await waitFor(() => expect(copySharedImage).toHaveBeenLastCalledWith(getMobileOriginalUrl(candidate(2).previewUrl), false));
  expect(parent).not.toHaveBeenCalled();
});

it('大图失败先换公开预览，再失败自动换下一候选，上一张不返回坏图', async () => {
  covers.mockResolvedValue(set([candidate(1), candidate(2)]));
  const onCandidateChange = vi.fn();
  render(<DanbooruCover tag="synthetic" kind="artist" alt="封面" onCandidateChange={onCandidateChange} />);
  await waitFor(() => expect(image().src).toBe(candidate(1).sampleUrl));
  failImage(); expect(image().src).toBe(candidate(1).previewUrl);
  expect(onCandidateChange).toHaveBeenLastCalledWith(expect.objectContaining({ sampleUrl: candidate(1).previewUrl }));
  failImage(); await waitFor(() => expect(image().src).toBe(candidate(2).sampleUrl));
  expect((screen.getByRole('button', { name: '上一张' }) as HTMLButtonElement).disabled).toBe(true);
});
it('初次展示使用代表图而非评分第一项，回调与前后翻图对应同一作品', async () => {
  covers.mockResolvedValue({ ...set([candidate(1), candidate(2), candidate(3)]), representative: candidate(2) });
  const onCandidateChange = vi.fn();
  render(<DanbooruCover tag="synthetic" kind="character" alt="封面" onCandidateChange={onCandidateChange} />);
  await waitFor(() => expect(image().src).toBe(candidate(2).sampleUrl));
  expect(onCandidateChange).toHaveBeenLastCalledWith(expect.objectContaining({ id: 2, sampleUrl: candidate(2).sampleUrl, width: 1200, height: 800 }));
  fireEvent.click(screen.getByRole('button', { name: '下一张' }));
  expect(image().src).toBe(candidate(3).sampleUrl);
  fireEvent.click(screen.getByRole('button', { name: '上一张' }));
  expect(image().src).toBe(candidate(2).sampleUrl);
  fireEvent.click(screen.getByRole('button', { name: '上一张' }));
  expect(image().src).toBe(candidate(1).sampleUrl);
});
it('代表图加载失败仍保留其他候选，回退和翻页不丢图', async () => {
  covers.mockResolvedValue({ ...set([candidate(2), candidate(1), candidate(3)]), representative: candidate(2) });
  render(<DanbooruCover tag="synthetic" kind="character" alt="封面" />);
  await waitFor(() => expect(image().src).toBe(candidate(2).sampleUrl));
  failImage(); expect(image().src).toBe(candidate(2).previewUrl);
  failImage(); await waitFor(() => expect(image().src).toBe(candidate(1).sampleUrl));
  fireEvent.click(screen.getByRole('button', { name: '下一张' }));
  expect(image().src).toBe(candidate(3).sampleUrl);
});
it('已保存封面优先展示，失效后仅在本次展示回退，不改写原资料', async () => {
  render(<DanbooruCover tag="synthetic" kind="character" alt="封面" fixedSrc="/api/images/synthetic-original" />);
  await screen.findByText('已保存封面');
  expect(image().getAttribute('src')).toBe('/api/images/synthetic-original');
  failImage(); await waitFor(() => expect(image().src).toBe(candidate(1).sampleUrl));
  expect(screen.queryByText('已保存封面')).toBeNull();
  expect(pages).not.toHaveBeenCalled();
});
it('空首屏提供继续查找，从服务记录的页码补读并跳过空页', async () => {
  covers.mockResolvedValue(set([], true, 4));
  pages.mockResolvedValueOnce({ candidates: [], hasMore: true }).mockResolvedValueOnce({ candidates: [candidate(5)], hasMore: false });
  render(<DanbooruCover tag="synthetic" kind="character" alt="封面" />);
  fireEvent.click(await screen.findByRole('button', { name: '继续查找封面' }));
  await waitFor(() => expect(image().src).toBe(candidate(5).sampleUrl));
  expect(pages.mock.calls.map(call => call.slice(0, 3))).toEqual([['synthetic', 'character', 4], ['synthetic', 'character', 5]]);
  expect(pages.mock.calls.every(call => call[3]?.signal instanceof AbortSignal)).toBe(true);
});
it('坏图后的自动补页最多三页，不进入无界请求循环', async () => {
  const broken = { ...candidate(1), previewUrl: candidate(1).sampleUrl };
  covers.mockResolvedValue(set([broken], true));
  pages.mockResolvedValue({ candidates: [], hasMore: true });
  render(<DanbooruCover tag="synthetic" kind="artist" alt="封面" />);
  await waitFor(() => expect(image().src).toBe(broken.sampleUrl));
  failImage();
  await waitFor(() => expect(pages).toHaveBeenCalledTimes(3));
  expect(await screen.findByText('封面图片加载失败')).toBeTruthy();
  expect(screen.getByRole('button', { name: '重试加载封面' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '继续查找封面' })).toBeTruthy();
  expect(fallback).toHaveBeenCalledTimes(1);
});

it.each(['artist', 'character'] as const)('%s 的全部图片失效后补查最新作品，同一作品更新地址且不重复补查', async kind => {
  const broken = { ...candidate(1), previewUrl: candidate(1).sampleUrl };
  const fresh = { ...candidate(1), sampleUrl: 'https://cdn.donmai.us/sample/fresh.webp' };
  covers.mockResolvedValue(set([broken]));
  fallback.mockResolvedValue({ representative: fresh, candidates: [fresh, candidate(2)] });
  render(<DanbooruCover tag="synthetic" kind={kind} alt="封面" />);
  await waitFor(() => expect(image().src).toBe(broken.sampleUrl));
  failImage(); await waitFor(() => expect(image().src).toBe(fresh.sampleUrl));
  expect(pages).not.toHaveBeenCalled();
  expect(fallback).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: '下一张' }));
  expect(image().src).toBe(candidate(2).sampleUrl);
  fireEvent.click(screen.getByRole('button', { name: '上一张' }));
  expect(image().src).toBe(fresh.sampleUrl);
  failImage(); expect(image().src).toBe(fresh.previewUrl);
  failImage(); await waitFor(() => expect(image().src).toBe(candidate(2).sampleUrl));
  failImage(); expect(image().src).toBe(candidate(2).previewUrl);
  failImage(); expect(await screen.findByText('封面图片加载失败')).toBeTruthy();
  expect(fallback).toHaveBeenCalledTimes(1);
});

it('图片失败的最新兜底不覆盖评分游标，继续翻图从第四评分页读取', async () => {
  const broken = { ...candidate(1), previewUrl: candidate(1).sampleUrl };
  covers.mockResolvedValue(set([broken], true));
  pages.mockResolvedValue({ candidates: [], hasMore: true });
  fallback.mockResolvedValue({ representative: candidate(2), candidates: [candidate(2)] });
  render(<DanbooruCover tag="synthetic" kind="character" alt="封面" />);
  await waitFor(() => expect(image().src).toBe(broken.sampleUrl));
  failImage(); await waitFor(() => expect(image().src).toBe(candidate(2).sampleUrl));
  expect(pages.mock.calls.map(call => call[2])).toEqual([1, 2, 3]);
  pages.mockResolvedValue({ candidates: [candidate(3)], hasMore: false });
  fireEvent.click(screen.getByRole('button', { name: '下一张' }));
  await waitFor(() => expect(image().src).toBe(candidate(3).sampleUrl));
  expect(pages.mock.calls[3][2]).toBe(4);
  expect(fallback).toHaveBeenCalledTimes(1);
});

it('初次查找已兜底时不重复查询，评分补页遇到限流也不切换排序', async () => {
  const broken = { ...candidate(1), previewUrl: candidate(1).sampleUrl };
  covers.mockResolvedValue({ ...set([broken]), latestFallbackTried: true });
  const { rerender } = render(<DanbooruCover tag="already" kind="character" alt="封面" />);
  await waitFor(() => expect(image().src).toBe(broken.sampleUrl));
  failImage(); expect(await screen.findByText('封面图片加载失败')).toBeTruthy();
  expect(fallback).not.toHaveBeenCalled();
  covers.mockResolvedValue(set([broken], true));
  pages.mockRejectedValue(new Error('Danbooru 429'));
  rerender(<DanbooruCover tag="busy" kind="character" alt="封面" />);
  await waitFor(() => expect(image().src).toBe(broken.sampleUrl));
  failImage(); expect(await screen.findByText('Danbooru 请求过于频繁，请稍后重试')).toBeTruthy();
  expect(pages).toHaveBeenCalledTimes(1);
  expect(fallback).not.toHaveBeenCalled();
});

it('更换 Tag 取消兜底请求，迟到的最新作品不能污染新卡片', async () => {
  const broken = { ...candidate(1), previewUrl: candidate(1).sampleUrl };
  covers.mockResolvedValueOnce(set([broken])).mockResolvedValueOnce(set([candidate(9)]));
  let finish!: (result: { representative: DanbooruCoverCandidate; candidates: DanbooruCoverCandidate[] }) => void;
  fallback.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const { rerender } = render(<DanbooruCover tag="old" kind="artist" alt="封面" />);
  await waitFor(() => expect(image().src).toBe(broken.sampleUrl));
  failImage(); await waitFor(() => expect(fallback).toHaveBeenCalledTimes(1));
  const signal = fallback.mock.calls[0][2]?.signal;
  rerender(<DanbooruCover tag="new" kind="artist" alt="封面" />);
  await waitFor(() => expect(image().src).toBe(candidate(9).sampleUrl));
  expect(signal?.aborted).toBe(true);
  await act(async () => finish({ representative: candidate(2), candidates: [candidate(2)] }));
  expect(image().src).toBe(candidate(9).sampleUrl);
});

it('离开视图取消未完成兜底，回来继续查找而不永久标记为已查', async () => {
  const broken = { ...candidate(1), previewUrl: candidate(1).sampleUrl };
  covers.mockResolvedValue(set([broken]));
  let finish!: (result: { representative: DanbooruCoverCandidate; candidates: DanbooruCoverCandidate[] }) => void;
  fallback.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
    .mockResolvedValue({ representative: candidate(3), candidates: [candidate(3)] });
  const view = (active: boolean) => <ImageActivityContext.Provider value={active}><DanbooruCover tag="retained" kind="artist" alt="封面" /></ImageActivityContext.Provider>;
  const { rerender } = render(view(true));
  await waitFor(() => expect(image().src).toBe(broken.sampleUrl));
  failImage(); await waitFor(() => expect(fallback).toHaveBeenCalledTimes(1));
  const signal = fallback.mock.calls[0][2]?.signal;
  rerender(view(false)); expect(signal?.aborted).toBe(true);
  await act(async () => finish({ representative: candidate(2), candidates: [candidate(2)] }));
  expect(screen.queryByRole('img')).toBeNull();
  rerender(view(true)); await waitFor(() => expect(image().src).toBe(candidate(3).sampleUrl));
  expect(fallback).toHaveBeenCalledTimes(2);
  expect(covers).toHaveBeenCalledTimes(1);
});

it('连续请求失败显示连接错误，手动重试成功后恢复，不误报无封面', async () => {
  vi.useFakeTimers();
  covers.mockRejectedValue(new Error('network failed'));
  render(<DanbooruCover tag="synthetic" kind="artist" alt="封面" />);
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(covers).toHaveBeenCalledTimes(2);
  expect(screen.getByText('暂时无法读取 Danbooru 封面，请重试')).toBeTruthy();
  expect(screen.queryByText('暂无可用的 Danbooru 封面')).toBeNull();
  covers.mockResolvedValue(set([candidate(7)]));
  fireEvent.click(screen.getByRole('button', { name: '重试加载封面' }));
  await act(async () => {});
  expect(image().src).toBe(candidate(7).sampleUrl);
  expect(screen.queryByText('暂时无法读取 Danbooru 封面，请重试')).toBeNull();
});

it.each([
  [403, 'DANBOORU_CHALLENGE', 'Danbooru 要求网站验证'],
  [429, 'DANBOORU_RATE_LIMIT', 'Danbooru 请求过于频繁'],
  [502, 'DANBOORU_NETWORK_ERROR', '连接 Danbooru 失败，请稍后重试'],
])('结构化失败 %s 立即显示实际原因，不叠加后台的三次重试', async (status, code, message) => {
  vi.useFakeTimers(); covers.mockRejectedValue(new ApiError(String(message), Number(status), String(code)));
  render(<DanbooruCover tag="blocked" kind="artist" alt="封面" />);
  await act(async () => {});
  expect(screen.getByText(String(message))).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(covers).toHaveBeenCalledTimes(1); expect(screen.queryByText('暂无可用的 Danbooru 封面')).toBeNull();
});

it('真实空结果仍显示无封面，429 限流可辨认且不无限重试', async () => {
  vi.useFakeTimers();
  covers.mockRejectedValue(new Error('Danbooru 429'));
  const { rerender } = render(<DanbooruCover tag="busy" kind="character" alt="封面" />);
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(screen.getByText('Danbooru 请求过于频繁，请稍后重试')).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(covers).toHaveBeenCalledTimes(2);
  covers.mockResolvedValue(set([]));
  rerender(<DanbooruCover tag="empty" kind="character" alt="封面" />);
  await act(async () => {});
  expect(screen.getByText('暂无可用的 Danbooru 封面')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '重试加载封面' })).toBeNull();
});
it('更换 Tag 后，旧候选翻页的迟到结果和结束状态不能污染新卡片', async () => {
  covers.mockResolvedValueOnce(set([], true, 4)).mockResolvedValueOnce(set([candidate(9)]));
  let finish!: (result: { candidates: DanbooruCoverCandidate[]; hasMore: boolean }) => void;
  pages.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const { rerender } = render(<DanbooruCover tag="old" kind="artist" alt="封面" />);
  fireEvent.click(await screen.findByRole('button', { name: '继续查找封面' }));
  rerender(<DanbooruCover tag="new" kind="artist" alt="封面" />);
  await waitFor(() => expect(image().src).toBe(candidate(9).sampleUrl));
  await act(async () => finish({ candidates: [candidate(4)], hasMore: true }));
  expect(image().src).toBe(candidate(9).sampleUrl);
});

it('附近卡片进入屏幕后提级且不重启查询，只为可见卡片预热下一张', async () => {
  const observers: Array<(entries: unknown[]) => void> = [];
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: (entries: unknown[]) => void) { observers.push(callback); }
    observe() {} disconnect() {}
  });
  covers.mockResolvedValue(set([candidate(1), candidate(2)]));
  render(<DanbooruCover tag="nearby" kind="character" alt="封面" />);
  expect(covers).not.toHaveBeenCalled();
  act(() => observers[0]([{ isIntersecting: true }]));
  await waitFor(() => expect(image().src).toBe(candidate(1).sampleUrl));
  const options = covers.mock.calls[0][2]!;
  expect(options.priority!()).toBeGreaterThanOrEqual(1000);
  const queued = () => vi.mocked(fetch).mock.calls.map(call => JSON.parse(String(call[1]?.body))).filter(body => body.sources);
  expect(queued()).toHaveLength(0);
  act(() => observers[1]([{ isIntersecting: true }]));
  expect(options.priority!()).toBe(0); expect(options.signal!.aborted).toBe(false);
  expect(covers).toHaveBeenCalledTimes(1); expect(queued()).toHaveLength(1);
  act(() => observers[1]([{ isIntersecting: false, boundingClientRect: { top: 950, bottom: 1200 }, rootBounds: { top: 0, bottom: 900 } }]));
  expect(options.priority!()).toBe(1050); expect(options.signal!.aborted).toBe(false);
  // 可见性抖动但目标候选与档位未变时，不重复发送 cancel + enqueue 预热请求。
  act(() => observers[1]([{ isIntersecting: true }]));
  expect(queued()).toHaveLength(1);
  act(() => observers[0]([{ isIntersecting: false }]));
  expect(options.signal!.aborted).toBe(true);
});

// 收藏服务的持久化与并发在 services 定向测试中验证，这里隔离页面副作用。
vi.mock('../../services/collectionFavorites', async original => ({
  ...await original<typeof import('../../services/collectionFavorites')>(),
  ensureCollection: vi.fn(async () => {}), loadCollection: vi.fn(async () => []),
  subscribeCollection: () => () => {}, collectionRevision: () => 0, collectionTargetActive: () => false,
  toggleCollectionTarget: vi.fn(async () => true), syncHistoryCollectionFavorites: vi.fn(async () => {}),
}));

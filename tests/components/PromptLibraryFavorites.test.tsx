// @vitest-environment jsdom
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openDirectoryPicker, pickDirectoryOption } from '../support/directoryPicker';
import type { Inspiration, PromptChain } from '../../types';
import { PromptLibraryBrowser } from '../../components/PromptLibraryBrowser';
import { ConfirmDialogProvider } from '../../components/ConfirmDialog';
import { createCombinationData, createFragmentData } from '../../services/promptLibraryEntries';

const collection = vi.hoisted(() => ({ items: [] as Inspiration[], listeners: new Set<() => void>(), ensure: vi.fn(async () => {}) }));
vi.mock('../../services/collectionFavorites', () => ({
  collectionSnapshot: () => collection.items,
  subscribeCollection: (listener: () => void) => { collection.listeners.add(listener); return () => collection.listeners.delete(listener); },
  ensureCollection: collection.ensure,
}));
vi.mock('../../components/ImageShareActions', () => ({ IMAGE_CARD_ACTION_CLASS: '', IMAGE_CARD_ACTION_TONE: { save: '', delete: '', primary: '' }, ImageShareActions: () => null, ImageShareOverlay: () => null }));
vi.mock('../../components/HistoryImagePicker', () => ({ HistoryImagePicker: () => null }));
vi.mock('../../services/promptLibraryUsage', () => ({
  PROMPT_LIBRARY_USAGE_PAGE_SIZE: 24, PROMPT_LIBRARY_USAGE_PREVIEW_SIZE: 6,
  fetchPromptLibraryUsageSummary: async () => ({ items: [], linkedImages: 0, entries: 0 }),
  fetchPromptLibraryUsageImages: async () => ({ items: [], count: 0 }),
}));
const directories = { revision: 1, nodes: [{ id: 'clothes', parentId: null, name: '服装' }] };
const fragment = (id: string, name: string) => ({ id, ...createFragmentData(name, name, 'wardrobe'), previewImage: '/current/' + id, params: { _promptLibraryDirectoryIds: ['clothes'] } }) as PromptChain;
const chains = [fragment('first', '红衣'), fragment('second', '蓝衣'),
  { id: 'combo', ...createCombinationData('组合一', { scene: { kind: 'scene', text: 'garden', filled: true } }), previewImage: '/current/combo', tags: ['花园'] } as PromptChain];
const saved = (id: string, sourceId?: string, extra = {}) => ({ id, sourceType: 'other', sourceId, imageUrl: '/old/' + id, ...extra }) as Inspiration;
const notify = vi.fn();
function Browser() {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  // 浏览页内的封面与删除动作会走共用确认框，测试也必须在 Provider 内渲染。
  return <ConfirmDialogProvider><div ref={setSlot} /><PromptLibraryBrowser chains={chains} directories={directories} toolbarSlot={slot} onUse={vi.fn()} onOpen={vi.fn()} notify={notify} /></ConfirmDialogProvider>;
}
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('nai-prompt-library-directories-expanded', 'true');
  localStorage.setItem('nai-prompt-library-combination-categories-expanded', 'true');
  collection.ensure.mockReset().mockResolvedValue(undefined);
  collection.items = [saved('old-first', 'first'), saved('duplicate-first', 'first'), saved('archived-second', 'second', { archived: true }), saved('old-combo', 'combo'), saved('deleted', 'gone')];
  vi.stubGlobal('ResizeObserver', class { constructor(private callback: ResizeObserverCallback) {} observe(target: Element) { if (target.classList.contains('chain-masonry')) this.callback([{ target, contentRect: { width: 800 } } as ResizeObserverEntry], this as unknown as ResizeObserver); } unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const toggleFilterFavorites = () => {
  const trigger = screen.getByRole('button', { name: /^筛选/ });
  if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('button', { name: '只看收藏' }));
};

it('片段与组合只看收藏按原对象去重，支持与目录和分类叠加，取消收藏即时更新', async () => {
  const view = render(<Browser />);
  await waitFor(() => expect(collection.ensure).toHaveBeenCalled());
  expect(screen.queryByRole('button', { name: '收藏' })).toBeNull();
  expect(openDirectoryPicker('选择文件夹').queryByRole('option', { name: /^收藏/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  pickDirectoryOption('选择文件夹', 'items:clothes');
  expect(screen.getByRole('button', { name: '查看红衣' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '查看蓝衣' })).toBeTruthy();
  toggleFilterFavorites();
  expect(screen.getByRole('button', { name: '查看红衣' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '查看蓝衣' })).toBeNull();
  expect(screen.getByRole('button', { name: '收起文件夹' }).title).toContain('服装');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '蓝衣' } });
  expect(screen.queryByRole('button', { name: '查看红衣' })).toBeNull();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
  const sheet = openDirectoryPicker('选择文件夹');
  fireEvent.click(sheet.getByRole('tab', { name: '组合' }));
  fireEvent.click(sheet.getByRole('option', { name: (_, element) => element.getAttribute('data-value') === 'saved:*' }));
  pickDirectoryOption('选择文件夹', 'saved:');
  toggleFilterFavorites();
  expect(screen.getByRole('button', { name: '查看组合一' })).toBeTruthy();
  act(() => { collection.items = collection.items.map(item => item.sourceId === 'combo' ? { ...item, archived: true } : item); collection.listeners.forEach(listener => listener()); });
  expect(screen.queryByRole('button', { name: '查看组合一' })).toBeNull();
  toggleFilterFavorites();
  expect(screen.getByRole('button', { name: '查看组合一' })).toBeTruthy();
  view.unmount();
  expect(collection.listeners.size).toBe(0);
});

it('仅缺来源身份的旧收藏回退图片地址，明确属于其它对象的图片不串收藏', async () => {
  collection.items = [saved('legacy', undefined, { imageUrl: chains[0].previewImage }), saved('someone-else', 'other-object', { imageUrl: chains[1].previewImage })];
  render(<Browser />);
  await waitFor(() => expect(collection.ensure).toHaveBeenCalled());
  toggleFilterFavorites();
  expect(screen.getByRole('button', { name: '查看红衣' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '查看蓝衣' })).toBeNull();
  expect(JSON.parse(localStorage.getItem('nai-prompt-library-browse')!).directoryIds).toEqual([]);
});

it('收藏读取失败明确显示失败，不显示零匹配', async () => {
  collection.ensure.mockRejectedValue(new Error('synthetic failure'));
  render(<Browser />);
  toggleFilterFavorites();
  expect(await screen.findByText('收藏库加载失败，请稍后重试')).toBeTruthy();
  expect(screen.queryByText('没有匹配的提示词')).toBeNull();
});

it('首次读取失败后共享收藏成功更新快照，重新核实并恢复真实收藏', async () => {
  collection.ensure.mockRejectedValueOnce(new Error('synthetic failure'));
  render(<Browser />);
  toggleFilterFavorites();
  await screen.findByText('收藏库加载失败，请稍后重试');
  expect(collection.ensure).toHaveBeenCalledTimes(1);
  act(() => { collection.items = [saved('fresh-first', 'first')]; collection.listeners.forEach(listener => listener()); });
  await waitFor(() => expect(screen.getByRole('button', { name: '查看红衣' })).toBeTruthy());
  expect(screen.queryByText('收藏库加载失败，请稍后重试')).toBeNull();
  expect(collection.ensure).toHaveBeenCalledTimes(2);
});

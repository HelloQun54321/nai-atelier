// @vitest-environment jsdom
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { directoryPickerValue, openDirectoryPicker, pickDirectoryOption } from '../support/directoryPicker';
beforeEach(() => vi.stubGlobal('ResizeObserver', class { constructor(private callback: ResizeObserverCallback) {} observe(target: Element) { if (target.classList.contains('chain-masonry')) this.callback([{ target, contentRect: { width: 800 } } as ResizeObserverEntry], this as unknown as ResizeObserver); } unobserve() {} disconnect() {} }));
import type { PromptChain } from '../../types';
import { PromptBrowseHighlight, PromptLibraryBrowser, type PromptLibraryBrowserProps } from '../../components/PromptLibraryBrowser';
import { ConfirmDialogProvider } from '../../components/ConfirmDialog';
import { createAssembledCombinationData, createCombinationData, createFragmentData, createRawCombinationData } from '../../services/promptLibraryEntries';
import { prepareCollectedPrompt } from '../../services/collectedPrompt';
import { longPress } from '../support/touchEvents';
import { mockGalleryGeometry } from '../support/galleryGeometry';
import { endSidebarTransition } from '../../services/sidebarTransition';
const wrap = (ui: React.ReactNode) => <ConfirmDialogProvider>{ui}</ConfirmDialogProvider>;

vi.mock('../../components/SmartImage', async importOriginal => ({ ...await importOriginal<typeof import('../../components/SmartImage')>(), SmartImage: ({ src, alt, className, containerClassName = 'relative h-full w-full overflow-hidden' }: { src: string; alt: string; className?: string; containerClassName?: string }) => <div className={containerClassName}><img src={src} alt={alt} className={className} /></div> }));
vi.mock('../../components/ImageShareActions', async importOriginal => ({ ...await importOriginal<typeof import('../../components/ImageShareActions')>(), ImageShareActions: ({ favorite, showTransfer = true }: { favorite: { sourceType: string; sourceId: string }; showTransfer?: boolean }) => <div data-card-action="true" data-testid="image-share" data-source-type={favorite.sourceType} data-source-id={favorite.sourceId} data-show-transfer={showTransfer ? '1' : '0'} onClick={event => event.stopPropagation()}><button aria-label="收藏">收藏</button>{showTransfer && <><button aria-label="下载图片">下载</button><button aria-label="复制图片">复制图</button></>}</div> }));
const entries = [
  { id: 'dress', ...createFragmentData('night dress', '礼服', 'wardrobe'), params: { _promptLibraryPurposes: ['clothing', 'time'] }, tags: ['晚间', '正式'] },
  { id: 'raw', ...prepareCollectedPrompt('night garden', '花园'), tags: ['晚间'] },
] as PromptChain[];
beforeEach(() => localStorage.clear());
afterEach(() => { endSidebarTransition(); cleanup(); delete document.documentElement.dataset.galleryFrostedCaption; });
const use = vi.fn(); const edit = vi.fn();

it('条目读取状态：主浏览延迟和失败不显示空库，成功空库与缓存刷新分别展示', () => {
  const retry = vi.fn();
  const page = (chains: PromptChain[], chainsLoading = false, chainsError = '') => wrap(<PromptLibraryBrowser chains={chains} chainsLoading={chainsLoading} chainsError={chainsError} onRetryChains={retry} toolbarSlot={null} onUse={use} onOpen={edit} notify={vi.fn()} />);
  const view = render(page([], true));
  expect(screen.getByText('加载中…')).toBeTruthy();
  expect(screen.queryByText('提示词库还是空的')).toBeNull();
  view.rerender(page([], false, '读取提示词库失败'));
  expect(screen.getByRole('alert').textContent).toContain('读取提示词库失败');
  fireEvent.click(screen.getByRole('button', { name: '重试' })); expect(retry).toHaveBeenCalledOnce();
  expect(screen.queryByText('提示词库还是空的')).toBeNull();
  view.rerender(page([])); expect(screen.getByText('提示词库还是空的')).toBeTruthy();
  view.rerender(page(entries, true)); expect(screen.getByRole('button', { name: '查看礼服' })).toBeTruthy();
  expect(screen.queryByText('加载中…')).toBeNull();
  view.rerender(page(entries, false, '读取提示词库失败')); expect(screen.getByRole('button', { name: '查看礼服' })).toBeTruthy();
});
const Harness = ({ chains = entries, notify = vi.fn(), ...props }: Partial<Pick<PromptLibraryBrowserProps, 'chains' | 'focusEntryId' | 'renderEntryEditor' | 'categoryNames' | 'categoryTree' | 'categoriesBusy' | 'onCreateCategory' | 'onUpdateCategory' | 'onDeleteCategory' | 'onMoveCombinationsToCategory' | 'directories' | 'onCreateDirectory' | 'onRenameDirectory' | 'onDeleteDirectory' | 'onMoveDirectory' | 'directoriesBusy' | 'onCapture' | 'onExtract' | 'categoryChange' | 'onUpdateTags' | 'onRenameChain' | 'onSaveCombination' | 'onDelete' | 'onClearCover' | 'onBulkDelete' | 'onMoveEntriesToDirectory' | 'onBatchUpdateDirectories' | 'onBatchUpdateTags' | 'notify'>>) => {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  return wrap(<><div ref={setSlot} data-toolbar-caption-host /><PromptLibraryBrowser {...props} chains={chains} toolbarSlot={slot} onUse={use} onOpen={edit} notify={notify} /></>);
};
const ensureNavOpen = () => {
  const expand = screen.queryByRole('button', { name: '展开文件夹' });
  if (expand) fireEvent.click(expand);
  return screen.getByRole('complementary', { name: '提示词文件夹导航' });
};
const selectDriveTab = (scope: 'items' | 'saved') => {
  const nav = ensureNavOpen();
  const tab = within(nav).getByRole('tab', { name: scope === 'items' ? '片段' : '组合' });
  if (tab.getAttribute('aria-selected') !== 'true') fireEvent.click(tab);
  return nav;
};
const driveSection = (scope: 'items' | 'saved') => within(selectDriveTab(scope)).getByRole('region', { name: scope === 'items' ? '片段' : '组合' });
const currentScope = () => {
  const nav = document.querySelector('[data-directory-selected]');
  const val = nav?.getAttribute('data-directory-selected') || '';
  if (val.startsWith('saved:')) return 'saved';
  if (val.startsWith('items:')) return 'items';
  return screen.getByRole('button', { name: /展开文件夹|收起文件夹/ }).title.includes('组合') ? 'saved' : 'items';
};
const switchScope = (scope: 'items' | 'saved') => {
  const wasCollapsed = Boolean(screen.queryByRole('button', { name: '展开文件夹' }));
  selectDriveTab(scope);
  if (wasCollapsed) fireEvent.click(screen.getByRole('button', { name: '收起文件夹' }));
};
const pickDriveOption = (scope: 'items' | 'saved', value: string) => {
  const dialog = openDirectoryPicker('选择文件夹');
  const tab = dialog.getByRole('tab', { name: scope === 'items' ? '片段' : '组合' });
  if (tab.getAttribute('aria-selected') !== 'true') fireEvent.click(tab);
  fireEvent.click(dialog.getByRole('option', { name: (_, element) => element.getAttribute('data-value') === value }));
};
const customCharacter = (id: string, name: string) => ({ id, type: 'character', name, tags: [] } as unknown as PromptChain);
const categoryCombo = (id: string, name: string, tags: string[], prompt = 'night garden') => ({ id, ...createCombinationData(name, { scene: { kind: 'scene', text: prompt, filled: true } }, tags) }) as PromptChain;

it('已选详情遇到主动搜索从顶部显示，旧作品锚点不抢回位置', async () => {
  render(<Harness chains={[entries[0], { ...entries[0], id: 'second', name: '另一条礼服' }]} />);
  const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-gallery-work-id]'));
  const { root } = mockGalleryGeometry(cards);
  fireEvent.click(screen.getByRole('button', { name: '查看礼服' }));
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)); });
  expect(root.scrollTop).toBeGreaterThan(0);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '礼服' } });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)); });
  expect(root.scrollTop).toBe(0);
  expect(screen.getByRole('complementary', { name: '礼服' })).toBeTruthy();
});

it('默认片段，顶栏移除分区切换与范围下拉，抽屉顶部固定切盘保留查询并正确取用', () => {
  const combo = { id: 'combo', ...createCombinationData('夜间组合', { scene: { kind: 'scene', filled: true, text: 'night sky' } }) } as PromptChain;
  render(<Harness chains={[...entries, combo]} />);
  expect(currentScope()).toBe('items');
  const toolbarHost = document.querySelector('[data-toolbar-caption-host]') as HTMLElement;
  expect(within(toolbarHost).queryByRole('tablist', { name: '提示词库分区' })).toBeNull();
  expect(screen.queryByRole('combobox', { name: '提示词库范围' })).toBeNull();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'night' } });
  expect(document.querySelectorAll('[data-prompt-library-entry]')).toHaveLength(2);
  expect(document.querySelector('[data-prompt-library-entry="raw"]')).not.toBeNull();
  switchScope('saved');
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('night');
  fireEvent.click(screen.getByRole('button', { name: '查看夜间组合' }));
  const detail = screen.getByRole('complementary', { name: '夜间组合' });
  expect(within(detail).getByRole('button', { name: '复制提示词' }).getAttribute('data-tone')).toBe('ghost');
  expect(within(detail).queryByRole('button', { name: '编辑' })).toBeNull();
  expect(within(detail).getByRole('button', { name: '送到实验室' }).getAttribute('data-tone')).toBe('ghost');
  fireEvent.click(within(detail).getByRole('button', { name: '送到实验室' })); expect(use).toHaveBeenLastCalledWith(combo);
  fireEvent.click(within(detail).getByRole('button', { name: '更多操作' }));
  expect(screen.getByRole('dialog', { name: '更多操作' })).toBeTruthy();
  // 切回片段详情仍通过编辑入口透传编辑回调。
  switchScope('items');
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('night');
  fireEvent.click(screen.getByRole('button', { name: '查看礼服' }));
  const fragmentDetail = screen.getByRole('complementary', { name: '礼服' });
  expect(within(fragmentDetail).queryByRole('button', { name: '送到实验室' })).toBeNull();
  fireEvent.click(within(fragmentDetail).getByRole('button', { name: '编辑' })); expect(edit).toHaveBeenLastCalledWith(entries[0]);
});

it('带封面详情沿用图库侧栏，图片外层按内容收缩，关闭后保留列表与位置', () => {
  const covered = { ...entries[0], previewImage: '/api/assets/synthetic-cover.png' };
  render(<Harness chains={[covered]} />);
  const scroll = document.querySelector('.workspace-scroll-viewport') as HTMLDivElement;
  scroll.scrollTop = 130; fireEvent.scroll(scroll);
  fireEvent.click(screen.getByRole('button', { name: '查看礼服' }));
  const detail = screen.getByRole('complementary', { name: '礼服' });
  const split = detail.parentElement!;
  expect(split).toBe(scroll.parentElement);
  expect(split.classList.contains('lg:grid-cols-[minmax(0,1fr)_460px]')).toBe(true);
  expect(detail.classList.contains('fixed')).toBe(true);
  expect(detail.classList.contains('lg:static')).toBe(true);
  expect(within(detail).getByRole('button', { name: '查看封面原图' })).toBeTruthy();
  const image = within(detail).getByRole('img', { name: '礼服' });
  expect(image).toBeTruthy();
  expect(image.closest('.rounded-2xl')).toBeTruthy();
  expect(within(detail).getByText('night dress')).toBeTruthy();
  expect(within(detail).getByRole('button', { name: '下载图片' })).toBeTruthy();
  expect(within(detail).getByRole('button', { name: '复制图片' })).toBeTruthy();
  fireEvent.click(within(detail).getByRole('button', { name: '查看封面原图' }));
  expect(screen.getByRole('dialog', { name: '图片预览' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '放大图片' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '返回图片详情' }));
  expect(screen.queryByRole('dialog', { name: '图片预览' })).toBeNull();
  expect(scroll.scrollTop).toBe(130);
  fireEvent.click(within(detail).getByRole('button', { name: '关闭' }));
  expect(screen.queryByRole('complementary', { name: '礼服' })).toBeNull();
  expect(document.querySelector('.workspace-scroll-viewport')).toBe(scroll);
  expect(scroll.scrollTop).toBe(130);
  expect(split.classList.contains('lg:grid-cols-[minmax(0,1fr)_460px]')).toBe(false);
});

it('新目录组合展示路径正文负面与约束，没有封面不预留图片区，旧组合继续展示', () => {
  const combo = { id: 'dynamic', ...createCombinationData('目录组合', {
    'directory:person-wardrobe': { kind: 'directory:person-wardrobe', directoryId: 'person-wardrobe', directoryName: '服饰穿搭', directoryPath: ['人物整体', '服饰穿搭'], scope: 'character', filled: true, text: 'winter coat', negative: 'summer dress', constraintNotes: '保留围巾' },
    scene: { kind: 'scene', filled: true, text: 'snowy street', negative: 'beach' },
  }) } as PromptChain;
  render(<Harness chains={[combo]} focusEntryId="dynamic" />);
  const detail = screen.getByRole('complementary', { name: '目录组合' });
  expect(within(detail).queryByRole('img')).toBeNull();
  expect(within(detail).queryByRole('button', { name: '编辑目录组合' })).toBeNull();
  for (const text of ['人物整体 / 服饰穿搭', 'winter coat', '负面提示词：summer dress', '保留围巾', 'snowy street', '负面提示词：beach']) expect(within(detail).getByText(text)).toBeTruthy();
  expect(within(detail).getByRole('button', { name: '复制提示词' })).toBeTruthy();
  expect(within(detail).getByRole('button', { name: '更多操作' })).toBeTruthy();
  expect(within(detail).queryByRole('button', { name: '编辑' })).toBeNull();
});

it('组合无可用快照内容时详情回退展示原文，不留空白侧栏', () => {
  const combo = {
    id: 'plain', name: '纯文组合', type: 'preset', basePrompt: 'moon garden, soft light', negativePrompt: 'blurry', description: '手写备注', tags: ['角色'],
    params: { _rollContentSnapshot: { format: 'nai-roll-content', version: 1 } },
  } as unknown as PromptChain;
  render(<Harness chains={[combo]} />);
  switchScope('saved');
  fireEvent.click(screen.getByRole('button', { name: '查看纯文组合' }));
  const detail = screen.getByRole('complementary', { name: '纯文组合' });
  expect(within(detail).getByText('moon garden, soft light')).toBeTruthy();
  expect(within(detail).getByText('blurry')).toBeTruthy();
  expect(within(detail).getByText('手写备注')).toBeTruthy();
});

it.each(['auto', 4])('列数偏好%s：详情打开且容器变窄时按真实宽度收敛列数，避免卡片被压扁且不改偏好', desktopColumns => {
  const preferences = JSON.stringify({ layout: 'masonry', columns: 2, desktopColumns });
  localStorage.setItem('nai_mobile_image_display', preferences);
  const resizes = new Map<object, (width: number) => void>();
  const resize = (width: number) => resizes.forEach(callback => callback(width));
  const OriginalObserver = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) { this.callback = callback; }
    observe(target: Element) {
      if (target.classList.contains('chain-masonry')) this.callback([{ target, contentRect: { width: 900 } } as ResizeObserverEntry], this as unknown as ResizeObserver);
      if (target.classList.contains('workspace-scroll-viewport')) resizes.set(this, width => this.callback([{ target, contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver));
    }
    disconnect() { resizes.delete(this); }
    unobserve() { resizes.delete(this); }
  } as unknown as typeof ResizeObserver;
  const view = render(<Harness />);
  try {
    const grid = document.querySelector<HTMLElement>('.chain-masonry')!;
    act(() => resize(900));
    expect(grid.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))');
    expect(localStorage.getItem('nai_mobile_image_display')).toBe(preferences);
    // 打开详情面板并模拟目录树+460px详情同开导致的容器骤缩：列数应实时收敛防止单字宽压扁。
    fireEvent.click(screen.getByRole('button', { name: '查看礼服' }));
    act(() => resize(560));
    expect(grid.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');
    act(() => resize(280));
    expect(grid.style.gridTemplateColumns).toBe('repeat(1, minmax(0, 1fr))');
    // 关闭再打开另一张卡，仍按真实宽度收敛，不锁死旧列数。
    fireEvent.click(within(screen.getByRole('complementary', { name: '礼服' })).getByRole('button', { name: '关闭' }));
    act(() => resize(900));
    expect(grid.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))');
    fireEvent.click(screen.getByRole('button', { name: '查看花园' }));
    act(() => resize(280));
    expect(grid.style.gridTemplateColumns).toBe('repeat(1, minmax(0, 1fr))');
    expect(localStorage.getItem('nai_mobile_image_display')).toBe(preferences);
  } finally { view.unmount(); globalThis.ResizeObserver = OriginalObserver; }
});

it('定位刚收录的条目清除查询并打开详情，不调用编辑或修改条目', () => {
  const view = render(<Harness />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'missing' } });
  switchScope('saved');
  view.rerender(<Harness focusEntryId="raw" />);
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
  expect(currentScope()).toBe('items');
  expect(screen.getByRole('complementary', { name: '花园' })).toBeTruthy();
});

it('只跨重启记住范围排序，不记住关键词和标签', () => {
  const view = render(<Harness />);
  switchScope('saved');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'night' } });
  view.unmount(); render(<Harness />);
  expect(currentScope()).toBe('saved');
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
});

it('只读迁移旧用途偏好到目录筛选，不自动重写本地偏好', () => {
  localStorage.setItem('nai-prompt-library-browse', JSON.stringify({ scope: 'items', kind: 'wardrobe', sort: 'name' }));
  render(<Harness />);
  expect(document.querySelector('[data-prompt-library-entry="dress"]')).toBeTruthy();
  expect(document.querySelector('[data-prompt-library-entry="raw"]')).toBeNull();
  expect(JSON.parse(localStorage.getItem('nai-prompt-library-browse') || '{}')).toMatchObject({ kind: 'wardrobe' });
  expect(JSON.parse(localStorage.getItem('nai-prompt-library-browse') || '{}').directoryIds).toBeUndefined();
});

it('筛选浮层按 2 组平铺展示 7 项用途与抽取状态，支持多选 AND、计数及持久化', () => {
  const mk = (id: string, text: string, name: string, purposes: string[]) => {
    const base = createFragmentData(text, name, 'general');
    return { id, ...base, params: { ...base.params, _promptLibraryPurposes: purposes } } as PromptChain;
  };
  const mixed = mk('mixed', 'red dress, night sky', '混合卡', ['clothing', 'atmosphere']);
  const pure = mk('pure', 'blue ribbon', '纯服饰', ['clothing']);
  const unmarked = mk('unmarked', 'mystery object', '未标记卡', []);
  const combo = categoryCombo('combo', '测试组合', ['角色']);
  const view = render(<Harness chains={[mixed, pure, unmarked, combo]} />);
  fireEvent.click(screen.getByRole('button', { name: '筛选' }));
  const dialog = screen.getByRole('dialog', { name: '筛选片段' });
  // 用途单层平铺 7 项，不再出现旧分组与已移除用途。
  for (const label of ['外貌与设定', '服饰穿搭', '动作与神态', '多人互动', '场景地点', '光影与氛围', '镜头与构图']) {
    expect(within(dialog).getByText(label)).toBeTruthy();
  }
  for (const label of ['其他与辅助', '表情神态', '版式与特效', '画风配方']) expect(within(dialog).queryByText(label)).toBeNull();
  const statusGroup = within(dialog).getByRole('group', { name: '抽取状态' });
  expect(within(statusGroup).getByRole('button', { name: /可抽取\s*1/ })).toBeTruthy();
  expect(within(statusGroup).getByRole('button', { name: /未标记\s*1/ })).toBeTruthy();
  expect(within(statusGroup).getByRole('button', { name: /混合\s*1/ })).toBeTruthy();
  // 按抽取状态筛选
  fireEvent.click(within(statusGroup).getByRole('button', { name: /未标记/ }));
  expect(document.querySelector('[data-prompt-library-entry="unmarked"]')).toBeTruthy();
  expect(document.querySelector('[data-prompt-library-entry="pure"]')).toBeNull();
  fireEvent.click(within(statusGroup).getByRole('button', { name: /全部/ }));
  // 用途多选 AND：服饰穿搭 + 光影与氛围 只保留 mixed
  fireEvent.click(within(dialog).getByRole('button', { name: /服饰穿搭\s*2/ }));
  expect(document.querySelectorAll('[data-prompt-library-entry]')).toHaveLength(2);
  fireEvent.click(within(dialog).getByRole('button', { name: /光影与氛围\s*1/ }));
  expect(document.querySelectorAll('[data-prompt-library-entry]')).toHaveLength(1);
  expect(document.querySelector('[data-prompt-library-entry="mixed"]')).toBeTruthy();
  // 写入 localStorage 并在重挂载后恢复
  const savedMemory = JSON.parse(localStorage.getItem('nai-prompt-library-browse') || '{}');
  expect(savedMemory.purposes).toEqual(['clothing', 'atmosphere']);
  // 组合分区不显示用途与抽取状态
  switchScope('saved');
  const savedDialog = screen.getByRole('dialog', { name: '筛选组合' });
  expect(within(savedDialog).queryByRole('group', { name: '抽取状态' })).toBeNull();
  expect(within(savedDialog).queryByText('服饰穿搭')).toBeNull();
  switchScope('items');
  view.unmount();
  render(<Harness chains={[mixed, pure, unmarked, combo]} />);
  expect(document.querySelectorAll('[data-prompt-library-entry]')).toHaveLength(1);
  expect(document.querySelector('[data-prompt-library-entry="mixed"]')).toBeTruthy();
  // 重置筛选清空用途与抽取状态
  fireEvent.click(screen.getByRole('button', { name: '筛选 2' }));
  fireEvent.click(screen.getByRole('button', { name: '重置筛选' }));
  expect(document.querySelectorAll('[data-prompt-library-entry]')).toHaveLength(3);
});

it('旧存储残留 expression/style/format 用途筛选时平滑归一化且不产生无效计数', () => {
  const mk = (id: string, text: string, name: string, purposes: string[]) => {
    const base = createFragmentData(text, name, 'general');
    return { id, ...base, params: { ...base.params, _promptLibraryPurposes: purposes } } as PromptChain;
  };
  localStorage.setItem('nai-prompt-library-browse', JSON.stringify({
    scope: 'items',
    purposes: ['expression', 'style', 'format'],
    allDirectories: true,
    unclassified: false,
    sort: 'updated',
  }));
  const both = mk('both', 'smile, wide shot', '动作镜头', ['pose', 'camera']);
  const poseOnly = mk('pose-only', 'smile', '仅动作', ['pose']);
  render(<Harness chains={[both, poseOnly]} />);
  // expression->pose, format->camera, style 被忽略，有效计数为 2（不是 3）
  expect(screen.getByRole('button', { name: '筛选 2' })).toBeTruthy();
  expect(document.querySelector('[data-prompt-library-entry="both"]')).toBeTruthy();
  expect(document.querySelector('[data-prompt-library-entry="pose-only"]')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '筛选 2' }));
  const dialog = screen.getByRole('dialog', { name: '筛选片段' });
  expect(within(dialog).getByRole('button', { name: /动作与神态/ }).getAttribute('aria-pressed')).toBe('true');
  expect(within(dialog).getByRole('button', { name: /镜头与构图/ }).getAttribute('aria-pressed')).toBe('true');
});

it('空库展示带图标的空状态与「粘贴收录」主操作按钮', () => {
  const onCapture = vi.fn();
  render(<Harness chains={[]} onCapture={onCapture} />);
  expect(screen.getByText('提示词库还是空的')).toBeTruthy();
  const btn = screen.getByRole('button', { name: '新建' });
  expect(btn.getAttribute('data-tone')).toBe('primary');
  fireEvent.click(btn);
  expect(onCapture).toHaveBeenCalledOnce();
});

it('文件夹筛选选中具体文件夹时省略同名徽章，片段卡片向 cards 透传 purposeStatus', () => {
  const mk = (id: string, text: string, name: string, purposes: string[], directoryIds: string[]) => {
    const base = createFragmentData(text, name, 'general');
    return { id, ...base, params: { ...base.params, _promptLibraryPurposes: purposes, _promptLibraryDirectoryIds: directoryIds } } as PromptChain;
  };
  // 默认文件夹 person-wardrobe 带默认用途 clothing，未显式标注的片段放在未归类才是真实 unmarked。
  const unmarked = mk('unmarked', 'mystery', '未标记', [], []);
  const mixed = mk('mixed', 'mixed dress', '混合', ['clothing', 'atmosphere'], ['person-wardrobe']);
  const pure = mk('pure', 'pure dress', '纯服饰', ['clothing'], ['person-wardrobe']);
  render(<Harness chains={[unmarked, mixed, pure]} />);
  // unmarked / mixed 渲染对应状态点，pure 不渲染
  expect(document.querySelector('[data-prompt-library-entry="unmarked"] [data-purpose-status="unmarked"]')).toBeTruthy();
  expect(document.querySelector('[data-prompt-library-entry="mixed"] [data-purpose-status="mixed"]')).toBeTruthy();
  expect(document.querySelector('[data-prompt-library-entry="pure"] [data-purpose-status]')).toBeNull();
  // 全部视图下显示文件夹名「服饰」
  expect(within(document.querySelector('[data-prompt-library-entry="pure"]') as HTMLElement).getByText('服饰')).toBeTruthy();
  // 选中具体文件夹「服饰」后省略同名徽章
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
  fireEvent.click(screen.getByRole('button', { name: '服饰' }));
  expect(within(document.querySelector('[data-prompt-library-entry="pure"]') as HTMLElement).queryByText('服饰')).toBeNull();
});

it('范围往返恢复各自位置，重开仍恢复上次范围位置', () => {
  const view = render(<Harness />);
  const scroll = document.querySelector('.workspace-scroll-viewport') as HTMLDivElement;
  scroll.scrollTop = 240; fireEvent.scroll(scroll);
  switchScope('saved');
  expect(scroll.scrollTop).toBe(0);
  scroll.scrollTop = 80; fireEvent.scroll(scroll);
  switchScope('items');
  expect(scroll.scrollTop).toBe(240);
  view.unmount(); render(<Harness />);
  expect((document.querySelector('.workspace-scroll-viewport') as HTMLDivElement).scrollTop).toBe(240);
});

it('中英文多空白命中按原串范围高亮，保留正文且正则符号按字面匹配', () => {
  const english = '前缀  NIGHT' + String.fromCharCode(9) + ' dress 后缀 night   dress';
  const view = render(<PromptBrowseHighlight text={english} query=" night   dress " />);
  expect(view.container.textContent).toBe(english);
  expect(Array.from(view.container.querySelectorAll('mark')).map(node => node.textContent)).toEqual(['NIGHT' + String.fromCharCode(9) + ' dress', 'night   dress']);
  view.rerender(<PromptBrowseHighlight text="前缀 夜间   花园 后缀" query="夜间 花园" />);
  expect(view.container.querySelector('mark')?.textContent).toBe('夜间   花园');
  view.rerender(<PromptBrowseHighlight text="a (dress)+ b" query="(dress)+" />);
  expect(view.container.querySelector('mark')?.textContent).toBe('(dress)+');
});

it('文件夹仅保留统一新建编辑删除，筛选浮层不再重复放置封面生成设置', () => {
  render(<Harness onCreateDirectory={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
  expect(screen.getByRole('button', { name: '新建文件夹' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '管理目录' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '筛选' }));
  expect(screen.queryByRole('button', { name: '管理分类' })).toBeNull();
  expect(screen.queryByRole('button', { name: '管理提示词' })).toBeNull();
  expect(screen.queryByRole('button', { name: '封面生成设置' })).toBeNull();
});

it('主浏览片段目录拖动接入持久化回调，保存期间禁用拖动且不更改当前筛选', () => {
  const move = vi.fn(); const before = JSON.stringify(entries);
  const view = render(<Harness onMoveDirectory={move} />);
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
  const source = screen.getByRole('button', { name: '人物' });
  const target = screen.getByRole('button', { name: '场景' });
  const values = new Map<string, string>();
  const dataTransfer = { setData: (type: string, value: string) => values.set(type, value), getData: (type: string) => values.get(type) || '', get types() { return [...values.keys()]; }, effectAllowed: '', dropEffect: '' };
  fireEvent.dragStart(source, { dataTransfer });
  fireEvent.dragOver(target, { dataTransfer });
  fireEvent.drop(target, { dataTransfer });
  expect(move).toHaveBeenCalledWith('person-appearance', 'environment-scene');
  expect(within(driveSection('items')).getByRole('button', { name: '片段 / 全部' }).getAttribute('aria-current')).toBe('page');
  expect(JSON.stringify(entries)).toBe(before);
  view.rerender(<Harness onMoveDirectory={move} directoriesBusy />);
  expect(screen.getByRole('button', { name: '人物' }).getAttribute('draggable')).not.toBe('true');
});

it('手机筛选浮层不再重复放置「AI 提取分类」和「封面生成设置」', () => {
  const originalWidth = window.innerWidth;
  const originalMatchMedia = window.matchMedia;
  const originalState = window.history.state;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaQueryList));
  const extract = vi.fn();
  const view = render(<Harness onExtract={extract} />);
  try {
    fireEvent.click(screen.getByRole('button', { name: '筛选' }));
    const dialog = screen.getByRole('dialog', { name: '筛选片段' });
    expect(within(dialog).queryByRole('button', { name: 'AI 提取分类' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: '封面生成设置' })).toBeNull();
  } finally {
    view.unmount();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    window.matchMedia = originalMatchMedia;
    window.history.replaceState(originalState, '');
  }
});

it('组合详情经标题下文件夹浮层切换归属文件夹，切换条目自动收起；筛选浮层不再重复列文件夹改按组合类型筛选', async () => {
  const one = { id: 'one', ...createCombinationData('组合一', { scene: { kind: 'scene', filled: true, text: 'moon garden' } }, ['角色']) } as PromptChain;
  const two = { id: 'two', ...createRawCombinationData('sun garden, full raw', '组合二', []) } as PromptChain;
  const update = vi.fn(async (_chain: PromptChain, _tags: string[]) => {});
  const TagHarness = () => {
    const [chains, setChains] = useState([one, two]);
    const [slot, setSlot] = useState<HTMLDivElement | null>(null);
    return wrap(<><div ref={setSlot} /><PromptLibraryBrowser chains={chains} toolbarSlot={slot} onUse={use} onOpen={edit} notify={vi.fn()}
      categoryTree={{ revision: 1, nodes: [{ id: '角色', name: '角色', parentId: null }] }}
      onUpdateTags={async (chain, tags) => { await update(chain, tags); setChains(previous => previous.map(item => item.id === chain.id ? { ...item, tags } : item)); }} /></>);
};
  render(<TagHarness />);
  switchScope('saved');
  fireEvent.click(screen.getByRole('button', { name: '查看组合一' }));
  fireEvent.click(screen.getByRole('button', { name: '选择文件夹' }));
  expect(screen.getByRole('dialog', { name: '选择文件夹' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '查看组合二' }));
  expect(screen.queryByRole('dialog', { name: '选择文件夹' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '选择文件夹' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: '选择文件夹' })).getByRole('checkbox', { name: '角色' }));
  await waitFor(() => expect(update).toHaveBeenCalledWith(two, ['角色']));
  const detail = screen.getByRole('complementary', { name: '组合二' });
  await waitFor(() => expect(within(detail).getByText('角色')).toBeTruthy());
  fireEvent.click(screen.getByRole('button', { name: '选择文件夹' }));
  fireEvent.click(screen.getByRole('button', { name: '筛选' }));
  const filterDialog = screen.getByRole('dialog', { name: '筛选组合' });
  expect(within(filterDialog).queryByRole('combobox', { name: '片段用途' })).toBeNull();
  // 筛选浮层按类型筛选，不再重复列出文件夹按钮
  expect(within(filterDialog).queryByRole('button', { name: '角色' })).toBeNull();
  fireEvent.click(within(within(filterDialog).getByRole('group', { name: '类型' })).getByRole('button', { name: '整段摘录' }));
  expect(document.querySelectorAll('[data-prompt-library-entry]')).toHaveLength(1);
  expect(document.querySelector('[data-prompt-library-entry="two"]')).toBeTruthy();
  fireEvent.click(within(filterDialog).getByRole('button', { name: '重置筛选' }));
  expect(document.querySelectorAll('[data-prompt-library-entry]')).toHaveLength(2);
});

it('目录独立于筛选，收展保留搜索、标签、详情和同一列表滚动节点', () => {
  render(<Harness />);
  const folder = screen.getByRole('button', { name: '展开文件夹' });
  expect(folder.parentElement?.firstElementChild).toBe(folder);
  expect(folder.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('complementary', { name: '提示词文件夹导航' })).toBeNull();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'night' } });
  fireEvent.click(screen.getByRole('button', { name: '筛选' }));
  expect(within(screen.getByRole('dialog', { name: '筛选片段' })).queryByText('片段目录')).toBeNull();
  expect(within(screen.getByRole('dialog', { name: '筛选片段' })).queryByRole('button', { name: '管理目录' })).toBeNull();
  expect(within(screen.getByRole('dialog', { name: '筛选片段' })).getByRole('button', { name: /光影与氛围/ })).toBeTruthy();
  fireEvent.click(within(screen.getByRole('group', { name: '封面' })).getByRole('button', { name: '无封面' }));
  fireEvent.click(screen.getByRole('button', { name: '筛选 1' }));
  fireEvent.click(folder);
  const nav = screen.getByRole('complementary', { name: '提示词文件夹导航' });
  const scroll = document.querySelector('.workspace-scroll-viewport') as HTMLDivElement;
  expect(nav.nextElementSibling).toBe(scroll.parentElement); expect(nav.parentElement?.style.getPropertyValue('--workspace-chrome-height')).toBe('0px');
  fireEvent.click(screen.getByRole('button', { name: '服饰' }));
  expect(currentScope()).toBe('items');
  fireEvent.click(screen.getByRole('button', { name: '查看礼服' }));
  const detail = screen.getByRole('complementary', { name: '礼服' });
  scroll.scrollTop = 210; fireEvent.scroll(scroll);
  fireEvent.click(screen.getByRole('button', { name: '收起文件夹' }));
  expect(document.querySelector('.workspace-scroll-viewport')).toBe(scroll); expect(scroll.scrollTop).toBe(210);
  expect(screen.getByRole('complementary', { name: '礼服' })).toBe(detail);
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('night');
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
  expect(screen.getByRole('button', { name: '服饰' }).getAttribute('aria-current')).toBe('page');
  fireEvent.click(screen.getByRole('button', { name: '筛选 1' }));
  expect(within(screen.getByRole('group', { name: '封面' })).getByRole('button', { name: '无封面' }).getAttribute('aria-pressed')).toBe('true');
});

it('双盘往返保留目录选择，组合不套目录限制，手机使用紧凑选择框', () => {
  const combo = { id: 'combo', ...createCombinationData('夜间组合', { scene: { kind: 'scene', filled: true, text: 'night sky' } }) } as PromptChain;
  render(<Harness chains={[...entries, combo]} />);
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
  const trigger = screen.getByRole('button', { name: '选择文件夹' });
  expect(trigger.classList.contains('md:hidden')).toBe(true);
  pickDirectoryOption('选择文件夹', 'items:person-wardrobe');
  selectDriveTab('saved');
  expect(document.querySelector('[data-prompt-library-entry="combo"]')).toBeTruthy();
  expect(screen.getByRole('button', { name: '收起文件夹' }).textContent).toBe('组合');
  expect(within(driveSection('saved')).getByRole('button', { name: '组合 / 全部' }).getAttribute('aria-current')).toBe('page');
  selectDriveTab('items');
  expect(directoryPickerValue('选择文件夹')).toBe('items:person-wardrobe');
  expect(within(driveSection('items')).getByRole('button', { name: '服饰' }).getAttribute('aria-current')).toBe('page');
  expect(screen.getByRole('button', { name: '收起文件夹' }).title).toContain('服饰');
  expect(screen.getByRole('button', { name: '筛选' }).textContent).not.toContain('服饰');
});

it('展开偏好跨重挂载保留，旧多目录偏好在新点选前不被改写', () => {
  const preference = { scope: 'items', directoryIds: ['person-wardrobe', 'person-pose'], allDirectories: false, unclassified: false, sort: 'updated' };
  localStorage.setItem('nai-prompt-library-browse', JSON.stringify(preference));
  const view = render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
  expect(localStorage.getItem('nai-prompt-library-browse')).toBe(JSON.stringify(preference));
  expect(directoryPickerValue('选择文件夹')).toBe('items:#selected');
  view.unmount(); render(<Harness />);
  expect(screen.getByRole('button', { name: '收起文件夹' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '服饰' }));
  expect(JSON.parse(localStorage.getItem('nai-prompt-library-browse') || '{}').directoryIds).toEqual(['person-wardrobe']);
});

it('组合分类与详情文件夹候选只列真实文件夹，筛选浮层不再重复渲染文件夹块', () => {
  const emptyChar = customCharacter('empty-char', '预建空角色');
  const combo = categoryCombo('combo', '组合', ['旧分类', '角色']);
  const chains = [...entries, emptyChar, combo];
  render(<Harness chains={chains} onUpdateTags={async () => {}} />);
  switchScope('saved');
  fireEvent.click(screen.getByRole('button', { name: '查看组合' }));
  fireEvent.click(screen.getByRole('button', { name: '选择文件夹' }));
  const popover = screen.getByRole('dialog', { name: '选择文件夹' });
  expect(within(popover).getAllByRole('button', { name: '角色' }).length).toBeGreaterThan(0);
  expect(within(popover).queryByRole('button', { name: '角色 / 预建空角色' })).toBeNull();
  expect(within(popover).queryByRole('button', { name: '晚间' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '选择文件夹' }));
  fireEvent.click(screen.getByRole('button', { name: '筛选' }));
  const filterDialog = screen.getByRole('dialog', { name: '筛选组合' });
  expect(within(filterDialog).queryByRole('button', { name: '角色' })).toBeNull();
  expect(within(filterDialog).queryByRole('button', { name: '旧分类' })).toBeNull();
  expect(within(filterDialog).getByRole('group', { name: '类型' })).toBeTruthy();
});

it.each([390, 1280])('宽度%d组合盘无管理回调时不渲染组合新建按钮，片段盘保留新建文件夹', width => {
  const originalWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  const create = vi.fn();
  const view = render(<Harness chains={[...entries, customCharacter('empty', '空角色')]} onCreateDirectory={create} />);
  try {
    fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
    if (width < 768) {
      pickDriveOption('saved', 'saved:*');
      expect(within(selectDriveTab('saved')).queryByRole('button', { name: '新建文件夹' })).toBeNull();
      pickDriveOption('items', 'items:*');
    } else {
      const savedNav = selectDriveTab('saved');
      expect(within(savedNav).queryByRole('button', { name: '新建文件夹' })).toBeNull();
      const itemsNav = selectDriveTab('items');
      fireEvent.click(within(itemsNav).getByRole('button', { name: '新建文件夹' }));
      expect(create).toHaveBeenCalledWith(null);
    }
    fireEvent.click(screen.getByRole('button', { name: '筛选' }));
    expect(screen.queryByRole('button', { name: '管理分类' })).toBeNull();
  } finally { view.unmount(); Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth }); }
});

it('自定义角色不投影为组合卡片，组合详情文件夹候选只含真实标签', () => {
  const emptyChar = { ...customCharacter('empty-char', '预建空角色'), basePrompt: 'boy, short hair' } as PromptChain;
  const combo = categoryCombo('combo', '组合', ['角色']);
  render(<Harness chains={[...entries, emptyChar, combo]} onUpdateTags={async () => {}} />);
  expect(currentScope()).toBe('items');
  expect(document.querySelector('[data-prompt-library-entry="empty-char"]')).toBeNull();
  expect(screen.queryByRole('button', { name: '查看预建空角色' })).toBeNull();
  switchScope('saved');
  expect(document.querySelector('[data-prompt-library-entry="empty-char"]')).toBeNull();
  expect(screen.getByRole('button', { name: '查看组合' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '查看组合' }));
  const detail = screen.getByRole('complementary', { name: '组合' });
  expect(within(detail).queryByText('自定义角色')).toBeNull();
  expect(within(detail).getByRole('button', { name: '选择文件夹' })).toBeTruthy();
  fireEvent.click(within(detail).getByRole('button', { name: '选择文件夹' }));
  const popover = screen.getByRole('dialog', { name: '选择文件夹' });
  expect(within(popover).getAllByRole('button', { name: '角色' }).length).toBeGreaterThan(0);
  expect(within(popover).queryByRole('button', { name: '角色 / 预建空角色' })).toBeNull();
});

it('组合详情文件夹候选只列真实文件夹，内部标记不进候选且不改原标签', () => {
  const tagged = { id: 'tagged', ...createCombinationData('有分类组合', { scene: { kind: 'scene', filled: true, text: 'night sky' } }), tags: ['待实测', '__内部__', 'Pixiv', '角色'] } as PromptChain;
  const empty = categoryCombo('empty', '空分类组合', []);
  const before = JSON.stringify(tagged);
  const save = vi.fn(async () => {});
  render(<Harness chains={[...entries, tagged, empty]} onUpdateTags={save} categoryTree={{ revision: 1, nodes: [{ id: '角色', name: '角色', parentId: null }] }} />);
  switchScope('saved');
  fireEvent.click(screen.getByRole('button', { name: '查看空分类组合' }));
  fireEvent.click(screen.getByRole('button', { name: '选择文件夹' }));
  const popover = screen.getByRole('dialog', { name: '选择文件夹' });
  expect(within(popover).getByRole('checkbox', { name: '角色' })).toBeTruthy();
  for (const name of ['待实测', '__内部__', 'Pixiv', '晚间']) expect(within(popover).queryByRole('checkbox', { name })).toBeNull();
  expect(JSON.stringify(tagged)).toBe(before);
  expect(save).not.toHaveBeenCalled();
});

it('片段空封面统一走磨砂网格展示正文，真实图片才有分享动作且卡片不再单独清除封面', () => {
  localStorage.setItem('nai_mobile_image_display', JSON.stringify({ layout: 'masonry', columns: 1, desktopColumns: 3 }));
  const combo = { id: 'combo', ...createCombinationData('搭配', { scene: { kind: 'scene', filled: true, text: 'rainy garden' } }) } as PromptChain;
  const image = { ...entries[0], previewImage: 'data:image/png;base64,synthetic' };
  render(<Harness chains={[image, { id: 'raw', ...createFragmentData('night garden', '花园', 'general') } as PromptChain, combo]} onDelete={async () => {}} onClearCover={async () => {}} />);
  const covered = document.querySelector('[data-prompt-library-entry="dress"]') as HTMLElement;
  const raw = document.querySelector('[data-prompt-library-entry="raw"]') as HTMLElement;
  // 有封面与无封面卡片统一走磨砂叠图网格（combo 属于组合分区，不混入片段浏览）。
  expect(covered.style.display).toBe('grid');
  expect(raw.style.display).toBe('grid');
  expect(document.querySelector('[data-prompt-library-entry="combo"]')).toBeNull();
  for (const card of document.querySelectorAll<HTMLElement>('[data-prompt-library-entry]')) {
    expect(within(card).getByRole('button', { name: /^删除「/ })).toBeTruthy();
    expect(within(card).queryByRole('button', { name: /^编辑/ })).toBeNull();
    expect(within(card).queryByRole('button', { name: /^复制(?:礼服|花园|组合数据)/ })).toBeNull();
    expect(within(card).queryByRole('button', { name: '使用' })).toBeNull();
    expect(within(card).queryByRole('button', { name: '送到实验室' })).toBeNull();
  }
  // 封面清理统一收进详情溢出菜单，卡片只保留整条删除与生成/重新生成封面。
  expect(within(covered).queryByRole('button', { name: '删除当前封面' })).toBeNull();
  expect(within(raw).queryByRole('button', { name: '删除当前封面' })).toBeNull();
  expect(within(covered).getByRole('button', { name: '重新生成封面' })).toBeTruthy();
  expect(within(raw).getByRole('button', { name: '生成封面' })).toBeTruthy();
  expect(within(raw).getAllByText('night garden').length).toBeGreaterThan(0);
  expect(within(raw).queryByRole('button', { name: '收藏' })).toBeNull();
  const share = screen.getByTestId('image-share');
  expect(share.dataset.sourceType).toBe('other');
  expect(share.dataset.sourceId).toBe('dress');
  expect(share.dataset.showTransfer).toBe('0');
  expect(within(share).queryByRole('button', { name: '下载图片' })).toBeNull();
  expect(within(share).queryByRole('button', { name: '复制图片' })).toBeNull();
  expect(share.closest('[data-prompt-library-entry]')?.getAttribute('data-prompt-library-entry')).toBe('dress');
  act(() => { document.documentElement.dataset.galleryFrostedCaption = 'false'; window.dispatchEvent(new Event('nai-gallery-caption-change')); });
  for (const card of document.querySelectorAll<HTMLElement>('[data-prompt-library-entry]')) expect(card.style.display).toBe('');
  act(() => { document.documentElement.dataset.galleryFrostedCaption = 'true'; window.dispatchEvent(new Event('nai-gallery-caption-change')); });
  expect(covered.style.display).toBe('grid');
  expect(raw.style.display).toBe('grid');
});

it('片段卡片不放铅笔或复制提示词，点卡片打开详情且不提供使用', async () => {
  use.mockClear(); edit.mockClear();
  render(<Harness chains={[entries[0]]} />);
  expect(screen.queryByRole('button', { name: '编辑礼服' })).toBeNull();
  expect(screen.queryByRole('button', { name: '复制礼服' })).toBeNull();
  expect(screen.queryByRole('button', { name: '使用' })).toBeNull();
  expect(screen.queryByRole('button', { name: '送到实验室' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '查看礼服' }));
  const detail = screen.getByRole('complementary', { name: '礼服' });
  expect(within(detail).queryByRole('button', { name: '使用' })).toBeNull();
  expect(within(detail).queryByRole('button', { name: '送到实验室' })).toBeNull();
  expect(use).not.toHaveBeenCalled();
  expect(edit).not.toHaveBeenCalled();
});

it.each([
  entries[0], { id: 'garden', ...createFragmentData('night garden', '花园', 'general') } as PromptChain, { id: 'combo', ...createCombinationData('搭配', { scene: { kind: 'scene', filled: true, text: 'rainy garden' } }) } as PromptChain,
])('删除$name取消和失败保留原详情，实际移除只跟随资料刷新，不误使用', async chain => {
  use.mockClear(); edit.mockClear();
  const notify = vi.fn();
  const remove = vi.fn(async (_chain: PromptChain) => {});
  const view = render(<Harness chains={[chain]} onDelete={remove} notify={notify} />);
  if (chain.id === 'combo') switchScope('saved');
  fireEvent.click(screen.getByRole('button', { name: `查看${chain.name}` }));
  fireEvent.click(screen.getByRole('button', { name: `删除「${chain.name}」` }));
  await waitFor(() => expect(screen.getByRole('button', { name: `查看${chain.name}` }).getAttribute('aria-busy')).toBe('false'));
  expect(remove).toHaveBeenCalledWith(chain);
  expect(screen.getByRole('complementary', { name: chain.name })).toBeTruthy();
  expect(notify).not.toHaveBeenCalled();
  remove.mockRejectedValueOnce(new Error('synthetic failure'));
  fireEvent.click(screen.getByRole('button', { name: `删除「${chain.name}」` }));
  await waitFor(() => expect(notify).toHaveBeenCalledWith('删除失败：synthetic failure', 'error'));
  expect(screen.getByRole('complementary', { name: chain.name })).toBeTruthy();
  expect(screen.getByRole('button', { name: `查看${chain.name}` })).toBeTruthy();
  expect(use).not.toHaveBeenCalled(); expect(edit).not.toHaveBeenCalled();
  view.rerender(<Harness chains={[]} onDelete={remove} notify={notify} />);
  expect(screen.queryByRole('complementary')).toBeNull();
  expect(screen.queryByRole('button', { name: `查看${chain.name}` })).toBeNull();
});

it('删除在途只提交一次，等待结束前卡片动作禁用，不提前关闭或报告成功', async () => {
  let complete!: () => void;
  const remove = vi.fn(() => new Promise<void>(resolve => { complete = resolve; }));
  const notify = vi.fn();
  render(<Harness chains={[entries[0]]} onDelete={remove} notify={notify} />);
  const button = screen.getByRole('button', { name: '删除「礼服」' });
  fireEvent.click(button); fireEvent.click(button);
  expect(remove).toHaveBeenCalledTimes(1);
  expect((button as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole('button', { name: '查看礼服' }).getAttribute('aria-busy')).toBe('true');
  expect(screen.queryByRole('button', { name: '编辑礼服' })).toBeNull();
  expect(screen.queryByRole('button', { name: '复制礼服' })).toBeNull();
  await act(async () => complete());
  expect((button as HTMLButtonElement).disabled).toBe(false);
  expect(screen.getByRole('button', { name: '查看礼服' })).toBeTruthy();
  expect(notify).not.toHaveBeenCalled();
});

it('空封面正文长按只显露辅助动作，不误开详情或使用，键盘仍能打开卡片', () => {
  use.mockClear(); edit.mockClear();
  render(<Harness chains={[entries[0]]} />);
  const card = screen.getByRole('button', { name: '查看礼服' });
  try {
    longPress(within(card).getAllByText('night dress')[0]);
    expect(card.getAttribute('data-press-revealed')).toBe('true');
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(use).not.toHaveBeenCalled(); expect(edit).not.toHaveBeenCalled();
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(screen.getByRole('complementary', { name: '礼服' })).toBeTruthy();
  } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
});

it('320手机顶栏保留文件夹搜索筛选，范围切换移入统一文件夹抽屉且不再重复 AI 提取分类', () => {
  const originalWidth = window.innerWidth, originalMatchMedia = window.matchMedia, originalState = window.history.state;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 320 });
  window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaQueryList));
  const extract = vi.fn();
  const view = render(<Harness onExtract={extract} />);
  try {
    expect(screen.getByRole('button', { name: '展开文件夹' })).toBeTruthy();
    const toolbarHost = document.querySelector('[data-toolbar-caption-host]') as HTMLElement;
    expect(within(toolbarHost).queryByRole('tablist', { name: '提示词库分区' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: '提示词库范围' })).toBeNull();
    const search = screen.getByRole('searchbox');
    expect(search.classList.contains('max-[360px]:!pl-2')).toBe(true);
    expect(search.parentElement?.classList.contains('max-[360px]:[&>svg]:hidden')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '筛选' }));
    expect(screen.queryByRole('combobox', { name: '提示词库范围' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'AI 提取分类' })).toBeNull();
    expect(screen.queryByRole('button', { name: '封面生成设置' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '筛选' }));
    fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
    pickDriveOption('saved', 'saved:*');
    expect(document.querySelector('[data-prompt-library-entry="raw"]')).toBeNull();
    expect(document.querySelector('[data-prompt-library-entry="dress"]')).toBeNull();
    expect(document.querySelector('[data-toolbar-count-badge]')).toBeTruthy();
  } finally { view.unmount(); Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth }); window.matchMedia = originalMatchMedia; window.history.replaceState(originalState, ''); }
});

it('目录全部仅统计和展示片段，排除组合原文与风格串角色', () => {
  const combo = { id: 'combo', ...createCombinationData('组合', { scene: { kind: 'scene', text: 'night sky', filled: true } }) } as PromptChain;
  const style = { id: 'style', name: '风格串', type: 'style', basePrompt: 'artist:test' } as PromptChain;
  const character = { id: 'character', name: '角色配方', type: 'character', basePrompt: '1girl' } as unknown as PromptChain;
  render(<Harness chains={[...entries, combo, style, character]} />);
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
  const items = driveSection('items');
  expect(within(items).getByRole('button', { name: '片段 / 全部' }).textContent).toBe('全部2');
  expect(within(items).getByRole('button', { name: '片段 / 未归类' }).textContent).toBe('未归类1');
  fireEvent.click(within(items).getByRole('button', { name: '服饰' }));
  expect(document.querySelectorAll('[data-prompt-library-entry]')).toHaveLength(1);
  fireEvent.click(within(items).getByRole('button', { name: '片段 / 未归类' }));
  expect(document.querySelector('[data-prompt-library-entry="raw"]')).not.toBeNull();
  fireEvent.click(within(items).getByRole('button', { name: '片段 / 全部' }));
  expect(currentScope()).toBe('items');
  expect(document.querySelectorAll('[data-prompt-library-entry]')).toHaveLength(2);
});

it.each(['all', 'originals'])('旧范围%s只读回落片段，旧原文条目可见且不改原资料与旧本端偏好', scope => {
  const memory = JSON.stringify({ scope, sort: 'name' }), before = JSON.stringify(entries);
  localStorage.setItem('nai-prompt-library-browse', memory);
  render(<Harness />);
  expect(currentScope()).toBe('items');
  expect(document.querySelector('[data-prompt-library-entry="raw"]')).not.toBeNull();
  expect(localStorage.getItem('nai-prompt-library-browse')).toBe(memory); expect(JSON.stringify(entries)).toBe(before);
});

it('抽屉顶部固定片段与组合双盘切换，每次仅渲染当前盘目录并各自记忆上次所选文件夹', () => {
  const combo = categoryCombo('combo', '测试组合', ['角色']);
  render(<Harness chains={[...entries, combo]} categoryTree={{ revision: 1, nodes: [{ id: '角色', name: '角色', parentId: null }] }} />);
  const nav = ensureNavOpen();
  expect(within(nav).getByRole('tab', { name: '片段' }).getAttribute('aria-selected')).toBe('true');
  expect(within(nav).getByRole('tab', { name: '组合' }).getAttribute('aria-selected')).toBe('false');
  expect(within(nav).queryByRole('region', { name: '组合' })).toBeNull();
  fireEvent.click(within(nav).getByRole('button', { name: '服饰' }));
  expect(screen.getByRole('button', { name: '收起文件夹' }).textContent).toBe('服饰');

  fireEvent.click(within(nav).getByRole('tab', { name: '组合' }));
  expect(within(nav).queryByRole('region', { name: '片段' })).toBeNull();
  expect(within(nav).getByRole('button', { name: '组合 / 全部' }).getAttribute('aria-current')).toBe('page');
  fireEvent.click(within(nav).getByRole('button', { name: '文件夹「角色」' }));
  expect(screen.getByRole('button', { name: '收起文件夹' }).textContent).toBe('角色');

  // 切回片段盘自动恢复上次所选「服饰」
  fireEvent.click(within(nav).getByRole('tab', { name: '片段' }));
  expect(within(nav).getByRole('button', { name: '服饰' }).getAttribute('aria-current')).toBe('page');
  expect(screen.getByRole('button', { name: '收起文件夹' }).textContent).toBe('服饰');
});

it('定位原文可独立打开详情并继续编辑取用，定位组合切到组合范围', () => {
  const combo = { id: 'combo', ...createCombinationData('组合定位', { scene: { kind: 'scene', text: 'sky', filled: true } }) } as PromptChain;
  localStorage.setItem('nai-prompt-library-browse', JSON.stringify({ scope: 'items', directoryIds: ['person-pose'], allDirectories: false }));
  const view = render(<Harness chains={[...entries, combo]} focusEntryId="raw" />);
  expect(currentScope()).toBe('items');
  const detail = screen.getByRole('complementary', { name: '花园' }); expect(within(detail).getByText('night garden')).toBeTruthy();
  fireEvent.click(within(detail).getByRole('button', { name: '编辑' })); expect(edit).toHaveBeenLastCalledWith(entries[1]);
  fireEvent.click(within(detail).getByRole('button', { name: '送到实验室' })); expect(use).toHaveBeenLastCalledWith(entries[1]);
  expect(document.querySelector('[data-prompt-library-entry="dress"]')).toBeTruthy();
  view.rerender(<Harness chains={[...entries, combo]} focusEntryId="combo" />);
  expect(currentScope()).toBe('saved');
  expect(screen.getByRole('complementary', { name: '组合定位' })).toBeTruthy();
});

it('显式「角色」夹只统计挂「角色」标签的组合，自由标签与角色投影不生成分类夹', () => {
  const qun = { ...customCharacter('qun', 'Qun'), basePrompt: 'boy' } as PromptChain;
  const emptyChar = customCharacter('empty-char', '空角色');
  const tagged = categoryCombo('tagged', '礼服组合', ['角色']);
  const loose = categoryCombo('loose', '街景组合', ['夜景']);
  const empty = { ...categoryCombo('empty-combo', '无分类组合', []), tags: ['待实测', '__内部__', 'Pixiv'] };
  const chains = [...entries, qun, emptyChar, tagged, loose, empty];
  const before = JSON.stringify(chains);
  render(<Harness chains={chains} categoryTree={{ revision: 1, nodes: [{ id: '角色', name: '角色', parentId: null }] }} />);
  switchScope('saved');
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
  const nav = driveSection('saved');
  expect(within(nav).getByRole('button', { name: '组合 / 全部' }).textContent).toBe('全部3');
  expect(within(nav).getByRole('button', { name: '组合 / 未归类' }).textContent).toBe('未归类2');
  expect(within(nav).getByRole('button', { name: '文件夹「角色」' }).textContent).toBe('角色1');
  for (const name of ['夜景', '空角色', 'Qun', '待实测', '__内部__', 'Pixiv']) expect(within(nav).queryByRole('button', { name: '文件夹「' + name + '」' })).toBeNull();
  fireEvent.click(within(nav).getByRole('button', { name: '文件夹「角色」' }));
  expect(document.querySelector('[data-prompt-library-entry="tagged"]')).toBeTruthy();
  expect(document.querySelector('[data-prompt-library-entry="qun"]')).toBeNull();
  expect(document.querySelector('[data-prompt-library-entry="empty-char"]')).toBeNull();
  expect(document.querySelector('[data-prompt-library-entry="loose"]')).toBeNull();
  fireEvent.click(within(nav).getByRole('button', { name: '组合 / 未归类' }));
  expect(document.querySelector('[data-prompt-library-entry="empty-combo"]')).toBeTruthy();
  expect(document.querySelector('[data-prompt-library-entry="loose"]')).toBeTruthy();
  expect(document.querySelector('[data-prompt-library-entry="qun"]')).toBeNull();
  expect(JSON.stringify(chains)).toBe(before);
});

it('片段与组合共享侧栏展开偏好，分别保留文件夹与筛选状态，关键词继续共用', () => {
  const combo = categoryCombo('combo', '组合', ['角色']);
  render(<Harness chains={[...entries, combo]} categoryTree={{ revision: 1, nodes: [{ id: '角色', name: '角色', parentId: null }] }} />);
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' })); fireEvent.click(screen.getByRole('button', { name: '服饰' }));
  fireEvent.click(screen.getByRole('button', { name: '筛选' })); expect(screen.queryByRole('button', { name: '角色' })).toBeNull();
  fireEvent.click(within(screen.getByRole('group', { name: '封面' })).getByRole('button', { name: '无封面' })); fireEvent.click(screen.getByRole('button', { name: '筛选 1' }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'night' } });
  fireEvent.click(within(driveSection('saved')).getByRole('button', { name: '组合 / 全部' }));
  expect(screen.getByRole('button', { name: '收起文件夹' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '文件夹「角色」' }));
  fireEvent.click(screen.getByRole('button', { name: '筛选 1' })); fireEvent.click(within(screen.getByRole('group', { name: '类型' })).getByRole('button', { name: '片段拼装' })); fireEvent.click(screen.getByRole('button', { name: '筛选 2' }));
  fireEvent.click(screen.getByRole('button', { name: '收起文件夹' }));
  expect(screen.queryByRole('complementary', { name: '提示词文件夹导航' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
  fireEvent.click(within(driveSection('items')).getByRole('button', { name: '服饰' }));
  expect(within(driveSection('items')).getByRole('button', { name: '服饰' }).getAttribute('aria-current')).toBe('page');
  fireEvent.click(screen.getByRole('button', { name: '筛选 1' })); expect(within(screen.getByRole('group', { name: '封面' })).getByRole('button', { name: '无封面' }).getAttribute('aria-pressed')).toBe('true'); fireEvent.click(screen.getByRole('button', { name: '筛选 1' }));
  fireEvent.click(within(driveSection('saved')).getByRole('button', { name: '文件夹「角色」' }));
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('night');
  expect(within(driveSection('saved')).getByRole('button', { name: '文件夹「角色」' }).getAttribute('aria-current')).toBe('page');
  fireEvent.click(screen.getByRole('button', { name: '筛选 2' })); expect(within(screen.getByRole('group', { name: '类型' })).getByRole('button', { name: '片段拼装' }).getAttribute('aria-pressed')).toBe('true');
});

it('组合分类改名同步所选文件夹偏好，不改片段正交筛选状态', () => {
  const fragment = { ...entries[0], tags: ['旧分类'] };
  const first = categoryCombo('first', '组合一', ['角色']);
  const second = categoryCombo('second', '组合二', ['角色']);
  const view = render(<Harness chains={[fragment, first, second]} categoryTree={{ revision: 1, nodes: [{ id: '角色', name: '角色', parentId: null }] }} />);
  fireEvent.click(screen.getByRole('button', { name: '筛选' })); fireEvent.click(within(screen.getByRole('group', { name: '封面' })).getByRole('button', { name: '无封面' })); fireEvent.click(screen.getByRole('button', { name: '筛选 1' }));
  switchScope('saved');
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' })); fireEvent.click(screen.getByRole('button', { name: '文件夹「角色」' }));
  fireEvent.click(screen.getByRole('button', { name: '筛选 1' })); fireEvent.click(within(screen.getByRole('group', { name: '类型' })).getByRole('button', { name: '片段拼装' })); fireEvent.click(screen.getByRole('button', { name: '筛选 2' }));
  const renamed = [fragment, { ...first, tags: ['新角色'] }, { ...second, tags: ['新角色'] }];
  view.rerender(<Harness chains={renamed} categoryTree={{ revision: 2, nodes: [{ id: '新角色', name: '新角色', parentId: null }] }} categoryChange={{ from: '角色', to: '新角色', token: 1 }} />);
  expect(screen.getByRole('button', { name: '文件夹「新角色」' }).getAttribute('aria-current')).toBe('page');
  expect(document.querySelectorAll('[data-prompt-library-entry]')).toHaveLength(2);
  switchScope('items'); fireEvent.click(screen.getByRole('button', { name: '筛选 1' }));
  expect(within(screen.getByRole('group', { name: '封面' })).getByRole('button', { name: '无封面' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.queryByRole('button', { name: '角色' })).toBeNull();
  expect(screen.queryByRole('button', { name: '新角色' })).toBeNull();
  expect(document.querySelector('[data-prompt-library-entry="dress"]')).toBeTruthy(); expect(fragment.tags).toEqual(['旧分类']);
});

it('手机组合分类选择器只有「角色」根，未归类与全部语义不变', () => {
  const originalWidth = window.innerWidth; Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  const qun = { ...customCharacter('qun', 'Qun'), basePrompt: 'boy' } as PromptChain;
  const tagged = categoryCombo('tagged', '已归类组合', ['角色']);
  const empty = categoryCombo('empty', '真正未归类组合', []);
  const view = render(<Harness chains={[...entries, qun, tagged, empty]} categoryTree={{ revision: 1, nodes: [{ id: '角色', name: '角色', parentId: null }] }} />);
  try {
    fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
    const picker = openDirectoryPicker('选择文件夹');
    expect(screen.getByRole('button', { name: '选择文件夹' }).classList.contains('md:hidden')).toBe(true);
    fireEvent.click(picker.getByRole('tab', { name: '组合' }));
    expect(picker.getByRole('option', { name: (_, el) => el.getAttribute('data-value') === 'saved:category:角色' }).textContent).toBe('角色 (1)');
    expect(picker.queryByRole('option', { name: (_, el) => el.getAttribute('data-value') === 'saved:category:Qun' })).toBeNull();
    fireEvent.click(picker.getByRole('option', { name: (_, el) => el.getAttribute('data-value') === 'saved:category:角色' }));
    expect(document.querySelector('[data-prompt-library-entry="tagged"]')).toBeTruthy();
    expect(document.querySelector('[data-prompt-library-entry="qun"]')).toBeNull();
    expect(document.querySelector('[data-prompt-library-entry="empty"]')).toBeNull();
    pickDriveOption('saved', 'saved:');
    expect(document.querySelector('[data-prompt-library-entry="empty"]')).toBeTruthy();
    expect(document.querySelector('[data-prompt-library-entry="qun"]')).toBeNull();
    pickDriveOption('saved', 'saved:*');
    expect(document.querySelectorAll('[data-prompt-library-entry]')).toHaveLength(2);
  } finally { view.unmount(); Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth }); }
});

it('定位回执只清目标范围文件夹，不抹掉另一套选择', () => {
  const combo = categoryCombo('combo', '目标组合', ['角色']);
  const categoryTree = { revision: 1, nodes: [{ id: '角色', name: '角色', parentId: null }] };
  localStorage.setItem('nai-prompt-library-browse', JSON.stringify({ scope: 'items', directoryIds: ['person-pose'], allDirectories: false, unclassified: false }));
  const view = render(<Harness chains={[...entries, combo]} categoryTree={categoryTree} />);
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
  fireEvent.click(within(driveSection('saved')).getByRole('button', { name: '文件夹「角色」' }));
  view.rerender(<Harness chains={[...entries, combo]} categoryTree={categoryTree} focusEntryId="dress" />);
  expect(within(driveSection('items')).getByRole('button', { name: '片段 / 全部' }).getAttribute('aria-current')).toBe('page');
  fireEvent.click(within(driveSection('items')).getByRole('button', { name: '动作' }));
  view.rerender(<Harness chains={[...entries, combo]} categoryTree={categoryTree} focusEntryId="combo" />);
  expect(within(driveSection('saved')).getByRole('button', { name: '组合 / 全部' }).getAttribute('aria-current')).toBe('page');
  fireEvent.click(within(driveSection('items')).getByRole('button', { name: '动作' }));
  expect(within(driveSection('items')).getByRole('button', { name: '动作' }).getAttribute('aria-current')).toBe('page');
});

it('显式「角色」分类只汇总挂「角色」标签的组合，不生成角色名子夹', () => {
  const bell = { ...customCharacter('bell', '小铃'), basePrompt: 'girl' } as PromptChain;
  const first = categoryCombo('first', '小铃组合', ['角色']);
  const second = categoryCombo('second', '旧标签组合', ['小铃']);
  const before = JSON.stringify([first, second]);
  render(<Harness chains={[...entries, bell, first, second]} categoryTree={{ revision: 1, nodes: [{ id: '角色', name: '角色', parentId: null }] }} />);
  switchScope('saved'); fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
  expect(screen.getByRole('button', { name: '文件夹「角色」' }).textContent).toBe('角色1');
  fireEvent.click(screen.getByRole('button', { name: '文件夹「角色」' }));
  expect(document.querySelector('[data-prompt-library-entry="first"]')).toBeTruthy();
  expect(document.querySelector('[data-prompt-library-entry="bell"]')).toBeNull();
  expect(document.querySelector('[data-prompt-library-entry="second"]')).toBeNull();
  expect(screen.queryByRole('button', { name: '文件夹「小铃」' })).toBeNull();
  expect(JSON.stringify([first, second])).toBe(before);
});

it('未传组合管理回调时组合导航保持只读，片段目录仍保留管理与拖动', () => {
  const combo = categoryCombo('combo', '星号组合', ['角色']);
  const onMoveDirectory = vi.fn();
  render(<Harness chains={[...entries, combo]} categoryTree={{ revision: 1, nodes: [{ id: '角色', name: '角色', parentId: null }] }} onMoveDirectory={onMoveDirectory} onCreateDirectory={vi.fn()} />);
  const nav = selectDriveTab('saved');
  expect(within(nav).queryByRole('button', { name: '新建文件夹' })).toBeNull();
  expect(within(nav).queryByRole('button', { name: '编辑文件夹' })).toBeNull();
  expect(within(nav).queryByRole('group', { name: '移到根目录' })).toBeNull();
  expect(within(nav).getByRole('button', { name: '文件夹「角色」' }).getAttribute('draggable')).not.toBe('true');
  selectDriveTab('items');
  expect(within(nav).getByRole('button', { name: '新建文件夹' })).toBeTruthy();
  expect(within(nav).getByRole('button', { name: '人物' }).getAttribute('draggable')).toBe('true');
  expect(onMoveDirectory).not.toHaveBeenCalled();
});

it('未传组合管理回调时组合范围隐藏新建入口，片段范围保留新建文件夹', () => {
  const onCreateDirectory = vi.fn();
  render(<Harness chains={[customCharacter('empty', '空角色')]} categoryTree={{ revision: 1, nodes: [{ id: '角色', name: '角色', parentId: null }] }} onCreateDirectory={onCreateDirectory} />);
  const nav = selectDriveTab('saved');
  expect(within(nav).queryByRole('button', { name: '新建文件夹' })).toBeNull();
  fireEvent.click(within(nav).getByRole('button', { name: '文件夹「角色」' }));
  expect(within(nav).queryByRole('button', { name: '新建文件夹' })).toBeNull();
  selectDriveTab('items');
  fireEvent.click(within(nav).getByRole('button', { name: '新建文件夹' }));
  expect(onCreateDirectory).toHaveBeenLastCalledWith(null);
});

it('组合范围隐藏重命名删除，片段目录选中时经表头原位按钮透传片段动作', () => {
  const onRenameDirectory = vi.fn(), onDeleteDirectory = vi.fn();
  render(<Harness chains={[customCharacter('star', '星夜')]} categoryTree={{ revision: 1, nodes: [{ id: '角色', name: '角色', parentId: null }] }} onRenameDirectory={onRenameDirectory} onDeleteDirectory={onDeleteDirectory} />);
  const nav = selectDriveTab('saved');
  fireEvent.click(within(nav).getByRole('button', { name: '文件夹「角色」' }));
  expect(within(nav).queryByRole('button', { name: '编辑文件夹' })).toBeNull();
  expect(within(nav).queryByRole('button', { name: '删除文件夹' })).toBeNull();
  selectDriveTab('items');
  fireEvent.click(within(nav).getByRole('button', { name: '人物' }));
  expect(within(nav).queryByRole('button', { name: '更多操作' })).toBeNull();
  fireEvent.click(within(nav).getByRole('button', { name: '编辑文件夹' }));
  fireEvent.click(within(nav).getByRole('button', { name: '删除文件夹' }));
  expect(onRenameDirectory).toHaveBeenCalledWith('person-appearance');
  expect(onDeleteDirectory).toHaveBeenCalledWith('person-appearance');
});

it('筛选浮层按封面状态切换全部、封面与无封面条目', () => {
  const withCover = { ...entries[0], previewImage: 'data:image/png;base64,synthetic' };
  const withoutCover = { id: 'plain', ...createFragmentData('warm glow', '柔光', 'general') } as PromptChain;
  render(<Harness chains={[withCover, withoutCover]} />);
  expect(document.querySelector('[data-prompt-library-entry="dress"]')).toBeTruthy();
  expect(document.querySelector('[data-prompt-library-entry="plain"]')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '筛选' }));
  const group = screen.getByRole('group', { name: '封面' });
  fireEvent.click(within(group).getByRole('button', { name: '封面' }));
  expect(document.querySelector('[data-prompt-library-entry="dress"]')).toBeTruthy();
  expect(document.querySelector('[data-prompt-library-entry="plain"]')).toBeNull();
  fireEvent.click(within(group).getByRole('button', { name: '无封面' }));
  expect(document.querySelector('[data-prompt-library-entry="dress"]')).toBeNull();
  expect(document.querySelector('[data-prompt-library-entry="plain"]')).toBeTruthy();
  fireEvent.click(within(group).getByRole('button', { name: '全部' }));
  expect(document.querySelector('[data-prompt-library-entry="dress"]')).toBeTruthy();
  expect(document.querySelector('[data-prompt-library-entry="plain"]')).toBeTruthy();
});

it('多选模式支持批量设置文件夹与批量删除', async () => {
  const onBatchUpdateDirectories = vi.fn().mockResolvedValue(undefined);
  const onBulkDelete = vi.fn().mockResolvedValue({ remainingIds: [], errorCount: 0 });
  const fragments = [entries[0], { id: 'garden', ...createFragmentData('flower field', '花海', 'scene') } as PromptChain];
  render(<Harness chains={fragments} onBatchUpdateDirectories={onBatchUpdateDirectories} onBulkDelete={onBulkDelete} />);
  fireEvent.click(screen.getByRole('button', { name: '多选' }));
  fireEvent.click(screen.getByRole('checkbox', { name: '选择提示词：礼服' }));
  fireEvent.click(screen.getByRole('checkbox', { name: '选择提示词：花海' }));
  fireEvent.click(screen.getByRole('button', { name: /^批量操作/ }));
  fireEvent.click(screen.getByRole('button', { name: '设置文件夹' }));
  const dirDialog = screen.getByRole('dialog', { name: '设置文件夹' });
  fireEvent.click(within(dirDialog).getByRole('checkbox', { name: '人物' }));
  fireEvent.click(within(dirDialog).getByRole('button', { name: '保存' }));
  await waitFor(() => expect(onBatchUpdateDirectories).toHaveBeenCalledWith(['dress', 'garden'], { 'person-appearance': true }));

  fireEvent.click(screen.getByRole('button', { name: /^批量操作/ }));
  fireEvent.click(screen.getByRole('button', { name: '删除' }));
  fireEvent.click(await screen.findByRole('button', { name: '确认删除' }));
  await waitFor(() => expect(onBulkDelete).toHaveBeenCalledWith(['dress', 'garden'], expect.any(Function)));
});

it('拖拽片段卡片到左侧目录节点触发批量移动回调', () => {
  const onMoveEntriesToDirectory = vi.fn().mockResolvedValue(undefined);
  const fragments = [entries[0], { id: 'garden', ...createFragmentData('flower field', '花海', 'scene') } as PromptChain];
  render(<Harness chains={fragments} onMoveEntriesToDirectory={onMoveEntriesToDirectory} />);
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
  const store = new Map<string, string>();
  const dataTransfer = {
    types: [] as string[],
    effectAllowed: 'none',
    dropEffect: 'none',
    setData: (type: string, value: string) => {
      store.set(type, value);
      if (!dataTransfer.types.includes(type)) dataTransfer.types.push(type);
    },
    getData: (type: string) => store.get(type) ?? '',
  };
  const card = screen.getByRole('button', { name: '查看花海' }).closest('[draggable="true"]') as HTMLElement;
  fireEvent.dragStart(card, { dataTransfer });
  const target = screen.getByRole('button', { name: '动作' });
  fireEvent.dragOver(target, { dataTransfer });
  fireEvent.drop(target, { dataTransfer });
  expect(onMoveEntriesToDirectory).toHaveBeenCalledWith(['garden'], 'person-pose');
});

it('组合详情动作收敛至顶栏 ghost 图标与更多菜单，封面区无占位且无独立重绘按钮', async () => {
  const onClearCover = vi.fn().mockResolvedValue(undefined);
  const onDelete = vi.fn().mockResolvedValue(undefined);
  const notify = vi.fn();
  const uncovered = categoryCombo('uncovered', '无封面组合', ['角色'], 'moon sky');
  const covered = { ...categoryCombo('covered', '有封面组合', ['角色'], 'sunny beach'), previewImage: '/api/assets/combo-cover.png' };
  const view = render(<Harness chains={[uncovered, covered]} onClearCover={onClearCover} onDelete={onDelete} notify={notify} />);
  switchScope('saved');

  // 无封面：不渲染「暂无封面」占位横条，生成封面收进溢出菜单，无「清除封面」
  fireEvent.click(screen.getByRole('button', { name: '查看无封面组合' }));
  const detail = screen.getByRole('complementary', { name: '无封面组合' });
  expect(within(detail).queryByText('暂无封面')).toBeNull();
  expect(within(detail).queryByRole('button', { name: '生成封面' })).toBeNull();
  expect(within(detail).getByRole('button', { name: '复制提示词' }).getAttribute('data-tone')).toBe('ghost');
  expect(within(detail).getByRole('button', { name: '送到实验室' }).getAttribute('data-tone')).toBe('ghost');
  expect(within(detail).queryByRole('button', { name: '编辑' })).toBeNull();
  fireEvent.click(within(detail).getByRole('button', { name: '更多操作' }));
  const uncoveredMenu = screen.getByRole('dialog', { name: '更多操作' });
  expect(within(uncoveredMenu).getByRole('button', { name: '生成封面' })).toBeTruthy();
  expect(within(uncoveredMenu).queryByRole('button', { name: '清除封面' })).toBeNull();
  expect(within(uncoveredMenu).queryByRole('button', { name: '编辑成分' })).toBeNull();
  expect(within(uncoveredMenu).getByRole('button', { name: '删除' })).toBeTruthy();

  // 有封面：切换条目后溢出菜单自动收起，直接展示封面阶段且无独立「重新生成封面」按钮；清除封面与删除均在溢出菜单
  fireEvent.click(screen.getByRole('button', { name: '查看有封面组合' }));
  expect(screen.queryByRole('dialog', { name: '更多操作' })).toBeNull();
  const coveredDetail = screen.getByRole('complementary', { name: '有封面组合' });
  expect(within(coveredDetail).getByRole('img', { name: '有封面组合' })).toBeTruthy();
  expect(within(coveredDetail).queryByRole('button', { name: '重新生成封面' })).toBeNull();
  fireEvent.click(within(coveredDetail).getByRole('button', { name: '更多操作' }));
  const coveredMenu = screen.getByRole('dialog', { name: '更多操作' });
  expect(within(coveredMenu).getByRole('button', { name: '重新生成封面' })).toBeTruthy();
  fireEvent.click(within(coveredMenu).getByRole('button', { name: '清除封面' }));
  const confirmDialog = await screen.findByRole('alertdialog', { name: '删除这张封面？' });
  fireEvent.click(within(confirmDialog).getByRole('button', { name: '删除当前封面' }));
  await waitFor(() => expect(onClearCover).toHaveBeenCalledWith(covered));
  expect(notify).toHaveBeenCalledWith('已清除封面');

  // 溢出菜单删除后，列表刷新移除条目并同步清空选中态
  fireEvent.click(within(coveredDetail).getByRole('button', { name: '更多操作' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: '更多操作' })).getByRole('button', { name: '删除' }));
  await waitFor(() => expect(onDelete).toHaveBeenCalledWith(covered));
  view.rerender(<Harness chains={[uncovered]} onClearCover={onClearCover} onDelete={onDelete} notify={notify} />);
  expect(screen.queryByRole('complementary', { name: '有封面组合' })).toBeNull();
  // 重新补回同 id 条目不会因残留 selectedId 自动重新弹出详情
  view.rerender(<Harness chains={[uncovered, covered]} onClearCover={onClearCover} onDelete={onDelete} notify={notify} />);
  expect(screen.queryByRole('complementary', { name: '有封面组合' })).toBeNull();
});

it('片段详情 renderEntryEditor 透传 controls.onUse 并触发上层取用回调', async () => {
  const onUseMock = vi.fn();
  render(wrap(
    <PromptLibraryBrowser
      chains={entries}
      toolbarSlot={null}
      onUse={onUseMock}
      onOpen={edit}
      notify={vi.fn()}
      focusEntryId="dress"
      renderEntryEditor={(entry, controls) => (
        <aside aria-label={`编辑器:${entry.name}`}>
          <button type="button" onClick={controls.onUse}>送到实验室</button>
          <button type="button" onClick={controls.onClose}>关闭</button>
        </aside>
      )}
    />,
  ));
  const editor = await screen.findByRole('complementary', { name: '编辑器:礼服' });
  fireEvent.click(within(editor).getByRole('button', { name: '送到实验室' }));
  await waitFor(() => expect(onUseMock).toHaveBeenCalledWith(entries[0]));
});

it('顶栏文件夹开关文案为「片段」，顶栏不再渲染分区 tablist，抽屉顶部保留固定切盘 tablist', () => {
  render(<Harness />);
  const folderButton = screen.getByRole('button', { name: '展开文件夹' });
  expect(folderButton.textContent).toBe('片段');
  expect(folderButton.textContent).not.toContain('全部文件夹');
  expect(folderButton.title).not.toContain('全部文件夹');
  expect(folderButton.className).toContain('shrink-0');
  const toolbarHost = document.querySelector('[data-toolbar-caption-host]') as HTMLElement;
  expect(within(toolbarHost).queryByRole('tablist', { name: '提示词库分区' })).toBeNull();
  const nav = ensureNavOpen();
  expect(within(nav).getByRole('tablist', { name: '提示词库分区' })).toBeTruthy();
});

it('跨盘切换尊重未保存详情确认，取消时保持原盘与原编辑态，确认后切盘并关闭详情', async () => {
  const combo = categoryCombo('combo-cross', '跨盘组合', ['角色']);
  let allowLeave = false;
  const leave = vi.fn(async () => allowLeave);
  render(
    <Harness
      chains={[...entries, combo]}
      renderEntryEditor={(entry, controls) => {
        controls.actionsRef.current = { leave };
        return <aside aria-label={`编辑器:${entry.name}`}>editing</aside>;
      }}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '查看礼服' }));
  expect(await screen.findByRole('complementary', { name: '编辑器:礼服' })).toBeTruthy();
  const nav = ensureNavOpen();
  fireEvent.click(within(nav).getByRole('tab', { name: '组合' }));
  await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
  expect(screen.getByRole('complementary', { name: '编辑器:礼服' })).toBeTruthy();
  expect(currentScope()).toBe('items');

  allowLeave = true;
  fireEvent.click(within(nav).getByRole('tab', { name: '组合' }));
  await waitFor(() => expect(currentScope()).toBe('saved'));
  expect(screen.queryByRole('complementary', { name: '编辑器:礼服' })).toBeNull();
  expect(screen.getByRole('button', { name: '收起文件夹' }).textContent).toBe('组合');
});

it('组合文件夹支持新建编辑删除与拖拽卡片，显式分类节点均可整理', async () => {
  const customTree = {
    revision: 1,
    nodes: [
      { id: '角色', name: '角色', parentId: null },
      { id: '夜景', name: '夜景', parentId: null },
      { id: '雨夜', name: '雨夜', parentId: '夜景' },
    ],
  };
  const combo = categoryCombo('combo-1', '月夜组合', ['夜景']);
  const char = { ...customCharacter('char-1', '主角'), basePrompt: '1girl' } as PromptChain;
  const onCreateCategory = vi.fn(async () => {});
  const onUpdateCategory = vi.fn(async () => {});
  const onDeleteCategory = vi.fn(async () => {});
  const onMoveCombinationsToCategory = vi.fn(async () => {});
  const view = render(
    <Harness
      chains={[...entries, combo, char]}
      categoryTree={customTree}
      onCreateCategory={onCreateCategory}
      onUpdateCategory={onUpdateCategory}
      onDeleteCategory={onDeleteCategory}
      onMoveCombinationsToCategory={onMoveCombinationsToCategory}
    />,
  );
  const nav = selectDriveTab('saved');

  // 显式「角色」分类与其它分类一致，可拖动并在选中后原位出现编辑/删除
  const roleBtn = within(nav).getByRole('button', { name: '文件夹「角色」' });
  expect(roleBtn.getAttribute('draggable')).toBe('true');
  fireEvent.click(roleBtn);
  expect(within(nav).getByRole('button', { name: '编辑文件夹' })).toBeTruthy();
  expect(within(nav).getByRole('button', { name: '删除文件夹' })).toBeTruthy();

  // 新建文件夹
  fireEvent.click(within(nav).getByRole('button', { name: '组合 / 全部' }));
  fireEvent.click(within(nav).getByRole('button', { name: '新建文件夹' }));
  const createDialog = screen.getByRole('dialog', { name: '新建文件夹' });
  fireEvent.change(within(createDialog).getByRole('textbox', { name: '文件夹名称' }), { target: { value: '古风' } });
  fireEvent.click(within(createDialog).getByRole('button', { name: '保存' }));
  await waitFor(() => expect(onCreateCategory).toHaveBeenCalledWith('古风', null));

  // 选中自建文件夹后原位出现编辑与删除
  const nightBtn = within(nav).getByRole('button', { name: '文件夹「夜景」' });
  expect(nightBtn.getAttribute('draggable')).toBe('true');
  fireEvent.click(nightBtn);
  fireEvent.click(within(nav).getByRole('button', { name: '编辑文件夹' }));
  const editDialog = screen.getByRole('dialog', { name: '编辑文件夹' });
  fireEvent.change(within(editDialog).getByRole('textbox', { name: '文件夹名称' }), { target: { value: '夜色' } });
  fireEvent.click(within(editDialog).getByRole('button', { name: '保存' }));
  await waitFor(() => expect(onUpdateCategory).toHaveBeenCalledWith('夜景', { name: '夜色' }));

  // 删除自建文件夹走确认框
  fireEvent.click(nightBtn);
  fireEvent.click(within(nav).getByRole('button', { name: '删除文件夹' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '删除文件夹' }));
  await waitFor(() => expect(onDeleteCategory).toHaveBeenCalledWith('夜景'));

  // 组合卡片可拖入显式分类文件夹；自定义角色不投影为组合卡片
  fireEvent.click(within(nav).getByRole('button', { name: '组合 / 全部' }));
  const comboCard = screen.getByRole('button', { name: '查看月夜组合' });
  expect(comboCard.getAttribute('draggable')).toBe('true');
  expect(screen.queryByRole('button', { name: '查看主角' })).toBeNull();
  const values = new Map<string, string>();
  const dt = {
    setData: (type: string, value: string) => values.set(type, value),
    getData: (type: string) => values.get(type) || '',
    get types() { return [...values.keys()]; },
    effectAllowed: '',
    dropEffect: '',
  };
  fireEvent.dragStart(comboCard, { dataTransfer: dt });
  const roleTarget = within(nav).getByRole('button', { name: '文件夹「角色」' });
  fireEvent.dragOver(roleTarget, { dataTransfer: dt });
  fireEvent.drop(roleTarget, { dataTransfer: dt });
  await waitFor(() => expect(onMoveCombinationsToCategory).toHaveBeenCalledWith(['combo-1'], '角色'));

  // 删除当前选中文件夹后自动回到「全部」，不留幽灵空状态
  fireEvent.click(within(nav).getByRole('button', { name: '文件夹「夜景」' }));
  view.rerender(
    <Harness
      chains={[...entries, combo, char]}
      categoryTree={{ revision: 2, nodes: [{ id: '角色', name: '角色', parentId: null }] }}
      onCreateCategory={onCreateCategory}
      onUpdateCategory={onUpdateCategory}
      onDeleteCategory={onDeleteCategory}
      onMoveCombinationsToCategory={onMoveCombinationsToCategory}
    />,
  );
  expect(within(nav).getByRole('button', { name: '组合 / 全部' }).getAttribute('aria-current')).toBe('page');
});

it('删除当前选中的片段文件夹后自动回退到「全部」，防止停留在幽灵空状态', () => {
  const initialTree = {
    revision: 1,
    nodes: [
      { id: 'keep', parentId: null, name: '保留' },
      { id: 'temp', parentId: null, name: '临时' },
    ],
  };
  const view = render(<Harness directories={initialTree} />);
  fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
  const nav = driveSection('items');
  fireEvent.click(within(nav).getByRole('button', { name: '临时' }));
  expect(within(nav).getByRole('button', { name: '临时' }).getAttribute('aria-current')).toBe('page');
  view.rerender(<Harness directories={{ revision: 2, nodes: [{ id: 'keep', parentId: null, name: '保留' }] }} />);
  expect(within(nav).getByRole('button', { name: '片段 / 全部' }).getAttribute('aria-current')).toBe('page');
});

it('片段拼装组合同时展示完整提示词与组合成分，点击来源片段直跳原片段详情；整段摘录组合不显示空成分区', async () => {
  const assembled = {
    id: 'assembled-1',
    ...createAssembledCombinationData('夜色拼装', [
      { entryId: 'dress', entryName: '礼服', purposeId: 'clothing', text: 'red dress, night' },
      { entryId: 'deleted-frag', entryName: '已删动作', purposeId: 'pose', text: 'sitting, playing piano' },
      { text: 'moonlight, rim light' },
    ]),
  } as PromptChain;
  const rawCombo = {
    id: 'raw-combo-1',
    ...createRawCombinationData('1girl, messy full prompt, sunset', '整段摘录组合'),
  } as PromptChain;
  render(
    <Harness
      chains={[...entries, assembled, rawCombo]}
      renderEntryEditor={(entry) => <aside aria-label={`编辑器:${entry.name}`}>{entry.basePrompt}</aside>}
    />,
  );
  switchScope('saved');
  fireEvent.click(screen.getByRole('button', { name: '查看夜色拼装' }));
  const detail = screen.getByRole('complementary', { name: '夜色拼装' });
  expect(within(detail).getByText('3 个片段')).toBeTruthy();
  const fullBox = within(detail).getByRole('textbox', { name: '提示词' }) as HTMLTextAreaElement;
  expect(fullBox.value).toBe('red dress, night, sitting, playing piano, moonlight, rim light');
  const partsRegion = within(detail).getByRole('region', { name: '组合成分' });
  expect(within(partsRegion).getByText('已删动作 · 原片段已删')).toBeTruthy();
  expect(within(partsRegion).getByText('手动补充')).toBeTruthy();
  // 点击在库来源片段直跳原片段编辑器
  fireEvent.click(within(partsRegion).getByRole('button', { name: '礼服' }));
  expect(await screen.findByRole('complementary', { name: '编辑器:礼服' })).toBeTruthy();
  expect(currentScope()).toBe('items');

  // 整段摘录组合：显示整段摘录与完整提示词，不渲染组合成分区
  switchScope('saved');
  fireEvent.click(screen.getByRole('button', { name: '查看整段摘录组合' }));
  const rawDetail = screen.getByRole('complementary', { name: '整段摘录组合' });
  expect(within(rawDetail).getByText('整段摘录')).toBeTruthy();
  expect(within(rawDetail).queryByRole('region', { name: '组合成分' })).toBeNull();
  expect((within(rawDetail).getByRole('textbox', { name: '提示词' }) as HTMLTextAreaElement).value).toBe('1girl, messy full prompt, sunset');
});

it('组合支持手动挑选片段拼装保存与原位编辑', async () => {
  const saveCombo = vi.fn(async (_data: Partial<PromptChain>, _editingId?: string) => 'combo-new');
  render(<Harness chains={[entries[0]]} onSaveCombination={saveCombo} />);
  switchScope('saved');
  fireEvent.click(screen.getByRole('button', { name: '新建' }));
  const dialog = screen.getByRole('dialog', { name: '新建组合' });
  fireEvent.change(within(dialog).getByRole('textbox', { name: '组合名称' }), { target: { value: '礼服夜色' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '从片段拼装' }));
  fireEvent.click(within(dialog).getByRole('button', { name: /礼服/ }));
  fireEvent.click(within(dialog).getByRole('button', { name: '手动补充' }));
  fireEvent.change(within(dialog).getByRole('textbox', { name: '编辑段落正文' }), { target: { value: 'moonlight' } });
  expect(dialog.querySelector('[data-combination-preview="true"]')?.textContent).toBe('night dress, moonlight');
  fireEvent.click(within(dialog).getByRole('button', { name: '保存组合' }));
  await waitFor(() => expect(saveCombo).toHaveBeenCalledTimes(1));
  const [savedData, editingId] = saveCombo.mock.calls[0];
  expect(editingId).toBeUndefined();
  expect(savedData.name).toBe('礼服夜色');
  expect(savedData.basePrompt).toBe('night dress, moonlight');
});

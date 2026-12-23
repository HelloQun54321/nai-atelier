// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pickDirectoryOption } from '../support/directoryPicker';
import { ArtistLibrary } from '../../components/ArtistLibrary';
import { CharacterLibrary } from '../../components/CharacterLibrary';
import { DanbooruGallery } from '../../components/DanbooruGallery';
import { GenHistory } from '../../components/GenHistory';
import { getArtistDictionaryPage, getCharacterDictionaryPage } from '../../services/tagDictionary';
import { danbooruService } from '../../services/danbooruService';
import { startGenerationJob } from '../../services/generationJob';

const originalScrollTo = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo');

// 目录与生成服务隔离，验证精简后的入口及真实筛选行为。
vi.mock('../../components/ConfirmDialog', () => ({ useConfirmDialog: () => vi.fn(async () => false), useAlertDialog: () => vi.fn(), useAlertDialogEffect: () => {} }));

vi.mock('../../services/localHistory', () => ({ localHistory: {
  prepare: vi.fn(async () => 0), subscribe: () => () => {},
  getBrowseOrder: vi.fn(async () => ({ ids: [], models: [], sources: [] })),
  getPage: vi.fn(async () => ({ items: [], count: 0, hasMore: false })),
} }));
// 生图的唯一接缝是后台任务提交：断言这些入口不会意外投递生成任务。
vi.mock('../../services/generationJob', async importOriginal => ({ ...await importOriginal<typeof import('../../services/generationJob')>(), startGenerationJob: vi.fn() }));
vi.mock('../../services/tagDictionary', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/tagDictionary')>(),
  getArtistDictionaryPage: vi.fn(async () => ({ entries: [], total: 12, page: 0, pageCount: 1 })),
  getCharacterDictionaryPage: vi.fn(async () => ({ entries: [], total: 12, page: 0, pageCount: 1 })),
}));
vi.mock('../../services/artistSamples', async original => ({ ...await original<typeof import('../../services/artistSamples')>(),
  getArtistSampleStatus: vi.fn(async () => ({ available: true, canManage: true, packs: [{ id: 'v45', phase: 'unconfigured' }] })),
  getArtistSampleDictionary: vi.fn(async () => []),
}));
vi.mock('../../services/artistSampleDrafts', () => ({ getArtistSampleData: vi.fn(async () => ({ templates: {}, samples: [] })), prepareArtistSampleImport: vi.fn() }));
vi.mock('../../services/naiRuntime', async importOriginal => {
  const actual = await importOriginal<typeof import('../../services/naiRuntime')>();
  return { ...actual, getNaiRuntimeConfig: vi.fn(async () => actual.DEFAULT_NAI_RUNTIME) };
});
vi.mock('../../services/naiUsage', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/naiUsage')>(),
  useNovelaiUsage: () => ({ usage: null, refreshIfStale: vi.fn() }),
}));
vi.mock('../../services/anlasBudget', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/anlasBudget')>(),
  useAnlasBudget: () => ({ remaining: 1666 }),
}));
vi.mock('../../services/danbooruService', async importOriginal => {
  const actual = await importOriginal<typeof import('../../services/danbooruService')>();
  return { ...actual, resolveDanbooruQuery: vi.fn(async (query: string) => query), danbooruService: {
    ...actual.danbooruService,
    search: vi.fn(async ({ query, page }: { query: string; page: number }) => ({ items: [], query, page, hasMore: false })),
  } };
});

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); vi.clearAllMocks();
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => ({ ok: true, json: async () => String(input).includes('/catalog-groups/') ? { revision: 0, groups: [], memberships: {} } : {} })));
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals();
  if (originalScrollTo) Object.defineProperty(HTMLElement.prototype, 'scrollTo', originalScrollTo);
  else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo;
});

describe('资料目录工具栏行为', () => {
  it('画师排序仍作用于目录，测试与管理入口已移除', async () => {
    render(<ArtistLibrary notify={vi.fn()} />);
    await waitFor(() => expect(getArtistDictionaryPage).toHaveBeenCalledWith(0, 'popular'));
    fireEvent.click(screen.getByRole('button', { name: /^筛选/ }));
    pickDirectoryOption('画师排序', 'name-desc');
    await waitFor(() => expect(getArtistDictionaryPage).toHaveBeenCalledWith(0, 'name-desc'));
    expect(localStorage.getItem('nai_artist_sort')).toBe('name-desc');
    fireEvent.keyDown(window, { key: 'Escape' });
    for (const name of ['更多', '复制历史', '任务队列', '画师配置', '批量导入画师', '切换到基准图预览']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(startGenerationJob).not.toHaveBeenCalled();
  });

  it('角色来源由目录导航选择，只看收藏与排序筛选独立且角色库设置不受影响', async () => {
    render(<CharacterLibrary chains={[]} onCreate={vi.fn()} onDelete={vi.fn()} onUpdateChain={vi.fn()} onNavigateToPlayground={vi.fn()} notify={vi.fn()} onSelect={vi.fn()} />);
    await waitFor(() => expect(getCharacterDictionaryPage).toHaveBeenCalledWith(0, 'popular'));
    const filterTrigger = () => screen.getByRole('button', { name: /^筛选/ });
    const openFilters = () => { if (filterTrigger().getAttribute('aria-expanded') !== 'true') fireEvent.click(filterTrigger()); };
    openFilters();
    pickDirectoryOption('角色排序', 'least');
    await waitFor(() => expect(getCharacterDictionaryPage).toHaveBeenCalledWith(0, 'least'));
    expect(localStorage.getItem('nai_character_sort')).toBe('least');
    fireEvent.click(screen.getByRole('button', { name: '只看收藏' }));
    expect(screen.getByRole('button', { name: '只看收藏' }).getAttribute('aria-pressed')).toBe('true');
    if (filterTrigger().getAttribute('aria-expanded') === 'true') fireEvent.click(filterTrigger());
    fireEvent.click(screen.getByRole('button', { name: '分组导航' }));
    // 桌面分组导航是按钮行，不是手机挑选面板里的 option。
    await screen.findByRole('button', { name: '自定义' });
    pickDirectoryOption('选择分组', '#source:custom');
    expect(screen.getByRole('button', { name: '自定义' }).getAttribute('aria-current')).toBe('page');
    openFilters();
    expect((screen.getByRole('combobox', { name: '角色排序' }) as HTMLSelectElement).value).toBe('least');
    expect(screen.getByRole('button', { name: '只看收藏' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '重置筛选' }));
    expect((screen.getByRole('combobox', { name: '角色排序' }) as HTMLSelectElement).value).toBe('popular');
    expect(screen.getByRole('button', { name: '只看收藏' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: '角色库设置' }));
    const settings = screen.getByRole('dialog', { name: '角色库设置' });
    fireEvent.change(within(settings).getByRole('combobox', { name: '数量' }), { target: { value: '24' } });
    expect((within(settings).getByRole('combobox', { name: '数量' }) as HTMLSelectElement).value).toBe('24');
    expect(startGenerationJob).not.toHaveBeenCalled();
  });

  it('Danbooru 合并筛选仍保留输入 Tag，重置只撤掉追加条件', async () => {
    render(<DanbooruGallery active={false} currentUser={{ id: 'local', username: 'owner', role: 'user', createdAt: 1 }} notify={vi.fn()} onNavigateToPlayground={vi.fn()} />);
    fireEvent.change(screen.getByRole('searchbox', { name: '搜索 Danbooru' }), { target: { value: 'blue_hair' } });
    fireEvent.click(screen.getByRole('button', { name: '筛选' }));
    pickDirectoryOption('排序方式', 'latest');
    await waitFor(() => expect(danbooruService.search).toHaveBeenCalledWith(expect.objectContaining({ query: expect.stringContaining('order:id_desc') })));
    expect(vi.mocked(danbooruService.search).mock.calls.at(-1)?.[0]?.query).toContain('blue_hair');
    fireEvent.click(screen.getByRole('button', { name: '重置筛选' }));
    await waitFor(() => expect(vi.mocked(danbooruService.search).mock.calls.at(-1)?.[0]?.query).not.toContain('order:id_desc'));
    expect(vi.mocked(danbooruService.search).mock.calls.at(-1)?.[0]?.query).toContain('blue_hair');
    expect((screen.getByRole('searchbox', { name: '搜索 Danbooru' }) as HTMLInputElement).value).toBe('blue_hair');
  });

  it.each([1280, 390])('历史更多菜单在宽度 %s 只打开对应形态，桌面直达多选、手机从菜单进入多选并关闭', async width => {
    vi.stubGlobal('innerWidth', width);
    render(<GenHistory chains={[]} currentUser={{ id: 'local', username: 'owner', role: 'user', createdAt: 1 }} notify={vi.fn()} />);
    const trigger = screen.getByRole('button', { name: '更多操作' });
    await waitFor(() => expect((trigger as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(trigger);
    const panel = screen.getByRole('dialog', { name: '更多操作' });
    expect(panel.classList.contains('mobile-sheet')).toBe(width < 768);
    if (width < 768) {
      fireEvent.click(within(panel).getByRole('button', { name: '批量选择图片' }));
    } else {
      expect(within(panel).queryByRole('button', { name: '批量选择图片' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: '批量选择图片' }));
    }
    expect(screen.queryByRole('dialog', { name: '更多操作' })).toBeNull();
    expect(within(screen.getByRole('banner')).getByRole('button', { name: /批量操作 · 已选 0 张/ })).toBeTruthy();
  });

  it('以搜索框为界：筛选位于搜索框左侧，管理与执行操作位于搜索框右侧', async () => {
    const assertLeftOfSearch = (filterBtn: HTMLElement, search: HTMLElement, rightAction?: HTMLElement) => {
      expect(filterBtn.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      if (rightAction) expect(search.compareDocumentPosition(rightAction) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    };

    const artist = render(<ArtistLibrary notify={vi.fn()} />);
    await waitFor(() => expect(getArtistDictionaryPage).toHaveBeenCalled());
    assertLeftOfSearch(screen.getByRole('button', { name: /^筛选/ }), screen.getByRole('searchbox'), screen.getByRole('button', { name: '画师库设置' }));
    artist.unmount();

    const character = render(<CharacterLibrary chains={[]} onCreate={vi.fn()} onDelete={vi.fn()} onUpdateChain={vi.fn()} onNavigateToPlayground={vi.fn()} notify={vi.fn()} onSelect={vi.fn()} />);
    await waitFor(() => expect(getCharacterDictionaryPage).toHaveBeenCalled());
    assertLeftOfSearch(screen.getByRole('button', { name: /^筛选/ }), screen.getByRole('searchbox'), screen.getByRole('button', { name: '新建自定义角色' }));
    character.unmount();

    const danbooru = render(<DanbooruGallery active={false} currentUser={{ id: 'local', username: 'owner', role: 'user', createdAt: 1 }} notify={vi.fn()} onNavigateToPlayground={vi.fn()} />);
    assertLeftOfSearch(screen.getByRole('button', { name: /^筛选/ }), screen.getByRole('searchbox', { name: '搜索 Danbooru' }), screen.getByRole('button', { name: '浏览足迹' }));
    danbooru.unmount();

    const history = render(<GenHistory chains={[]} currentUser={{ id: 'local', username: 'owner', role: 'user', createdAt: 1 }} notify={vi.fn()} />);
    const historySearch = screen.getByRole('searchbox', { name: '搜索历史' });
    assertLeftOfSearch(screen.getByRole('button', { name: /^筛选/ }), historySearch, screen.getByRole('button', { name: '批量选择图片' }));
    assertLeftOfSearch(screen.getByRole('button', { name: /^筛选/ }), historySearch, screen.getByRole('button', { name: '更多操作' }));
    await waitFor(() => expect(history.container.querySelector('[data-toolbar-count-badge]')).toBeTruthy());
    expect(history.container.querySelector('[data-toolbar-count-badge]')?.closest('.toolbar-search-field')).toBe(historySearch.closest('.toolbar-search-field'));
  });
});

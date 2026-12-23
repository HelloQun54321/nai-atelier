import { longPress } from '../support/touchEvents';
// @vitest-environment jsdom
import React from 'react';
import { mockGalleryGeometry } from '../support/galleryGeometry';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ArtistPreferenceActions } from '../../components/ArtistPreferenceActions';
import { ImageShareOverlay } from '../../components/ImageShareActions';
import { ArtistLibrary } from '../../components/ArtistLibrary';
vi.mock('../../services/artistUsage', async original => ({ ...await original<typeof import('../../services/artistUsage')>(), getArtistUsage: vi.fn(async () => ({ byTag: new Map(), indexed: 0, total: 0 })) }));
vi.mock('../../services/styleRollApi', async original => ({ ...await original<typeof import('../../services/styleRollApi')>(), loadRollBlocklist: async () => [], saveRollBlocklist: async (tags: string[]) => tags }));
import { CharacterLibrary } from '../../components/CharacterLibrary';
vi.mock('../../services/useCatalogGroups', () => ({ useCatalogGroups: () => ({ state: { revision: 0, groups: [], memberships: {} }, ready: true, busy: false, error: '', save: async () => {}, reload: async () => {} }) }));
import type { PromptChain } from '../../types';
import { IMPORT_SESSION_KEY } from '../../services/metadataService';
import { startGenerationJob } from '../../services/generationJob';
import { copySharedImage, downloadSharedImage } from '../../services/imageSharing';
import { clearImageDisplayPageOverride, getMobileImageDisplayPreferences, setMobileImageDisplayPreferences } from '../../services/imageDisplayPreferences';
vi.mock('../../services/imageSharing', async original => ({ ...await original<typeof import('../../services/imageSharing')>(), copySharedImage: vi.fn(async () => {}), downloadSharedImage: vi.fn(async () => {}) }));
import {
  getArtistDictionaryEntriesAt, getArtistDictionaryPage,
  getCharacterDictionaryEntriesAt, getCharacterDictionaryPage,
} from '../../services/tagDictionary';

vi.mock('../../services/anlasBudget', async original => ({ ...await original<typeof import('../../services/anlasBudget')>(), useAnlasBudget: () => ({ remaining: 100 }), estimateV45GenerationCost: () => 3 }));
vi.mock('../../services/naiUsage', async original => ({ ...await original<typeof import('../../services/naiUsage')>(), useNovelaiUsage: () => ({ info: null, refreshIfStale: async () => {} }) }));
vi.mock('../../services/naiRuntime', async original => ({ ...await original<typeof import('../../services/naiRuntime')>(), useNaiRuntime: () => undefined }));
const fixtures = vi.hoisted(() => ({
  favorites: new Map<string, any>(), revision: 0, listeners: new Set<() => void>(),
  artists: [
    { name: 'sample_artist_a', chinese: '画师甲', postCount: 80 },
    { name: 'sample_artist_z', chinese: '画师乙', postCount: 20 },
  ],
  characters: [
    { name: 'sample_character_a', chinese: '角色甲', postCount: 80 },
    { name: 'sample_character_z', chinese: '角色乙', postCount: 20 },
  ],
}));

vi.mock('../../services/collectionFavorites', async original => ({
  ...await original<typeof import('../../services/collectionFavorites')>(),
  ensureCollection: vi.fn(async () => {}), loadCollection: vi.fn(async () => []),
  collectionSnapshot: () => Array.from(fixtures.favorites.values()),
  collectionRevision: () => fixtures.revision,
  subscribeCollection: (listener: () => void) => { fixtures.listeners.add(listener); return () => { fixtures.listeners.delete(listener); }; },
  collectionTargetActive: (target: any) => {
    const item = fixtures.favorites.get(target.sourceType + ':' + target.sourceId);
    return Boolean(item && !item.archived && (!item.imageUrl || item.imageUrl === target.imageUrl || item.analysis?.collectionOriginalUrl === target.imageUrl));
  },
  toggleArtistPreference: vi.fn(async (tag: string) => {
    const key = 'artist:' + tag, active = !fixtures.favorites.has(key);
    if (active) fixtures.favorites.set(key, { sourceType: 'artist', sourceId: tag, archived: false }); else fixtures.favorites.delete(key);
    fixtures.revision++; fixtures.listeners.forEach(listener => listener()); return active;
  }),
  toggleCollectionTarget: vi.fn(async (target: any) => {
    const key = target.sourceType + ':' + target.sourceId, active = !fixtures.favorites.has(key);
    if (active) fixtures.favorites.set(key, { ...target, archived: false }); else fixtures.favorites.delete(key);
    fixtures.revision++; fixtures.listeners.forEach(listener => listener()); return active;
  }),
}));

// 只用合成目录和浏览器内存存储；禁止真实生图或网络图片读取。
// 生图的唯一接缝是后台任务提交：这里断言目录操作不会意外投递生成任务。
vi.mock('../../services/generationJob', async importOriginal => ({ ...await importOriginal<typeof import('../../services/generationJob')>(), startGenerationJob: vi.fn() }));
const confirmAction = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../../components/ConfirmDialog', () => ({ useConfirmDialog: () => confirmAction, useAlertDialogEffect: () => {} }));
vi.mock('../../components/DanbooruCover', () => ({ DanbooruCover: ({ tag, fixedSrc, kind, notify, onFavoriteChange, imageClassName, showSourceBadge }: any) =>
  <div data-testid={`cover-${tag}`} data-fixed-src={fixedSrc} data-image-class={imageClassName} data-show-source-badge={String(showSourceBadge)}>{tag}<ImageShareOverlay imageUrl={fixedSrc || '/synthetic/' + tag + '.png'} filename={tag + '.png'} notify={notify} favorite={{ imageUrl: fixedSrc || '/synthetic/' + tag + '.png', sourceType: kind, sourceId: tag }} onFavoriteChange={onFavoriteChange} /></div>,
}));
vi.mock('../../components/ArtistSampleCover', () => ({ ArtistSampleCover: ({ tag, pack, onPackChange, preferred, blocked, onBlock, imageClassName }: any) =>
  <div data-testid={`cover-${tag}`} data-image-class={imageClassName}>{tag}<ArtistPreferenceActions tag={tag} pack={pack} onPackChange={onPackChange} preferred={preferred} blocked={blocked} onBlock={onBlock} onFavorite={() => { void import('../../services/collectionFavorites').then(service => service.toggleArtistPreference(tag, '')); }} /></div>,
}));
vi.mock('../../services/artistSamples', async original => ({ ...await original<typeof import('../../services/artistSamples')>(),
  getArtistSampleStatus: vi.fn(async () => ({ available: true, canManage: true, packs: ['v45', 'v5'].map(id => ({ id, phase: 'ready', count: 2, revision: 'synthetic' })) })),
  getArtistSampleCatalog: vi.fn(async (pack: string) => ({ pack, revision: 'synthetic', tags: fixtures.artists.map(item => item.name) })),
  getArtistSampleDictionary: vi.fn(async () => fixtures.artists),
}));
vi.mock('../../services/artistSampleDrafts', () => ({ getArtistSampleData: vi.fn(async () => ({ templates: {}, samples: [] })), prepareArtistSampleImport: vi.fn() }));
// jsdom 没有容器宽度；布局由既有测试覆盖，这里直接渲染条目以验证目录状态。
vi.mock('../../components/ShortestColumnMasonry', async original => ({ ...await original<typeof import('../../components/ShortestColumnMasonry')>(), ShortestColumnMasonry: ({ items, columns, renderItem }: { items: unknown[]; columns: number; renderItem: (item: unknown) => React.ReactNode }) =>
  <div data-testid="masonry" data-columns={columns}>{items.map((item, index) => <React.Fragment key={index}>{renderItem(item)}</React.Fragment>)}</div>,
}));
vi.mock('../../services/danbooruService', () => ({ danbooruService: {
  getCoverSet: vi.fn(async () => ({ candidates: [] })),
} }));
vi.mock('../../services/tagDictionary', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/tagDictionary')>(),
  getArtistDictionaryPage: vi.fn(),
  getArtistDictionaryEntriesAt: vi.fn(),
  getCharacterDictionaryPage: vi.fn(),
  getCharacterDictionaryEntries: vi.fn(async () => fixtures.characters),
  getCharacterDictionaryEntriesAt: vi.fn(),
  searchArtistDictionary: vi.fn(async (query: string) => fixtures.artists.filter(item => item.name.includes(query))),
  searchCharacterDictionary: vi.fn(async (query: string) => fixtures.characters.filter(item => item.name.includes(query))),
  searchTagDictionary: vi.fn(async () => []),
  lookupTagTranslations: vi.fn(async (tags: string[]) => new Map(tags.map(tag => [tag.toLowerCase(), { name: tag, chinese: `合成译文:${tag}`, category: 0, categoryLabel: '一般', postCount: 10, isNovelAI: false }]))),
  lookupTagCatalogEntries: vi.fn(async () => new Map()),
  preloadTagDictionary: vi.fn(),
}));

const originalScrollTo = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo');
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
const copy = vi.fn(async (_text: string) => {});
const custom: PromptChain = {
  id: 'synthetic-custom', userId: 'synthetic', type: 'character', name: '合成自定义角色',
  description: '', tags: [], basePrompt: 'blue hair, red coat', negativePrompt: '', modules: [],
  params: { width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral', seed: 1, qualityToggle: true, ucPreset: 0 },
  createdAt: 1, updatedAt: 1,
};
type Kind = 'artist' | 'character';
it('自定义角色图片操作不选择或打开详情，详情大图沿用右上分享', async () => {
  const saved = { ...custom, previewImage: 'data:image/png;base64,c3ludGhldGlj' };
  const view = renderLibrary('character', 390, [saved]);
  const card = await screen.findByRole('button', { name: '查看角色：' + custom.name });
  expectCustomCardLayout(card, true);
  expect(card.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(within(card).getByRole('button', { name: '收藏' }));
  await waitFor(() => expect(within(card).getByRole('button', { name: '取消收藏' })).toBeTruthy());
  expect(screen.queryByRole('complementary', { name: custom.name })).toBeNull();
  expect(view.onSelect).not.toHaveBeenCalled();
  fireEvent.click(card);
  const detail = screen.getByRole('complementary', { name: custom.name });
  expect(card.getAttribute('aria-pressed')).toBe('true');
  expect(within(detail).getByRole('img', { name: custom.name })).toBeTruthy();
  expect(within(detail).getByRole('button', { name: '复制提示词' })).toBeTruthy();
  fireEvent.click(within(detail).getByRole('button', { name: '下载图片' }));
  await waitFor(() => expect(downloadSharedImage).toHaveBeenLastCalledWith(saved.previewImage, 'character-' + custom.name + '.png', false, undefined, { category: 'images-covers' }));
  fireEvent.click(within(detail).getByRole('button', { name: '复制图片' }));
  await waitFor(() => expect(copySharedImage).toHaveBeenLastCalledWith(saved.previewImage, false));
  fireEvent.click(within(detail).getByRole('button', { name: '放大查看：' + custom.name }));
  const lightbox = screen.getByRole('dialog', { name: '图片预览' });
  const imageCopies = screen.getAllByRole('button', { name: '复制图片' });
  imageCopies.forEach(button => expect(button.closest('.image-card-actions')).toBeTruthy());
  expect(within(detail).getAllByRole('button', { name: '复制图片' })).toHaveLength(1);
  expect(within(lightbox).getAllByRole('button', { name: '复制图片' })).toHaveLength(1);
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '图片预览' })).toBeNull());
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('complementary', { name: custom.name })).toBeNull());
  expect(view.onSelect).not.toHaveBeenCalled();
});
const entriesFor = (kind: Kind) => kind === 'artist' ? fixtures.artists : fixtures.characters;
const getEntriesFor = (kind: Kind) => kind === 'artist' ? getArtistDictionaryEntriesAt : getCharacterDictionaryEntriesAt;
/** 画师与角色收藏都从目录进入，抽取动作仍保留各自命名。 */
const kindLabels = (kind: Kind) => kind === 'artist'
  ? { draw: '随机选画师', redraw: '再选一批' }
  : { draw: '随机抽卡', redraw: '再抽一批' };
/** 角色库默认单击打开详情，多选需先点顶栏「多选」；画师库直接点卡片选择。 */
const enterSelection = (kind: Kind) => {
  if (kind !== 'character') return;
  const control = screen.queryByRole('button', { name: '多选' });
  if (control) fireEvent.click(control);
};
const cardSelected = (kind: Kind, card: HTMLElement) => kind === 'artist'
  ? card.getAttribute('aria-pressed') === 'true'
  : card.getAttribute('aria-checked') === 'true';
/** 收藏筛选在筛选面板的「只看收藏」开关，不再占用目录分组。 */
const chooseFavorites = (_kind: Kind, enabled = true) => {
  if (!screen.queryByRole('button', { name: '只看收藏' })) fireEvent.click(screen.getByRole('button', { name: '筛选' }));
  const toggle = screen.getByRole('button', { name: '只看收藏' });
  if ((toggle.getAttribute('aria-pressed') === 'true') !== enabled) fireEvent.click(toggle);
};
const seedFavorites = (kind: Kind, names: string[]) => {
  if (kind === 'character') localStorage.setItem('nai_character_favorites', JSON.stringify(names.map(name => `catalog:${name}`)));
  else names.forEach(name => fixtures.favorites.set(`artist:${name}`, { sourceType: 'artist', sourceId: name, archived: false }));
};

it.each(['nai_chain_favs', 'nai_character_favorites'] as const)('自建角色兼容%s旧标记，换封面保留角色收藏来源，取消后保留无图标记', async key => {
  const current = { ...custom, previewImage: '/api/assets/current.png' };
  const changed = { ...custom, id: 'changed', name: '已换封面的角色', previewImage: '/api/assets/changed.png' };
  const missing = { ...custom, id: 'missing', name: '无封面旧角色' };
  const raw = JSON.stringify([current.id, changed.id, missing.id, 'unknown'].map(id => key === 'nai_chain_favs' ? id : `custom:${id}`));
  localStorage.setItem(key, raw);
  fixtures.favorites.set('character:' + current.id, { sourceType: 'character', sourceId: current.id, imageUrl: '/api/inspirations/saved/image', analysis: { collectionOriginalUrl: current.previewImage } });
  fixtures.favorites.set('character:' + changed.id, { sourceType: 'character', sourceId: changed.id, imageUrl: '/api/assets/previous.png' });
  renderLibrary('character', 1280, [current, changed, missing]);
  const card = screen.getByRole('button', { name: '查看角色：' + current.name });
  expect(within(card).getByRole('button', { name: '取消收藏' })).toBeTruthy();
  expect(within(screen.getByRole('button', { name: '查看角色：' + changed.name })).getByRole('button', { name: '收藏' })).toBeTruthy();
  await screen.findByTestId('cover-' + fixtures.characters[0].name);
  fireEvent.click(screen.getByRole('button', { name: '筛选' }));
  chooseFavorites('character');
  expect(screen.getByRole('button', { name: '查看角色：' + current.name })).toBeTruthy();
  expect(screen.getByRole('button', { name: '查看角色：' + missing.name })).toBeTruthy();
  expect(screen.getByRole('button', { name: '查看角色：' + changed.name })).toBeTruthy();
  act(() => { fixtures.favorites.get('character:' + current.id).archived = true; fixtures.revision++; fixtures.listeners.forEach(listener => listener()); });
  expect(screen.queryByRole('button', { name: '查看角色：' + current.name })).toBeNull();
  expect(screen.getByRole('button', { name: '查看角色：' + missing.name })).toBeTruthy();
  expect(localStorage.getItem(key)).toBe(raw);
});

function renderLibrary(kind: Kind, width = 1280, chains: PromptChain[] = [], selectionFocusEnabled = true) {
  vi.stubGlobal('innerWidth', width);
  const notify = vi.fn();
  const navigate = vi.fn();
  const onCreate = vi.fn();
  const onSelect = vi.fn();
  const onUpdateChain = vi.fn();
  const onDelete = vi.fn(async (_id: string) => {});
  const view = kind === 'artist'
    ? render(<ArtistLibrary selectionFocusEnabled={selectionFocusEnabled} notify={notify} onNavigateToPlayground={navigate} />)
    : render(<CharacterLibrary chains={chains} selectionFocusEnabled={selectionFocusEnabled} onCreate={onCreate} onSelect={onSelect} onDelete={onDelete} onUpdateChain={onUpdateChain} onNavigateToPlayground={navigate} notify={notify} />);
  return { ...view, navigate, onCreate, onSelect, onUpdateChain, onDelete, notify };
}

function expectCustomCardLayout(card: HTMLElement, hasPreview: boolean) {
  const remove = within(card).getByRole('button', { name: '删除这个自定义角色' });
  const edit = within(card).getByRole('button', { name: '编辑自定义角色信息' });
  const left = remove.parentElement!;
  const right = edit.parentElement!;
  // 左侧删除与右侧分享按悬停显露；未收藏的爱心同样收起，已收藏才留在封面上。
  expect(left.hasAttribute('data-image-action-left')).toBe(true);
  expect(left.classList.contains('hover-reveal-md')).toBe(true);
  expect(within(left).getAllByRole('button')).toEqual([remove]);
  expect(right.getAttribute('data-card-action')).toBe('true');
  expect(right.classList.contains('image-card-actions')).toBe(true);
  expect(within(right).getAllByRole('button').map(button => button.getAttribute('aria-label')))
    .toEqual(hasPreview ? ['收藏', '重新生成封面', '编辑自定义角色信息'] : ['生成封面', '编辑自定义角色信息']);
  for (const button of within(right).getAllByRole('button')) {
    // 浮层按钮尺寸统一走 --nai-float-control（nai-float-btn），并用 mobile-size-locked 避免手机 44px 触控下限把它撑成竖条。
    for (const token of ['nai-float-btn', 'mobile-size-locked']) expect(button.classList.contains(token)).toBe(true);
  }
  const favorite = within(card).queryByRole('button', { name: '收藏' });
  if (hasPreview) { expect(right.contains(favorite)).toBe(true); expect(favorite!.classList.contains('hover-reveal-md')).toBe(true); }
  else expect(favorite).toBeNull();
  expect(edit.classList.contains('hover-reveal-md')).toBe(true);
}

beforeEach(() => {
  document.documentElement.dataset.motion = 'full';
  localStorage.clear(); sessionStorage.clear(); vi.clearAllMocks(); fixtures.favorites.clear(); fixtures.revision++;
  confirmAction.mockResolvedValue(true);
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('本测试禁止联网'); }));
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private callback: IntersectionObserverCallback) {}
    observe(target: Element) {
      if (target.classList.contains('bg-gray-200') || target.classList.contains('bg-gray-100') || target.classList.contains('h-full')) {
        this.callback([{ target, isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
      }
    }
    unobserve() {} disconnect() {}
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } });
  vi.mocked(getArtistDictionaryPage).mockImplementation(async () => ({ entries: fixtures.artists, total: 2, page: 0, pageSize: 500, pageCount: 1 }));
  vi.mocked(getCharacterDictionaryPage).mockImplementation(async () => ({ entries: fixtures.characters, total: 2, page: 0, pageSize: 500, pageCount: 1 }));
  vi.mocked(getArtistDictionaryEntriesAt).mockImplementation(async indices => indices.map(index => fixtures.artists[index]));
  vi.mocked(getCharacterDictionaryEntriesAt).mockImplementation(async indices => indices.map(index => fixtures.characters[index]));
});

afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete document.documentElement.dataset.motion;
  if (originalScrollTo) Object.defineProperty(HTMLElement.prototype, 'scrollTo', originalScrollTo);
  else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo;
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  else Reflect.deleteProperty(navigator, 'clipboard');
});

describe.each<Kind>(['artist', 'character'])('%s 目录只负责 Tag 取用', kind => {
  it.each(['masonry', 'portrait', 'square'] as const)('%s布局的手机/桌面列数按当前页面覆盖，全局及另一目录不受影响', async layout => {
    const page = kind === 'artist' ? 'artists' : 'characters';
    const other = kind === 'artist' ? 'characters' : 'artists';
    setMobileImageDisplayPreferences({ layout, columns: 3, desktopColumns: 5 });
    setMobileImageDisplayPreferences({ layout: 'square', columns: 1, desktopColumns: 1 }, other);
    const { container } = renderLibrary(kind);
    await screen.findByTestId(`cover-${entriesFor(kind)[0].name}`);
    const expectColumns = (count: number) => {
      if (layout === 'masonry') expect(screen.getByTestId('masonry').getAttribute('data-columns')).toBe(String(count));
      else expect((container.querySelector(`.workspace-${kind}-grid`) as HTMLElement).style.getPropertyValue('--mobile-gallery-columns')).toBe(String(count));
    };
    expectColumns(5);
    act(() => setMobileImageDisplayPreferences({ layout, columns: 1, desktopColumns: 2 }, page));
    expectColumns(2);
    act(() => { vi.stubGlobal('innerWidth', 390); window.dispatchEvent(new Event('resize')); });
    expectColumns(1);
    act(() => clearImageDisplayPageOverride(page));
    expectColumns(3);
    expect(getMobileImageDisplayPreferences().desktopColumns).toBe(5);
    expect(getMobileImageDisplayPreferences(other).desktopColumns).toBe(1);
  });

  it('瀑布流封面在真实比例测出前完整显示', async () => {
    localStorage.setItem('nai_mobile_image_display', JSON.stringify({ layout: 'masonry' }));
    renderLibrary(kind);
    const tag = kind === 'artist' ? fixtures.artists[0].name : fixtures.characters[0].name;
    const cover = await screen.findByTestId(`cover-${tag}`);
    expect(cover.getAttribute('data-image-class')).toBe('h-full w-full object-contain');
  });

  it.each([1280, 390])('宽度 %s 多选保留已选亮度，其余沿用 AITag 暗度；取消、清空和导入后恢复', async width => {
    localStorage.setItem('nai_mobile_image_display', JSON.stringify({ layout: width === 390 ? 'portrait' : 'masonry' }));
    const { container } = renderLibrary(kind, width, kind === 'character' ? [custom] : []);
    if (width === 390) container.classList.add('dark', 'safe-mode');
    const entries = entriesFor(kind);
    await screen.findByTestId(`cover-${entries[0].name}`);
    enterSelection(kind);
    const first = screen.getByTestId(`cover-${entries[0].name}`).closest<HTMLElement>('[data-gallery-work-id]')!;
    const second = screen.getByTestId(`cover-${entries[1].name}`).closest<HTMLElement>('[data-gallery-work-id]')!;
    const cards = screen.getAllByRole(kind === 'character' ? 'checkbox' : 'button', { name: /^选择(?:画师|角色)：/ });
    const expectNormal = () => cards.forEach(card => expect(card.className).not.toContain('brightness-'));
    expectNormal();
    fireEvent.click(first);
    expect(cardSelected(kind, first)).toBe(true);
    expect(first.className).not.toContain('brightness-');
    cards.filter(card => card !== first).forEach(card => expect(card.className).toContain('brightness-[.7]'));
    fireEvent.click(second);
    expect(cardSelected(kind, second)).toBe(true);
    expect(first.className).not.toContain('brightness-');
    expect(second.className).not.toContain('brightness-');
    fireEvent.click(first);
    expect(first.className).toContain('brightness-[.7]');
    fireEvent.keyDown(second, { key: ' ' });
    expectNormal();
    if (kind === 'character') {
      const customCard = screen.getByRole('checkbox', { name: `选择角色：${custom.name}` });
      fireEvent.click(customCard);
      expect(customCard.className).not.toContain('brightness-');
      expect(first.className).toContain('brightness-[.7]');
      fireEvent.click(customCard);
      expectNormal();
    }
    fireEvent.keyDown(first, { key: 'Enter' });
    expect(second.className).toContain('brightness-[.7]');
    fireEvent.click(screen.getByRole('button', { name: '清空' }));
    expectNormal();
    fireEvent.click(first);
    fireEvent.click(screen.getByRole('button', { name: '导入实验室' }));
    expectNormal();
  });

  it.each([false, true])('抽卡=%s：点击居中但保留多选；切换筛选释放旧定位', async gacha => {
    const labels = kindLabels(kind);
    renderLibrary(kind);
    const entries = entriesFor(kind);
    await screen.findByTestId(`cover-${entries[0].name}`);
    if (gacha) {
      fireEvent.click(screen.getByRole('button', { name: labels.draw }));
      await screen.findByRole('button', { name: labels.redraw });
    }
    enterSelection(kind);
    const cards = entries.map(entry => screen.getByTestId(`cover-${entry.name}`).closest<HTMLElement>('[data-gallery-work-id]')!);
    const { root, scrollCalls } = mockGalleryGeometry(cards);
    fireEvent.click(cards[0]);
    expect(root.scrollTop).toBe(1650);
    expect(scrollCalls).toContainEqual({ top: 1650, behavior: 'smooth' });
    fireEvent.click(cards[1]);
    expect(root.scrollTop).toBe(2450);
    cards.forEach(card => { expect(cardSelected(kind, card)).toBe(true); expect(card.className).not.toContain('brightness-'); });
    fireEvent.click(screen.getByRole('button', { name: /^筛选/ }));
    fireEvent.change(screen.getByRole('combobox', { name: kind === 'artist' ? '画师排序' : '角色排序' }), { target: { value: 'name-asc' } });
    fireEvent.keyDown(window, { key: 'Escape' });
    await screen.findByTestId(`cover-${entries[0].name}`);
    const currentCards = entries.map(entry => screen.getByTestId(`cover-${entry.name}`).closest<HTMLElement>('[data-gallery-work-id]')!);
    expect(root.scrollTop).toBe(0);
    const currentGeometry = mockGalleryGeometry(currentCards);
    currentGeometry.tops[1] = 3000; root.scrollTop = 400;
    await act(async () => { root.style.paddingTop = '1px'; await new Promise(resolve => setTimeout(resolve, 40)); });
    expect(root.scrollTop).toBe(400);
    expect(cardSelected(kind, currentCards[0])).toBe(true);
  });

  it('主动切换收藏和搜索回到顶部，异步尺寸变化保留当前浏览位置', async () => {
    renderLibrary(kind);
    const entries = entriesFor(kind);
    await screen.findByTestId(`cover-${entries[0].name}`);
    const cards = entries.map(entry => screen.getByTestId(`cover-${entry.name}`).closest<HTMLElement>('[aria-pressed]')!);
    const { root } = mockGalleryGeometry(cards);
    root.scrollTop = 1600;
    fireEvent.click(screen.getByRole('button', { name: /^筛选/ }));
    chooseFavorites(kind);
    expect(root.scrollTop).toBe(0);
    root.scrollTop = 800;
    chooseFavorites(kind, false);
    expect(root.scrollTop).toBe(0);
    fireEvent.keyDown(window, { key: 'Escape' });
    root.scrollTop = 900;
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: entries[0].name } });
    expect(root.scrollTop).toBe(0);
    root.scrollTop = 400;
    await act(async () => { root.style.paddingTop = '1px'; await new Promise(resolve => setTimeout(resolve, 40)); });
    expect(root.scrollTop).toBe(400);
  });

  it('关闭选中聚焦后仍可多选，但不会压暗或自动居中', async () => {
    renderLibrary(kind, 1280, [], false);
    const entries = entriesFor(kind);
    await screen.findByTestId(`cover-${entries[0].name}`);
    enterSelection(kind);
    const cards = entries.map(entry => screen.getByTestId(`cover-${entry.name}`).closest<HTMLElement>('[data-gallery-work-id]')!);
    const { root, scrollCalls } = mockGalleryGeometry(cards);
    root.scrollTop = 200;
    fireEvent.click(cards[0]);
    expect(cardSelected(kind, cards[0])).toBe(true);
    expect(root.scrollTop).toBe(200);
    expect(scrollCalls).toEqual([]);
    cards.forEach(card => expect(card.className).not.toContain('brightness-'));
  });
  it.each([1280, 390])('宽度 %s 保留核心入口，不藏起旧测试功能', async width => {
    const { container } = renderLibrary(kind, width);
    await screen.findByTestId(`cover-${entriesFor(kind)[0].name}`);
    const toolbar = within(container.querySelector('header')!);
    // 核心入口仍按原顺序直出顶栏；手机端另外把低频动作挂进「更多操作」弹层，只做补充、不替代这些入口。
    expect(toolbar.getAllByRole('button').map(button => button.getAttribute('aria-label')).filter(Boolean)).toEqual([
      '分组导航',
      '筛选', ...(kind === 'character' ? ['多选'] : []), kindLabels(kind).draw, kind === 'artist' ? '画师库设置' : '角色库设置', ...(kind === 'character' ? ['新建自定义角色'] : []),
      '更多操作',
    ]);
    if (kind === 'artist') {
      // 画师样张模型收进「筛选画师」弹层顶部，桌面与手机共用，不占顶栏。
      expect(toolbar.queryByRole('group', { name: '画师样张模型' })).toBeNull();
      const filterTrigger = toolbar.getByRole('button', { name: '筛选' });
      fireEvent.click(filterTrigger);
      const packs = within(screen.getByRole('dialog', { name: '筛选画师' }).querySelector('[aria-label="画师样张模型"]') as HTMLElement);
      expect(packs.getAllByRole('button')).toHaveLength(2);
      expect(packs.getAllByRole('button').filter(button => button.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
      fireEvent.click(filterTrigger);
    }
    // 「更多操作」里的动作必须与顶栏可用入口一致，手机端才不是功能缩水。
    fireEvent.click(toolbar.getByRole('button', { name: '更多操作' }));
    const overflow = screen.getByRole('dialog', { name: '更多操作' });
    const overflowNames = kind === 'artist'
      ? [new RegExp(kindLabels(kind).draw), new RegExp('画师库设置')]
      : [new RegExp(kindLabels(kind).draw), new RegExp('角色库设置')];
    for (const name of overflowNames) expect(within(overflow).getByRole('button', { name })).toBeTruthy();
    fireEvent.click(within(overflow).getByRole('button', { name: '关闭' }));
    expect(screen.queryByRole('dialog', { name: '更多操作' })).toBeNull();
    expect(toolbar.getByRole('searchbox')).toBeTruthy();
    const draw = toolbar.getByRole('button', { name: kindLabels(kind).draw });
    expect(draw.getAttribute('data-tone')).toBe('neutral');
    for (const name of ['更多', '画师配置', '任务队列', '复制历史', '批量导入画师', '生成预览', '重新生成', '设为固定封面']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(startGenerationJob).not.toHaveBeenCalled();
    const requested = vi.mocked(fetch).mock.calls.map(call => String(call[0]));
    expect(requested.filter(url => url !== '/api/prompt-library-cover-data')).toEqual([]);
  });

  it('无 Key 也能选中并复制 Tag，不新建复制历史', async () => {
    localStorage.setItem('nai_copy_history', '保留的旧记录');
    renderLibrary(kind);
    await screen.findByTestId(`cover-${entriesFor(kind)[0].name}`);
    enterSelection(kind);
    fireEvent.click(screen.getByTestId(`cover-${entriesFor(kind)[0].name}`));
    expect(screen.queryByRole('dialog', { name: '画师权重与微调' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: '角色槽位与站位排布' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '复制全部' }));
    await waitFor(() => expect(copy).toHaveBeenCalledWith(`${kind === 'artist' ? 'artist:' : ''}${entriesFor(kind)[0].name}`));
    expect(localStorage.getItem('nai_copy_history')).toBe('保留的旧记录');
    expect(startGenerationJob).not.toHaveBeenCalled();
  });

  it('抽卡后收藏筛选退出抽卡，并显示完整收藏清单', async () => {
    const entry = entriesFor(kind)[0];
    seedFavorites(kind, [entry.name]);
    renderLibrary(kind);
    await screen.findByTestId(`cover-${entry.name}`);
    fireEvent.click(screen.getByRole('button', { name: kindLabels(kind).draw }));
    await screen.findByRole('button', { name: '返回完整目录' });
    expect(document.querySelector('[data-toolbar-count-badge]')?.textContent).toBe('2');
    // 「再抽一批」仍是常规操作，不抢主操作的强调色。
    expect(screen.getByRole('button', { name: kindLabels(kind).redraw }).getAttribute('data-tone')).toBe('neutral');
    if (kind === 'artist') expect(getArtistDictionaryEntriesAt).not.toHaveBeenCalled();
    else expect(vi.mocked(getEntriesFor(kind)).mock.calls.at(-1)?.[0]).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: '筛选' }));
    chooseFavorites(kind);
    expect(screen.queryByRole('button', { name: '返回完整目录' })).toBeNull();
    expect(screen.getAllByTestId(/^cover-/)).toHaveLength(1);
    expect(screen.getByTestId(`cover-${entry.name}`)).toBeTruthy();
    chooseFavorites(kind, false);
    expect(screen.getAllByTestId(/^cover-/)).toHaveLength(2);
  });

  it('收藏的名称与热度排序作用于实际卡片', async () => {
    const entries = entriesFor(kind);
    seedFavorites(kind, entries.map(entry => entry.name));
    renderLibrary(kind);
    await screen.findByTestId(`cover-${entries[0].name}`);
    fireEvent.click(screen.getByRole('button', { name: '筛选' }));
    chooseFavorites(kind);
    const sort = screen.getByRole('combobox', { name: kind === 'artist' ? '画师排序' : '角色排序' });
    for (const value of ['name-desc', 'least']) {
      fireEvent.change(sort, { target: { value } });
      await waitFor(() => expect(screen.getAllByTestId(/^cover-/).map(node => node.getAttribute('data-testid'))).toEqual([
        `cover-${entries[1].name}`, `cover-${entries[0].name}`,
      ]));
    }
  });

  it('在途抽卡结果不能覆盖后来输入的搜索', async () => {
    let resolve!: (entries: typeof fixtures.artists) => void;
    if (kind === 'character') vi.mocked(getEntriesFor(kind)).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    renderLibrary(kind);
    await screen.findByTestId(`cover-${entriesFor(kind)[0].name}`);
    fireEvent.click(screen.getByRole('button', { name: kindLabels(kind).draw }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: entriesFor(kind)[1].name } });
    if (kind === 'character') await act(async () => { resolve([entriesFor(kind)[0]]); });
    await waitFor(() => expect(screen.getAllByTestId(/^cover-/)).toHaveLength(1));
    expect(screen.getByTestId(`cover-${entriesFor(kind)[1].name}`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '返回完整目录' })).toBeNull();
    expect(screen.getByRole('button', { name: kindLabels(kind).draw })).toBeTruthy();
  });
});

it('角色目录小池被近期批次覆盖后仍随机换批，不固定抽热度前12位', async () => {
  const catalog = Array.from({ length: 13 }, (_, index) => ({ name: `small_pool_character_${index}`, chinese: '', postCount: 13 - index }));
  vi.mocked(getCharacterDictionaryPage).mockResolvedValue({ entries: catalog, total: 13, page: 0, pageSize: 500, pageCount: 1 });
  vi.mocked(getCharacterDictionaryEntriesAt).mockImplementation(async indices => indices.map(index => catalog[index]));
  let seed = 42;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  });
  renderLibrary('character');
  await screen.findByTestId('cover-small_pool_character_0');
  const catalogCard = screen.getByRole('button', { name: '查看角色：small pool character 0' });
  expect(within(catalogCard).getByTestId('cover-small_pool_character_0').getAttribute('data-show-source-badge')).toBe('false');
  fireEvent.click(screen.getByRole('button', { name: '随机抽卡' }));
  await screen.findByRole('button', { name: '返回完整目录' });
  expect(document.querySelector('[data-toolbar-count-badge]')?.textContent).toBe('12');
  const randomCard = screen.getAllByRole('button', { name: /^查看角色：small pool character / })[0];
  const randomCover = within(randomCard).getByTestId(/^cover-small_pool_character_/);
  expect(randomCover.getAttribute('data-show-source-badge')).toBe('false');
  for (let round = 1; round < 6; round++) {
    fireEvent.click(screen.getByRole('button', { name: '再抽一批' }));
    await waitFor(() => expect(getCharacterDictionaryEntriesAt).toHaveBeenCalledTimes(round + 1));
  }
  const batches = vi.mocked(getCharacterDictionaryEntriesAt).mock.calls.map(([indices]) => {
    expect(new Set(indices).size).toBe(12);
    return [...indices].sort((left, right) => left - right).join(',');
  });
  expect(new Set(batches.slice(2)).size).toBeGreaterThan(1);
  expect(startGenerationJob).not.toHaveBeenCalled();
});

it('角色目录为空时仍能抽取自定义角色，不生成预览', async () => {
  vi.mocked(getCharacterDictionaryPage).mockResolvedValue({ entries: [], total: 0, page: 0, pageSize: 500, pageCount: 0 });
  const p = renderLibrary('character', 1280, [custom]);
  fireEvent.click(screen.getByRole('button', { name: '角色库设置' }));
  fireEvent.change(screen.getByRole('combobox', { name: '抽卡范围' }), { target: { value: 'custom' } });
  fireEvent.keyDown(window, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: '随机抽卡' }));
  await screen.findByRole('button', { name: '返回完整目录' });
  expect(document.querySelector('[data-toolbar-count-badge]')?.textContent).toBe('1');
  expect(getCharacterDictionaryEntriesAt).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: '生成预览' })).toBeNull();
  const card = screen.getByRole('button', { name: `查看角色：${custom.name}` });
  fireEvent.click(within(card).getByRole('button', { name: '编辑自定义角色信息' }));
  expect(screen.getByRole('dialog', { name: '编辑角色' })).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox', { name: '角色名称' }), { target: { value: '新的角色名称' } });
  fireEvent.click(screen.getByRole('button', { name: '保存角色' }));
  await waitFor(() => expect(p.onUpdateChain).toHaveBeenCalledWith(custom.id, expect.objectContaining({
    name: '新的角色名称', description: '', tags: [], basePrompt: 'blue hair, red coat', negativePrompt: '',
  })));
  const updated = { ...custom, name: '新的角色名称', previewImage: '/synthetic-updated-cover.webp' };
  p.rerender(<CharacterLibrary chains={[updated]} onCreate={p.onCreate} onSelect={p.onSelect} onDelete={p.onDelete} onUpdateChain={p.onUpdateChain} onNavigateToPlayground={p.navigate} notify={p.notify} />);
  const updatedCard = screen.getByRole('button', { name: '查看角色：新的角色名称' });
  await waitFor(() => expect(within(updatedCard).getByRole('img', { name: updated.name }).getAttribute('src')).toContain(updated.previewImage));
  expect(within(updatedCard).getByRole('button', { name: '重新生成封面' })).toBeTruthy();
  expect(p.onSelect).not.toHaveBeenCalled(); expect(p.navigate).not.toHaveBeenCalled();
});

it('自定义角色保留创建入口，画师选择仍能送往实验室', async () => {
  const view = renderLibrary('character');
  fireEvent.click(screen.getByRole('button', { name: '新建自定义角色' }));
  fireEvent.change(screen.getByPlaceholderText(/角色名称/), { target: { value: '合成新角色' } });
  fireEvent.click(screen.getByRole('button', { name: '保存角色' }));
  expect(view.onCreate).toHaveBeenCalledWith('合成新角色', '', 'character');
  view.unmount();
  const artistView = renderLibrary('artist');
  fireEvent.click(await screen.findByTestId('cover-sample_artist_a'));
  fireEvent.click(screen.getByRole('button', { name: '导入实验室' }));
  expect(JSON.parse(sessionStorage.getItem(IMPORT_SESSION_KEY)!)).toMatchObject({ prompt: 'artist:sample_artist_a', mode: 'append-prompt' });
  expect(artistView.navigate).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: '复制全部' })).toBeNull();
  expect(startGenerationJob).not.toHaveBeenCalled();
});

it.each([1280, 390])('宽度 %s 角色详情与大图预览可关闭，新建窗口不提交资料', async width => {
  vi.stubGlobal('innerWidth', width);
  const onCreate = vi.fn(), onSelect = vi.fn(), onDelete = vi.fn(), onUpdateChain = vi.fn();
  const view = render(<div className="agent-stage safe-mode dark">
    <aside className="relative z-40">侧边栏</aside>
    <main className="isolate overflow-hidden"><CharacterLibrary chains={[{ ...custom, previewImage: '/synthetic.png' }]}
      onCreate={onCreate} onSelect={onSelect} onDelete={onDelete} onUpdateChain={onUpdateChain} onNavigateToPlayground={vi.fn()} notify={vi.fn()} /></main>
  </div>);
  const card = view.container.querySelector<HTMLButtonElement>(`[data-return-item-id="${custom.id}"]`)!;
  fireEvent.click(card);
  const detail = screen.getByRole('complementary', { name: custom.name });
  expect(detail.classList.contains('aitag-detail-panel--open')).toBe(true);
  expect(detail.classList.contains('fixed')).toBe(true);
  expect(detail.classList.contains('z-[1250]')).toBe(true);
  fireEvent.click(within(detail).getByRole('button', { name: '放大查看：' + custom.name }));
  const desktop = screen.getByRole('dialog', { name: '图片预览' });
  expect(desktop.classList.contains('z-[1500]')).toBe(true);
  const image = within(desktop).getByRole('img');
  fireEvent.click(within(desktop).getByRole('button', { name: '放大图片' }));
  expect(image.style.transform).toContain('scale(1.25)');
  fireEvent.click(within(desktop).getByRole('button', { name: '适应窗口' }));
  expect(image.style.transform).toContain('scale(1)');
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  if (screen.queryByRole('complementary', { name: custom.name })) fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('complementary', { name: custom.name })).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: '新建自定义角色' }));
  const create = screen.getByRole('dialog', { name: '新建角色' });
  expect(create.closest('.fixed')?.parentElement).toBe(view.container.firstElementChild);
  expect(create.closest('main')).toBeNull();
  fireEvent.click(within(create).getByRole('button', { name: '取消' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  for (const action of [onCreate, onSelect, onDelete, onUpdateChain]) expect(action).not.toHaveBeenCalled();
});

it('角色送往独立槽位时默认 AI 构图，目录不强制站位', async () => {
  const view = renderLibrary('character');
  await screen.findByTestId(`cover-${fixtures.characters[0].name}`);
  enterSelection('character');
  fireEvent.click(screen.getByRole('checkbox', { name: '选择角色：角色甲' }));
  fireEvent.click(screen.getByRole('checkbox', { name: '选择角色：角色乙' }));
  fireEvent.click(screen.getByRole('button', { name: '导入实验室' }));
  const imported = JSON.parse(sessionStorage.getItem(IMPORT_SESSION_KEY)!);
  expect(imported.mode).toBe('append-character');
  expect(imported.params.useCoords).toBe(false);
  expect(imported.params.characters.map((character: { prompt: string; x: number; y: number }) => ({ prompt: character.prompt, x: character.x, y: character.y })))
    .toEqual(fixtures.characters.map(character => ({ prompt: character.name, x: 0.5, y: 0.5 })));
  expect(view.navigate).toHaveBeenCalledOnce();
  expect(startGenerationJob).not.toHaveBeenCalled();
});

it('角色详情页点击「导入实验室」走独立角色槽通道，携带名称与专属负面而不覆盖全局参数', async () => {
  const customWithCover = {
    ...custom,
    previewImage: '/synthetic-custom-cover.webp',
    basePrompt: 'silver hair, red eyes',
    negativePrompt: 'bad anatomy',
  };
  const view = renderLibrary('character', 1280, [customWithCover]);
  const card = await screen.findByRole('button', { name: `查看角色：${customWithCover.name}` });
  fireEvent.click(card);
  fireEvent.click(screen.getByRole('button', { name: '送到实验室' }));
  const imported = JSON.parse(sessionStorage.getItem(IMPORT_SESSION_KEY)!);
  expect(imported.mode).toBe('append-character');
  expect(imported.params.characters).toHaveLength(1);
  expect(imported.params.characters[0]).toMatchObject({
    name: customWithCover.name,
    prompt: 'silver hair, red eyes',
    negativePrompt: 'bad anatomy',
    x: 0.5,
    y: 0.5,
  });
  expect(imported.params.steps).toBeUndefined();
  expect(view.navigate).toHaveBeenCalledOnce();
});

it('自定义角色卡片铅笔编辑成分与负面提示词，不切入工作台', async () => {
  const p = renderLibrary('character', 1280, [custom]);
  const card = await screen.findByRole('button', { name: '查看角色：合成自定义角色' });
  const edit = within(card).getByRole('button', { name: '编辑自定义角色信息' });
  expectCustomCardLayout(card, false);
  expect(within(card).queryByText('Danbooru')).toBeNull();
  expect(within(card).queryByRole('button', { name: '编辑' })).toBeNull();
  fireEvent.click(edit);
  const dialog = screen.getByRole('dialog', { name: '编辑角色' });
  fireEvent.click(within(dialog).getByRole('button', { name: '编辑此段' }));
  fireEvent.change(within(dialog).getByRole('textbox', { name: '成分提示词' }), { target: { value: 'new positive' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '负面提示词' }));
  fireEvent.change(within(dialog).getByRole('combobox', { name: '负面提示词' }), { target: { value: 'new negative' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '保存角色' }));
  await waitFor(() => expect(p.onUpdateChain).toHaveBeenCalledWith(custom.id, expect.objectContaining({
    name: custom.name, description: '', tags: [], basePrompt: 'new positive', negativePrompt: 'new negative',
  })));
  expect(p.onSelect).not.toHaveBeenCalled(); expect(p.navigate).not.toHaveBeenCalled();
  expect(startGenerationJob).not.toHaveBeenCalled();
  const updated = { ...custom, previewImage: '/synthetic-updated-cover.webp', basePrompt: 'new positive', negativePrompt: 'new negative' };
  p.rerender(<CharacterLibrary chains={[updated]} onCreate={p.onCreate} onSelect={p.onSelect} onDelete={p.onDelete} onUpdateChain={p.onUpdateChain} onNavigateToPlayground={p.navigate} notify={p.notify} />);
  const updatedCard = screen.getByRole('button', { name: `查看角色：${custom.name}` });
  await waitFor(() => expect(within(updatedCard).getByRole('img', { name: custom.name }).getAttribute('src')).toContain(updated.previewImage));
  expectCustomCardLayout(updatedCard, true);
  expect(p.onSelect).not.toHaveBeenCalled(); expect(p.navigate).not.toHaveBeenCalled();
});

it('自定义角色抽卡卡片和已打开的大图随最新封面一起更新', async () => {
  const original = { ...custom, previewImage: '/synthetic-original-cover.webp' };
  const p = renderLibrary('character', 1280, [original]);
  fireEvent.click(screen.getByRole('button', { name: '角色库设置' }));
  fireEvent.change(screen.getByRole('combobox', { name: '抽卡范围' }), { target: { value: 'custom' } });
  fireEvent.keyDown(window, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: '随机抽卡' }));
  await screen.findByRole('button', { name: '返回完整目录' });
  expect(document.querySelector('[data-toolbar-count-badge]')?.textContent).toBe('1');
  const card = screen.getByRole('button', { name: `查看角色：${custom.name}` });
  fireEvent.click(card);
  const viewer = screen.getByRole('complementary', { name: custom.name });
  expect(within(viewer).getByRole('img', { name: custom.name }).getAttribute('src')).toContain(original.previewImage);
  const updated = { ...original, previewImage: '/synthetic-replaced-cover.webp' };
  p.rerender(<CharacterLibrary chains={[updated]} onCreate={p.onCreate} onSelect={p.onSelect} onDelete={p.onDelete} onUpdateChain={p.onUpdateChain} onNavigateToPlayground={p.navigate} notify={p.notify} />);
  expect(within(viewer).getByRole('img', { name: custom.name }).getAttribute('src')).toContain(updated.previewImage);
  await waitFor(() => expect(within(card).getByRole('img', { name: custom.name }).getAttribute('src')).toContain(updated.previewImage));
  expect(p.onSelect).not.toHaveBeenCalled(); expect(p.navigate).not.toHaveBeenCalled();
});

it.each<Kind>(['artist', 'character'])('%s 手机卡片爱心常驻，收藏不改变所选 Tag，角色保留长按操作', async kind => {
  renderLibrary(kind, 390);
  const entry = entriesFor(kind)[0];
  const card = await screen.findByRole('button', { name: `${kind === 'artist' ? '选择画师' : '查看角色'}：${kind === 'artist' ? entry.name : entry.chinese}` });
  if (kind === 'character') { longPress(card); expect(card.getAttribute('data-press-revealed')).toBe('true'); }
  expect(card.getAttribute('aria-pressed')).toBe('false');
  const favorite = within(card).getByRole('button', { name: kind === 'artist' ? '偏好画师：' + fixtures.artists[0].name : '收藏' });
  // 爱心常驻卡片右上浮层（不参与长按揭示）；尺寸走共享浮层控件与触控下限规范。
  expect(favorite.closest('.image-card-actions')).toBeTruthy();
  for (const token of kind === 'character' ? ['nai-float-btn', 'mobile-size-locked'] : ['mobile-touch']) expect(favorite.classList.contains(token)).toBe(true);
  expect(favorite.classList.contains('hover-reveal-touch')).toBe(false); fireEvent.click(favorite);
  await waitFor(() => expect(within(card).getByRole('button', { name: kind === 'artist' ? '取消偏好画师：' + fixtures.artists[0].name : '取消收藏' }).getAttribute('aria-pressed')).toBe('true')); expect(card.getAttribute('aria-pressed')).toBe('false');
});
it('自定义角色长按可用铅笔，详情编辑入口也打开同一信息窗而不进工作台', async () => {
  const roleWithCover = { ...custom, previewImage: '/synthetic-character.webp' };
  const p = renderLibrary('character', 390, [roleWithCover]); const card = screen.getByRole('button', { name: '查看角色：合成自定义角色' });
  longPress(card); expect(card.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(within(card).getByRole('button', { name: '编辑自定义角色信息' }));
  const editDialog = screen.getByRole('dialog', { name: '编辑角色' });
  fireEvent.click(within(editDialog).getByRole('button', { name: '关闭' }));
  fireEvent.click(card);
  const detail = await screen.findByRole('complementary', { name: custom.name });
  expect(detail).toBeTruthy();
  fireEvent.click(within(detail).getByRole('button', { name: '编辑' }));
  expect(screen.getByRole('dialog', { name: '编辑角色' })).toBeTruthy();
  expect(p.onSelect).not.toHaveBeenCalled(); expect(p.navigate).not.toHaveBeenCalled();
});

it.each([
  { width: 1280, previewImage: undefined }, { width: 390, previewImage: undefined },
  { width: 1280, previewImage: '/synthetic.png' }, { width: 390, previewImage: '/synthetic.png' },
])('宽度 $width、封面 $previewImage 的自定义角色沿用风格串按钮布局，词库角色不可删除；取消不删除', async ({ width, previewImage }) => {
  const p = renderLibrary('character', width, [{ ...custom, previewImage }]);
  const card = screen.getByRole('button', { name: `查看角色：${custom.name}` });
  if (width === 390) { longPress(card); expect(card.getAttribute('data-press-revealed')).toBe('true'); }
  const remove = within(card).getByRole('button', { name: '删除这个自定义角色' });
  expectCustomCardLayout(card, Boolean(previewImage));
  // 危险动作沿用卡片左侧浮层与固定尺寸 token；危险语义由下面的 tone:'danger' 确认框断言覆盖。
  expect(remove.classList.contains('mobile-size-locked')).toBe(true);
  expect(remove.closest('[data-image-action-left]')).toBeTruthy();
  if (previewImage) {
    fireEvent.click(within(card).getByRole('button', { name: '收藏' }));
    await waitFor(() => expect(within(card).getByRole('button', { name: '取消收藏' }).getAttribute('aria-pressed')).toBe('true'));
  }
  expect(card.getAttribute('aria-pressed')).toBe('false');
  const catalog = await screen.findByRole('button', { name: '查看角色：角色甲' });
  expect(within(catalog).queryByRole('button', { name: '删除这个自定义角色' })).toBeNull();
  confirmAction.mockResolvedValueOnce(false);
  fireEvent.click(remove);
  await waitFor(() => expect(confirmAction).toHaveBeenCalledWith(expect.objectContaining({ title: `删除“${custom.name}”？`, tone: 'danger' })));
  expect(p.onDelete).not.toHaveBeenCalled();
  fireEvent.click(remove);
  await waitFor(() => expect(p.onDelete).toHaveBeenCalledWith(custom.id));
  expect(card.getAttribute('aria-pressed')).toBe('false');
  expect(p.onSelect).not.toHaveBeenCalled();
  expect(startGenerationJob).not.toHaveBeenCalled();
});

it('自定义角色详情删除失败保留详情且只提示失败，重试成功关闭详情', async () => {
  const p = renderLibrary('character', 390, [{ ...custom, previewImage: '/synthetic.png' }]);
  const card = screen.getByRole('button', { name: `查看角色：${custom.name}` });
  fireEvent.click(card);
  const detail = screen.getByRole('complementary', { name: custom.name });
  const openDelete = () => {
    fireEvent.click(within(detail).getByRole('button', { name: '更多操作' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: '更多操作' })).getByRole('button', { name: '删除' }));
  };
  p.onDelete.mockRejectedValueOnce(new Error('合成删除失败'));
  openDelete();
  await waitFor(() => expect(p.notify).toHaveBeenCalledWith('删除失败，请稍后重试', 'error'));
  expect(p.notify).not.toHaveBeenCalledWith('自定义角色已删除');
  expect(p.onDelete).toHaveBeenCalledWith(custom.id);
  expect(card.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getAllByRole('complementary', { name: custom.name })).toHaveLength(1);
  openDelete();
  await waitFor(() => expect(p.notify).toHaveBeenCalledWith('自定义角色已删除'));
  expect(screen.queryByRole('complementary', { name: custom.name })).toBeNull();
  expect(card.getAttribute('aria-pressed')).toBe('false');
});

it('删除抽卡中的自定义角色后，父级刷新移除抽卡卡片且不打开工作台', async () => {
  const p = renderLibrary('character', 1280, [custom]);
  fireEvent.click(screen.getByRole('button', { name: '角色库设置' }));
  fireEvent.change(screen.getByRole('combobox', { name: '抽卡范围' }), { target: { value: 'custom' } });
  fireEvent.keyDown(window, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: '随机抽卡' }));
  await screen.findByRole('button', { name: '返回完整目录' });
  expect(document.querySelector('[data-toolbar-count-badge]')?.textContent).toBe('1');
  p.onDelete.mockImplementation(async () => {
    p.rerender(<CharacterLibrary chains={[]} onCreate={p.onCreate} onSelect={p.onSelect} onDelete={p.onDelete} onUpdateChain={p.onUpdateChain} onNavigateToPlayground={p.navigate} notify={p.notify} />);
  });
  fireEvent.click(screen.getByRole('button', { name: '删除这个自定义角色' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: `查看角色：${custom.name}` })).toBeNull());
  expect(p.onDelete).toHaveBeenCalledWith(custom.id);
  expect(p.onSelect).not.toHaveBeenCalled();
});

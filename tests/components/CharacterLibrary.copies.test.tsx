// @vitest-environment jsdom
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CharacterLibrary } from '../../components/CharacterLibrary';
import { CharacterCopyEditorDialog } from '../../components/CharacterCopyEditorDialog';
import { DEFAULT_NAI_RUNTIME } from '../../services/naiRuntime';
import { createDefaultRollTemplate } from '../../services/styleRoll';
import { buildCharacterCopyChainData } from '../../services/characterCopies';
import { pickDirectoryOption } from '../support/directoryPicker';
import type { CharacterDictionaryEntry } from '../../services/tagDictionary';
import type { PromptChain } from '../../types';

const mocks = vi.hoisted(() => ({
  page: vi.fn(),
  all: vi.fn(),
  at: vi.fn(),
  requestCover: vi.fn(),
  requestCoversBatch: vi.fn(),
  openCoverSettings: vi.fn(),
  manageGeneration: vi.fn(async () => {}),
  ensure: vi.fn(async () => {}),
  favorite: vi.fn(async () => true),
  state: { revision: 1, groups: [] as Array<{ id: string; name: string }>, memberships: {} as Record<string, string[]> },
}));

vi.mock('../../services/api', async original => ({
  ...await original<typeof import('../../services/api')>(),
  api: {
    get: async () => structuredClone(mocks.state),
    put: async (_path: string, value: any) => {
      mocks.state = { ...value, revision: (value.revision || 0) + 1 };
      return mocks.state;
    },
  },
}));
vi.mock('../../services/tagDictionary', async original => ({
  ...await original<typeof import('../../services/tagDictionary')>(),
  getCharacterDictionaryPage: mocks.page,
  getCharacterDictionaryEntries: mocks.all,
  getCharacterDictionaryEntriesAt: mocks.at,
  searchCharacterDictionary: vi.fn(async () => []),
}));
vi.mock('../../services/collectionFavorites', async original => ({
  ...await original<typeof import('../../services/collectionFavorites')>(),
  collectionSnapshot: () => [],
  subscribeCollection: () => () => {},
  collectionTargetActive: () => false,
  ensureCollection: mocks.ensure,
  toggleCollectionTarget: mocks.favorite,
}));
vi.mock('../../components/DanbooruCover', () => ({
  DanbooruCover: ({ tag }: any) => <div data-testid={`cover-${tag}`}>{tag}</div>,
}));
vi.mock('../../components/ConfirmDialog', () => ({
  useConfirmDialog: () => vi.fn(async () => true),
}));
vi.mock('../../components/ShortestColumnMasonry', async importOriginal => ({
  ...await importOriginal<typeof import('../../components/ShortestColumnMasonry')>(),
  useMasonryColumnCount: () => 3,
  ShortestColumnMasonry: ({ items, renderItem }: any) => <div>{items.map(renderItem)}</div>,
}));
vi.mock('../../components/usePromptLibraryCoverActions', async importOriginal => {
  const actual = await importOriginal<typeof import('../../components/usePromptLibraryCoverActions')>();
  return {
    ...actual,
    usePromptLibraryCoverActions: () => ({
      getGeneration: () => undefined,
      isBusy: () => false,
      requestCover: mocks.requestCover,
      requestCoversBatch: mocks.requestCoversBatch,
      manageGeneration: mocks.manageGeneration,
      openCoverSettings: mocks.openCoverSettings,
      settingsDialog: null,
    }),
  };
});

const baseParams = createDefaultRollTemplate(DEFAULT_NAI_RUNTIME).params;

const catalogEntries: CharacterDictionaryEntry[] = [
  { name: '2b_(nier:automata)', chinese: '2B', postCount: 500 },
  { name: '2b_(alt)_(nier:automata)', chinese: '2B（异色）', postCount: 120 },
];

const ocParent: PromptChain = {
  id: 'oc-aria',
  userId: 'owner',
  type: 'character',
  name: '艾莉娅',
  description: '原创主角',
  tags: [],
  basePrompt: '1girl, silver hair, amber eyes',
  negativePrompt: '',
  modules: [],
  params: structuredClone(baseParams),
  variableValues: {},
  createdAt: 100,
  updatedAt: 200,
};

const ocChild: PromptChain = {
  id: 'oc-aria-dress',
  userId: 'owner',
  type: 'character',
  ...buildCharacterCopyChainData({
    name: '晚礼服版',
    parent: { type: 'custom', id: 'oc-aria', label: '艾莉娅' },
    baseTag: '1girl, silver hair, amber eyes',
    includeParentPrompt: true,
    parts: [
      { id: 'p-1', kind: 'fragment', fragmentId: 'frag-dress', purpose: 'clothing', label: '黑裙', prompt: 'black evening dress' },
    ],
  }),
  createdAt: 150,
  updatedAt: 250,
} as PromptChain;

const catalogChild: PromptChain = {
  id: '2b-casual',
  userId: 'owner',
  type: 'character',
  ...buildCharacterCopyChainData({
    name: '便服版',
    parent: { type: 'catalog', id: '2b_(nier:automata)', label: '2B' },
    baseTag: '2b_(nier:automata)',
    includeParentPrompt: true,
    parts: [
      { id: 'p-2', kind: 'custom', purpose: 'clothing', label: '卫衣', prompt: 'oversized hoodie' },
    ],
  }),
  createdAt: 120,
  updatedAt: 220,
} as PromptChain;

const clothingFragment: PromptChain = {
  id: 'frag-dress',
  userId: 'owner',
  type: 'wardrobe' as any,
  name: '黑裙',
  description: '',
  tags: [],
  basePrompt: 'black evening dress, lace',
  negativePrompt: 'bright colors',
  modules: [],
  params: {
    ...structuredClone(baseParams),
    _promptLibraryPurposes: ['clothing'],
  } as any,
  variableValues: {},
  createdAt: 50,
  updatedAt: 50,
};

const comboChain: PromptChain = {
  id: 'combo-evening',
  userId: 'owner',
  type: 'preset' as any,
  name: '晚宴搭配',
  description: '',
  tags: [],
  basePrompt: 'black evening dress, lace',
  negativePrompt: '',
  modules: [],
  params: {
    ...structuredClone(baseParams),
    _rollContentSnapshot: {
      format: 'nai-roll-content',
      version: 2,
      savedAt: '2026-12-20T00:00:00Z',
      algo: 1,
      roll: { seed: '', seeds: {}, checks: {}, locks: {} },
      roles: [],
      global: {},
      items: [
        { unitId: 'purpose:clothing', text: 'black evening dress, lace', negative: 'bright colors', entryId: 'frag-dress', entryName: '黑裙' },
        { unitId: 'purpose:pose', text: 'standing, looking at viewer', negative: '' },
      ],
    },
  } as any,
  variableValues: {},
  createdAt: 60,
  updatedAt: 60,
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.state = { revision: 1, groups: [], memberships: {} };
  mocks.page.mockResolvedValue({ entries: catalogEntries, page: 0, pageCount: 1, pageSize: 50, total: catalogEntries.length });
  mocks.all.mockResolvedValue(catalogEntries);
  mocks.at.mockImplementation(async (indices: number[]) => indices.map(i => catalogEntries[i]));
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const itemKeys = (container: ParentNode) =>
  [...container.querySelectorAll<HTMLElement>('[data-gallery-work-id]')].map(el => el.dataset.galleryWorkId);

describe('角色副本、详情面板与封面工具链', () => {
  it('Danbooru 与 OC 母卡均支持就地展开子副本，自定义副本排在官方变体之前且不误开详情', async () => {
    render(
      <CharacterLibrary
        chains={[ocParent, ocChild, catalogChild, clothingFragment]}
        onCreate={vi.fn()}
        onSelect={vi.fn()}
        onDelete={vi.fn()}
        onUpdateChain={vi.fn()}
        onNavigateToPlayground={vi.fn()}
        notify={vi.fn()}
      />,
    );

    const catalogFamily = await screen.findByRole('group', { name: '角色变体：2B' });
    const ocFamily = screen.getByRole('group', { name: '角色变体：艾莉娅' });

    const catalogToggle = catalogFamily.querySelector<HTMLButtonElement>('[data-character-expand-toggle]')!;
    expect(catalogToggle.textContent).toContain('1 个副本 · 1 种形态');
    fireEvent.click(catalogToggle);
    expect(screen.queryByRole('complementary', { name: '2B' })).toBeNull();
    expect(itemKeys(catalogFamily)).toEqual([
      'catalog:2b_(nier:automata)',
      'custom:2b-casual',
      'catalog:2b_(alt)_(nier:automata)',
    ]);
    expect(catalogFamily.querySelector('[data-gallery-work-id="custom:2b-casual"]')?.getAttribute('data-character-copy-child')).toBe('true');

    const ocToggle = ocFamily.querySelector<HTMLButtonElement>('[data-character-expand-toggle]')!;
    expect(ocToggle.textContent).toContain('1 个副本');
    fireEvent.click(ocToggle);
    expect(itemKeys(ocFamily)).toEqual(['custom:oc-aria', 'custom:oc-aria-dress']);
  });

  it('单击卡片打开右侧详情面板，支持母子双向跳转与从母卡新建副本后自动展开并打开详情', async () => {
    const onSelect = vi.fn();
    function Harness() {
      const [chains, setChains] = useState<PromptChain[]>([ocParent, ocChild, clothingFragment]);
      return (
        <CharacterLibrary
          chains={chains}
          onCreate={vi.fn()}
          onCreateCharacter={async data => {
            const id = `created-${chains.length}`;
            setChains(prev => [...prev, { ...ocParent, ...data, id, updatedAt: Date.now() } as PromptChain]);
            return id;
          }}
          onSelect={onSelect}
          onDelete={vi.fn()}
          onUpdateChain={vi.fn()}
          onNavigateToPlayground={vi.fn()}
          notify={vi.fn()}
        />
      );
    }
    render(<Harness />);

    const ocCard = await screen.findByRole('button', { name: '查看角色：艾莉娅' });
    fireEvent.click(ocCard);
    const parentDetail = await screen.findByRole('complementary', { name: '艾莉娅' });
    expect(within(parentDetail).getByText('自定义副本 · 1')).toBeTruthy();

    // 跳转到子副本详情再跳回母角色
    fireEvent.click(within(parentDetail).getByRole('button', { name: /晚礼服版/ }));
    const childDetail = await screen.findByRole('complementary', { name: '晚礼服版' });
    expect(within(childDetail).getByText('角色成分 · 2')).toBeTruthy();
    expect(within(childDetail).getByText('黑裙')).toBeTruthy();
    fireEvent.click(within(childDetail).getByRole('button', { name: '归属：艾莉娅' }));
    const backToParent = await screen.findByRole('complementary', { name: '艾莉娅' });

    // 从母角色直接新建副本（不跳走 ChainEditor）
    fireEvent.click(within(backToParent).getByRole('button', { name: '新建副本' }));
    const dialog = await screen.findByRole('dialog', { name: '新建副本' });
    fireEvent.change(within(dialog).getByLabelText('副本名称'), { target: { value: '海边版' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /黑裙/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: '保存副本' }));

    expect(onSelect).not.toHaveBeenCalled();
    const createdDetail = await screen.findByRole('complementary', { name: '海边版' });
    expect(within(createdDetail).getByText('归属：艾莉娅')).toBeTruthy();
    expect(screen.getByRole('button', { name: '查看角色：海边版' })).toBeTruthy();
  });

  it('无封面自定义卡保持 2:3 英文提示词舞台与悬停生图按钮，设置含封面生成设置，多选需先点多选开关', async () => {
    render(
      <CharacterLibrary
        chains={[ocParent, catalogChild]}
        onCreate={vi.fn()}
        onSelect={vi.fn()}
        onDelete={vi.fn()}
        onUpdateChain={vi.fn()}
        onNavigateToPlayground={vi.fn()}
        notify={vi.fn()}
      />,
    );

    const ocCard = await screen.findByRole('button', { name: '查看角色：艾莉娅' });
    expect(ocCard.querySelector('[data-character-card-text-stage="true"]')?.textContent).toContain('silver hair');
    expect(within(ocCard).queryByRole('button', { name: '封面生成设置' })).toBeNull();
    fireEvent.click(within(ocCard).getByRole('button', { name: '生成封面' }));
    expect(mocks.requestCover).toHaveBeenCalledWith(expect.objectContaining({ id: 'oc-aria' }), false);

    fireEvent.click(screen.getByRole('button', { name: '角色库设置' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: '角色库设置' })).getByRole('button', { name: '封面生成设置' }));
    expect(mocks.openCoverSettings).toHaveBeenCalledOnce();

    // 切换到「自定义」Tab，挂在 Danbooru 下的副本仍可见
    fireEvent.click(screen.getByRole('button', { name: '分组导航' }));
    pickDirectoryOption('选择分组', '#source:custom');
    await screen.findByRole('button', { name: '查看角色：便服版' });

    // 点击顶栏「多选」后进入多选并出现批量生成封面按钮
    fireEvent.click(screen.getByRole('button', { name: '多选' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '选择角色：便服版' }));
    fireEvent.click(screen.getByRole('button', { name: '批量操作 · 已选 1 个角色' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '封面生成设置' }));
    expect(mocks.openCoverSettings).toHaveBeenCalledTimes(2);
    expect(mocks.requestCoversBatch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '批量操作 · 已选 1 个角色' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '生成封面' }));
    expect(mocks.requestCoversBatch).toHaveBeenCalledWith([expect.objectContaining({ id: '2b-casual' })]);
  });

  it('CharacterCopyEditorDialog 仅展示外貌与服饰片段，支持点选取消与就地编辑', async () => {
    const poseFragment: PromptChain = {
      ...clothingFragment,
      id: 'frag-pose',
      name: '横刀回眸',
      basePrompt: 'holding katana, looking back',
      params: { ...clothingFragment.params, _promptLibraryPurposes: ['pose'] } as unknown as PromptChain['params'],
    };
    const appearanceFragment: PromptChain = {
      ...clothingFragment,
      id: 'frag-look',
      name: '银发蒙眼',
      basePrompt: 'silver hair, black blindfold',
      params: { ...clothingFragment.params, _promptLibraryPurposes: ['appearance'] } as unknown as PromptChain['params'],
    };

    render(
      <CharacterCopyEditorDialog
        open
        chains={[appearanceFragment, clothingFragment, poseFragment, comboChain]}
        onClose={vi.fn()}
        onSave={vi.fn(async () => {})}
        notify={vi.fn()}
      />,
    );

    // 仅展示外貌与服饰，不显示动作片段或多余的组合切换
    expect(screen.queryByRole('tab', { name: '组合' })).toBeNull();
    expect(screen.queryByRole('button', { name: /横刀回眸/ })).toBeNull();
    const lookBtn = screen.getByRole('button', { name: /银发蒙眼/ });
    const dressBtn = screen.getByRole('button', { name: /黑裙/ });

    // 切换服饰筛选时仅留服饰
    fireEvent.click(screen.getByRole('button', { name: '服饰' }));
    expect(screen.queryByRole('button', { name: /银发蒙眼/ })).toBeNull();
    expect(screen.getByRole('button', { name: /黑裙/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '全部' }));
    fireEvent.click(screen.getByRole('button', { name: /银发蒙眼/ }));
    fireEvent.click(screen.getByRole('button', { name: /黑裙/ }));
    expect(screen.getByText('已选 · 2')).toBeTruthy();

    // 默认收起为紧凑行，点「编辑此段」才展开输入框
    expect(screen.queryByLabelText('成分提示词')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: '编辑此段' })[0]);
    expect(screen.getByLabelText('成分提示词')).toBeTruthy();

    // 再次点击左侧已选片段即可取消
    fireEvent.click(screen.getByRole('button', { name: /黑裙/ }));
    expect(screen.getByText('已选 · 1')).toBeTruthy();
  });
});

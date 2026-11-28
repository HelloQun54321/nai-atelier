// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CharacterReferenceManager } from '../../components/CharacterReferenceManager';
import type { NAIParams } from '../../types';

const rules = vi.hoisted(() => ({
  characterReferenceCost: 7,
  modelCapabilities: {
    supportsCharacterReferences: true,
    supportsCharacterReferenceInpainting: true,
    supportsOutfitReferences: true,
    supportsCharacterReferenceFidelity: true,
    characterReferenceStrengthMax: 2,
  },
  listOverride: undefined as ((archived: boolean) => Promise<unknown[]>) | undefined,
  referencesOverride: undefined as ((id: string) => Promise<{ sources: string[]; unreadableSources: string[] }>) | undefined,
  confirm: vi.fn(async (_options?: unknown) => true),
  remove: vi.fn(async (_id: string, _force?: boolean) => ({ success: true })),
  folders: {
    state: { revision: 1, folders: [{ id: 'role', name: '角色', parentId: null }], assignments: { ref: ['role'] } as Record<string, string[]> },
    ready: true, busy: false, error: '', save: vi.fn(async (_next?: unknown) => undefined),
  },
}));
vi.mock('../../services/naiRuntime', () => ({ useNaiRuntime: () => ({ billing: rules }) }));
vi.mock('../../services/naiModels', () => ({ getRuntimeNaiModelInfo: () => rules.modelCapabilities }));
vi.mock('../../components/ConfirmDialog', () => ({ useConfirmDialog: () => rules.confirm }));
vi.mock('../../services/useReferenceFolders', () => ({ useReferenceFolders: () => rules.folders }));
vi.mock('../../services/characterReferenceService', () => ({ characterReferenceService: {
  list: async (_query: string, archived: boolean) => rules.listOverride ? rules.listOverride(archived) : archived ? [] : [{ id: 'ref', name: '已有角色参考名字', originalImageUrl: '/synthetic.png', defaultStrength: 0.6, defaultFidelity: 0.6, createdAt: 0 }],
  rename: async (id: string, name: string) => ({ item: { id, name } }),
  archive: async () => ({ success: true }),
  references: async (id: string) => rules.referencesOverride ? rules.referencesOverride(id) : { sources: [], unreadableSources: [] },
  remove: (id: string, force?: boolean) => rules.remove(id, force),
} }));
afterEach(() => {
  cleanup();
  rules.listOverride = undefined;
  rules.referencesOverride = undefined;
  rules.modelCapabilities = {
    supportsCharacterReferences: true,
    supportsCharacterReferenceInpainting: true,
    supportsOutfitReferences: true,
    supportsCharacterReferenceFidelity: true,
    characterReferenceStrengthMax: 2,
  };
  rules.confirm.mockClear();
  rules.remove.mockClear();
  window.history.replaceState({}, "");
});
it('参考图所有费用提示跟随动态单价', () => {
  const params = { width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral',
    characterReferences: { enabled: true, slots: [{ assetId: 'ref', type: 'character' as const, strength: 1, fidelity: 1 }] } };
  const props = { params, setParams: vi.fn(), markChange: vi.fn(), notify: vi.fn() };
  const view = render(<CharacterReferenceManager {...props} />);
  expect(screen.getByText('本次生成额外消耗 1 × 7 = 7 Anlas')).toBeTruthy();
  rules.characterReferenceCost = 9;
  view.rerender(<CharacterReferenceManager {...props} />);
  expect(screen.getByText('本次生成额外消耗 1 × 9 = 9 Anlas')).toBeTruthy();
});

it('精准参考保持官方四种公开描述类型及原值，不暴露内部 delta，已有资产名称不随通用名称变更', async () => {
  const params: NAIParams = { width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral',
    characterReferences: { enabled: true, slots: [{ assetId: 'ref', assetName: '已有角色参考名字', type: 'character', strength: 1, fidelity: 1 }] } };
  const setParams = vi.fn();
  render(<CharacterReferenceManager params={params} setParams={setParams} markChange={vi.fn()} notify={vi.fn()} />);
  expect(screen.getByRole('button', { name: '管理精准参考' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /精准参考/ }));
  expect(screen.getByRole('dialog', { name: '精准参考' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: '精准参考' })).toBeTruthy();
  expect(screen.getByPlaceholderText('搜索精准参考…')).toBeTruthy();
  expect(screen.getByLabelText('上传精准参考图片')).toBeTruthy();
  const select = screen.getByRole('combobox', { name: '参考类型' });
  expect(Array.from((select as HTMLSelectElement).options).map(option => [option.value, option.textContent])).toEqual([
    ['character', '角色 · 保留人物身份与外观'], ['style', '画风 · 参考图像的风格表现'], ['costume', '服装 · 服装与配饰'],
    ['character_style', '角色与画风 · 同时参考人物和风格'],
  ]);
  for (const type of ['style', 'costume', 'character_style', 'character']) {
    fireEvent.change(select, { target: { value: type } });
    expect(setParams.mock.lastCall?.[0].characterReferences.slots[0]).toMatchObject({ type, assetId: 'ref', assetName: '已有角色参考名字' });
  }
  fireEvent.click(await screen.findByRole('button', { name: '详情' }));
  expect(screen.getByRole('heading', { name: '已有角色参考名字' })).toBeTruthy();
});

it('首次读取等待和失败不显示空库，重试成功空结果才显示空态', async () => {
  const pending = Promise.withResolvers<unknown[]>();
  rules.listOverride = () => pending.promise;
  render(<CharacterReferenceManager params={{} as NAIParams} setParams={vi.fn()} markChange={vi.fn()} notify={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /精准参考/ }));
  expect(screen.getByText('加载中…')).toBeTruthy();
  expect(screen.queryByText('还没有精准参考图')).toBeNull();
  await act(async () => pending.reject(new Error('synthetic')));
  expect(screen.getByRole('alert').textContent).toContain('资料库加载失败');
  expect(screen.queryByText('还没有精准参考图')).toBeNull();
  rules.listOverride = async () => [];
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(await screen.findByText('还没有精准参考图')).toBeTruthy();
});

it('缓存资料刷新失败时保留已有卡片', async () => {
  render(<CharacterReferenceManager params={{} as NAIParams} setParams={vi.fn()} markChange={vi.fn()} notify={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /精准参考/ }));
  await screen.findByRole('button', { name: /已有角色参考名字/ });
  fireEvent.click(screen.getByRole('button', { name: '完成' }));
  const pending = Promise.withResolvers<unknown[]>();
  rules.listOverride = () => pending.promise;
  fireEvent.click(screen.getByRole('button', { name: /精准参考/ }));
  expect(screen.getByRole('button', { name: /已有角色参考名字/ })).toBeTruthy();
  await act(async () => pending.reject(new Error('synthetic')));
  expect(screen.getByRole('button', { name: /已有角色参考名字/ })).toBeTruthy();
  expect(screen.getByRole('alert')).toBeTruthy();
});

const referenceParams = (slots: Array<Record<string, unknown>> = [{ assetId: 'ref', assetName: '已有角色参考名字', type: 'character', strength: 1, fidelity: 1 }], extra: Partial<NAIParams> = {}): NAIParams => ({
  width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral',
  characterReferences: { enabled: slots.length > 0, slots: slots as never }, ...extra,
});

it('当前参考按官方上限 16 计数，不再写死为四个槽位', async () => {
  render(<CharacterReferenceManager params={referenceParams()} setParams={vi.fn()} markChange={vi.fn()} notify={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /精准参考/ }));
  expect(screen.getByText('1/16')).toBeTruthy();
});

it('参考槽直接显示类型与三个数值参数，信息提取量可按槽调整', async () => {
  const setParams = vi.fn();
  render(<CharacterReferenceManager params={referenceParams()} setParams={setParams} markChange={vi.fn()} notify={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /精准参考/ }));
  expect(screen.getByText('信息提取量')).toBeTruthy();
  const sliders = screen.getAllByRole('slider') as HTMLInputElement[];
  expect(sliders).toHaveLength(3);
  // 未单独设置过的槽按官方默认提取量 1 显示，且限定在 0..1。
  expect({ value: sliders[2].value, min: sliders[2].min, max: sliders[2].max }).toEqual({ value: '1', min: '0', max: '1' });
  fireEvent.change(sliders[2], { target: { value: '0.4' } });
  expect(setParams.mock.lastCall?.[0].characterReferences.slots[0]).toMatchObject({ informationExtracted: 0.4, type: 'character' });
});

it('新增参考会关掉正在生效的氛围参考，并当场说明', async () => {
  const setParams = vi.fn(); const notify = vi.fn();
  render(<CharacterReferenceManager params={referenceParams([], {
    vibes: { enabled: true, normalizeStrengths: true, slots: [{ vibeId: 'v', encodingId: 'e', informationExtracted: 1, strength: 0.6 }] },
  })} setParams={setParams} markChange={vi.fn()} notify={notify} />);
  fireEvent.click(screen.getByRole('button', { name: /精准参考/ }));
  fireEvent.click(await screen.findByRole('button', { name: /已有角色参考名字/ }));
  expect(setParams.mock.lastCall?.[0].vibes.enabled).toBe(false);
  expect(notify).toHaveBeenCalledWith(expect.stringContaining('已关闭氛围参考'));
});

it('详情页可以直接把这张参考加入本次使用', async () => {
  render(<CharacterReferenceManager params={referenceParams([])} setParams={vi.fn()} markChange={vi.fn()} notify={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /精准参考/ }));
  fireEvent.click(await screen.findByRole('button', { name: '详情' }));
  expect(screen.getByRole('button', { name: '加入本次使用' })).toBeTruthy();
});

it('资料库可按目录筛选，未归类与具体目录分别命中', async () => {
  render(<CharacterReferenceManager params={referenceParams([])} setParams={vi.fn()} markChange={vi.fn()} notify={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /精准参考/ }));
  const filter = await screen.findByLabelText('按目录筛选');
  expect(screen.getByRole('button', { name: /已有角色参考名字/ })).toBeTruthy();
  fireEvent.change(filter, { target: { value: '' } });
  expect(screen.queryByRole('button', { name: /已有角色参考名字/ })).toBeNull();
  fireEvent.change(filter, { target: { value: 'role' } });
  expect(screen.getByRole('button', { name: /已有角色参考名字/ })).toBeTruthy();
});

it('详情页可以按目录归类，勾选状态来自当前归属', async () => {
  render(<CharacterReferenceManager params={referenceParams([])} setParams={vi.fn()} markChange={vi.fn()} notify={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /精准参考/ }));
  fireEvent.click(await screen.findByRole('button', { name: '详情' }));
  expect(screen.getByRole('group', { name: '所在目录' })).toBeTruthy();
  const checked = screen.getByRole('checkbox', { name: /角色/ }) as HTMLInputElement;
  expect(checked.checked).toBe(true);
});

it('已归档的参考可以永久删除，无引用时走常规确认', async () => {
  rules.listOverride = async archived => archived
    ? [{ id: 'old', name: '旧参考', originalImageUrl: '/synthetic.png', defaultStrength: 1, defaultFidelity: 1, archived: true, createdAt: 0 }]
    : [];
  render(<CharacterReferenceManager params={referenceParams([])} setParams={vi.fn()} markChange={vi.fn()} notify={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /精准参考/ }));
  fireEvent.click(await screen.findByRole('tab', { name: '已归档' }));
  fireEvent.click(await screen.findByRole('button', { name: /旧参考/ }));
  expect(await screen.findByText('未发现引用，可直接永久删除。')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '永久删除这张参考' }));
  await waitFor(() => expect(rules.confirm).toHaveBeenCalledWith(expect.objectContaining({ rememberKey: 'character-reference.delete' })));
  await waitFor(() => expect(rules.remove).toHaveBeenCalledWith('old', undefined));
});

it('已归档参考存在全库引用时在详情页直接展示来源，用户确认后强制删除', async () => {
  rules.listOverride = async archived => archived
    ? [{ id: 'used', name: '被引用参考', originalImageUrl: '/synthetic.png', defaultStrength: 1, defaultFidelity: 1, archived: true, createdAt: 0 }]
    : [];
  rules.referencesOverride = async () => ({ sources: ['历史', '风格串'], unreadableSources: [] });
  rules.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const setParams = vi.fn();
  render(<CharacterReferenceManager params={referenceParams([{ assetId: 'used', assetName: '被引用参考', type: 'character', strength: 1, fidelity: 1 }])} setParams={setParams} markChange={vi.fn()} notify={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /精准参考/ }));
  fireEvent.click(await screen.findByRole('tab', { name: '已归档' }));
  fireEvent.click(await screen.findByRole('button', { name: '详情' }));
  expect(await screen.findByText(/当前仍被引用：.*历史.*风格串.*当前实验室草稿/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '永久删除这张参考' }));
  await waitFor(() => expect(rules.confirm).toHaveBeenCalledTimes(1));
  expect(rules.confirm.mock.calls[0][0]).not.toHaveProperty('rememberKey');
  expect(rules.remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '永久删除这张参考' }));
  await waitFor(() => expect(rules.remove).toHaveBeenCalledWith('used', true));
  expect(setParams).toHaveBeenCalledWith(expect.objectContaining({ characterReferences: { enabled: false, slots: [] } }));
});

it('V5 隐藏保真滑块、扩展强度到 5 且支持优先同款服装；V4.5 跳过服装参考且不计费', async () => {
  rules.characterReferenceCost = 5;
  rules.modelCapabilities = {
    supportsCharacterReferences: true,
    supportsCharacterReferenceInpainting: false,
    supportsOutfitReferences: true,
    supportsCharacterReferenceFidelity: false,
    characterReferenceStrengthMax: 5,
  };
  const setParams = vi.fn();
  const v5Params = referenceParams([
    { assetId: 'ref', assetName: '已有角色参考名字', type: 'character', strength: 1, fidelity: 1 },
  ]);
  const view = render(<CharacterReferenceManager params={v5Params} setParams={setParams} markChange={vi.fn()} notify={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /精准参考/ }));
  expect(screen.queryByText('保真')).toBeNull();
  const sliders = screen.getAllByRole('slider') as HTMLInputElement[];
  expect(sliders).toHaveLength(2);
  expect(sliders[0].max).toBe('5');
  const outfitToggle = screen.getByRole('checkbox', { name: '优先同款服装' }) as HTMLInputElement;
  expect(outfitToggle.checked).toBe(false);
  fireEvent.click(outfitToggle);
  expect(setParams.mock.lastCall?.[0].characterReferences.slots[0]).toMatchObject({ preferSameOutfit: true });

  // 切到 V4.5：已有服装参考在费用统计中被跳过并给出说明
  rules.modelCapabilities = {
    supportsCharacterReferences: true,
    supportsCharacterReferenceInpainting: true,
    supportsOutfitReferences: false,
    supportsCharacterReferenceFidelity: true,
    characterReferenceStrengthMax: 1,
  };
  view.rerender(<CharacterReferenceManager params={referenceParams([
    { assetId: 'ref', assetName: '已有角色参考名字', type: 'costume', strength: 1, fidelity: 1 },
  ])} setParams={setParams} markChange={vi.fn()} notify={vi.fn()} />);
  expect(screen.getByText('当前模型不支持服装参考，生成时将跳过')).toBeTruthy();
  expect(screen.getByText('本次额外消耗 0 Anlas')).toBeTruthy();
});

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
    state: {
      revision: 1,
      folders: [{ id: 'role', name: '角色目录', parentId: null }],
      assignments: { ref: ['role'] } as Record<string, string[]>,
      modes: { ref: ['character'] } as Record<string, Array<'character' | 'style' | 'costume' | 'character_style'>>,
    },
    ready: true, busy: false, error: '', save: vi.fn(async (_next?: unknown) => undefined),
  },
}));

vi.mock('../../services/naiRuntime', async importOriginal => {
  const actual = await importOriginal<typeof import('../../services/naiRuntime')>();
  return { ...actual, useNaiRuntime: () => ({ billing: rules }) };
});
vi.mock('../../services/naiModels', async importOriginal => {
  const actual = await importOriginal<typeof import('../../services/naiModels')>();
  return { ...actual, getRuntimeNaiModelInfo: () => rules.modelCapabilities };
});
vi.mock('../../components/ConfirmDialog', () => ({ useConfirmDialog: () => rules.confirm }));
vi.mock('../../services/useReferenceFolders', () => ({ useReferenceFolders: () => rules.folders }));
vi.mock('../../services/characterReferenceService', () => ({ characterReferenceService: {
  list: async (_query: string, archived: boolean) => rules.listOverride
    ? rules.listOverride(archived)
    : archived ? [] : [{ id: 'ref', name: '已有角色参考名字', originalImageUrl: '/synthetic.png', defaultStrength: 0.6, defaultFidelity: 0.6, createdAt: 0 }],
  rename: async (id: string, name: string) => ({ item: { id, name } }),
  archive: async () => ({ success: true }),
  references: async (id: string) => rules.referencesOverride ? rules.referencesOverride(id) : { sources: [], unreadableSources: [] },
  remove: (id: string, force?: boolean) => rules.remove(id, force),
} }));

if (typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: false, media: '', addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }),
  });
}
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 680 });
Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
  configurable: true,
  value: () => ({ width: 680, height: 600, top: 0, left: 0, right: 680, bottom: 600, x: 0, y: 0, toJSON: () => {} }),
});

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
  rules.folders.state = {
    revision: 1,
    folders: [{ id: 'role', name: '角色目录', parentId: null }],
    assignments: { ref: ['role'] },
    modes: { ref: ['character'] },
  };
  rules.folders.save.mockClear();
  rules.confirm.mockClear();
  rules.remove.mockClear();
});

const referenceParams = (
  slots: Array<Record<string, unknown>> = [{ assetId: 'ref', assetName: '已有角色参考名字', type: 'character', strength: 1, fidelity: 1 }],
  extra: Partial<NAIParams> = {},
): NAIParams => ({
  width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral',
  characterReferences: { enabled: slots.length > 0, slots: slots as never }, ...extra,
});

it('内嵌工作台直接支持 4 种公开模式胶囊切换、16 槽位计数与数值滑轨', async () => {
  const setParams = vi.fn();
  render(<CharacterReferenceManager params={referenceParams()} setParams={setParams} markChange={vi.fn()} notify={vi.fn()} />);

  expect(screen.getByText('1/16')).toBeTruthy();
  const modeGroup = screen.getByRole('radiogroup', { name: '参考类型' });
  expect(modeGroup.querySelectorAll('[role="radio"]')).toHaveLength(4);

  for (const [label, type] of [['画风', 'style'], ['服装', 'costume'], ['角色+画风', 'character_style'], ['角色', 'character']] as const) {
    fireEvent.click(screen.getByRole('radio', { name: label }));
    expect(setParams.mock.lastCall?.[0].characterReferences.slots[0]).toMatchObject({ type, assetId: 'ref', assetName: '已有角色参考名字' });
  }

  const sliders = screen.getAllByRole('slider') as HTMLInputElement[];
  expect(sliders).toHaveLength(3);
  expect({ value: sliders[2].value, min: sliders[2].min, max: sliders[2].max }).toEqual({ value: '1', min: '0', max: '1' });
  fireEvent.change(sliders[2], { target: { value: '0.4' } });
  expect(setParams.mock.lastCall?.[0].characterReferences.slots[0]).toMatchObject({ informationExtracted: 0.4, type: 'character' });
});

it('精准参考支持分模式分区浏览与跨模式互通之门借图', async () => {
  const setParams = vi.fn();
  rules.listOverride = async archived => archived ? [] : [
    { id: 'ref', name: '角色图A', originalImageUrl: '/a.png', defaultStrength: 1, defaultFidelity: 1, createdAt: 0 },
    { id: 'style-ref', name: '画风图B', originalImageUrl: '/b.png', defaultStrength: 1, defaultFidelity: 1, createdAt: 0 },
  ];
  rules.folders.state.modes = { ref: ['character'], 'style-ref': ['style'] };

  render(<CharacterReferenceManager params={referenceParams([])} setParams={setParams} markChange={vi.fn()} notify={vi.fn()} />);
  expect(await screen.findByRole('button', { name: '角色图A' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '画风图B' })).toBeTruthy();

  // 切到「画风」模式：默认只显示画风池资源
  fireEvent.click(screen.getByRole('tab', { name: /^画风/ }));
  expect(screen.getByRole('button', { name: '画风图B' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '角色图A' })).toBeNull();

  // 推开互通之门：角色池资源进入视野，点击后按当前「画风」模式上槽
  fireEvent.click(screen.getByRole('button', { name: '互通' }));
  const borrowed = screen.getByRole('button', { name: '角色图A' });
  expect(borrowed).toBeTruthy();
  fireEvent.click(borrowed);
  expect(setParams.mock.lastCall?.[0].characterReferences.slots[0]).toMatchObject({ assetId: 'ref', type: 'style' });
});

it('首次读取等待和失败不显示空库，重试成功空结果才显示空态', async () => {
  const pending = Promise.withResolvers<unknown[]>();
  rules.listOverride = () => pending.promise;
  render(<CharacterReferenceManager params={{} as NAIParams} setParams={vi.fn()} markChange={vi.fn()} notify={vi.fn()} />);
  expect(screen.getByText('加载中…')).toBeTruthy();
  expect(screen.queryByText('暂无参考图')).toBeNull();
  await act(async () => pending.reject(new Error('synthetic')));
  expect(screen.getByRole('alert').textContent).toContain('资料库加载失败');
  expect(screen.queryByText('暂无参考图')).toBeNull();
  rules.listOverride = async () => [];
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(await screen.findByText('暂无参考图')).toBeTruthy();
});

it('新增参考会关掉正在生效的氛围参考，并当场说明', async () => {
  const setParams = vi.fn();
  const notify = vi.fn();
  render(<CharacterReferenceManager params={referenceParams([], {
    vibes: { enabled: true, normalizeStrengths: true, slots: [{ vibeId: 'v', encodingId: 'e', informationExtracted: 1, strength: 0.6 }] },
  })} setParams={setParams} markChange={vi.fn()} notify={notify} />);
  fireEvent.click(await screen.findByRole('button', { name: '已有角色参考名字' }));
  expect(setParams.mock.lastCall?.[0].vibes.enabled).toBe(false);
  expect(notify).toHaveBeenCalledWith(expect.stringContaining('已关闭氛围参考'));
});

it('目录胶囊筛选与内联详情模式/目录归属生效', async () => {
  render(<CharacterReferenceManager params={referenceParams([])} setParams={vi.fn()} markChange={vi.fn()} notify={vi.fn()} />);
  expect(await screen.findByRole('button', { name: '已有角色参考名字' })).toBeTruthy();

  fireEvent.click(screen.getByRole('tab', { name: '未归类' }));
  expect(screen.queryByRole('button', { name: '已有角色参考名字' })).toBeNull();

  fireEvent.click(screen.getByRole('tab', { name: '角色目录' }));
  expect(screen.getByRole('button', { name: '已有角色参考名字' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '详情：已有角色参考名字' }));
  expect(screen.getByRole('heading', { name: '已有角色参考名字' })).toBeTruthy();
  expect(screen.getByRole('group', { name: '所在目录' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '加入本次' })).toBeTruthy();

  // 详情页可多选模式归属
  const modeGroup = screen.getByRole('group', { name: '适用模式' });
  const styleBtn = Array.from(modeGroup.querySelectorAll('button')).find(btn => btn.textContent?.includes('画风'))!;
  fireEvent.click(styleBtn);
  await waitFor(() => expect(rules.folders.save).toHaveBeenCalledWith(expect.objectContaining({
    modes: { ref: ['character', 'style'] },
  })));
});

it('已归档参考存在全库引用时在详情页展示来源，确认后强制删除', async () => {
  rules.listOverride = async archived => archived
    ? [{ id: 'used', name: '被引用参考', originalImageUrl: '/synthetic.png', defaultStrength: 1, defaultFidelity: 1, archived: true, createdAt: 0 }]
    : [];
  rules.referencesOverride = async () => ({ sources: ['历史', '风格串'], unreadableSources: [] });
  rules.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const setParams = vi.fn();
  render(<CharacterReferenceManager params={referenceParams([{ assetId: 'used', assetName: '被引用参考', type: 'character', strength: 1, fidelity: 1 }])} setParams={setParams} markChange={vi.fn()} notify={vi.fn()} />);

  fireEvent.click(await screen.findByRole('tab', { name: /已归档/ }));
  fireEvent.click(await screen.findByRole('button', { name: '被引用参考' }));
  expect(await screen.findByText(/当前仍被引用：.*历史.*风格串.*当前实验室草稿/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '永久删除这张参考' }));
  await waitFor(() => expect(rules.confirm).toHaveBeenCalledTimes(1));
  expect(rules.confirm.mock.calls[0][0]).not.toHaveProperty('rememberKey');
  expect(rules.remove).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: '永久删除这张参考' }));
  await waitFor(() => expect(rules.remove).toHaveBeenCalledWith('used', true));
  expect(setParams).toHaveBeenCalledWith(expect.objectContaining({ characterReferences: { enabled: false, slots: [] } }));
});

it('V5 隐藏保真滑块、扩展强度到 5 且支持同款服装；V4.5 标示服装参考跳过', async () => {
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
  expect(screen.queryByText('保真')).toBeNull();
  const sliders = screen.getAllByRole('slider') as HTMLInputElement[];
  expect(sliders).toHaveLength(2);
  expect(sliders[0].max).toBe('5');

  const outfitToggle = screen.getByRole('checkbox', { name: '同款服装' }) as HTMLInputElement;
  expect(outfitToggle.checked).toBe(false);
  fireEvent.click(outfitToggle);
  expect(setParams.mock.lastCall?.[0].characterReferences.slots[0]).toMatchObject({ preferSameOutfit: true });

  // 切到 V4.5：已有服装参考标示跳过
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
  expect(screen.getByText('当前模型跳过')).toBeTruthy();
});

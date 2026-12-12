// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VibeManager } from '../../components/VibeManager';
import type { NAIParams, VibeAsset, VibeSelection } from '../../types';
import type { ExportReceipt } from '../../services/exportLocation';

const fixtures = vi.hoisted(() => ({
  groupsOverride: undefined as (() => Promise<unknown[]>) | undefined,
  listOverride: undefined as ((archived: boolean) => Promise<VibeAsset[]>) | undefined,
  referencesOverride: undefined as ((id: string, encodingId?: string) => Promise<{ sources: string[]; unreadableSources: string[] }>) | undefined,
  encodingCost: 2,
  needsEncoding: false,
  multipleModels: false,
  multipleVariants: false,
  secondAsset: false,
  archived: false,
  unknownInformation: false,
  encode: vi.fn(),
  download: vi.fn<(asset: VibeAsset) => Promise<ExportReceipt>>(async () => ({ saved: true, cancelled: false })),
  downloadGroup: vi.fn<(name: string, slots: VibeSelection[], normalize: boolean) => Promise<ExportReceipt>>(async () => ({ saved: true, cancelled: false })),
  delete: vi.fn(),
  deleteEncoding: vi.fn(),
  importFile: vi.fn(),
  resolveParams: vi.fn(),
  confirm: vi.fn(async (_options?: unknown) => true),
  refresh: vi.fn(async () => ({ active: false, tier: 0 })),
}));

vi.mock('../../services/naiRuntime', async importOriginal => {
  const actual = await importOriginal<typeof import('../../services/naiRuntime')>();
  return { ...actual, useNaiRuntime: () => ({ billing: { vibeEncodingCost: fixtures.encodingCost, freeVibeCount: 4, extraVibeCost: 2 } }) };
});
vi.mock('../../services/useReferenceFolders', () => ({
  useReferenceFolders: () => ({ state: { revision: 0, folders: [], assignments: {} }, ready: true, busy: false, error: '', reload: vi.fn(), save: vi.fn() }),
}));
vi.mock('../../services/naiModels', async importOriginal => {
  const actual = await importOriginal<typeof import('../../services/naiModels')>();
  return { ...actual, getRuntimeNaiModelInfo: () => ({ supportsVibes: true }) };
});
vi.mock('../../services/anlasBudget', () => ({ useAnlasBudget: () => ({ remaining: 1666 }) }));
vi.mock('../../services/naiUsage', () => ({ useNovelaiUsage: () => ({ refreshIfStale: fixtures.refresh }), isNovelaiSubscriptionInactive: (info: { active: boolean }) => info?.active === false }));
vi.mock('../../components/ConfirmDialog', () => ({ useConfirmDialog: () => fixtures.confirm }));
vi.mock('../../services/vibeService', () => ({ vibeService: {
  list: async (_query: string, archived: boolean) => {
    if (fixtures.listOverride) return fixtures.listOverride(archived);
    return archived !== fixtures.archived ? [] : [{
      id: 'new', name: '新 Vibe', hasOriginal: true, defaultStrength: 0.6, archived: fixtures.archived,
      encodings: fixtures.needsEncoding ? [] : [
        { id: 'new-encoded', model: 'nai-diffusion-4-5-full', informationExtracted: 1, informationKnown: !fixtures.unknownInformation, createdAt: 0 },
        ...(fixtures.multipleModels ? [{ id: 'curated-encoded', model: 'nai-diffusion-4-5-curated', informationExtracted: 1, createdAt: 0 }] : []),
        ...(fixtures.multipleVariants ? [0.6, 0.5, 0.4].map(informationExtracted => ({ id: `encoding-${informationExtracted}`, model: 'nai-diffusion-4-5-full', informationExtracted, createdAt: 0 })) : []),
      ],
    }, ...(fixtures.secondAsset ? [{ id: 'other', name: '另一 Vibe', hasOriginal: true, defaultStrength: 0.6, archived: fixtures.archived, encodings: [] }] : [])];
  },
  listGroups: async () => fixtures.groupsOverride ? fixtures.groupsOverride() : [{ id: 'group-five', name: '五图组合', slots: Array.from({ length: 5 }, (_, i) => ({ vibeId: `v-${i}`, encodingId: `e-${i}`, informationExtracted: 1, strength: 0.2 })), normalizeStrengths: true }],
  references: async (id: string, encodingId?: string) => fixtures.referencesOverride ? fixtures.referencesOverride(id, encodingId) : { sources: [], unreadableSources: [] },
  encode: fixtures.encode,
  download: fixtures.download,
  downloadGroup: fixtures.downloadGroup,
  importFile: fixtures.importFile,
  resolveParams: fixtures.resolveParams,
  delete: fixtures.delete,
  deleteEncoding: fixtures.deleteEncoding,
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
  fixtures.groupsOverride = undefined;
  fixtures.listOverride = undefined;
  fixtures.referencesOverride = undefined;
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  fixtures.encodingCost = 2;
  fixtures.needsEncoding = false;
  fixtures.multipleModels = false;
  fixtures.multipleVariants = false;
  fixtures.secondAsset = false;
  fixtures.archived = false;
  fixtures.unknownInformation = false;
  fixtures.encode.mockReset();
  fixtures.download.mockReset().mockResolvedValue({ saved: true, cancelled: false });
  fixtures.downloadGroup.mockReset().mockResolvedValue({ saved: true, cancelled: false });
  fixtures.delete.mockReset();
  fixtures.deleteEncoding.mockReset();
  fixtures.importFile.mockReset();
  fixtures.resolveParams.mockReset();
  fixtures.confirm.mockReset().mockResolvedValue(true);
  fixtures.refresh.mockClear();
});

const slots = Array.from({ length: 4 }, (_, i) => ({ vibeId: `v-${i}`, encodingId: `e-${i}`, informationExtracted: 1, strength: 0.2 }));
const params: NAIParams = {
  model: 'nai-diffusion-4-5-full', steps: 28, width: 832, height: 1216, scale: 5, sampler: 'k_euler_ancestral',
  vibes: { enabled: true, normalizeStrengths: true, slots },
};

const openDetail = async (name = '新 Vibe') => {
  if (fixtures.archived) fireEvent.click(screen.getByRole('tab', { name: /已归档/ }));
  fireEvent.click(await screen.findByRole('button', { name: `详情：${name}` }));
};

describe('Vibe 复用与编码入口', () => {
  it('未切入页签时后台免费导入已有编码，等待期间的新参数仍保留', async () => {
    const pending = Promise.withResolvers<NAIParams>();
    fixtures.resolveParams.mockReturnValue(pending.promise);
    const embedded = { model: params.model!, encodings: ['synthetic'], strengths: [0.6] };
    const initial = { ...params, vibes: { enabled: true, normalizeStrengths: true, slots: [], embedded } };
    const setParams = vi.fn();
    const props = { params: initial, setParams, notify: vi.fn(), markChange: vi.fn(), apiKey: 'synthetic', active: false };
    const view = render(React.createElement(VibeManager, props));
    expect(fixtures.resolveParams).toHaveBeenCalledOnce();
    view.rerender(React.createElement(VibeManager, { ...props, params: { ...initial, scale: 8 } }));
    await act(async () => pending.resolve({ ...initial, vibes: { enabled: true, normalizeStrengths: true, slots } }));
    expect(setParams).toHaveBeenCalledWith(expect.objectContaining({ scale: 8, vibes: expect.objectContaining({ slots }) }));
    expect(fixtures.encode).not.toHaveBeenCalled();
    expect(fixtures.confirm).not.toHaveBeenCalled();
  });

  it.each(['new-import', 'clear', 'unmount'])('免费导入等待期间 %s 后，旧响应不会覆盖新选择', async action => {
    const pending = Promise.withResolvers<NAIParams>();
    fixtures.resolveParams.mockReturnValueOnce(pending.promise).mockReturnValueOnce(new Promise(() => {}));
    const initial = { ...params, vibes: { enabled: true, normalizeStrengths: true, slots: [], embedded: { model: params.model!, encodings: ['first'], strengths: [0.6] } } };
    const setParams = vi.fn();
    const props = { params: initial, setParams, notify: vi.fn(), markChange: vi.fn(), apiKey: 'synthetic' };
    const view = render(React.createElement(VibeManager, props));
    expect(fixtures.resolveParams).toHaveBeenCalledOnce();
    if (action === 'unmount') view.unmount();
    else view.rerender(React.createElement(VibeManager, { ...props, params: { ...params, vibes: { enabled: false, normalizeStrengths: false, slots: [], ...(action === 'new-import' ? { embedded: { model: params.model!, encodings: ['second'], strengths: [0.4] } } : {}) } } }));
    await act(async () => pending.resolve({ ...initial, vibes: { enabled: true, normalizeStrengths: true, slots } }));
    expect(setParams).not.toHaveBeenCalled();
    if (action === 'clear') {
      expect(screen.getByRole('button', { name: '上传并编码' })).toHaveProperty('disabled', false);
      expect(screen.getByRole('button', { name: '导入' })).toHaveProperty('disabled', false);
    }
    expect(fixtures.encode).not.toHaveBeenCalled();
  });

  it('纯编码在参数选择中显示未知，正负强度按绝对值显示有效总量', async () => {
    fixtures.unknownInformation = true;
    const initial = { ...params, vibes: { enabled: true, normalizeStrengths: true, slots: [-0.6, 0.6].map(strength => ({ vibeId: 'new', encodingId: 'new-encoded', informationExtracted: 1, informationKnown: false, strength })) } };
    render(React.createElement(VibeManager, { params: initial, setParams: vi.fn(), notify: vi.fn(), markChange: vi.fn(), apiKey: 'synthetic' }));
    expect(screen.getByText('总强度 1.00')).toBeTruthy();
    await screen.findByRole('button', { name: '新 Vibe' });
    expect(screen.getAllByRole('option', { name: '提取量 未知' })).toHaveLength(2);
    expect(screen.queryByRole('option', { name: '提取量 1.00' })).toBeNull();
    expect(fixtures.encode).not.toHaveBeenCalled();
  });

  it('Curated 直接选取自己的已有编码，切模型只复用，不发出付费编码', async () => {
    fixtures.multipleModels = true;
    const setParams = vi.fn();
    const initial = { ...params, vibes: { enabled: true, normalizeStrengths: true, slots: [{ vibeId: 'new', encodingId: 'new-encoded', informationExtracted: 1, strength: -0.4 }] } };
    const props = { params: initial, setParams, notify: vi.fn(), markChange: vi.fn(), apiKey: 'synthetic', active: false };
    const view = render(React.createElement(VibeManager, props));
    view.rerender(React.createElement(VibeManager, { ...props, params: { ...initial, model: 'nai-diffusion-4-5-curated' } }));
    await waitFor(() => expect(setParams).toHaveBeenCalledWith(expect.objectContaining({
      vibes: expect.objectContaining({ slots: [expect.objectContaining({ encodingId: 'curated-encoded', strength: -0.4 })] }),
    })));
    expect(fixtures.encode).not.toHaveBeenCalled();
    expect(fixtures.confirm).not.toHaveBeenCalled();
  });

  it('外露强度直调保留负值和超过 1 的强度，并能复制同一参考与导出组合', async () => {
    const setParams = vi.fn();
    const initial = { ...params, vibes: { enabled: true, normalizeStrengths: false, slots: [{ vibeId: 'new', encodingId: 'new-encoded', informationExtracted: 1, strength: 1.5 }] } };
    render(React.createElement(VibeManager, { params: initial, setParams, notify: vi.fn(), markChange: vi.fn(), apiKey: 'synthetic' }));
    await screen.findByRole('button', { name: '新 Vibe' });
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '-2.5' } });
    expect(setParams.mock.lastCall?.[0].vibes.slots[0].strength).toBe(-2.5);
    fireEvent.click(screen.getByRole('button', { name: '添加副本' }));
    expect(setParams.mock.lastCall?.[0].vibes.slots).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: '导出当前组合' }));
    expect(fixtures.downloadGroup).toHaveBeenCalledWith('', initial.vibes.slots, false);
    expect(fixtures.encode).not.toHaveBeenCalled();
  });

  it.each(['append', 'replace'])('官方组合导入 %s 保留顺序和强度，不请求付费编码', async mode => {
    const incoming = [{ vibeId: 'imported', encodingId: 'ie', informationExtracted: 0.7, informationKnown: false, strength: -0.3 }];
    fixtures.importFile.mockResolvedValue({ item: { id: 'imported', name: '导入素材' }, slots: incoming, bundle: true, imported: 1, normalizeStrengths: false });
    const setParams = vi.fn();
    render(React.createElement(VibeManager, { params, setParams, notify: vi.fn(), markChange: vi.fn(), apiKey: 'synthetic' }));
    await screen.findByRole('button', { name: '新 Vibe' });
    fireEvent.change(screen.getByRole('combobox', { name: '氛围参考导入方式' }), { target: { value: mode } });
    fireEvent.change(screen.getByLabelText('导入氛围参考编码文件'), { target: { files: [new File(['{}'], '组合.naiv4vibeBundle', { type: 'application/json' })] } });
    await waitFor(() => expect(setParams).toHaveBeenCalled());
    expect(setParams.mock.lastCall?.[0].vibes.slots).toEqual(mode === 'append' ? [...slots, ...incoming] : incoming);
    expect(fixtures.encode).not.toHaveBeenCalled();
    expect(fixtures.confirm).not.toHaveBeenCalled();
  });

  it('新编码确认与预算预测跟随官方动态单价，取消不发请求', async () => {
    fixtures.encodingCost = 6;
    fixtures.needsEncoding = true;
    fixtures.confirm.mockResolvedValueOnce(false);
    render(React.createElement(VibeManager, { params: { ...params, vibes: { ...params.vibes!, slots: [] } }, setParams: vi.fn(), notify: vi.fn(), markChange: vi.fn(), apiKey: 'synthetic' }));
    fireEvent.click(await screen.findByRole('button', { name: '新 Vibe' }));
    await waitFor(() => expect(fixtures.confirm).toHaveBeenCalledWith(expect.objectContaining({
      confirmLabel: '支付 6 Anlas 并生成', message: expect.stringContaining('1666 → 1660'),
    })));
    expect(fixtures.encode).not.toHaveBeenCalled();
  });

  it('费用确认期间切换 Key 时不发出旧 Key 的编码请求', async () => {
    fixtures.needsEncoding = true;
    let confirm!: (value: boolean) => void;
    fixtures.confirm.mockImplementationOnce(() => new Promise<boolean>(resolve => { confirm = resolve; }));
    const props = { params: { ...params, vibes: { ...params.vibes!, slots: [] } }, setParams: vi.fn(), notify: vi.fn(), markChange: vi.fn(), apiKey: 'first-synthetic-key' };
    const view = render(React.createElement(VibeManager, props));
    fireEvent.click(await screen.findByRole('button', { name: '新 Vibe' }));
    await waitFor(() => expect(fixtures.confirm).toHaveBeenCalledOnce());
    view.rerender(React.createElement(VibeManager, { ...props, apiKey: 'second-synthetic-key' }));
    confirm(true);
    await waitFor(() => expect((screen.getByRole('button', { name: '上传并编码' }) as HTMLButtonElement).disabled).toBe(false));
    expect(fixtures.encode).not.toHaveBeenCalled();
    expect(props.setParams).not.toHaveBeenCalled();
  });

  it('保留 16 槽上限，五图组合可直接从组合视图一键载入复用已有编码', async () => {
    const setParams = vi.fn();
    render(React.createElement(VibeManager, { params, setParams, notify: vi.fn(), markChange: vi.fn(), apiKey: 'test-key' }));
    expect(screen.getByText('4/16')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /组合/ }));
    fireEvent.click(await screen.findByText('五图组合'));
    expect(setParams).toHaveBeenCalledWith(expect.objectContaining({
      vibes: expect.objectContaining({ slots: expect.arrayContaining([expect.objectContaining({ vibeId: 'v-4' })]) }),
    }));
    expect(fixtures.encode).not.toHaveBeenCalled();
  });
});

describe('Vibe 导出回执与永久删除', () => {
  it.each(['detail', 'current', 'saved'])('%s 导出防重复并按真实回执提示', async entry => {
    fixtures.multipleVariants = true;
    const pending = Promise.withResolvers<ExportReceipt>();
    const download = entry === 'detail' ? fixtures.download : fixtures.downloadGroup;
    download.mockReturnValue(pending.promise);
    const notify = vi.fn();
    render(React.createElement(VibeManager, { params, setParams: vi.fn(), notify, markChange: vi.fn(), apiKey: 'synthetic' }));
    let button: HTMLElement;
    if (entry === 'detail') {
      await openDetail();
      button = screen.getByRole('button', { name: '导出全部编码' });
    } else if (entry === 'current') {
      await screen.findByRole('button', { name: '新 Vibe' });
      button = screen.getByRole('button', { name: '导出当前组合' });
    } else {
      fireEvent.click(screen.getByRole('tab', { name: /组合/ }));
      button = await screen.findByRole('button', { name: '导出 五图组合' });
    }
    fireEvent.click(button);
    fireEvent.click(button);
    expect(download).toHaveBeenCalledOnce();
    expect(button).toHaveProperty('disabled', true);
    await act(async () => pending.resolve(entry === 'detail' ? { saved: true, cancelled: false } : { saved: false, cancelled: false, browserDownload: true }));
    expect(button).toHaveProperty('disabled', false);
    expect(notify).toHaveBeenCalledWith(entry === 'detail' ? '氛围参考文件已保存' : '已开始下载氛围参考文件', ...(entry === 'detail' ? ['success'] : []));
  });

  it('活动资产只有归档入口，归档详情删除取消不发请求', async () => {
    const props = { params, setParams: vi.fn(), notify: vi.fn(), markChange: vi.fn(), apiKey: 'synthetic' };
    const view = render(React.createElement(VibeManager, props));
    await openDetail();
    expect(screen.queryByRole('button', { name: '永久删除氛围参考' })).toBeNull();
    view.unmount();
    fixtures.archived = true;
    fixtures.confirm.mockResolvedValue(false);
    render(React.createElement(VibeManager, props));
    await openDetail();
    fireEvent.click(screen.getByRole('button', { name: '永久删除氛围参考' }));
    await waitFor(() => expect(fixtures.confirm).toHaveBeenCalledOnce());
    expect(fixtures.confirm).toHaveBeenCalledWith(expect.objectContaining({ rememberKey: 'vibe.delete', tone: 'danger' }));
    expect(fixtures.delete).not.toHaveBeenCalled();
  });

  it.each(['asset', 'encoding'])('当前草稿引用 %s 时在确认弹窗标出引用来源，确认后强制删除并清理槽位', async entry => {
    fixtures.archived = true;
    fixtures.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    fixtures.delete.mockResolvedValue({ success: true, id: 'new' });
    fixtures.deleteEncoding.mockResolvedValue({ success: true, item: { id: 'new', name: '新 Vibe', archived: true, encodings: [] }, encodingId: 'new-encoded' });
    const slot = { vibeId: 'new', encodingId: 'new-encoded', informationKnown: true, informationExtracted: 1, strength: 0.6 };
    const setParams = vi.fn();
    render(React.createElement(VibeManager, { params: { ...params, vibes: { enabled: false, normalizeStrengths: true, slots: [slot] } }, setParams, notify: vi.fn(), markChange: vi.fn(), apiKey: 'synthetic' }));
    await openDetail();
    expect(await screen.findByText(/当前仍被引用：.*当前实验室草稿/)).toBeTruthy();
    const trigger = screen.getByRole('button', { name: entry === 'asset' ? '永久删除氛围参考' : /永久删除编码/ });
    fireEvent.click(trigger);
    await waitFor(() => expect(fixtures.confirm).toHaveBeenCalledTimes(1));
    expect(fixtures.confirm.mock.calls[0][0]).not.toHaveProperty('rememberKey');
    expect(fixtures.delete).not.toHaveBeenCalled();
    fireEvent.click(trigger);
    if (entry === 'asset') await waitFor(() => expect(fixtures.delete).toHaveBeenCalledWith('new', true));
    else await waitFor(() => expect(fixtures.deleteEncoding).toHaveBeenCalledWith('new', 'new-encoded', true));
    expect(setParams).toHaveBeenCalledWith(expect.objectContaining({ vibes: expect.objectContaining({ slots: [] }) }));
  });

  it('单编码删除遇 409 引用冲突时再次展示原因，确认后强制删除', async () => {
    fixtures.archived = true;
    fixtures.unknownInformation = true;
    fixtures.confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValueOnce(true).mockResolvedValueOnce(true);
    fixtures.deleteEncoding
      .mockRejectedValueOnce(Object.assign(new Error('这份编码仍被历史引用，不能永久删除'), { status: 409 }))
      .mockRejectedValueOnce(Object.assign(new Error('这份编码仍被历史引用，不能永久删除'), { status: 409 }))
      .mockResolvedValueOnce({ success: true, item: { id: 'new', name: '新 Vibe', archived: true, encodings: [] } });
    const notify = vi.fn();
    render(React.createElement(VibeManager, { params, setParams: vi.fn(), notify, markChange: vi.fn(), apiKey: 'synthetic' }));
    await openDetail();
    fireEvent.click(screen.getByRole('button', { name: /永久删除编码/ }));
    await waitFor(() => expect(fixtures.confirm).toHaveBeenCalledTimes(2));
    expect(fixtures.confirm.mock.calls[1][0]).toEqual(expect.objectContaining({ message: expect.stringContaining('历史') }));
    fireEvent.click(screen.getByRole('button', { name: /永久删除编码/ }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('已永久删除编码'));
    expect(fixtures.deleteEncoding).toHaveBeenLastCalledWith('new', 'new-encoded', true);
  });

  it('首载等待和失败不显示空态，重试成功空库才显示空态', async () => {
    const pending = Promise.withResolvers<VibeAsset[]>();
    fixtures.listOverride = () => pending.promise;
    render(React.createElement(VibeManager, { params, setParams: vi.fn(), notify: vi.fn(), markChange: vi.fn(), apiKey: 'synthetic' }));
    expect(screen.queryByText('暂无氛围参考')).toBeNull();
    await act(async () => pending.reject(new Error('synthetic')));
    expect(screen.getByRole('alert').textContent).toContain('资料库加载失败');
    fixtures.listOverride = async () => [];
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByText('暂无氛围参考')).toBeTruthy();
  });
});

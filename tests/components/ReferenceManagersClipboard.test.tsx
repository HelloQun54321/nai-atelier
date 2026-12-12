// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VibeManager } from '../../components/VibeManager';
import { CharacterReferenceManager } from '../../components/CharacterReferenceManager';
import { ReferenceSelectionPreview } from '../../components/ReferenceSelectionPreview';
import type { NAIParams, VibeAsset, CharacterReferenceAsset } from '../../types';

const fixtures = vi.hoisted(() => ({ createVibe: vi.fn(), createReference: vi.fn(), encode: vi.fn(), confirm: vi.fn(), refresh: vi.fn(), listVibe: vi.fn(), listReference: vi.fn() }));
vi.mock('../../services/naiRuntime', async importOriginal => {
  const actual = await importOriginal<typeof import('../../services/naiRuntime')>();
  return { ...actual, useNaiRuntime: () => ({ billing: { vibeEncodingCost: 2, freeVibeCount: 4, extraVibeCost: 2, characterReferenceCost: 5 } }) };
});
vi.mock('../../services/useReferenceFolders', () => ({
  useReferenceFolders: () => ({ state: { revision: 0, folders: [], assignments: {} }, ready: true, busy: false, error: '', reload: vi.fn(), save: vi.fn() }),
}));
vi.mock('../../services/naiModels', async importOriginal => {
  const actual = await importOriginal<typeof import('../../services/naiModels')>();
  return { ...actual, getRuntimeNaiModelInfo: () => ({ supportsVibes: true, supportsCharacterReferences: true }) };
});
vi.mock('../../services/anlasBudget', () => ({ useAnlasBudget: () => ({ remaining: 100 }) }));
vi.mock('../../services/naiUsage', () => ({ useNovelaiUsage: () => ({ refreshIfStale: fixtures.refresh }) }));
vi.mock('../../components/ConfirmDialog', () => ({ useConfirmDialog: () => fixtures.confirm }));
vi.mock('../../services/vibeService', () => ({ vibeService: { list: fixtures.listVibe, listGroups: async () => [], create: fixtures.createVibe, encode: fixtures.encode } }));
vi.mock('../../services/characterReferenceService', () => ({ characterReferenceService: { list: fixtures.listReference, create: fixtures.createReference } }));

const params: NAIParams = { model: 'nai-diffusion-4-5-full', width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral', vibes: { enabled: false, normalizeStrengths: true, slots: [] }, characterReferences: { enabled: false, slots: [] } };
const copiedImage = () => new File(['synthetic image'], 'clipboard.png', { type: 'image/png' });
const copiedClipboardItem = (): ClipboardItem => ({ types: ['image/png'], presentationStyle: 'unspecified', getType: async () => copiedImage() });
const vibe = { id: 'copied-vibe', name: '用户原名 Vibe', hasOriginal: true, defaultStrength: 0.6, encodings: [] } as unknown as VibeAsset;
const reference = { id: 'copied-ref', name: '用户原名 Reference', originalImageUrl: '/synthetic.png', defaultStrength: 0.6, defaultFidelity: 0.6 } as CharacterReferenceAsset;
const read = vi.fn();
const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

const dispatchPaste = (target: Element, file: File | null = copiedImage()) => {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: { files: file ? [file] : [], items: [] } });
  fireEvent(target, event);
  return event;
};

const coverWindow = () => {
  const modal = document.createElement('div');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.style.zIndex = '2000';
  document.body.appendChild(modal);
  return modal;
};

if (typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: false, media: '', addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }),
  });
}

beforeEach(() => {
  fixtures.createVibe.mockReset().mockResolvedValue({ item: vibe, duplicate: false });
  fixtures.createReference.mockReset().mockResolvedValue({ item: reference, duplicate: false });
  fixtures.encode.mockReset();
  fixtures.confirm.mockReset().mockResolvedValue(false);
  fixtures.refresh.mockReset().mockResolvedValue({});
  fixtures.listVibe.mockReset().mockResolvedValue([]);
  fixtures.listReference.mockReset().mockResolvedValue([]);
  read.mockReset().mockResolvedValue([copiedClipboardItem()]);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read } });
});

afterEach(() => {
  cleanup();
  if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
  else Reflect.deleteProperty(navigator, 'clipboard');
});

describe.each(['vibe', 'reference'] as const)('%s 管理器粘贴图片', kind => {
  const create = () => kind === 'vibe' ? fixtures.createVibe : fixtures.createReference;
  const mount = (initial = params) => {
    const setParams = vi.fn(), notify = vi.fn(), parentPaste = vi.fn();
    const Component = kind === 'vibe' ? VibeManager : CharacterReferenceManager;
    const props = { params: initial, setParams, notify, markChange: vi.fn(), apiKey: 'synthetic' };
    const content = (next: NAIParams, active = true) => <div onPaste={parentPaste}><Component {...props} params={next} active={active} /></div>;
    const view = render(content(initial));
    const surface = view.container.querySelector('.ref-studio') as HTMLElement;
    return { ...view, setParams, notify, parentPaste, surface, rerenderParams: (next: NAIParams, active = true) => view.rerender(content(next, active)) };
  };

  it('按钮读取图片并沿用原导入流程，重复点击和粘贴不重复导入', async () => {
    const pending = Promise.withResolvers<ClipboardItem[]>();
    read.mockReturnValue(pending.promise);
    const { surface, setParams } = mount();
    const button = screen.getByRole('button', { name: '粘贴图片' });
    fireEvent.click(button);
    fireEvent.click(button);
    dispatchPaste(surface);
    expect(read).toHaveBeenCalledOnce();
    expect(create()).not.toHaveBeenCalled();
    await act(async () => pending.resolve([copiedClipboardItem()]));
    await waitFor(() => expect(create()).toHaveBeenCalledOnce());
    expect(create()).toHaveBeenCalledWith(expect.objectContaining({ name: 'clipboard.png', type: 'image/png' }), 'clipboard');
    if (kind === 'vibe') {
      expect(await screen.findByRole('heading', { name: '用户原名 Vibe' })).toBeTruthy();
      await waitFor(() => expect(fixtures.confirm).toHaveBeenCalledWith(expect.objectContaining({ rememberKey: 'vibe.encode' })));
      expect(fixtures.encode).not.toHaveBeenCalled();
    } else {
      await waitFor(() => expect(setParams).toHaveBeenCalledWith(expect.objectContaining({
        characterReferences: expect.objectContaining({ slots: [expect.objectContaining({ assetId: reference.id })] }),
      })));
    }
  });

  it('工作区内图片 paste 不读取剪贴板 API，也不冒泡到后台画布', async () => {
    const { surface, parentPaste } = mount();
    const file = copiedImage();
    const event = dispatchPaste(surface, file);
    expect(event.defaultPrevented).toBe(true);
    expect(parentPaste).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    await waitFor(() => expect(create()).toHaveBeenCalledWith(file, 'clipboard'));
  });

  it('文字输入、纯文本粘贴与上层弹窗覆盖时不被劫持', () => {
    const { surface } = mount();
    const search = screen.getByLabelText(kind === 'vibe' ? '搜索氛围参考' : '搜索精准参考');
    expect(dispatchPaste(search).defaultPrevented).toBe(false);
    expect(dispatchPaste(surface, null).defaultPrevented).toBe(false);
    const modal = coverWindow();
    expect(dispatchPaste(surface).defaultPrevented).toBe(false);
    modal.remove();
    expect(create()).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });

  it.each(['inactive', 'selection'] as const)('读取剪贴板期间 %s 后，不导入或覆盖选择', async action => {
    const pending = Promise.withResolvers<ClipboardItem[]>();
    read.mockReturnValue(pending.promise);
    const { rerenderParams, setParams, notify } = mount();
    fireEvent.click(screen.getByRole('button', { name: '粘贴图片' }));
    if (action === 'inactive') rerenderParams(params, false);
    else rerenderParams({ ...params, scale: 8 });
    await act(async () => pending.resolve([copiedClipboardItem()]));
    expect(create()).not.toHaveBeenCalled();
    expect(setParams).not.toHaveBeenCalled();
    expect(fixtures.confirm).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it.each(['permission', 'unsupported'] as const)('剪贴板 %s 失败给出提示，按钮恢复可用', async failure => {
    const { notify } = mount();
    if (failure === 'permission') read.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    else Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    fireEvent.click(screen.getByRole('button', { name: '粘贴图片' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.stringContaining('Ctrl+V'), 'error'));
    expect(screen.getByRole('button', { name: '粘贴图片' })).toHaveProperty('disabled', false);
    expect(create()).not.toHaveBeenCalled();
  });
});

it('精准参考粘贴复用重复资产并禁用氛围参考，不叠加同一参考', async () => {
  fixtures.createReference.mockResolvedValue({ item: reference, duplicate: true });
  const setParams = vi.fn();
  const initial = { ...params, vibes: { enabled: true, normalizeStrengths: true, slots: [] } };
  const props = { params: initial, setParams, notify: vi.fn(), markChange: vi.fn() };
  const view = render(<CharacterReferenceManager {...props} />);
  const surface = view.container.querySelector('.ref-studio') as HTMLElement;
  dispatchPaste(surface);
  await waitFor(() => expect(setParams).toHaveBeenCalledOnce());
  const selected = setParams.mock.lastCall![0];
  expect(selected.vibes.enabled).toBe(false);
  expect(selected.characterReferences.slots).toHaveLength(1);
  view.rerender(<CharacterReferenceManager {...props} params={selected} />);
  dispatchPaste(surface);
  await waitFor(() => expect(fixtures.createReference).toHaveBeenCalledTimes(2));
  expect(setParams).toHaveBeenCalledOnce();
});

it('预览缺失或图片失败都显示暂无预览，换图后可显示新地址', () => {
  const props = { enabled: true, manageLabel: '管理氛围参考', onManage: vi.fn() };
  const view = render(<ReferenceSelectionPreview {...props} items={[{ id: 'encoded', name: '纯编码' }, { id: 'failed', name: '网络失败图片', imageUrl: '/synthetic-a.png' }]} />);
  expect(screen.getAllByText('暂无预览')).toHaveLength(1);
  fireEvent.error(screen.getByRole('img', { name: '网络失败图片' }));
  expect(screen.getAllByText('暂无预览')).toHaveLength(2);
  expect(screen.queryByText('仅编码')).toBeNull();
  view.rerender(<ReferenceSelectionPreview {...props} items={[{ id: 'failed', name: '新图片', imageUrl: '/synthetic-b.png' }]} />);
  expect(screen.getByRole('img', { name: '新图片' }).getAttribute('src')).toBe('/synthetic-b.png');
  expect(screen.queryByText('暂无预览')).toBeNull();
});

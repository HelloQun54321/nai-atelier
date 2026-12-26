// @vitest-environment jsdom
import { setMobileImageDisplayPreferences } from '../../services/imageDisplayPreferences';
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CharacterReferenceAsset, NAIParams, VibeAsset } from '../../types';
import { ReferenceWorkspace } from '../../components/reference/ReferenceWorkspace';
import { ComicReferenceField } from '../../components/comic/ComicReferenceField';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import { isTopmostModal } from '../../components/useModalA11y';
import { ConfirmDialogProvider } from '../../components/ConfirmDialog';

const fixtures = vi.hoisted(() => ({ vibeList: vi.fn(), refList: vi.fn(), encode: vi.fn(), create: vi.fn(), rename: vi.fn(), archive: vi.fn() }));

vi.mock('../../services/naiRuntime', async original => {
  const runtime = await original<typeof import('../../services/naiRuntime')>();
  return { ...runtime, useNaiRuntime: () => ({ ...runtime.DEFAULT_NAI_RUNTIME, billing: { ...runtime.DEFAULT_NAI_RUNTIME.billing, vibeEncodingCost: 2 } }) };
});
vi.mock('../../services/api', async original => ({
  ...await original<typeof import('../../services/api')>(),
  api: { get: async () => ({ revision: 0, folders: [], assignments: {} }) },
}));
vi.mock('../../services/anlasBudget', () => ({ useAnlasBudget: () => ({ remaining: 10 }) }));
vi.mock('../../services/naiUsage', () => ({ useNovelaiUsage: () => ({ refreshIfStale: async () => null }) }));
vi.mock('../../components/SmartImage', async importOriginal => ({
  ...await importOriginal<typeof import('../../components/SmartImage')>(),
  SmartImage: (props: React.ImgHTMLAttributes<HTMLImageElement>) => <img {...props} />,
  OriginalImage: (props: React.ImgHTMLAttributes<HTMLImageElement>) => <img {...props} />,
}));
vi.mock('../../services/vibeService', () => ({ vibeService: { list: fixtures.vibeList, listGroups: async () => [], encode: fixtures.encode, rename: fixtures.rename, archive: fixtures.archive } }));
vi.mock('../../services/characterReferenceService', () => ({ characterReferenceService: { list: fixtures.refList, create: fixtures.create, rename: fixtures.rename, archive: fixtures.archive } }));
const params: NAIParams = { model: 'nai-diffusion-4-5-full', width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral' };
const vibe: VibeAsset = { id: 'v', name: '测试 Vibe', sourceHash: 'synthetic', defaultStrength: 0, hasOriginal: true, thumbnailUrl: '/synthetic.webp', archived: false, createdAt: 0, updatedAt: 0, encodings: [{ id: 'e', model: 'nai-diffusion-4-5-full', modelKey: 'v4-5full', encodingHash: 'synthetic', informationExtracted: 1, createdAt: 0 }] };
const reference: CharacterReferenceAsset = { id: 'r', name: '测试参考', sourceHash: 'synthetic', defaultStrength: 0, defaultFidelity: 0, originalImageUrl: '/synthetic.webp', thumbnailUrl: '/synthetic.webp', archived: false, createdAt: 0, updatedAt: 0 };
const changed = vi.fn();
const notify = vi.fn();
const Harness = ({ kind, initial = params }: { kind: 'vibe' | 'reference'; initial?: NAIParams }) => {
  const [value, setValue] = useState(initial);
  return <div className="agent-stage safe-mode dark"><ConfirmDialogProvider>
    <ReferenceWorkspace visible initialTab={kind === 'vibe' ? 'vibe' : 'precise'} apiKey="synthetic"
      params={value} setParams={next => { setValue(next); changed(next); }} markChange={vi.fn()} notify={notify} />
  </ConfirmDialogProvider></div>;
};
beforeEach(() => {
  vi.clearAllMocks();
  fixtures.vibeList.mockImplementation(async (_query: string, archived: boolean) => archived ? [] : [vibe]);
  fixtures.refList.mockImplementation(async (_query: string, archived: boolean) => archived ? [] : [reference]);
});
// jsdom 没有可测量的瀑布流视口，使用工坊的平铺图库完成选择。
beforeEach(() => setMobileImageDisplayPreferences({ layout: 'portrait', columns: 2, desktopColumns: 4 }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const nameFor = (kind: 'vibe' | 'reference') => kind === 'vibe' ? vibe.name : reference.name;
const card = (kind: 'vibe' | 'reference') => screen.findByRole('button', { name: nameFor(kind) });
const switchType = (kind: 'vibe' | 'reference') => fireEvent.click(screen.getByRole('tab', { name: kind === 'vibe' ? /氛围参考/ : /精准参考/ }));
const detail = (kind: 'vibe' | 'reference') => fireEvent.click(screen.getByRole('button', { name: '详情：' + nameFor(kind) }));

it.each(['vibe', 'reference'] as const)('%s 选择保留合法零值，切换参考类型不改选择', async kind => {
  render(<Harness kind={kind} />);
  fireEvent.click(await card(kind));
  expect(changed).toHaveBeenLastCalledWith(expect.objectContaining(kind === 'vibe'
    ? { vibes: expect.objectContaining({ slots: [expect.objectContaining({ strength: 0 })] }) }
    : { characterReferences: expect.objectContaining({ slots: [expect.objectContaining({ strength: 0, fidelity: 0 })] }) }));
  const other = kind === 'vibe' ? 'reference' : 'vibe';
  switchType(other);
  await card(other);
  switchType(kind);
  await card(kind);
  expect(screen.getByRole('button', { name: '移除' })).toBeTruthy();
  expect(changed).toHaveBeenCalledOnce();
});

it('搜索或切换归档不会丢失选中的编码或重新请求资料', async () => {
  render(<Harness kind="vibe" />);
  fireEvent.click(await card('vibe'));
  const calls = fixtures.vibeList.mock.calls.length;
  fireEvent.change(screen.getByLabelText('搜索氛围参考'), { target: { value: '无匹配' } });
  expect(screen.queryByRole('button', { name: '详情：测试 Vibe' })).toBeNull();
  expect(screen.getByLabelText('编码提取量')).toHaveProperty('value', 'e');
  fireEvent.click(screen.getByRole('tab', { name: /已归档/ }));
  expect(screen.getByLabelText('编码提取量')).toHaveProperty('value', 'e');
  expect(fixtures.vibeList).toHaveBeenCalledTimes(calls);
});

it.each(['vibe', 'reference'] as const)('%s 从内联详情返回保留搜索条件，Esc 也能返回列表', async kind => {
  render(<Harness kind={kind} />);
  await card(kind);
  const label = kind === 'vibe' ? '搜索氛围参考' : '搜索精准参考';
  fireEvent.change(screen.getByLabelText(label), { target: { value: '测试' } });
  detail(kind);
  fireEvent.click(screen.getByRole('button', { name: '返回' }));
  expect(screen.getByLabelText(label)).toHaveProperty('value', '测试');
  detail(kind);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.getByLabelText(label)).toHaveProperty('value', '测试');
  expect(changed).not.toHaveBeenCalled();
});

it.each(['vibe', 'reference'] as const)('%s 改名按 Esc 放弃，失焦才保存且不改本次生成参数', async kind => {
  const asset = kind === 'vibe' ? vibe : reference;
  fixtures.rename.mockResolvedValue({ item: { ...asset, name: '新名称' } });
  render(<Harness kind={kind} />);
  await card(kind);
  detail(kind);
  const name = screen.getByRole('textbox', { name: '名称' });
  name.focus();
  fireEvent.change(name, { target: { value: '放弃的名字' } });
  fireEvent.keyDown(name, { key: 'Escape' });
  expect(fixtures.rename).not.toHaveBeenCalled();
  expect(name).toHaveProperty('value', asset.name);
  fireEvent.change(name, { target: { value: '新名称' } });
  fireEvent.blur(name);
  await waitFor(() => expect(fixtures.rename).toHaveBeenCalledOnce());
  expect(fixtures.rename.mock.calls[0].slice(0, 2)).toEqual([asset.id, '新名称']);
  expect(changed).not.toHaveBeenCalled();
});

it.each(['vibe', 'reference'] as const)('%s 归档确认期间焦点不离开确认框，Esc 保留详情', async kind => {
  render(<Harness kind={kind} />);
  await card(kind);
  detail(kind);
  fireEvent.click(screen.getByRole('button', { name: '归档' }));
  const confirm = await screen.findByRole('alertdialog');
  const buttons = within(confirm).getAllByRole('button');
  buttons.at(-1)!.focus();
  fireEvent.keyDown(document, { key: 'Tab' });
  expect(confirm.contains(document.activeElement)).toBe(true);
  expect(document.activeElement).not.toBe(buttons.at(-1));
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(screen.getByRole('textbox', { name: '名称' })).toHaveProperty('value', nameFor(kind));
  expect(fixtures.archive).not.toHaveBeenCalled();
});

const escape = async () => { await act(async () => { fireEvent.keyDown(window, { key: 'Escape' }); }); };
async function openComicReferenceDetail() {
  const draft = createInitialComicDraft();
  draft.aiPage.layoutLockMode = 'txt2img';
  render(<div className="agent-stage"><ConfirmDialogProvider>
    <ComicReferenceField draft={draft} onUpdateDraft={vi.fn()} />
  </ConfirmDialogProvider></div>);
  fireEvent.click(screen.getByRole('button', { name: '选择精准参考' }));
  await card('reference');
  detail('reference');
}

it.each([
  ['归档', 'alertdialog', undefined],
  ['放大查看：测试参考', 'dialog', '图片预览'],
] as const)('漫画画风选择器内「%s」在最上层，Esc 依次返回详情、图库、画布', async (action, role, name) => {
  await openComicReferenceDetail();
  fireEvent.click(screen.getByRole('button', { name: action }));
  const modal = await screen.findByRole(role, { name });
  expect(isTopmostModal(modal)).toBe(true);
  await escape();
  expect(modal.isConnected).toBe(false);
  expect(screen.getByRole('textbox', { name: '名称' })).toHaveProperty('value', reference.name);
  await escape();
  expect(await card('reference')).toBeTruthy();
  await escape();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(fixtures.archive).not.toHaveBeenCalled();
});

it('漫画参考图新建目录时，Esc 先取消新建，再退出整理，保留原图详情', async () => {
  await openComicReferenceDetail();
  fireEvent.click(screen.getByRole('button', { name: '新建目录' }));
  const manager = await screen.findByRole('dialog', { name: '整理参考目录' });
  fireEvent.click(within(manager).getByRole('button', { name: '新建目录' }));
  const editor = await screen.findByRole('dialog', { name: '新建目录' });
  expect(within(editor).getByRole('textbox')).toBe(document.activeElement);
  await escape();
  expect(editor.isConnected).toBe(false);
  expect(isTopmostModal(manager)).toBe(true);
  await escape();
  expect(manager.isConnected).toBe(false);
  expect(screen.getByRole('textbox', { name: '名称' })).toHaveProperty('value', reference.name);
});

it('精准参考上传完成时不覆盖等待期间改过的选择，离开页签也不自动选入', async () => {
  let resolve!: (value: { item: CharacterReferenceAsset }) => void;
  fixtures.create.mockImplementation(() => new Promise(done => { resolve = done; }));
  render(<Harness kind="reference" />);
  const first = await card('reference');
  const upload = (name: string) => fireEvent.change(screen.getByLabelText('上传精准参考图片'), { target: { files: [new File(['x'], name, { type: 'image/png' })] } });
  upload('synthetic.png');
  fireEvent.click(first);
  await act(async () => resolve({ item: { ...reference, id: 'late' } }));
  expect(notify).toHaveBeenCalledWith('精准参考图已保存');
  expect(changed).toHaveBeenCalledOnce();
  upload('late.png');
  expect(fixtures.create).toHaveBeenCalledTimes(2);
  switchType('vibe');
  await card('vibe');
  await act(async () => resolve({ item: { ...reference, id: 'closed' } }));
  expect(changed).toHaveBeenCalledOnce();
});

it('切回精准参考后丢弃前一轮列表的迟到响应', async () => {
  let resolve!: (value: CharacterReferenceAsset[]) => void;
  fixtures.refList.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  render(<Harness kind="reference" />);
  switchType('vibe');
  await card('vibe');
  switchType('reference');
  await card('reference');
  await act(async () => resolve([{ ...reference, name: '过期结果' }]));
  expect(screen.queryByRole('button', { name: '过期结果' })).toBeNull();
  expect(await card('reference')).toBeTruthy();
});

it('编码完成不会覆盖等待期间移除的选择，永久编码仍保存并可再次取用', async () => {
  let resolve!: (value: { item: VibeAsset }) => void;
  fixtures.vibeList.mockImplementation(async (_query: string, archived: boolean) => archived ? [] : [{ ...vibe, encodings: [] }]);
  fixtures.encode.mockImplementation(() => new Promise(done => { resolve = done; }));
  const initial = { ...params, vibes: { enabled: true, normalizeStrengths: true, slots: [{ vibeId: 'previous', vibeName: '原选择', encodingId: 'previous-e', informationExtracted: 1, strength: 0.4 }] } };
  render(<Harness kind="vibe" initial={initial} />);
  fireEvent.click(await card('vibe'));
  fireEvent.click(await screen.findByRole('button', { name: '支付 2 Anlas 并生成' }));
  await waitFor(() => expect(fixtures.encode).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole('button', { name: '移除' }));
  resolve({ item: { ...vibe, encodings: vibe.encodings.map(encoding => ({ ...encoding, informationExtracted: 0.7 })) } });
  await waitFor(() => expect(notify).toHaveBeenCalledWith('编码已保存，当前选择已变化，请重新选择该氛围参考'));
  expect(changed).toHaveBeenCalledTimes(1);
  expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({ vibes: expect.objectContaining({ slots: [] }) }));
  fireEvent.click(await card('vibe'));
  expect(changed).toHaveBeenCalledTimes(2); expect(fixtures.encode).toHaveBeenCalledOnce();
});

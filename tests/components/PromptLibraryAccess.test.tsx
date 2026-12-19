// @vitest-environment jsdom
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render as renderView, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ConfirmDialogProvider } from '../../components/ConfirmDialog';
const render = (ui: React.ReactNode) => renderView(ui, { wrapper: ConfirmDialogProvider });
import { LibraryDialog, PromptLibraryChooser, PromptLibraryContext, PromptLibraryRequestEnabledContext, PromptLibraryWorkspace, PromptLibraryUseDialog, PromptLibrarySaveDialog, PromptLibraryRandomButton, type WorkspaceAccess } from '../../components/PromptLibraryAccess';
import { ImageActivityProvider } from '../../components/SmartImage';
import { createCombinationData } from '../../services/promptLibraryEntries';
import { prepareCollectedPrompt } from '../../services/collectedPrompt';
import { LAB_DEFAULT_PARAMS } from '../../services/labWorkspace';
import { LAB_PICTURE_PURPOSES } from '../../services/labPromptLayout';
import type { PromptChain } from '../../types';

const promptEntry: PromptChain = { id: 'synthetic', userId: 'owner', type: 'preset', name: '合成片段', description: '', tags: [], basePrompt: '', negativePrompt: '', modules: [], params: { ...LAB_DEFAULT_PARAMS }, createdAt: 0, updatedAt: 0 };

it('取用目录范围从未归类或具体目录切回全部时包含两种片段，且不重复展示用途下拉', () => {
  const directories = { revision: 1, nodes: [{ id: 'folder', parentId: null, name: '我的目录' }] };
  const entries: PromptChain[] = [{ id: 'loose', name: '未归类候选', ids: [] }, { id: 'filed', name: '目录内候选', ids: ['folder'] }].map(item => ({ ...promptEntry, id: item.id, name: item.name, basePrompt: item.id + ' prompt', params: { ...LAB_DEFAULT_PARAMS, _promptLibraryDirectoryIds: item.ids, _promptLibraryPurposes: ['place'] } }));
  render(<PromptLibraryContext.Provider value={{ chains: entries, directories, save: vi.fn() }}><PromptLibraryChooser value="" onText={vi.fn()} onClose={vi.fn()} /></PromptLibraryContext.Provider>);
  expect(screen.queryByRole('combobox', { name: '用途 Tag' })).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: '未归类' }));
  expect(screen.getByText('未归类候选')).toBeTruthy(); expect(screen.queryByText('目录内候选')).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: '全部文件夹' }));
  expect(screen.getByText('未归类候选')).toBeTruthy(); expect(screen.getByText('目录内候选')).toBeTruthy();
  expect((screen.getByRole('checkbox', { name: '未归类' }) as HTMLInputElement).checked).toBe(false);
  fireEvent.click(screen.getByRole('checkbox', { name: '我的目录' }));
  expect(screen.queryByText('未归类候选')).toBeNull(); expect(screen.getByText('目录内候选')).toBeTruthy();
  expect((screen.getByRole('checkbox', { name: '全部文件夹' }) as HTMLInputElement).checked).toBe(false);
  fireEvent.click(screen.getByRole('checkbox', { name: '全部文件夹' }));
  expect(screen.getByText('未归类候选')).toBeTruthy(); expect(screen.getByText('目录内候选')).toBeTruthy();
});

it('从分类栏打开时按目录继承与显式用途筛选片段，仍可切到组合；不展示整库目录选择', () => {
  const directories = {
    revision: 1,
    nodes: [
      { id: 'person-appearance', parentId: null, name: '外貌与设定' },
      { id: 'person-wardrobe', parentId: null, name: '服饰穿搭' },
      { id: 'plain-notes', parentId: null, name: '纯备注夹', purpose: 'none' as const },
    ],
  };
  const combo = { ...promptEntry, id: 'combo', name: '红发白裙', ...createCombinationData('红发白裙', {
    'character:purpose:appearance': { kind: 'purpose:appearance', scope: 'character' as const, filled: true, text: 'red hair' },
    'character:purpose:clothing': { kind: 'purpose:clothing', scope: 'character' as const, filled: true, text: 'white dress' },
  }) };
  const entries: PromptChain[] = [
    { ...promptEntry, id: 'hair', name: '红发', basePrompt: 'red hair', params: { ...LAB_DEFAULT_PARAMS, _promptLibraryDirectoryIds: ['person-appearance'], _promptLibraryPurposes: ['appearance'] } },
    { ...promptEntry, id: 'dress', name: '白裙', basePrompt: 'white dress', params: { ...LAB_DEFAULT_PARAMS, _promptLibraryDirectoryIds: ['person-wardrobe'], _promptLibraryPurposes: ['clothing'] } },
    { ...promptEntry, id: 'inherited', name: '目录继承外貌', basePrompt: 'blue eyes', params: { ...LAB_DEFAULT_PARAMS, _promptLibraryDirectoryIds: ['person-appearance'], _promptLibraryPurposes: [] } },
    { ...promptEntry, id: 'unbound', name: '未绑定外貌夹', basePrompt: 'note words', params: { ...LAB_DEFAULT_PARAMS, _promptLibraryDirectoryIds: ['plain-notes'], _promptLibraryPurposes: [] } },
    combo,
  ];
  render(<PromptLibraryContext.Provider value={{ chains: entries, directories, save: vi.fn() }}><PromptLibraryChooser value="" field={{ purposeId: 'appearance', roleId: 'role' }} onText={vi.fn()} onClose={vi.fn()} /></PromptLibraryContext.Provider>);
  expect(screen.getByText('外貌与设定')).toBeTruthy();
  expect(screen.getByRole('tab', { name: '片段' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: '组合' })).toBeTruthy();
  expect(screen.queryByRole('checkbox', { name: '全部文件夹' })).toBeNull();
  expect(screen.queryByRole('combobox', { name: '用途 Tag' })).toBeNull();
  expect(screen.getByText('红发')).toBeTruthy();
  expect(screen.getByText('目录继承外貌')).toBeTruthy();
  expect(screen.queryByText('白裙')).toBeNull();
  expect(screen.queryByText('未绑定外貌夹')).toBeNull();
  fireEvent.click(screen.getByRole('tab', { name: '组合' }));
  expect(screen.getByText('外貌与设定 · 本角色')).toBeTruthy();
  expect(screen.getByText('红发白裙')).toBeTruthy();
});

it('使用提示词与主浏览一致，只提供片段与组合', () => {
  render(<PromptLibraryContext.Provider value={{ chains: [], save: vi.fn() }}><PromptLibraryChooser value="" onText={vi.fn()} onClose={vi.fn()} /></PromptLibraryContext.Provider>);
  expect(screen.getByRole('tab', { name: '片段' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: '组合' })).toBeTruthy();
  expect(screen.queryByRole('tab', { name: '原文' })).toBeNull();
});

it('负面栏位列出没有负面内容的条目，注明以正文作负面并据此取用', () => {
  const entries: PromptChain[] = [{ ...promptEntry, id: 'only-positive', name: '低质量', basePrompt: 'lowres, blurry', negativePrompt: '', params: { ...LAB_DEFAULT_PARAMS, _promptLibraryDirectoryIds: [], _promptLibraryPurposes: ['place'] } }];
  const onText = vi.fn();
  render(<PromptLibraryContext.Provider value={{ chains: entries, save: vi.fn() }}><PromptLibraryChooser value="" onText={onText} onClose={vi.fn()} field={{ negative: true }} /></PromptLibraryContext.Provider>);
  expect(screen.getByText('低质量')).toBeTruthy();
  expect(screen.getByText('该条目没有负面内容，将用正文作负面')).toBeTruthy();
  fireEvent.click(screen.getByText('低质量'));
  fireEvent.click(screen.getByRole('button', { name: '使用' }));
  expect(onText).toHaveBeenCalledWith('lowres, blurry');
});

it('已移除的画风用途传入选择器时不锁死空列表，也不把旧画风项当有效用途展示', () => {
  const directories = { revision: 1, nodes: [{ id: 'style-root', parentId: null, name: '旧画风' }] };
  const entries: PromptChain[] = [
    { ...promptEntry, id: 'recipe', name: '水彩配方', basePrompt: 'watercolor', params: { ...LAB_DEFAULT_PARAMS, _promptLibraryDirectoryIds: ['style-root'], _promptLibraryPurposes: ['style' as never] } },
    { ...promptEntry, id: 'legacy-artist', name: '旧画师', basePrompt: 'artist:example', params: { ...LAB_DEFAULT_PARAMS, _promptLibraryDirectoryIds: ['style-root'], _promptLibraryPurposes: ['artist' as never] } },
    { ...promptEntry, id: 'pose', name: '站立', basePrompt: 'standing', params: { ...LAB_DEFAULT_PARAMS, _promptLibraryDirectoryIds: ['style-root'], _promptLibraryPurposes: ['pose'] } },
  ];
  render(<PromptLibraryContext.Provider value={{ chains: entries, directories, save: vi.fn() }}><PromptLibraryChooser value="" field={{ purposeId: 'style' as never }} onText={vi.fn()} onClose={vi.fn()} /></PromptLibraryContext.Provider>);
  expect(screen.queryByText('画风配方')).toBeNull();
  expect(screen.getByText('站立')).toBeTruthy();
  expect(screen.getByText('水彩配方')).toBeTruthy();
  expect(screen.getByText('旧画师')).toBeTruthy();
});

it('实验室随机入口透传画面名单，应用保留完整全局风格与主负面', async () => {
  localStorage.clear();
  const changed = vi.fn();
  const entry: PromptChain = { ...promptEntry, id: 'place', name: '雨夜', basePrompt: 'rainy street', params: { ...LAB_DEFAULT_PARAMS, _promptLibraryDirectoryIds: [], _promptLibraryPurposes: ['place'] } };
  const state = { params: LAB_DEFAULT_PARAMS, base: 'artist:original, watercolor, warm lighting', subject: '', negative: 'lowres, bad anatomy', classified: false };
  render(<PromptLibraryContext.Provider value={{ chains: [entry], save: vi.fn() }}><PromptLibraryWorkspace state={state} onChange={changed}><PromptLibraryRandomButton purposes={LAB_PICTURE_PURPOSES} /></PromptLibraryWorkspace></PromptLibraryContext.Provider>);
  fireEvent.click(screen.getByRole('button', { name: '随机搭配' }));
  expect(screen.queryByRole('textbox', { name: '画风配方内容' })).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: '编辑场景地点' }));
  fireEvent.change(screen.getByRole('combobox', { name: '选择场景地点片段' }), { target: { value: 'place' } });
  expect(document.querySelector('[data-content-roll-apply-preview]')!.textContent).toContain('rainy street');
  const inserted = Array.from(document.querySelectorAll('[data-roll-insert]')).map(node => node.textContent).join('');
  expect(inserted).toContain('rainy street');
  expect(inserted).not.toContain('artist:original');
  fireEvent.click(screen.getByRole('button', { name: '填入全局' }));
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(changed.mock.calls[0][0]).toMatchObject({ base: `${state.base}, rainy street`, negative: state.negative, subject: '', classified: false });
  expect(changed.mock.calls[0][0].base.match(/artist:original/g)).toHaveLength(1);
  expect(changed.mock.calls[0][0].params._promptSections).toBeUndefined();
  localStorage.clear();
});

it.each(['global', 'character'] as const)('整段%s骰子关闭重开仍替换本轮内容，撤销恢复回执，手改方向保留', async mode => {
  localStorage.clear();
  const changed = vi.fn(), roleId = mode === 'character' ? 'subject-one' : undefined;
  const purpose = roleId ? 'clothing' : 'place', label = roleId ? '服饰穿搭' : '场景地点';
  const entries: PromptChain[] = ['first', 'second'].map(id => ({ ...promptEntry, id, name: id, basePrompt: `${id} positive`, negativePrompt: `${id} negative`, params: { ...LAB_DEFAULT_PARAMS, _promptLibraryDirectoryIds: [], _promptLibraryPurposes: [purpose] } }));
  const initial = { params: { ...LAB_DEFAULT_PARAMS, characters: [{ id: 'subject-one', prompt: 'original subject', negativePrompt: 'original subject negative', x: .5, y: .5 }, { id: 'subject-two', prompt: 'other subject', negativePrompt: 'other negative', x: .5, y: .5 }] }, base: 'complete style', subject: '', negative: 'complete style negative', classified: false };
  function Harness() {
    const [state, setState] = useState(initial);
    return <PromptLibraryContext.Provider value={{ chains: entries, save: vi.fn() }}><PromptLibraryWorkspace state={state} onChange={next => { changed(next); setState(next as typeof initial); }}>
      <button onClick={() => setState(value => roleId ? { ...value, params: { ...value.params, characters: value.params.characters.map(role => role.id === roleId ? { ...role, prompt: role.prompt + ', handwritten' } : role) } } : { ...value, base: value.base + ', handwritten' })}>手动补词</button>
      <PromptLibraryRandomButton roleId={roleId} />
    </PromptLibraryWorkspace></PromptLibraryContext.Provider>;
  }
  render(<Harness />);
  const open = () => fireEvent.click(screen.getByRole('button', { name: '随机搭配' }));
  const edit = () => fireEvent.click(screen.getByRole('button', { name: `编辑${label}` }));
  const pick = (id: string) => { edit(); fireEvent.change(screen.getByRole('combobox', { name: `选择${label}片段` }), { target: { value: id } }); fireEvent.click(screen.getByRole('button', { name: '完成' })); };
  const fill = () => fireEvent.click(screen.getByRole('button', { name: roleId ? '填入角色 1' : '填入全局' }));
  const field = (state: typeof initial, negative = false) => roleId ? state.params.characters.find(role => role.id === roleId)![negative ? 'negativePrompt' : 'prompt'] : state[negative ? 'negative' : 'base'];
  const positivePreview = () => document.querySelector(`[data-content-roll-apply-row="${roleId ? `${roleId}:positive` : 'global:positive'}"]`)!;
  const before = field(initial), beforeNegative = field(initial, true);
  open();
  const participation = await screen.findByRole('checkbox', { name: `参与「${label}」的抽取` });
  pick('first');
  const preview = document.querySelector('[data-content-roll-apply-preview]')!;
  expect(positivePreview().textContent).toContain(`${before}, first positive`);
  expect(positivePreview().textContent?.match(new RegExp(before.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))).toHaveLength(1);
  expect(preview.textContent).not.toContain('→');
  fireEvent.click(participation);
  expect(document.querySelector(`[data-content-roll-row="purpose:${purpose}"]`)?.getAttribute('data-content-roll-on')).toBe('false');
  expect(document.querySelector('[data-content-roll-apply-preview]')).toBe(preview);
  expect(positivePreview().textContent).toContain(before);
  expect(positivePreview().textContent).not.toContain('first positive');
  fireEvent.click(participation);
  expect(document.querySelector('[data-content-roll-row]')).not.toBeNull();
  expect(positivePreview().textContent).toContain(`${before}, first positive`);
  fill();
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
  expect(field(changed.mock.calls[0][0])).toBe(`${before}, first positive`);
  expect(field(changed.mock.calls[0][0], true)).toBe(`${beforeNegative}, first negative`);
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  open();
  fireEvent.click(screen.getByRole('button', { name: '再抽未固定项' }));
  await waitFor(() => expect(document.querySelector('[data-content-roll-name]')?.textContent).toBe('second'));
  expect(positivePreview().textContent).toContain(`${before}, second positive`);
  fill();
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
  expect(field(changed.mock.calls[1][0])).toBe(`${before}, second positive`);
  fireEvent.click(screen.getAllByRole('button', { name: '撤销上次填入' }).at(-1)!);
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(3));
  expect(field(changed.mock.calls[2][0])).toBe(`${before}, first positive`);
  fill();
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(4));
  expect(field(changed.mock.calls[3][0])).toBe(`${before}, second positive`);
  fireEvent.click(screen.getByRole('button', { name: '手动补词' }));
  pick('first'); fill();
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(5));
  expect(field(changed.mock.calls[4][0])).toBe(`${before}, second positive, handwritten`);
  expect(field(changed.mock.calls[4][0], true)).toBe(`${beforeNegative}, first negative`);
  expect(screen.getAllByText('已保留手动修改的内容').length).toBeGreaterThan(0);
  expect(changed.mock.calls[4][0].params.characters[1]).toEqual(initial.params.characters[1]);
  if (roleId) expect(changed.mock.calls[4][0].base).toBe(initial.base);
  localStorage.clear();
});

it('条目读取状态：实验室取用继承context加载失败和重试，不把未知当空', () => {
  const retry = vi.fn(), save = vi.fn();
  const page = (chainsLoading = false, chainsError = '') => <PromptLibraryContext.Provider value={{ chains: [], chainsLoading, chainsError, onRetryChains: retry, save }}><PromptLibraryChooser value="" onText={vi.fn()} onClose={vi.fn()} /></PromptLibraryContext.Provider>;
  const view = render(page(true));
  expect(screen.getByText('加载中…')).toBeTruthy(); expect(screen.queryByText('没有匹配的条目')).toBeNull();
  view.rerender(page(false, '读取提示词库失败'));
  expect(screen.getByRole('alert').textContent).toContain('读取提示词库失败');
  fireEvent.click(screen.getByRole('button', { name: '重试' })); expect(retry).toHaveBeenCalledOnce();
  view.rerender(page()); expect(screen.getByText('没有匹配的条目')).toBeTruthy();
});

it('条目读取状态：实验室嵌套搭配沿用同一失败状态和重试，不显示未知0条', async () => {
  const retry = vi.fn();
  render(<PromptLibraryContext.Provider value={{ chains: [], chainsError: '读取提示词库失败', onRetryChains: retry, save: vi.fn() }}><PromptLibraryWorkspace state={{ params: LAB_DEFAULT_PARAMS, base: '', subject: '', negative: '', classified: true }} onChange={vi.fn()}><PromptLibraryRandomButton /></PromptLibraryWorkspace></PromptLibraryContext.Provider>);
  fireEvent.click(screen.getByRole('button', { name: '随机搭配' }));
  expect((await screen.findByRole('alert')).textContent).toContain('读取提示词库失败');
  expect(screen.queryAllByText('该库当前 0 条，该栏留空')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: '重试' })); expect(retry).toHaveBeenCalledOnce();
});

afterEach(cleanup);
it('手机等待编辑关闭确认时保留当前返回层，取消后仍可再次返回', async () => {
  const previousMatchMedia = window.matchMedia;
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  window.history.replaceState({}, '');
  const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
  const close = vi.fn(() => false);
  try {
    render(<LibraryDialog title="编辑" onClose={close}>合成草稿</LibraryDialog>);
    await waitFor(() => expect(window.history.state?.__naiMobileLayer).toContain('prompt-library'));
    const marker = window.history.state.__naiMobileLayer;
    act(() => { window.history.replaceState({}, ''); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); });
    expect(close).toHaveBeenCalledOnce();
    expect(window.history.state.__naiMobileLayer).toBe(marker);
    act(() => { window.history.replaceState({}, ''); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); });
    expect(close).toHaveBeenCalledTimes(2);
    expect(window.history.state.__naiMobileLayer).toBe(marker);
  } finally { cleanup(); await Promise.resolve(); back.mockRestore(); window.matchMedia = previousMatchMedia; window.history.replaceState({}, ''); }
});
it('分栏收录组合可填写多个文件夹并选择已有文件夹，且不再露出已废弃的原文选项', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  const chain = { id: 'existing', ...createCombinationData('组合', { scene: { kind: 'scene', text: 'rain', filled: true } }), tags: ['已有分类'] } as PromptChain;
  render(<PromptLibraryContext.Provider value={{ chains: [chain], categoryNames: ['预建分类'], save }}><PromptLibrarySaveDialog text="rain" initialParams={{ ...LAB_DEFAULT_PARAMS, characters: [], _promptSections: { scene: 'rain' } }} onClose={vi.fn()} /></PromptLibraryContext.Provider>);
  const saveKind = screen.getByRole('combobox', { name: '保存为' });
  expect(screen.queryByRole('option', { name: '原文' })).toBeNull();
  fireEvent.change(saveKind, { target: { value: 'combination' } });
  const tags = screen.getByRole('textbox', { name: '文件夹' });
  fireEvent.change(tags, { target: { value: ' 新分类， 新分类, ' } });
  fireEvent.click(screen.getByRole('button', { name: '选择已有标签' }));
  expect(screen.getByRole('button', { name: '#预建分类' })).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: '#已有分类' }));
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0].tags).toEqual(['新分类', '已有分类']);
  expect(save.mock.calls[0][0].params._rollContentSnapshot).toBeTruthy();
});
it('手机 StrictMode 新挂载使用面板不会被试挂载清理的返回事件关闭', async () => {
  const previousMatchMedia = window.matchMedia;
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() });
  window.history.replaceState({}, '');
  const back = vi.spyOn(window.history, 'back').mockImplementation(() => {
    setTimeout(() => window.dispatchEvent(new PopStateEvent('popstate', { state: {} })), 0);
  });
  const entry = { id: 'raw', ...prepareCollectedPrompt('snow', '雪夜') } as PromptChain;
  function Harness() {
    const [open, setOpen] = useState(true);
    return open ? <PromptLibraryUseDialog entry={entry} state={{ params: LAB_DEFAULT_PARAMS, base: '', subject: '', negative: '', classified: false }} onChange={vi.fn()} onApplied={vi.fn()} onClose={() => setOpen(false)} /> : null;
  }
  try {
    render(<React.StrictMode><Harness /></React.StrictMode>);
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(screen.queryByRole('dialog', { name: '使用提示词' })).not.toBeNull();
  } finally { back.mockImplementation(() => {}); cleanup(); back.mockRestore(); window.matchMedia = previousMatchMedia; window.history.replaceState({}, ''); }
});

it('手机冷挂载实验室从等待态换为使用面板时，不被旧层迟到返回关闭', async () => {
  const previousMatchMedia = window.matchMedia;
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() });
  window.history.replaceState({}, '');
  // 浏览器返回异步抵达：旧等待层清理后，新使用层已经完成挂载。
  const back = vi.spyOn(window.history, 'back').mockImplementation(() => {
    setTimeout(() => window.dispatchEvent(new PopStateEvent('popstate', { state: {} })), 0);
  });
  const entry = { id: 'raw', ...prepareCollectedPrompt('snow', '雪夜') } as PromptChain;
  function Harness() {
    const [open, setOpen] = useState(true), [ready, setReady] = useState(false);
    return <><button onClick={() => setReady(true)}>实验室就绪</button>{open && (ready
      ? <PromptLibraryUseDialog entry={entry} state={{ params: LAB_DEFAULT_PARAMS, base: '', subject: '', negative: '', classified: false }} onChange={vi.fn()} onApplied={vi.fn()} onClose={() => setOpen(false)} />
      : <LibraryDialog title="使用" historyLayer={false} onClose={() => setOpen(false)}>正在读取实验室草稿</LibraryDialog>)}</>;
  }
  try {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: '实验室就绪' }));
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(screen.queryByRole('dialog', { name: '使用提示词' })).not.toBeNull();
  } finally { back.mockImplementation(() => {}); cleanup(); back.mockRestore(); window.matchMedia = previousMatchMedia; window.history.replaceState({}, ''); }
});

it('隐藏的文生图工作区登记真实草稿且不重复登记，外部写入共享撤销', async () => {
  const before = { params: LAB_DEFAULT_PARAMS, base: 'draft artist', subject: 'draft scene', negative: 'draft negative', classified: true };
  let registered: WorkspaceAccess | null = null;
  const register = vi.fn((access: WorkspaceAccess | null) => { registered = access; });
  const activate = vi.fn();
  function Harness() {
    const [state, setState] = useState(before);
    const [, rerender] = useState(0);
    return <PromptLibraryContext.Provider value={{ chains: [], save: vi.fn(), registerWorkspace: register }}><PromptLibraryRequestEnabledContext.Provider value>
      <PromptLibraryWorkspace register active={false} state={{ ...state }} onExternalChange={activate} onChange={next => setState(next)}><button onClick={() => rerender(value => value + 1)}>重绘</button></PromptLibraryWorkspace>
    </PromptLibraryRequestEnabledContext.Provider></PromptLibraryContext.Provider>;
  }
  const { unmount } = render(<Harness />);
  expect(registered!.state).toMatchObject(before);
  const registrations = register.mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: '重绘' }));
  expect(register).toHaveBeenCalledTimes(registrations);
  await registered!.change({ ...before, base: 'new artist' });
  await waitFor(() => expect(registered!.canUndo).toBe(true));
  expect(activate).toHaveBeenCalledOnce();
  registered!.undo();
  await waitFor(() => expect(registered!.state.base).toBe('draft artist'));
  unmount();
  expect(register).toHaveBeenLastCalledWith(null);
});

it('普通编辑器与图片模式工作区不抢占实验室的文生图登记', () => {
  const register = vi.fn();
  const state = { params: LAB_DEFAULT_PARAMS, base: '', subject: '', negative: '', classified: false };
  render(<PromptLibraryContext.Provider value={{ chains: [], save: vi.fn(), registerWorkspace: register }}><PromptLibraryRequestEnabledContext.Provider value>
    <PromptLibraryWorkspace state={state} onChange={vi.fn()}><span>图片模式</span></PromptLibraryWorkspace>
  </PromptLibraryRequestEnabledContext.Provider><PromptLibraryWorkspace register state={state} onChange={vi.fn()}><span>普通编辑器</span></PromptLibraryWorkspace></PromptLibraryContext.Provider>);
  expect(register).not.toHaveBeenCalled();
});

it('纯文本收录复用可编辑的通用表单，保留字段用途', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  render(<PromptLibraryContext.Provider value={{ chains: [], save }}><PromptLibrarySaveDialog text="silver hair" field={{ kind: 'appearance' }} onClose={vi.fn()} /></PromptLibraryContext.Provider>);
  const input = await screen.findByRole('textbox', { name: '提示词原文' });
  expect(input.closest('.z-\\[2000\\]')).not.toBeNull();
  expect((input as HTMLTextAreaElement).value).toBe('silver hair');
  fireEvent.change(input, { target: { value: 'white hair' } });
  fireEvent.click(screen.getByRole('button', { name: '保存片段' }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0]).toMatchObject({ type: 'appearance', basePrompt: 'white hair' });
});

it('库内使用原文先确认，等待写入成功后才离开，并保留逐字内容', async () => {
  const entry = { id: 'raw', ...prepareCollectedPrompt('  {{snow}}\r\nnight  ', '雪夜') } as PromptChain;
  let finish!: () => void;
  const changed = vi.fn((_next: { base: string }) => new Promise<void>(resolve => { finish = resolve; }));
  const applied = vi.fn(), close = vi.fn();
  render(<PromptLibraryUseDialog entry={entry} state={{ params: LAB_DEFAULT_PARAMS, base: 'artist', subject: '', negative: 'lowres', classified: false }} onChange={changed} onApplied={applied} onClose={close} />);
  expect(screen.queryByRole('searchbox')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '替换' }));
  fireEvent.click(screen.getByRole('button', { name: '使用' }));
  expect(changed.mock.calls[0][0].base).toBe(entry.basePrompt);
  expect(applied).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  finish();
  await waitFor(() => expect(applied).toHaveBeenCalledOnce());
  expect(close).toHaveBeenCalledOnce();
});

it('库内使用失败留在确认面板，不进入实验室', async () => {
  const entry = { id: 'raw', ...prepareCollectedPrompt('snow', '雪夜') } as PromptChain;
  const applied = vi.fn(), close = vi.fn();
  render(<PromptLibraryUseDialog entry={entry} state={{ params: LAB_DEFAULT_PARAMS, base: '', subject: '', negative: '', classified: false }} onChange={vi.fn().mockRejectedValue(new Error('保存失败'))} onApplied={applied} onClose={close} />);
  fireEvent.click(screen.getByRole('button', { name: '使用' }));
  await screen.findByRole('alert');
  expect(applied).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: '使用' }).hasAttribute('disabled')).toBe(false);
});

it('在取用弹窗标题栏下沿显示当前可选条目数', async () => {
  const entry = { id: 'entry', type: 'appearance', name: '银发', basePrompt: 'silver hair', params: {}, tags: [] } as unknown as PromptChain;
  render(<PromptLibraryContext.Provider value={{ chains: [entry], save: vi.fn() }}>
    <PromptLibraryChooser value="" onText={vi.fn()} onClose={vi.fn()} />
  </PromptLibraryContext.Provider>);
  const caption = await screen.findByText(/共 1 条/);
  expect(caption.getAttribute('data-toolbar-count-caption')).toBe('true');
  expect(caption.closest('header')).not.toBeNull();
});

it('切换到其他页面时隐藏取用弹窗并释放 Escape，回来保留草稿', () => {
  const close = vi.fn();
  const view = (active: boolean) => <ImageActivityProvider active={active}><LibraryDialog title="取用提示词" onClose={close}><input aria-label="草稿" defaultValue="选择中的内容" /></LibraryDialog></ImageActivityProvider>;
  const { rerender } = render(view(true));
  expect(screen.getByRole('dialog')).toBeTruthy();
  const input = screen.getByRole('textbox') as HTMLInputElement;
  fireEvent.change(input, { target: { value: '修改中的内容' } });
  rerender(view(false));
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(close).not.toHaveBeenCalled();
  rerender(view(true));
  expect(screen.getByRole('textbox')).toBe(input);
  expect(input.value).toBe('修改中的内容');
});
it('从库页取用原文写入当前实验室，保留原文与生成参数，隐藏工作区不消费请求', async () => {
  const entry = { id: 'raw', ...prepareCollectedPrompt('  {{snow}}\r\nnight  ', '雪夜') } as PromptChain;
  const changed = vi.fn(), hidden = vi.fn();
  function Harness() {
    const [request, setRequest] = useState<PromptChain | null>(entry);
    const state = { params: { ...LAB_DEFAULT_PARAMS, seed: 37 }, base: 'artist', subject: '', negative: 'lowres', classified: false };
    return <PromptLibraryContext.Provider value={{ chains: [entry], save: vi.fn(), requestedEntry: request, clearRequest: () => setRequest(null) }}>
      <PromptLibraryRequestEnabledContext.Provider value={false}><PromptLibraryWorkspace state={state} onChange={hidden}><span>隐藏</span></PromptLibraryWorkspace></PromptLibraryRequestEnabledContext.Provider>
      <PromptLibraryRequestEnabledContext.Provider value><PromptLibraryWorkspace state={state} onChange={changed}><span>当前</span></PromptLibraryWorkspace></PromptLibraryRequestEnabledContext.Provider>
    </PromptLibraryContext.Provider>;
  }
  render(<Harness />);
  await screen.findByRole('dialog', { name: '使用提示词' });
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: '使用' }));
  expect(changed).toHaveBeenCalledOnce(); expect(changed.mock.calls[0][0].base).toBe('artist,   {{snow}}\r\nnight  ');
  expect(changed.mock.calls[0][0].params.seed).toBe(37); expect(hidden).not.toHaveBeenCalled();
});

it('角色入口取用组合仅写指定角色，包含负面与可撤销快照', async () => {
  const entry = { id: 'combo', ...createCombinationData('白裙', { wardrobe: { kind: 'wardrobe', text: 'white dress', negative: 'red dress', filled: true }, scene: { kind: 'scene', text: 'rain', filled: true } }) } as PromptChain;
  const changed = vi.fn();
  const before = { params: { ...LAB_DEFAULT_PARAMS, characters: [{ id: 'one', prompt: 'one', x: 0.2, y: 0.5 }, { id: 'two', prompt: 'two', x: 0.8, y: 0.5 }] }, base: 'artist', subject: 'sunny', negative: '', classified: true };
  function Harness() { const [state, setState] = useState(before); return <PromptLibraryContext.Provider value={{ chains: [entry], save: vi.fn() }}><PromptLibraryWorkspace state={state} onChange={next => { changed(next); setState(next as typeof before); }}><PromptLibraryChooser initialEntry={entry} value="two" field={{ roleId: 'two' }} onText={vi.fn()} onClose={vi.fn()} /></PromptLibraryWorkspace></PromptLibraryContext.Provider>; }
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: '使用' }));
  expect(changed.mock.calls[0][0].params.characters[0]).toEqual(before.params.characters[0]);
  expect(changed.mock.calls[0][0].params.characters[1].sections.wardrobe).toBe('white dress');
  expect(changed.mock.calls[0][0].params.characters[1].sectionNegatives.wardrobe).toBe('red dress');
  expect(changed.mock.calls[0][0].subject).toBe('sunny');
  fireEvent.click(await screen.findByRole('button', { name: '撤销上次填入' }));
  await waitFor(() => expect(changed).toHaveBeenLastCalledWith(before));
});

it('真实目录读取失败保留重试并禁用写入，不按旧分类保存', async () => {
  const save = vi.fn(), reloadDirectories = vi.fn().mockResolvedValue(undefined);
  render(<PromptLibraryContext.Provider value={{ chains: [], save, directoriesError: '目录读取失败', reloadDirectories }}><PromptLibrarySaveDialog text="silver sword" initialParams={LAB_DEFAULT_PARAMS} onClose={vi.fn()} /></PromptLibraryContext.Provider>);
  expect(screen.getByRole('alert').textContent).toContain('目录读取失败');
  expect((screen.getByRole('button', { name: '保存' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(reloadDirectories).toHaveBeenCalledOnce(); expect(save).not.toHaveBeenCalled();
});

it('组合收录分类候选显示完整路径而保存真实文件夹名', async () => {
  const save = vi.fn().mockResolvedValue(undefined), categoryTree = { revision: 1, nodes: [{ id: '父类', name: '父类', parentId: null }, { id: '子类', name: '子类', parentId: '父类' }] };
  render(<PromptLibraryContext.Provider value={{ chains: [], categoryTree, save }}><PromptLibrarySaveDialog text="night" initialParams={{ ...LAB_DEFAULT_PARAMS, characters: [], _promptSections: { scene: 'night' } }} onClose={vi.fn()} /></PromptLibraryContext.Provider>);
  fireEvent.change(screen.getByRole('combobox', { name: '保存为' }), { target: { value: 'combination' } }); fireEvent.click(screen.getByRole('button', { name: '选择已有标签' }));
  fireEvent.click(screen.getByRole('button', { name: '#父类 / 子类' })); expect((screen.getByRole('textbox', { name: '文件夹' }) as HTMLInputElement).value).toBe('子类');
  fireEvent.click(screen.getByRole('button', { name: '保存' })); await waitFor(() => expect(save).toHaveBeenCalledOnce()); expect(save.mock.calls[0][0].tags).toEqual(['子类']);
});

it('从分栏收录片段自动预选对应默认文件夹，负面框收录保存为负面片段而非原文', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  const directories = {
    revision: 1,
    nodes: [
      { id: 'person-wardrobe', parentId: null, name: '服饰', target: 'character' as const },
      { id: 'environment-scene', parentId: null, name: '场景', target: 'global' as const },
    ],
  };
  const view = render(
    <PromptLibraryContext.Provider value={{ chains: [], directories, save }}>
      <PromptLibrarySaveDialog text="gothic dress" field={{ purposeId: 'clothing' }} initialParams={LAB_DEFAULT_PARAMS} onClose={vi.fn()} />
    </PromptLibraryContext.Provider>,
  );
  expect(screen.queryByRole('option', { name: '原文' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][0].params).toMatchObject({
    _collectedCategory: 'general',
    _promptLibraryDirectoryIds: ['person-wardrobe'],
    _promptLibraryPurposes: [],
  });

  view.unmount();
  render(
    <PromptLibraryContext.Provider value={{ chains: [], directories, save }}>
      <PromptLibrarySaveDialog text="moonlit fog" field={{ purposeId: 'atmosphere' }} initialParams={LAB_DEFAULT_PARAMS} onClose={vi.fn()} />
    </PromptLibraryContext.Provider>,
  );
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls[1][0].params).toMatchObject({
    _collectedCategory: 'general',
    _promptLibraryDirectoryIds: ['environment-scene'],
    _promptLibraryPurposes: ['atmosphere'],
  });

  cleanup();
  render(
    <PromptLibraryContext.Provider value={{ chains: [], directories, save }}>
      <PromptLibrarySaveDialog text="bad anatomy" field={{ negative: true }} initialParams={LAB_DEFAULT_PARAMS} onClose={vi.fn()} />
    </PromptLibraryContext.Provider>,
  );
  expect(screen.queryByRole('combobox', { name: '保存为' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(3));
  expect(save.mock.calls[2][0].params).toMatchObject({
    _collectedCategory: 'general',
    _promptLibraryPolarity: 'negative',
  });
});


it('混合片段整段取用保留正负词，不写入任何纯用途栏位', async () => {
  const entry = { id: 'mixed', type: 'preset', name: '混合片段', basePrompt: '1.3::dress, smiling::', negativePrompt: 'hat', params: { _collectedCategory: 'general', _promptLibraryPurposes: ['clothing', 'expression'] } } as unknown as PromptChain;
  const changed = vi.fn(), close = vi.fn();
  render(<PromptLibraryContext.Provider value={{ chains: [entry], save: vi.fn() }}>
    <PromptLibraryUseDialog entry={entry} state={{ params: { ...LAB_DEFAULT_PARAMS }, base: 'artist:test', subject: '', negative: 'lowres', classified: true }} onChange={changed} onApplied={vi.fn()} onClose={close} />
  </PromptLibraryContext.Provider>);
  fireEvent.click(screen.getByRole('button', { name: '使用' }));
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(changed.mock.calls[0][0]).toMatchObject({ base: 'artist:test, 1.3::dress, smiling::', negative: 'lowres, hat', params: { _promptSections: {} } });
});

it('组合收录保存全局与所选角色同用途的两份正文和负面', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  const params = { ...LAB_DEFAULT_PARAMS, _promptSections: { 'purpose:clothing': 'global cape', sectionNegatives: { 'purpose:clothing': 'global negative' } }, characters: [
    { id: 'one', prompt: 'keep', x: 0.5, y: 0.5, sections: { 'purpose:clothing': 'first dress' } },
    { id: 'two', prompt: '', x: 0.5, y: 0.5, sections: { 'purpose:clothing': 'selected dress' }, sectionNegatives: { 'purpose:clothing': 'selected negative' } },
  ] };
  render(<PromptLibraryContext.Provider value={{ chains: [], save }}><PromptLibrarySaveDialog text="global cape" initialParams={params} field={{ roleId: 'two' }} onClose={vi.fn()} /></PromptLibraryContext.Provider>);
  fireEvent.change(screen.getByRole('combobox', { name: '保存为' }), { target: { value: 'combination' } });
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  const items = save.mock.calls[0][0].params._rollContentSnapshot.items;
  expect(items).toEqual([
    expect.objectContaining({ itemId: 'global:purpose:clothing', unitId: 'purpose:clothing', scope: 'global', text: 'global cape', negative: 'global negative' }),
    expect.objectContaining({ itemId: 'character:purpose:clothing', unitId: 'purpose:clothing', scope: 'character', text: 'selected dress', negative: 'selected negative' }),
  ]);
  expect(JSON.stringify(items)).not.toContain('first dress');
});

it('锁定只选组合时隐藏片段页签，按目标范围筛选普通组合与自定义角色，写回不串栏', () => {
  const charCombo = {
    id: 'char-combo',
    ...createCombinationData('女仆穿搭套', {
      'character:purpose:clothing': { kind: 'purpose:clothing', scope: 'character', filled: true, text: 'maid outfit' },
      'global:purpose:place': { kind: 'purpose:place', scope: 'global', filled: true, text: 'coffee shop' },
    }),
  } as PromptChain;
  const globalOnlyCombo = {
    id: 'scene-combo',
    ...createCombinationData('夜景纯场景', {
      'global:purpose:place': { kind: 'purpose:place', scope: 'global', filled: true, text: 'night street' },
    }),
  } as PromptChain;
  const customChar = {
    id: 'custom-saber',
    type: 'character',
    userId: 'owner',
    name: '女仆Saber',
    description: '',
    tags: [],
    basePrompt: 'blonde hair',
    negativePrompt: '',
    modules: [],
    variableValues: { subject: '' },
    params: {
      ...LAB_DEFAULT_PARAMS,
      characters: [{ id: 's1', enabled: true, prompt: '', x: 0.5, y: 0.5, sections: { 'purpose:appearance': 'blonde hair', 'purpose:clothing': 'maid dress' } }],
    },
    createdAt: 1,
    updatedAt: 1,
  } as PromptChain;
  const fragment = { ...promptEntry, id: 'single-dress', basePrompt: 'red dress', params: { ...LAB_DEFAULT_PARAMS, _collectedCategory: 'general', _promptLibraryPurposes: ['clothing'] } } as PromptChain;
  const changed = vi.fn();
  const state = { params: { ...LAB_DEFAULT_PARAMS, characters: [{ id: 'target', prompt: '', x: 0.5, y: 0.5 }] }, base: 'artist', subject: 'keep scene', negative: '', classified: false, sectioned: true };

  const view = render(
    <PromptLibraryContext.Provider value={{ chains: [charCombo, globalOnlyCombo, customChar, fragment], save: vi.fn() }}>
      <PromptLibraryWorkspace state={state} onChange={changed}>
        <PromptLibraryChooser value="" field={{ roleId: 'target', lockedSection: 'saved', targetScope: 'character' }} onText={vi.fn()} onClose={vi.fn()} />
      </PromptLibraryWorkspace>
    </PromptLibraryContext.Provider>,
  );
  expect(screen.queryByRole('tab', { name: '片段' })).toBeNull();
  expect(screen.getByRole('option', { name: '全部文件夹' })).toBeTruthy();
  expect(screen.getByText('女仆穿搭套')).toBeTruthy();
  expect(screen.queryByText('女仆Saber')).toBeNull();
  expect(screen.queryByText('夜景纯场景')).toBeNull();
  expect(screen.queryByText('合成片段')).toBeNull();

  fireEvent.click(screen.getByText('女仆穿搭套'));
  fireEvent.click(screen.getByRole('button', { name: '使用' }));
  expect(changed.mock.calls[0][0].params.characters[0].sections).toMatchObject({ 'purpose:clothing': 'maid outfit' });
  expect(changed.mock.calls[0][0].params._promptSections?.['purpose:place']).toBeUndefined();

  view.unmount();
  render(
    <PromptLibraryContext.Provider value={{ chains: [charCombo, globalOnlyCombo, customChar, fragment], save: vi.fn() }}>
      <PromptLibraryWorkspace state={state} onChange={changed}>
        <PromptLibraryChooser value="" field={{ lockedSection: 'saved', targetScope: 'global' }} onText={vi.fn()} onClose={vi.fn()} />
      </PromptLibraryWorkspace>
    </PromptLibraryContext.Provider>,
  );
  expect(screen.queryByRole('tab', { name: '片段' })).toBeNull();
  expect(screen.getByText('夜景纯场景')).toBeTruthy();
  expect(screen.getByText('女仆穿搭套')).toBeTruthy();
  expect(screen.queryByText('女仆Saber')).toBeNull();

  cleanup();
  render(
    <PromptLibraryContext.Provider value={{ chains: [charCombo, globalOnlyCombo, customChar, fragment], save: vi.fn() }}>
      <PromptLibraryWorkspace state={state} onChange={changed}>
        <PromptLibraryChooser value="" field={{ purposeId: 'clothing', lockedSection: 'items' }} onText={vi.fn()} onClose={vi.fn()} />
      </PromptLibraryWorkspace>
    </PromptLibraryContext.Provider>,
  );
  expect(screen.queryByRole('tab', { name: '组合' })).toBeNull();
  expect(screen.getByText('合成片段')).toBeTruthy();
  expect(screen.queryByText('女仆穿搭套')).toBeNull();
});

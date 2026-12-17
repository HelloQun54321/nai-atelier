// @vitest-environment jsdom
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChainEditorCharacters, type ChainEditorCharactersProps } from '../../../components/chain/ChainEditorCharacters';
import { DEFAULT_LAB_PAGE_LAYOUTS } from '../../../services/appearancePreferences';
import type { NAIParams, PromptChain } from '../../../types';
import * as PromptLibraryAccess from '../../../components/PromptLibraryAccess';
import { PromptLibraryContext } from '../../../components/PromptLibraryAccess';

const initial: NAIParams = { width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral', characters: [
  { id: 'a', prompt: 'blue hair', negativePrompt: 'red hair', x: 0.223, y: 0.887 },
  { id: 'b', prompt: 'red hair', negativePrompt: 'blue hair', x: 0.7, y: 0.3 },
] };
const mark = vi.fn();
type LibraryProps = Pick<ChainEditorCharactersProps, 'allChains' | 'chainsLoading' | 'chainsError' | 'onRetryChains' | 'showCharacterReference' | 'canSaveCharacter' | 'onSaveCharacter' | 'notify'>;
const Harness = ({ freeform = false, canEdit = true, model, initialParams = initial, onContentRollForRole, library = {}, tagAssistEnabled = false, bare = false }: { freeform?: boolean; canEdit?: boolean; model?: string; initialParams?: NAIParams; onContentRollForRole?: (index: number) => void; library?: LibraryProps; tagAssistEnabled?: boolean; bare?: boolean }) => {
  const [params, setParams] = useState(initialParams);
  return <PromptLibraryContext.Provider value={{ chains: library.allChains ?? [], chainsLoading: library.chainsLoading, chainsError: library.chainsError, onRetryChains: library.onRetryChains, save: vi.fn() }}>
    <ChainEditorCharacters params={{ ...params, model }} setParams={setParams} characters={params.characters || []}
      canEdit={canEdit} onContentRollForRole={onContentRollForRole} tagAssistEnabled={tagAssistEnabled} characterPresetSources={{}} markPresetSectionModified={vi.fn()} markChange={mark}
      addCharacter={vi.fn()} removeCharacter={index => setParams(current => ({ ...current, characters: current.characters?.filter((_, i) => i !== index) }))}
      updateCharacter={(index, patch, useCoords) => { setParams(current => ({ ...current, ...(useCoords === undefined ? {} : { useCoords }), characters: current.characters?.map((character, i) => i === index ? { ...character, ...patch } : character) })); mark(); }}
      activeLabLayout={DEFAULT_LAB_PAGE_LAYOUTS['text-to-image']} mobileEditorTab="character" freeformPosition={freeform} bare={bare} {...library} />
    <output data-testid="draft">{JSON.stringify(params)}</output>
  </PromptLibraryContext.Provider>;
};
const draft = (): NAIParams => JSON.parse(screen.getByTestId('draft').textContent!);
const selectCharacter = (name: string | RegExp) => {
  const button = screen.getAllByRole('button', { name }).find(node => node.hasAttribute('aria-pressed'));
  if (!button) throw new Error(`missing character switch ${String(name)}`);
  fireEvent.click(button);
};
const openLibrary = () => {
  fireEvent.click(screen.getByRole('button', { name: '从角色库取用' }));
};
const getCharacterBoxes = () => Array.from(document.querySelectorAll('.lab-character textarea')) as HTMLTextAreaElement[];
const positiveBox = () => getCharacterBoxes()[0];
const negativeBox = () => {
  const boxes = getCharacterBoxes();
  if (boxes.length < 2) throw new Error('negative prompt box is collapsed');
  return boxes[1];
};

beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn((media: string) => ({ matches: false, media, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); mark.mockClear(); });

describe('共用角色编辑器', () => {
  it('无角色时只留添加主操作，单角色隐藏切换条，2 个以上展开角色切换网格与构图组', () => {
    const empty = render(<Harness initialParams={{ ...initial, characters: [] }} />);
    expect(screen.getByRole('button', { name: '添加角色' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: '构图模式' })).toBeNull();
    expect(screen.queryByRole('group', { name: '角色切换' })).toBeNull();
    expect(screen.getByText('暂无角色')).toBeTruthy();
    empty.unmount();

    const single = render(<Harness initialParams={{ ...initial, characters: [initial.characters![0]] }} />);
    expect(screen.getByRole('group', { name: '构图模式' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: '角色切换' })).toBeNull();
    single.unmount();

    render(<Harness />);
    expect(screen.getByRole('group', { name: '构图模式' })).toBeTruthy();
    expect(screen.getByRole('group', { name: '角色切换' })).toBeTruthy();
  });

  it('支持手动定位切换与直接删除至 0 个角色，bare 模式不显示多余外层折叠栏', () => {
    render(<Harness bare initialParams={{ ...initial, characters: [initial.characters![0]] }} />);
    expect(screen.queryByText('角色专属提示词')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '手动定位' }));
    expect(draft().useCoords).toBe(true);
    expect(screen.getByRole('group', { name: '角色定位画布' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '删除角色' }));
    expect(draft().characters).toEqual([]);
    expect(screen.getByText('暂无角色')).toBeTruthy();
  });

  it('只有完整角色正负大块，旧用途与目录原文编译显示但打开不改写数据', () => {
    const role = { ...initial.characters![0], prompt: '1.3::blue hair::',
      sections: { wardrobe: 'blue dress', 'purpose:lighting': 'rim light', 'directory:old': 'tree' },
      sectionNegatives: { wardrobe: 'coat', 'purpose:lighting': 'dark', 'directory:old': 'bare' },
      sectionMeta: { 'directory:old': { directoryPath: ['旧目录', '原位置'], entryName: '旧条目' } } };
    const params = { ...initial, characters: [role, initial.characters![1]] };
    render(<Harness initialParams={params} />);
    expect(screen.getByText('角色专属提示词')).toBeTruthy();
    expect(screen.getByRole('button', { name: '添加角色' })).toBeTruthy();
    expect(screen.getByRole('group', { name: '构图模式' }).contains(screen.getByRole('button', { name: '自动构图' }))).toBe(true);
    expect(screen.getByRole('group', { name: '构图模式' }).contains(screen.getByRole('button', { name: '手动定位' }))).toBe(true);
    expect(screen.getByRole('button', { name: '角色定位' })).toBeTruthy();
    expect(screen.getByRole('group', { name: '角色切换' })).toBeTruthy();
    const positive = positiveBox();
    const negative = negativeBox();
    expect(positive.value).toBe('blue dress, rim light, tree, 1.3::blue hair::');
    expect(negative.value).toBe('coat, dark, bare, red hair');
    expect(positive.compareDocumentPosition(negative) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector('[data-prompt-purpose-group], [data-character-summary]')).toBeNull();
    expect(document.querySelectorAll('textarea')).toHaveLength(2);
    expect(draft()).toEqual(params); expect(mark).not.toHaveBeenCalled();
    fireEvent.change(positive, { target: { value: 'changed whole role' } });
    expect(draft().characters?.[0]).toMatchObject({ id: 'a', prompt: 'changed whole role', negativePrompt: 'coat, dark, bare, red hair', x: role.x, y: role.y });
    expect(draft().characters?.[0].sections).toBeUndefined();
    expect(draft().characters?.[0].sectionNegatives).toBeUndefined();
    expect(draft().characters?.[1]).toEqual(initial.characters![1]);
    selectCharacter(/角色 2/);
    expect(positiveBox().value).toBe('red hair');
  });

  it('角色骰子始终使用人物四类用途和稳定ID，Alt+方向键重排后整段编辑仍对应原角色', () => {
    const random = vi.spyOn(PromptLibraryAccess, 'PromptLibraryRandomButton').mockImplementation(({ roleId }) => <button type="button" aria-label={`random-${roleId}`} />);
    render(<Harness library={{ showCharacterReference: true }} />);
    const purposes = ['appearance', 'clothing', 'pose', 'expression'];
    expect(document.querySelector('[aria-label="random-a"]')).toBeNull();
    openLibrary();
    expect(random.mock.calls.some(([props]) => props.roleId === 'a' && JSON.stringify(props.purposes) === JSON.stringify(purposes))).toBe(true);
    expect(document.querySelector('[aria-label="random-a"]')?.closest('[role="dialog"]')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog', { name: '从角色库取用' })).getByRole('button', { name: '关闭' }));
    const switch2 = screen.getAllByRole('button', { name: /角色 2/ }).find(node => node.hasAttribute('aria-pressed'))!;
    fireEvent.click(switch2);
    openLibrary();
    expect(random.mock.calls.some(([props]) => props.roleId === 'b' && JSON.stringify(props.purposes) === JSON.stringify(purposes))).toBe(true);
    fireEvent.click(within(screen.getByRole('dialog', { name: '从角色库取用' })).getByRole('button', { name: '关闭' }));
    fireEvent.keyDown(switch2, { key: 'ArrowLeft', altKey: true });
    // 重排后原角色 a 仍保留固化默认名「角色 1」（现位于第 2 槽）
    selectCharacter(/角色 1/);
    fireEvent.change(positiveBox(), { target: { value: 'edited role a' } });
    fireEvent.click(screen.getByRole('switch', { name: '启用角色 2' }));
    expect(draft().characters).toEqual([
      { ...initial.characters![1], name: '角色 2' },
      { ...initial.characters![0], name: '角色 1', prompt: 'edited role a', enabled: false },
    ]);
  });

  it('角色卡头部直接提供取用、收录到角色库与删除，不再有上下箭头与更多菜单', () => {
    render(<Harness library={{ showCharacterReference: true, canSaveCharacter: true, onSaveCharacter: vi.fn() }} />);
    const tools = document.querySelector('.character-tools') as HTMLElement;
    expect(within(tools).getByRole('button', { name: '从角色库取用' })).toBeTruthy();
    expect(within(tools).getByRole('button', { name: '收录到角色库' })).toBeTruthy();
    expect(within(tools).getByRole('button', { name: '删除角色' })).toBeTruthy();
    expect(within(tools).queryByRole('button', { name: /上移|下移/ })).toBeNull();
    expect(screen.queryByRole('button', { name: '角色 1 的更多操作' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: '更多' })).toBeNull();
  });

  it('页头横排切换角色，一次只显示当前角色，空白负面默认收起可就地展开', () => {
    render(<Harness initialParams={{ ...initial, characters: [{ id: 'a', prompt: 'blue hair', x: 0.2, y: 0.8 }, initial.characters![1]] }} />);
    expect(screen.queryByRole('textbox', { name: 'Prompt' })).toBeNull();
    expect(getCharacterBoxes()).toHaveLength(1);
    const negToggle = screen.getByRole('button', { name: '角色负面提示词（选填）' });
    expect(negToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(negToggle);
    expect(negToggle.getAttribute('aria-expanded')).toBe('true');
    expect(getCharacterBoxes()).toHaveLength(2);
    const first = screen.getAllByRole('button', { name: /角色 1/ }).find(node => node.hasAttribute('aria-pressed'))!;
    const second = screen.getAllByRole('button', { name: /角色 2/ }).find(node => node.hasAttribute('aria-pressed'))!;
    expect(first.getAttribute('aria-pressed')).toBe('true');
    expect(second.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('switch', { name: '启用角色 1' })).toBeTruthy();
    expect(screen.queryByRole('switch', { name: '启用角色 2' })).toBeNull();
    fireEvent.click(second);
    expect(screen.getByRole('switch', { name: '启用角色 2' })).toBeTruthy();
    expect(screen.queryByRole('switch', { name: '启用角色 1' })).toBeNull();
  });

  it('角色卡从角色库取用直接列出自定义角色，一键填入名称与正负提示词，Esc 关闭；组合入口另开提示词组合', () => {
    const customCharacter: PromptChain = {
      id: 'char-alice',
      userId: 'owner',
      type: 'character',
      name: '爱丽丝',
      description: '金发少女',
      tags: ['原创'],
      basePrompt: 'blonde hair, blue dress',
      negativePrompt: 'lowres, bad hands',
      modules: [],
      params: { ...initial, characters: [] },
      variableValues: { subject: 'holding tea cup' },
      createdAt: 1,
      updatedAt: 1,
    };
    const styleChain: PromptChain = {
      ...customCharacter,
      id: 'style-1',
      type: 'style',
      name: '油画风格',
      basePrompt: 'oil painting',
    };
    render(<Harness library={{ showCharacterReference: true, allChains: [customCharacter, styleChain] }} />);
    openLibrary();
    const dialog = screen.getByRole('dialog', { name: '从角色库取用' });
    expect(within(dialog).getByRole('button', { name: /爱丽丝/ })).toBeTruthy();
    expect(within(dialog).queryByText('油画风格')).toBeNull();
    fireEvent.change(within(dialog).getByRole('searchbox', { name: '搜索角色库角色' }), { target: { value: '金发' } });
    expect(within(dialog).getByRole('button', { name: /爱丽丝/ })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: /爱丽丝/ }));
    expect(screen.queryByRole('dialog', { name: '从角色库取用' })).toBeNull();
    expect(draft().characters?.[0]).toMatchObject({
      id: 'a',
      name: '爱丽丝',
      prompt: 'blonde hair, blue dress, holding tea cup',
      negativePrompt: 'lowres, bad hands',
      x: 0.223,
      y: 0.887,
    });
    expect(draft().characters?.[1]).toEqual(initial.characters![1]);

    openLibrary();
    expect(screen.getByRole('dialog', { name: '从角色库取用' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '从角色库取用' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '用组合填充角色' }));
    expect(within(screen.getByRole('dialog', { name: '使用提示词' })).getByText('角色组合')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '使用提示词' })).toBeNull();
  });

  it('无角色时整段模式也支持直接从角色库取用并创建角色槽', () => {
    const customCharacter: PromptChain = {
      id: 'char-miku',
      userId: 'owner',
      type: 'character',
      name: '初音',
      description: '',
      tags: [],
      basePrompt: 'twintails, aqua hair',
      negativePrompt: 'short hair',
      modules: [],
      params: { ...initial, characters: [] },
      variableValues: { subject: '' },
      createdAt: 1,
      updatedAt: 1,
    };
    render(<Harness initialParams={{ ...initial, characters: [] }} library={{ showCharacterReference: true, allChains: [customCharacter] }} />);
    fireEvent.click(screen.getByRole('button', { name: '从角色库取用' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: '从角色库取用' })).getByRole('button', { name: /初音/ }));
    expect(draft().characters).toHaveLength(1);
    expect(draft().characters?.[0]).toMatchObject({
      name: '初音',
      prompt: 'twintails, aqua hair',
      negativePrompt: 'short hair',
    });
  });

  it('完整角色原文框默认可跟随内容且无高度把手，动态目录正负词合并显示', () => {
    const role = { ...initial.characters![0], sections: { 'directory:dress': 'dress' }, sectionNegatives: { 'directory:dress': 'coat' }, sectionMeta: { 'directory:dress': { directoryName: '服装' } } };
    render(<Harness initialParams={{ ...initial, characters: [role] }} />);
    const fields = Array.from(document.querySelectorAll('textarea'));
    expect(fields).toHaveLength(2);
    expect(positiveBox().value).toBe('dress, blue hair');
    expect(negativeBox().value).toBe('coat, red hair');
    expect(screen.queryByRole('button', { name: '调整输入框高度' })).toBeNull();
    expect(mark).not.toHaveBeenCalled();
  });

  it('动态目录正负词整段编辑清栏后不重复编译，其他角色仍保持不变', () => {
    const role = { ...initial.characters![0], sections: { 'directory:dress': '1.2::white dress, ribbon::' }, sectionNegatives: { 'directory:dress': 'coat' },
      sectionMeta: { 'directory:dress': { directoryName: '服装', directoryPath: ['人物', '服装'], entryName: '白裙' } } };
    render(<Harness initialParams={{ ...initial, characters: [role, initial.characters![1]] }} />);
    const positive = positiveBox();
    const negative = negativeBox();
    expect(positive.value).toBe('1.2::white dress, ribbon::, blue hair'); expect(negative.value).toBe('coat, red hair');
    fireEvent.change(positive, { target: { value: '1.2::blue dress, ribbon::' } });
    fireEvent.change(negative, { target: { value: 'red dress' } });
    expect(draft().characters?.[0]).toMatchObject({ prompt: '1.2::blue dress, ribbon::', negativePrompt: 'red dress' });
    expect(draft().characters?.[0].sections).toBeUndefined();
    expect(draft().characters?.[0].sectionNegatives).toBeUndefined();
    expect(draft().characters?.[1]).toEqual(initial.characters![1]);
    expect(document.querySelector('[data-character-summary]')).toBeNull();
  });

  it('整段角色完整展示动态分栏，编辑负面后清分类且正文不重复', () => {
    render(<Harness initialParams={{ ...initial, characters: [{ ...initial.characters![0], sections: { 'directory:custom': '1.2::dress, bow::' }, sectionNegatives: { 'directory:custom': 'coat' } }] }} />);
    const positive = positiveBox();
    const negative = negativeBox();
    expect(positive.value).toBe('1.2::dress, bow::, blue hair'); expect(negative.value).toBe('coat, red hair');
    fireEvent.change(negative, { target: { value: 'red dress' } });
    expect(positive.value).toBe('1.2::dress, bow::, blue hair');
    expect(draft().characters?.[0]).toMatchObject({ prompt: '1.2::dress, bow::, blue hair', negativePrompt: 'red dress' });
    expect(draft().characters?.[0].sections).toBeUndefined(); expect(draft().characters?.[0].sectionNegatives).toBeUndefined();
  });

  it('Medium 合并后的动态角色负面禁用且完整保留原正负词', () => {
    render(<Harness model="nai-diffusion-5-full-medium" initialParams={{ ...initial, characters: [{ ...initial.characters![0], sections: { 'directory:custom': 'dress' }, sectionNegatives: { 'directory:custom': 'coat' }, sectionMeta: { 'directory:custom': { directoryName: '服装快照' } } }] }} />);
    expect(positiveBox().disabled).toBe(false);
    const negative = negativeBox();
    expect(negative.disabled).toBe(true); expect(negative.value).toBe('coat, red hair');
  });

  it('取用弹层里的随机搭配跟当前角色走，只读时取用入口不可用', () => {
    const random = vi.spyOn(PromptLibraryAccess, 'PromptLibraryRandomButton').mockImplementation(({ roleId, disabled }) => <button type="button" aria-label={`random-${roleId}`} disabled={disabled} />);
    const onContentRollForRole = vi.fn();
    render(<Harness onContentRollForRole={onContentRollForRole} library={{ showCharacterReference: true }} />);
    openLibrary();
    expect(within(screen.getByRole('dialog', { name: '从角色库取用' })).getByRole('button', { name: 'random-a' })).toBeTruthy();
    cleanup();
    render(<Harness canEdit={false} library={{ showCharacterReference: true }} />);
    expect((screen.getByRole('button', { name: '从角色库取用' }) as HTMLButtonElement).disabled).toBe(true);
    expect(random).toHaveBeenCalled();
  });

  it('整段显示完整角色正负词，编辑后分类词不重复参与请求，坐标与其他角色保留', () => {
    render(<Harness initialParams={{ ...initial, characters: [{ ...initial.characters![0], prompt: 'smile', sections: { wardrobe: 'blue dress' }, sectionNegatives: { wardrobe: 'red dress' } }, initial.characters![1]] }} />);
    const positive = positiveBox();
    expect(positive.value).toBe('blue dress, smile');
    expect(negativeBox().value).toBe('red dress, red hair');
    expect(screen.queryByText('分栏内容')).toBeNull();
    fireEvent.change(positive, { target: { value: 'green dress, smile' } });
    expect(draft().characters?.[0]).toMatchObject({ prompt: 'green dress, smile', negativePrompt: 'red dress, red hair', x: 0.223, y: 0.887 });
    expect(draft().characters?.[0].sections).toBeUndefined();
    expect(draft().characters?.[1]).toEqual(initial.characters![1]);
  });

  it('定位展开区提供当前角色 X／Y，改数字挪点并只改对应角色', () => {
    render(<Harness freeform />);
    expect(screen.queryByRole('spinbutton', { name: '角色 1 水平位置' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '手动定位' }));
    expect(screen.getByRole('group', { name: '角色 1 坐标' })).toBeTruthy();
    const x = screen.getByRole('spinbutton', { name: '角色 1 水平位置' });
    fireEvent.change(x, { target: { value: '0.42' } }); fireEvent.blur(x);
    expect(draft().useCoords).toBe(true);
    expect(draft().characters?.[0]).toEqual({ ...initial.characters![0], x: 0.42 });
    expect(draft().characters?.[1]).toEqual(initial.characters![1]);
  });

  it('角色正词与负词仅精简为反推·复制·清空尾组，两者分别撤销且保留其他角色', () => {
    render(<Harness library={{ notify: vi.fn() }} />);
    const positive = positiveBox();
    const negative = negativeBox();
    const positiveHeader = screen.getByText('角色提示词').parentElement as HTMLElement;
    const clearPositive = within(positiveHeader).getByRole('button', { name: '清空当前提示词' });
    expect(within(positiveHeader).getByRole('button', { name: '从图片反推 Tag 到这一栏' })).toBeTruthy();
    expect(within(positiveHeader).getByRole('button', { name: '复制角色提示词' })).toBeTruthy();
    expect(within(positiveHeader).queryByRole('button', { name: /整理提示词|校对 Tag|使用提示词|收录提示词/ })).toBeNull();
    expect(screen.getByRole('switch', { name: '启用角色 1' }).closest('.character-card-header')!.contains(clearPositive)).toBe(false);
    fireEvent.click(clearPositive);
    expect(draft().characters?.[0]).toMatchObject({ id: 'a', prompt: '', negativePrompt: 'red hair', x: 0.223, y: 0.887 });
    expect(draft().characters?.[1]).toEqual(initial.characters![1]); expect(document.activeElement).toBe(positive);
    fireEvent.click(within(positiveHeader).getByRole('button', { name: '撤销清空' }));
    const negativeHeader = screen.getByRole('button', { name: '角色负面提示词（选填）' }).parentElement!;
    fireEvent.click(within(negativeHeader).getByRole('button', { name: '清空当前提示词' }));
    expect(draft().characters?.[0]).toMatchObject({ prompt: 'blue hair', negativePrompt: '' }); expect(document.activeElement).toBe(negative);
    fireEvent.click(within(negativeHeader).getByRole('button', { name: '撤销清空' }));
    expect(draft().characters).toEqual(initial.characters);
  });

  it('Medium 角色负面词灰白禁用，正向词可编辑，切回 High 恢复原负面词', () => {
    const { rerender } = render(<Harness model="nai-diffusion-5-full-medium" />);
    const negativeLocked = negativeBox();
    expect(negativeLocked.disabled).toBe(true);
    expect(negativeLocked.closest('.nai-model-locked')).not.toBeNull();
    const positive = positiveBox();
    const clearButtons = screen.getAllByRole('button', { name: '清空当前提示词' }).map(button => (button as HTMLButtonElement).disabled);
    expect(clearButtons).toEqual([false, true]);
    expect(positive.disabled).toBe(false);
    fireEvent.change(positive, { target: { value: 'green hair' } });
    expect(draft().characters?.[0]).toMatchObject({ prompt: 'green hair', negativePrompt: 'red hair' });
    rerender(<Harness model="nai-diffusion-5-full" />);
    const negative = negativeBox();
    expect(negative.disabled).toBe(false);
    expect(negative.value).toBe('red hair');
  });

  it('定位区数字框清空／越界归一化，模型切换不改存量草稿', () => {
    const { rerender } = render(<Harness />);
    expect(screen.getByRole('button', { name: '自动构图' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByRole('button', { name: '角色定位' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '手动定位' }));
    const x = screen.getByRole('spinbutton', { name: '角色 1 水平位置' });
    expect((x as HTMLInputElement).value).toBe('0.3');
    fireEvent.change(x, { target: { value: '' } });
    expect(draft().characters?.[0].x).toBe(0.223);
    fireEvent.blur(x);
    expect(draft().useCoords).toBe(true);
    expect(draft().characters?.[0].x).toBe(0.5);
    fireEvent.change(x, { target: { value: '9' } }); fireEvent.blur(x);
    expect(draft().characters?.[0].x).toBe(0.9);
    rerender(<Harness freeform />);
    const locate = screen.getByRole('button', { name: '角色定位' });
    if (locate.getAttribute('aria-expanded') !== 'true') fireEvent.click(locate);
    expect((screen.getByRole('spinbutton', { name: '角色 1 垂直位置' }) as HTMLInputElement).value).toBe('0.887');
    expect(draft().characters?.[0].y).toBe(0.887);
  });

  it('Alt+方向键重排保持 ID 与所有内容，停用再启用保留文字与坐标', () => {
    render(<Harness />);
    const switch2 = screen.getAllByRole('button', { name: /角色 2/ }).find(node => node.hasAttribute('aria-pressed'))!;
    fireEvent.click(switch2);
    fireEvent.keyDown(switch2, { key: 'ArrowLeft', altKey: true });
    expect(draft().characters).toEqual([
      { ...initial.characters![1], name: '角色 2' },
      { ...initial.characters![0], name: '角色 1' },
    ]);
    fireEvent.click(screen.getByRole('switch', { name: '启用角色 1' }));
    expect(draft().characters?.[0]).toEqual({ ...initial.characters![1], name: '角色 2', enabled: false });
    expect(screen.getAllByText('已停用').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('switch', { name: '启用角色 1' }));
    const movedRole2 = screen.getAllByRole('button', { name: /角色 2/ }).find(node => node.hasAttribute('aria-pressed'))!;
    fireEvent.keyDown(movedRole2, { key: 'ArrowRight', altKey: true });
    expect(draft().characters).toEqual([
      { ...initial.characters![0], name: '角色 1' },
      { ...initial.characters![1], name: '角色 2', enabled: true },
    ]);
    expect(mark).toHaveBeenCalledTimes(4);
  });

  it('角色重排后清空撤销仍跟随稳定角色槽位，不落入其他角色顶栏', () => {
    render(<Harness />);
    const positiveHeader = screen.getByText('角色提示词').parentElement as HTMLElement;
    fireEvent.click(within(positiveHeader).getByRole('button', { name: '清空当前提示词' }));
    const switch1 = screen.getAllByRole('button', { name: /角色 1/ }).find(node => node.hasAttribute('aria-pressed'))!;
    fireEvent.keyDown(switch1, { key: 'ArrowRight', altKey: true });
    const movedHeader = screen.getByText('角色提示词').parentElement as HTMLElement;
    fireEvent.click(within(movedHeader).getByRole('button', { name: '撤销清空' }));
    expect(draft().characters).toEqual([
      { ...initial.characters![1], name: '角色 2' },
      { ...initial.characters![0], name: '角色 1' },
    ]);
    expect(document.activeElement).toBe(positiveBox());
  });

  it('自动构图下定位画布禁用，切换手动定位后展开画布并支持微调与停用退场，切回自动构图自动收起', () => {
    render(<Harness />);
    expect(screen.queryByRole('group', { name: '角色定位画布' })).toBeNull();
    expect((screen.getByRole('button', { name: '角色定位' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '手动定位' }));
    expect((screen.getByRole('button', { name: '角色定位' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.keyDown(screen.getByRole('button', { name: '定位角色 1' }), { key: 'ArrowRight' });
    expect(draft()).toMatchObject({ useCoords: true, characters: [{ x: 0.5, y: 0.9 }, {}] });
    fireEvent.click(screen.getByRole('switch', { name: '启用角色 1' }));
    expect(screen.queryByRole('button', { name: '定位角色 1' })).toBeNull();
    expect(screen.getByRole('button', { name: '定位角色 2' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '自动构图' }));
    expect(screen.queryByRole('group', { name: '角色定位画布' })).toBeNull();
    expect((screen.getByRole('button', { name: '角色定位' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('只读时不能改开关、顺序、位置或删除', () => {
    const readonlyInitial = { ...initial, useCoords: true };
    render(<Harness canEdit={false} initialParams={readonlyInitial} />);
    expect(screen.getAllByRole('button', { name: '清空当前提示词' }).every(button => (button as HTMLButtonElement).disabled)).toBe(true);
    expect((screen.getByRole('switch', { name: '启用角色 1' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '自动构图' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: '删除角色' })).toBeNull();
    const switch1 = screen.getAllByRole('button', { name: /角色 1/ }).find(node => node.hasAttribute('aria-pressed'))!;
    fireEvent.keyDown(switch1, { key: 'ArrowRight', altKey: true });
    expect(draft().characters).toEqual(initial.characters);
    fireEvent.click(screen.getByRole('button', { name: '角色定位' }));
    expect((screen.getByRole('spinbutton', { name: '角色 1 水平位置' }) as HTMLInputElement).disabled).toBe(true);
    fireEvent.keyDown(screen.getByRole('button', { name: '定位角色 1' }), { key: 'ArrowRight' });
    expect(draft()).toEqual(readonlyInitial);
  });
});

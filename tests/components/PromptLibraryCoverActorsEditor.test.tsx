// @vitest-environment jsdom
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PromptLibraryCoverActorsEditor,
  type CharacterPrompt,
  type CoverSceneMode,
} from '../../components/PromptLibraryCoverActorsEditor';
import { PromptLibraryContext } from '../../components/PromptLibraryAccess';
import type { NAIParams, PromptChain } from '../../types';
import { createDefaultPromptLibraryTree, type PromptLibraryTreeState } from '../../services/promptLibraryDirectories';

const baseParams = (extra: Record<string, unknown> = {}): NAIParams => ({
  model: 'nai-diffusion-4-5-full',
  width: 832,
  height: 1216,
  steps: 28,
  scale: 5,
  sampler: 'k_euler_ancestral',
  ...extra,
}) as NAIParams;

const makeChain = (overrides: Partial<PromptChain>): PromptChain => ({
  id: 'chain-1',
  userId: 'u1',
  type: 'appearance',
  name: '条目',
  description: '',
  tags: [],
  basePrompt: '',
  negativePrompt: '',
  modules: [],
  params: baseParams(),
  createdAt: 1000,
  updatedAt: 1000,
  ...overrides,
});

interface ControlledProps {
  initialAutoAdapt?: boolean;
  initialSceneMode?: CoverSceneMode;
  initialCharacters?: CharacterPrompt[];
  initialLegacy?: string;
  maxCharacters?: number;
  disabled?: boolean;
  chains?: PromptChain[];
  directories?: PromptLibraryTreeState;
  onPatch?: (patch: Parameters<React.ComponentProps<typeof PromptLibraryCoverActorsEditor>['onChange']>[0]) => void;
}

const ControlledFixture: React.FC<ControlledProps> = ({
  initialAutoAdapt = true,
  initialSceneMode = 'empty',
  initialCharacters = [],
  initialLegacy,
  maxCharacters,
  disabled,
  chains = [],
  directories = createDefaultPromptLibraryTree(),
  onPatch,
}) => {
  const [autoAdaptByPurpose, setAutoAdaptByPurpose] = useState(initialAutoAdapt);
  const [sceneCoverMode, setSceneCoverMode] = useState<CoverSceneMode>(initialSceneMode);
  const [characters, setCharacters] = useState<CharacterPrompt[]>(initialCharacters);
  const [legacyCharacterPrompt, setLegacyCharacterPrompt] = useState<string | undefined>(initialLegacy);

  const editor = (
    <PromptLibraryCoverActorsEditor
      autoAdaptByPurpose={autoAdaptByPurpose}
      sceneCoverMode={sceneCoverMode}
      characters={characters}
      legacyCharacterPrompt={legacyCharacterPrompt}
      maxCharacters={maxCharacters}
      disabled={disabled}
      onChange={patch => {
        onPatch?.(patch);
        if (patch.autoAdaptByPurpose !== undefined) setAutoAdaptByPurpose(patch.autoAdaptByPurpose);
        if (patch.sceneCoverMode !== undefined) setSceneCoverMode(patch.sceneCoverMode);
        if (patch.characters !== undefined) setCharacters(patch.characters);
        if (patch.clearLegacyCharacterPrompt) setLegacyCharacterPrompt(undefined);
      }}
    />
  );

  return (
    <PromptLibraryContext.Provider value={{ chains, directories, save: async () => {} }}>
      {editor}
    </PromptLibraryContext.Provider>
  );
};

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('PromptLibraryCoverActorsEditor', () => {
  it('切换按用途自动适配开关与场景模式分段按钮', () => {
    const patches: Array<Record<string, unknown>> = [];
    render(<ControlledFixture onPatch={patch => patches.push(patch)} />);

    const adaptSwitch = screen.getByRole('switch', { name: '按用途自动适配' });
    expect(adaptSwitch.getAttribute('aria-checked')).toBe('true');

    const emptyRadio = screen.getByRole('radio', { name: '纯空镜' });
    const withLeadRadio = screen.getByRole('radio', { name: '带主角入镜' });
    expect(emptyRadio.getAttribute('aria-checked')).toBe('true');
    expect(withLeadRadio.getAttribute('aria-checked')).toBe('false');

    // 点击已选中项不触发冗余 onChange
    fireEvent.click(emptyRadio);
    expect(patches).toHaveLength(0);

    // 切换到带主角入镜
    fireEvent.click(withLeadRadio);
    expect(patches.at(-1)).toEqual({ sceneCoverMode: 'with-lead' });
    expect(withLeadRadio.getAttribute('aria-checked')).toBe('true');

    // 关闭自动适配后，右侧场景分段控件收起
    fireEvent.click(adaptSwitch);
    expect(patches.at(-1)).toEqual({ autoAdaptByPurpose: false });
    expect(adaptSwitch.getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByRole('radiogroup', { name: '场景' })).toBeNull();
  });

  it('支持添加搭档、上限禁用、负面词编辑以及删除或清空演员槽', () => {
    const patches: Array<{ characters?: CharacterPrompt[] }> = [];
    render(<ControlledFixture maxCharacters={3} onPatch={patch => patches.push(patch)} />);

    // 初始空态展示 1 条主角槽且清空按钮禁用
    const leadInput = screen.getByRole('combobox', { name: '主角' }) as HTMLTextAreaElement;
    expect(leadInput.value).toBe('');
    expect((screen.getByRole('button', { name: '清空主角' }) as HTMLButtonElement).disabled).toBe(true);

    // 输入主角正面词并展开填写负面词
    fireEvent.change(leadInput, { target: { value: '1girl, silver hair' } });
    expect(patches.at(-1)?.characters).toHaveLength(1);
    expect(patches.at(-1)?.characters?.[0].prompt).toBe('1girl, silver hair');

    fireEvent.click(screen.getByRole('button', { name: '负面词' }));
    const leadNegative = screen.getByRole('combobox', { name: '主角负面词' }) as HTMLTextAreaElement;
    fireEvent.change(leadNegative, { target: { value: 'hat, glasses' } });
    expect(patches.at(-1)?.characters?.[0].negativePrompt).toBe('hat, glasses');

    // 连续添加搭档到上限 3，按钮应禁用
    const addButton = screen.getByRole('button', { name: '添加搭档' }) as HTMLButtonElement;
    fireEvent.click(addButton);
    expect(screen.getByRole('combobox', { name: '搭档 2' })).toBeTruthy();
    expect(addButton.disabled).toBe(false);

    fireEvent.click(addButton);
    expect(screen.getByRole('combobox', { name: '搭档 3' })).toBeTruthy();
    expect(addButton.disabled).toBe(true);

    // 删除搭档 2 后剩余 2 条且可再次添加
    fireEvent.click(screen.getByRole('button', { name: '删除搭档 2' }));
    expect(patches.at(-1)?.characters).toHaveLength(2);
    expect(addButton.disabled).toBe(false);

    // 删除剩余的搭档后，对唯一的主角点清空按钮将 characters 置空
    fireEvent.click(screen.getByRole('button', { name: '删除搭档 2' }));
    expect(patches.at(-1)?.characters).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '清空主角' }));
    expect(patches.at(-1)?.characters).toEqual([]);
    expect((screen.getByRole('combobox', { name: '主角' }) as HTMLTextAreaElement).value).toBe('');
  });

  it('兼容旧 legacyCharacterPrompt：回显为主角，一旦编辑即迁移为规范 characters 并请求清空旧字段', () => {
    const patches: Array<{ characters?: CharacterPrompt[]; clearLegacyCharacterPrompt?: boolean }> = [];
    render(
      <ControlledFixture
        initialCharacters={[]}
        initialLegacy="1girl, black hair, school uniform"
        onPatch={patch => patches.push(patch)}
      />,
    );

    const leadInput = screen.getByRole('combobox', { name: '主角' }) as HTMLTextAreaElement;
    expect(leadInput.value).toBe('1girl, black hair, school uniform');
    expect(patches).toHaveLength(0);

    fireEvent.change(leadInput, { target: { value: '1girl, black hair, red scarf' } });
    expect(patches).toHaveLength(1);
    expect(patches[0].clearLegacyCharacterPrompt).toBe(true);
    expect(patches[0].characters).toHaveLength(1);
    expect(patches[0].characters?.[0]).toMatchObject({
      prompt: '1girl, black hair, red scarf',
      enabled: true,
      x: 0.5,
      y: 0.5,
    });
    expect(patches[0].characters?.[0].id).toBeTruthy();

    // 迁移后再次编辑不再重复附带 clearLegacyCharacterPrompt
    fireEvent.change(leadInput, { target: { value: '1girl, short hair' } });
    expect(patches[1].clearLegacyCharacterPrompt).toBeUndefined();
  });

  it('从人物片段与角色库一键载入填入角色槽，支持搜索、Esc 与遮罩关闭', () => {
    const patches: Array<{ characters?: CharacterPrompt[] }> = [];
    const chains: PromptChain[] = [
      makeChain({
        id: 'frag-elf',
        type: 'appearance',
        name: '银发精灵',
        basePrompt: '1girl, elf, silver hair, pointed ears',
        negativePrompt: 'horns',
        previewImage: '/api/assets/elf.png',
        params: baseParams({
          _promptLibraryPurposes: ['appearance'],
          _promptLibraryDirectoryIds: ['person-appearance'],
          _promptLibrary: { bilingual: '银发尖耳精灵少女' },
        }),
        updatedAt: 3000,
      }),
      makeChain({
        id: 'frag-scene',
        type: 'scene',
        name: '海边夕阳',
        basePrompt: 'sunset beach, ocean waves',
        params: baseParams({
          _promptLibraryPurposes: ['place'],
          _promptLibraryDirectoryIds: ['environment-scene'],
        }),
        updatedAt: 4000,
      }),
      makeChain({
        id: 'char-yukino',
        type: 'character',
        name: '雪乃',
        basePrompt: '1girl, long black hair, blue eyes, ribbon',
        negativePrompt: 'hat',
        previewImage: '/api/assets/yukino.png',
        updatedAt: 2000,
      }),
      makeChain({
        id: 'char-ren',
        type: 'character',
        name: '莲',
        basePrompt: '1boy, messy dark hair, amber eyes',
        negativePrompt: '',
        updatedAt: 1000,
      }),
    ];

    render(<ControlledFixture chains={chains} onPatch={patch => patches.push(patch)} />);

    // 先添加 1 个搭档槽，准备给主角载入人物片段、给搭档 2 载入角色库角色
    fireEvent.click(screen.getByRole('button', { name: '添加搭档' }));
    const loadButtons = screen.getAllByRole('button', { name: '载入角色' });
    expect(loadButtons).toHaveLength(2);

    // 给主角打开弹窗：默认 Tab 1「人物片段」，优先显示人物片段而非海边夕阳场景
    fireEvent.click(loadButtons[0]);
    const dialog = screen.getByRole('dialog', { name: '载入角色' });
    expect(dialog.parentElement?.className).toContain('z-[1400]');
    expect(screen.getByRole('tab', { name: /人物片段/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('银发精灵')).toBeTruthy();
    expect(screen.getByText('银发尖耳精灵少女')).toBeTruthy();
    expect(screen.queryByText('海边夕阳')).toBeNull();

    // 按双语摘要搜索仍能命中，点击立即填入主角正/负词并关闭弹窗
    const searchInput = screen.getByRole('searchbox', { name: '搜索角色或片段' });
    fireEvent.change(searchInput, { target: { value: '尖耳' } });
    fireEvent.click(screen.getByRole('button', { name: /银发精灵/ }));
    expect(screen.queryByRole('dialog', { name: '载入角色' })).toBeNull();

    expect(patches.at(-1)?.characters?.[0]).toMatchObject({
      name: '银发精灵',
      prompt: '1girl, elf, silver hair, pointed ears',
      negativePrompt: 'horns',
    });
    expect((screen.getByRole('combobox', { name: '主角' }) as HTMLTextAreaElement).value).toBe('1girl, elf, silver hair, pointed ears');
    expect((screen.getByRole('combobox', { name: '主角负面词' }) as HTMLTextAreaElement).value).toBe('horns');

    // 给搭档 2 打开弹窗并切换到 Tab 2「角色库」，搜索后点击载入
    fireEvent.click(screen.getAllByRole('button', { name: '载入角色' })[1]);
    fireEvent.click(screen.getByRole('tab', { name: /角色库/ }));
    expect(screen.getByText('雪乃')).toBeTruthy();
    expect(screen.getByText('莲')).toBeTruthy();

    fireEvent.change(screen.getByRole('searchbox', { name: '搜索角色或片段' }), { target: { value: 'black hair' } });
    expect(screen.queryByText('莲')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /雪乃/ }));
    expect(screen.queryByRole('dialog', { name: '载入角色' })).toBeNull();

    expect(patches.at(-1)?.characters?.[1]).toMatchObject({
      name: '雪乃',
      prompt: '1girl, long black hair, blue eyes, ribbon',
      negativePrompt: 'hat',
    });
    expect((screen.getByRole('combobox', { name: '搭档 2' }) as HTMLTextAreaElement).value).toBe('1girl, long black hair, blue eyes, ribbon');

    // 验证 Esc 与遮罩关闭
    fireEvent.click(screen.getAllByRole('button', { name: '载入角色' })[0]);
    expect(screen.getByRole('dialog', { name: '载入角色' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '载入角色' })).toBeNull();

    fireEvent.click(screen.getAllByRole('button', { name: '载入角色' })[0]);
    const backdrop = screen.getByRole('dialog', { name: '载入角色' }).parentElement!;
    fireEvent.mouseDown(backdrop);
    expect(screen.queryByRole('dialog', { name: '载入角色' })).toBeNull();
  });

  it('无提示词库条目时在载入弹窗显示极简空提示', () => {
    render(<ControlledFixture chains={[]} />);
    fireEvent.click(screen.getByRole('button', { name: '载入角色' }));
    expect(screen.getByText('暂无人物片段')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /角色库/ }));
    expect(screen.getByText('角色库暂无条目')).toBeTruthy();
  });
});

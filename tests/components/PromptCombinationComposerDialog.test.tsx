// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { PromptChain } from '../../types';
import { PromptCombinationComposerDialog } from '../../components/PromptCombinationComposerDialog';
import { createDefaultPromptLibraryTree } from '../../services/promptLibraryTree.mjs';
import { createFragmentData } from '../../services/promptLibraryEntries';

const directories = createDefaultPromptLibraryTree();

const makeFragment = (
  id: string,
  name: string,
  prompt: string,
  dirId: string,
  purposeId: string,
): PromptChain => {
  const base = createFragmentData(prompt, name, 'general', '', [dirId]);
  return {
    id,
    userId: 'u-1',
    name,
    description: '',
    type: 'preset',
    basePrompt: prompt,
    negativePrompt: '',
    modules: [],
    tags: [],
    variableValues: { subject: '' },
    createdAt: 1,
    updatedAt: 1,
    params: {
      ...(base.params as PromptChain['params']),
      _promptLibraryPurposes: [purposeId],
    } as PromptChain['params'],
  };
};

const sampleFragments: PromptChain[] = [
  makeFragment('f-app-1', '2B', '1girl, 2b, silver bob hair', 'person-appearance', 'appearance'),
  makeFragment('f-app-2', '防火女', '1girl, fire keeper, ash blonde hair', 'person-appearance', 'appearance'),
  makeFragment('f-cloth-1', '黑丝绒战裙', 'black gothic velvet dress', 'person-wardrobe', 'clothing'),
  makeFragment('f-place-1', '传火祭祀场', 'ancient crumbling stone shrine', 'environment-scene', 'place'),
  makeFragment('f-cam-1', '极低仰拍', 'dramatic low-angle shot', 'composition-camera', 'camera'),
];

afterEach(() => {
  cleanup();
});

describe('PromptCombinationComposerDialog 随机组合', () => {
  it('只在组合模式展示一行 7 用途点亮抽选条，片段模式不展示', () => {
    render(
      <PromptCombinationComposerDialog
        open
        initialEntity="fragment"
        fragments={sampleFragments}
        directories={directories}
        onSaveFragment={vi.fn(async () => 'new-frag')}
        onSave={vi.fn(async () => 'new-combo')}
        onClose={vi.fn()}
      />,
    );

    expect(document.querySelector('[data-combination-random-bar]')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: '组合' }));
    const bar = document.querySelector('[data-combination-random-bar]') as HTMLElement;
    expect(bar).not.toBeNull();
    expect(within(bar).getByRole('button', { name: '外貌' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(bar).getByRole('button', { name: '互动' }).hasAttribute('disabled')).toBe(true);
    expect(within(bar).getByRole('button', { name: '抽一次' })).toBeTruthy();
  });

  it('按点亮范围抽取不自动保存，支持单段换一条，满意后再点保存组合', async () => {
    const onSave = vi.fn(async () => 'combo-1');
    const onClose = vi.fn();

    render(
      <PromptCombinationComposerDialog
        open
        initialEntity="combination"
        fragments={sampleFragments}
        directories={directories}
        onSaveFragment={vi.fn(async () => 'new-frag')}
        onSave={onSave}
        onClose={onClose}
      />,
    );

    const bar = document.querySelector('[data-combination-random-bar]') as HTMLElement;
    // 只保留外貌 + 场景，点灭服饰和镜头
    fireEvent.click(within(bar).getByRole('button', { name: '服饰' }));
    fireEvent.click(within(bar).getByRole('button', { name: '镜头' }));
    fireEvent.click(within(bar).getByRole('button', { name: '抽一次' }));

    // 抽完不自动保存
    expect(onSave).not.toHaveBeenCalled();
    const preview = document.querySelector('[data-combination-preview]') as HTMLElement;
    expect(preview).not.toBeNull();
    expect(preview.textContent).toContain('ancient crumbling stone shrine');
    expect(preview.textContent).not.toContain('black gothic velvet dress');
    expect(preview.textContent).not.toContain('dramatic low-angle shot');

    // 外貌池有 2 条，应该出现「换一条」按钮，点击后替换为另一条
    const beforePreview = preview.textContent;
    const rerollBtn = screen.getByRole('button', { name: '换一条' });
    fireEvent.click(rerollBtn);
    expect((document.querySelector('[data-combination-preview]') as HTMLElement).textContent).not.toBe(beforePreview);
    expect(onSave).not.toHaveBeenCalled();

    // 满意后手动点保存组合
    fireEvent.click(screen.getByRole('button', { name: '保存组合' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onClose).toHaveBeenCalledOnce();
  });
});

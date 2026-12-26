// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDefaultComicBookSpec } from '../../services/comic/comicBookshelf';
import type { ComicBookSpec } from '../../services/comic/comicTypes';
import type { PromptChain } from '../../types';
import { ComicBookSpecModal } from '../../components/comic/ComicBookSpecModal';

const renderModal = (
  overrides: Partial<React.ComponentProps<typeof ComicBookSpecModal>> = {},
) => {
  const onClose = vi.fn();
  const onConfirm = vi.fn();
  render(
    <ComicBookSpecModal
      open
      mode="create"
      initialTitle=""
      initialSpec={buildDefaultComicBookSpec('manga-portrait')}
      onClose={onClose}
      onConfirm={onConfirm}
      {...overrides}
    />,
  );
  return { onClose, onConfirm };
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ComicBookSpecModal', () => {
  it('keeps create mode minimal with title, paper presets, dimensions and bubble mode', () => {
    renderModal({
      chains: [{ id: 'chain-1', name: '测试画风' } as unknown as PromptChain],
    });
    const dialog = screen.getByRole('dialog', { name: '新建漫画作品' });

    expect(within(dialog).getByLabelText('作品名称')).toBeTruthy();
    expect(within(dialog).getByText('纸张画幅')).toBeTruthy();
    expect(within(dialog).getByLabelText('自定义画幅宽度')).toBeTruthy();
    expect(within(dialog).getByLabelText('自定义画幅高度')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: '取消' })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: '创建作品' })).toBeTruthy();

    expect(within(dialog).queryByText('创作模式')).toBeNull();
    expect(within(dialog).queryByText('色彩模式')).toBeNull();
    expect(within(dialog).queryByText('初始画风')).toBeNull();
    expect(within(dialog).queryByText(/右→左 · 竖排 · 边距/)).toBeNull();
    expect(within(dialog).queryByText(/边距 \d+% · 格距/)).toBeNull();
    expect(within(dialog).queryAllByRole('slider')).toHaveLength(0);
    expect(within(dialog).queryByText('原稿版式细节')).toBeNull();
    expect(within(dialog).queryByRole('combobox', { name: '气泡方式' })).toBeNull();
    const bubbleGroup = within(dialog).getByRole('group', { name: '气泡方式' });
    expect(within(bubbleGroup).getByRole('button', { name: '后期加气泡' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(bubbleGroup).getByRole('button', { name: 'AI 出气泡' })).toBeTruthy();
    expect(within(dialog).queryByText('页面底色')).toBeNull();
  });

  it('applies paper preset layout defaults when switching presets and submits them on create', () => {
    const { onConfirm } = renderModal();
    const dialog = screen.getByRole('dialog', { name: '新建漫画作品' });

    fireEvent.change(within(dialog).getByLabelText('作品名称'), { target: { value: '雨夜便利店' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /竖条漫/ }));

    expect((within(dialog).getByLabelText('自定义画幅宽度') as HTMLInputElement).value).toBe('832');
    expect((within(dialog).getByLabelText('自定义画幅高度') as HTMLInputElement).value).toBe('2048');

    fireEvent.click(within(dialog).getByRole('button', { name: /方形画幅/ }));
    expect((within(dialog).getByLabelText('自定义画幅宽度') as HTMLInputElement).value).toBe('1024');
    expect((within(dialog).getByLabelText('自定义画幅高度') as HTMLInputElement).value).toBe('1024');

    fireEvent.click(within(dialog).getByRole('button', { name: /竖条漫/ }));
    fireEvent.click(within(within(dialog).getByRole('group', { name: '气泡方式' })).getByRole('button', { name: 'AI 出气泡' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '创建作品' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    const payload = onConfirm.mock.calls[0][0] as {
      title: string;
      spec: ComicBookSpec;
    };
    expect(payload.title).toBe('雨夜便利店');
    expect(payload.spec).toMatchObject({
      paperPresetId: 'webtoon-strip',
      width: 832,
      height: 2048,
      readingDirection: 'ltr',
      defaultBubbleWritingMode: 'horizontal',
      marginX: 0.03,
      marginY: 0.03,
      marginLinked: true,
      gutterX: 12,
      gutterY: 22,
      gutterLinked: false,
      borderWidth: 2,
      borderColor: '#111827',
      backgroundColor: '#ffffff',
      dialogueMode: 'ai-bubble',
    });
  });

  it('hides the duplicated summary when the edit layout disclosure is expanded', () => {
    renderModal({
      mode: 'edit',
      initialTitle: '速写单页集',
      initialSpec: buildDefaultComicBookSpec('manga-portrait'),
    });
    const dialog = screen.getByRole('dialog', { name: '作品规格设置' });

    // 编辑模式默认展开原稿版式细节：标题行不重复摘要，滑块与紧凑联动按钮可见
    const summaryTitle = within(dialog).getByText('原稿版式细节');
    expect(summaryTitle.textContent).toBe('原稿版式细节');
    expect(within(dialog).queryByText(/右→左 · 竖排 · 边距/)).toBeNull();
    expect(within(dialog).getByRole('slider', { name: '页边距' })).toBeTruthy();
    expect(within(dialog).getByRole('slider', { name: '格间距' })).toBeTruthy();

    // 页边距 / 格间距联动按钮具备细描边底框语义与 title
    const marginSplit = within(dialog).getByRole('button', { name: '拆分左右与上下页边距' });
    expect(marginSplit.getAttribute('aria-pressed')).toBe('true');
    expect(marginSplit.getAttribute('title')).toBe('拆分左右与上下页边距');
    const gutterSplit = within(dialog).getByRole('button', { name: '拆分横竖格间距' });
    expect(gutterSplit.getAttribute('aria-pressed')).toBe('true');
    expect(gutterSplit.getAttribute('title')).toBe('拆分横竖格间距');

    fireEvent.click(gutterSplit);
    expect(within(dialog).getByRole('slider', { name: '横向格间距' })).toBeTruthy();
    expect(within(dialog).getByRole('slider', { name: '纵向格间距' })).toBeTruthy();
    const gutterLink = within(dialog).getByRole('button', { name: '联动横竖格间距' });
    expect(gutterLink.getAttribute('aria-pressed')).toBe('false');

    // 编辑模式同样统一为 2 档气泡方式，且不再提供创作模式、色彩模式与页面底色切换
    expect(within(dialog).queryByText('创作模式')).toBeNull();
    expect(within(dialog).queryByText('色彩模式')).toBeNull();
    expect(within(dialog).queryByText('页面底色')).toBeNull();
    expect(within(dialog).queryByRole('combobox', { name: '气泡方式' })).toBeNull();
    const bubbleGroup = within(dialog).getByRole('group', { name: '气泡方式' });
    expect(within(bubbleGroup).getByRole('button', { name: '后期加气泡' })).toBeTruthy();
    fireEvent.click(within(bubbleGroup).getByRole('button', { name: 'AI 出气泡' }));
  });

  it('adds cast members from character chains and submits spec.castMembers on create', () => {
    const styleChain = {
      id: 'style-1',
      name: '测试画风',
      type: 'style',
      basePrompt: 'anime',
      negativePrompt: '',
      description: '',
      tags: [],
      params: {},
    } as unknown as PromptChain;
    const characterChain = {
      id: 'char-1',
      name: '银发女主',
      type: 'character',
      basePrompt: '1girl, silver hair',
      negativePrompt: 'bad hands',
      description: '',
      tags: ['silver'],
      variableValues: { subject: 'blue eyes' },
      params: {
        characterReferences: {
          enabled: true,
          slots: [{ assetId: 'asset-1', assetName: '女主参考', type: 'character', strength: 1, fidelity: 1 }],
        },
      },
    } as unknown as PromptChain;
    const { onConfirm } = renderModal({ chains: [styleChain, characterChain] });
    const dialog = screen.getByRole('dialog', { name: '新建漫画作品' });

    fireEvent.change(within(dialog).getByLabelText('作品名称'), { target: { value: '雨夜便利店' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '角色库' }));
    expect(within(dialog).queryByRole('button', { name: '添加角色：测试画风' })).toBeNull();
    fireEvent.change(within(dialog).getByRole('textbox', { name: '搜索角色库' }), { target: { value: '银发' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '添加角色：银发女主' }));

    expect((within(dialog).getByPlaceholderText('角色名') as HTMLInputElement).value).toBe('银发女主');
    expect((within(dialog).getByPlaceholderText('外貌/服装英文词') as HTMLInputElement).value).toBe('1girl, silver hair, blue eyes');
    expect(dialog.querySelector('img')?.getAttribute('src')).toContain('/api/character-references/asset-1/thumbnail');

    fireEvent.click(within(dialog).getByRole('button', { name: '创建作品' }));
    const payload = onConfirm.mock.calls[0][0] as { spec: ComicBookSpec };
    expect(payload.spec.castMembers).toEqual([
      expect.objectContaining({
        characterChainId: 'char-1',
        label: '银发女主',
        prompt: '1girl, silver hair, blue eyes',
        negativePrompt: 'bad hands',
        reference: expect.objectContaining({ assetId: 'asset-1', type: 'character' }),
      }),
    ]);
  });

  it('adds a blank cast row, edits label and prompt, and submits it', () => {
    const { onConfirm } = renderModal();
    const dialog = screen.getByRole('dialog', { name: '新建漫画作品' });

    fireEvent.change(within(dialog).getByLabelText('作品名称'), { target: { value: '无题短篇' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '添加' }));
    fireEvent.change(within(dialog).getByPlaceholderText('角色名'), { target: { value: '黑发少年' } });
    fireEvent.change(within(dialog).getByPlaceholderText('外貌/服装英文词'), { target: { value: 'black hair, hoodie' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '创建作品' }));

    const payload = onConfirm.mock.calls[0][0] as { spec: ComicBookSpec };
    expect(payload.spec.castMembers).toEqual([
      expect.objectContaining({ label: '黑发少年', prompt: 'black hair, hoodie' }),
    ]);
  });

  it('clears a bound cast reference and deletes cast members before saving in edit mode', () => {
    const initialSpec: ComicBookSpec = {
      ...buildDefaultComicBookSpec('manga-portrait'),
      castMembers: [
        {
          id: 'cast-1',
          label: '银发女主',
          prompt: 'silver hair',
          reference: { assetId: 'asset-1', type: 'character', strength: 1, fidelity: 1 },
        },
        { id: 'cast-2', label: '黑发少年', prompt: 'black hair' },
      ],
    };
    const { onConfirm } = renderModal({ mode: 'edit', initialTitle: '雨夜便利店', initialSpec });
    const dialog = screen.getByRole('dialog', { name: '作品规格设置' });

    expect(dialog.querySelector('img')?.getAttribute('src')).toContain('/api/character-references/asset-1/thumbnail');
    fireEvent.click(within(dialog).getByRole('button', { name: '清除参考图：银发女主' }));
    expect(dialog.querySelector('img')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: '删除出场角色：黑发少年' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '保存规格' }));

    const payload = onConfirm.mock.calls[0][0] as { spec: ComicBookSpec };
    expect(payload.spec.castMembers).toEqual([
      expect.objectContaining({ id: 'cast-1', label: '银发女主', prompt: 'silver hair' }),
    ]);
    expect(payload.spec.castMembers?.[0]).not.toHaveProperty('reference');
  });
});

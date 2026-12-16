// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChainEditorHeader } from '../../components/chain/ChainEditorHeader';

const baseProps = (patch: Partial<React.ComponentProps<typeof ChainEditorHeader>> = {}): React.ComponentProps<typeof ChainEditorHeader> => ({
  chainId: 'playground',
  isCharacterMode: false,
  isOwner: true,
  isGuest: false,
  canEdit: true,
  canSaveActiveModeToLibrary: true,
  canSaveCurrentChain: false,
  isUploading: false,
  hasChanges: false,
  hasPendingPreviewCover: false,
  tagAssistEnabled: false,
  onTagAssistEnabledChange: vi.fn(),
  activeGenerationMode: 'image-to-image',
  selectGenerationMode: vi.fn(),
  onBack: vi.fn(),
  handleReset: vi.fn(),
  handleFork: vi.fn(),
  handleSaveAll: vi.fn(),
  handleImportImage: vi.fn(),
  onTranslateMissingPrompts: vi.fn(),
  notify: vi.fn(),
  ...patch,
});

const setViewport = (width: number) => Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });

afterEach(() => {
  cleanup();
  setViewport(1024);
});

describe('实验室顶栏的反推入口', () => {
  it('编辑模式传回调时在工具排最左渲染反推按钮并交给上层处理', () => {
    const onReverseTag = vi.fn();
    render(<ChainEditorHeader {...baseProps({ onReverseTag })} />);
    const button = screen.getByRole('button', { name: '从图片反推 Tag' });
    const row = button.closest('.chain-editor-actions');
    // 反推位于这一排工具的最左，先于导入、翻译与 Tag 辅助。
    expect(row?.querySelector('button')).toBe(button);
    fireEvent.click(button);
    expect(onReverseTag).toHaveBeenCalledOnce();
  });

  it('没有回调时不渲染反推按钮，文生图保持原有工具排，支持顶栏全页校对', () => {
    const onProofreadAllPrompts = vi.fn();
    render(<ChainEditorHeader {...baseProps({ onProofreadAllPrompts })} />);
    expect(screen.queryByRole('button', { name: '从图片反推 Tag' })).toBeNull();
    expect(screen.getByRole('button', { name: '导入图片或 JSON 配置' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '校对全部提示词 Tag' }));
    expect(onProofreadAllPrompts).toHaveBeenCalledOnce();
  });

  it('窄屏收进更多操作面板，仍能从面板里发起反推', () => {
    setViewport(900);
    const onReverseTag = vi.fn();
    render(<ChainEditorHeader {...baseProps({ onReverseTag })} />);
    expect(screen.queryByRole('button', { name: '从图片反推 Tag' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
    fireEvent.click(screen.getByRole('button', { name: /从图片反推 Tag/ }));
    expect(onReverseTag).toHaveBeenCalledOnce();
  });

  it('桌面端将低频与辅助开关收入更多操作，空白草稿保存按钮为中性态、有改动才变绿', () => {
    const handleReset = vi.fn();
    const onTagAssistEnabledChange = vi.fn();
    const onSectionedPromptChange = vi.fn();
    const view = render(<ChainEditorHeader {...baseProps({ handleReset, onTagAssistEnabledChange, onSectionedPromptChange, tagAssistEnabled: true })} />);
    expect(screen.queryByRole('button', { name: /^重置当前模式/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Tag 辅助/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /提示词细分/ })).toBeNull();
    expect(screen.getByRole('button', { name: '翻译所有未翻译提示词' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '保存到库' }).getAttribute('data-tone')).toBe('neutral');
    expect(screen.getByRole('button', { name: '保存到库' }).getAttribute('data-icon-highlight')).toBeNull();
    expect(screen.getByRole('button', { name: '导入图片或 JSON 配置' })).toBeTruthy();

    view.rerender(<ChainEditorHeader {...baseProps({ handleReset, onTagAssistEnabledChange, onSectionedPromptChange, onProofreadAllPrompts: vi.fn(), sectionedPrompt: true, tagAssistEnabled: true, canSaveCurrentChain: true, hasProofreadablePrompts: true, hasTranslatablePrompts: true })} />);
    expect(screen.getByRole('button', { name: '保存到库' }).getAttribute('data-tone')).toBe('neutral');
    expect(screen.getByRole('button', { name: '保存到库' }).getAttribute('data-icon-highlight')).toBe('save');
    expect(screen.getByRole('button', { name: '校对全部提示词 Tag' }).getAttribute('data-icon-highlight')).toBe('proofread');
    expect(screen.getByRole('button', { name: '翻译所有未翻译提示词' }).getAttribute('data-icon-highlight')).toBe('translate');

    fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
    const tagRow = screen.getByRole('button', { name: /Tag 辅助/ });
    expect(tagRow.textContent).toContain('已开启');
    const modeRow = screen.getByRole('button', { name: /提示词细分/ });
    expect(modeRow.textContent).toContain('已开启');
    expect(screen.getAllByRole('button', { name: /翻译所有未翻译提示词/ })).toHaveLength(1);
    fireEvent.click(tagRow);
    expect(onTagAssistEnabledChange).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
    fireEvent.click(screen.getByRole('button', { name: /提示词细分/ }));
    expect(onSectionedPromptChange).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
    const resetRow = screen.getByRole('button', { name: /重置当前模式/ });
    expect(resetRow.textContent).toContain('图生图');
    fireEvent.click(resetRow);
    expect(handleReset).toHaveBeenCalledOnce();
  });

  it('导入弹窗精简为选择文件与从剪贴板导入两行入口', async () => {
    const onImportFromClipboard = vi.fn(async () => true);
    render(<ChainEditorHeader {...baseProps({ onImportFromClipboard })} />);

    fireEvent.click(screen.getByRole('button', { name: '导入图片或 JSON 配置' }));
    const dialog = screen.getByRole('dialog', { name: '导入图片或 JSON 配置' });
    expect(dialog.textContent).toContain('选择文件');
    expect(dialog.querySelector('textarea')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /从剪贴板导入/ }));
    expect(onImportFromClipboard).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '导入图片或 JSON 配置' })).toBeNull());
  });

  it('校对后在顶栏展示变动明细浮层并支持一键撤销校对', () => {
    const onProofreadAllPrompts = vi.fn();
    const onUndoProofread = vi.fn();
    const onProofreadSummaryOpenChange = vi.fn();
    const summary = {
      corrections: [
        { fieldLabel: '全局正面', from: 'long_hari', to: 'long_hair' },
        { fieldLabel: '角色 1', from: 'blue_eys', to: 'blue_eyes' },
      ],
      punctuation: 2,
      dictionaryUnavailable: false,
    };
    const { rerender } = render(<ChainEditorHeader {...baseProps({
      onProofreadAllPrompts,
      onUndoProofread,
      onProofreadSummaryOpenChange,
      proofreadSummary: summary,
      proofreadSummaryOpen: false,
    })} />);

    // 无新增可校对项时点击顶栏按钮直接请求展开变动明细，不重复跑校对
    fireEvent.click(screen.getByRole('button', { name: '查看校对改动明细' }));
    expect(onProofreadSummaryOpenChange).toHaveBeenCalledWith(true);
    expect(onProofreadAllPrompts).not.toHaveBeenCalled();

    rerender(<ChainEditorHeader {...baseProps({
      onProofreadAllPrompts,
      onUndoProofread,
      onProofreadSummaryOpenChange,
      proofreadSummary: summary,
      proofreadSummaryOpen: true,
    })} />);

    const dialog = screen.getByRole('dialog', { name: '这次改动的 Tag' });
    expect(dialog.textContent).toContain('long_hari');
    expect(dialog.textContent).toContain('long_hair');
    expect(dialog.textContent).toContain('blue_eys');
    expect(dialog.textContent).toContain('blue_eyes');
    fireEvent.click(screen.getByRole('button', { name: '撤销校对' }));
    expect(onUndoProofread).toHaveBeenCalledOnce();
    expect(onProofreadSummaryOpenChange).toHaveBeenCalledWith(false);
  });

  it('顶栏复制浮层支持按需勾选、切换文本/JSON、记住偏好并支持仅复制角色', async () => {
    localStorage.clear();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const notify = vi.fn();
    const copySnapshot = {
      positive: '1girl, masterpiece',
      negative: 'lowres',
      characters: [{ name: '初音', prompt: 'hatsune miku', negativePrompt: 'bad hands', x: 0.2, y: 0.7 }],
      useCoords: true,
      params: { model: 'nai-diffusion-5-full', width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral', qualityToggle: true, ucPreset: 4 },
    };

    render(<ChainEditorHeader {...baseProps({ copySnapshot, notify })} />);
    fireEvent.click(screen.getByRole('button', { name: '复制提示词与配置' }));
    expect(screen.getByRole('dialog', { name: '复制提示词与配置' })).toBeTruthy();

    // 切到 JSON 并点击「仅复制角色」
    fireEvent.click(screen.getByRole('button', { name: 'JSON' }));
    fireEvent.click(screen.getByRole('button', { name: '仅复制角色' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copiedJson = JSON.parse(writeText.mock.calls[0][0]);
    expect(copiedJson.atelierCopyParts).toEqual({ positive: false, negative: false, characters: true, params: false });
    expect(copiedJson.v4_prompt.caption.char_captions).toHaveLength(1);
    expect(notify).toHaveBeenCalledWith('已复制（JSON）：所有角色');

    // 重新打开后记住 JSON 偏好，取消勾选生成参数后复制所选
    fireEvent.click(screen.getByRole('button', { name: '复制提示词与配置' }));
    expect(screen.getByRole('button', { name: 'JSON' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '生成参数' }));
    fireEvent.click(screen.getByRole('button', { name: '复制所选' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    const secondJson = JSON.parse(writeText.mock.calls[1][0]);
    expect(secondJson.atelierCopyParts).toEqual({ positive: true, negative: true, characters: true, params: false });
    expect(secondJson.prompt).toBe('1girl, masterpiece');
    expect(secondJson.uc).toBe('lowres');
  });

  it('导入浮层支持粘贴导入框（图片与 JSON）及工坊内最近复制快捷导入', async () => {
    localStorage.clear();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const onImportMetadataText = vi.fn(async (_rawText: string, _sourceLabel?: string) => true);
    const onImportMetadataFile = vi.fn(async () => true);
    const copySnapshot = {
      positive: '1girl, masterpiece',
      negative: 'lowres',
      characters: [{ name: '初音', prompt: 'hatsune miku', negativePrompt: 'bad hands', x: 0.2, y: 0.7 }],
      useCoords: true,
      params: { model: 'nai-diffusion-5-full', width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral', qualityToggle: true, ucPreset: 4 },
      sourceName: '自由实验室',
    };

    render(<ChainEditorHeader {...baseProps({ copySnapshot, onImportMetadataText, onImportMetadataFile })} />);

    // 先通过顶栏「复制」记录一条「仅角色」到工坊最近复制列表
    fireEvent.click(screen.getByRole('button', { name: '复制提示词与配置' }));
    fireEvent.click(screen.getByRole('button', { name: '仅复制角色' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));

    // 打开导入浮层：应可见粘贴导入框与刚复制的「仅角色 (1)」记录
    fireEvent.click(screen.getByRole('button', { name: '导入图片或 JSON 配置' }));
    const pasteInput = screen.getByRole('textbox', { name: '粘贴图片或 JSON 导入' });
    expect(screen.getByText(/仅角色 \(1\)/)).toBeTruthy();

    // 在粘贴框中粘贴一段 JSON 文本，直接触发文本导入并关闭浮层
    const pastedJson = JSON.stringify({ prompt: '1girl, pasted', steps: 28 });
    fireEvent.paste(pasteInput, {
      clipboardData: {
        files: [],
        items: [],
        getData: (type: string) => (type === 'text/plain' ? pastedJson : ''),
      },
    });
    await waitFor(() => expect(onImportMetadataText).toHaveBeenCalledWith(pastedJson, '剪贴板粘贴'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '导入图片或 JSON 配置' })).toBeNull());

    // 再次打开导入浮层，点击「最近复制」里的记录直接回导无损 JSON
    fireEvent.click(screen.getByRole('button', { name: '导入图片或 JSON 配置' }));
    fireEvent.click(screen.getByRole('button', { name: /仅角色 \(1\)/ }));
    await waitFor(() => expect(onImportMetadataText).toHaveBeenCalledTimes(2));
    const historyJson = JSON.parse(onImportMetadataText.mock.calls[1][0]);
    expect(historyJson.atelierCopyParts).toEqual({ positive: false, negative: false, characters: true, params: false });
    expect(onImportMetadataText.mock.calls[1][1]).toBe('最近复制');

    // 再次打开并粘贴图片文件，直接走图片导入回调
    fireEvent.click(screen.getByRole('button', { name: '导入图片或 JSON 配置' }));
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'sample.png', { type: 'image/png' });
    fireEvent.paste(screen.getByRole('textbox', { name: '粘贴图片或 JSON 导入' }), {
      clipboardData: {
        files: [pngFile],
        items: [],
        getData: () => '',
      },
    });
    await waitFor(() => expect(onImportMetadataFile).toHaveBeenCalledWith(pngFile, { fromClipboard: true }));
  });
});

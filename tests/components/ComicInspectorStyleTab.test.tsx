// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComicInspectorStyleTab } from '../../components/comic/ComicInspectorStyleTab';
import { ComicReferenceField } from '../../components/comic/ComicReferenceField';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import type { ComicPageDraft } from '../../services/comic/comicTypes';

const baseDraft = createInitialComicDraft();

const styleTabProps = {
  chains: [],
  onApplyStyleChain: vi.fn(),
  onUpdateDraft: vi.fn(),
  onDialogueModeChange: vi.fn(),
  onSelectTab: vi.fn(),
};

const freeDraft: ComicPageDraft = {
  ...baseDraft,
  aiPage: { ...baseDraft.aiPage, layoutLockMode: 'txt2img' },
};

vi.mock('../../components/ConfirmDialog', () => ({ useConfirmDialog: () => vi.fn() }));
vi.mock('../../services/characterReferenceService', () => ({ characterReferenceService: {
  list: async (_query: string, archived: boolean) => archived ? [] : [
    { id: 'ref', name: '水墨', originalImageUrl: '/synthetic.png', defaultStrength: 0.6, defaultFidelity: 0.8 },
  ],
} }));
vi.mock('../../services/useReferenceFolders', () => ({ useReferenceFolders: () => ({
  state: { revision: 1, folders: [], assignments: {}, modes: { ref: ['character'] } },
  ready: true, busy: false, error: '', save: vi.fn(),
}) }));

beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false }) as MediaQueryList));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('漫画画风页签', () => {
  it('保持折叠默认值，并在标题栏显示蓝点、词条数与防呆警示徽章', () => {
    const onPositiveOpenChange = vi.fn();
    const onNegativeOpenChange = vi.fn();
    const onAdvancedOpenChange = vi.fn();
    const draft: ComicPageDraft = {
      ...baseDraft,
      globalBasePrompt: 'artist:example, anime coloring, 1girl, silver hair',
      globalNegativePrompt: 'lowres, bad anatomy',
      variety: true,
    };
    render(
      <ComicInspectorStyleTab
        {...styleTabProps}
        draft={draft}
        positiveWarningTags={new Map([
          ['1girl', '疑似人数/主体词，建议从全页画风中移除'],
          ['silver hair', '疑似人物外貌特征，建议从全页画风中移除'],
        ])}
        positiveWarningCount={2}
        positiveOpen={false}
        onPositiveOpenChange={onPositiveOpenChange}
        negativeOpen={false}
        onNegativeOpenChange={onNegativeOpenChange}
        advancedOpen={false}
        onAdvancedOpenChange={onAdvancedOpenChange}
      />,
    );

    const positiveToggle = screen.getByRole('button', { name: /^正面词/ });
    const negativeToggle = screen.getByRole('button', { name: /^负面词/ });
    const advancedToggle = screen.getByRole('button', { name: /^高级生图参数/ });

    // 受控折叠态：三块内容默认都不渲染
    expect(positiveToggle.getAttribute('aria-expanded')).toBe('false');
    expect(negativeToggle.getAttribute('aria-expanded')).toBe('false');
    expect(advancedToggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('combobox', { name: '全页公共画风提示词' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: '全页公共负面词' })).toBeNull();
    expect(screen.queryByRole('spinbutton', { name: '种子' })).toBeNull();

    // 正面词摘要：蓝点 + 词条数 + 防呆警示徽章（hover 说明）
    expect(positiveToggle.querySelector('[data-prompt-presence="positive"]')).toBeTruthy();
    expect(within(positiveToggle).getByText('4 词')).toBeTruthy();
    expect(within(positiveToggle).getByTitle('含 2 项非画风词')).toBeTruthy();
    // 负面词摘要：蓝点 + 词条数
    expect(negativeToggle.querySelector('[data-prompt-presence="negative"]')).toBeTruthy();
    expect(within(negativeToggle).getByText('2 词')).toBeTruthy();
    // 高级参数摘要：Variety+ 开启时追加显示
    expect(advancedToggle.textContent).toContain('23步 · CFG 5.0 · Variety+');

    // 高级参数折叠时模型档位与参数控件不渲染
    expect(screen.queryByRole('button', { name: 'High' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Curated' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Medium (14步)' })).toBeNull();

    // 受控模式点击只通过回调上报新状态
    fireEvent.click(positiveToggle);
    fireEvent.click(negativeToggle);
    fireEvent.click(advancedToggle);
    expect(onPositiveOpenChange).toHaveBeenCalledWith(true);
    expect(onNegativeOpenChange).toHaveBeenCalledWith(true);
    expect(onAdvancedOpenChange).toHaveBeenCalledWith(true);
  });

  it('「分镜方式」分段按钮默认按框线出图，并可切到 AI 自由排版及切回 infill / txt2img', () => {
    const onUpdateDraft = vi.fn();
    render(
      <ComicInspectorStyleTab
        {...styleTabProps}
        onUpdateDraft={onUpdateDraft}
        draft={baseDraft}
        positiveWarningTags={new Map()}
        positiveWarningCount={0}
        positiveOpen={false}
        onPositiveOpenChange={vi.fn()}
        negativeOpen={false}
        onNegativeOpenChange={vi.fn()}
        advancedOpen={false}
        onAdvancedOpenChange={vi.fn()}
      />,
    );
    const group = screen.getByRole('group', { name: '分镜方式' });
    expect(within(group).getByRole('button', { name: '按框线出图' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(group).getByRole('button', { name: 'AI 自由排版' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(within(group).getByRole('button', { name: 'AI 自由排版' }));
    expect(onUpdateDraft).toHaveBeenCalledTimes(1);
    expect(onUpdateDraft.mock.calls[0][1]).toBe(true);
    const toTxt2img = onUpdateDraft.mock.calls[0][0] as (current: ComicPageDraft) => ComicPageDraft;
    expect(toTxt2img(baseDraft).aiPage?.layoutLockMode).toBe('txt2img');

    cleanup();
    onUpdateDraft.mockClear();
    const txt2imgDraft: ComicPageDraft = {
      ...baseDraft,
      aiPage: { ...baseDraft.aiPage, layoutLockMode: 'txt2img' },
    };
    render(
      <ComicInspectorStyleTab
        {...styleTabProps}
        onUpdateDraft={onUpdateDraft}
        draft={txt2imgDraft}
        positiveWarningTags={new Map()}
        positiveWarningCount={0}
        positiveOpen={false}
        onPositiveOpenChange={vi.fn()}
        negativeOpen={false}
        onNegativeOpenChange={vi.fn()}
        advancedOpen={false}
        onAdvancedOpenChange={vi.fn()}
      />,
    );
    const nextGroup = screen.getByRole('group', { name: '分镜方式' });
    expect(within(nextGroup).getByRole('button', { name: '按框线出图' }).getAttribute('aria-pressed')).toBe('false');
    expect(within(nextGroup).getByRole('button', { name: 'AI 自由排版' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(nextGroup).getByRole('button', { name: '按框线出图' }));
    expect(onUpdateDraft).toHaveBeenCalledTimes(1);
    const toInfill = onUpdateDraft.mock.calls[0][0] as (current: ComicPageDraft) => ComicPageDraft;
    expect(toInfill(txt2imgDraft).aiPage?.layoutLockMode).toBe('infill');
  });

  it('顶层只保留 2 档气泡方式，不再渲染创作模式、色彩模式与页面底色', () => {
    const onUpdateDraft = vi.fn();
    const onDialogueModeChange = vi.fn();
    render(
      <ComicInspectorStyleTab
        {...styleTabProps}
        onUpdateDraft={onUpdateDraft}
        onDialogueModeChange={onDialogueModeChange}
        draft={{ ...baseDraft, dialogueMode: 'clean-vector' }}
        positiveWarningTags={new Map()}
        positiveWarningCount={0}
        positiveOpen={false}
        onPositiveOpenChange={vi.fn()}
        negativeOpen={false}
        onNegativeOpenChange={vi.fn()}
        advancedOpen={false}
        onAdvancedOpenChange={vi.fn()}
      />,
    );
    expect(screen.queryByText('创作模式')).toBeNull();
    expect(screen.queryByText('色彩模式')).toBeNull();
    expect(screen.queryByText('页面底色')).toBeNull();
    expect(screen.queryByRole('button', { name: /逐格|AI 整页/ })).toBeNull();
    const bubbleGroup = screen.getByRole('group', { name: '气泡方式' });
    expect(within(bubbleGroup).getByRole('button', { name: '后期加气泡' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(bubbleGroup).getByRole('button', { name: 'AI 出气泡' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(within(bubbleGroup).getByRole('button', { name: 'AI 出气泡' }));
    expect(onDialogueModeChange).toHaveBeenCalledTimes(1);
    expect(onDialogueModeChange).toHaveBeenCalledWith('ai-bubble');
    expect(onUpdateDraft).not.toHaveBeenCalled();
  });

  it('高级生图参数折叠区顶部保留 V5 模型档位，并保留强制置空开关', () => {
    const onUpdateDraft = vi.fn();
    const onForceEmptySeedChange = vi.fn();
    render(
      <ComicInspectorStyleTab
        {...styleTabProps}
        onUpdateDraft={onUpdateDraft}
        onForceEmptySeedChange={onForceEmptySeedChange}
        draft={baseDraft}
        positiveWarningTags={new Map()}
        positiveWarningCount={0}
        positiveOpen={false}
        onPositiveOpenChange={vi.fn()}
        negativeOpen={false}
        onNegativeOpenChange={vi.fn()}
        advancedOpen
        onAdvancedOpenChange={vi.fn()}
      />,
    );
    const advancedSection = screen.getByRole('button', { name: /^高级生图参数/ }).closest('section') as HTMLElement;
    const modelGroup = within(advancedSection).getByRole('group', { name: 'V5 模型档位' });
    const qualityLabel = within(advancedSection).getByText('质量预设');
    expect(modelGroup.compareDocumentPosition(qualityLabel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(modelGroup).getByRole('button', { name: 'High' })).toBeTruthy();
    expect(within(modelGroup).getByRole('button', { name: 'Curated' })).toBeTruthy();
    expect(within(modelGroup).getByRole('button', { name: 'Medium (14步)' })).toBeTruthy();
    expect(within(advancedSection).queryByRole('button', { name: /High \(23步\)/ })).toBeNull();

    const forceEmpty = within(advancedSection).getByRole('switch', { name: '强制置空' });
    expect(forceEmpty.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(forceEmpty);
    expect(onForceEmptySeedChange).toHaveBeenCalledWith(true);
  });

  it('按框线出图禁用选择和清除，保留已选画风供切回自由排版时使用', () => {
    const onUpdateDraft = vi.fn();
    const draft: ComicPageDraft = {
      ...baseDraft,
      characterReferences: {
        enabled: true,
        slots: [{ assetId: 'ink', assetName: '水墨', type: 'style', strength: 1, fidelity: 1 }],
      },
    };
    const { rerender } = render(<ComicReferenceField draft={draft} onUpdateDraft={onUpdateDraft} />);
    const button = screen.getByRole('button', { name: '选择精准参考' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText('仅 AI 自由排版可用')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '清除精准参考' })).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    fireEvent.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onUpdateDraft).not.toHaveBeenCalled();

    rerender(<ComicReferenceField draft={{ ...draft, aiPage: freeDraft.aiPage }} onUpdateDraft={onUpdateDraft} />);
    expect(screen.getByRole('img', { name: '水墨' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '清除精准参考' })).toBeTruthy();
  });

  it('自由排版用图库图片作画风，仅写回画风槽，隐藏角色、服装与跨模式复制入口', async () => {
    // 虚拟画廊需有可用宽度才会渲染首屏。
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(680);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 680, 600));
    const onUpdateDraft = vi.fn();
    const draft: ComicPageDraft = {
      ...freeDraft,
      characterReferences: {
        enabled: true,
        slots: [
          { assetId: 'char', assetName: '女主', type: 'character', strength: 1, fidelity: 1 },
          { assetId: 'misc', assetName: '混合', type: 'character_style', strength: 1, fidelity: 1 },
          { assetId: 'coat', assetName: '外套', type: 'costume', strength: 1, fidelity: 1 },
        ],
      },
    };
    const { rerender } = render(<ComicReferenceField draft={draft} onUpdateDraft={onUpdateDraft} />);
    expect(screen.queryByRole('img')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '选择精准参考' }));
    const picker = within(screen.getByRole('dialog', { name: '全局画风参考' }));
    expect(picker.queryByRole('tab', { name: /角色|服装/ })).toBeNull();
    fireEvent.click(await picker.findByRole('button', { name: '水墨' }));
    const apply = onUpdateDraft.mock.calls[0][0] as (current: ComicPageDraft) => ComicPageDraft;
    const next = apply(draft);
    expect(next.characterReferences).toEqual({
      enabled: true,
      slots: [expect.objectContaining({ assetId: 'ref', type: 'style', strength: 0.6, fidelity: 0.8 })],
    });
    expect(apply(baseDraft)).toBe(baseDraft);
    rerender(<ComicReferenceField draft={next} onUpdateDraft={onUpdateDraft} />);
    expect(picker.queryByRole('radiogroup', { name: '参考类型' })).toBeNull();
    expect(picker.queryByRole('button', { name: '添加副本' })).toBeNull();
    fireEvent.click(picker.getByRole('button', { name: '详情：水墨' }));
    expect(picker.queryByRole('group', { name: '适用模式' })).toBeNull();
    rerender(<ComicReferenceField draft={baseDraft} onUpdateDraft={onUpdateDraft} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('自由排版可查看并重新选择已停用的画风', () => {
    const draft: ComicPageDraft = {
      ...freeDraft,
      characterReferences: {
        enabled: false,
        slots: [{ assetId: 'solo', assetName: '纸纹', type: 'style', strength: 1, fidelity: 1 }],
      },
    };
    render(<ComicReferenceField draft={draft} onUpdateDraft={vi.fn()} />);
    expect(screen.getByText('已停用')).toBeTruthy();
    expect(screen.getByRole('img', { name: '纸纹' })).toBeTruthy();
    expect((screen.getByRole('button', { name: '选择精准参考' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('缩略图加载失败后显示温和占位且保留清除操作', () => {
    const onUpdateDraft = vi.fn();
    const draft: ComicPageDraft = {
      ...freeDraft,
      characterReferences: {
        enabled: true,
        slots: [{ assetId: 'broken', assetName: '失效参考', type: 'style', strength: 1, fidelity: 1 }],
      },
    };
    const { container } = render(<ComicReferenceField draft={draft} onUpdateDraft={onUpdateDraft} />);
    const card = container.querySelector('[data-comic-reference="precise"]') as HTMLElement;
    fireEvent.error(card.querySelector('img')!);
    fireEvent.error(card.querySelector('img')!);
    expect(card.querySelector('img')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '清除精准参考' }));
    expect(onUpdateDraft).toHaveBeenCalledTimes(1);
    const updater = onUpdateDraft.mock.calls[0][0] as (current: ComicPageDraft) => ComicPageDraft;
    expect(updater(draft).characterReferences).toBeUndefined();
    expect(onUpdateDraft.mock.calls[0][1]).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

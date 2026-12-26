// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComicInspectorStyleTab } from '../../components/comic/ComicInspectorStyleTab';
import { ComicReferenceField } from '../../components/comic/ComicReferenceField';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import type { ComicBookCastMember, ComicPageDraft } from '../../services/comic/comicTypes';

const baseDraft = createInitialComicDraft();

const styleTabProps = {
  chains: [],
  onApplyStyleChain: vi.fn(),
  onUpdateDraft: vi.fn(),
  onDialogueModeChange: vi.fn(),
  onSelectTab: vi.fn(),
};

const renderStyleTab = (
  overrides: Partial<React.ComponentProps<typeof ComicInspectorStyleTab>> = {},
) => render(
  <ComicInspectorStyleTab
    {...styleTabProps}
    draft={baseDraft}
    positiveWarningTags={new Map()}
    positiveWarningCount={0}
    positiveOpen={false}
    onPositiveOpenChange={vi.fn()}
    negativeOpen={false}
    onNegativeOpenChange={vi.fn()}
    advancedOpen={false}
    onAdvancedOpenChange={vi.fn()}
    {...overrides}
  />,
);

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

  it('精准参考未选图时不渲染冗余小标题并保持紧凑单行入口', () => {
    render(<ComicReferenceField draft={baseDraft} onUpdateDraft={vi.fn()} />);
    expect(screen.queryByText('参考选择')).toBeNull();
    expect(screen.getByRole('button', { name: '选择精准参考' })).toBeTruthy();
    expect(screen.getByText('未选择参考图')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '清除精准参考' })).toBeNull();
  });

  it('已选精准参考时展示缩略图条、单张名称与类型、+N 溢出及停用降权', () => {
    const slots = Array.from({ length: 7 }, (_, index) => ({
      assetId: `ref-${index + 1}`,
      assetName: `参考 ${index + 1}`,
      type: index === 0 ? 'character' as const : 'style' as const,
      strength: 1,
      fidelity: 1,
    }));
    const { container, rerender } = render(
      <ComicReferenceField
        draft={{ ...baseDraft, characterReferences: { enabled: true, slots } }}
        onUpdateDraft={vi.fn()}
      />,
    );
    expect(screen.queryByText('参考选择')).toBeNull();
    expect(screen.getByText('已选 7 张')).toBeTruthy();
    const card = container.querySelector('[data-comic-reference="precise"]') as HTMLElement;
    expect(card.querySelectorAll('img')).toHaveLength(5);
    expect(within(card).getByText('+2')).toBeTruthy();
    expect(within(card).getByTitle('参考 1 · 角色')).toBeTruthy();
    expect(within(card).getByTitle('参考 2 · 画风')).toBeTruthy();
    expect(within(card).queryByText('参考 1')).toBeNull();
    const firstImage = card.querySelector('img')!;
    expect(decodeURIComponent(firstImage.getAttribute('src') || '')).toContain('/api/character-references/ref-1/thumbnail');

    const singleDraft: ComicPageDraft = {
      ...baseDraft,
      characterReferences: {
        enabled: true,
        slots: [{ assetId: 'solo', assetName: '银发女主', type: 'character', strength: 1, fidelity: 1 }],
      },
    };
    rerender(<ComicReferenceField draft={singleDraft} onUpdateDraft={vi.fn()} />);
    const singleCard = container.querySelector('[data-comic-reference="precise"]') as HTMLElement;
    expect(singleCard.querySelectorAll('img')).toHaveLength(1);
    expect(within(singleCard).getByText('银发女主')).toBeTruthy();
    expect(within(singleCard).getByText('角色')).toBeTruthy();

    rerender(
      <ComicReferenceField
        draft={{ ...singleDraft, characterReferences: { enabled: false, slots: singleDraft.characterReferences!.slots } }}
        onUpdateDraft={vi.fn()}
      />,
    );
    const disabledCard = container.querySelector('[data-comic-reference="precise"]') as HTMLElement;
    expect(within(disabledCard).getByText('已停用')).toBeTruthy();
    expect(disabledCard.querySelector('.opacity-45.grayscale')).toBeTruthy();
  });

  it('缩略图加载失败后显示温和占位且保留清除操作', () => {
    const onUpdateDraft = vi.fn();
    const draft: ComicPageDraft = {
      ...baseDraft,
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
    expect(card.querySelectorAll('svg').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '清除精准参考' }));
    expect(onUpdateDraft).toHaveBeenCalledTimes(1);
    const updater = onUpdateDraft.mock.calls[0][0] as (current: ComicPageDraft) => ComicPageDraft;
    expect(updater(draft).characterReferences).toBeUndefined();
    expect(onUpdateDraft.mock.calls[0][1]).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders book cast chips and wires toggle, select-all, clear and book spec callbacks', () => {
    const onToggleCastReference = vi.fn();
    const onApplyAllCastReferences = vi.fn();
    const onOpenBookSpec = vi.fn();
    const members: ComicBookCastMember[] = [
      {
        id: 'cast-1',
        label: '银发女主',
        prompt: 'silver hair',
        reference: { assetId: 'asset-1', type: 'character', strength: 1, fidelity: 1 },
      },
      {
        id: 'cast-2',
        label: '黑发少年',
        prompt: 'black hair',
        reference: { assetId: 'asset-2', type: 'character', strength: 1, fidelity: 1 },
      },
      { id: 'cast-3', label: '待绑角色', prompt: 'no ref' },
    ];
    const draft: ComicPageDraft = {
      ...baseDraft,
      characterReferences: {
        enabled: true,
        slots: [{ assetId: 'asset-1', assetName: '女主参考', type: 'character', strength: 1, fidelity: 1 }],
      },
    };
    const { container } = renderStyleTab({
      draft,
      bookCastMembers: members,
      onToggleCastReference,
      onApplyAllCastReferences,
      onOpenBookSpec,
    });

    expect(screen.getByText('本话角色')).toBeTruthy();
    const castBlock = container.querySelector('[data-comic-cast-members]') as HTMLElement;
    const assembledChip = within(castBlock).getByRole('button', { name: '银发女主' });
    const idleChip = within(castBlock).getByRole('button', { name: '黑发少年' });
    expect(assembledChip.getAttribute('aria-pressed')).toBe('true');
    expect(idleChip.getAttribute('aria-pressed')).toBe('false');
    expect(assembledChip.getAttribute('data-control-size')).toBe('compact');
    const imageSources = Array.from(castBlock.querySelectorAll('img')).map(
      img => decodeURIComponent(img.getAttribute('src') || ''),
    );
    expect(imageSources).toHaveLength(2);
    expect(imageSources[0]).toContain('/api/character-references/asset-1/thumbnail');
    expect(imageSources[1]).toContain('/api/character-references/asset-2/thumbnail');

    fireEvent.click(idleChip);
    expect(onToggleCastReference).toHaveBeenCalledTimes(1);
    expect(onToggleCastReference).toHaveBeenCalledWith(members[1]);

    const unboundChip = within(castBlock).getByRole('button', { name: '待绑角色：尚未绑定参考图' });
    expect(unboundChip.getAttribute('title')).toBe('尚未绑定参考图，点击到作品规格中绑定');
    fireEvent.click(unboundChip);
    expect(onOpenBookSpec).toHaveBeenCalledTimes(1);

    fireEvent.click(within(castBlock).getByRole('button', { name: '全选参考' }));
    expect(onApplyAllCastReferences).toHaveBeenLastCalledWith([members[0], members[1]]);
    fireEvent.click(within(castBlock).getByRole('button', { name: '清空' }));
    expect(onApplyAllCastReferences).toHaveBeenLastCalledWith([]);
    expect(onApplyAllCastReferences).toHaveBeenCalledTimes(2);
  });

  it('does not render the book cast block when no cast members are configured', () => {
    for (const bookCastMembers of [undefined, [] as ComicBookCastMember[]]) {
      cleanup();
      renderStyleTab({ bookCastMembers });
      expect(screen.queryByText('本话角色')).toBeNull();
      expect(document.querySelector('[data-comic-cast-members]')).toBeNull();
    }
  });

  it('shows select-all and clear only when at least two cast members have bound references', () => {
    const draft: ComicPageDraft = {
      ...baseDraft,
      characterReferences: {
        enabled: true,
        slots: [{ assetId: 'asset-1', assetName: '女主参考', type: 'character', strength: 1, fidelity: 1 }],
      },
    };
    renderStyleTab({
      draft,
      bookCastMembers: [
        {
          id: 'cast-1',
          label: '银发女主',
          prompt: 'silver hair',
          reference: { assetId: 'asset-1', type: 'character', strength: 1, fidelity: 1 },
        },
        { id: 'cast-2', label: '黑发少年', prompt: 'black hair' },
      ],
    });
    expect(screen.getByRole('button', { name: '银发女主' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: '全选参考' })).toBeNull();
    expect(screen.queryByRole('button', { name: '清空' })).toBeNull();
  });
});

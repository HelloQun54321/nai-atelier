// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComicInspector } from '../../components/comic/ComicInspector';
import { ComicBreakoutDialog } from '../../components/comic/ComicBreakoutDialog';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import type { ComicBreakoutLayer, ComicPanel } from '../../services/comic/comicTypes';

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setupPage() {
  const draft = createInitialComicDraft('classic-4-121', { newPageLayout: 'classic-4-121' });
  draft.panels[1].prompt = 'rain';
  const noop = () => {};
  return {
    draft, activeTab: 'panel', selection: { kind: 'panel', id: draft.panels[1].id },
    chains: [], activeTool: 'select', brushColor: '#fff', brushSize: 8,
    generatingMode: null, generatingPanelId: null, generationStageText: '', estimatedCost: 0,
    onSelectTab: noop, onSelect: noop, onQuickAddPanel: noop, onUpdateDraft: noop,
    onDialogueModeChange: noop, onApplyStyleChain: noop, onUpdatePanel: noop,
    onDeletePanel: noop, onBringPanelOrder: noop, onGeneratePage: vi.fn(),
    onGenerationPreview: vi.fn(), onRedrawPanel: vi.fn(), onCancelGeneration: noop,
    onUploadPageImage: noop, onSelectPageHistoryImage: noop, onRestoreOriginalPageImage: noop,
    onClearPageImage: noop, onUpdateBubble: noop, onDeleteBubble: noop, onUpdateText: noop,
    onDeleteText: noop, fontCatalog: { fonts: [], customFonts: [], serverReachable: false },
    downloadingFontId: null, onDownloadFont: noop, onDeleteFont: noop, onUploadCustomFont: noop, onBrushColorChange: noop,
    onBrushSizeChange: noop, onSelectTool: noop, onClearBrushStrokes: noop,
    breakoutActions: { onRegenerateBreakout: vi.fn(), onChangeBreakout: noop, onDeleteBreakout: noop },
  } satisfies React.ComponentProps<typeof ComicInspector>;
}

const button = (name: string) => screen.getByRole('button', { name });

describe('漫画生成范围', () => {
  it('空白页仅整页生成，成稿后预览与实际重绘都指向当前格，切格清理预览', () => {
    const props = setupPage();
    const { draft, onGenerationPreview, onRedrawPanel, onGeneratePage } = props;
    const { rerender } = render(<ComicInspector {...props} />);
    expect(screen.queryByRole('button', { name: /重绘/ })).toBeNull();
    fireEvent.mouseEnter(button('生成整页'));
    expect(onGenerationPreview).toHaveBeenLastCalledWith('page');
    fireEvent.mouseLeave(button('生成整页'));
    expect(onGenerationPreview).toHaveBeenLastCalledWith(null);
    fireEvent.click(button('生成整页'));
    expect(onGeneratePage).toHaveBeenCalledTimes(1);

    draft.aiPage.generatedPageImage = { url: '/page.png', width: draft.width, height: draft.height };
    rerender(<ComicInspector {...props} />);
    const redraw = button('重绘第 2 格');
    fireEvent.focus(redraw);
    expect(onGenerationPreview).toHaveBeenLastCalledWith({ panelId: draft.panels[1].id });
    fireEvent.blur(redraw);
    expect(onGenerationPreview).toHaveBeenLastCalledWith(null);
    fireEvent.pointerDown(redraw, { pointerType: 'touch' });
    expect(onGenerationPreview).toHaveBeenLastCalledWith({ panelId: draft.panels[1].id });
    fireEvent.pointerCancel(redraw);
    expect(onGenerationPreview).toHaveBeenLastCalledWith(null);
    expect(onRedrawPanel).not.toHaveBeenCalled();
    fireEvent.click(redraw);
    expect(onRedrawPanel).toHaveBeenCalledWith(draft.panels[1].id, 0.88);
    fireEvent.mouseEnter(redraw);
    rerender(<ComicInspector {...props} selection={{ kind: 'panel', id: draft.panels[0].id }} />);
    expect(onGenerationPreview).toHaveBeenLastCalledWith(null);
    fireEvent.mouseEnter(button('重新生成整页'));
    expect(onGenerationPreview).toHaveBeenLastCalledWith('page');
    fireEvent.click(button('重新生成整页'));
    expect(onGeneratePage).toHaveBeenCalledTimes(2);
    expect(onRedrawPanel).toHaveBeenCalledTimes(1);
  });

  it('普通六格一次生成，定位点超限拆页才预告两次', () => {
    const props = setupPage();
    const draft = createInitialComicDraft('grid-six');
    draft.globalBasePrompt = 'ink';
    const { rerender } = render(<ComicInspector {...props} draft={draft} />);
    expect(button('生成整页')).toBeTruthy();
    draft.panels = draft.panels.map(p => ({
      ...p, anchors: Array.from({ length: 3 }, (_, i) => ({
        id: p.id + '-' + i, kind: 'character' as const, label: '角色', prompt: 'hero',
        negativePrompt: '', enabled: true, x: 0.2 + i * 0.3, y: 0.5,
      })),
    }));
    rerender(<ComicInspector {...props} draft={{ ...draft }} />);
    fireEvent.click(button('生成整页 · 2 次'));
    expect(props.onGeneratePage).toHaveBeenCalledTimes(1);
    draft.aiPage.generatedPageImage = { url: '/p.png', width: draft.width, height: draft.height };
    rerender(<ComicInspector {...props} draft={draft} />);
    expect(button('重新生成整页 · 2 次')).toBeTruthy();
    expect(button('重绘第 1 格')).toBeTruthy();
    rerender(<ComicInspector {...props} />);
    expect(button('生成整页')).toBeTruthy();
  });

  function StatefulInspector(props: React.ComponentProps<typeof ComicInspector>) {
    const [draft, setDraft] = React.useState(props.draft);
    return <ComicInspector {...props} draft={draft}
      onUpdatePanel={(id: string, apply: (panel: ComicPanel) => ComicPanel) =>
        setDraft(page => ({ ...page, panels: page.panels.map(panel => panel.id === id ? apply(panel) : panel) }))} />;
  }

  it('强度保存在目标格，跨格不带入清空重画状态，菜单和主操作一致', () => {
    const props = setupPage();
    props.draft.aiPage.generatedPageImage = { url: '/page.png', width: 832, height: 1216 };
    const { rerender } = render(<StatefulInspector {...props} />);
    const slider = () => screen.getByRole('slider', { name: '重绘强度' }) as HTMLInputElement;
    fireEvent.change(slider(), { target: { value: '0.97' } });
    expect(button('重绘第 2 格')).toBeTruthy();
    fireEvent.change(slider(), { target: { value: '0.98' } });
    fireEvent.click(button('重画第 2 格'));
    expect(props.onRedrawPanel).toHaveBeenLastCalledWith(props.draft.panels[1].id, 0.98);
    rerender(<StatefulInspector {...props} selection={{ kind: 'panel', id: props.draft.panels[0].id }} />);
    expect(slider().valueAsNumber).toBe(0.88);
    rerender(<StatefulInspector {...props} />);
    expect(slider().valueAsNumber).toBe(0.98);
    fireEvent.click(button('分镜格更多操作'));
    expect(within(screen.getByRole('dialog', { name: '分镜格操作' })).getByRole('button', { name: '重画第 2 格' })).toBeTruthy();
  });

  it('窄屏画格菜单沿用当前重绘强度，取消或确认后清理预览', () => {
    vi.stubGlobal('innerWidth', 375);
    const props = setupPage();
    const { draft, onGenerationPreview, onRedrawPanel } = props;
    draft.aiPage.generatedPageImage = { url: '/page.png', width: draft.width, height: draft.height };
    render(<StatefulInspector {...props} />);
    fireEvent.change(screen.getByRole('slider', { name: '重绘强度' }), { target: { value: '0.73' } });
    const openMenu = () => {
      fireEvent.click(button('分镜格更多操作'));
      const menu = screen.getByRole('dialog', { name: '分镜格操作' });
      return within(menu).getByRole('button', { name: '重绘第 2 格' });
    };
    fireEvent.mouseEnter(openMenu());
    expect(onGenerationPreview).toHaveBeenLastCalledWith({ panelId: draft.panels[1].id });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onGenerationPreview).toHaveBeenLastCalledWith(null);
    expect(onRedrawPanel).not.toHaveBeenCalled();
    fireEvent.click(openMenu());
    expect(onRedrawPanel).toHaveBeenCalledWith(draft.panels[1].id, 0.73);
    expect(onGenerationPreview).toHaveBeenLastCalledWith(null);
  });

  it('前景重生成只操作所属格的前景，所属格丢失也不触发整页生成', () => {
    const props = setupPage();
    const { draft, breakoutActions, onGenerationPreview, onGeneratePage } = props;
    const layer: ComicBreakoutLayer = {
      id: 'foreground', homePanelId: draft.panels[1].id, imageUrl: '/foreground.png',
      x: 0.5, y: 0.5, scale: 1, rotation: 0, rimMode: 'smart', rimWidthPx: 2.5, prompt: 'cat',
    };
    draft.aiPage.breakoutLayers = [layer];
    const selection = { kind: 'breakout', id: layer.id } as const;
    const { rerender } = render(<ComicInspector {...props} selection={selection} />);
    fireEvent.mouseEnter(button('重新生成破格前景'));
    fireEvent.click(button('重新生成破格前景'));
    expect(breakoutActions.onRegenerateBreakout).toHaveBeenCalledWith(layer);
    expect(onGenerationPreview).toHaveBeenCalledWith({ breakoutId: layer.id });
    expect(onGenerationPreview).not.toHaveBeenCalledWith('page');
    fireEvent.mouseEnter(button('删除破格前景'));
    expect(onGenerationPreview).toHaveBeenLastCalledWith({ breakoutId: layer.id, danger: true });
    const orphaned = { ...draft, panels: [{ ...draft.panels[0], prompt: 'sky' }] };
    rerender(<ComicInspector {...props} draft={orphaned} selection={selection} />);
    fireEvent.click(button('重新生成破格前景'));
    expect(breakoutActions.onRegenerateBreakout).toHaveBeenCalledTimes(1);
    expect(onGeneratePage).not.toHaveBeenCalled();
  });

  it('角色入口带入正负词，主动勾选后才排除对应定位点', () => {
    const onSubmit = vi.fn();
    const anchor = { kind: 'character' as const, id: 'hero', enabled: true, label: '勇者', x: 0.5, y: 0.5, prompt: 'swordsman', negativePrompt: 'hat' };
    render(<ComicBreakoutDialog panelNumber={1} sourceAnchor={anchor} anchors={[anchor, { ...anchor, id: 'other' }]}
      busy={false} progress="" cast={[]} onSubmit={onSubmit} onClose={vi.fn()} onStop={vi.fn()} />);
    const checkbox = screen.getByRole('checkbox', { name: '重绘底格时排除「勇者」' });
    expect((checkbox as HTMLInputElement).checked).toBe(false);
    fireEvent.click(checkbox);
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(button('生成透明前景'));
    expect(onSubmit).toHaveBeenCalledWith({ prompt: 'swordsman', negativePrompt: 'hat', excludeAnchorIdsOnRedraw: ['hero'] });
  });

  it('角色短词与原词仅部分重合时也能完整带入，重复点选不叠词', () => {
    const onSubmit = vi.fn();
    render(<ComicBreakoutDialog
      panelNumber={2} initial={{ prompt: 'catgirl' }} busy={false} progress=""
      cast={[{ id: 'cat', label: '斑点', prompt: 'cat', negativePrompt: 'collar' }]}
      onSubmit={onSubmit} onClose={vi.fn()} onStop={vi.fn()}
    />);
    fireEvent.click(button('斑点'));
    fireEvent.click(button('斑点'));
    fireEvent.click(button('生成透明前景'));
    expect(onSubmit).toHaveBeenCalledWith({ prompt: 'cat, catgirl', negativePrompt: 'collar' });
  });
});

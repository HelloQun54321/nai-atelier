// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ComicCanvas } from '../../components/comic/ComicCanvas';
import { createInitialComicDraft, getPanelWorldPoints, rectToPolygon } from '../../services/comic/comicGeometry';
import * as renderer from '../../services/comic/comicBreakoutRenderer';
import type { ComicBreakoutLayer } from '../../services/comic/comicTypes';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderCanvas(options: Partial<React.ComponentProps<typeof ComicCanvas>> = {}, rotation = 0) {
  const draft = createInitialComicDraft('classic-4-121', { newPageLayout: 'single-frame' });
  draft.width = draft.height = 1000;
  const panel = { ...draft.panels[0], points: rectToPolygon(0.1, 0.1, 0.4, 0.4), rotation };
  draft.panels = [panel];
  let current = panel;
  const add = vi.fn();
  const commit = vi.fn();
  const noop = () => {};
  const canvas = (
    <ComicCanvas
      draft={draft}
      activeTool="select"
      selection={{ kind: 'panel', id: panel.id }}
      zoom={1}
      brushColor="#000000"
      brushSize={1}
      brushOpacity={1}
      onSelect={noop}
      onZoomChange={noop}
      onZoomFit={noop}
      onToggleSnap={noop}
      onUpdatePanel={(_, update) => { current = update(current); }}
      onBatchUpdatePanels={updates => {
        const next = updates.find(update => update.id === panel.id);
        if (next) current = { ...current, points: next.points };
      }}
      onCommitPanelEdit={commit}
      onAddPanel={add}
      onSliceAtLine={noop}
      onCommitStroke={noop}
      onAddBubbleAt={noop}
      onAddTextAt={noop}
      onMoveBubble={noop}
      onResizeBubble={noop}
      onEditBubbleText={noop}
      onMoveBubbleTail={noop}
      onMoveText={noop}
      onEditFreeText={noop}
      {...options}
    />
  );
  const { rerender } = render(canvas);
  const update = (props: Partial<React.ComponentProps<typeof ComicCanvas>>) => rerender(React.cloneElement(canvas, props));
  const stage = screen.getByRole('application');
  vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, draft.width, draft.height));
  function pointer(type: 'down' | 'move' | 'up', x: number, y: number, target = stage) {
    fireEvent(target, new MouseEvent('pointer' + type, { bubbles: true, button: 0, clientX: x, clientY: y }));
  }
  return { stage, panel, pointer, add, commit, update, points: () => getPanelWorldPoints(current, draft.width, draft.height) };
}

describe('漫画画布纸边拖动', () => {
  it('单击、轻微抖动和无位移的手柄只做选择，不开启基线或触发松手避让', () => {
    const onSelect = vi.fn();
    const onBeginPanelDrag = vi.fn();
    const onUpdatePanel = vi.fn();
    const { panel, pointer, commit } = renderCanvas({ onSelect, onBeginPanelDrag, onUpdatePanel });
    pointer('down', 300, 300);
    pointer('move', 301, 301);
    pointer('up', 301, 301);
    expect(onSelect).toHaveBeenCalledWith({ kind: 'panel', id: panel.id });
    pointer('down', 100, 100, screen.getByRole('button', { name: '拖动第 1 个角缩放画格' }));
    pointer('up', 100, 100);
    expect(onUpdatePanel).not.toHaveBeenCalled();
    expect(onBeginPanelDrag).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();

    pointer('down', 300, 300);
    pointer('move', 500, 400);
    pointer('move', 540, 400);
    pointer('up', 540, 400);
    expect(onBeginPanelDrag).toHaveBeenCalledTimes(1);
    expect(onBeginPanelDrag.mock.invocationCallOrder[0]).toBeLessThan(onUpdatePanel.mock.invocationCallOrder[0]);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(panel.id);
  });

  it('整边越过页边距可出血，往回拖解除吸附，松手只提交一次', () => {
    const { pointer, points, commit } = renderCanvas();
    pointer('down', 300, 100, screen.getByRole('button', { name: '拖动第 1 条边调大小' }));
    pointer('move', 300, 30);
    expect(points()[0].y).toBeCloseTo(0.04);
    pointer('move', 300, 18);
    expect(points().map(p => p.y)).toEqual([0, 0, 0.5, 0.5]);
    pointer('move', 300, 80);
    pointer('up', 300, 80);
    expect(points().map(p => p.y)).toEqual([0.08, 0.08, 0.5, 0.5]);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('矩形拖角同时贴合两条纸边，自由顶点只移动目标点', () => {
    const first = renderCanvas();
    first.pointer('down', 100, 100, screen.getByRole('button', { name: '拖动第 1 个角缩放画格' }));
    first.pointer('move', 18, 18);
    expect(first.points()).toEqual(rectToPolygon(0, 0, 0.5, 0.5));
    cleanup();
    const free = renderCanvas({ allowFreeVertexEdit: true });
    free.pointer('down', 100, 100, screen.getByRole('button', { name: '拖动第 1 个顶点调斜角' }));
    free.pointer('move', 18, 18);
    expect(free.points()).toEqual([{ x: 0, y: 0 }, ...rectToPolygon(0.1, 0.1, 0.4, 0.4).slice(1)]);
  });

  it('整格贴到右下纸角时保持原尺寸', () => {
    const { pointer, points } = renderCanvas();
    pointer('down', 300, 300);
    pointer('move', 785, 785);
    expect(points()).toEqual(rectToPolygon(0.6, 0.6, 0.4, 0.4));
  });

  it('旋转画格在纸面坐标吸附，保持另外三个顶点', () => {
    const { pointer, points } = renderCanvas({}, 90);
    pointer('down', 500, 100, screen.getByRole('button', { name: '拖动第 1 个顶点调斜角' }));
    pointer('move', 984, 16);
    const expected = [{ x: 1, y: 0 }, { x: 0.5, y: 0.5 }, { x: 0.1, y: 0.5 }, { x: 0.1, y: 0.1 }];
    points().forEach((pt, index) => {
      expect(pt.x).toBeCloseTo(expected[index].x);
      expect(pt.y).toBeCloseTo(expected[index].y);
    });
  });

  it('新画格允许起点和终点分别出血', () => {
    const { pointer, add } = renderCanvas({ activeTool: 'draw-panel' });
    pointer('down', 15, 15);
    pointer('move', 985, 985);
    pointer('up', 985, 985);
    expect(add).toHaveBeenCalledWith(rectToPolygon(0, 0, 1, 1), false);
  });
});

describe('画布就地嵌字', () => {
  function makeDraft() {
    const draft = createInitialComicDraft();
    draft.width = draft.height = 1000;
    draft.texts = [{
      id: 'word', x: 0.2, y: 0.3, text: '甲', writingMode: 'horizontal', fontSize: 32,
      color: '#111', strokeColor: '', rotation: 0, bold: true,
    }];
    draft.bubbles = [{
      id: 'bubble', x: 0.5, y: 0.6, width: 0.2, height: 0.1, shape: 'oval', text: '',
      writingMode: 'horizontal', fontSize: 32, hasTail: false, tailX: 0.52, tailY: 0.7,
      strokeWidth: 2, strokeColor: '#111', textColor: '#111', fillColor: '#fff', rotation: 0,
    }];
    return draft;
  }

  it('新气泡直接获得输入焦点，中文组词时不抢提交或退出，失焦只提交一次', () => {
    const draft = makeDraft();
    const onInlineEditClosed = vi.fn();
    const onEditBubbleText = vi.fn();
    renderCanvas({ draft, inlineEditRequest: { kind: 'bubble', id: 'bubble', token: 1 }, onInlineEditClosed, onEditBubbleText });
    const input = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('');
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: '第一句' } });
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onInlineEditClosed).not.toHaveBeenCalled();
    fireEvent.compositionEnd(input);
    fireEvent.blur(input);
    expect(onEditBubbleText).toHaveBeenCalledExactlyOnceWith('bubble', '第一句', true);
    expect(onInlineEditClosed).toHaveBeenCalledExactlyOnceWith(1);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('匹配文本全选，候选不打断编辑，可撤回候选并一次提交改写', () => {
    const draft = makeDraft();
    const onEditFreeText = vi.fn();
    const onUndo = vi.fn();
    renderCanvas({ draft, onEditFreeText, onUndo,
      inlineEditRequest: { kind: 'text', id: 'word', token: 2, candidates: ['乙', '甲', '乙'] } });
    const input = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect([input.value, input.selectionStart, input.selectionEnd]).toEqual(['甲', 0, 1]);
    fireEvent.click(screen.getByRole('button', { name: '乙' }));
    expect(input.value).toBe('乙');
    fireEvent.keyDown(input, { key: 'z', ctrlKey: true });
    expect(input.value).toBe('甲');
    expect(onUndo).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '丙' } });
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    expect(onEditFreeText).toHaveBeenCalledExactlyOnceWith('word', '丙', true);
  });

  it.each(['撤销放置', '取消输入', '切页', '目标已删除'])('%s 不把临时文字写回页面', action => {
    const draft = makeDraft();
    const onInlineEditClosed = vi.fn();
    const onEditFreeText = vi.fn();
    const onUndo = vi.fn();
    const { update } = renderCanvas({ draft, onEditFreeText, onInlineEditClosed, onUndo,
      inlineEditRequest: { kind: 'text', id: 'word', token: 3 } });
    const input = screen.getByRole('textbox');
    if (action === '撤销放置') {
      fireEvent.keyDown(input, { key: 'z', metaKey: true });
      expect(onUndo).toHaveBeenCalledOnce();
    } else {
      fireEvent.change(input, { target: { value: '草稿' } });
      if (action === '取消输入') fireEvent.keyDown(input, { key: 'Escape' });
      else if (action === '切页') update({ draft: { ...draft, id: 'next' } });
      else update({ draft: { ...draft, texts: [] } });
      expect(onUndo).not.toHaveBeenCalled();
    }
    expect(onEditFreeText).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(onInlineEditClosed).toHaveBeenCalledExactlyOnceWith(3);
  });

  it.each(['气泡', '文字'])('双击原有%s 进入编辑时不插入空的移动撤销记录', kind => {
    const draft = makeDraft();
    draft.bubbles[0].text = '原文';
    const move = vi.fn();
    const { pointer } = renderCanvas({ draft, onMoveBubble: move, onMoveText: move });
    const target = screen.getByText(kind === '气泡' ? '原文' : '甲');
    const [x, y] = kind === '气泡' ? [500, 600] : [200, 300];
    pointer('down', x, y, target);
    pointer('up', x, y);
    pointer('down', x, y, target);
    pointer('up', x, y);
    expect(screen.getByRole('textbox')).toBe(document.activeElement);
    expect(move).not.toHaveBeenCalled();
  });

  it('原泡区域再次点选只进入输入，不重复洗白', () => {
    const draft = makeDraft();
    draft.texts[0].fitBox = { cx: 0.2, cy: 0.3, width: 0.2, height: 0.1 };
    const onCleanBubbleAtPoint = vi.fn();
    const { pointer } = renderCanvas({ draft, activeTool: 'bubble-clean', onCleanBubbleAtPoint });
    pointer('down', 230, 320);
    pointer('up', 230, 320);
    expect(screen.getByRole('textbox')).toBe(document.activeElement);
    expect(onCleanBubbleAtPoint).not.toHaveBeenCalled();
  });

  it.each(['原泡', '普通文字', '忽略手工气泡', '关闭吸附'])('%s 拖动文字按可见中心吸附，松手只写一次', mode => {
    const draft = makeDraft();
    if (mode === '原泡') draft.texts[0].fitBox = { cx: 0.51, cy: 0.6, width: 0.18, height: 0.1 };
    if (mode === '忽略手工气泡') draft.dialogueMode = 'ai-bubble';
    if (mode === '关闭吸附') draft.snapEnabled = false;
    const onMoveText = vi.fn();
    const { pointer } = renderCanvas({ draft, onMoveText });
    pointer('down', 200, 300, screen.getByText('甲'));
    pointer('move', 400, 500);
    pointer('move', 504, 600);
    expect(onMoveText).not.toHaveBeenCalled();
    pointer('up', 504, 600);
    const expected = mode === '原泡' ? 0.51 : mode === '普通文字' ? 0.5 : 0.504;
    expect(onMoveText).toHaveBeenCalledExactlyOnceWith('word', expected, 0.6, true);
  });
});

describe('画格菜单与破格前景', () => {
  it('右键菜单按所选格 ID 发出出血与添加前景操作', () => {
    const onSetPanelBleed = vi.fn();
    const onAddBreakout = vi.fn();
    const { stage, panel } = renderCanvas({ onSetPanelBleed, onAddBreakout });
    fireEvent.contextMenu(stage, { clientX: 300, clientY: 300 });
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '向左出血' }));
    expect(onSetPanelBleed).toHaveBeenCalledWith(panel.id, 'left', true);
    fireEvent.click(screen.getByRole('menuitem', { name: '添加破格前景' }));
    expect(onAddBreakout).toHaveBeenCalledWith(panel.id);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it.each(['select', 'text'] as const)('只加载可见且有所属格的前景，安全模式覆盖画布，%s 工具按需响应', activeTool => {
    const draft = createInitialComicDraft();
    const layer: ComicBreakoutLayer = {
      id: 'primary', homePanelId: draft.panels[0].id, imageUrl: '/comic/foreground.png',
      x: 0.5, y: 0.5, scale: 1, rotation: 0, rimMode: 'smart', rimWidthPx: 2.5, prompt: '',
    };
    draft.aiPage.breakoutLayers = [
      { ...layer, id: 'hidden', visible: false },
      layer,
      { ...layer, id: 'orphan', homePanelId: 'missing' },
    ];
    const images: HTMLImageElement[] = [];
    vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLImageElement) {
      images.push(this);
    });
    const raster = vi.spyOn(renderer, 'renderComicBreakout').mockReturnValue(undefined);
    const { stage } = renderCanvas({ draft, activeTool, selection: null });
    expect(stage.getAttribute('data-safe-mode-canvas')).toBe('true');
    expect(images).toHaveLength(1);
    act(() => { images[0].dispatchEvent(new Event('load')); });
    const [, , rendered, host, , , , interactive] = raster.mock.calls[0];
    expect(rendered.id).toBe(layer.id);
    expect(host.id).toBe(layer.homePanelId);
    expect(interactive).toBe(activeTool === 'select');
  });
});

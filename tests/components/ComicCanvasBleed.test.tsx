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
  render(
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
    />,
  );
  const stage = screen.getByRole('application');
  vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, draft.width, draft.height));
  function pointer(type: 'down' | 'move' | 'up', x: number, y: number, target = stage) {
    fireEvent(target, new MouseEvent('pointer' + type, { bubbles: true, button: 0, clientX: x, clientY: y }));
  }
  return { stage, panel, pointer, add, commit, points: () => getPanelWorldPoints(current, draft.width, draft.height) };
}

describe('漫画画布纸边拖动', () => {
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

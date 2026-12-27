// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LocalGenItem } from '../../types';
import { useTrajectoryView } from '../../components/trajectory/useTrajectoryView';
import { useTrajectoryOrigins } from '../../components/chain/useTrajectoryOrigins';
import { createLabWorkspaceSession, LAB_DEFAULT_PARAMS } from '../../services/labWorkspace';
import { localHistory } from '../../services/localHistory';

const pic = (id: string, groupId: string, parentId?: string): LocalGenItem => ({
  id, prompt: 'clouds', imageUrl: '/image/' + id, params: LAB_DEFAULT_PARAMS, createdAt: Number(id),
  trajectory: { groupId, parentId },
});
const a = pic('1', 'first'), b = pic('2', 'second', '1'), c = pic('3', 'second', '1');
const onContinue = vi.fn(async () => true);

function useDraft(lastSaved?: LocalGenItem, preview?: LocalGenItem) {
  const [session, setSession] = useState(() => createLabWorkspaceSession('sky', 'sea', 'fog', LAB_DEFAULT_PARAMS, {}));
  const tracking = useTrajectoryOrigins(setSession);
  const mode = 'text-to-image';
  const view = useTrajectoryView({
    scope: 'playground', mode, active: false, history: [c, b, a], busy: false, hasQueued: false,
    origin: tracking.origins[mode], lastSaved, selection: tracking.selection, preview, fresh: session.trajectoryOrigins?.[mode] === null,
    onSetOrigin: item => tracking.choose(mode, item), onContinue, notify: vi.fn(),
  });
  return { tracking, view, session };
}

afterEach(() => { vi.restoreAllMocks(); onContinue.mockClear(); });

describe('浏览、生成与纠错互不代替', () => {
  it('浏览同组另一张不切起点，新起点与撤销只动当前模式的来源，草稿原样保留', () => {
    vi.spyOn(localHistory, 'getTrajectoryIds').mockResolvedValue(['1', '2', '3']);
    const { result, unmount } = renderHook(() => useDraft());
    const draft = result.current.session.textToImage;
    act(() => { result.current.tracking.choose('text-to-image', b); result.current.tracking.choose('inpaint', a); });
    act(() => result.current.view.show(c));
    expect(result.current.view.origin?.id).toBe('2');
    expect(result.current.view.selected?.id).toBe('3');
    act(() => result.current.view.startNew());
    expect(result.current.session.trajectoryOrigins).toEqual({ 'text-to-image': null, inpaint: '1' });
    expect(result.current.view.origin).toBeUndefined();
    expect(result.current.view.selected?.id).toBe('3');
    expect(result.current.view.canUndoStart).toBe(true);
    act(() => result.current.view.startNew());
    expect(result.current.view.selected?.id).toBe('2');
    expect(result.current.session.textToImage).toBe(draft);
    expect(onContinue).not.toHaveBeenCalled();
    unmount();
  });
  it('新图自动定位，比较中保留所选两图，关闭比较才跟随新图', async () => {
    vi.spyOn(localHistory, 'getTrajectoryIds').mockResolvedValue(['1', '2', '3']);
    const { result, rerender, unmount } = renderHook(({ saved }: { saved?: LocalGenItem }) => useDraft(saved),
      { initialProps: { saved: undefined as LocalGenItem | undefined } });
    act(() => result.current.view.show(a));
    act(() => result.current.tracking.choose('text-to-image', b));
    rerender({ saved: b });
    expect(result.current.view.selected?.id).toBe('2');
    act(() => { result.current.view.viewItem(a); result.current.view.setCompare([a, b]); });
    const lane = result.current.tracking.capture('text-to-image');
    const job = await lane.prepare({ payload: { model: 'model', action: 'generate', parameters: {} },
      history: { prompt: 'clouds', params: LAB_DEFAULT_PARAMS }, randomSeed: true, stream: false, approvedCost: 0 }, false);
    job.track('new-save');
    act(() => result.current.tracking.record('new-save', c));
    rerender({ saved: c });
    expect(result.current.view.selected?.id).toBe('1');
    expect(result.current.view.compare).toEqual([a, b]);
    act(() => result.current.view.setCompare([]));
    expect(result.current.view.selected?.id).toBe('3');
    expect(onContinue).not.toHaveBeenCalled();
    unmount();
  });
  it('浏览旧分支时从历史完整导入会自动定位新起点，再打开也不跳回旧预览', async () => {
    vi.spyOn(localHistory, 'getTrajectoryIds').mockResolvedValue(['1', '2', '3']);
    vi.spyOn(localHistory, 'getItemsByIds').mockResolvedValue([c]);
    const { result, unmount } = renderHook(() => useDraft(undefined, a));
    act(() => result.current.tracking.choose('text-to-image', b));
    act(() => result.current.view.show(a));
    expect(result.current.view.selected).toBe(a);
    await act(async () => result.current.tracking.choose('text-to-image', c.id));
    expect(result.current.view.selected).toEqual(c);
    act(() => result.current.view.viewItem(a));
    act(() => result.current.tracking.choose('text-to-image', c));
    expect(result.current.view.selected).toEqual(c);
    act(() => result.current.view.toggle());
    act(() => result.current.view.toggle());
    expect(result.current.view.selected).toEqual(c);
    unmount();
  });
  it('旧来源慢回执不得覆盖后来点名的历史图', async () => {
    const later = Promise.withResolvers<LocalGenItem[]>();
    vi.spyOn(localHistory, 'getItemsByIds').mockReturnValue(later.promise);
    const { result, unmount } = renderHook(() => useDraft());
    act(() => result.current.tracking.restore({ 'text-to-image': '1' }));
    act(() => result.current.tracking.choose('text-to-image', c));
    await act(async () => later.resolve([a]));
    expect(result.current.view.origin?.id).toBe('3');
    expect(result.current.session.trajectoryOrigins).toEqual({ 'text-to-image': '3' });
    unmount();
  });
});

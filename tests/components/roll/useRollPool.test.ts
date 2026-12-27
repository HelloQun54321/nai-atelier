// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useRollPool } from '../../../components/roll/useRollPool';
import type { RollPoolInput, RollPoolRequest, RollPoolResponse } from '../../../services/styleRollWorkflow';
import { rollFixture } from '../../fixtures/styleRoll';

const library = Array.from({ length: 5000 }, (_, n) => 'name_' + n);
const initial: RollPoolInput = { experiment: { ...rollFixture(), artists: [] }, library, options: {} };
afterEach(() => vi.unstubAllGlobals());

it('大词库只传一次，切换条件后丢弃已失效的统计和迟到的抽取结果', async () => {
  const messages: RollPoolRequest[] = [];
  let reply!: (data: RollPoolResponse) => void;
  const terminate = vi.fn();
  vi.stubGlobal('Worker', class {
    onmessage?: (ev: { data: RollPoolResponse }) => void;
    terminate = terminate;
    constructor() { reply = data => this.onmessage?.({ data }); }
    postMessage(data: RollPoolRequest) { messages.push(data); }
  });
  const view = renderHook(input => useRollPool(input), { initialProps: initial });
  expect(messages[0]).toMatchObject({ action: 'prepare', library });
  const summary = { possible: 24, fixed: 0, available: 5000, error: '' };
  act(() => reply({ revision: messages[0].revision, summary }));
  expect(view.result.current?.summary).toEqual(summary);
  const pending = view.result.current!.draw(4);
  const stale = expect(pending).rejects.toThrow('抽取条件已更新');
  expect(messages[1]).toMatchObject({ action: 'draw', count: 4 });
  view.rerender({ ...initial, options: { blockedTags: ['name_0'] } });
  await stale;
  expect(messages[2]).not.toHaveProperty('library');
  act(() => reply({ revision: messages[0].revision, summary }));
  expect(view.result.current).toBeUndefined();
  act(() => reply({ revision: messages[2].revision, summary: { ...summary, available: 4999 } }));
  expect(view.result.current?.summary.available).toBe(4999);
  view.unmount();
  expect(terminate).toHaveBeenCalledOnce();
});

it('无法启动线程时沿用同一个算法，保留原屏蔽和固定条件', async () => {
  vi.stubGlobal('Worker', class { constructor() { throw new Error('不可用'); } });
  const input = { ...initial, options: { blockedTags: ['name_0'] }, experiment: { ...initial.experiment, pinnedArtists: ['name_1'] } };
  const { result, unmount } = renderHook(() => useRollPool(input));
  expect(result.current?.summary).toMatchObject({ possible: 24, available: 4999, fixed: 1 });
  const candidates = await result.current!.draw(4);
  expect(candidates).toHaveLength(4);
  expect(candidates.every(item => item.tags.length === 4 && item.tags[0].tag === 'name_1' && item.tags.every(tag => tag.tag !== 'name_0'))).toBe(true);
  unmount();
});

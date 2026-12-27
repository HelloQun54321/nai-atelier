import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { GenerationMode, LabTrajectoryOrigins, LabWorkspaceSession, LocalGenItem } from '../../types';
import { isTrajectoryCoverId, validTrajectoryId } from '../../services/labTrajectory';
import { applyTrajectoryBranch } from '../../services/trajectoryBranch';
import { TrajectoryLane } from '../../services/trajectoryLane';
import { localHistory } from '../../services/localHistory';
import type { StyleCover } from './useStyleCover';

type Origins = Partial<Record<GenerationMode, LocalGenItem>>;
type Lane = { source?: string | null; lane: TrajectoryLane };

/** 浏览不改起点。每次指定来源都换一条独立队列，异步恢复和旧任务不能回写新起点。 */
export function useTrajectoryOrigins(setWorkspace: Dispatch<SetStateAction<LabWorkspaceSession>>, cover?: StyleCover) {
  const [origins, setOrigins] = useState<Origins>({});
  const [saved, setSaved] = useState<LocalGenItem>();
  const [selection, setSelection] = useState<{ mode: GenerationMode; id: string }>();
  const lanes = useRef(new Map<GenerationMode, Lane>());

  const persist = useCallback((mode: GenerationMode, source?: string | null) => {
    setWorkspace(current => current.trajectoryOrigins?.[mode] === source ? current : ({
      ...current, trajectoryOrigins: { ...current.trajectoryOrigins, [mode]: source },
    }));
  }, [setWorkspace]);

  const choose = useCallback((mode: GenerationMode, item?: LocalGenItem | string | null, restoring = false) => {
    const id = typeof item === 'string' ? item : item === null ? null : item?.id;
    const source = id === null || validTrajectoryId(id) ? id : undefined;
    const origin = typeof item === 'object' ? item : undefined;
    const lane = new TrajectoryLane(origin);
    lanes.current.set(mode, { source, lane });
    setOrigins(current => ({ ...current, [mode]: origin ?? undefined }));
    if (!restoring) {
      persist(mode, source);
      if (source) setSelection({ mode, id: source });
    }
    if (source && !origin) {
      const load = cover?.sourceId === source ? cover.load()
        : localHistory.getItemsByIds([source]).then(items => items.find(entry => entry.id === source));
      void lane.restore(load).then(applied => {
        if (!applied || lanes.current.get(mode)?.lane !== lane) return;
        if (lane.origin?.id !== source) {
          lanes.current.get(mode)!.source = lane.origin?.id;
          persist(mode, lane.origin?.id);
        }
        setOrigins(current => ({ ...current, [mode]: lane.origin ?? undefined }));
      });
    }
  }, [persist, cover]);

  const restore = useCallback((ids?: LabTrajectoryOrigins, independentDraft = false) => {
    lanes.current.clear();
    setOrigins({});
    setSaved(undefined);
    setSelection(undefined);
    if (independentDraft && ids?.['text-to-image'] === undefined) choose('text-to-image', undefined, true);
    if (ids) for (const mode of Object.keys(ids) as GenerationMode[]) {
      const id = ids[mode];
      if (isTrajectoryCoverId(id)) {
        if (cover && id === cover.fallback.id) choose(mode, cover.fallback, true);
        else persist(mode);
      } else choose(mode, id, true);
    }
  }, [choose, cover, persist]);

  useEffect(() => {
    // 换封面不迁移任何历史节点。原来明确选用旧封面的草稿保留内容，不冒认新图为底图。
    for (const [mode, { source }] of lanes.current) {
      if (isTrajectoryCoverId(source) && source !== cover?.fallback.id) choose(mode);
    }
  }, [cover?.fallback.id, choose]);

  useEffect(() => {
    if (typeof localHistory.subscribe !== 'function') return;
    return localHistory.subscribe(change => {
      if (change.type === 'trajectory' && change.branch) {
        for (const [mode, { lane }] of lanes.current) {
          if (!lane.origin) continue;
          const updated = applyTrajectoryBranch(lane.origin, change.branch);
          if (updated === lane.origin) continue;
          lane.origin = updated;
          setOrigins(current => ({ ...current, [mode]: updated }));
        }
        return;
      }
      if (!['delete', 'move', 'clear', 'cleanup', 'purge'].includes(change.type)) return;
      const removed = new Set(change.completedIds ?? (change.id ? [change.id] : []));
      for (const [mode, { source }] of lanes.current) {
        if (source && !isTrajectoryCoverId(source) && (removed.has(source) || (change.type === 'clear' && !removed.size))) {
          choose(mode, source === cover?.sourceId ? cover.fallback : undefined);
        }
      }
    });
  }, [choose, cover?.sourceId, cover?.fallback]);

  const record = useCallback((token: string, item: LocalGenItem) => {
    const mode = item.edit?.operation ?? 'text-to-image';
    const active = lanes.current.get(mode);
    if (!active?.lane.record(token, item)) return;
    active.source = item.id;
    setOrigins(current => ({ ...current, [mode]: item }));
    persist(mode, item.id);
    setSaved(item);
  }, [persist]);

  // 尚未指定来源的文生图以封面起步。浏览、另起路线、导入和编辑模式的独立底图不受影响。
  const capture = useCallback((mode: GenerationMode) => {
    if (!lanes.current.has(mode)) {
      const initial = mode === 'text-to-image' ? cover : undefined;
      const lane = new TrajectoryLane(initial?.item);
      if (initial && !initial.item) void lane.restore(initial.load());
      lanes.current.set(mode, { source: initial?.item?.id ?? initial?.sourceId, lane });
    }
    return lanes.current.get(mode)!.lane;
  }, [cover]);

  const visible = cover && !('text-to-image' in origins) ? { ...origins, 'text-to-image': cover.item } : origins;
  return { origins: visible, choose, restore, record, capture, saved, selection };
}

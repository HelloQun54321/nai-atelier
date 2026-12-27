import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { GenerationMode, LabTrajectoryOrigins, LabWorkspaceSession, LocalGenItem } from '../../types';
import { validTrajectoryId } from '../../services/labTrajectory';
import { applyTrajectoryBranch } from '../../services/trajectoryBranch';
import { TrajectoryLane } from '../../services/trajectoryLane';
import { localHistory } from '../../services/localHistory';

type Origins = Partial<Record<GenerationMode, LocalGenItem>>;
type Lane = { source?: string | null; lane: TrajectoryLane };

/** 浏览不改起点。每次指定来源都换一条独立队列，异步恢复和旧任务不能回写新起点。 */
export function useTrajectoryOrigins(setWorkspace: Dispatch<SetStateAction<LabWorkspaceSession>>) {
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
    setOrigins(current => current[mode] === (origin ?? undefined) ? current : { ...current, [mode]: origin ?? undefined });
    if (!restoring) {
      persist(mode, source);
      if (source) setSelection({ mode, id: source });
    }
    if (source && !origin) {
      const load = localHistory.getItemsByIds([source]).then(items => items.find(entry => entry.id === source));
      void lane.restore(load).then(applied => {
        if (!applied || lanes.current.get(mode)?.lane !== lane) return;
        if (!lane.origin) {
          lanes.current.get(mode)!.source = undefined;
          persist(mode);
        }
        setOrigins(current => ({ ...current, [mode]: lane.origin ?? undefined }));
      });
    }
  }, [persist]);

  const restore = useCallback((ids?: LabTrajectoryOrigins) => {
    lanes.current.clear();
    setOrigins({});
    setSaved(undefined);
    setSelection(undefined);
    if (ids) for (const mode of Object.keys(ids) as GenerationMode[]) choose(mode, ids[mode], true);
  }, [choose]);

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
        if (source && (removed.has(source) || (change.type === 'clear' && !removed.size))) choose(mode);
      }
    });
  }, [choose]);

  const record = useCallback((token: string, item: LocalGenItem) => {
    const mode = item.edit?.operation ?? 'text-to-image';
    const active = lanes.current.get(mode);
    if (!active?.lane.record(token, item)) return;
    active.source = item.id;
    setOrigins(current => ({ ...current, [mode]: item }));
    persist(mode, item.id);
    setSaved(item);
  }, [persist]);

  const capture = useCallback((mode: GenerationMode) => {
    if (!lanes.current.has(mode)) lanes.current.set(mode, { lane: new TrajectoryLane() });
    return lanes.current.get(mode)!.lane;
  }, []);

  return { origins, choose, restore, record, capture, saved, selection };
}

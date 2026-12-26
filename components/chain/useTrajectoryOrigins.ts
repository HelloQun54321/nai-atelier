import { useCallback, useEffect, useRef, useState } from 'react';
import type { GenerationMode, LocalGenItem } from '../../types';
import type { GenerationJobDescriptor } from '../../worker/generationJobs.mjs';
import { withTrajectory } from '../../services/labTrajectory';
import { createUuid } from '../../services/id';

type Origins = Partial<Record<GenerationMode, LocalGenItem>>;

/** 浏览高亮和生成起点独立。按工作区、模式隔离，旧排队任务完成时不能抢走后来指定的起点。 */
export function useTrajectoryOrigins(scope: string) {
  const [origins, setOrigins] = useState<Origins>({});
  const revisions = useRef(new Map<GenerationMode, number>());
  const jobs = useRef(new Map<string, number>());

  useEffect(() => {
    revisions.current.clear();
    jobs.current.clear();
    setOrigins({});
  }, [scope]);

  const choose = useCallback((mode: GenerationMode, item?: LocalGenItem) => {
    revisions.current.set(mode, (revisions.current.get(mode) ?? 0) + 1);
    setOrigins(current => ({ ...current, [mode]: item }));
  }, []);

  const record = useCallback((token: string, item: LocalGenItem) => {
    const mode = item.edit?.operation ?? 'text-to-image';
    const revision = jobs.current.get(token);
    if (!item.trajectory || (revision ?? 0) !== (revisions.current.get(mode) ?? 0)) return;
    setOrigins(current => ({ ...current, [mode]: item }));
  }, []);

  const prepare = async (descriptor: GenerationJobDescriptor, assistant: boolean) => {
    const mode = descriptor.history.edit?.operation ?? 'text-to-image';
    const previous = origins[mode];
    const revision = revisions.current.get(mode) ?? 0;
    const job = await withTrajectory(descriptor, previous, createUuid(), assistant);
    return { job, track: (token: string) => { jobs.current.set(token, revision); } };
  };

  const finish = useCallback((token: string) => { jobs.current.delete(token); }, []);
  return { origins, choose, record, prepare, finish };
}

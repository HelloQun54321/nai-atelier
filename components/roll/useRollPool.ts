import { useEffect, useMemo, useRef, useState } from 'react';
import type { RollCandidate } from '../../services/styleRoll';
import { createUuid } from '../../services/id';
import { drawRollCandidates, prepareRollPool, type RollPoolSummary } from '../../services/styleRollCore.mjs';
import type { RollPoolInput, RollPoolRequest, RollPoolResponse } from '../../services/styleRollWorkflow';

interface ReadyPool {
  input: RollPoolInput;
  summary: RollPoolSummary;
  draw: (count: number) => Promise<RollCandidate[]>;
}

function failedPool(input: RollPoolInput, error: string): ReadyPool {
  return { input, summary: { available: 0, fixed: 0, possible: 0, error }, draw: async () => { throw new Error(error); } };
}

/** 小池就地计算；大池在专用线程里保留索引。调整本轮张数和收到预览帧都无需重新处理词库。 */
export function useRollPool(input: RollPoolInput | null) {
  const [fallback, setFallback] = useState(false);
  const [prepared, setPrepared] = useState<ReadyPool>();
  const workerRef = useRef<Worker | null>(null);
  const indexed = useRef<string[] | null>(null);
  const version = useRef(0);
  const background = Boolean(input && !fallback && typeof Worker !== 'undefined' &&
    Math.max(input.library.length, input.experiment.chainArtistSource?.artists.length ?? 0, input.experiment.candidates.length) > 4096);

  const local = useMemo(() => {
    if (!input || background) return;
    try {
      const pool = prepareRollPool(input.experiment, input.library, input.options);
      return { input, summary: pool.summary, draw: async (count: number) => drawRollCandidates(pool, count, createUuid) };
    } catch (error) { return failedPool(input, (error as Error).message); }
  }, [input, background]);

  useEffect(() => {
    if (!background) return;
    try {
      const worker = new Worker(new URL('../../services/styleRollPoolWorker.ts', import.meta.url), { type: 'module' });
      workerRef.current = worker;
      return () => { worker.terminate(); workerRef.current = null; indexed.current = null; setPrepared(undefined); };
    } catch { setFallback(true); }
  }, [background]);

  useEffect(() => {
    const worker = workerRef.current;
    if (!background || !worker || !input) return;
    const revision = ++version.current;
    let pending: { resolve: (value: RollCandidate[]) => void; reject: (error: Error) => void } | undefined;
    const send = (data: RollPoolRequest) => worker.postMessage(data);
    const fail = () => {
      pending?.reject(new Error('抽取未完成，请重新抽取'));
      pending = undefined;
      setFallback(true);
    };
    const draw = (count: number) => new Promise<RollCandidate[]>((resolve, reject) => {
      if (version.current !== revision || pending) { reject(new Error('抽取条件已更新，请重新抽取')); return; }
      pending = { resolve, reject };
      try { send({ revision, action: 'draw', count }); } catch { fail(); }
    });
    worker.onmessage = ({ data }: MessageEvent<RollPoolResponse>) => {
      if (data.revision !== revision) return;
      if ('summary' in data) setPrepared({ input, summary: data.summary, draw });
      else if ('candidates' in data) { pending?.resolve(data.candidates); pending = undefined; }
      else if (pending) { pending.reject(new Error(data.error)); pending = undefined; }
      else setPrepared(failedPool(input, data.error));
    };
    worker.onerror = fail;
    worker.onmessageerror = fail;
    try {
      send({ revision, action: 'prepare', experiment: input.experiment, options: input.options,
        ...(indexed.current === input.library ? {} : { library: input.library }) });
      indexed.current = input.library;
    } catch { fail(); }
    return () => {
      version.current++;
      pending?.reject(new Error('抽取条件已更新，请重新抽取'));
      worker.onmessage = null; worker.onerror = null; worker.onmessageerror = null;
    };
  }, [background, input]);

  return background ? (prepared?.input === input ? prepared : undefined) : local;
}

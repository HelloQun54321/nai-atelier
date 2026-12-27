import { createUuid } from './id';
import { drawRollCandidates, indexRollLibrary, prepareRollPool, type PreparedRollPool } from './styleRollCore.mjs';
import type { RollPoolRequest, RollPoolResponse } from './styleRollWorkflow';

let index = new Map<string, string>();
let prepared: PreparedRollPool | undefined;
let revision = 0;

self.onmessage = ({ data }: MessageEvent<RollPoolRequest>) => {
  const reply = (message: RollPoolResponse) => self.postMessage(message);
  try {
    if (data.action === 'prepare') {
      revision = data.revision;
      prepared = undefined;
      if (data.library) index = indexRollLibrary(data.library);
      prepared = prepareRollPool(data.experiment, index, data.options);
      reply({ revision, summary: prepared.summary });
    } else {
      if (!prepared || revision !== data.revision) throw new Error('抽取条件已更新，请重新抽取');
      reply({ revision, candidates: drawRollCandidates(prepared, data.count, createUuid) });
    }
  } catch (error) { reply({ revision: data.revision, error: (error as Error).message }); }
};

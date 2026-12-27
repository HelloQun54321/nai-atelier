import { createUuid } from './id';
import { appendRollRound, drawRollCandidates, getRollArtistRange, getRollPinnedArtists, prepareRollPool, type RollPoolOptions } from './styleRollCore.mjs';
import type { RollExperiment } from './styleRoll';

export const currentRollRound = (e: RollExperiment) => e.rounds.at(-1);

export function beginRollRound(e: RollExperiment, library: string[], count: number, options: RollPoolOptions = {}): RollExperiment {
  const source = { ...e, pinnedArtists: getRollPinnedArtists(e), rules: { ...e.rules, ...getRollArtistRange(e) } };
  const pool = prepareRollPool(source, library, options);
  return appendRollRound(source, drawRollCandidates(pool, count, createUuid, options.random), Boolean(options.sampledOnly), createUuid);
}

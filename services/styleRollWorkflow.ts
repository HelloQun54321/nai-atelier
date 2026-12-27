import { createUuid } from './id';
import { appendRollRound, drawRollCandidates, getRollArtistRange, getRollPinnedArtists, prepareRollPool, type RollPoolOptions, type RollPoolSummary } from './styleRollCore.mjs';
import type { RollCandidate, RollExperiment } from './styleRoll';

export const currentRollRound = (e: RollExperiment) => e.rounds.at(-1);

export function beginRollRound(e: RollExperiment, library: string[], count: number, options: RollPoolOptions = {}): RollExperiment {
  const source = { ...e, pinnedArtists: getRollPinnedArtists(e), rules: { ...e.rules, ...getRollArtistRange(e) } };
  const pool = prepareRollPool(source, library, options);
  return appendRollRound(source, drawRollCandidates(pool, count, createUuid, options.random), Boolean(options.sampledOnly), createUuid);
}

export interface RollPoolInput { experiment: RollExperiment; library: string[]; options: Omit<RollPoolOptions, 'random'> }
export type RollPoolRequest = { revision: number } & (
  | { action: 'prepare'; library?: string[]; experiment: RollExperiment; options: RollPoolInput['options'] }
  | { action: 'draw'; count: number }
);
export type RollPoolResponse = { revision: number } & ({ summary: RollPoolSummary } | { candidates: RollCandidate[] } | { error: string });

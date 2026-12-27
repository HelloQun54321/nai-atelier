import type { LocalGenItem, NAIParams } from '../types';
import type { RollArtist, RollCandidate, RollChainArtistSource, RollExperiment, RollRules, RollTag, RollTemplate } from './styleRoll';

export const ROLL_MAX_ARTISTS: 64;
export const DEFAULT_ROLL_RULES: RollRules;
export const DEFAULT_NEW_ROLL_RULES: RollRules;
export const DEFAULT_ROLL_PROMPT: string;
export const DEFAULT_ROLL_NEGATIVE: string;
export const DEFAULT_ROLL_CHARACTER_PROMPT: string;
export function createRollTemplateDefaults(steps: number, model?: string): RollTemplate;
export function validTag(value: unknown): value is string;
export function validWeight(value: unknown): value is number;
export function normalizeRollArtistKey(tag: string): string;
export function legacyRollArtistKey(tag: string): string;
export function resolveRollArtists(library: string[], overrides: RollArtist[]): RollArtist[];
export function formatRollStyle(tags: RollTag[]): string;
export function rollSignature(tags: RollTag[]): string;
export function rollSourceId(experimentId: string): string;
export function rollCandidateModuleId(candidateId: string): string;
export function rollHasCharacters(template: RollTemplate): boolean;
export function rollPrompt(template: RollTemplate, tags: RollTag[]): string;
export function rollGenerationParams(template: RollTemplate): NAIParams;
export function rollTemplateSignature(template: RollTemplate): string;
export function validateRuleRanges(rules: RollRules): void;
export function validateRollPinnedArtists(tags: string[]): void;
export function validateRollChainArtistSource(source: unknown): asserts source is RollChainArtistSource;
export function getRollPinnedArtists(experiment: Pick<RollExperiment, 'artists' | 'drawPlan' | 'pinnedArtists'>): string[];
export function getRollArtistRange(experiment: RollExperiment): Pick<RollRules, 'minArtists' | 'maxArtists'>;
export function indexRollLibrary(library: string[]): Map<string, string>;
export function recentRollArtistCounts(experiment: RollExperiment): [string, number][][];
export interface RollPoolOptions {
  blockedTags?: string[];
  preferredTags?: string[];
  sampledOnly?: boolean;
  sampledTags?: ReadonlySet<string>;
  random?: () => number;
}
export interface RollPoolSummary { available: number; fixed: number; possible: number; error: string }
export interface PreparedRollPool { summary: RollPoolSummary }
export function prepareRollPool(experiment: RollExperiment, library?: string[] | Map<string, string>, options?: RollPoolOptions): PreparedRollPool;
export function drawRollCandidates(pool: PreparedRollPool, count: number, createId: () => string, random?: () => number): RollCandidate[];
export function appendRollRound(experiment: RollExperiment, candidates: RollCandidate[], sampledOnly: boolean, createId: () => string): RollExperiment;
export function rollCandidateChainName(experiment: RollExperiment, candidate: RollCandidate): string;
export function validateRollHistoryOrder(order: unknown): asserts order is { ids: string[] };
export function readRollHistoryPage(ids: string[], items: LocalGenItem[]): LocalGenItem[];
export function rollCandidateImages(experiment: RollExperiment, history: LocalGenItem[]): Map<string, LocalGenItem>;
export function rollPendingCandidates(experiment: RollExperiment, images: ReadonlyMap<string, LocalGenItem>, ids?: readonly string[]): RollCandidate[];

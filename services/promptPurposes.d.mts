import type { PromptLibraryTreeState } from './promptLibraryTree.mjs';

export type PromptPurposeId = 'appearance' | 'clothing' | 'pose' | 'interaction' | 'place' | 'atmosphere' | 'camera';
/** 旧版细项仅在读取旧资料时出现，运行时无损归并到当前 7 类用途。 */
export type LegacyPromptPurposeId = 'identity' | 'expression' | 'object' | 'creature' | 'vehicle' | 'nature' | 'time' | 'lighting' | 'color' | 'composition' | 'format' | 'text' | 'effect';
/** 已彻底移除的历史画风类用途 ID；读取或回写旧资料时静默忽略。 */
export type RemovedPromptPurposeId = 'style' | 'artist' | 'texture' | 'quality';
export type PurposeSectionKey = `purpose:${PromptPurposeId}`;
export type CustomSectionKey = `custom:${string}`;
export type CreativeSectionKey = PurposeSectionKey | `directory:${string}` | CustomSectionKey;
export const PROMPT_PURPOSES: ReadonlyArray<{ id: PromptPurposeId; label: string; description: string }>;
export const PROMPT_PURPOSE_GROUPS: ReadonlyArray<{ id: string; label: string; purposes: readonly PromptPurposeId[] }>;
export const PROMPT_PURPOSE_IDS: readonly PromptPurposeId[];
export const REMOVED_PROMPT_PURPOSE_IDS: readonly RemovedPromptPurposeId[];
export const LEGACY_PROMPT_PURPOSE_MAP: Readonly<Record<LegacyPromptPurposeId, PromptPurposeId>>;
export const normalizePromptPurposeId: (id: string) => PromptPurposeId;
export const PROMPT_PURPOSES_KEY: '_promptLibraryPurposes';
export const PROMPT_PURPOSE_INSTRUCTION: string;
export function promptPurposeLabel(id: string): string;
export function purposeSectionKey(id: PromptPurposeId): PurposeSectionKey;
export function normalizePromptPurposeSectionKey(key: string): string;
export function isPurposeSectionKey(key: unknown): key is PurposeSectionKey;
export function isCustomSectionKey(key: unknown): key is CustomSectionKey;
export function isCreativeSectionKey(key: unknown): key is CreativeSectionKey;
export function readPromptPurposes(value: unknown): PromptPurposeId[];
export function getExplicitEntryPurposes(entry: { params?: unknown } | null | undefined): PromptPurposeId[];
export function getEntryPurposes(entry: { params?: unknown; type?: unknown } | null | undefined, directories?: PromptLibraryTreeState): PromptPurposeId[];
export type PromptPurposeCandidateReason = 'eligible' | 'non_fragment' | 'empty_prompt' | 'negative_only' | 'unmarked' | 'mixed' | 'purpose_mismatch';
export function getPromptPurposeCandidateStatus(entry: { params?: unknown; type?: unknown; basePrompt?: unknown } | null | undefined, purposeId?: PromptPurposeId, directories?: PromptLibraryTreeState): { eligible: boolean; reason: PromptPurposeCandidateReason; purposes: PromptPurposeId[] };
export function selectPurposeEntries<T extends { params?: unknown }>(entries: readonly T[], purposeId: PromptPurposeId, pure?: boolean, directories?: PromptLibraryTreeState): T[];

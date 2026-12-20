import type { NAIParams, PromptChain } from '../types';
import { normalizePromptPurposeId, PROMPT_PURPOSE_IDS, type PromptPurposeId } from './promptPurposes.mjs';

/** 角色库中用于区分 Danbooru 词库覆写条目与纯自定义角色/副本的内部标记。 */
export const CHARACTER_CATALOG_MARKER = '__character_catalog__' as const;

export type CharacterParentType = 'catalog' | 'custom';

export interface CharacterParentRef {
  type: CharacterParentType;
  id: string;
  label?: string;
}

export interface CharacterCopyPart {
  id: string;
  kind: 'fragment' | 'custom';
  fragmentId?: string;
  purpose?: PromptPurposeId;
  label: string;
  prompt: string;
  negativePrompt?: string;
}

export interface CharacterCopyMeta {
  parent: CharacterParentRef | null;
  baseTag: string;
  includeParentPrompt: boolean;
  parts: CharacterCopyPart[];
  extraPrompt: string;
}

export interface CharacterCopyIndex {
  byCatalogKey: Map<string, PromptChain[]>;
  byCustomParentId: Map<string, PromptChain[]>;
  rootCustomCharacters: PromptChain[];
  allCopies: PromptChain[];
}

export interface ComposeCharacterCopyPromptsInput {
  baseTag?: string;
  includeParentPrompt?: boolean;
  parts: readonly CharacterCopyPart[];
  extraPrompt?: string;
  extraNegative?: string;
}

export interface BuildCharacterCopyChainDataInput {
  name: string;
  description?: string;
  parent?: CharacterParentRef | null;
  baseTag?: string;
  includeParentPrompt?: boolean;
  parts: readonly CharacterCopyPart[];
  extraPrompt?: string;
  extraNegative?: string;
  existing?: PromptChain;
}

const VALID_PURPOSE_SET = new Set<string>(PROMPT_PURPOSE_IDS);

const readParamsBag = (chain?: PromptChain): Record<string, unknown> => (
  chain?.params && typeof chain.params === 'object' ? (chain.params as unknown as Record<string, unknown>) : {}
);

/** 归一化词库角色 Tag 键，使下划线、多空格与大小写写法稳定匹配。 */
export function normalizeCharacterCatalogKey(tag: string): string {
  return String(tag || '')
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/[_\s]+/g, ' ');
}

/** 判断是否为 Danbooru 词库角色的个人覆写记录。 */
export function isCatalogOverrideCharacter(chain: PromptChain): boolean {
  return Boolean(
    chain
    && chain.type === 'character'
    && Array.isArray(chain.tags)
    && chain.tags.includes(CHARACTER_CATALOG_MARKER),
  );
}

/** 判断是否为自定义角色或角色副本（排除词库覆写条目）。 */
export function isCustomCharacterChain(chain: PromptChain): boolean {
  return Boolean(chain && chain.type === 'character' && !isCatalogOverrideCharacter(chain));
}

/** 读取角色链中记录的母角色引用；字段不完整或类型非法时返回 null。 */
export function getCharacterParentRef(chain: PromptChain): CharacterParentRef | null {
  const params = readParamsBag(chain);
  const rawType = params._characterParentType;
  const rawId = params._characterParentId;
  if (rawType !== 'catalog' && rawType !== 'custom') return null;
  if (typeof rawId !== 'string') return null;
  const id = rawId.trim();
  if (!id) return null;
  const label = typeof params._characterParentLabel === 'string' ? params._characterParentLabel.trim() : '';
  return {
    type: rawType,
    id,
    ...(label ? { label } : {}),
  };
}

const normalizeCopyPart = (raw: unknown, index: number): CharacterCopyPart | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const item = raw as Record<string, unknown>;
  const kind = item.kind === 'fragment' ? 'fragment' : item.kind === 'custom' ? 'custom' : null;
  if (!kind) return null;
  const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `part-${index}`;
  const label = typeof item.label === 'string' ? item.label.trim() : '';
  const prompt = typeof item.prompt === 'string' ? item.prompt.trim() : '';
  const fragmentId = typeof item.fragmentId === 'string' && item.fragmentId.trim() ? item.fragmentId.trim() : undefined;
  const negativePrompt = typeof item.negativePrompt === 'string' && item.negativePrompt.trim() ? item.negativePrompt.trim() : undefined;
  const rawPurpose = typeof item.purpose === 'string' ? item.purpose.trim() : '';
  const normalizedPurpose = rawPurpose ? normalizePromptPurposeId(rawPurpose) : '';
  const purpose = normalizedPurpose && VALID_PURPOSE_SET.has(normalizedPurpose)
    ? (normalizedPurpose as PromptPurposeId)
    : undefined;
  return {
    id,
    kind,
    ...(fragmentId ? { fragmentId } : {}),
    ...(purpose ? { purpose } : {}),
    label,
    prompt,
    ...(negativePrompt ? { negativePrompt } : {}),
  };
};

/** 读取角色副本保存的结构化成分列表，容错忽略损坏项。 */
export function getCharacterCopyParts(chain: PromptChain): CharacterCopyPart[] {
  const rawParts = readParamsBag(chain)._characterParts;
  if (!Array.isArray(rawParts)) return [];
  const result: CharacterCopyPart[] = [];
  rawParts.forEach((raw, index) => {
    const normalized = normalizeCopyPart(raw, index);
    if (normalized) result.push(normalized);
  });
  return result;
}

/** 读取角色副本的完整元数据，兼容未包含副本地字段的旧自定义角色。 */
export function getCharacterCopyMeta(chain: PromptChain): CharacterCopyMeta {
  const params = readParamsBag(chain);
  const parent = getCharacterParentRef(chain);
  const baseTag = typeof params._characterBaseTag === 'string'
    ? params._characterBaseTag.trim()
    : (parent?.type === 'catalog' ? parent.id : '');
  const includeParentPrompt = typeof params._characterIncludeParentPrompt === 'boolean'
    ? params._characterIncludeParentPrompt
    : true;
  const parts = getCharacterCopyParts(chain);
  const extraPrompt = typeof params._characterExtraPrompt === 'string' ? params._characterExtraPrompt.trim() : '';
  return {
    parent,
    baseTag,
    includeParentPrompt,
    parts,
    extraPrompt,
  };
}

const joinUniqueSegments = (segments: ReadonlyArray<string | undefined>): string => {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of segments) {
    const value = String(raw || '').trim();
    if (!value) continue;
    const key = value.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out.join(', ');
};

/** 合并母角色基底词、各条成分与补充词，去空去重后以英文逗号拼接。 */
export function composeCharacterCopyPrompts(input: ComposeCharacterCopyPromptsInput): { prompt: string; negativePrompt: string } {
  const includeParent = input.includeParentPrompt !== false;
  const positiveSegments: Array<string | undefined> = [];
  if (includeParent && input.baseTag) positiveSegments.push(input.baseTag);
  for (const part of input.parts) {
    positiveSegments.push(part?.prompt);
  }
  if (input.extraPrompt) positiveSegments.push(input.extraPrompt);

  const negativeSegments: Array<string | undefined> = [];
  for (const part of input.parts) {
    negativeSegments.push(part?.negativePrompt);
  }
  if (input.extraNegative) negativeSegments.push(input.extraNegative);

  return {
    prompt: joinUniqueSegments(positiveSegments),
    negativePrompt: joinUniqueSegments(negativeSegments),
  };
}

/** 构造可直接写入 chains 表的标准 `type: 'character'` 载荷，保留既有封面与用户标签。 */
export function buildCharacterCopyChainData(input: BuildCharacterCopyChainDataInput): Partial<PromptChain> {
  const existing = input.existing;
  const includeParentPrompt = input.includeParentPrompt !== false;
  const baseTag = String(input.baseTag || '').trim();
  const extraPrompt = String(input.extraPrompt || '').trim();
  const normalizedParts: CharacterCopyPart[] = [];
  input.parts.forEach((part, index) => {
    const normalized = normalizeCopyPart(part, index);
    if (normalized) normalizedParts.push(normalized);
  });

  const compiled = composeCharacterCopyPrompts({
    baseTag,
    includeParentPrompt,
    parts: normalizedParts,
    extraPrompt,
    extraNegative: input.extraNegative,
  });

  const nextParams: Record<string, unknown> = existing?.params && typeof existing.params === 'object'
    ? { ...(existing.params as unknown as Record<string, unknown>) }
    : {};

  const parentId = input.parent?.id?.trim() || '';
  if (input.parent && (input.parent.type === 'catalog' || input.parent.type === 'custom') && parentId) {
    nextParams._characterParentType = input.parent.type;
    nextParams._characterParentId = parentId;
    const parentLabel = input.parent.label?.trim() || '';
    if (parentLabel) nextParams._characterParentLabel = parentLabel;
    else delete nextParams._characterParentLabel;
  } else {
    delete nextParams._characterParentType;
    delete nextParams._characterParentId;
    delete nextParams._characterParentLabel;
  }

  if (baseTag) nextParams._characterBaseTag = baseTag;
  else delete nextParams._characterBaseTag;

  nextParams._characterIncludeParentPrompt = includeParentPrompt;
  nextParams._characterParts = normalizedParts;

  if (extraPrompt) nextParams._characterExtraPrompt = extraPrompt;
  else delete nextParams._characterExtraPrompt;

  const tags = existing?.tags
    ? existing.tags.filter(tag => tag !== CHARACTER_CATALOG_MARKER)
    : [];

  return {
    name: input.name.trim(),
    description: input.description !== undefined ? input.description.trim() : (existing?.description || ''),
    type: 'character',
    basePrompt: compiled.prompt,
    negativePrompt: compiled.negativePrompt,
    modules: existing?.modules ? [...existing.modules] : [],
    tags,
    ...(existing?.previewImage !== undefined ? { previewImage: existing.previewImage } : {}),
    ...(existing?.variableValues !== undefined ? { variableValues: { ...existing.variableValues } } : {}),
    params: nextParams as unknown as NAIParams,
  };
}

/** 副本与根自定义角色排序：按 `updatedAt` 降序，其次 `createdAt` 降序，最后按名称与 ID 稳定排序。 */
const compareCharacterChains = (left: PromptChain, right: PromptChain): number => {
  const updatedDiff = Number(right.updatedAt || 0) - Number(left.updatedAt || 0);
  if (updatedDiff !== 0) return updatedDiff;
  const createdDiff = Number(right.createdAt || 0) - Number(left.createdAt || 0);
  if (createdDiff !== 0) return createdDiff;
  const nameDiff = String(left.name || '').localeCompare(String(right.name || ''));
  if (nameDiff !== 0) return nameDiff;
  return String(left.id || '').localeCompare(String(right.id || ''));
};

/**
 * 构建角色父子索引：同时支持 Danbooru 词库角色与自定义 OC 作为母角色。
 * 遇到缺失母角色、自引用或成环节点时自动回退为根自定义角色，确保用户数据不会隐身。
 * 每个分组内部按 `updatedAt` 降序（最新编辑在前）稳定排列。
 */
export function indexCharacterCopies(chains: readonly PromptChain[]): CharacterCopyIndex {
  const customChains = chains.filter(isCustomCharacterChain);
  const customById = new Map<string, PromptChain>();
  for (const chain of customChains) {
    if (chain.id) customById.set(chain.id, chain);
  }

  const isInCustomCycle = (startId: string): boolean => {
    const visited = new Set<string>();
    let cursorId: string | undefined = startId;
    while (cursorId) {
      if (visited.has(cursorId)) return cursorId === startId;
      visited.add(cursorId);
      const node = customById.get(cursorId);
      if (!node) return false;
      const parent = getCharacterParentRef(node);
      if (!parent || parent.type !== 'custom') return false;
      if (parent.id === node.id) return cursorId === startId;
      cursorId = parent.id;
    }
    return false;
  };

  const byCatalogKey = new Map<string, PromptChain[]>();
  const byCustomParentId = new Map<string, PromptChain[]>();
  const rootCustomCharacters: PromptChain[] = [];
  const allCopies: PromptChain[] = [];

  for (const chain of customChains) {
    const parent = getCharacterParentRef(chain);
    if (!parent) {
      rootCustomCharacters.push(chain);
      continue;
    }
    if (parent.type === 'catalog') {
      const key = normalizeCharacterCatalogKey(parent.id);
      if (!key) {
        rootCustomCharacters.push(chain);
        continue;
      }
      const list = byCatalogKey.get(key) || [];
      list.push(chain);
      byCatalogKey.set(key, list);
      allCopies.push(chain);
      continue;
    }
    // 自定义母角色：防御缺失母角色、自引用与成环引用
    if (!customById.has(parent.id) || parent.id === chain.id || isInCustomCycle(chain.id)) {
      rootCustomCharacters.push(chain);
      continue;
    }
    const list = byCustomParentId.get(parent.id) || [];
    list.push(chain);
    byCustomParentId.set(parent.id, list);
    allCopies.push(chain);
  }

  rootCustomCharacters.sort(compareCharacterChains);
  allCopies.sort(compareCharacterChains);
  for (const list of byCatalogKey.values()) list.sort(compareCharacterChains);
  for (const list of byCustomParentId.values()) list.sort(compareCharacterChains);

  return {
    byCatalogKey,
    byCustomParentId,
    rootCustomCharacters,
    allCopies,
  };
}

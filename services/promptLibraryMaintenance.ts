import type { PromptChain } from '../types';
import { getCustomChainTags } from './chainTags';
import { bilingualOf, contentRead } from './contentRoll';
import {
  getPromptLibraryDirectoryPath,
  getPromptLibraryEntryDirectoryIds,
  type PromptLibraryTreeState,
} from './promptLibraryDirectories';
import {
  createAssembledCombinationData,
  createRawCombinationData,
  getPromptCombinationInfo,
  getPromptEntryCopyText,
  isPromptLibraryCharacterProjection,
  librarySectionOf,
  type PromptCombinationPartInput,
} from './promptLibraryEntries';
import { getEntryPurposes, readPromptPurposes, type PromptPurposeId } from './promptPurposes.mjs';

export type PromptLibraryMaintenanceScope = 'all' | 'items' | 'saved';

export interface PromptDuplicateGroup {
  id: string;
  scope: 'items' | 'saved';
  exact: boolean;
  /** 0..1 相似度（完全相同为 1） */
  similarity: number;
  items: PromptChain[];
  recommendedKeepId: string;
}

export interface PromptPackageFragment {
  name: string;
  prompt: string;
  negativePrompt?: string;
  description?: string;
  bilingual?: string;
  directoryIds?: string[];
  directoryNames?: string[];
  purposes?: PromptPurposeId[];
}

export interface PromptPackageCombination {
  name: string;
  mode: 'raw' | 'assembled';
  prompt: string;
  negativePrompt?: string;
  description?: string;
  tags?: string[];
  parts?: Array<{
    entryName?: string;
    purposeId?: PromptPurposeId;
    label?: string;
    text: string;
    negative?: string;
  }>;
}

export interface PromptLibraryPackage {
  format: 'nai-atelier-prompt-library';
  version: 1;
  exportedAt: string;
  fragments: PromptPackageFragment[];
  combinations: PromptPackageCombination[];
}

/** 规范化提示词文本用于精确判重（折叠空白与逗号周边空格、忽略大小写）。 */
export function normalizePromptSignature(raw: string): string {
  return String(raw || '')
    .replace(/\r\n?/g, '\n')
    .split(/[,\n]+/)
    .map(part => part.trim().replace(/\s+/g, ' ').toLocaleLowerCase())
    .filter(Boolean)
    .join(', ');
}

const promptTokenSet = (raw: string): Set<string> => {
  const sig = normalizePromptSignature(raw);
  if (!sig) return new Set();
  return new Set(sig.split(', ').filter(Boolean));
};

const jaccardSimilarity = (a: Set<string>, b: Set<string>): number => {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const token of a) {
    if (b.has(token)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
};

const pickRecommendedKeepId = (items: PromptChain[]): string => {
  const ranked = [...items].sort((left, right) => {
    const leftCover = left.previewImage ? 1 : 0;
    const rightCover = right.previewImage ? 1 : 0;
    if (leftCover !== rightCover) return rightCover - leftCover;
    const leftBilingual = bilingualOf(left) || left.description ? 1 : 0;
    const rightBilingual = bilingualOf(right) || right.description ? 1 : 0;
    if (leftBilingual !== rightBilingual) return rightBilingual - leftBilingual;
    return (right.updatedAt || 0) - (left.updatedAt || 0);
  });
  return ranked[0]?.id || items[0]?.id || '';
};

const collectDuplicatesForScope = (
  items: PromptChain[],
  scope: 'items' | 'saved',
  nearThreshold: number,
): PromptDuplicateGroup[] => {
  const entries = items
    .filter(item => !isPromptLibraryCharacterProjection(item))
    .map(item => ({
      chain: item,
      sig: normalizePromptSignature(getPromptEntryCopyText(item)),
      tokens: promptTokenSet(getPromptEntryCopyText(item)),
    }))
    .filter(entry => Boolean(entry.sig));

  const groups: PromptDuplicateGroup[] = [];
  const exactMap = new Map<string, PromptChain[]>();
  for (const entry of entries) {
    const list = exactMap.get(entry.sig);
    if (list) list.push(entry.chain);
    else exactMap.set(entry.sig, [entry.chain]);
  }

  const groupedIds = new Set<string>();
  let seq = 0;
  for (const [, list] of exactMap) {
    if (list.length < 2) continue;
    seq += 1;
    list.forEach(item => groupedIds.add(item.id));
    groups.push({
      id: `${scope}-exact-${seq}`,
      scope,
      exact: true,
      similarity: 1,
      items: list,
      recommendedKeepId: pickRecommendedKeepId(list),
    });
  }

  // 近似重复检测（仅针对尚未归入精确重复且含 ≥ 3 个 Tag 的条目，避免短词误报）
  const remaining = entries.filter(entry => !groupedIds.has(entry.chain.id) && entry.tokens.size >= 3);
  const visited = new Set<string>();
  for (let i = 0; i < remaining.length; i += 1) {
    const base = remaining[i];
    if (visited.has(base.chain.id)) continue;
    const cluster: PromptChain[] = [base.chain];
    let minSim = 1;
    for (let j = i + 1; j < remaining.length; j += 1) {
      const other = remaining[j];
      if (visited.has(other.chain.id)) continue;
      const sim = jaccardSimilarity(base.tokens, other.tokens);
      if (sim >= nearThreshold) {
        cluster.push(other.chain);
        visited.add(other.chain.id);
        if (sim < minSim) minSim = sim;
      }
    }
    if (cluster.length >= 2) {
      visited.add(base.chain.id);
      seq += 1;
      groups.push({
        id: `${scope}-near-${seq}`,
        scope,
        exact: false,
        similarity: Math.round(minSim * 100) / 100,
        items: cluster,
        recommendedKeepId: pickRecommendedKeepId(cluster),
      });
    }
  }

  return groups;
};

/** 查找提示词库中的完全重复与高相似条目（片段与组合分别比对）。 */
export function findPromptLibraryDuplicates(
  chains: PromptChain[],
  scope: PromptLibraryMaintenanceScope = 'all',
  nearThreshold = 0.85,
): PromptDuplicateGroup[] {
  const fragments: PromptChain[] = [];
  const combinations: PromptChain[] = [];
  for (const chain of chains) {
    const section = librarySectionOf(chain);
    if (section === 'items') fragments.push(chain);
    else if (section === 'saved') combinations.push(chain);
  }
  const result: PromptDuplicateGroup[] = [];
  if (scope === 'all' || scope === 'items') {
    result.push(...collectDuplicatesForScope(fragments, 'items', nearThreshold));
  }
  if (scope === 'all' || scope === 'saved') {
    result.push(...collectDuplicatesForScope(combinations, 'saved', nearThreshold));
  }
  return result.sort((a, b) => Number(b.exact) - Number(a.exact) || b.similarity - a.similarity || b.items.length - a.items.length);
}

/** 构造可导出为 JSON 的提示词库分享包。 */
export function buildPromptLibraryPackage(
  chains: PromptChain[],
  scope: PromptLibraryMaintenanceScope,
  directories?: PromptLibraryTreeState,
): PromptLibraryPackage {
  const fragments: PromptPackageFragment[] = [];
  const combinations: PromptPackageCombination[] = [];

  for (const chain of chains) {
    if (isPromptLibraryCharacterProjection(chain)) continue;
    const section = librarySectionOf(chain);
    if (section === 'items' && (scope === 'all' || scope === 'items')) {
      const prompt = (chain.basePrompt || '').trim();
      if (!prompt && !(chain.negativePrompt || '').trim()) continue;
      const directoryIds = directories ? getPromptLibraryEntryDirectoryIds(chain, directories) : [];
      const directoryNames = directories
        ? directoryIds
            .map(id => getPromptLibraryDirectoryPath(directories, id).at(-1)?.name || '')
            .filter(Boolean)
        : [];
      const purposes = getEntryPurposes(chain, directories);
      const bilingual = bilingualOf(chain).trim();
      fragments.push({
        name: (chain.name || '').trim() || prompt.slice(0, 48),
        prompt,
        ...(chain.negativePrompt?.trim() ? { negativePrompt: chain.negativePrompt.trim() } : {}),
        ...(chain.description?.trim() ? { description: chain.description.trim() } : {}),
        ...(bilingual ? { bilingual } : {}),
        ...(directoryIds.length ? { directoryIds } : {}),
        ...(directoryNames.length ? { directoryNames } : {}),
        ...(purposes.length ? { purposes } : {}),
      });
    } else if (section === 'saved' && (scope === 'all' || scope === 'saved')) {
      const snapshot = (chain.params as unknown as Record<string, unknown> | undefined)?._rollContentSnapshot;
      const read = snapshot ? contentRead(snapshot) : null;
      const info = getPromptCombinationInfo(chain, read, directories);
      const prompt = info.fullPrompt.trim();
      if (!prompt) continue;
      const tags = getCustomChainTags(chain.tags);
      combinations.push({
        name: (chain.name || '').trim() || prompt.slice(0, 48),
        mode: info.mode === 'assembled' ? 'assembled' : 'raw',
        prompt,
        ...(info.fullNegative.trim() ? { negativePrompt: info.fullNegative.trim() } : {}),
        ...(chain.description?.trim() ? { description: chain.description.trim() } : {}),
        ...(tags.length ? { tags } : {}),
        ...(info.mode === 'assembled' && info.parts.length
          ? {
              parts: info.parts.map(part => ({
                ...(part.entryName ? { entryName: part.entryName } : {}),
                ...(part.purposeId ? { purposeId: part.purposeId } : {}),
                ...(part.label ? { label: part.label } : {}),
                text: part.text,
                ...(part.negative ? { negative: part.negative } : {}),
              })),
            }
          : {}),
      });
    }
  }

  return {
    format: 'nai-atelier-prompt-library',
    version: 1,
    exportedAt: new Date().toISOString(),
    fragments,
    combinations,
  };
}

/** 解析并校验用户导入的提示词包 JSON。 */
export function parsePromptLibraryPackage(rawText: string): PromptLibraryPackage {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('JSON 格式无效，请选择有效的提示词包文件');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('提示词包内容格式无效');
  }
  const obj = parsed as Record<string, unknown>;
  const rawFragments = Array.isArray(obj.fragments) ? obj.fragments : [];
  const rawCombinations = Array.isArray(obj.combinations) ? obj.combinations : [];
  if (!rawFragments.length && !rawCombinations.length) {
    throw new Error('文件中没有可导入的片段或组合');
  }

  const fragments: PromptPackageFragment[] = [];
  for (const item of rawFragments) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const prompt = typeof row.prompt === 'string' ? row.prompt.trim() : '';
    if (!prompt) continue;
    let purposes: PromptPurposeId[] = [];
    if (Array.isArray(row.purposes)) {
      try { purposes = readPromptPurposes(row.purposes); } catch { purposes = []; }
    }
    fragments.push({
      name: (typeof row.name === 'string' ? row.name.trim() : '') || prompt.slice(0, 48),
      prompt,
      ...(typeof row.negativePrompt === 'string' && row.negativePrompt.trim() ? { negativePrompt: row.negativePrompt.trim() } : {}),
      ...(typeof row.description === 'string' && row.description.trim() ? { description: row.description.trim() } : {}),
      ...(typeof row.bilingual === 'string' && row.bilingual.trim() ? { bilingual: row.bilingual.trim() } : {}),
      ...(Array.isArray(row.directoryIds) ? { directoryIds: row.directoryIds.filter((id): id is string => typeof id === 'string' && Boolean(id.trim())) } : {}),
      ...(Array.isArray(row.directoryNames) ? { directoryNames: row.directoryNames.filter((n): n is string => typeof n === 'string' && Boolean(n.trim())) } : {}),
      ...(purposes.length ? { purposes } : {}),
    });
  }

  const combinations: PromptPackageCombination[] = [];
  for (const item of rawCombinations) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const prompt = typeof row.prompt === 'string' ? row.prompt.trim() : '';
    const rawParts = Array.isArray(row.parts) ? row.parts : [];
    const parts: PromptPackageCombination['parts'] = [];
    for (const rawPart of rawParts) {
      if (!rawPart || typeof rawPart !== 'object') continue;
      const p = rawPart as Record<string, unknown>;
      const text = typeof p.text === 'string' ? p.text.trim() : '';
      if (!text) continue;
      let purposeId: PromptPurposeId | undefined;
      if (typeof p.purposeId === 'string') {
        try { purposeId = readPromptPurposes([p.purposeId])[0]; } catch { purposeId = undefined; }
      }
      parts.push({
        ...(typeof p.entryName === 'string' && p.entryName.trim() ? { entryName: p.entryName.trim() } : {}),
        ...(purposeId ? { purposeId } : {}),
        ...(typeof p.label === 'string' && p.label.trim() ? { label: p.label.trim() } : {}),
        text,
        ...(typeof p.negative === 'string' && p.negative.trim() ? { negative: p.negative.trim() } : {}),
      });
    }
    if (!prompt && !parts.length) continue;
    const effectivePrompt = prompt || parts.map(p => p.text).join(', ');
    combinations.push({
      name: (typeof row.name === 'string' ? row.name.trim() : '') || effectivePrompt.slice(0, 48),
      mode: row.mode === 'assembled' && parts.length > 0 ? 'assembled' : 'raw',
      prompt: effectivePrompt,
      ...(typeof row.negativePrompt === 'string' && row.negativePrompt.trim() ? { negativePrompt: row.negativePrompt.trim() } : {}),
      ...(typeof row.description === 'string' && row.description.trim() ? { description: row.description.trim() } : {}),
      ...(Array.isArray(row.tags) ? { tags: row.tags.filter((tag): tag is string => typeof tag === 'string' && Boolean(tag.trim())) } : {}),
      ...(parts.length ? { parts } : {}),
    });
  }

  if (!fragments.length && !combinations.length) {
    throw new Error('文件中没有有效的提示词条目');
  }

  return {
    format: 'nai-atelier-prompt-library',
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    fragments,
    combinations,
  };
}

/** 将导入片段的目录 ID/名称映射回当前库的真实目录 ID（保留已存在目录，缺失则归未归类）。 */
export function resolveImportedFragmentDirectoryIds(
  item: PromptPackageFragment,
  directories?: PromptLibraryTreeState,
): string[] {
  if (!directories?.nodes.length) return [];
  const validIds = new Set(directories.nodes.map(node => node.id));
  const idByName = new Map<string, string>();
  for (const node of directories.nodes) {
    const key = node.name.trim().toLocaleLowerCase();
    if (key && !idByName.has(key)) idByName.set(key, node.id);
  }
  const resolved = new Set<string>();
  for (const id of item.directoryIds || []) {
    if (validIds.has(id)) resolved.add(id);
  }
  if (!resolved.size) {
    for (const name of item.directoryNames || []) {
      const hit = idByName.get(name.trim().toLocaleLowerCase());
      if (hit) resolved.add(hit);
    }
  }
  return [...resolved];
}

/** 将导入组合转为 `onSaveCombination` 可直接保存的 PromptChain 载荷。 */
export function buildImportedCombinationData(item: PromptPackageCombination): Partial<PromptChain> {
  const tags = item.tags || [];
  if (item.mode === 'assembled' && item.parts?.length) {
    const parts: PromptCombinationPartInput[] = item.parts.map(part => ({
      entryName: part.entryName,
      purposeId: part.purposeId,
      directoryName: part.label || part.entryName || '导入段落',
      directoryPath: [part.label || part.entryName || '导入段落'],
      scope: 'global',
      unitId: part.purposeId ? `purpose:${part.purposeId}` : 'extra',
      text: part.text,
      negative: part.negative,
    }));
    const data = createAssembledCombinationData(item.name, parts, tags);
    return { ...data, ...(item.description ? { description: item.description } : {}) };
  }
  const data = createRawCombinationData(item.prompt, item.name, tags, item.negativePrompt || '');
  return { ...data, ...(item.description ? { description: item.description } : {}) };
}

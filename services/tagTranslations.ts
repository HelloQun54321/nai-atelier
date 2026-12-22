import { lookupTagDictionaryEntries, lookupTagTranslations, normalizeTagQuery } from './tagDictionary';
import { getActiveFreeTagTranslationProviders, getTagTranslationMode, type FreeTagTranslatorProviderId, type TagTranslationMode } from './appearancePreferences';
import { parsePromptTags } from './promptTags.mjs';
import type { PromptTagToken } from './promptTags.mjs';

export { parsePromptTags } from './promptTags.mjs';
export type { PromptTagToken } from './promptTags.mjs';

export type PromptTranslationSource = 'dictionary' | 'ai' | 'free' | 'artist' | 'missing' | 'native';

const INTERACTION_PREFIX_LABELS: Record<'source' | 'target' | 'mutual', string> = {
  source: '发起：',
  target: '接收：',
  mutual: '互相：',
};

export const splitInteractionTag = (tag: string): { prefix: 'source' | 'target' | 'mutual' | ''; label: string; body: string } => {
  const normalized = normalizeTagQuery(tag);
  const match = normalized.match(/^(source|target|mutual)#\s*(.+)$/i);
  if (!match) return { prefix: '', label: '', body: normalized };
  const prefix = match[1].toLowerCase() as 'source' | 'target' | 'mutual';
  return { prefix, label: INTERACTION_PREFIX_LABELS[prefix], body: normalizeTagQuery(match[2]) };
};

/** 原文本身就是中日韩文字时不需要再翻译，也不显示「待翻译」。 */
export const isNativePromptText = (text: string) => /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(text);

export interface PromptTagTranslation extends PromptTagToken {
  chinese?: string;
  source: PromptTranslationSource;
}

interface CachedTranslationEntry {
  chinese: string;
  source: 'ai' | 'free';
}

type TranslationListener = () => void;
const cachedTranslations = new Map<string, CachedTranslationEntry>();
const listeners = new Set<TranslationListener>();
const lookupRequests = new Map<string, Promise<void>>();

const removePromptSpan = (prompt: string, start: number, end: number): string => {
  const before = prompt.slice(0, start), after = prompt.slice(end);
  const following = after.match(/^\s*[,，|\n][\s,，|\n]*/);
  if (following) return before + after.slice(following[0].length);
  const preceding = before.match(/[\s,，|\n]*[,，|\n]\s*$/);
  return (preceding ? before.slice(0, -preceding[0].length) : before) + after;
};

/** 按位置删除所选词，递归保留剩余词的权重包装，只清理变空的组。 */
export const removePromptTagTokens = (prompt: string, selectedTokens: PromptTagToken[]): string => {
  if (!selectedTokens.length) return prompt;
  const selected = new Set(selectedTokens.map(token => `${token.start}:${token.end}`));
  const groups = new Map<string, PromptTagToken[]>();
  parsePromptTags(prompt).forEach(token => {
    const key = token.groupId || token.id;
    groups.set(key, [...(groups.get(key) || []), token]);
  });
  const replacements = [...groups.values()].flatMap(members => {
    const chosen = members.map(token => selected.has(`${token.start}:${token.end}`));
    if (!chosen.some(Boolean)) return [];
    const first = members[0], start = first.groupStart ?? first.start!, end = first.groupEnd ?? first.end!;
    let replacement = '';
    if (!chosen.every(Boolean) && first.groupKind) {
      const raw = prompt.slice(start, end);
      const opening = first.groupKind === 'numeric' ? raw.indexOf('::') + 2 : first.groupLevel || 1;
      // 末尾未补上结尾 :: 的数值组没有闭合段可保留，按 0 处理，避免 slice(-0) 吞掉整段。
      const closing = first.groupKind === 'numeric' ? (first.groupClosed === false ? 0 : 2) : first.groupLevel || 1;
      const inner = raw.slice(opening, closing ? -closing : raw.length);
      const remaining = removePromptTagTokens(inner, parsePromptTags(inner).filter((_, index) => chosen[index]));
      if (remaining.trim()) replacement = raw.slice(0, opening) + remaining + (closing ? raw.slice(-closing) : '');
    }
    return [{ start, end, replacement }];
  }).sort((a, b) => b.start - a.start);
  if (!replacements.length) return prompt;
  let result = prompt;
  replacements.forEach(({ start, end, replacement }) => {
    result = replacement ? result.slice(0, start) + replacement + result.slice(end) : removePromptSpan(result, start, end);
  });
  return /^[\s,，|\n]*$/.test(result) ? '' : result;
};

export type PromptWeightAction = 'up' | 'down' | 'remove' | 'numeric';
export type PromptWeightKind = 'brace' | 'bracket' | 'numeric';

/**
 * 将双引号外的中文逗号「，」自动替换为英文逗号「,」。
 * 保留直双引号 "..." 与中文引号 “...” 内部的画面台词文本，且字符等长不偏移光标位置。
 */
export const normalizeChineseCommas = (text: string): string => {
  if (!text.includes('，')) return text;
  let inStraightQuote = false;
  let curlyDepth = 0;
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' && text[i - 1] !== '\\') {
      inStraightQuote = !inStraightQuote;
      out += ch;
    } else if (ch === '“') {
      curlyDepth += 1;
      out += ch;
    } else if (ch === '”' && curlyDepth > 0) {
      curlyDepth -= 1;
      out += ch;
    } else if (ch === '，' && !inStraightQuote && curlyDepth === 0) {
      out += ',';
    } else {
      out += ch;
    }
  }
  return out;
};

/**
 * 检查草稿末尾是否出现了顶层逗号（不在 {}、[]、数值权重 ::...:: 或双引号内部）。
 * 命中时返回逗号前的可提交正文与逗号后残留草稿，支持单元区键入逗号即时落成胶囊并连续输入。
 */
export const splitTrailingTopLevelComma = (text: string): { committed: string; rest: string } | null => {
  let braceDepth = 0;
  let bracketDepth = 0;
  let inStraightQuote = false;
  let curlyDepth = 0;
  let numericStart = -1;
  let segmentStart = 0;
  let lastTopComma = -1;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' && text[i - 1] !== '\\') {
      inStraightQuote = !inStraightQuote;
      continue;
    }
    if (ch === '“') { curlyDepth += 1; continue; }
    if (ch === '”' && curlyDepth > 0) { curlyDepth -= 1; continue; }
    if (inStraightQuote || curlyDepth > 0) continue;

    if (ch === ':' && text[i + 1] === ':') {
      if (numericStart >= 0) {
        numericStart = -1;
        segmentStart = i + 2;
      } else {
        const prefix = text.slice(segmentStart, i).trim();
        if (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(prefix)) numericStart = i;
      }
      i += 1;
      continue;
    }
    if (ch === '{') braceDepth += 1;
    else if (ch === '}' && braceDepth > 0) braceDepth -= 1;
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']' && bracketDepth > 0) bracketDepth -= 1;
    else if ((ch === ',' || ch === '，') && braceDepth === 0 && bracketDepth === 0 && numericStart < 0) {
      lastTopComma = i;
      segmentStart = i + 1;
    }
  }

  if (lastTopComma < 0) return null;
  const rest = text.slice(lastTopComma + 1);
  // 仅当顶层逗号在末尾（其后只有空白）时触发即时提交，避免粘贴多词草稿中途打断编辑。
  if (rest.trim().length > 0) return null;
  const committed = text.slice(0, lastTopComma).trim();
  if (!committed) return null;
  return { committed, rest: '' };
};

export interface InsertPromptTextOptions {
  /** 在末尾追加时自动补齐结尾 ", "，便于回车后继续连续输入。 */
  trailingComma?: boolean;
}

/** 在指定偏移插入一段 Tag：沿用翻译区插入规则补齐前后分隔符，兼容权重组首尾与屏蔽后原位恢复。 */
export const insertPromptText = (
  prompt: string,
  offset: number,
  addition: string,
  options: InsertPromptTextOptions = {},
): { value: string; start: number } => {
  const text = normalizeChineseCommas(addition.trim());
  const position = Math.max(0, Math.min(prompt.length, offset));
  if (!text) return { value: prompt, start: position };
  const before = prompt.slice(0, position), after = prompt.slice(position);
  // 权重组开头（成对中未闭合的开头 :: 或 { / [ 之后）不补前置逗号，避免生成 `2::, tag::`；闭合 :: 之后仍须补 `, `。
  const colonPairCount = (before.match(/::/g) || []).length;
  const atNumericOpen = /::\s*$/.test(before) && colonPairCount % 2 === 1;
  const atGroupOpen = atNumericOpen || /[{[]\s*$/.test(before);
  const prefix = !before.trim() || atGroupOpen
    ? before
    : /[,，|\n]\s*$/.test(before)
      ? before + (/\s$/.test(before) ? '' : ' ')
      : `${before.trimEnd()}, `;
  // 权重组结尾（:: / } / ] 之前）或后文已以分隔符开头时不补后置逗号，避免生成 `2::tag, ::` 或双逗号。
  const atGroupClose = /^\s*(?:::|[}\]])/.test(after);
  const afterStartsWithDelim = /^\s*[,，|\n]/.test(after);
  const endsWithDelim = /[,，|\n]\s*$/.test(text);
  let suffix = '';
  if (after.trim()) {
    if (!atGroupClose && !afterStartsWithDelim) suffix = endsWithDelim ? ' ' : ', ';
  } else if (options.trailingComma && !atGroupClose) {
    suffix = endsWithDelim ? (/\s$/.test(text) ? '' : ' ') : ', ';
  }
  return { value: prefix + text + suffix + after, start: prefix.length };
};

/** 暂时屏蔽的 Tag 锚点：originalIndex 统一表示删除后可见 token 数组中的目标插槽下标（0..visibleTokens.length）。 */
export interface MutedPromptTagAnchor {
  id: string;
  raw: string;
  beforeTag?: string;
  afterTag?: string;
  originalIndex?: number;
}

/** 本次新隐藏的单元及其被移出的 token id，用于接入统一重算。 */
export interface MutedPromptTagInsertion<T extends MutedPromptTagAnchor = MutedPromptTagAnchor> {
  tag: T;
  tokenIds: readonly string[];
}

const groupStartAt = (tokens: readonly PromptTagToken[], index: number): number => {
  const groupId = tokens[index]?.groupId;
  if (!groupId) return index;
  let start = index;
  while (start > 0 && tokens[start - 1]?.groupId === groupId) start--;
  return start;
};

const groupEndAt = (tokens: readonly PromptTagToken[], index: number): number => {
  const groupId = tokens[index]?.groupId;
  if (!groupId) return index + 1;
  let end = index + 1;
  while (end < tokens.length && tokens[end]?.groupId === groupId) end++;
  return end;
};

const pickNearestSlot = (candidates: readonly number[], preferred: number | undefined): number => {
  if (preferred === undefined) return candidates[0];
  let best = candidates[0];
  for (const candidate of candidates) {
    if (Math.abs(candidate - preferred) < Math.abs(best - preferred)) best = candidate;
  }
  return best;
};

/** 解析单个隐藏项的插入槽位：局部精确命中 → 前后锚点候选 → 旧插槽兜底。 */
const resolveMutedTagSlot = <T extends MutedPromptTagAnchor>(visibleTokens: readonly PromptTagToken[], item: T): number => {
  const preferred = item.originalIndex !== undefined
    ? Math.max(0, Math.min(item.originalIndex, visibleTokens.length))
    : undefined;
  // 优先用原插槽附近校验锚点，避免重复词被远端同名项抢走。
  if (preferred !== undefined) {
    if (item.afterTag && preferred < visibleTokens.length && visibleTokens[preferred]?.lookupTag === item.afterTag) {
      return groupStartAt(visibleTokens, preferred);
    }
    if (item.beforeTag && preferred > 0 && visibleTokens[preferred - 1]?.lookupTag === item.beforeTag) {
      return groupEndAt(visibleTokens, preferred - 1);
    }
  }
  const afterCandidates: number[] = [];
  if (item.afterTag) {
    const seen = new Set<number>();
    for (let index = 0; index < visibleTokens.length; index++) {
      if (visibleTokens[index].lookupTag !== item.afterTag) continue;
      const slot = groupStartAt(visibleTokens, index);
      if (seen.has(slot)) continue;
      seen.add(slot);
      afterCandidates.push(slot);
    }
  }
  const beforeCandidates: number[] = [];
  if (item.beforeTag) {
    const seen = new Set<number>();
    for (let index = 0; index < visibleTokens.length; index++) {
      if (visibleTokens[index].lookupTag !== item.beforeTag) continue;
      const slot = groupEndAt(visibleTokens, index);
      if (seen.has(slot)) continue;
      seen.add(slot);
      beforeCandidates.push(slot);
    }
  }
  // 前后锚点同时命中同一槽位说明两词仍相邻，只发生了整体平移。
  const beforeSet = new Set(beforeCandidates);
  const adjacent = afterCandidates.filter(slot => beforeSet.has(slot));
  if (adjacent.length) return pickNearestSlot(adjacent, preferred);
  if (afterCandidates.length) return pickNearestSlot(afterCandidates, preferred);
  if (beforeCandidates.length) {
    return preferred === undefined ? beforeCandidates[beforeCandidates.length - 1] : pickNearestSlot(beforeCandidates, preferred);
  }
  if (item.originalIndex !== undefined) {
    if (item.originalIndex >= visibleTokens.length) return visibleTokens.length;
    if (item.originalIndex <= 0) return 0;
    return groupStartAt(visibleTokens, item.originalIndex);
  }
  return visibleTokens.length;
};

/** 将隐藏项按当前可见 token 映射到插入槽位；槽位到达末尾的归入 end。 */
export const resolveMutedTagSlots = <T extends MutedPromptTagAnchor>(
  visibleTokens: readonly PromptTagToken[],
  mutedTags: readonly T[],
): { before: Map<number, T[]>; end: T[] } => {
  const before = new Map<number, T[]>();
  const end: T[] = [];
  for (const item of mutedTags) {
    const slot = resolveMutedTagSlot(visibleTokens, item);
    if (slot >= visibleTokens.length) {
      end.push(item);
    } else {
      const bucket = before.get(slot);
      if (bucket) bucket.push(item);
      else before.set(slot, [item]);
    }
  }
  return { before, end };
};

/** 统一重算：移除可见 token（以及可选的彻底删除隐藏项）后，重建剩余隐藏项与新隐藏项的视觉顺序与锚点。 */
const mergeMutedTagsOnTokenRemoval = <T extends MutedPromptTagAnchor>(
  promptTokens: readonly PromptTagToken[],
  existingMutedTags: readonly T[],
  removedTokens: readonly PromptTagToken[],
  removedMutedIds: readonly string[],
  newMutedGroups: readonly MutedPromptTagInsertion<T>[],
): T[] => {
  const removedTokenIds = new Set(removedTokens.map(token => token.id));
  const removedMutedIdSet = new Set(removedMutedIds);
  const survivingTokens = promptTokens.filter(token => !removedTokenIds.has(token.id));
  const survivingIdSet = new Set(survivingTokens.map(token => token.id));
  const { before, end } = resolveMutedTagSlots(promptTokens, existingMutedTags);

  // 新隐藏单元挂在首个被移出 token 所在槽位；同槽位排在既有隐藏项之后。
  const newGroupByFirstTokenId = new Map<string, MutedPromptTagInsertion<T>>();
  for (const group of newMutedGroups) {
    const first = promptTokens.find(token => group.tokenIds.includes(token.id));
    if (first && !newGroupByFirstTokenId.has(first.id)) newGroupByFirstTokenId.set(first.id, group);
  }

  const output: T[] = [];
  let seenSurviving = 0;
  const assignAnchor = (item: T): T => ({
    ...item,
    beforeTag: seenSurviving > 0 ? survivingTokens[seenSurviving - 1]?.lookupTag : undefined,
    afterTag: seenSurviving < survivingTokens.length ? survivingTokens[seenSurviving]?.lookupTag : undefined,
    originalIndex: seenSurviving,
  });

  for (let slot = 0; slot <= promptTokens.length; slot++) {
    for (const item of before.get(slot) ?? []) {
      if (removedMutedIdSet.has(item.id)) continue;
      output.push(assignAnchor(item));
    }
    if (slot >= promptTokens.length) continue;
    const newGroup = newGroupByFirstTokenId.get(promptTokens[slot].id);
    if (newGroup) {
      output.push(assignAnchor({ ...newGroup.tag }));
      newGroupByFirstTokenId.delete(promptTokens[slot].id);
    }
    if (survivingIdSet.has(promptTokens[slot].id)) seenSurviving++;
  }
  for (const item of end) {
    if (removedMutedIdSet.has(item.id)) continue;
    output.push(assignAnchor(item));
  }
  return output;
};

/** 批量/单选隐藏：基于删除前的统一视觉序列重算全部隐藏项锚点，连续块会共用同一目标槽位。 */
export const planMutedTagsAfterMute = <T extends MutedPromptTagAnchor>(
  promptTokens: readonly PromptTagToken[],
  existingMutedTags: readonly T[],
  removedTokens: readonly PromptTagToken[],
  newMutedGroups: readonly MutedPromptTagInsertion<T>[],
): T[] => mergeMutedTagsOnTokenRemoval(promptTokens, existingMutedTags, removedTokens, [], newMutedGroups);

/** 删除可见词或彻底删除隐藏项后，重算剩余隐藏项的锚点。 */
export const reanchorMutedTagsAfterDelete = <T extends MutedPromptTagAnchor>(
  promptTokens: readonly PromptTagToken[],
  existingMutedTags: readonly T[],
  removedTokens: readonly PromptTagToken[],
  removedMutedIds: readonly string[] = [],
): T[] => mergeMutedTagsOnTokenRemoval(promptTokens, existingMutedTags, removedTokens, removedMutedIds, []);

/** 按当前槽位批量/局部恢复隐藏项：文本从高槽位向低槽位、同槽位逆序插回，并重算剩余隐藏项锚点。 */
export const restoreMutedPromptTags = <T extends MutedPromptTagAnchor>(
  value: string,
  mutedTags: readonly T[],
  restoreIds: readonly string[],
): { value: string; mutedTags: T[] } => {
  const restoreSet = new Set(restoreIds);
  if (!mutedTags.some(item => restoreSet.has(item.id))) return { value, mutedTags: mutedTags.slice() };

  const currentTokens = parsePromptTags(value);
  const { before, end } = resolveMutedTagSlots(currentTokens, mutedTags);
  const slotEntries = new Map<number, T[]>();
  for (const [slot, items] of before) slotEntries.set(slot, items.slice());
  if (end.length) slotEntries.set(currentTokens.length, [...(slotEntries.get(currentTokens.length) ?? []), ...end]);

  // 高槽位先插，避免低位插入导致后续字符偏移漂移；同槽位逆序插回保证恢复后仍按原顺序排列。
  const slots = [...slotEntries.keys()].sort((a, b) => b - a);
  let nextValue = value;
  for (const slot of slots) {
    const restoring = (slotEntries.get(slot) ?? []).filter(item => restoreSet.has(item.id));
    if (!restoring.length) continue;
    let offset = slot < currentTokens.length
      ? currentTokens[slot].groupStart ?? currentTokens[slot].start ?? nextValue.length
      : nextValue.length;
    for (let index = restoring.length - 1; index >= 0; index--) {
      const inserted = insertPromptText(nextValue, offset, restoring[index].raw);
      nextValue = inserted.value;
      offset = inserted.start;
    }
  }

  // 走一遍原统一视觉序列，按恢复项实际带回的 token 数推进 seen，重算剩余隐藏项锚点。
  const nextTokens = parsePromptTags(nextValue);
  const remaining: T[] = [];
  let seen = 0;
  for (let slot = 0; slot <= currentTokens.length; slot++) {
    for (const item of slotEntries.get(slot) ?? []) {
      if (restoreSet.has(item.id)) {
        seen = Math.min(nextTokens.length, seen + Math.max(1, parsePromptTags(item.raw).length));
      } else {
        remaining.push({
          ...item,
          beforeTag: seen > 0 ? nextTokens[seen - 1]?.lookupTag : undefined,
          afterTag: seen < nextTokens.length ? nextTokens[seen]?.lookupTag : undefined,
          originalIndex: seen,
        });
      }
    }
    if (slot < currentTokens.length) seen = Math.min(nextTokens.length, seen + 1);
  }
  return { value: nextValue, mutedTags: remaining };
};

export type PromptDragSource =
  | { kind: 'group'; groupId: string }
  | { kind: 'token'; tokenId: string }
  | { kind: 'selection'; tokenIds: string[] };

export type PromptDropTarget =
  | { kind: 'top'; beforeTokenIndex: number }
  | { kind: 'group-member'; groupId: string; beforeMemberIndex: number };

/**
 * 拖拽重排提示词单元并同步更新原文：
 * 支持普通词重排、整组权重重排、多选批量拖动，以及权重组内成员调序、拖出组或拖入另一组。
 */
export const movePromptTagUnits = (
  prompt: string,
  source: PromptDragSource,
  target: PromptDropTarget,
): string => {
  const tokens = parsePromptTags(prompt);
  if (!tokens.length) return prompt;

  const groupMembers = new Map<string, PromptTagToken[]>();
  tokens.forEach(token => {
    if (token.groupId) groupMembers.set(token.groupId, [...(groupMembers.get(token.groupId) || []), token]);
  });

  // 解析被拖动的 token 集合与需要重新插入的原文片段。
  const movingTokens: PromptTagToken[] = [];
  const movingChunks: string[] = [];
  let draggingWholeGroup = false;

  if (source.kind === 'group') {
    const members = groupMembers.get(source.groupId);
    if (!members?.length) return prompt;
    draggingWholeGroup = true;
    movingTokens.push(...members);
    const first = members[0];
    const start = first.groupStart ?? first.start ?? 0;
    const end = first.groupEnd ?? members[members.length - 1].end ?? start;
    const raw = prompt.slice(start, end).trim();
    if (raw) movingChunks.push(raw);
  } else if (source.kind === 'token') {
    const token = tokens.find(item => item.id === source.tokenId);
    if (!token || token.start === undefined || token.end === undefined) return prompt;
    const members = token.groupId ? groupMembers.get(token.groupId) : undefined;
    // 单成员权重组视为整体拖动（除非拖入另一个权重组，此时剥离外层权重作为普通成员并入）。
    if (members && members.length === 1 && target.kind === 'top') {
      draggingWholeGroup = true;
      movingTokens.push(token);
      const start = token.groupStart ?? token.start;
      const end = token.groupEnd ?? token.end;
      const raw = prompt.slice(start, end).trim();
      if (raw) movingChunks.push(raw);
    } else {
      movingTokens.push(token);
      const raw = prompt.slice(token.start, token.end).trim();
      if (raw) movingChunks.push(raw);
    }
  } else {
    const idSet = new Set(source.tokenIds);
    const visitedGroups = new Set<string>();
    for (const token of tokens) {
      if (!idSet.has(token.id)) continue;
      if (token.groupId) {
        if (visitedGroups.has(token.groupId)) continue;
        const members = groupMembers.get(token.groupId) || [];
        if (members.every(member => idSet.has(member.id))) {
          visitedGroups.add(token.groupId);
          movingTokens.push(...members);
          const start = members[0].groupStart ?? members[0].start ?? 0;
          const end = members[0].groupEnd ?? members[members.length - 1].end ?? start;
          const raw = prompt.slice(start, end).trim();
          if (raw) movingChunks.push(raw);
          if (target.kind === 'group-member') draggingWholeGroup = true;
          continue;
        }
      }
      if (token.start !== undefined && token.end !== undefined) {
        movingTokens.push(token);
        const raw = prompt.slice(token.start, token.end).trim();
        if (raw) movingChunks.push(raw);
      }
    }
  }

  if (!movingTokens.length || !movingChunks.length) return prompt;
  // 禁止把整组权重直接嵌套进另一权重组，避免产出破坏语法的嵌套 ::。
  if (draggingWholeGroup && target.kind === 'group-member') return prompt;

  const movingKeySet = new Set(movingTokens.map(token => `${token.start}:${token.end}`));
  const remainingOriginal = tokens.filter(token => !movingKeySet.has(`${token.start}:${token.end}`));
  const remainingIndexOf = (token: PromptTagToken) =>
    remainingOriginal.findIndex(item => item.start === token.start && item.end === token.end);

  // 定位目标在移除源项之后的锚点位置（利用剩余 token 顺序一一对应）。
  const removedPrompt = removePromptTagTokens(prompt, movingTokens);
  const removedTokens = parsePromptTags(removedPrompt);
  if (removedTokens.length !== remainingOriginal.length) return prompt;

  const addition = movingChunks.join(', ');
  let insertOffset = removedPrompt.length;

  if (target.kind === 'top') {
    const clampedIndex = Math.max(0, Math.min(tokens.length, target.beforeTokenIndex));
    // 找到目标位置及之后的第一个未被拖动的 token 作为后锚点。
    let anchorToken: PromptTagToken | undefined;
    for (let i = clampedIndex; i < tokens.length; i += 1) {
      if (!movingKeySet.has(`${tokens[i].start}:${tokens[i].end}`)) {
        anchorToken = tokens[i];
        break;
      }
    }
    if (anchorToken) {
      const remIdx = remainingIndexOf(anchorToken);
      const mapped = removedTokens[remIdx];
      if (!mapped) return prompt;
      insertOffset = mapped.groupStart ?? mapped.start ?? removedPrompt.length;
    } else {
      insertOffset = removedPrompt.length;
    }
  } else {
    const targetMembers = groupMembers.get(target.groupId);
    if (!targetMembers?.length) return prompt;
    const remainingTargetMembers = targetMembers.filter(member => !movingKeySet.has(`${member.start}:${member.end}`));
    if (!remainingTargetMembers.length) return prompt;
    const clampedMemberIdx = Math.max(0, Math.min(targetMembers.length, target.beforeMemberIndex));
    // 找到目标组内在该位置及之后的第一个未被拖动成员。
    let anchorMember: PromptTagToken | undefined;
    for (let i = clampedMemberIdx; i < targetMembers.length; i += 1) {
      if (!movingKeySet.has(`${targetMembers[i].start}:${targetMembers[i].end}`)) {
        anchorMember = targetMembers[i];
        break;
      }
    }
    if (anchorMember) {
      const remIdx = remainingIndexOf(anchorMember);
      const mapped = removedTokens[remIdx];
      if (!mapped || mapped.start === undefined) return prompt;
      insertOffset = mapped.start;
    } else {
      // 放在目标组最后一个剩余成员之后、闭合符号之前。
      const lastRemaining = remainingTargetMembers[remainingTargetMembers.length - 1];
      const remIdx = remainingIndexOf(lastRemaining);
      const mapped = removedTokens[remIdx];
      if (!mapped || mapped.end === undefined) return prompt;
      insertOffset = mapped.end;
    }
  }

  const { value: next } = insertPromptText(removedPrompt, insertOffset, addition);
  return next === prompt ? prompt : next;
};

/** 数值权重保留最多十二位小数消除浮点尾差；NovelAI 支持负向权重，不设 0.1 下限。 */
export const formatNumericWeight = (value: number) => String(Number((Number.isFinite(value) ? value : 1).toFixed(12)));

export const cleanTagContent = (raw: string): string => {
  let val = raw.trim();
  val = val.replace(/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)::\s*/, '').replace(/\s*::$/, '').trim();
  val = val.replace(/^\{+/, '').replace(/\}+$/, '').trim();
  val = val.replace(/^\[+/, '').replace(/\]+$/, '').trim();
  val = val.replace(/^\(([\s\S]*?)(?::\s*[+-]?(?:\d+(?:\.\d+)?|\.\d+))\)$/, '$1').trim();
  return val.trim();
};

// 把选中组设定为目标权重类型：先剥离现有包装，再按类型重新包裹；普通 Tag 直接包装。
export const wrapPromptTag = (raw: string, token: PromptTagToken, kind: PromptWeightKind, numericWeight = 1.1): string => {
  const plain = cleanTagContent(raw);
  if (kind === 'numeric') return `${formatNumericWeight(numericWeight)}::${plain}::`;
  if (kind === 'bracket') return `[${plain}]`;
  return `{${plain}}`;
};

/**
 * 包装选中的一个或多个 Tag 标记：
 * - 数值权重：多选标签时将选中的多个标签连结在一起为一个整体数值组（例如 1.2::A, B, C::），而不是各加各的
 * - 括号模式（brace/bracket）：“括号就是各打各的了”，为每个单元标签分别包裹 {A}, {B} 或 [A], [B]
 */
export const wrapPromptTagTokens = (
  fullPrompt: string,
  selectedTokens: PromptTagToken[],
  kind: PromptWeightKind,
  numericWeight = 1.1,
): string => {
  if (!selectedTokens.length) return fullPrompt;

  const tokens = [...selectedTokens].sort((a, b) => (a.start ?? 0) - (b.start ?? 0));

  if (kind === 'numeric') {
    const plainTags = tokens.map(token => {
      const raw = fullPrompt.slice(token.start ?? 0, token.end ?? 0);
      return cleanTagContent(raw);
    }).filter(Boolean);
    if (!plainTags.length) return fullPrompt;

    const weightPrefix = formatNumericWeight(numericWeight);
    const replacementText = `${weightPrefix}::${plainTags.join(', ')}::`;

    // 收集所有选中 token 对应的完整外层区间（若属于某权重组则取 groupStart/groupEnd，否则取 start/end）
    const spanMap = new Map<string, { start: number; end: number }>();
    tokens.forEach(t => {
      const key = t.groupId || `${t.start}:${t.end}`;
      if (!spanMap.has(key)) {
        spanMap.set(key, {
          start: t.groupStart ?? t.start ?? 0,
          end: t.groupEnd ?? t.end ?? (t.start ?? 0),
        });
      }
    });
    const spans = [...spanMap.values()].sort((a, b) => a.start - b.start);

    // 检查各区间是否在原文中前后紧邻（中间仅由空白、逗号、分号或竖线等分隔符相连）
    let allContiguous = true;
    for (let i = 0; i < spans.length - 1; i++) {
      const between = fullPrompt.slice(spans[i].end, spans[i + 1].start);
      if (!/^[\s,，|\n]*$/.test(between)) {
        allContiguous = false;
        break;
      }
    }

    if (allContiguous) {
      const start = spans[0].start;
      const end = spans[spans.length - 1].end;
      return fullPrompt.slice(0, start) + replacementText + fullPrompt.slice(end);
    }

    // 若选中的标签中间夹杂未选中的散标签，将合并结果置于首项位置，并从后往前清理其余选中项及其相邻分隔符
    let prompt = fullPrompt;
    for (let i = spans.length - 1; i >= 1; i--) {
      const span = spans[i];
      const after = prompt.slice(span.end);
      const before = prompt.slice(0, span.start);
      const afterMatch = after.match(/^(\s*[,，|\n]\s*)/);
      if (afterMatch) {
        prompt = before + after.slice(afterMatch[0].length);
      } else {
        const beforeMatch = before.match(/(\s*[,，|\n]\s*)$/);
        if (beforeMatch) {
          prompt = before.slice(0, -beforeMatch[0].length) + after;
        } else {
          prompt = before + after;
        }
      }
    }
    const firstSpan = spans[0];
    return prompt.slice(0, firstSpan.start) + replacementText + prompt.slice(firstSpan.end);
  }

  // 括号模式（brace 或 bracket）：“括号各打各的”
  // 按区间从后往前进行替换
  const spanMap = new Map<string, { start: number; end: number; tokens: PromptTagToken[] }>();
  tokens.forEach(t => {
    const key = t.groupId || `${t.start}:${t.end}`;
    const entry = spanMap.get(key);
    if (entry) {
      entry.tokens.push(t);
    } else {
      spanMap.set(key, {
        start: t.groupStart ?? t.start ?? 0,
        end: t.groupEnd ?? t.end ?? (t.start ?? 0),
        tokens: [t],
      });
    }
  });
  const spans = [...spanMap.values()].sort((a, b) => b.start - a.start);

  let nextPrompt = fullPrompt;
  for (const span of spans) {
    const wrappedMembers = span.tokens.map(t => {
      const raw = fullPrompt.slice(t.start ?? 0, t.end ?? 0);
      const clean = cleanTagContent(raw);
      return kind === 'bracket' ? `[${clean}]` : `{${clean}}`;
    });
    const replacement = wrappedMembers.join(', ');
    nextPrompt = nextPrompt.slice(0, span.start) + replacement + nextPrompt.slice(span.end);
  }

  return nextPrompt;
};

export const transformPromptWeight = (
  raw: string,
  token: PromptTagToken,
  action: PromptWeightAction,
  numericWeight?: number,
  step = 0.1,
): string => {
  if (action === 'remove') {
    if (token.groupKind === 'numeric') return raw.replace(/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)::/, '').replace(/::$/, '');
    if (token.groupKind === 'brace' || token.groupKind === 'bracket') return raw.slice(token.groupLevel || 1, -(token.groupLevel || 1));
    return raw;
  }

  if (token.groupKind === 'numeric') {
    const current = Number(token.groupWeight || 1);
    const next = action === 'numeric' ? numericWeight : current + (action === 'up' ? step : -step);
    if (typeof next !== 'number' || !Number.isFinite(next)) return raw;
    return raw.replace(/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)::/, `${formatNumericWeight(next)}::`);
  }

  const plain = token.groupKind === 'brace' || token.groupKind === 'bracket' ? raw.slice(token.groupLevel || 1, -(token.groupLevel || 1)) : raw;
  const level = token.groupLevel || 1;
  if (action === 'up') {
    if (token.groupKind === 'bracket' && level > 1) return `${'['.repeat(level - 1)}${plain}${']'.repeat(level - 1)}`;
    if (token.groupKind === 'bracket') return plain;
    return `${'{'.repeat(token.groupKind === 'brace' ? level + 1 : 1)}${plain}${'}'.repeat(token.groupKind === 'brace' ? level + 1 : 1)}`;
  }
  if (token.groupKind === 'brace' && level > 1) return `${'{'.repeat(level - 1)}${plain}${'}'.repeat(level - 1)}`;
  if (token.groupKind === 'brace') return plain;
  return `${'['.repeat(token.groupKind === 'bracket' ? level + 1 : 1)}${plain}${']'.repeat(token.groupKind === 'bracket' ? level + 1 : 1)}`;
};

const emitTranslationChange = () => listeners.forEach(listener => listener());

export const subscribeTagTranslations = (listener: TranslationListener) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const acceptTagTranslations = (items: Array<{ tag?: string; chinese?: string; source?: string }>) => {
  let changed = false;
  for (const item of items) {
    const tag = normalizeTagQuery(item.tag || '');
    const chinese = String(item.chinese || '').trim();
    const source: 'ai' | 'free' = item.source === 'free' ? 'free' : 'ai';
    if (tag && chinese) {
      const existing = cachedTranslations.get(tag);
      if (!existing || existing.chinese !== chinese || (existing.source === 'free' && source === 'ai')) {
        cachedTranslations.set(tag, { chinese, source });
        changed = true;
      }
    }
  }
  if (changed) emitTranslationChange();
};

const requestCachedTranslations = async (tags: string[]) => {
  const unique = [...new Set(tags.map(normalizeTagQuery).filter(tag => tag && !cachedTranslations.has(tag)))].sort();
  if (!unique.length) return;
  for (let index = 0; index < unique.length; index += 50) {
    const batch = unique.slice(index, index + 50);
    const key = batch.join('\n');
    if (!lookupRequests.has(key)) {
      lookupRequests.set(key, fetch('/api/prompt-agent/tag-translations', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'lookup', tags: batch }),
      }).then(async response => {
        if (!response.ok) return;
        const payload = await response.json() as { items?: Array<{ tag?: string; chinese?: string; source?: string }> };
        let changed = false;
        for (const item of payload.items || []) {
          const tag = normalizeTagQuery(item.tag || '');
          const chinese = String(item.chinese || '').trim();
          const source: 'ai' | 'free' = item.source === 'free' ? 'free' : 'ai';
          if (tag && chinese) {
            cachedTranslations.set(tag, { chinese, source });
            changed = true;
          }
        }
        if (changed) emitTranslationChange();
      }).catch(() => {}).finally(() => lookupRequests.delete(key)));
    }
    await lookupRequests.get(key);
  }
};

export const resolvePromptTranslations = async (tokens: PromptTagToken[]): Promise<PromptTagTranslation[]> => {
  const lookupKeys = new Set<string>();
  for (const token of tokens) {
    lookupKeys.add(token.lookupTag);
    const interaction = splitInteractionTag(token.lookupTag);
    if (interaction.prefix && interaction.body) lookupKeys.add(interaction.body);
  }
  const allKeys = [...lookupKeys];
  const dictionary = await lookupTagTranslations(allKeys);
  const unresolvedForArtistCheck = [...new Set(tokens
    .filter(token => !dictionary.has(token.lookupTag) && !token.artistPrefix)
    .map(token => token.lookupTag))];
  const dictionaryEntries = unresolvedForArtistCheck.length
    ? await lookupTagDictionaryEntries(unresolvedForArtistCheck).catch(() => new Map())
    : new Map();
  const artistTags = new Set<string>();
  for (const token of tokens) {
    if (dictionary.has(token.lookupTag)) continue;
    if (token.artistPrefix || dictionaryEntries.get(token.lookupTag)?.category === 1) {
      artistTags.add(token.lookupTag);
    }
  }
  const missing = allKeys.filter(tag => !dictionary.has(tag) && !artistTags.has(tag));
  await requestCachedTranslations(missing);
  return tokens.map(token => {
    const dictionaryItem = dictionary.get(token.lookupTag);
    if (dictionaryItem) return { ...token, chinese: dictionaryItem.chinese, source: 'dictionary' };
    if (artistTags.has(token.lookupTag)) return { ...token, source: 'artist' };
    const cached = cachedTranslations.get(token.lookupTag);
    if (cached) return { ...token, chinese: cached.chinese, source: cached.source };
    const interaction = splitInteractionTag(token.lookupTag);
    if (interaction.prefix && interaction.body) {
      if (isNativePromptText(interaction.body)) return { ...token, chinese: `${interaction.label}${interaction.body}`, source: 'native' };
      const bodyDictionary = dictionary.get(interaction.body);
      if (bodyDictionary) return { ...token, chinese: `${interaction.label}${bodyDictionary.chinese}`, source: 'dictionary' };
      const bodyCached = cachedTranslations.get(interaction.body);
      if (bodyCached) return { ...token, chinese: `${interaction.label}${bodyCached.chinese}`, source: bodyCached.source };
    }
    return { ...token, source: 'missing' };
  });
};

export interface TranslatePromptTagsOptions {
  mode?: TagTranslationMode;
  overwriteFree?: boolean;
  protectedTags?: string[];
  providers?: FreeTagTranslatorProviderId[];
}

export const translateMissingPromptTags = async (tags: string[], options: TranslatePromptTagsOptions = {}) => {
  const normalized = [...new Set(tags.map(normalizeTagQuery).filter(Boolean))];
  const mode = options.mode ?? getTagTranslationMode();
  const providers = mode === 'free'
    ? (options.providers?.length ? options.providers : getActiveFreeTagTranslationProviders())
    : undefined;
  const translated: Array<{ tag?: string; chinese?: string; source?: string }> = [];
  for (let index = 0; index < normalized.length; index += 50) {
    const response = await fetch('/api/prompt-agent/tag-translations', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'translate',
        tags: normalized.slice(index, index + 50),
        mode,
        ...(providers?.length ? { providers } : {}),
        ...(options.overwriteFree ? { overwriteFree: true } : {}),
        ...(options.protectedTags?.length ? { protectedTags: options.protectedTags } : {}),
      }),
    });
    const payload = await response.json().catch(() => ({})) as { items?: Array<{ tag?: string; chinese?: string; source?: string }>; error?: string };
    if (!response.ok) throw new Error(payload.error || '翻译失败');
    for (const item of payload.items || []) {
      const tag = normalizeTagQuery(item.tag || '');
      const chinese = String(item.chinese || '').trim();
      const source: 'ai' | 'free' = item.source === 'free' ? 'free' : (item.source === 'ai' ? 'ai' : mode);
      if (tag && chinese) cachedTranslations.set(tag, { chinese, source });
    }
    translated.push(...(payload.items || []));
    emitTranslationChange();
  }
  return translated;
};

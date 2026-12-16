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

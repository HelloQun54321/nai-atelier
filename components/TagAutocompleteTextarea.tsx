import { t, useLanguage, getLanguage } from '../services/i18n';
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Eraser, EyeOff, Info, Languages, LoaderCircle, ScanSearch, Trash2, Undo2 } from 'lucide-react';
import type { PromptTagLibraryTarget } from './PromptTagLibraryInfo';
import { InlineSpinner } from './DesignSystem';
import { InfoPopover } from './InfoPopover';
import { PromptTidyActions, type PromptTidyOptions } from './PromptTidyActions';
import type { PromptChain } from '../types';
import { PromptLibraryChooser, PromptLibraryFieldActions, usePromptLibrary } from './PromptLibraryAccess';
import { isLibraryOnlyQuery, libraryFieldText, librarySectionOf, searchLibraryEntries, type PromptLibraryField } from '../services/promptLibraryEntries';
import type { LibraryCompletionEdit } from '../services/promptLibraryApply';
import { lookupTagCatalogEntries, normalizeTagQuery, preloadTagDictionary, searchTagDictionary, TagSuggestion } from '../services/tagDictionary';
import { usePromptInputAutoHeight, usePromptTranslationAutoHeight, useTagTranslationMode } from '../services/appearancePreferences';
import {
  parsePromptTags,
  PromptTagToken,
  PromptTagTranslation,
  PromptWeightKind,
  insertPromptText,
  isNativePromptText,
  resolvePromptTranslations,
  removePromptTagTokens,
  subscribeTagTranslations,
  transformPromptWeight,
  translateMissingPromptTags,
  wrapPromptTag,
  wrapPromptTagTokens,
} from '../services/tagTranslations';

/** 跟随内容时的上限，再长就内部滚动，避免把预览顶出视口。 */
const PROMPT_AUTO_HEIGHT_MAX = 'min(60dvh, 28rem)';

const collectScrollPositions = (el: HTMLElement) => {
  const saved: Array<{ node: HTMLElement; top: number; left: number }> = [];
  const seen = new Set<HTMLElement>();
  let parent = el.parentElement;
  while (parent) {
    if (!seen.has(parent) && (parent.scrollTop !== 0 || parent.scrollLeft !== 0 || parent.scrollHeight > parent.clientHeight)) {
      seen.add(parent);
      saved.push({ node: parent, top: parent.scrollTop, left: parent.scrollLeft });
    }
    parent = parent.parentElement;
  }
  const scrollingElement = document.scrollingElement as HTMLElement | null;
  if (scrollingElement && !seen.has(scrollingElement)) {
    saved.push({ node: scrollingElement, top: scrollingElement.scrollTop, left: scrollingElement.scrollLeft });
  }
  return saved;
};

/**
 * 测量并更新跟随内容高度，同时锁住自身与所有滚动祖先的滚动位置。
 * 若直接将高度设为 'auto' 再读取 scrollHeight，同步回流会让外层滚动容器瞬间把 scrollTop
 * 钳制回顶部（例如在下方点权重菜单加减权重时，视口会直接跳回上方文本输入框）。
 */
const fitElementAutoHeight = (
  el: HTMLElement,
  maxHeightCss: string,
  options: { compensateWhenAboveViewport?: boolean } = {},
) => {
  const prevScrollTop = el.scrollTop;
  const prevScrollLeft = el.scrollLeft;
  const prevRect = el.getBoundingClientRect();
  const prevHeight = prevRect.height || el.offsetHeight || parseFloat(el.style.height) || 0;
  const ancestors = collectScrollPositions(el);
  const anchorAncestor = options.compensateWhenAboveViewport
    ? ancestors.find(({ node, top }) => top > 0 && prevRect.top < (node === document.scrollingElement ? 0 : node.getBoundingClientRect().top))
    : undefined;

  el.style.maxHeight = maxHeightCss;
  el.style.height = 'auto';
  const computed = getComputedStyle(el);
  const min = parseFloat(computed.minHeight) || 40;
  const max = parseFloat(computed.maxHeight) || Infinity;
  const nextHeight = Math.min(max, Math.max(min, el.scrollHeight));
  el.style.height = `${nextHeight}px`;

  if (el.scrollTop !== prevScrollTop) el.scrollTop = prevScrollTop;
  if (el.scrollLeft !== prevScrollLeft) el.scrollLeft = prevScrollLeft;

  const delta = prevHeight > 0 ? nextHeight - prevHeight : 0;
  for (const { node, top, left } of ancestors) {
    const targetTop = anchorAncestor?.node === node && Math.abs(delta) >= 1
      ? Math.max(0, top + delta)
      : top;
    if (node.scrollTop !== targetTop) node.scrollTop = targetTop;
    if (node.scrollLeft !== left) node.scrollLeft = left;
  }
};

interface CompletionTarget {
  query: string;
  replaceStart: number;
  replaceEnd: number;
  closingLength: number;
}

/** 暂时屏蔽的 Tag：原文已从提示词移除，只保留可恢复的片段与相邻词位置。 */
interface MutedPromptTag {
  id: string;
  raw: string;
  label: string;
  chinese?: string;
  tags?: string[];
  beforeTag?: string;
  afterTag?: string;
}

interface TagAutocompleteTextareaProps extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'onCopy'> {
  value: string;
  onValueChange: (value: string) => void;
  containerClassName?: string;
  clearActionSlotRef?: React.RefObject<HTMLElement | null>;
  tagAssistEnabled?: boolean;
  showTranslations?: boolean;
  allowAiTranslation?: boolean;
  libraryField?: PromptLibraryField;
  libraryEnabled?: boolean;
  /** 为 false 时不渲染「使用／收录提示词」（由外层标题旁自行放置，避免 portal 错绑用途）。 */
  /** false 关闭整组库操作；'save' 只留「收录」，取用交给页面上的统一入口。 */
  promptLibraryActions?: boolean | 'save';
  /** 提供时在工具栏加「整理」：提取画风、清洗格式，结果覆盖原文并可撤销。 */
  promptTidy?: PromptTidyOptions;
  /** 提供时工具栏显示「从图片反推」，把识别结果追加到这一栏。 */
  reverseTag?: { onReverse: () => void; disabled?: boolean };
  /** 需要标红警示的 Tag 集合（key 为 lookupTag，value 为悬停提示原因），例如画风框混入的角色词。 */
  warningTags?: ReadonlyMap<string, string>;
  /** 窄侧栏下限制原文框与翻译区的自动增高上限（如 '132px'），避免长串撑满整屏。 */
  autoHeightMax?: string;
  /** 窄侧栏紧凑双行权重与操作栏排版，避免折成松散三行。 */
  compactToolbar?: boolean;
  /** 提供时在清空按钮前渲染统一纯图标「复制」按钮，组成 Copy + Eraser 尾组。 */
  onCopy?: (value: string) => void;
  copyTitle?: string;
}
type PromptSuggestion = TagSuggestion & { libraryEntry?: PromptChain };
const PromptTagLibraryInfo = React.lazy(() => import('./PromptTagLibraryInfo').then(module => ({ default: module.PromptTagLibraryInfo })));

const isPromptDelimiter = (character: string) => character === ',' || character === '，' || character === '\n' || character === '|';

export const findCompletionTarget = (value: string, caret: number): CompletionTarget | null => {
  const beforeCaret = value.slice(0, caret);
  const delimiterIndex = Math.max(
    beforeCaret.lastIndexOf(','),
    beforeCaret.lastIndexOf('，'),
    beforeCaret.lastIndexOf('\n'),
    beforeCaret.lastIndexOf('|')
  );
  let replaceStart = delimiterIndex + 1;

  const lastScopeMarker = beforeCaret.lastIndexOf('::');
  if (lastScopeMarker >= replaceStart) replaceStart = lastScopeMarker + 2;

  while (replaceStart < caret && /[\s{\[]/.test(value[replaceStart])) replaceStart++;
  if (value.slice(replaceStart, replaceStart + 7).toLowerCase() === 'artist:') replaceStart += 7;

  let queryEnd = caret;
  while (queryEnd > replaceStart && /[}\]]/.test(value[queryEnd - 1])) queryEnd--;
  const closingLength = caret - queryEnd;
  const query = normalizeTagQuery(value.slice(replaceStart, queryEnd));

  if (!query || query.length > 100 || query.includes('::')) return null;

  let replaceEnd = queryEnd;
  while (
    replaceEnd < value.length
    && !isPromptDelimiter(value[replaceEnd])
    && !/[}\]]/.test(value[replaceEnd])
    && value.slice(replaceEnd, replaceEnd + 2) !== '::'
  ) replaceEnd++;

  return { query, replaceStart, replaceEnd, closingLength };
};

const formatPostCount = (count: number) => {
  if (!Number.isFinite(count) || count >= Number.MAX_SAFE_INTEGER) return '官方';
  return new Intl.NumberFormat(getLanguage(), { notation: count >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(count);
};

type CompletionCategoryId = 'all' | 'library' | 'general' | 'character' | 'artist' | 'copyright' | 'meta';

interface CompletionCategoryDef {
  id: CompletionCategoryId;
  label: string;
  categories?: readonly number[];
}

const COMPLETION_CATEGORIES: readonly CompletionCategoryDef[] = [
  { id: 'all', label: '全部' },
  { id: 'library', label: '我的词库' },
  { id: 'general', label: '普通', categories: [0, 6] },
  { id: 'character', label: '角色', categories: [4] },
  { id: 'artist', label: '画师', categories: [1] },
  { id: 'copyright', label: '作品', categories: [3] },
  { id: 'meta', label: '元数据', categories: [5] },
];

const CATEGORY_BADGE_CLASS: Record<number, string> = {
  [-1]: 'bg-[color-mix(in_srgb,var(--nai-accent)_12%,transparent)] text-[var(--nai-accent)]',
  0: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300',
  1: 'bg-rose-100/85 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  3: 'bg-purple-100/85 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300',
  4: 'bg-emerald-100/85 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  5: 'bg-amber-100/85 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  6: 'bg-indigo-100/85 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
};

export const TagAutocompleteTextarea: React.FC<TagAutocompleteTextareaProps> = ({
  value,
  onValueChange,
  className,
  containerClassName = '',
  clearActionSlotRef,
  tagAssistEnabled = true,
  showTranslations = true,
  allowAiTranslation = true,
  libraryField,
  libraryEnabled = true,
  promptLibraryActions = true,
  promptTidy,
  reverseTag,
  warningTags,
  autoHeightMax,
  compactToolbar = false,
  onCopy,
  copyTitle,
  disabled,
  readOnly,
  onFocus,
  onBlur,
  onKeyDown,
  onClick,
  onKeyUp,
  onCompositionStart,
  onCompositionEnd,
  ...textareaProps
}) => {
  useLanguage();
  const library = usePromptLibrary();
  const personalLibrary = libraryEnabled ? library : null;
  const completionEnabled = tagAssistEnabled || !!personalLibrary;
  const inputAutoHeight = usePromptInputAutoHeight();
  const translationAutoHeight = usePromptTranslationAutoHeight();
  const [librarySelection, setLibrarySelection] = useState<{ entry: PromptChain; edit: LibraryCompletionEdit } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const highlightTextRef = useRef<HTMLDivElement>(null);
  const tagListRef = useRef<HTMLDivElement>(null);
  const fittingInputRef = useRef(false);
  const fittingTranslationRef = useRef(false);
  const [clearActionTarget, setClearActionTarget] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => { setClearActionTarget(clearActionSlotRef?.current || null); }, [clearActionSlotRef]);
  const tagInputRef = useRef<HTMLTextAreaElement>(null);
  const requestIdRef = useRef(0);
  const composingRef = useRef(false);
  const blurTimerRef = useRef<number | null>(null);
  const searchTimerRef = useRef<number | null>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const listScrollRef = useRef<HTMLDivElement>(null);
  const categoryTabRefs = useRef<Partial<Record<CompletionCategoryId, HTMLButtonElement | null>>>({});
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [suggestions, setSuggestions] = useState<PromptSuggestion[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [target, setTarget] = useState<CompletionTarget | null>(null);
  const [completionSource, setCompletionSource] = useState<'prompt' | 'tag'>('prompt');
  const [completionCategory, setCompletionCategory] = useState<CompletionCategoryId>('all');
  const completionCategoryRef = useRef<CompletionCategoryId>('all');
  const [completionArtistPrefix, setCompletionArtistPrefix] = useState(false);
  const lastCompletionRef = useRef<{ value: string; caret: number; source: 'prompt' | 'tag' } | null>(null);
  const [popupStyle, setPopupStyle] = useState<React.CSSProperties>({});
  const popupStyleRef = useRef(popupStyle);
  const [isLoading, setIsLoading] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const [translations, setTranslations] = useState<PromptTagTranslation[]>([]);
  const [translationLoading, setTranslationLoading] = useState(false);
  const [translationError, setTranslationError] = useState('');
  const [translationRevision, setTranslationRevision] = useState(0);
  const [selectedTagIds, setSelectedTagIds] = useState<Set<string>>(new Set());
  const selectionAnchorRef = useRef<{ anchorId: string | null; baseIds: Set<string> }>({
    anchorId: null,
    baseIds: new Set(),
  });
  const [mutedTags, setMutedTags] = useState<MutedPromptTag[]>([]);
  const mutedIdRef = useRef(0);
  const [tagInput, setTagInput] = useState('');
  const [tagComposing, setTagComposing] = useState(false);
  const [insertionIndex, setInsertionIndex] = useState<number | null>(null);
  const [editingTag, setEditingTag] = useState<{ id: string; start: number; end: number } | null>(null);
  const [clearActionState, setClearActionState] = useState<'cleared' | 'undone' | null>(null);
  // 清空与整理共用一次性撤销状态，按钮只在对应操作之后显示撤销。
  const [undoableAction, setUndoableAction] = useState<'clear' | 'tidy' | 'proofread'>('clear');
  const historyRef = useRef({ value, past: [] as string[], future: [] as string[], typedAt: 0 });
  const neutralGroupsRef = useRef({ value, groups: [] as Array<{ start: number; end: number }> });
  const [, refreshHistory] = useState(0);
  const editable = !disabled && !readOnly;
  const listboxId = useId();
  const closeSuggestions = useCallback(() => {
    if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
    if (searchTimerRef.current !== null) window.clearTimeout(searchTimerRef.current);
    blurTimerRef.current = null;
    searchTimerRef.current = null;
    requestIdRef.current++;
    setSuggestions([]);
    setTarget(null);
    setActiveIndex(-1);
    setIsLoading(false);
    completionCategoryRef.current = 'all';
    setCompletionCategory('all');
    setCompletionArtistPrefix(false);
    lastCompletionRef.current = null;
  }, []);
  const parsedTokens = useMemo(() => tagAssistEnabled ? parsePromptTags(value) : [], [tagAssistEnabled, value]);
  const promptTokens = useMemo(() => {
    if (neutralGroupsRef.current.value !== value || !neutralGroupsRef.current.groups.length) return parsedTokens;
    const tokens = parsedTokens.map(token => ({ ...token }));
    // 无权重原文无法记录组界限，只在本次整组选择期间保留范围，供连续加减使用。
    neutralGroupsRef.current.groups.forEach(({ start, end }) => {
      const members = tokens.filter(token => token.start !== undefined && token.start >= start && token.end !== undefined && token.end <= end);
      if (members.length < 2 || !members.every(token => selectedTagIds.has(token.id))) return;
      members.forEach((token, index) => Object.assign(token, {
        groupId: `neutral:${start}:${end}`, groupStart: start, groupEnd: end,
        groupKind: undefined, groupWeight: undefined, groupLevel: undefined,
        groupEdge: index === 0 ? 'open' : index === members.length - 1 ? 'close' : undefined,
      }));
    });
    return tokens;
  }, [parsedTokens, value, selectedTagIds]);
  const warningTokens = useMemo(
    () => (warningTags?.size ? promptTokens.filter(token => warningTags.has(token.lookupTag)) : []),
    [promptTokens, warningTags],
  );
  // 翻译异步返回，但标签位置始终来自当前原文，避免旧结果指向其他词。
  const currentTranslations = useMemo(() => {
    const cached = new Map(translations.map(item => [item.lookupTag, item]));
    return promptTokens.map(token => {
      // 原文已经是中日韩文字时仍然留在翻译区，直接显示原文，只跳过「待翻译」和补译请求。
      if (isNativePromptText(token.displayTag)) return { ...token, chinese: token.displayTag, source: 'native' as const };
      return { ...token, chinese: cached.get(token.lookupTag)?.chinese, source: cached.get(token.lookupTag)?.source || 'missing' as const };
    });
  }, [promptTokens, translations]);
  const draftTokens = useMemo(() => tagAssistEnabled && showTranslations && (editingTag || insertionIndex !== null) ? parsePromptTags(tagInput).filter(token => !isLibraryOnlyQuery(token.lookupTag)) : [], [tagAssistEnabled, showTranslations, editingTag, insertionIndex, tagInput]);
  const [draftTranslations, setDraftTranslations] = useState<PromptTagTranslation[]>([]);
  const draftTranslationMap = useMemo(() => new Map([...translations, ...draftTranslations].filter(item => item.chinese).map(item => [item.lookupTag, item.chinese])), [translations, draftTranslations]);
  const draftChinese = draftTokens.map(token => isNativePromptText(token.displayTag) ? token.displayTag : draftTranslationMap.get(token.lookupTag) || t('待翻译')).join(', ') || t('待翻译');
  useEffect(() => {
    if (!draftTokens.length || tagComposing) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void resolvePromptTranslations(draftTokens.filter(token => !isNativePromptText(token.displayTag))).then(items => {
        if (active) setDraftTranslations(items);
      }).catch(error => { if (active) console.warn('Prompt draft translation lookup failed:', error); });
    }, 80);
    return () => { active = false; window.clearTimeout(timer); };
  }, [draftTokens, tagComposing, translationRevision]);
  const [catalogEntries, setCatalogEntries] = useState<Map<string, TagSuggestion>>(new Map());
  const [libraryInfo, setLibraryInfo] = useState<PromptTagLibraryTarget | null>(null);
  useEffect(() => {
    if (!tagAssistEnabled || !showTranslations || !parsedTokens.length) { setCatalogEntries(new Map()); return; }
    let active = true;
    const timer = window.setTimeout(() => {
      void lookupTagCatalogEntries(parsedTokens.map(token => token.lookupTag)).then(entries => {
        if (active) setCatalogEntries(entries);
      }).catch(() => { if (active) setCatalogEntries(new Map()); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [parsedTokens, tagAssistEnabled, showTranslations]);
  const infoButton = (item: PromptTagToken) => {
    const entry = catalogEntries.get(item.lookupTag);
    if (!entry) return null;
    return <button type="button" data-prompt-library-info aria-label={t('查看{0}资料：{1}', [t(entry.category === 1 ? '画师' : '角色'), item.displayTag])}
      title={t('查看{0}资料：{1}', [t(entry.category === 1 ? '画师' : '角色'), item.displayTag])}
      className="absolute bottom-0 right-0 flex h-6 w-6 items-center justify-center rounded text-gray-400 hover:bg-gray-100 hover:text-[var(--nai-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nai-accent)] dark:hover:bg-gray-800"
      onPointerDown={event => event.stopPropagation()} onMouseDown={event => event.stopPropagation()} onTouchStart={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()}
      onKeyDown={event => event.stopPropagation()} draggable={false} onDragStart={event => { event.preventDefault(); event.stopPropagation(); }}
      onClick={event => { event.stopPropagation(); setLibraryInfo({ kind: entry.category === 1 ? 'artist' : 'character', name: entry.name, chinese: entry.chinese, postCount: entry.postCount }); }}>
      <Info aria-hidden="true" className="h-3.5 w-3.5" />
    </button>;
  };
  const getUnitSpanAt = (tokens: readonly PromptTagToken[], index: number): [number, number] => {
    const groupId = tokens[index]?.groupId;
    if (!groupId) return [index, index];
    let start = index;
    let end = index;
    while (start > 0 && tokens[start - 1].groupId === groupId) start--;
    while (end + 1 < tokens.length && tokens[end + 1].groupId === groupId) end++;
    return [start, end];
  };
  const selectTagUnit = (unitIds: readonly string[], shiftKey: boolean) => {
    if (!unitIds.length) return;
    setSelectedTagIds(current => {
      const anchorId = selectionAnchorRef.current.anchorId;
      const anchorIndex = shiftKey && anchorId ? promptTokens.findIndex(token => token.id === anchorId) : -1;
      const targetIndex = promptTokens.findIndex(token => token.id === unitIds[0]);

      if (shiftKey && anchorIndex >= 0 && targetIndex >= 0) {
        const [anchorStart, anchorEnd] = getUnitSpanAt(promptTokens, anchorIndex);
        const [targetStart, targetEnd] = getUnitSpanAt(promptTokens, targetIndex);
        const rangeStart = Math.min(anchorStart, targetStart);
        const rangeEnd = Math.max(anchorEnd, targetEnd);
        const validIds = new Set(promptTokens.map(token => token.id));
        const next = new Set([...selectionAnchorRef.current.baseIds].filter(id => validIds.has(id)));
        for (let i = rangeStart; i <= rangeEnd; i++) next.add(promptTokens[i].id);
        return next;
      }

      const allSelected = unitIds.every(id => current.has(id));
      const next = new Set(current);
      unitIds.forEach(id => (allSelected ? next.delete(id) : next.add(id)));
      if (!allSelected) {
        selectionAnchorRef.current = { anchorId: unitIds[0], baseIds: new Set(next) };
      } else {
        const remainingAnchor = anchorId && !unitIds.includes(anchorId) && next.has(anchorId)
          ? anchorId
          : [...next].at(-1) ?? null;
        selectionAnchorRef.current = { anchorId: remainingAnchor, baseIds: new Set(next) };
      }
      return next;
    });
  };
  const selectUnitWithKeyboard = (event: React.KeyboardEvent<HTMLElement>, unitIds: readonly string[]) => {
    if (event.target === event.currentTarget && !event.nativeEvent.isComposing && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      selectTagUnit(unitIds, event.shiftKey);
    }
  };

  useEffect(() => {
    if (historyRef.current.value === value) return;
    historyRef.current = { value, past: [], future: [], typedAt: 0 };
    setClearActionState(null);
    neutralGroupsRef.current = { value, groups: [] };
    selectionAnchorRef.current = { anchorId: null, baseIds: new Set() };
    setSelectedTagIds(new Set());
    setMutedTags([]);
    setTagInput('');
    setInsertionIndex(null);
    setEditingTag(null);
    closeSuggestions();
    refreshHistory(revision => revision + 1);
  }, [value, closeSuggestions]);

  const commitValue = (next: string, typing = false) => {
    if (!editable || next === value) return;
    setInsertionIndex(null);
    setEditingTag(null);
    setClearActionState(null);
    if (neutralGroupsRef.current.value !== next) neutralGroupsRef.current = { value: next, groups: [] };
    const history = historyRef.current;
    const now = Date.now();
    if (!typing || now - history.typedAt > 800 || !history.past.length || history.future.length) {
      history.past.push(value);
      if (history.past.length > 100) history.past.shift();
    }
    history.future = [];
    history.value = next;
    history.typedAt = typing ? now : 0;
    onValueChange(next);
    refreshHistory(revision => revision + 1);
  };

  const moveHistory = (redo = false) => {
    if (!editable) return false;
    const history = historyRef.current;
    const next = (redo ? history.future : history.past).pop();
    if (next === undefined) return false;
    (redo ? history.past : history.future).push(value);
    history.value = next;
    history.typedAt = 0;
    setClearActionState(current => current === 'cleared' && !redo ? 'undone' : current === 'undone' && redo ? 'cleared' : null);
    neutralGroupsRef.current = { value: next, groups: [] };
    selectionAnchorRef.current = { anchorId: null, baseIds: new Set() };
    setSelectedTagIds(new Set());
    setTagInput('');
    setInsertionIndex(null);
    setEditingTag(null);
    onValueChange(next);
    refreshHistory(revision => revision + 1);
    return true;
  };

  useEffect(() => subscribeTagTranslations(() => setTranslationRevision(revision => revision + 1)), []);

  useEffect(() => {
    if (!tagAssistEnabled || !showTranslations || parsedTokens.length === 0) {
      setTranslations([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void resolvePromptTranslations(parsedTokens.filter(token => !isNativePromptText(token.displayTag))).then(items => {
        if (active) setTranslations(items);
      }).catch(error => {
        if (active) console.warn('Prompt translation lookup failed:', error);
      });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [parsedTokens, showTranslations, tagAssistEnabled, translationRevision]);

  const tagTranslationMode = useTagTranslationMode();
  const missingTags = useMemo(() => [...new Set(currentTranslations
    .filter(item => item.source === 'missing')
    .map(item => item.lookupTag))], [currentTranslations]);
  const freeTranslatedTags = useMemo(() => [...new Set(currentTranslations
    .filter(item => item.source === 'free')
    .map(item => item.lookupTag))], [currentTranslations]);

  const translateMissing = async (overwriteFree = false) => {
    const targets = overwriteFree ? freeTranslatedTags : missingTags;
    if (!tagAssistEnabled || !targets.length || translationLoading) return;
    setTranslationLoading(true);
    setTranslationError('');
    try {
      await translateMissingPromptTags(targets, { mode: overwriteFree ? 'ai' : tagTranslationMode, overwriteFree });
    } catch (error) {
      setTranslationError(error instanceof Error ? error.message : '翻译失败');
    } finally {
      setTranslationLoading(false);
    }
  };

  const selectedTokens = promptTokens.filter(token => selectedTagIds.has(token.id));
  const highlightRanges = tagAssistEnabled && showTranslations ? [...selectedTokens.map(token => ({
    start: token.groupStart ?? token.start ?? 0,
    end: token.groupEnd ?? token.end ?? 0,
  })), ...(editingTag ? [{ start: editingTag.start, end: editingTag.end }] : [])].sort((a, b) => a.start - b.start || b.end - a.end) : [];
  const hasHighlight = highlightRanges.length > 0;
  const syncHighlight = useCallback(() => {
    const textarea = textareaRef.current, layer = highlightRef.current, text = highlightTextRef.current;
    if (!textarea || !layer || !text) return;
    const style = getComputedStyle(textarea);
    Object.assign(layer.style, { top: style.borderTopWidth, left: style.borderLeftWidth,
      width: `${textarea.clientWidth}px`, height: `${textarea.clientHeight}px`, color: style.color });
    for (const property of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'wordSpacing', 'textAlign', 'textIndent', 'textTransform', 'tabSize', 'direction', 'wordBreak', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] as const) {
      text.style[property] = style[property];
    }
    text.style.whiteSpace = textarea.wrap === 'off' ? 'pre' : 'pre-wrap';
    text.style.transform = `translate(${-textarea.scrollLeft}px, ${-textarea.scrollTop}px)`;
  }, []);
  useLayoutEffect(syncHighlight);
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!hasHighlight || !textarea) return;
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncHighlight);
    resize?.observe(textarea);
    const theme = new MutationObserver(syncHighlight);
    theme.observe(document.documentElement, { attributes: true });
    textarea.addEventListener('scroll', syncHighlight);
    window.addEventListener('resize', syncHighlight);
    return () => { resize?.disconnect(); theme.disconnect(); textarea.removeEventListener('scroll', syncHighlight); window.removeEventListener('resize', syncHighlight); };
  }, [hasHighlight, syncHighlight]);

  const resolvedAutoHeightMax = autoHeightMax || PROMPT_AUTO_HEIGHT_MAX;
  const fitInputHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el || !inputAutoHeight) return;
    fittingInputRef.current = true;
    fitElementAutoHeight(el, resolvedAutoHeightMax, {
      compensateWhenAboveViewport: document.activeElement !== el,
    });
    requestAnimationFrame(() => { fittingInputRef.current = false; });
  }, [inputAutoHeight, resolvedAutoHeightMax]);

  const fitTranslationHeight = useCallback(() => {
    const el = tagListRef.current;
    if (!el || !translationAutoHeight) return;
    fittingTranslationRef.current = true;
    fitElementAutoHeight(el, resolvedAutoHeightMax);
    requestAnimationFrame(() => { fittingTranslationRef.current = false; });
  }, [translationAutoHeight, resolvedAutoHeightMax]);

  useLayoutEffect(() => {
    if (!inputAutoHeight) {
      if (textareaRef.current) {
        textareaRef.current.style.height = '';
        textareaRef.current.style.maxHeight = '';
      }
      return;
    }
    fitInputHeight();
  }, [value, inputAutoHeight, fitInputHeight]);

  useLayoutEffect(() => {
    if (!translationAutoHeight) {
      if (tagListRef.current) {
        tagListRef.current.style.height = '';
        tagListRef.current.style.maxHeight = '';
      }
      return;
    }
    fitTranslationHeight();
  }, [currentTranslations.length, value, translationAutoHeight, showTranslations, tagAssistEnabled, fitTranslationHeight]);

  // 宽度变化会改换行，跟随模式下重新量高。
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || !inputAutoHeight || typeof ResizeObserver === 'undefined') return;
    const resize = new ResizeObserver(() => {
      if (fittingInputRef.current) return;
      fitInputHeight();
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, [inputAutoHeight, fitInputHeight]);

  useEffect(() => {
    const el = tagListRef.current;
    if (!el || !translationAutoHeight || typeof ResizeObserver === 'undefined') return;
    const resize = new ResizeObserver(() => {
      if (fittingTranslationRef.current) return;
      fitTranslationHeight();
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, [translationAutoHeight, showTranslations, tagAssistEnabled, currentTranslations.length, fitTranslationHeight]);

  const clearSelection = () => {
    neutralGroupsRef.current.groups = [];
    selectionAnchorRef.current = { anchorId: null, baseIds: new Set() };
    setSelectedTagIds(new Set());
  };
  const clearPrompt = () => {
    if (!editable || !value) return;
    clearSelection();
    setMutedTags([]);
    setTagInput('');
    closeSuggestions();
    commitValue('');
    setClearActionState('cleared');
    setUndoableAction('clear');
    textareaRef.current?.focus();
  };
  const applyPromptChange = (next: string, action: 'tidy' | 'proofread') => {
    if (!editable || next === value) return;
    clearSelection();
    setMutedTags([]);
    setTagInput('');
    closeSuggestions();
    commitValue(next);
    setClearActionState('cleared');
    setUndoableAction(action);
  };
  const applyTidy = (next: string) => applyPromptChange(next, 'tidy');
  const applyProofread = (next: string) => applyPromptChange(next, 'proofread');
  const deleteSelected = () => {
    if (!editable || !selectedTokens.length) return;
    commitValue(removePromptTagTokens(value, selectedTokens));
    clearSelection();
  };
  // 暂时屏蔽：选中 Tag 后直接从提示词移出，在翻译区原位留一条虚线胶囊供点按恢复。
  const muteSelected = () => {
    if (!editable || !selectedTokens.length) return;
    const groups = new Map<string, PromptTagToken[]>();
    selectedTokens.forEach(token => groups.set(token.groupId || token.id, [...(groups.get(token.groupId || token.id) || []), token]));
    const muted = [...groups.values()].map(members => {
      const first = members[0], last = members[members.length - 1];
      const start = first.groupStart ?? first.start ?? 0;
      const end = first.groupEnd ?? last.end ?? start;
      const before = promptTokens.filter(token => (token.groupEnd ?? token.end ?? 0) <= start).at(-1);
      const after = promptTokens.find(token => (token.groupStart ?? token.start ?? 0) >= end);
      const chinese = members.map(member => currentTranslations.find(item => item.id === member.id)?.chinese).filter(Boolean).join(', ');
      return {
        id: `muted-${mutedIdRef.current++}`,
        raw: value.slice(start, end),
        label: members.map(member => member.displayTag).join(', '),
        chinese: chinese || undefined,
        tags: members.map(member => member.lookupTag),
        beforeTag: before?.lookupTag,
        afterTag: after?.lookupTag,
      };
    }).filter(item => item.raw.trim());
    if (!muted.length) return;
    const next = removePromptTagTokens(value, selectedTokens);
    if (next === value) return;
    commitValue(next);
    setMutedTags(current => [...current.filter(item => !muted.some(added => added.raw === item.raw)), ...muted]);
    clearSelection();
  };
  const unmuteTag = (id: string) => {
    if (!editable) return;
    const item = mutedTags.find(entry => entry.id === id);
    if (!item || value.includes(item.raw)) return;
    const tokens = parsePromptTags(value);
    const afterToken = item.afterTag ? tokens.find(token => token.lookupTag === item.afterTag) : undefined;
    const beforeToken = item.beforeTag ? [...tokens].reverse().find(token => token.lookupTag === item.beforeTag) : undefined;
    const offset = afterToken ? afterToken.groupStart ?? afterToken.start ?? value.length
      : beforeToken ? beforeToken.groupEnd ?? beforeToken.end ?? value.length
        : value.length;
    const { value: next } = insertPromptText(value, offset, item.raw);
    if (next === value) return;
    // 恢复项保留记录而不删除：撤销这次恢复会回到被屏蔽的状态，胶囊可再次显示并恢复原文。
    commitValue(next);
  };
  // 文本里已带回屏蔽原文（粘贴或撤销）时不重复显示恢复入口，但保留记录供再次撤销后使用。
  const visibleMutedTags = mutedTags.filter(item => !value.includes(item.raw));
  const insertTags = (text: string) => {
    const addition = text.trim();
    if (!editable || !addition) return;
    const token = insertionIndex === null ? undefined : promptTokens[insertionIndex];
    const previous = insertionIndex === null ? undefined : promptTokens[insertionIndex - 1];
    const offset = token ? (token.groupId && token.groupId !== previous?.groupId ? token.groupStart : token.start) ?? value.length : value.length;
    const { value: next, start } = insertPromptText(value, offset, addition);
    commitValue(next);
    setInsertionIndex(null);
    setTagInput('');
    closeSuggestions();
    clearSelection();
    return { value: next, start };
  };
  const finishTagInput = (text: string) => {
    let committed: { value: string; start: number } | undefined;
    if (editingTag) {
      const replacement = text.trim();
      if (replacement) {
        const next = value.slice(0, editingTag.start) + replacement + value.slice(editingTag.end);
        commitValue(next);
        committed = { value: next, start: editingTag.start };
      }
    } else committed = insertTags(text);
    setTagInput('');
    setInsertionIndex(null);
    setEditingTag(null);
    closeSuggestions();
    return committed;
  };
  const editTag = (item: PromptTagToken) => {
    if (!editable || item.start === undefined || item.end === undefined) return;
    const raw = value.slice(item.start, item.end);
    // 正文可能与 artist: 或数值权重前缀重名，只替换真正的词。
    const prefix = raw.match(/^[{\[\s]*(?:[+-]?(?:\d+(?:\.\d+)?|\.\d+)::\s*)?(?:\(?artists?\s*:\s*)?/i)?.[0] || '';
    const contentOffset = raw.indexOf(item.displayTag, prefix.length);
    if (contentOffset < 0) return;
    closeSuggestions();
    clearSelection();
    setInsertionIndex(null);
    setTagInput(item.displayTag);
    setEditingTag({ id: item.id, start: item.start + contentOffset, end: item.start + contentOffset + item.displayTag.length });
    requestAnimationFrame(() => { tagInputRef.current?.focus(); tagInputRef.current?.select(); });
  };
  const copySelection = (event: React.ClipboardEvent, cut = false) => {
    if ((event.target as HTMLElement).closest('input, textarea, [contenteditable="true"]') || window.getSelection()?.toString() || !selectedTokens.length || cut && !editable) return;
    event.clipboardData.setData('text/plain', removePromptTagTokens(value, promptTokens.filter(token => !selectedTagIds.has(token.id))));
    event.preventDefault();
    if (cut) deleteSelected();
  };
  const selectedWeightKinds = new Set<'brace' | 'numeric'>(selectedTokens.map(token => token.groupKind === 'numeric' ? 'numeric' : 'brace'));
  const selectedWeightKind = selectedWeightKinds.size === 1 ? [...selectedWeightKinds][0] : undefined;
  const hasSelectedWeight = selectedTokens.some(token => token.groupKind);
  const selectedWeightValues = selectedTokens.map(token => token.groupKind === 'numeric'
    ? Number(token.groupWeight || 1)
    : 1.05 ** (token.groupKind === 'brace' ? token.groupLevel || 1 : token.groupKind === 'bracket' ? -(token.groupLevel || 1) : 0));
  const selectedWeightValue = selectedWeightValues[0] ?? 1;
  // 比较实际倍率，仅容忍浮点计算误差，不把显示时的小数取舍用于判断。
  const differentWeights = selectedWeightValues.some(weight => Math.abs(weight - selectedWeightValue) > 1e-12 * Math.max(1, Math.abs(weight), Math.abs(selectedWeightValue)));
  const displayedWeight = selectedWeightValues.length && !differentWeights && Number.isFinite(selectedWeightValue) ? String(Number(selectedWeightValue.toFixed(6))) : '';
  const selectionKey = selectedTokens.map(token => token.id).join('|');
  const [weightInput, setWeightInput] = useState('');
  const [weightInputEdited, setWeightInputEdited] = useState(false);
  const [weightKind, setWeightKind] = useState<'brace' | 'numeric'>('brace');
  useEffect(() => {
    setWeightInput(displayedWeight);
    setWeightInputEdited(false);
  }, [displayedWeight, selectionKey, weightKind]);
  useEffect(() => {
    if (hasSelectedWeight && selectedWeightKind) setWeightKind(selectedWeightKind);
  }, [hasSelectedWeight, selectedWeightKind, selectionKey]);
  useEffect(() => {
    const validIds = new Set(promptTokens.map(token => token.id));
    neutralGroupsRef.current.groups = neutralGroupsRef.current.groups.filter(({ start, end }) => {
      const members = promptTokens.filter(token => token.start !== undefined && token.start >= start && token.end !== undefined && token.end <= end);
      return members.length > 1 && members.every(token => selectedTagIds.has(token.id));
    });
    setSelectedTagIds(current => {
      const next = new Set([...current].filter(id => validIds.has(id)));
      return next.size === current.size ? current : next;
    });
    if (selectionAnchorRef.current.anchorId && !validIds.has(selectionAnchorRef.current.anchorId)) {
      selectionAnchorRef.current.anchorId = null;
    }
    if (selectionAnchorRef.current.baseIds.size) {
      selectionAnchorRef.current.baseIds = new Set([...selectionAnchorRef.current.baseIds].filter(id => validIds.has(id)));
    }
  }, [promptTokens, selectedTagIds]);

  const commitWeightInput = () => {
    if (!editable || weightKind !== 'numeric' || !weightInputEdited) return;
    const next = Number(weightInput);
    if (!weightInput.trim() || !Number.isFinite(next) || !selectedTokens.length) {
      setWeightInput(displayedWeight);
      setWeightInputEdited(false);
      return;
    }
    const uniqueGroupIds = new Set(selectedTokens.map(t => t.groupId).filter(Boolean));
    const allNumeric = selectedTokens.length > 0 && selectedTokens.every(t => t.groupKind === 'numeric');
    if (uniqueGroupIds.size === 1 && allNumeric) {
      applyWeight('numeric', next);
    } else {
      applyWeightWrap('numeric', next);
    }
    setWeightInputEdited(false);
  };

  const replaceSelectedGroups = (transform: (raw: string, token: PromptTagToken) => string) => {
    if (!editable || !selectedTokens.length) return;
    const groups = new Map<string, PromptTagToken[]>();
    selectedTokens.forEach(token => groups.set(token.groupId || token.id, [...(groups.get(token.groupId || token.id) || []), token]));
    const replacements = [...groups.values()].map(tokens => {
      const first = tokens[0];
      const start = first.groupStart ?? first.start ?? 0;
      const end = first.groupEnd ?? first.end ?? start;
      const raw = value.slice(start, end);
      const next = transform(raw, first);
      const neutral = Boolean(first.groupId) && tokens.length > 1 && (!first.groupKind && next === raw
        || next !== raw && next === transformPromptWeight(raw, first, 'remove'));
      return { start, end, value: next, neutral };
    }).filter(item => Boolean(item.value)).sort((a, b) => b.start - a.start);
    let nextValue = value;
    replacements.forEach(item => { nextValue = nextValue.slice(0, item.start) + item.value + nextValue.slice(item.end); });
    let offset = 0;
    const neutralGroups = [...replacements].reverse().flatMap(item => {
      const start = item.start + offset;
      offset += item.value.length - (item.end - item.start);
      return item.neutral ? [{ start, end: start + item.value.length }] : [];
    });
    neutralGroupsRef.current = { value: nextValue, groups: neutralGroups };
    commitValue(nextValue);
  };

  const applyWeight = (mode: 'up' | 'down' | 'remove' | 'numeric', numericWeight?: number, step = 0.1) => {
    if (mode === 'numeric' && !Number.isFinite(numericWeight)) return;
    replaceSelectedGroups((raw, token) => !token.groupKind && weightKind === 'numeric' && (mode === 'up' || mode === 'down')
      ? wrapPromptTag(raw, token, 'numeric', 1 + (mode === 'up' ? step : -step))
      : transformPromptWeight(raw, token, mode, numericWeight, step));
  };

  const applyWeightWrap = (kind: PromptWeightKind, numericWeight?: number) => {
    if (!selectedTokens.length) return;
    const nextValue = wrapPromptTagTokens(value, selectedTokens, kind, numericWeight);
    if (nextValue !== value) commitValue(nextValue);
  };

  useEffect(() => () => {
    if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
    if (searchTimerRef.current !== null) window.clearTimeout(searchTimerRef.current);
    requestIdRef.current++;
  }, []);

  useEffect(() => {
    if (tagAssistEnabled) return;
    closeSuggestions();
    setTranslations([]);
    setTranslationError('');
    clearSelection();
  }, [tagAssistEnabled, closeSuggestions]);

  useEffect(() => {
    if (!editable || !tagAssistEnabled || !showTranslations) {
      setEditingTag(null);
      setTagInput('');
      setInsertionIndex(null);
      if (!editable || completionSource === 'tag') closeSuggestions();
    }
  }, [editable, completionSource, tagAssistEnabled, showTranslations, closeSuggestions]);

  const refreshSuggestions = useCallback((
    nextValue = value,
    caret = textareaRef.current?.selectionStart ?? 0,
    source: 'prompt' | 'tag' = 'prompt',
    options?: { category?: CompletionCategoryId; immediate?: boolean },
  ) => {
    if (!completionEnabled || !editable || composingRef.current) return;
    if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
    if (searchTimerRef.current !== null) window.clearTimeout(searchTimerRef.current);
    blurTimerRef.current = null;
    searchTimerRef.current = null;
    // 同一输入框继续输入时保留旧候选，仅让旧查询失效，等完整新结果到达再替换。
    if (source !== completionSource || options?.immediate) setSuggestions([]);
    setCompletionSource(source);
    const nextTarget = findCompletionTarget(nextValue, caret);
    setTarget(nextTarget);
    setActiveIndex(-1);
    const requestId = ++requestIdRef.current;

    if (!nextTarget) {
      setSuggestions([]);
      setIsLoading(false);
      completionCategoryRef.current = 'all';
      setCompletionCategory('all');
      setCompletionArtistPrefix(false);
      lastCompletionRef.current = null;
      return;
    }

    lastCompletionRef.current = { value: nextValue, caret, source };
    const artistPrefix = /artists?:\s*$/i.test(nextValue.slice(0, nextTarget.replaceStart))
      || Boolean(source === 'tag' && editingTag && /artists?:\s*$/i.test(value.slice(0, editingTag.start)));
    setCompletionArtistPrefix(artistPrefix);

    const libraryOnly = isLibraryOnlyQuery(nextTarget.query);
    const requestedCategory = options?.category ?? completionCategoryRef.current;
    const effective: CompletionCategoryId = libraryOnly || !tagAssistEnabled
      ? 'library'
      : artistPrefix
        ? 'artist'
        : requestedCategory === 'library' && !personalLibrary
          ? 'all'
          : requestedCategory;

    const runSearch = () => {
      const personal: PromptSuggestion[] = (personalLibrary && !artistPrefix && (effective === 'all' || effective === 'library')
        ? searchLibraryEntries(personalLibrary.chains, nextTarget.query, libraryField)
        : []
      ).map(entry => ({
        name: entry.name, chinese: libraryFieldText(entry, libraryField), category: -1, categoryLabel: t(librarySectionOf(entry) === 'saved' ? '组合' : librarySectionOf(entry) === 'originals' ? '原文' : '片段'), postCount: 0, isNovelAI: false, libraryEntry: entry,
      }));

      if (effective === 'library') {
        if (requestId === requestIdRef.current) {
          setSuggestions(personal);
          setIsLoading(false);
        }
        return;
      }

      const categoryDef = COMPLETION_CATEGORIES.find(item => item.id === effective);
      const searchPromise = effective === 'all'
        ? searchTagDictionary(nextTarget.query)
        : searchTagDictionary(nextTarget.query, 20, { categories: categoryDef?.categories });

      void searchPromise.then(results => {
        if (requestId === requestIdRef.current) {
          setSuggestions(effective === 'all' ? [...personal, ...results] : results);
        }
      }).catch(error => {
        if (requestId === requestIdRef.current) setSuggestions(effective === 'all' ? personal : []);
        console.warn('Tag autocomplete search failed:', error);
      }).finally(() => {
        if (requestId === requestIdRef.current) setIsLoading(false);
      });
    };

    setIsLoading(true);
    if (options?.immediate) {
      runSearch();
    } else {
      searchTimerRef.current = window.setTimeout(() => {
        searchTimerRef.current = null;
        runSearch();
      }, 80);
    }
  }, [editable, tagAssistEnabled, completionEnabled, personalLibrary, libraryField, value, editingTag, completionSource]);

  const selectSuggestion = (suggestion: PromptSuggestion) => {
    if (!target || !editable) return;
    const input = completionSource === 'tag' ? tagInputRef.current : textareaRef.current;
    const sourceValue = completionSource === 'tag' ? tagInput : value;
    if (suggestion.libraryEntry && (librarySectionOf(suggestion.libraryEntry) === 'saved' || suggestion.libraryEntry.negativePrompt?.trim()) && !libraryField?.negative) {
      let edit: LibraryCompletionEdit = { value, start: target.replaceStart, end: target.replaceEnd, field: libraryField || {} };
      if (completionSource === 'tag') {
        const committed = finishTagInput(tagInput);
        if (!committed) return;
        const offset = committed.start - (tagInput.length - tagInput.trimStart().length);
        edit = { ...edit, value: committed.value, start: offset + target.replaceStart, end: offset + Math.min(target.replaceEnd, tagInput.trimEnd().length) };
      }
      setLibrarySelection({ entry: suggestion.libraryEntry, edit });
      closeSuggestions();
      return;
    }
    const insertion = suggestion.libraryEntry ? libraryFieldText(suggestion.libraryEntry, libraryField) : suggestion.name;
    const nextValue = sourceValue.slice(0, target.replaceStart)
      + insertion
      + sourceValue.slice(target.replaceEnd);
    const nextCaret = target.replaceStart + insertion.length + target.closingLength;
    if (completionSource === 'tag') setTagInput(nextValue);
    else commitValue(nextValue);
    closeSuggestions();
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(nextCaret, nextCaret);
      closeSuggestions();
    });
  };

  const libraryOnly = Boolean(target && isLibraryOnlyQuery(target.query));
  const availableCategories = useMemo(() => {
    if (libraryOnly || !tagAssistEnabled) return COMPLETION_CATEGORIES.filter(item => item.id === 'library');
    if (completionArtistPrefix) return COMPLETION_CATEGORIES.filter(item => item.id === 'artist');
    return COMPLETION_CATEGORIES.filter(item => item.id !== 'library' || Boolean(personalLibrary));
  }, [libraryOnly, tagAssistEnabled, completionArtistPrefix, personalLibrary]);
  const effectiveCategory: CompletionCategoryId = libraryOnly || !tagAssistEnabled
    ? 'library'
    : completionArtistPrefix
      ? 'artist'
      : (availableCategories.some(item => item.id === completionCategory) ? completionCategory : 'all');
  const hasActiveCategoryFilter = effectiveCategory !== 'all' && !libraryOnly && !completionArtistPrefix && tagAssistEnabled;

  const switchCompletionCategory = (nextCategory: CompletionCategoryId) => {
    if (nextCategory === effectiveCategory) return;
    completionCategoryRef.current = nextCategory;
    setCompletionCategory(nextCategory);
    const ctx = lastCompletionRef.current;
    if (ctx) refreshSuggestions(ctx.value, ctx.caret, ctx.source, { category: nextCategory, immediate: true });
    if (listScrollRef.current) listScrollRef.current.scrollTop = 0;
    categoryTabRefs.current[nextCategory]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  };

  const isOpen = completionEnabled && editable && (completionSource === 'prompt' || showTranslations)
    && Boolean(target && (suggestions.length > 0 || isLoading || hasActiveCategoryFilter));
  const handleCompletionKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    if (composingRef.current || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || !isOpen
      || event.currentTarget !== (completionSource === 'tag' ? tagInputRef.current : textareaRef.current)) return false;
    if (event.key === 'Tab' && availableCategories.length > 1) {
      event.preventDefault();
      event.stopPropagation();
      const currentIdx = availableCategories.findIndex(item => item.id === effectiveCategory);
      const step = event.shiftKey ? -1 : 1;
      const nextCategory = availableCategories[(currentIdx + step + availableCategories.length) % availableCategories.length].id;
      switchCompletionCategory(nextCategory);
      return true;
    }
    if (suggestions.length > 0) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex(index => event.key === 'ArrowDown'
          ? index < 0 ? 0 : (index + 1) % suggestions.length
          : index < 0 ? suggestions.length - 1 : (index - 1 + suggestions.length) % suggestions.length);
        return true;
      }
      if (event.key === 'Enter' && activeIndex >= 0) {
        event.preventDefault();
        selectSuggestion(suggestions[activeIndex]);
        return true;
      }
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      // 只关补全浮层：不把 Esc 继续传给外层容器（例如提取面板会把 Esc 当成关闭整个面板）。
      event.stopPropagation();
      closeSuggestions();
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (!isOpen) return;
    const listbox = listScrollRef.current;
    const option = optionRefs.current[activeIndex];
    if (!listbox || !option) return;

    const optionTop = option.offsetTop;
    const optionBottom = optionTop + option.offsetHeight;
    if (optionTop < listbox.scrollTop) {
      listbox.scrollTop = optionTop;
    } else if (optionBottom > listbox.scrollTop + listbox.clientHeight) {
      listbox.scrollTop = optionBottom - listbox.clientHeight;
    }
  }, [activeIndex, isOpen, suggestions]);

  useEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      const rect = (completionSource === 'tag' ? tagInputRef.current : textareaRef.current)?.getBoundingClientRect();
      if (!rect) return;
      const viewportHeight = window.visualViewport?.height || window.innerHeight;
      const below = viewportHeight - rect.bottom;
      const showUp = below < 240 && rect.top > below;
      const width = Math.min(560, Math.max(280, rect.width));
      // 浮层跟随当前输入位置，限制在视口内，避免末尾输入框的候选溢出右侧。
      const next: React.CSSProperties = {
        position: 'fixed',
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
        top: showUp ? undefined : rect.bottom + 4,
        bottom: showUp ? window.innerHeight - rect.top + 4 : undefined,
        width,
        maxHeight: 'min(20rem, 45dvh)',
        zIndex: 9999,
      };
      if (Object.entries(next).every(([key, value]) => popupStyleRef.current[key as keyof React.CSSProperties] === value)) return;
      popupStyleRef.current = next;
      setPopupStyle(next);
      setDropUp(showUp);
    };
    updatePosition();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updatePosition);
    if (textareaRef.current) observer?.observe(textareaRef.current);
    if (completionSource === 'tag' && tagInputRef.current?.parentElement) observer?.observe(tagInputRef.current.parentElement);
    window.visualViewport?.addEventListener('resize', updatePosition);
    window.addEventListener('resize', updatePosition);
    // 捕获阶段监听滚动：容器滚动时弹窗跟随输入框移动，不被裁切
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      observer?.disconnect();
      window.visualViewport?.removeEventListener('resize', updatePosition);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, completionSource]);

  const clearUndo = clearActionState === 'cleared' && undoableAction === 'clear';
  const actionButtonClass = "mobile-touch flex h-7 w-7 items-center justify-center rounded-md p-1 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100";
  const copyAction = onCopy ? (
    <button type="button"
      disabled={!value.trim()}
      aria-label={t(copyTitle || '复制提示词')}
      title={t(copyTitle || '复制提示词')}
      onMouseDown={event => event.preventDefault()}
      onClick={() => onCopy(value)}
      className={actionButtonClass}>
      <Copy aria-hidden="true" className="h-4 w-4" />
    </button>
  ) : null;
  const clearAction = <button type="button"
    disabled={!editable || (!value.length && !clearUndo)}
    aria-label={t(clearUndo ? '撤销清空' : '清空当前提示词')}
    title={t(clearUndo ? '撤销清空' : '清空当前提示词')}
    onMouseDown={event => event.preventDefault()}
    onClick={() => { if (clearUndo) moveHistory(); else clearPrompt(); textareaRef.current?.focus(); }}
    className={actionButtonClass}>
    {clearUndo ? <Undo2 aria-hidden="true" className="h-4 w-4" /> : <Eraser aria-hidden="true" className="h-4 w-4" />}
  </button>;
  const tagInputField = <span key="tag-input" className="inline-grid min-w-[4ch] max-w-full grid-cols-[minmax(0,1fr)] rounded-md border border-[var(--nai-accent)] bg-[color-mix(in_srgb,var(--nai-accent)_8%,transparent)] font-mono text-micro leading-tight ring-1 ring-inset ring-[color-mix(in_srgb,var(--nai-accent)_35%,transparent)]">
    <span aria-hidden="true" className="invisible min-w-0 whitespace-pre-wrap px-1 py-0.5 [grid-area:1/1] [overflow-wrap:anywhere]">{tagInput + '\u200b'}</span>
    <textarea ref={tagInputRef} rows={1} cols={1} role="combobox" aria-label={t(editingTag ? '修改提示词' : insertionIndex === currentTranslations.length ? '添加提示词' : '插入提示词')} value={tagInput}
    aria-autocomplete="list" aria-expanded={isOpen && completionSource === 'tag'}
    aria-controls={isOpen && completionSource === 'tag' ? listboxId : undefined}
    aria-activedescendant={isOpen && completionSource === 'tag' && suggestions[activeIndex] ? `${listboxId}-${activeIndex}` : undefined}
    onChange={event => {
      setTagInput(event.target.value);
      refreshSuggestions(event.target.value, event.target.selectionStart ?? event.target.value.length, 'tag');
    }}
    onFocus={event => {
      composingRef.current = false;
      setTagComposing(false);
      preloadTagDictionary();
      refreshSuggestions(event.currentTarget.value, event.currentTarget.selectionStart ?? 0, 'tag');
    }}
    onClick={event => { event.stopPropagation(); refreshSuggestions(event.currentTarget.value, event.currentTarget.selectionStart ?? 0, 'tag'); }}
    onDoubleClick={event => event.stopPropagation()}
    onBlur={event => {
      if (composingRef.current || listboxRef.current?.contains(event.relatedTarget as Node)) return;
      finishTagInput(event.currentTarget.value);
    }}
    onKeyDown={event => {
      // Safari 的 compositionend 先于确认中文候选的 Enter 触发，此时只剩 keyCode 229 可识别。
      if (composingRef.current || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
      if (!(editingTag && event.key === 'Escape') && handleCompletionKeyDown(event)) return;
      if (event.key === 'Enter') { event.preventDefault(); finishTagInput(tagInput); }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setTagInput(''); setInsertionIndex(null); setEditingTag(null); closeSuggestions(); }
    }}
    onCompositionStart={() => { composingRef.current = true; setTagComposing(true); closeSuggestions(); }}
    onCompositionEnd={event => {
      composingRef.current = false;
      setTagComposing(false);
      if (document.activeElement !== event.currentTarget) finishTagInput(event.currentTarget.value);
      else refreshSuggestions(event.currentTarget.value, event.currentTarget.selectionStart ?? event.currentTarget.value.length, 'tag');
    }}
    style={{ font: 'inherit', lineHeight: 'inherit', letterSpacing: 'inherit', color: 'inherit', minHeight: 0, height: '100%', width: '100%', padding: '0.125rem 0.25rem', border: 0, borderRadius: 'inherit', background: 'transparent', boxShadow: 'none', outline: 'none', outlineOffset: 0 }}
    className="min-w-0 resize-none overflow-hidden whitespace-pre-wrap outline-none [grid-area:1/1] [overflow-wrap:anywhere]" />
    {!editingTag && tagInput.trim() && <span className="min-w-0 max-w-full whitespace-pre-wrap px-1 pb-0.5 font-sans text-xs font-medium [grid-area:2/1] [overflow-wrap:anywhere]">{draftChinese}</span>}
  </span>;
  const insertionAt = (index: number, placement: 'end' | 'edge' | 'inner' = 'end') => {
    // 插入缝只留窄空白（决策：不显示加号／占位框）。不用 mobile-touch，且词间热区采用绝对定位贴附缝隙，
    // 避免多行权重组占满整行时，独立 flex 插入缝被挤到下一行独自撑出整行空白。
    if (!editable) return null;
    if (insertionIndex === index) return placement === 'end' ? tagInputField : null;
    const slotClass = placement === 'end'
      ? `prompt-insert-slot inline-flex min-w-3 flex-1 ${currentTranslations.length ? 'min-h-8' : 'min-h-6'}`
      : placement === 'inner'
        ? 'prompt-insert-slot absolute -left-1.5 inset-y-0 z-10 inline-flex w-3 shrink-0'
        : 'prompt-insert-slot absolute -left-3 inset-y-0 z-10 inline-flex w-3 shrink-0';
    return <button key={`insert:${index}`} type="button" data-prompt-insert-slot={placement} aria-label={index < currentTranslations.length ? t('插入提示词：位置 {0}', [index + 1]) : t('在末尾插入提示词')}
      onMouseDown={event => { if (!editingTag) event.preventDefault(); event.stopPropagation(); }}
      onDoubleClick={event => event.stopPropagation()}
      onClick={event => {
        event.stopPropagation(); closeSuggestions();
        setEditingTag(null);
        setInsertionIndex(index);
        requestAnimationFrame(() => tagInputRef.current?.focus());
      }}
      style={{ outline: 'none' }}
      className={`${slotClass} cursor-text rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--nai-accent)]`} />;
  };
  const libraryAction = personalLibrary && promptLibraryActions !== false
    ? <PromptLibraryFieldActions value={value} onText={commitValue} field={libraryField} disabled={!editable} mode={promptLibraryActions === 'save' ? 'save' : 'both'} />
    : null;
  const tidyAction = promptTidy
    ? <PromptTidyActions value={value} disabled={!editable} notify={promptTidy.notify} sample={promptTidy.sample}
      onApply={applyTidy} onProofread={applyProofread} lastAction={undoableAction === 'proofread' ? 'proofread' : 'tidy'}
      canUndo={clearActionState === 'cleared'} onUndo={() => { moveHistory(); textareaRef.current?.focus(); }} />
    : null;
  const reverseAction = reverseTag
    ? <button type="button" aria-label={t('从图片反推 Tag 到这一栏')} title={t('上传或粘贴图片，识别后追加到这一栏')} disabled={!editable || reverseTag.disabled} onClick={event => { event.stopPropagation(); reverseTag.onReverse(); }}
      className={actionButtonClass}><ScanSearch className="h-4 w-4" /></button>
    : null;
  const promptActions = <>{reverseAction}{tidyAction}{libraryAction}{copyAction}{clearAction}</>;

  return (
    <div data-lab-prompt-field="true" className={`group relative ${containerClassName}`} onKeyDownCapture={event => {
      if (libraryInfo || (event.target as HTMLElement).closest('[data-prompt-library-info]')) return;
      if (event.nativeEvent.isComposing) return;
      const field = (event.target as HTMLElement).closest('input, textarea, [contenteditable="true"]');
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && !event.altKey && (!field || field === textareaRef.current)) {
        if (key === 'z' || key === 'y') {
          const redo = key === 'y' || event.shiftKey;
          if (moveHistory(redo)) {
            event.preventDefault();
            event.stopPropagation();
            if (field === textareaRef.current) textareaRef.current?.focus();
            return;
          }
          // 输入框自身历史为空时不拦截事件，交由外层工作台 Ctrl+Z 兜底。
        }
      }
      if (!tagAssistEnabled || !showTranslations) return;
      if ((event.ctrlKey || event.metaKey) && !field && key === 'a') {
        event.preventDefault();
        const allIds = new Set(promptTokens.map(token => token.id));
        selectionAnchorRef.current = { anchorId: promptTokens[0]?.id ?? null, baseIds: new Set(allIds) };
        setSelectedTagIds(allIds);
      }
      if (event.key === 'Escape' && selectedTagIds.size > 0) { event.preventDefault(); event.stopPropagation(); clearSelection(); }
    }}>
      {clearActionSlotRef && clearActionTarget ? createPortal((libraryAction || tidyAction || copyAction) ? <span className="flex items-center gap-1">{promptActions}</span> : promptActions, clearActionTarget) : <div className="mb-1 flex justify-end gap-1">{promptActions}</div>}
      {librarySelection && <PromptLibraryChooser value={value} onText={commitValue} field={libraryField} initialEntry={librarySelection.entry} completion={librarySelection.edit} onClose={() => setLibrarySelection(null)} />}
      <div className="relative min-w-0">
      <textarea
        {...textareaProps}
        ref={textareaRef}
        disabled={disabled}
        readOnly={readOnly}
        value={value}
        className={`${(className || '').replace(/\b(?:resize-(?:none|y|x)|overflow-y-auto)\b/g, '').replace(/\s+/g, ' ').trim()} ${inputAutoHeight ? 'resize-none overflow-y-auto' : 'resize-y'}`}
        style={{ ...textareaProps.style, ...(inputAutoHeight || autoHeightMax ? { maxHeight: resolvedAutoHeightMax } : {}), ...(hasHighlight ? { WebkitTextFillColor: 'transparent', caretColor: 'var(--nai-accent)' } : {}) }}
        role={completionEnabled ? 'combobox' : undefined}
        aria-autocomplete={completionEnabled ? 'list' : undefined}
        aria-expanded={completionEnabled ? isOpen && completionSource === 'prompt' : undefined}
        aria-controls={completionEnabled && isOpen && completionSource === 'prompt' ? listboxId : undefined}
        aria-activedescendant={completionEnabled && isOpen && completionSource === 'prompt' && suggestions[activeIndex] ? `${listboxId}-${activeIndex}` : undefined}
        onChange={(event) => {
          commitValue(event.target.value, true);
          clearSelection();
          if (completionEnabled) refreshSuggestions(event.target.value, event.target.selectionStart);
        }}
        onFocus={(event) => {
          composingRef.current = false;
          if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
          if (completionEnabled) {
            if (tagAssistEnabled) preloadTagDictionary();
            refreshSuggestions(event.currentTarget.value, event.currentTarget.selectionStart);
          }
          onFocus?.(event);
        }}
        onBlur={(event) => {
          if (!listboxRef.current?.contains(event.relatedTarget as Node)) {
            blurTimerRef.current = window.setTimeout(closeSuggestions, 120);
          }
          onBlur?.(event);
        }}
        onClick={(event) => {
          if (completionEnabled) refreshSuggestions(event.currentTarget.value, event.currentTarget.selectionStart);
          onClick?.(event);
        }}
        onKeyUp={onKeyUp}
        onKeyDown={(event) => {
          if (handleCompletionKeyDown(event)) return;
          onKeyDown?.(event);
        }}
        onCompositionStart={(event) => {
          composingRef.current = true;
          closeSuggestions();
          onCompositionStart?.(event);
        }}
        onCompositionEnd={(event) => {
          composingRef.current = false;
          if (completionEnabled) refreshSuggestions(event.currentTarget.value, event.currentTarget.selectionStart);
          onCompositionEnd?.(event);
        }}
      />
      {hasHighlight && <div ref={highlightRef} aria-hidden="true" data-prompt-highlight-layer className="pointer-events-none absolute overflow-hidden" style={{ WebkitTextFillColor: 'currentColor', overflowAnchor: 'none' }}>
        {/* 保留原生输入与选区，只用同尺寸文字层显示逐段颜色。 */}
        <div ref={highlightTextRef} style={{ boxSizing: 'border-box', overflowWrap: 'break-word' }}>
          {(() => {
            const parts: React.ReactNode[] = [];
            let cursor = 0;
            for (const range of highlightRanges) {
              const start = Math.max(cursor, range.start), end = Math.min(value.length, range.end);
              if (end <= start) continue;
              parts.push(value.slice(cursor, start), <span key={`${start}:${end}`} data-prompt-highlight className="text-[var(--nai-accent)]">{value.slice(start, end)}</span>);
              cursor = end;
            }
            return [...parts, value.slice(cursor), '\u200b'];
          })()}
        </div>
      </div>}
      </div>

      {libraryInfo && <React.Suspense fallback={null}><PromptTagLibraryInfo target={libraryInfo} onClose={() => setLibraryInfo(null)} /></React.Suspense>}

      {tagAssistEnabled && showTranslations && (currentTranslations.length > 0 || visibleMutedTags.length > 0 || insertionIndex !== null) && (
        <div className="prompt-tag-assist appearance-group mt-1 rounded-lg border border-gray-200 bg-gray-50/80 px-2.5 py-2 dark:border-gray-700 dark:bg-gray-900/55" aria-label={t("提示词中文翻译")} tabIndex={0}
          onCopy={event => copySelection(event)} onCut={event => copySelection(event, true)}
          onPaste={event => {
            if ((event.target as HTMLElement).closest('input, textarea, [contenteditable="true"]') || !editable) return;
            const text = event.clipboardData.getData('text/plain');
            if (text.trim()) { event.preventDefault(); insertTags(text); }
          }}>
          {/* 触屏通过框外把手调高，内容区仍允许滚动传递，鼠标保留原生右下角拖拽。 */}
          <div ref={tagListRef} data-empty={currentTranslations.length === 0 ? 'true' : 'false'} className={`flex flex-wrap content-start items-start gap-x-3 gap-y-1.5 overflow-y-auto px-3 py-1.5 ${currentTranslations.length ? 'min-h-12' : insertionIndex !== null ? 'min-h-10' : 'min-h-9'} ${translationAutoHeight ? 'h-auto' : currentTranslations.length ? (autoHeightMax ? 'h-auto' : 'h-36') : insertionIndex !== null ? 'h-auto' : 'h-9'} ${translationAutoHeight ? 'overscroll-contain' : 'pointer-fine:resize-y pointer-fine:overscroll-contain'}`} style={translationAutoHeight || autoHeightMax ? { maxHeight: resolvedAutoHeightMax } : undefined}>
            {(() => {
              // 权重组按连续区间渲染为单个胶囊：中间无间隔、强调色贯穿，选择粒度也是整组。
              const nodes: React.ReactNode[] = [];
              let cursor = 0;
              // 已屏蔽的 Tag 不另设收纳区，按前后锚点放回翻译区原来的位置。
              const groupStartAt = (index: number) => {
                const groupId = currentTranslations[index]?.groupId;
                if (!groupId) return index;
                let start = index;
                while (start > 0 && currentTranslations[start - 1].groupId === groupId) start--;
                return start;
              };
              const groupEndAt = (index: number) => {
                const groupId = currentTranslations[index]?.groupId;
                if (!groupId) return index + 1;
                let end = index + 1;
                while (end < currentTranslations.length && currentTranslations[end].groupId === groupId) end++;
                return end;
              };
              const mutedBefore = new Map<number, MutedPromptTag[]>();
              const mutedEnd: MutedPromptTag[] = [];
              visibleMutedTags.forEach(item => {
                let index = -1;
                if (item.afterTag) {
                  const found = currentTranslations.findIndex(token => token.lookupTag === item.afterTag);
                  if (found >= 0) index = groupStartAt(found);
                }
                if (index < 0 && item.beforeTag) {
                  let found = -1;
                  for (let position = currentTranslations.length - 1; position >= 0; position--) {
                    if (currentTranslations[position].lookupTag === item.beforeTag) { found = position; break; }
                  }
                  if (found >= 0) index = groupEndAt(found);
                }
                if (index < 0 || index >= currentTranslations.length) mutedEnd.push(item);
                else mutedBefore.set(index, [...(mutedBefore.get(index) || []), item]);
              });
              const mutedUnit = (item: MutedPromptTag) => {
                // 不额外加图标：只靠虚线、删除线与琥珀色标记，避免胶囊变宽挤动后面的 Tag。
                const hasInfo = Boolean(item.tags?.some(tag => catalogEntries.has(tag)));
                return <button type="button" key={item.id} disabled={!editable} onClick={() => unmuteTag(item.id)}
                  aria-label={t("恢复屏蔽的 Tag：{0}", [item.label])} title={t("点击恢复原文：{0}", [item.raw])}
                  className={`mobile-touch inline-flex min-w-0 max-w-full flex-col rounded-md border border-dashed border-amber-300 bg-amber-50/60 px-2 py-1 text-left leading-tight text-amber-700 transition-colors hover:border-amber-400 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-400 dark:hover:border-amber-700 dark:hover:bg-amber-950/50 ${hasInfo ? 'pr-7' : ''}`}>
                  <span className="min-w-0 max-w-full whitespace-pre-wrap font-mono text-micro line-through [overflow-wrap:anywhere]">{item.label}</span>
                  {item.chinese && <span className="min-w-0 max-w-full whitespace-pre-wrap text-xs font-medium line-through opacity-70 [overflow-wrap:anywhere]">{item.chinese}</span>}
                </button>;
              };
              while (cursor < currentTranslations.length) {
                const mutedHere = mutedBefore.get(cursor);
                const item = currentTranslations[cursor];
                const slotActive = editable && insertionIndex === cursor;
                const leadingSlot = slotActive ? null : insertionAt(cursor, 'edge');
                if (slotActive) nodes.push(tagInputField);
                if (mutedHere?.length) {
                  nodes.push(
                    <span key={`muted-slot:${mutedHere[0].id}`} className="relative inline-flex max-w-full items-start">
                      {leadingSlot}
                      {mutedUnit(mutedHere[0])}
                    </span>,
                    ...mutedHere.slice(1).map(mutedUnit),
                  );
                }
                const unitLeadingSlot = mutedHere?.length ? null : leadingSlot;
                if (!item.groupId) {
                  const selected = selectedTagIds.has(item.id);
                  const warningReason = warningTags?.get(item.lookupTag);
                  nodes.push(
                    <span key={`unit:${item.id}`} className="relative inline-flex max-w-full items-start">
                      {unitLeadingSlot}
                      <div
                        role="button" tabIndex={0} data-agent-interaction="double_click" onKeyDown={event => selectUnitWithKeyboard(event, [item.id])}
                        data-warning-tag={warningReason ? 'true' : undefined}
                        title={warningReason}
                        onMouseDown={event => { if (event.shiftKey) event.preventDefault(); }}
                        onDoubleClick={() => editTag(item)}
                        onClick={event => selectTagUnit([item.id], event.shiftKey)}
                        className={`relative inline-flex min-w-0 max-w-full flex-col rounded-md border px-2 py-1 text-left leading-tight transition-colors ${catalogEntries.has(item.lookupTag) ? 'pr-7' : ''} hover:border-[var(--nai-accent)] ${selected
                          ? 'border-[var(--nai-accent)] bg-[color-mix(in_srgb,var(--nai-accent)_14%,transparent)]'
                          : warningReason
                            ? 'border-red-300 bg-red-50/50 dark:border-red-800/70 dark:bg-red-950/25'
                            : 'appearance-group border-gray-200 bg-white/60 dark:border-gray-700 dark:bg-gray-900/50'}`}
                        aria-pressed={selected}
                      >
                        <span className={`min-w-0 max-w-full whitespace-pre-wrap font-mono text-micro [overflow-wrap:anywhere] ${selected ? 'text-[var(--nai-accent)]' : warningReason ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`} title={warningReason ? `${item.displayTag} — ${warningReason}` : item.displayTag}>
                          {editingTag?.id === item.id ? tagInputField : item.displayTag}
                        </span>
                        <span className={`min-w-0 max-w-full whitespace-pre-wrap text-xs font-medium [overflow-wrap:anywhere] ${selected ? 'text-[var(--nai-accent)]' : warningReason ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`} title={editingTag?.id === item.id ? draftChinese : item.chinese ? (item.source === 'free' ? `${item.chinese}（${t("免费翻译")}）` : item.chinese) : item.source === 'artist' ? t("画师名保持原文") : t("词库暂无翻译")}>{editingTag?.id === item.id ? draftChinese : item.chinese || (item.source === 'artist' ? t("画师") : t("待翻译"))}</span>
                        {infoButton(item)}
                      </div>
                    </span>,
                  );
                  cursor += 1;
                  continue;
                }
                const groupIndex = cursor;
                const members: PromptTagTranslation[] = [];
                while (cursor < currentTranslations.length && currentTranslations[cursor].groupId === item.groupId) {
                  members.push(currentTranslations[cursor]);
                  cursor += 1;
                }
                const first = members[0];
                const last = members[members.length - 1];
                const openSyntax = first.groupKind === 'numeric' ? `${first.groupWeight || '1'}::`
                  : first.groupKind === 'brace' ? '{'.repeat(first.groupLevel || 1)
                    : first.groupKind === 'bracket' ? '['.repeat(first.groupLevel || 1) : '';
                // 原文还没补上结尾 :: 时只显示开头权重，避免翻译区伪造出闭合语法。
                const openWeight = last.groupKind === 'numeric' && last.groupClosed === false;
                const closeSyntax = last.groupKind === 'numeric' ? (last.groupClosed === false ? '' : '::')
                  : last.groupKind === 'brace' ? '}'.repeat(last.groupLevel || 1)
                    : last.groupKind === 'bracket' ? ']'.repeat(last.groupLevel || 1) : '';
                const groupSelected = members.every(member => selectedTagIds.has(member.id));
                const groupIds = members.map(member => member.id);
                const selectedTone = (selected: boolean, hasWarning = false) => selected
                  ? 'text-[var(--nai-accent)]'
                  : hasWarning ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400';
                const groupTextTone = selectedTone(groupSelected);
                nodes.push(
                  <span key={`unit:${item.groupId}`} className="relative inline-flex max-w-full items-start">
                    {unitLeadingSlot}
                    <div
                      role="button" tabIndex={0} onKeyDown={event => selectUnitWithKeyboard(event, groupIds)}
                      onMouseDown={event => { if (event.shiftKey) event.preventDefault(); }}
                      onClick={event => selectTagUnit(groupIds, event.shiftKey)}
                      className={`inline-flex max-w-full flex-wrap items-start overflow-hidden rounded-md border text-left leading-tight transition-colors hover:border-[var(--nai-accent)] ${groupSelected
                        ? 'border-[var(--nai-accent)] bg-[color-mix(in_srgb,var(--nai-accent)_14%,transparent)]'
                        : 'appearance-group border-gray-200 bg-white/60 dark:border-gray-700 dark:bg-gray-900/50'}`}
                      aria-pressed={groupSelected}
                    >
                      {openSyntax && <span title={openWeight ? t("原文缺少结尾 ::，补全后权重才会生效") : undefined} className={`shrink-0 py-1 pl-2 font-mono text-micro font-bold ${groupTextTone}`}>{openSyntax}</span>}
                      {members.map((member, memberIndex) => {
                        const memberSelected = selectedTagIds.has(member.id) || groupSelected;
                        const memberWarning = warningTags?.get(member.lookupTag);
                        const memberTextTone = selectedTone(memberSelected, Boolean(memberWarning));
                        const memberSlotIndex = groupIndex + memberIndex;
                        const memberSlotActive = memberIndex > 0 && editable && insertionIndex === memberSlotIndex;
                        return <React.Fragment key={member.id}>
                          {memberSlotActive && tagInputField}
                          <span
                            data-warning-tag={memberWarning ? 'true' : undefined}
                            title={memberWarning}
                            data-agent-interaction="double_click" aria-label={member.displayTag} onDoubleClick={event => { event.stopPropagation(); editTag(member); }}
                            className={`relative flex min-w-0 max-w-full flex-col px-2 py-1 ${catalogEntries.has(member.lookupTag) ? 'pr-7' : ''} ${memberIndex > 0 ? 'border-l border-gray-200 dark:border-gray-700' : ''}`}>
                            {memberIndex > 0 && !memberSlotActive && insertionAt(memberSlotIndex, 'inner')}
                            <span className={`min-w-0 max-w-full whitespace-pre-wrap font-mono text-micro [overflow-wrap:anywhere] ${memberTextTone}`} title={memberWarning ? `${member.displayTag} — ${memberWarning}` : member.displayTag}>
                              {editingTag?.id === member.id ? tagInputField : member.displayTag}
                            </span>
                            <span className={`min-w-0 max-w-full whitespace-pre-wrap text-xs font-medium [overflow-wrap:anywhere] ${memberTextTone}`} title={editingTag?.id === member.id ? draftChinese : member.chinese ? (member.source === 'free' ? `${member.chinese}（${t("免费翻译")}）` : member.chinese) : member.source === 'artist' ? t("画师名保持原文") : t("词库暂无翻译")}>{editingTag?.id === member.id ? draftChinese : member.chinese || (member.source === 'artist' ? t("画师") : t("待翻译"))}</span>
                            {infoButton(member)}
                          </span>
                        </React.Fragment>;
                      })}
                      {closeSyntax && <span className={`shrink-0 py-1 pr-2 font-mono text-micro font-bold ${groupTextTone}`}>{closeSyntax}</span>}
                    </div>
                  </span>,
                );
              }
              nodes.push(...mutedEnd.map(mutedUnit));
              return nodes;
            })()}
            {insertionAt(currentTranslations.length)}
          </div>
          <div className={`mt-1.5 border-t border-gray-200/70 pt-1.5 dark:border-gray-700/70 ${compactToolbar ? 'flex flex-col gap-1.5' : 'flex min-h-7 flex-wrap items-center gap-1'}`}>
            {compactToolbar ? (
              <>
                {/* 窄栏第 1 行：权重类型 + 添加 + 增减 + 移除，紧凑单行排布 */}
                <div className="flex flex-wrap items-center gap-1">
                  <div role="group" aria-label={t("权重类型")} title={t("权重类型")} className="appearance-group appearance-segmented flex h-7 shrink-0 items-stretch gap-0.5 overflow-hidden rounded-md bg-gray-100/90 p-0.5 ring-1 ring-inset ring-gray-200 dark:bg-gray-800/90 dark:ring-gray-700">
                    <button
                      type="button"
                      data-appearance="control"
                      onClick={() => setWeightKind('brace')}
                      aria-pressed={weightKind === 'brace'}
                      style={{ borderRadius: 'var(--workspace-control-radius, 0.25rem)', height: '100%', minHeight: 0 }}
                      className={`mobile-touch inline-flex h-full shrink-0 items-center justify-center rounded-sm px-2 text-meta font-bold leading-none transition-colors ${weightKind === 'brace' ? 'bg-white text-[var(--nai-accent)] shadow-xs dark:bg-gray-700' : 'text-gray-500 hover:text-[var(--nai-accent)] dark:text-gray-400'}`}
                    >{t("括号")}</button>
                    <button
                      type="button"
                      data-appearance="control"
                      onClick={() => setWeightKind('numeric')}
                      aria-pressed={weightKind === 'numeric'}
                      style={{ borderRadius: 'var(--workspace-control-radius, 0.25rem)', height: '100%', minHeight: 0 }}
                      className={`mobile-touch inline-flex h-full shrink-0 items-center justify-center rounded-sm px-2 text-meta font-bold leading-none transition-colors ${weightKind === 'numeric' ? 'bg-white text-[var(--nai-accent)] shadow-xs dark:bg-gray-700' : 'text-gray-500 hover:text-[var(--nai-accent)] dark:text-gray-400'}`}
                    >{t("数值")}</button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const parsed = Number(weightInput);
                      const numericWeight = weightInputEdited && weightInput.trim() && Number.isFinite(parsed) ? parsed
                        : hasSelectedWeight && !differentWeights && Number.isFinite(selectedWeightValue) ? selectedWeightValue : undefined;
                      applyWeightWrap(weightKind, weightKind === 'numeric' ? numericWeight : undefined);
                      setWeightInputEdited(false);
                    }}
                    disabled={!editable || !selectedTokens.length}
                    className={`mobile-touch h-7 rounded-md border px-1.5 text-meta font-semibold transition-colors disabled:pointer-events-none disabled:opacity-45 ${selectedTokens.length ? 'border-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)] text-[var(--nai-accent)] hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)]' : 'border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400'}`}
                    title={t("把选中的 Tag 按当前选择的类型添加/转换权重")}
                  >{t("添加权重")}</button>
                  <div className={`flex h-7 shrink-0 items-stretch overflow-hidden whitespace-nowrap rounded-md ring-1 ring-inset transition-colors [&>button]:shrink-0 ${selectedTokens.length ? 'ring-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)]' : 'ring-gray-200 opacity-50 dark:ring-gray-700'}`}>
                    <button
                      type="button"
                      onClick={event => applyWeight('down', undefined, event.shiftKey ? 0.01 : 0.1)}
                      disabled={!editable || !selectedTokens.length}
                      className={`mobile-touch h-full px-1.5 text-meta font-bold transition-colors hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)] disabled:pointer-events-none ${selectedTokens.length ? 'text-[var(--nai-accent)]' : 'text-gray-500 dark:text-gray-400'}`}
                      title={t("减弱权重：括号减一层，数值减 0.1（Shift 为 0.01）")}
                    >−</button>
                    {weightKind === 'numeric' ? <input
                      value={weightInput}
                      onChange={event => {
                        const raw = event.target.value.replace(/[^\d.-]/g, '');
                        setWeightInput(raw.startsWith('-') ? `-${raw.slice(1).replace(/-/g, '')}` : raw.replace(/-/g, ''));
                        setWeightInputEdited(true);
                      }}
                      onBlur={commitWeightInput}
                      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commitWeightInput(); } }}
                      disabled={!editable || !selectedTokens.length}
                      inputMode="decimal"
                      aria-label={t("数值权重")}
                      placeholder={t(differentWeights ? "不同" : "权重")}
                      title={t("输入数值权重后回车，作用于选中的整组")}
                      className="mobile-touch h-full w-12 shrink-0 border-x border-gray-200 bg-transparent px-1 text-center font-mono text-meta text-gray-600 placeholder:text-gray-400 focus:outline-none dark:border-gray-700 dark:text-gray-300 dark:placeholder:text-gray-500"
                    /> : <output aria-label={t("权重倍率")} className="mobile-touch flex h-full min-w-11 shrink-0 items-center justify-center border-x border-gray-200 px-1.5 font-mono text-meta text-gray-600 dark:border-gray-700 dark:text-gray-300">
                      {differentWeights ? t("不同") : displayedWeight || '—'}
                    </output>}
                    <button
                      type="button"
                      onClick={event => applyWeight('up', undefined, event.shiftKey ? 0.01 : 0.1)}
                      disabled={!editable || !selectedTokens.length}
                      className={`mobile-touch h-full px-1.5 text-meta font-bold transition-colors hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)] disabled:pointer-events-none ${selectedTokens.length ? 'text-[var(--nai-accent)]' : 'text-gray-500 dark:text-gray-400'}`}
                      title={t("增强权重：括号加一层，数值加 0.1（Shift 为 0.01）")}
                    >+</button>
                  </div>
                  <button
                    type="button"
                    onClick={() => applyWeight('remove')}
                    disabled={!editable || !selectedTokens.length}
                    className={`mobile-touch ml-auto h-7 shrink-0 whitespace-nowrap rounded-md border px-1.5 text-meta font-semibold transition-colors disabled:pointer-events-none disabled:opacity-45 ${selectedTokens.length ? 'border-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)] text-[var(--nai-accent)] hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)]' : 'border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400'}`}
                  >{t("移除权重")}</button>
                </div>
                {/* 窄栏第 2 行：翻译缺失项 + 右对齐撤销/屏蔽/删除（不再出现孤立第 3 行） */}
                <div className="flex items-center gap-1">
                  {translationError && <InfoPopover label={t("翻译失败详情")} preserveSelection content={translationError} className="mobile-touch h-7 min-w-0 flex-1 truncate text-left text-micro text-red-500 underline decoration-dotted underline-offset-2">{translationError}</InfoPopover>}
                  {allowAiTranslation && editable && (missingTags.length > 0 || (tagTranslationMode === 'ai' && freeTranslatedTags.length > 0)) && (
                    <button
                      type="button"
                      onClick={() => void translateMissing(missingTags.length === 0)}
                      disabled={translationLoading}
                      className="mobile-touch inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-meta font-medium text-[var(--nai-accent)] transition-colors hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)] disabled:opacity-60"
                      title={missingTags.length > 0
                        ? (tagTranslationMode === 'ai' ? t("使用当前助手模型翻译 {0} 个词库缺失项", [missingTags.length]) : t("使用免费翻译补全 {0} 个词库缺失项", [missingTags.length]))
                        : t("使用当前助手模型重译 {0} 个免费机翻项", [freeTranslatedTags.length])}
                    >
                      {translationLoading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Languages className="h-3.5 w-3.5" />}
                      {translationLoading ? t("翻译中") : missingTags.length > 0 ? t("翻译缺失项 {0}", [missingTags.length]) : t("AI 重译 {0}", [freeTranslatedTags.length])}
                    </button>
                  )}
                  <div className="ml-auto flex shrink-0 items-center gap-1">
                    <button type="button" aria-label={t("撤销")} title={t("撤销")} disabled={!editable || !historyRef.current.past.length} onClick={() => moveHistory()} className="mobile-touch flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-gray-800"><Undo2 className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label={t("屏蔽选中的 Tag")} title={selectedTokens.length ? t("屏蔽选中的 {0} 个 Tag（可在翻译区点虚线胶囊恢复）", [selectedTokens.length]) : t("先点选上方 Tag，再点击屏蔽")}
                      disabled={!editable || !selectedTokens.length} onClick={muteSelected}
                      className="mobile-touch flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-amber-50 hover:text-amber-600 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-amber-950/40 dark:hover:text-amber-400">
                      <EyeOff aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={selectedTokens.length ? t("删除选中的 Tag") : warningTokens.length ? t("选中疑似待删词") : t("删除选中的 Tag")}
                      title={selectedTokens.length ? t("删除选中的 {0} 个 Tag（可撤销）", [selectedTokens.length]) : warningTokens.length ? t("检测到 {0} 处疑似待删词：点击选中，再点一次删除", [warningTokens.length]) : t("先点选上方 Tag，再点击删除")}
                      disabled={!editable || (!selectedTokens.length && !warningTokens.length)}
                      onClick={() => {
                        if (selectedTokens.length) deleteSelected();
                        else if (warningTokens.length) setSelectedTagIds(new Set(warningTokens.map(token => token.id)));
                      }}
                      className="relative mobile-touch flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {warningTokens.length > 0 && (
                        <span
                          data-warning-indicator="true"
                          aria-hidden="true"
                          className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 font-mono text-[10px] font-bold leading-none text-white ring-2 ring-white dark:ring-gray-900"
                        >
                          {warningTokens.length}
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              </>
            ) : <>
            <div className="flex shrink-0 items-center gap-1 whitespace-nowrap">
              <div role="group" aria-label={t("权重类型")} title={t("权重类型")} className="appearance-group appearance-segmented flex h-8 shrink-0 items-stretch gap-0.5 overflow-hidden rounded-md bg-gray-100/90 p-0.5 ring-1 ring-inset ring-gray-200 max-md:h-11 dark:bg-gray-800/90 dark:ring-gray-700">
              <button
                type="button"
                data-appearance="control"
                onClick={() => setWeightKind('brace')}
                aria-pressed={weightKind === 'brace'}
                style={{ borderRadius: 'var(--workspace-control-radius, 0.25rem)', height: '100%', minHeight: 0 }}
                className={`mobile-touch inline-flex h-full shrink-0 items-center justify-center rounded-sm px-2.5 text-meta font-bold leading-none transition-colors ${weightKind === 'brace' ? 'bg-white text-[var(--nai-accent)] shadow-xs dark:bg-gray-700' : 'text-gray-500 hover:text-[var(--nai-accent)] dark:text-gray-400'}`}
              >{t("括号")}</button>
              <button
                type="button"
                data-appearance="control"
                onClick={() => setWeightKind('numeric')}
                aria-pressed={weightKind === 'numeric'}
                style={{ borderRadius: 'var(--workspace-control-radius, 0.25rem)', height: '100%', minHeight: 0 }}
                className={`mobile-touch inline-flex h-full shrink-0 items-center justify-center rounded-sm px-2.5 text-meta font-bold leading-none transition-colors ${weightKind === 'numeric' ? 'bg-white text-[var(--nai-accent)] shadow-xs dark:bg-gray-700' : 'text-gray-500 hover:text-[var(--nai-accent)] dark:text-gray-400'}`}
              >{t("数值")}</button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const parsed = Number(weightInput);
                  const numericWeight = weightInputEdited && weightInput.trim() && Number.isFinite(parsed) ? parsed
                    : hasSelectedWeight && !differentWeights && Number.isFinite(selectedWeightValue) ? selectedWeightValue : undefined;
                  applyWeightWrap(weightKind, weightKind === 'numeric' ? numericWeight : undefined);
                  setWeightInputEdited(false);
                }}
                disabled={!editable || !selectedTokens.length}
                className={`mobile-touch h-8 rounded-md border px-2 py-1 text-meta font-semibold transition-colors disabled:pointer-events-none disabled:opacity-45 ${selectedTokens.length ? 'border-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)] text-[var(--nai-accent)] hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)]' : 'border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400'}`}
                title={t("把选中的 Tag 按当前选择的类型添加/转换权重")}
              >{t("添加权重")}</button>
            </div>
            <div className={`flex h-8 shrink-0 items-stretch overflow-hidden whitespace-nowrap rounded-md ring-1 ring-inset transition-colors max-md:h-11 [&>button]:shrink-0 ${selectedTokens.length ? 'ring-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)]' : 'ring-gray-200 opacity-50 dark:ring-gray-700'}`}>
              <button
                type="button"
                onClick={event => applyWeight('down', undefined, event.shiftKey ? 0.01 : 0.1)}
                disabled={!editable || !selectedTokens.length}
                className={`mobile-touch h-full px-2 text-meta font-bold transition-colors hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)] disabled:pointer-events-none ${selectedTokens.length ? 'text-[var(--nai-accent)]' : 'text-gray-500 dark:text-gray-400'}`}
                title={t("减弱权重：括号减一层，数值减 0.1（Shift 为 0.01）")}
              >−</button>
              {weightKind === 'numeric' ? <input
                value={weightInput}
                onChange={event => {
                  // 允许负向权重：只保留开头的负号与数字、小数点，其余字符过滤掉。
                  const raw = event.target.value.replace(/[^\d.-]/g, '');
                  setWeightInput(raw.startsWith('-') ? `-${raw.slice(1).replace(/-/g, '')}` : raw.replace(/-/g, ''));
                  setWeightInputEdited(true);
                }}
                onBlur={commitWeightInput}
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commitWeightInput(); } }}
                disabled={!editable || !selectedTokens.length}
                inputMode="decimal"
                aria-label={t("数值权重")}
                placeholder={t(differentWeights ? "不同权重" : "权重")}
                title={t("输入数值权重后回车，作用于选中的整组")}
                className={`${differentWeights ? 'w-36' : 'w-20'} mobile-touch h-full shrink-0 border-x border-gray-200 bg-transparent px-1 py-1 text-center font-mono text-meta text-gray-600 placeholder:text-gray-400 focus:outline-none dark:border-gray-700 dark:text-gray-300 dark:placeholder:text-gray-500`}
              /> : <output aria-label={t("权重倍率")} className="mobile-touch flex h-full min-w-20 shrink-0 items-center justify-center border-x border-gray-200 px-2 py-1 font-mono text-meta text-gray-600 dark:border-gray-700 dark:text-gray-300">
                {differentWeights ? t("不同权重") : displayedWeight || '—'}
              </output>}
              <button
                type="button"
                onClick={event => applyWeight('up', undefined, event.shiftKey ? 0.01 : 0.1)}
                disabled={!editable || !selectedTokens.length}
                className={`mobile-touch h-full px-2 text-meta font-bold transition-colors hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)] disabled:pointer-events-none ${selectedTokens.length ? 'text-[var(--nai-accent)]' : 'text-gray-500 dark:text-gray-400'}`}
                title={t("增强权重：括号加一层，数值加 0.1（Shift 为 0.01）")}
              >+</button>
            </div>
            <button
              type="button"
              onClick={() => applyWeight('remove')}
              disabled={!editable || !selectedTokens.length}
              className={`mobile-touch h-8 shrink-0 whitespace-nowrap rounded-md border px-2 py-1 text-meta font-semibold transition-colors disabled:pointer-events-none disabled:opacity-45 ${selectedTokens.length ? 'border-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)] text-[var(--nai-accent)] hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)]' : 'border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400'}`}
            >{t("移除权重")}</button>
            {translationError && <InfoPopover label={t("翻译失败详情")} preserveSelection content={translationError} className="mobile-touch h-8 min-w-0 flex-1 truncate text-left text-micro text-red-500 underline decoration-dotted underline-offset-2">{translationError}</InfoPopover>}
            {allowAiTranslation && editable && (missingTags.length > 0 || (tagTranslationMode === 'ai' && freeTranslatedTags.length > 0)) && (
              <button
                type="button"
                onClick={() => void translateMissing(missingTags.length === 0)}
                disabled={translationLoading}
                className="mobile-touch inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-meta font-medium text-[var(--nai-accent)] transition-colors hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)] disabled:opacity-60"
                title={missingTags.length > 0
                  ? (tagTranslationMode === 'ai' ? t("使用当前助手模型翻译 {0} 个词库缺失项", [missingTags.length]) : t("使用免费翻译补全 {0} 个词库缺失项", [missingTags.length]))
                  : t("使用当前助手模型重译 {0} 个免费机翻项", [freeTranslatedTags.length])}
              >
                {translationLoading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Languages className="h-3.5 w-3.5" />}
                {translationLoading ? t("翻译中") : missingTags.length > 0 ? t("翻译缺失项 {0}", [missingTags.length]) : t("AI 重译 {0}", [freeTranslatedTags.length])}
              </button>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <button type="button" aria-label={t("撤销")} title={t("撤销")} disabled={!editable || !historyRef.current.past.length} onClick={() => moveHistory()} className="mobile-touch flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-gray-800"><Undo2 className="h-4 w-4" /></button>
              <button type="button" aria-label={t("屏蔽选中的 Tag")} title={selectedTokens.length ? t("屏蔽选中的 {0} 个 Tag（可在翻译区点虚线胶囊恢复）", [selectedTokens.length]) : t("先点选上方 Tag，再点击屏蔽")}
                disabled={!editable || !selectedTokens.length} onClick={muteSelected}
                className="mobile-touch flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-amber-50 hover:text-amber-600 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-amber-950/40 dark:hover:text-amber-400">
                <EyeOff aria-hidden="true" className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={selectedTokens.length ? t("删除选中的 Tag") : warningTokens.length ? t("选中疑似待删词") : t("删除选中的 Tag")}
                title={selectedTokens.length ? t("删除选中的 {0} 个 Tag（可撤销）", [selectedTokens.length]) : warningTokens.length ? t("检测到 {0} 处疑似待删词：点击选中，再点一次删除", [warningTokens.length]) : t("先点选上方 Tag，再点击删除")}
                disabled={!editable || (!selectedTokens.length && !warningTokens.length)}
                onClick={() => {
                  if (selectedTokens.length) deleteSelected();
                  else if (warningTokens.length) setSelectedTagIds(new Set(warningTokens.map(token => token.id)));
                }}
                className="relative mobile-touch flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {warningTokens.length > 0 && (
                  <span
                    data-warning-indicator="true"
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 font-mono text-[10px] font-bold leading-none text-white ring-2 ring-white dark:ring-gray-900"
                  >
                    {warningTokens.length}
                  </span>
                )}
              </button>
            </div>
            </>}
          </div>
        </div>
      )}

      {isOpen && createPortal(
        <div
          ref={listboxRef}
          id={listboxId}
          role="listbox"
          style={popupStyle}
          onBlur={event => {
            if (completionSource === 'tag' && event.relatedTarget !== tagInputRef.current && !event.currentTarget.contains(event.relatedTarget as Node)) finishTagInput(tagInput);
          }}
          className={`appearance-panel appearance-overlay flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white select-none shadow-2xl dark:border-gray-800 dark:bg-gray-900 ${dropUp ? 'mb-1' : 'mt-1'}`}
        >
          {(availableCategories.length > 1 || libraryOnly || completionArtistPrefix) && (
            <div
              role="group"
              aria-label={t('补全分类')}
              className="flex flex-none items-center gap-1.5 border-b border-gray-200/80 bg-gray-50/95 px-2 py-1.5 dark:border-gray-800 dark:bg-gray-900/95"
              onMouseDown={event => event.preventDefault()}
            >
              <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
                {availableCategories.map(category => {
                  const active = category.id === effectiveCategory;
                  return (
                    <button
                      key={category.id}
                      ref={element => { categoryTabRefs.current[category.id] = element; }}
                      type="button"
                      aria-pressed={active}
                      onMouseDown={event => event.preventDefault()}
                      onClick={() => switchCompletionCategory(category.id)}
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${active
                        ? 'bg-[var(--nai-accent)] text-white shadow-xs'
                        : 'text-gray-600 hover:bg-gray-200/75 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-gray-100'
                      }`}
                    >
                      {t(category.label)}
                    </button>
                  );
                })}
              </div>
              {availableCategories.length > 1 && (
                <span
                  aria-hidden="true"
                  title={t('按 Tab / Shift+Tab 切换分类')}
                  className="hidden shrink-0 rounded border border-gray-200/90 bg-white/80 px-1 py-0.5 font-mono text-[10px] leading-none text-gray-400 dark:border-gray-700 dark:bg-gray-800/80 dark:text-gray-500 sm:inline"
                >
                  Tab
                </span>
              )}
            </div>
          )}
          <div ref={listScrollRef} className="relative min-h-0 flex-1 touch-pan-y overflow-y-auto">
            {isLoading && suggestions.length === 0 ? (
              <div className="px-3 py-2"><InlineSpinner label={t("正在加载 Tag…")} className="text-xs" /></div>
            ) : suggestions.length === 0 ? (
              <div className="px-3 py-3 text-xs text-gray-500 dark:text-gray-400">
                {(() => {
                  const activeLabel = t(availableCategories.find(item => item.id === effectiveCategory)?.label || '当前分类');
                  const isSingleAscii = Boolean(target && target.query.length === 1 && !/[\u3400-\u9fff]/.test(target.query));
                  return isSingleAscii && effectiveCategory !== 'library'
                    ? t('「{0}」暂无单字热门结果，继续输入第 2 个字符可查全库', [activeLabel])
                    : t('「{0}」下暂无匹配项，按 Tab 可切换其他分类', [activeLabel]);
                })()}
              </div>
            ) : suggestions.map((suggestion, index) => (
              <React.Fragment key={suggestion.libraryEntry ? `library-${suggestion.libraryEntry.id}` : `${suggestion.category}-${suggestion.name}`}>
              {effectiveCategory === 'all' && (index === 0 || !!suggestion.libraryEntry !== !!suggestions[index - 1]?.libraryEntry) && (
                <div role="presentation" className="appearance-group sticky top-0 border-b border-gray-200 bg-gray-50 px-3 py-1 text-xs font-semibold text-gray-500 dark:border-gray-700 dark:bg-gray-900">{t(suggestion.libraryEntry ? '我的提示词' : 'Tag')}</div>
              )}
              <button
                ref={(element) => { optionRefs.current[index] = element; }}
                id={`${listboxId}-${index}`}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                className={`w-full px-3 py-2 flex items-center gap-3 text-left text-sm border-b last:border-b-0 border-gray-100 dark:border-gray-800 ${index === activeIndex
                  ? 'bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-200'
                  : 'hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-800 dark:text-gray-200'
                }`}
                onClick={() => selectSuggestion(suggestion)}
                onMouseDown={event => event.preventDefault()}
                onPointerMove={() => setActiveIndex(index)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono">{suggestion.name}</span>
                  <span className="block truncate text-xs text-gray-500 dark:text-gray-400 mt-0.5">{suggestion.chinese}</span>
                </span>
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-micro ${CATEGORY_BADGE_CLASS[suggestion.category] || (suggestion.isNovelAI
                  ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-200'
                  : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                )}`}>{suggestion.categoryLabel}</span>
                {!suggestion.libraryEntry && <span className="w-14 shrink-0 text-right text-micro text-gray-400">{formatPostCount(suggestion.postCount)}</span>}
              </button>
              </React.Fragment>
            ))}
          </div>
        </div>
        ,
        document.body
      )}
    </div>
  );
};

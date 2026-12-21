import { t, useLanguage, getLanguage } from '../services/i18n';
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Copy, Eraser, Eye, EyeOff, Info, Languages, LoaderCircle, ScanSearch, Trash2, Undo2 } from 'lucide-react';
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
  PromptDragSource,
  PromptDropTarget,
  PromptTagToken,
  PromptTagTranslation,
  PromptWeightKind,
  insertPromptText,
  isNativePromptText,
  movePromptTagUnits,
  normalizeChineseCommas,
  resolvePromptTranslations,
  removePromptTagTokens,
  splitTrailingTopLevelComma,
  subscribeTagTranslations,
  transformPromptWeight,
  translateMissingPromptTags,
  wrapPromptTag,
  wrapPromptTagTokens,
} from '../services/tagTranslations';

/** 跟随内容时的上限，再长就内部滚动，避免把预览顶出视口。 */
const PROMPT_AUTO_HEIGHT_MAX = 'min(60dvh, 28rem)';
/** 原生右下角拖拽手柄的命中范围（px）。 */
const PROMPT_RESIZE_HANDLE_PX = 20;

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
  originalIndex?: number;
}

type TagInsertTarget =
  | { kind: 'top'; index: number }
  | { kind: 'group'; groupId: string; memberIndex: number };

interface PromptHistoryEntry {
  value: string;
  mutedTags: MutedPromptTag[];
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
  /** 允许拖拽右下角调整输入框与翻译区高度；自动高度作默认，拖拽后锁定手动高度。 */
  resizable?: boolean;
  /** 窄侧栏紧凑双行权重与操作栏排版，避免折成松散三行。 */
  compactToolbar?: boolean;
  /** 为 true 时仅在选中 Tag 后显示权重控制栏，平时收起减噪。 */
  weightControlsOnSelect?: boolean;
  /** 为 true 时未翻译的普通 Tag 芯片只展示英文，不渲染「待翻译」占位。 */
  hideUntranslatedPlaceholder?: boolean;
  /** 为 true 时默认收起逐词翻译芯片，仅保留单行头部并旁置翻译入口与错误提示。 */
  collapsibleTranslations?: boolean;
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
  resizable = false,
  compactToolbar = false,
  weightControlsOnSelect = false,
  hideUntranslatedPlaceholder = false,
  collapsibleTranslations = false,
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
  const resizingInputRef = useRef(false);
  const resizingTranslationRef = useRef(false);
  const translationResizeClickRef = useRef(false);
  const [manualInputHeight, setManualInputHeight] = useState<number | null>(null);
  const [manualTranslationHeight, setManualTranslationHeight] = useState<number | null>(null);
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
  const [selectedMutedIds, setSelectedMutedIds] = useState<Set<string>>(new Set());
  const selectionAnchorRef = useRef<{ anchorId: string | null; baseIds: Set<string> }>({
    anchorId: null,
    baseIds: new Set(),
  });
  const [mutedTags, setMutedTags] = useState<MutedPromptTag[]>([]);
  const mutedIdRef = useRef(0);
  const [tagInput, setTagInput] = useState('');
  const [tagComposing, setTagComposing] = useState(false);
  const [insertTarget, setInsertTarget] = useState<TagInsertTarget | null>(null);
  const [editingTag, setEditingTag] = useState<{ id: string; start: number; end: number; token: PromptTagToken } | null>(null);
  const [translationsOpen, setTranslationsOpen] = useState(false);
  useEffect(() => {
    if (collapsibleTranslations && (editingTag || insertTarget !== null)) {
      setTranslationsOpen(true);
    }
  }, [collapsibleTranslations, editingTag, insertTarget]);
  const showTranslationBody = !collapsibleTranslations || translationsOpen || Boolean(editingTag) || insertTarget !== null;
  const [dragSource, setDragSource] = useState<PromptDragSource | null>(null);
  const [dropTarget, setDropTarget] = useState<PromptDropTarget | null>(null);
  const dragSourceRef = useRef<PromptDragSource | null>(null);
  const [clearActionState, setClearActionState] = useState<'cleared' | 'undone' | null>(null);
  // 清空与整理共用一次性撤销状态，按钮只在对应操作之后显示撤销。
  const [undoableAction, setUndoableAction] = useState<'clear' | 'tidy' | 'proofread'>('clear');
  const historyRef = useRef({
    value,
    mutedTags: [] as MutedPromptTag[],
    past: [] as PromptHistoryEntry[],
    future: [] as PromptHistoryEntry[],
    typedAt: 0,
  });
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
  const draftTokens = useMemo(() => tagAssistEnabled && showTranslations && (editingTag || insertTarget !== null) ? parsePromptTags(tagInput).filter(token => !isLibraryOnlyQuery(token.lookupTag)) : [], [tagAssistEnabled, showTranslations, editingTag, insertTarget, tagInput]);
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
    historyRef.current = { value, mutedTags: [], past: [], future: [], typedAt: 0 };
    setClearActionState(null);
    neutralGroupsRef.current = { value, groups: [] };
    selectionAnchorRef.current = { anchorId: null, baseIds: new Set() };
    setSelectedTagIds(new Set());
    setSelectedMutedIds(new Set());
    setMutedTags([]);
    setTagInput('');
    setInsertTarget(null);
    setEditingTag(null);
    dragSourceRef.current = null;
    setDragSource(null);
    setDropTarget(null);
    closeSuggestions();
    refreshHistory(revision => revision + 1);
  }, [value, closeSuggestions]);

  const commitState = (
    nextValue: string,
    nextMuted: MutedPromptTag[],
    options: { typing?: boolean; keepInsertTarget?: boolean } = {},
  ) => {
    if (!editable) return;
    const valueChanged = nextValue !== value;
    const mutedChanged = nextMuted !== mutedTags;
    if (!valueChanged && !mutedChanged) return;
    if (!options.keepInsertTarget) setInsertTarget(null);
    setEditingTag(null);
    setClearActionState(null);
    if (neutralGroupsRef.current.value !== nextValue) neutralGroupsRef.current = { value: nextValue, groups: [] };
    const history = historyRef.current;
    const now = Date.now();
    if (!options.typing || mutedChanged || now - history.typedAt > 800 || !history.past.length || history.future.length) {
      history.past.push({ value, mutedTags });
      if (history.past.length > 100) history.past.shift();
    }
    history.future = [];
    history.value = nextValue;
    history.mutedTags = nextMuted;
    history.typedAt = options.typing && !mutedChanged ? now : 0;
    if (mutedChanged) setMutedTags(nextMuted);
    if (valueChanged) onValueChange(nextValue);
    refreshHistory(revision => revision + 1);
  };

  const commitValue = (next: string, typing = false, keepInsertTarget = false) => {
    commitState(next, mutedTags, { typing, keepInsertTarget });
  };

  const moveHistory = (redo = false) => {
    if (!editable) return false;
    const history = historyRef.current;
    const entry = (redo ? history.future : history.past).pop();
    if (entry === undefined) return false;
    (redo ? history.past : history.future).push({ value, mutedTags });
    history.value = entry.value;
    history.mutedTags = entry.mutedTags;
    history.typedAt = 0;
    setClearActionState(current => current === 'cleared' && !redo ? 'undone' : current === 'undone' && redo ? 'cleared' : null);
    neutralGroupsRef.current = { value: entry.value, groups: [] };
    selectionAnchorRef.current = { anchorId: null, baseIds: new Set() };
    setSelectedTagIds(new Set());
    setSelectedMutedIds(new Set());
    setMutedTags(entry.mutedTags);
    setTagInput('');
    setInsertTarget(null);
    setEditingTag(null);
    dragSourceRef.current = null;
    setDragSource(null);
    setDropTarget(null);
    if (entry.value !== value) onValueChange(entry.value);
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
    if (!el || !inputAutoHeight || manualInputHeight !== null) return;
    fittingInputRef.current = true;
    fitElementAutoHeight(el, resolvedAutoHeightMax, {
      compensateWhenAboveViewport: document.activeElement !== el,
    });
    requestAnimationFrame(() => { fittingInputRef.current = false; });
  }, [inputAutoHeight, manualInputHeight, resolvedAutoHeightMax]);

  const fitTranslationHeight = useCallback(() => {
    const el = tagListRef.current;
    if (!el || !translationAutoHeight || manualTranslationHeight !== null) return;
    fittingTranslationRef.current = true;
    fitElementAutoHeight(el, resolvedAutoHeightMax);
    requestAnimationFrame(() => { fittingTranslationRef.current = false; });
  }, [translationAutoHeight, manualTranslationHeight, resolvedAutoHeightMax]);

  useLayoutEffect(() => {
    if (!inputAutoHeight) {
      if (textareaRef.current && manualInputHeight === null) {
        textareaRef.current.style.height = '';
        textareaRef.current.style.maxHeight = '';
      }
      return;
    }
    fitInputHeight();
  }, [value, inputAutoHeight, manualInputHeight, fitInputHeight]);

  useLayoutEffect(() => {
    if (!translationAutoHeight) {
      if (tagListRef.current && manualTranslationHeight === null) {
        tagListRef.current.style.height = '';
        tagListRef.current.style.maxHeight = '';
      }
      return;
    }
    fitTranslationHeight();
  }, [currentTranslations.length, value, translationAutoHeight, manualTranslationHeight, showTranslations, showTranslationBody, tagAssistEnabled, fitTranslationHeight]);

  // 宽度变化会改换行，跟随模式下重新量高。
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || !inputAutoHeight || typeof ResizeObserver === 'undefined') return;
    const resize = new ResizeObserver(() => {
      if (fittingInputRef.current || resizingInputRef.current || manualInputHeight !== null) return;
      fitInputHeight();
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, [inputAutoHeight, manualInputHeight, fitInputHeight]);

  useEffect(() => {
    const el = tagListRef.current;
    if (!el || !translationAutoHeight || typeof ResizeObserver === 'undefined') return;
    const resize = new ResizeObserver(() => {
      if (fittingTranslationRef.current || resizingTranslationRef.current || manualTranslationHeight !== null) return;
      fitTranslationHeight();
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, [translationAutoHeight, manualTranslationHeight, showTranslations, showTranslationBody, tagAssistEnabled, currentTranslations.length, fitTranslationHeight]);

  const clearSelection = () => {
    neutralGroupsRef.current.groups = [];
    selectionAnchorRef.current = { anchorId: null, baseIds: new Set() };
    setSelectedTagIds(new Set());
    setSelectedMutedIds(new Set());
  };
  const clearPrompt = () => {
    if (!editable || (!value && !mutedTags.length)) return;
    clearSelection();
    setTagInput('');
    closeSuggestions();
    commitState('', []);
    setClearActionState('cleared');
    setUndoableAction('clear');
    textareaRef.current?.focus();
  };
  const applyPromptChange = (next: string, action: 'tidy' | 'proofread') => {
    if (!editable || next === value) return;
    clearSelection();
    setTagInput('');
    closeSuggestions();
    commitState(next, []);
    setClearActionState('cleared');
    setUndoableAction(action);
  };
  const applyTidy = (next: string) => applyPromptChange(next, 'tidy');
  const applyProofread = (next: string) => applyPromptChange(next, 'proofread');
  const toggleMutedSelection = (id: string) => {
    setSelectedMutedIds(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const deleteSelected = () => {
    if (!editable || (!selectedTokens.length && !selectedMutedIds.size)) return;
    const nextValue = selectedTokens.length ? removePromptTagTokens(value, selectedTokens) : value;
    const nextMuted = selectedMutedIds.size
      ? mutedTags.filter(item => !selectedMutedIds.has(item.id))
      : mutedTags;
    commitState(nextValue, nextMuted);
    clearSelection();
  };
  // 暂时屏蔽：选中 Tag 后从提示词移出，在翻译区原位留一条虚线胶囊；可点选后恢复或彻底删除。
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
      const firstIndex = promptTokens.findIndex(token => token.id === first.id);
      const chinese = members.map(member => currentTranslations.find(item => item.id === member.id)?.chinese).filter(Boolean).join(', ');
      return {
        id: `muted-${mutedIdRef.current++}`,
        raw: value.slice(start, end),
        label: members.map(member => member.displayTag).join(', '),
        chinese: chinese || undefined,
        tags: members.map(member => member.lookupTag),
        beforeTag: before?.lookupTag,
        afterTag: after?.lookupTag,
        originalIndex: firstIndex >= 0 ? firstIndex : undefined,
      };
    }).filter(item => item.raw.trim());
    if (!muted.length) return;
    const next = removePromptTagTokens(value, selectedTokens);
    if (next === value) return;
    commitState(next, [...mutedTags, ...muted]);
    clearSelection();
  };
  const unmuteTagsByIds = (ids: readonly string[]) => {
    if (!editable || !ids.length) return;
    const idSet = new Set(ids);
    const targets = mutedTags.filter(entry => idSet.has(entry.id));
    if (!targets.length) return;
    let nextValue = value;
    for (const item of targets) {
      const tokens = parsePromptTags(nextValue);
      const afterToken = item.afterTag ? tokens.find(token => token.lookupTag === item.afterTag) : undefined;
      const beforeToken = item.beforeTag ? [...tokens].reverse().find(token => token.lookupTag === item.beforeTag) : undefined;
      const fallbackToken = item.originalIndex !== undefined ? tokens[item.originalIndex] : undefined;
      const offset = afterToken ? afterToken.groupStart ?? afterToken.start ?? nextValue.length
        : beforeToken ? beforeToken.groupEnd ?? beforeToken.end ?? nextValue.length
          : fallbackToken ? fallbackToken.groupStart ?? fallbackToken.start ?? nextValue.length
            : nextValue.length;
      nextValue = insertPromptText(nextValue, offset, item.raw).value;
    }
    const nextMuted = mutedTags.filter(entry => !idSet.has(entry.id));
    commitState(nextValue, nextMuted);
    clearSelection();
  };
  const unmuteSelected = () => unmuteTagsByIds([...selectedMutedIds]);
  const visibleMutedTags = mutedTags;
  const resolveInsertOffset = (targetSlot: TagInsertTarget | null): number => {
    if (!targetSlot) return value.length;
    if (targetSlot.kind === 'top') {
      const token = promptTokens[targetSlot.index];
      const previous = promptTokens[targetSlot.index - 1];
      return token ? (token.groupId && token.groupId !== previous?.groupId ? token.groupStart : token.start) ?? value.length : value.length;
    }
    const members = promptTokens.filter(token => token.groupId === targetSlot.groupId);
    if (!members.length) return value.length;
    if (targetSlot.memberIndex < members.length) {
      return members[targetSlot.memberIndex].start ?? value.length;
    }
    return members[members.length - 1].end ?? value.length;
  };
  const insertTagsAtTarget = (
    text: string,
    targetSlot: TagInsertTarget | null,
    options: { keepOpen?: boolean; trailingComma?: boolean } = {},
  ) => {
    const addition = normalizeChineseCommas(text).trim();
    if (!editable || !addition) return;
    const offset = resolveInsertOffset(targetSlot);
    const { value: next, start } = insertPromptText(value, offset, addition, { trailingComma: options.trailingComma });
    const addedCount = Math.max(1, parsePromptTags(addition).length);
    commitValue(next, false, Boolean(options.keepOpen));
    setTagInput('');
    closeSuggestions();
    clearSelection();
    if (options.keepOpen && targetSlot) {
      const nextTokens = parsePromptTags(next);
      if (targetSlot.kind === 'top') {
        setInsertTarget({ kind: 'top', index: Math.min(nextTokens.length, targetSlot.index + addedCount) });
      } else {
        const updatedToken = nextTokens.find(token => token.start !== undefined && token.start >= start);
        if (updatedToken?.groupId) {
          setInsertTarget({ kind: 'group', groupId: updatedToken.groupId, memberIndex: targetSlot.memberIndex + addedCount });
        } else {
          setInsertTarget({ kind: 'top', index: nextTokens.length });
        }
      }
      requestAnimationFrame(() => tagInputRef.current?.focus());
    } else {
      setInsertTarget(null);
    }
    return { value: next, start };
  };
  const insertTags = (text: string) => insertTagsAtTarget(text, insertTarget);
  const finishTagInput = (text: string, options: { keepOpen?: boolean; trailingComma?: boolean; deleteOnEmptyEdit?: boolean } = {}) => {
    let committed: { value: string; start: number } | undefined;
    if (editingTag) {
      const replacement = normalizeChineseCommas(text).trim();
      if (replacement) {
        const next = value.slice(0, editingTag.start) + replacement + value.slice(editingTag.end);
        commitValue(next);
        committed = { value: next, start: editingTag.start };
      } else if (options.deleteOnEmptyEdit) {
        const next = removePromptTagTokens(value, [editingTag.token]);
        if (next !== value) {
          commitValue(next);
          committed = { value: next, start: editingTag.start };
        }
      }
      setTagInput('');
      setInsertTarget(null);
      setEditingTag(null);
      closeSuggestions();
      return committed;
    }
    if (!text.trim()) {
      setTagInput('');
      setInsertTarget(null);
      setEditingTag(null);
      closeSuggestions();
      return undefined;
    }
    committed = insertTagsAtTarget(text, insertTarget, {
      keepOpen: options.keepOpen,
      trailingComma: options.trailingComma,
    });
    if (!options.keepOpen) {
      setTagInput('');
      setInsertTarget(null);
      setEditingTag(null);
      closeSuggestions();
    }
    return committed;
  };
  const editTag = (item: PromptTagToken) => {
    if (!editable || item.start === undefined || item.end === undefined) return;
    const raw = value.slice(item.start, item.end);
    // 正文可能与 artist: 或数值权重前缀重名，只替换真正的词。
    const prefix = raw.match(/^[{\[\s]*(?:(?:[+-]?(?:\d+(?:\.\d+)?|\.\d+))?::\s*)?(?:\(?artists?\s*:\s*)?/i)?.[0] || '';
    const contentOffset = raw.indexOf(item.displayTag, prefix.length);
    if (contentOffset < 0) return;
    closeSuggestions();
    clearSelection();
    setInsertTarget(null);
    setTagInput(item.displayTag);
    setEditingTag({ id: item.id, start: item.start + contentOffset, end: item.start + contentOffset + item.displayTag.length, token: item });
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
    const validMutedIds = new Set(mutedTags.map(item => item.id));
    setSelectedMutedIds(current => {
      const next = new Set([...current].filter(id => validMutedIds.has(id)));
      return next.size === current.size ? current : next;
    });
    if (selectionAnchorRef.current.anchorId && !validIds.has(selectionAnchorRef.current.anchorId)) {
      selectionAnchorRef.current.anchorId = null;
    }
    if (selectionAnchorRef.current.baseIds.size) {
      selectionAnchorRef.current.baseIds = new Set([...selectionAnchorRef.current.baseIds].filter(id => validIds.has(id)));
    }
  }, [promptTokens, selectedTagIds, mutedTags]);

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
      setInsertTarget(null);
      dragSourceRef.current = null;
      setDragSource(null);
      setDropTarget(null);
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
  const isSameInsertTarget = (a: TagInsertTarget | null, b: TagInsertTarget) => {
    if (!a || a.kind !== b.kind) return false;
    return a.kind === 'top' && b.kind === 'top'
      ? a.index === b.index
      : a.kind === 'group' && b.kind === 'group' && a.groupId === b.groupId && a.memberIndex === b.memberIndex;
  };
  const isSameDropTarget = (a: PromptDropTarget | null, b: PromptDropTarget) => {
    if (!a || a.kind !== b.kind) return false;
    return a.kind === 'top' && b.kind === 'top'
      ? a.beforeTokenIndex === b.beforeTokenIndex
      : a.kind === 'group-member' && b.kind === 'group-member' && a.groupId === b.groupId && a.beforeMemberIndex === b.beforeMemberIndex;
  };
  const canDragUnits = editable && !editingTag && !insertTarget;
  const endDrag = () => {
    dragSourceRef.current = null;
    setDragSource(null);
    setDropTarget(null);
  };
  const startDrag = (event: React.DragEvent, source: PromptDragSource, previewText: string) => {
    if (!canDragUnits) {
      event.preventDefault();
      return;
    }
    dragSourceRef.current = source;
    setDragSource(source);
    event.dataTransfer.effectAllowed = 'move';
    try { event.dataTransfer.setData('text/plain', previewText); } catch { /* 忽略受限环境 */ }
  };
  const acceptDropTarget = (event: React.DragEvent, targetSlot: PromptDropTarget) => {
    const active = dragSourceRef.current;
    if (!active || !editable) return;
    if (active.kind === 'group' && targetSlot.kind === 'group-member') return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    setDropTarget(current => isSameDropTarget(current, targetSlot) ? current : targetSlot);
  };
  const executeDrop = (event: React.DragEvent, targetSlot: PromptDropTarget) => {
    const active = dragSourceRef.current;
    if (!active || !editable) return;
    event.preventDefault();
    event.stopPropagation();
    const next = movePromptTagUnits(value, active, targetSlot);
    if (next !== value) {
      commitValue(next);
      clearSelection();
    }
    endDrag();
  };
  const isAddingAtEnd = insertTarget?.kind === 'top' && insertTarget.index === currentTranslations.length;
  const handleTagInputChange = (raw: string, caret: number | null) => {
    if (composingRef.current) {
      setTagInput(raw);
      return;
    }
    const normalized = normalizeChineseCommas(raw);
    if (!editingTag && insertTarget) {
      const split = splitTrailingTopLevelComma(normalized);
      if (split) {
        insertTagsAtTarget(split.committed, insertTarget, { keepOpen: true, trailingComma: true });
        return;
      }
    }
    setTagInput(normalized);
    if (normalized !== raw && caret !== null) {
      requestAnimationFrame(() => tagInputRef.current?.setSelectionRange(caret, caret));
    }
    refreshSuggestions(normalized, caret ?? normalized.length, 'tag');
  };
  const stepInsertTarget = (delta: -1 | 1) => {
    if (!insertTarget || !promptTokens.length) return;
    if (insertTarget.kind === 'top') {
      const nextIdx = Math.max(0, Math.min(promptTokens.length, insertTarget.index + delta));
      setInsertTarget({ kind: 'top', index: nextIdx });
    } else {
      const members = promptTokens.filter(token => token.groupId === insertTarget.groupId);
      const nextMember = insertTarget.memberIndex + delta;
      if (nextMember >= 0 && nextMember <= members.length) {
        setInsertTarget({ kind: 'group', groupId: insertTarget.groupId, memberIndex: nextMember });
      } else {
        const groupFirstIdx = promptTokens.findIndex(token => token.groupId === insertTarget.groupId);
        if (groupFirstIdx >= 0) {
          setInsertTarget({ kind: 'top', index: nextMember < 0 ? groupFirstIdx : groupFirstIdx + members.length });
        }
      }
    }
    requestAnimationFrame(() => tagInputRef.current?.focus());
  };
  const deletePreviousInInsertMode = () => {
    if (!editable || !insertTarget) return;
    if (insertTarget.kind === 'top') {
      if (insertTarget.index <= 0) return;
      const targetToken = promptTokens[insertTarget.index - 1];
      if (!targetToken) return;
      const next = removePromptTagTokens(value, [targetToken]);
      if (next !== value) {
        commitValue(next, false, true);
        setInsertTarget({ kind: 'top', index: Math.max(0, insertTarget.index - 1) });
        requestAnimationFrame(() => tagInputRef.current?.focus());
      }
      return;
    }
    if (insertTarget.memberIndex <= 0) return;
    const members = promptTokens.filter(token => token.groupId === insertTarget.groupId);
    const targetToken = members[insertTarget.memberIndex - 1];
    if (!targetToken) return;
    const groupStartIdx = promptTokens.findIndex(token => token.groupId === insertTarget.groupId);
    const next = removePromptTagTokens(value, [targetToken]);
    if (next !== value) {
      commitValue(next, false, true);
      const nextTokens = parsePromptTags(next);
      const surviving = groupStartIdx >= 0 ? nextTokens[groupStartIdx] : undefined;
      if (members.length > 1 && surviving?.groupId) {
        setInsertTarget({ kind: 'group', groupId: surviving.groupId, memberIndex: insertTarget.memberIndex - 1 });
      } else {
        setInsertTarget({ kind: 'top', index: Math.max(0, groupStartIdx) });
      }
      requestAnimationFrame(() => tagInputRef.current?.focus());
    }
  };
  const tagInputField = <span key="tag-input" className="inline-grid min-w-[4ch] max-w-full grid-cols-[minmax(0,1fr)] rounded-md border border-[var(--nai-accent)] bg-[color-mix(in_srgb,var(--nai-accent)_8%,transparent)] font-mono text-micro leading-tight ring-1 ring-inset ring-[color-mix(in_srgb,var(--nai-accent)_35%,transparent)]">
    <span aria-hidden="true" className="invisible min-w-0 whitespace-pre-wrap px-1 py-0.5 [grid-area:1/1] [overflow-wrap:anywhere]">{tagInput + '\u200b'}</span>
    <textarea ref={tagInputRef} rows={1} cols={1} role="combobox" aria-label={t(editingTag ? '修改提示词' : isAddingAtEnd ? '添加提示词' : '插入提示词')} value={tagInput}
    aria-autocomplete="list" aria-expanded={isOpen && completionSource === 'tag'}
    aria-controls={isOpen && completionSource === 'tag' ? listboxId : undefined}
    aria-activedescendant={isOpen && completionSource === 'tag' && suggestions[activeIndex] ? `${listboxId}-${activeIndex}` : undefined}
    onChange={event => handleTagInputChange(event.target.value, event.target.selectionStart)}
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
      if (event.key === 'Enter') {
        event.preventDefault();
        if (editingTag) {
          finishTagInput(tagInput, { deleteOnEmptyEdit: true });
        } else if (tagInput.trim()) {
          finishTagInput(tagInput, { keepOpen: true, trailingComma: true });
        } else {
          setTagInput('');
          setInsertTarget(null);
          closeSuggestions();
        }
        return;
      }
      if (event.key === 'Backspace' && !editingTag && insertTarget && !tagInput && event.currentTarget.selectionStart === 0 && event.currentTarget.selectionEnd === 0) {
        event.preventDefault();
        deletePreviousInInsertMode();
        return;
      }
      if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !editingTag && insertTarget && !tagInput) {
        event.preventDefault();
        stepInsertTarget(event.key === 'ArrowLeft' ? -1 : 1);
        return;
      }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setTagInput(''); setInsertTarget(null); setEditingTag(null); closeSuggestions(); }
    }}
    onCompositionStart={() => { composingRef.current = true; setTagComposing(true); closeSuggestions(); }}
    onCompositionEnd={event => {
      composingRef.current = false;
      setTagComposing(false);
      const raw = event.currentTarget.value;
      const normalized = normalizeChineseCommas(raw);
      if (document.activeElement !== event.currentTarget) {
        finishTagInput(normalized);
        return;
      }
      if (!editingTag && insertTarget) {
        const split = splitTrailingTopLevelComma(normalized);
        if (split) {
          insertTagsAtTarget(split.committed, insertTarget, { keepOpen: true, trailingComma: true });
          return;
        }
      }
      if (normalized !== raw) {
        const caret = event.currentTarget.selectionStart;
        setTagInput(normalized);
        if (caret !== null) requestAnimationFrame(() => tagInputRef.current?.setSelectionRange(caret, caret));
      }
      refreshSuggestions(normalized, event.currentTarget.selectionStart ?? normalized.length, 'tag');
    }}
    style={{ font: 'inherit', lineHeight: 'inherit', letterSpacing: 'inherit', color: 'inherit', minHeight: 0, height: '100%', width: '100%', padding: '0.125rem 0.25rem', border: 0, borderRadius: 'inherit', background: 'transparent', boxShadow: 'none', outline: 'none', outlineOffset: 0 }}
    className="min-w-0 resize-none overflow-hidden whitespace-pre-wrap outline-none [grid-area:1/1] [overflow-wrap:anywhere]" />
    {!editingTag && tagInput.trim() && <span className="min-w-0 max-w-full whitespace-pre-wrap px-1 pb-0.5 font-sans text-xs font-medium [grid-area:2/1] [overflow-wrap:anywhere]">{draftChinese}</span>}
  </span>;
  const insertionSlot = (
    targetSlot: TagInsertTarget,
    placement: 'end' | 'edge' | 'inner' | 'group-start' | 'group-end',
    ariaLabel: string,
  ) => {
    // 插入缝默认保持克制空白（不常驻加号），悬停/聚焦/拖拽经过时显露细竖线定位光标，不挂 mobile-touch 避免打乱换行。
    if (!editable) return null;
    if (isSameInsertTarget(insertTarget, targetSlot)) return placement === 'end' ? tagInputField : null;
    const dropSpec: PromptDropTarget = targetSlot.kind === 'top'
      ? { kind: 'top', beforeTokenIndex: targetSlot.index }
      : { kind: 'group-member', groupId: targetSlot.groupId, beforeMemberIndex: targetSlot.memberIndex };
    const isDropActive = isSameDropTarget(dropTarget, dropSpec);
    const slotClass = placement === 'end'
      ? `prompt-insert-slot inline-flex min-w-6 flex-1 items-center ${currentTranslations.length ? 'min-h-8' : 'min-h-6'}`
      : placement === 'inner'
        ? 'prompt-insert-slot absolute -left-1.5 inset-y-0 z-10 inline-flex w-3 shrink-0 items-center justify-center'
        : placement === 'group-start'
          ? 'prompt-insert-slot relative -mx-1 my-0.5 inline-flex w-2.5 shrink-0 self-stretch items-center justify-center'
          : placement === 'group-end'
            ? 'prompt-insert-slot relative -mx-1 my-0.5 inline-flex w-2.5 shrink-0 self-stretch items-center justify-center'
            : 'prompt-insert-slot absolute -left-2.5 inset-y-0 z-10 inline-flex w-3 shrink-0 items-center justify-center';
    const showEmptyHint = placement === 'end' && currentTranslations.length === 0 && visibleMutedTags.length === 0;
    return <button key={`insert:${targetSlot.kind === 'top' ? targetSlot.index : `${targetSlot.groupId}:${targetSlot.memberIndex}`}`}
      type="button"
      data-prompt-insert-slot={placement}
      data-drop-active={isDropActive ? 'true' : undefined}
      aria-label={ariaLabel}
      onMouseDown={event => { if (!editingTag) event.preventDefault(); event.stopPropagation(); }}
      onDoubleClick={event => event.stopPropagation()}
      onDragOver={event => acceptDropTarget(event, dropSpec)}
      onDrop={event => executeDrop(event, dropSpec)}
      onClick={event => {
        event.stopPropagation(); closeSuggestions();
        setEditingTag(null);
        setInsertTarget(targetSlot);
        requestAnimationFrame(() => tagInputRef.current?.focus());
      }}
      style={{ outline: 'none' }}
      className={`${slotClass} cursor-text rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--nai-accent)]`}>
      {showEmptyHint && <span className="pointer-events-none select-none text-xs text-gray-400 dark:text-gray-500">{t('添加提示词…')}</span>}
    </button>;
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
        setSelectedMutedIds(new Set(mutedTags.map(item => item.id)));
      }
      if (!field && editable && (event.key === 'Delete' || event.key === 'Backspace') && (selectedTokens.length > 0 || selectedMutedIds.size > 0)) {
        event.preventDefault();
        event.stopPropagation();
        deleteSelected();
        return;
      }
      if (event.key === 'Escape' && (selectedTagIds.size > 0 || selectedMutedIds.size > 0)) { event.preventDefault(); event.stopPropagation(); clearSelection(); }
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
        className={`${(className || '').replace(/\b(?:resize-(?:none|y|x)|overflow-y-auto)\b/g, '').replace(/\s+/g, ' ').trim()} ${resizable ? 'pointer-fine:resize-y overflow-y-auto' : inputAutoHeight ? 'resize-none overflow-y-auto' : 'resize-y'}`}
        style={{
          ...textareaProps.style,
          ...(manualInputHeight === null && (inputAutoHeight || autoHeightMax) ? { maxHeight: resolvedAutoHeightMax } : {}),
          ...(manualInputHeight !== null ? { height: `${manualInputHeight}px` } : {}),
          ...(hasHighlight ? { WebkitTextFillColor: 'transparent', caretColor: 'var(--nai-accent)' } : {}),
        }}
        onPointerDown={event => {
          textareaProps.onPointerDown?.(event);
          if (!resizable || !editable || event.button !== 0 || event.pointerType === 'touch') return;
          const el = event.currentTarget;
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return;
          if (event.clientX < rect.right - PROMPT_RESIZE_HANDLE_PX || event.clientY < rect.bottom - PROMPT_RESIZE_HANDLE_PX) return;
          resizingInputRef.current = true;
          const initial = Math.round(el.offsetHeight || rect.height);
          if (initial > 0) setManualInputHeight(initial);
          const finish = () => {
            resizingInputRef.current = false;
            window.removeEventListener('pointerup', finish);
            window.removeEventListener('pointercancel', finish);
            const next = Math.round(el.offsetHeight || parseFloat(el.style.height) || el.getBoundingClientRect().height);
            if (next > 0) setManualInputHeight(next);
          };
          window.addEventListener('pointerup', finish);
          window.addEventListener('pointercancel', finish);
        }}
        role={completionEnabled ? 'combobox' : undefined}
        aria-autocomplete={completionEnabled ? 'list' : undefined}
        aria-expanded={completionEnabled ? isOpen && completionSource === 'prompt' : undefined}
        aria-controls={completionEnabled && isOpen && completionSource === 'prompt' ? listboxId : undefined}
        aria-activedescendant={completionEnabled && isOpen && completionSource === 'prompt' && suggestions[activeIndex] ? `${listboxId}-${activeIndex}` : undefined}
        onChange={(event) => {
          const raw = event.target.value;
          const next = (!tagAssistEnabled || composingRef.current) ? raw : normalizeChineseCommas(raw);
          const caret = event.target.selectionStart;
          commitValue(next, true);
          clearSelection();
          if (next !== raw && caret !== null) {
            requestAnimationFrame(() => textareaRef.current?.setSelectionRange(caret, caret));
          }
          if (completionEnabled) refreshSuggestions(next, caret ?? next.length);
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
          const raw = event.currentTarget.value;
          const next = tagAssistEnabled ? normalizeChineseCommas(raw) : raw;
          const caret = event.currentTarget.selectionStart;
          if (next !== raw) {
            commitValue(next, true);
            if (caret !== null) requestAnimationFrame(() => textareaRef.current?.setSelectionRange(caret, caret));
          }
          if (completionEnabled) refreshSuggestions(next, caret ?? next.length);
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

      {tagAssistEnabled && showTranslations && (() => {
        const canTranslate = allowAiTranslation && editable && (missingTags.length > 0 || (tagTranslationMode === 'ai' && freeTranslatedTags.length > 0));
        const hasTranslatableTags = currentTranslations.some(item => item.source !== 'native');
        const showCollapsibleTranslateButton = collapsibleTranslations && allowAiTranslation && editable && hasTranslatableTags;
        const shouldRenderTranslations = collapsibleTranslations
          ? (currentTranslations.length > 0 || visibleMutedTags.length > 0 || Boolean(translationError) || canTranslate || Boolean(editingTag) || insertTarget !== null)
          : (editable || currentTranslations.length > 0 || visibleMutedTags.length > 0 || insertTarget !== null);
        if (!shouldRenderTranslations) return null;
        const totalSelectedCount = selectedTokens.length + selectedMutedIds.size;
        const onlyMutedSelected = selectedMutedIds.size > 0 && selectedTokens.length === 0;
        const showToolbar = currentTranslations.length > 0 || visibleMutedTags.length > 0 || historyRef.current.past.length > 0;
        const showWeightControls = !weightControlsOnSelect || selectedTokens.length > 0;
        const renderTranslateError = (heightClass: string) => translationError ? (
          <InfoPopover label={t("翻译失败详情")} preserveSelection content={translationError} className={`mobile-touch ${heightClass} min-w-0 flex-1 truncate text-left text-micro text-red-500 underline decoration-dotted underline-offset-2`}>{translationError}</InfoPopover>
        ) : null;
        const renderTranslateButton = (heightClass: string, padClass: string, autoExpand = false) => canTranslate ? (
          <button
            type="button"
            onClick={() => {
              if (autoExpand) setTranslationsOpen(true);
              void translateMissing(missingTags.length === 0);
            }}
            disabled={translationLoading}
            className={`mobile-touch inline-flex ${heightClass} shrink-0 items-center gap-1 whitespace-nowrap rounded-md ${padClass} text-meta font-medium text-[var(--nai-accent)] transition-colors hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)] disabled:opacity-60`}
            title={missingTags.length > 0
              ? (tagTranslationMode === 'ai' ? t("使用当前助手模型翻译 {0} 个词库缺失项", [missingTags.length]) : t("使用免费翻译补全 {0} 个词库缺失项", [missingTags.length]))
              : t("使用当前助手模型重译 {0} 个免费机翻项", [freeTranslatedTags.length])}
          >
            {translationLoading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Languages className="h-3.5 w-3.5" />}
            {translationLoading ? t("翻译中") : missingTags.length > 0 ? t("翻译缺失项 {0}", [missingTags.length]) : t("AI 重译 {0}", [freeTranslatedTags.length])}
          </button>
        ) : showCollapsibleTranslateButton ? (
          <button
            type="button"
            disabled
            className={`mobile-touch inline-flex ${heightClass} shrink-0 cursor-not-allowed items-center gap-1 whitespace-nowrap rounded-md ${padClass} text-meta font-medium text-gray-400 opacity-70 dark:text-gray-500`}
            title={t("全部词条已有译文")}
          >
            <Languages className="h-3.5 w-3.5" />
            {t("AI 翻译")}
          </button>
        ) : null;
        const isDraggingToken = (tokenId: string) => dragSource?.kind === 'token' && dragSource.tokenId === tokenId
          || (dragSource?.kind === 'selection' && dragSource.tokenIds.includes(tokenId));
        const isDraggingGroup = (groupId: string, groupMemberIds: string[]) => (dragSource?.kind === 'group' && dragSource.groupId === groupId)
          || (dragSource?.kind === 'selection' && groupMemberIds.every(id => dragSource.tokenIds.includes(id)));
        const renderMuteOrRestoreButton = (sizeClass: string, iconClass: string) => onlyMutedSelected ? (
          <button type="button"
            aria-label={t("恢复隐藏的 Tag")}
            title={t("恢复选中的 {0} 个隐藏 Tag", [selectedMutedIds.size])}
            disabled={!editable}
            onClick={unmuteSelected}
            className={`mobile-touch flex ${sizeClass} shrink-0 items-center justify-center rounded-md text-amber-600 transition-colors hover:bg-amber-50 hover:text-amber-700 disabled:opacity-35 dark:text-amber-400 dark:hover:bg-amber-950/40 dark:hover:text-amber-300`}>
            <Eye aria-hidden="true" className={iconClass} />
          </button>
        ) : (
          <button type="button"
            aria-label={t("屏蔽选中的 Tag")}
            title={selectedTokens.length ? t("屏蔽选中的 {0} 个 Tag（可在翻译区点选虚线胶囊恢复或删除）", [selectedTokens.length]) : t("先点选上方 Tag，再点击屏蔽")}
            disabled={!editable || !selectedTokens.length}
            onClick={muteSelected}
            className={`mobile-touch flex ${sizeClass} shrink-0 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-amber-50 hover:text-amber-600 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-amber-950/40 dark:hover:text-amber-400`}>
            <EyeOff aria-hidden="true" className={iconClass} />
          </button>
        );
        const renderDeleteButton = (sizeClass: string, iconClass: string) => (
          <button
            type="button"
            aria-label={totalSelectedCount ? t("删除选中的 Tag") : warningTokens.length ? t("选中疑似待删词") : t("删除选中的 Tag")}
            title={totalSelectedCount ? t("删除选中的 {0} 个 Tag（可撤销）", [totalSelectedCount]) : warningTokens.length ? t("检测到 {0} 处疑似待删词：点击选中，再点一次删除", [warningTokens.length]) : t("先点选上方 Tag，再点击删除")}
            disabled={!editable || (!totalSelectedCount && !warningTokens.length)}
            onClick={() => {
              if (totalSelectedCount) deleteSelected();
              else if (warningTokens.length) setSelectedTagIds(new Set(warningTokens.map(token => token.id)));
            }}
            className={`relative mobile-touch flex ${sizeClass} shrink-0 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-red-950/40 dark:hover:text-red-400`}
          >
            <Trash2 className={iconClass} aria-hidden="true" />
            {warningTokens.length > 0 && (
              <span
                data-warning-indicator="true"
                aria-hidden="true"
                className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 font-mono text-micro font-bold leading-none text-white ring-2 ring-white dark:ring-gray-900"
              >
                {warningTokens.length}
              </span>
            )}
          </button>
        );
        return (
        <div
          className={collapsibleTranslations
            ? (showTranslationBody
              ? 'prompt-tag-assist appearance-group mt-1 rounded-lg border border-gray-200/80 bg-gray-50/60 px-2 py-1.5 dark:border-gray-700/80 dark:bg-gray-900/45'
              : 'prompt-tag-assist mt-1')
            : 'prompt-tag-assist appearance-group mt-1 rounded-lg border border-gray-200 bg-gray-50/80 px-2.5 py-2 dark:border-gray-700 dark:bg-gray-900/55'}
          aria-label={t("提示词中文翻译")}
          tabIndex={showTranslationBody ? 0 : undefined}
          onCopy={event => copySelection(event)} onCut={event => copySelection(event, true)}
          onPaste={event => {
            if ((event.target as HTMLElement).closest('input, textarea, [contenteditable="true"]') || !editable) return;
            const text = event.clipboardData.getData('text/plain');
            if (text.trim()) { event.preventDefault(); insertTags(text); }
          }}>
          {collapsibleTranslations && (
            <div className={`flex min-w-0 items-center gap-1.5 ${showTranslationBody ? 'mb-1 border-b border-gray-200/70 pb-1 dark:border-gray-700/70' : ''}`}>
              <button
                type="button"
                aria-expanded={showTranslationBody}
                onClick={() => setTranslationsOpen(open => !open)}
                className="mobile-touch inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-meta font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
              >
                <ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 transition-transform ${showTranslationBody ? 'rotate-180' : ''}`} />
                <span>{t("Tag 翻译")}</span>
                {currentTranslations.length > 0 && (
                  <span className="font-mono text-micro text-gray-400 dark:text-gray-500">· {currentTranslations.length}</span>
                )}
              </button>
              {renderTranslateError('h-7')}
              {showCollapsibleTranslateButton && <div className="ml-auto shrink-0">{renderTranslateButton('h-7', 'px-1.5', true)}</div>}
            </div>
          )}
          {showTranslationBody && (
          <>
          {/* 触屏通过框外把手调高，内容区仍允许滚动传递，鼠标保留原生右下角拖拽。 */}
          <div ref={tagListRef} data-empty={currentTranslations.length === 0 ? 'true' : 'false'}
            onPointerDown={event => {
              if (!resizable || !editable || event.button !== 0 || event.pointerType === 'touch') {
                translationResizeClickRef.current = false;
                return;
              }
              const el = event.currentTarget;
              const rect = el.getBoundingClientRect();
              const inCorner = rect.width > 0 && rect.height > 0
                && event.clientX >= rect.right - PROMPT_RESIZE_HANDLE_PX
                && event.clientY >= rect.bottom - PROMPT_RESIZE_HANDLE_PX;
              translationResizeClickRef.current = inCorner;
              if (!inCorner) return;
              resizingTranslationRef.current = true;
              const initial = Math.round(el.offsetHeight || rect.height);
              if (initial > 0) setManualTranslationHeight(initial);
              const finish = () => {
                resizingTranslationRef.current = false;
                window.removeEventListener('pointerup', finish);
                window.removeEventListener('pointercancel', finish);
                const next = Math.round(el.offsetHeight || parseFloat(el.style.height) || el.getBoundingClientRect().height);
                if (next > 0) setManualTranslationHeight(next);
              };
              window.addEventListener('pointerup', finish);
              window.addEventListener('pointercancel', finish);
            }}
            onClick={event => {
              if (translationResizeClickRef.current) {
                translationResizeClickRef.current = false;
                return;
              }
              if (!editable || event.target !== event.currentTarget) return;
              closeSuggestions();
              setEditingTag(null);
              setInsertTarget({ kind: 'top', index: currentTranslations.length });
              requestAnimationFrame(() => tagInputRef.current?.focus());
            }}
            onDragOver={event => {
              if (event.target === event.currentTarget) {
                acceptDropTarget(event, { kind: 'top', beforeTokenIndex: currentTranslations.length });
              }
            }}
            onDrop={event => {
              if (event.target === event.currentTarget) {
                executeDrop(event, { kind: 'top', beforeTokenIndex: currentTranslations.length });
              }
            }}
            className={`flex flex-wrap content-start items-start gap-x-2.5 gap-y-1.5 overflow-y-auto px-3 py-1.5 ${currentTranslations.length ? 'min-h-12' : insertTarget !== null ? 'min-h-10' : 'min-h-9'} ${translationAutoHeight ? 'h-auto' : currentTranslations.length ? (autoHeightMax ? 'h-auto' : 'h-36') : insertTarget !== null ? 'h-auto' : 'h-9'} ${resizable ? 'pointer-fine:resize-y overscroll-contain' : translationAutoHeight ? 'overscroll-contain' : 'pointer-fine:resize-y pointer-fine:overscroll-contain'}`} style={{
              ...(manualTranslationHeight === null && (translationAutoHeight || autoHeightMax) ? { maxHeight: resolvedAutoHeightMax } : {}),
              ...(manualTranslationHeight !== null ? { height: `${manualTranslationHeight}px` } : {}),
            }}>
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
                if (index < 0 && item.originalIndex !== undefined && item.originalIndex < currentTranslations.length) {
                  index = groupStartAt(item.originalIndex);
                }
                if (index < 0 || index >= currentTranslations.length) mutedEnd.push(item);
                else mutedBefore.set(index, [...(mutedBefore.get(index) || []), item]);
              });
              const mutedUnit = (item: MutedPromptTag) => {
                // 单击选中（走底部恢复/删除按钮或 Delete 键），双击可快速恢复原文。
                const selected = selectedMutedIds.has(item.id);
                const hasInfo = Boolean(item.tags?.some(tag => catalogEntries.has(tag)));
                return <button type="button" key={item.id} disabled={!editable}
                  data-prompt-muted="true"
                  aria-pressed={selected}
                  onClick={event => { event.stopPropagation(); toggleMutedSelection(item.id); }}
                  onDoubleClick={event => { event.stopPropagation(); unmuteTagsByIds([item.id]); }}
                  aria-label={t("已隐藏的 Tag：{0}", [item.label])}
                  title={t("单击选中（可删除或恢复），双击直接恢复：{0}", [item.raw])}
                  className={`prompt-tag-chip mobile-touch inline-flex min-w-0 max-w-full flex-col rounded-md border border-dashed px-2 py-1 text-left leading-tight transition-colors disabled:opacity-50 ${selected
                    ? 'border-[var(--nai-accent)] bg-[color-mix(in_srgb,var(--nai-accent)_14%,transparent)] text-[var(--nai-accent)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--nai-accent)_35%,transparent)]'
                    : 'border-amber-300 bg-amber-50/60 text-amber-700 hover:border-amber-400 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-400 dark:hover:border-amber-700 dark:hover:bg-amber-950/50'} ${hasInfo ? 'pr-7' : ''}`}>
                  <span className="min-w-0 max-w-full whitespace-pre-wrap font-mono text-micro line-through [overflow-wrap:anywhere]">{item.label}</span>
                  {item.chinese && <span className="min-w-0 max-w-full whitespace-pre-wrap text-xs font-medium line-through opacity-70 [overflow-wrap:anywhere]">{item.chinese}</span>}
                </button>;
              };
              while (cursor < currentTranslations.length) {
                const mutedHere = mutedBefore.get(cursor);
                const item = currentTranslations[cursor];
                const topSlot: TagInsertTarget = { kind: 'top', index: cursor };
                const slotActive = editable && isSameInsertTarget(insertTarget, topSlot);
                const leadingSlot = slotActive ? null : insertionSlot(topSlot, 'edge', t('插入提示词：位置 {0}', [cursor + 1]));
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
                  const tokenIndex = cursor;
                  const selected = selectedTagIds.has(item.id);
                  const warningReason = warningTags?.get(item.lookupTag);
                  const dragging = isDraggingToken(item.id);
                  const afterSlotActive = isSameDropTarget(dropTarget, { kind: 'top', beforeTokenIndex: tokenIndex + 1 });
                  nodes.push(
                    <span key={`unit:${item.id}`} className="relative inline-flex max-w-full items-start">
                      {unitLeadingSlot}
                      <div
                        role="button" tabIndex={0}
                        data-prompt-tag-unit="single"
                        data-warning-tag={warningReason ? 'true' : undefined}
                        title={warningReason}
                        draggable={canDragUnits}
                        onDragStart={event => {
                          const source: PromptDragSource = selected && selectedTagIds.size > 1
                            ? { kind: 'selection', tokenIds: [...selectedTagIds] }
                            : { kind: 'token', tokenId: item.id };
                          startDrag(event, source, item.displayTag);
                        }}
                        onDragOver={event => {
                          const rect = event.currentTarget.getBoundingClientRect();
                          const before = event.clientX < rect.left + rect.width / 2;
                          acceptDropTarget(event, { kind: 'top', beforeTokenIndex: before ? tokenIndex : tokenIndex + 1 });
                        }}
                        onDrop={event => {
                          const rect = event.currentTarget.getBoundingClientRect();
                          const before = event.clientX < rect.left + rect.width / 2;
                          executeDrop(event, { kind: 'top', beforeTokenIndex: before ? tokenIndex : tokenIndex + 1 });
                        }}
                        onDragEnd={endDrag}
                        onKeyDown={event => selectUnitWithKeyboard(event, [item.id])}
                        onMouseDown={event => { if (event.shiftKey) event.preventDefault(); }}
                        onDoubleClick={() => editTag(item)}
                        onClick={event => { event.stopPropagation(); selectTagUnit([item.id], event.shiftKey); }}
                        className={`prompt-tag-chip relative inline-flex min-w-0 max-w-full flex-col rounded-md border px-2 py-1 text-left leading-tight transition-colors ${canDragUnits ? 'cursor-grab active:cursor-grabbing' : ''} ${dragging ? 'opacity-45 scale-[0.98]' : ''} ${catalogEntries.has(item.lookupTag) ? 'pr-7' : ''} hover:border-[var(--nai-accent)] ${selected
                          ? 'border-[var(--nai-accent)] bg-[color-mix(in_srgb,var(--nai-accent)_14%,transparent)]'
                          : warningReason
                            ? 'border-red-300 bg-red-50/50 dark:border-red-800/70 dark:bg-red-950/25'
                            : 'border-gray-200 bg-white/60 dark:border-gray-700 dark:bg-gray-900/50'}`}
                        aria-pressed={selected}
                      >
                        <span className={`min-w-0 max-w-full whitespace-pre-wrap font-mono text-micro [overflow-wrap:anywhere] ${selected ? 'text-[var(--nai-accent)]' : warningReason ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`} title={warningReason ? `${item.displayTag} — ${warningReason}` : item.displayTag}>
                          {editingTag?.id === item.id ? tagInputField : item.displayTag}
                        </span>
                        {(editingTag?.id === item.id || Boolean(item.chinese) || item.source === 'artist' || !hideUntranslatedPlaceholder) && (
                          <span className={`min-w-0 max-w-full whitespace-pre-wrap text-xs font-medium [overflow-wrap:anywhere] ${selected ? 'text-[var(--nai-accent)]' : warningReason ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`} title={editingTag?.id === item.id ? draftChinese : item.chinese ? (item.source === 'free' ? `${item.chinese}（${t("免费翻译")}）` : item.chinese) : item.source === 'artist' ? t("画师名保持原文") : t("词库暂无翻译")}>{editingTag?.id === item.id ? draftChinese : item.chinese || (item.source === 'artist' ? t("画师") : t("待翻译"))}</span>
                        )}
                        {infoButton(item)}
                      </div>
                      {afterSlotActive && tokenIndex === currentTranslations.length - 1 && (
                        <span aria-hidden="true" className="pointer-events-none absolute -right-1.5 inset-y-0.5 z-20 w-0.5 rounded-full bg-[var(--nai-accent)]" />
                      )}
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
                const groupId = item.groupId;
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
                const groupDragging = isDraggingGroup(groupId, groupIds);
                const selectedTone = (selected: boolean, hasWarning = false) => selected
                  ? 'text-[var(--nai-accent)]'
                  : hasWarning ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400';
                const groupTextTone = selectedTone(groupSelected);
                const groupStartTarget: TagInsertTarget = { kind: 'group', groupId, memberIndex: 0 };
                const groupEndTarget: TagInsertTarget = { kind: 'group', groupId, memberIndex: members.length };
                const groupStartActive = editable && isSameInsertTarget(insertTarget, groupStartTarget);
                const groupEndActive = editable && isSameInsertTarget(insertTarget, groupEndTarget);
                const afterGroupDropActive = isSameDropTarget(dropTarget, { kind: 'top', beforeTokenIndex: groupIndex + members.length });
                nodes.push(
                  <span key={`unit:${groupId}`} className="relative inline-flex max-w-full items-start">
                    {unitLeadingSlot}
                    <div
                      role="button" tabIndex={0}
                      data-prompt-tag-unit="group"
                      draggable={canDragUnits}
                      onDragStart={event => {
                        const source: PromptDragSource = groupSelected && selectedTagIds.size > groupIds.length
                          ? { kind: 'selection', tokenIds: [...selectedTagIds] }
                          : { kind: 'group', groupId };
                        startDrag(event, source, members.map(m => m.displayTag).join(', '));
                      }}
                      onDragOver={event => {
                        const active = dragSourceRef.current;
                        if (!active) return;
                        const rect = event.currentTarget.getBoundingClientRect();
                        const before = event.clientX < rect.left + rect.width / 2;
                        acceptDropTarget(event, { kind: 'top', beforeTokenIndex: before ? groupIndex : groupIndex + members.length });
                      }}
                      onDrop={event => {
                        const active = dragSourceRef.current;
                        if (!active) return;
                        const rect = event.currentTarget.getBoundingClientRect();
                        const before = event.clientX < rect.left + rect.width / 2;
                        executeDrop(event, { kind: 'top', beforeTokenIndex: before ? groupIndex : groupIndex + members.length });
                      }}
                      onDragEnd={endDrag}
                      onKeyDown={event => selectUnitWithKeyboard(event, groupIds)}
                      onMouseDown={event => { if (event.shiftKey) event.preventDefault(); }}
                      onClick={event => { event.stopPropagation(); selectTagUnit(groupIds, event.shiftKey); }}
                      className={`prompt-tag-chip inline-flex max-w-full flex-wrap items-start rounded-md border text-left leading-tight transition-colors ${canDragUnits ? 'cursor-grab active:cursor-grabbing' : ''} ${groupDragging ? 'opacity-45 scale-[0.98]' : ''} hover:border-[var(--nai-accent)] ${groupSelected
                        ? 'border-[var(--nai-accent)] bg-[color-mix(in_srgb,var(--nai-accent)_14%,transparent)]'
                        : 'border-gray-200 bg-white/60 dark:border-gray-700 dark:bg-gray-900/50'}`}
                      aria-pressed={groupSelected}
                    >
                      {openSyntax && <span title={openWeight ? t("原文缺少结尾 ::，补全后权重才会生效") : undefined} className={`shrink-0 py-1 pl-2 font-mono text-micro font-bold ${groupTextTone}`}>{openSyntax}</span>}
                      {groupStartActive ? tagInputField : insertionSlot(groupStartTarget, 'group-start', t('在权重组开头插入提示词'))}
                      {members.map((member, memberIndex) => {
                        const memberSelected = selectedTagIds.has(member.id) || groupSelected;
                        const memberWarning = warningTags?.get(member.lookupTag);
                        const memberTextTone = selectedTone(memberSelected, Boolean(memberWarning));
                        const memberSlotIndex = groupIndex + memberIndex;
                        const memberSlotTarget: TagInsertTarget = { kind: 'group', groupId, memberIndex };
                        const memberSlotActive = memberIndex > 0 && editable && isSameInsertTarget(insertTarget, memberSlotTarget);
                        const memberDraggable = canDragUnits && members.length > 1;
                        const memberDragging = isDraggingToken(member.id);
                        return <React.Fragment key={member.id}>
                          {memberSlotActive && tagInputField}
                          <span
                            data-warning-tag={memberWarning ? 'true' : undefined}
                            data-prompt-group-member="true"
                            title={memberWarning}
                            draggable={memberDraggable}
                            onDragStart={event => {
                              if (!memberDraggable) return;
                              event.stopPropagation();
                              startDrag(event, { kind: 'token', tokenId: member.id }, member.displayTag);
                            }}
                            onDragOver={event => {
                              const active = dragSourceRef.current;
                              if (!active || active.kind === 'group') return;
                              const rect = event.currentTarget.getBoundingClientRect();
                              const before = event.clientX < rect.left + rect.width / 2;
                              acceptDropTarget(event, { kind: 'group-member', groupId, beforeMemberIndex: before ? memberIndex : memberIndex + 1 });
                            }}
                            onDrop={event => {
                              const active = dragSourceRef.current;
                              if (!active || active.kind === 'group') return;
                              const rect = event.currentTarget.getBoundingClientRect();
                              const before = event.clientX < rect.left + rect.width / 2;
                              executeDrop(event, { kind: 'group-member', groupId, beforeMemberIndex: before ? memberIndex : memberIndex + 1 });
                            }}
                            onDragEnd={endDrag}
 aria-label={member.displayTag} onDoubleClick={event => { event.stopPropagation(); editTag(member); }}
                            className={`relative flex min-w-0 max-w-full flex-col px-2 py-1 ${memberDraggable ? 'cursor-grab active:cursor-grabbing' : ''} ${memberDragging ? 'opacity-40' : ''} ${catalogEntries.has(member.lookupTag) ? 'pr-7' : ''} ${memberIndex > 0 ? 'border-l border-gray-200 dark:border-gray-700' : ''}`}>
                            {memberIndex > 0 && !memberSlotActive && insertionSlot(memberSlotTarget, 'inner', t('插入提示词：位置 {0}', [memberSlotIndex + 1]))}
                            <span className={`min-w-0 max-w-full whitespace-pre-wrap font-mono text-micro [overflow-wrap:anywhere] ${memberTextTone}`} title={memberWarning ? `${member.displayTag} — ${memberWarning}` : member.displayTag}>
                              {editingTag?.id === member.id ? tagInputField : member.displayTag}
                            </span>
                            {(editingTag?.id === member.id || Boolean(member.chinese) || member.source === 'artist' || !hideUntranslatedPlaceholder) && (
                              <span className={`min-w-0 max-w-full whitespace-pre-wrap text-xs font-medium [overflow-wrap:anywhere] ${memberTextTone}`} title={editingTag?.id === member.id ? draftChinese : member.chinese ? (member.source === 'free' ? `${member.chinese}（${t("免费翻译")}）` : member.chinese) : member.source === 'artist' ? t("画师名保持原文") : t("词库暂无翻译")}>{editingTag?.id === member.id ? draftChinese : member.chinese || (member.source === 'artist' ? t("画师") : t("待翻译"))}</span>
                            )}
                            {infoButton(member)}
                          </span>
                        </React.Fragment>;
                      })}
                      {groupEndActive ? tagInputField : insertionSlot(groupEndTarget, 'group-end', t('在权重组末尾插入提示词'))}
                      {closeSyntax && <span className={`shrink-0 py-1 pr-2 font-mono text-micro font-bold ${groupTextTone}`}>{closeSyntax}</span>}
                    </div>
                    {afterGroupDropActive && groupIndex + members.length === currentTranslations.length && (
                      <span aria-hidden="true" className="pointer-events-none absolute -right-1.5 inset-y-0.5 z-20 w-0.5 rounded-full bg-[var(--nai-accent)]" />
                    )}
                  </span>,
                );
              }
              nodes.push(...mutedEnd.map(mutedUnit));
              return nodes;
            })()}
            {insertionSlot({ kind: 'top', index: currentTranslations.length }, 'end', t('在末尾插入提示词'))}
          </div>
          {showToolbar && (
          <div className={`mt-1.5 border-t border-gray-200/70 pt-1.5 dark:border-gray-700/70 ${compactToolbar ? 'flex flex-col gap-1.5' : 'flex min-h-7 flex-wrap items-center gap-1'}`}>
            {compactToolbar ? (
              <>
                {/* 窄栏第 1 行：权重类型 + 添加 + 增减 + 移除，紧凑单行排布 */}
                {showWeightControls && <div className="flex flex-wrap items-center gap-1">
                  <div role="group" aria-label={t("权重类型")} title={t("权重类型")} data-segmented-size="sm" className="appearance-segmented segmented-track flex h-7 shrink-0 items-stretch overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setWeightKind('brace')}
                      aria-pressed={weightKind === 'brace'}
                      className="mobile-touch inline-flex h-full shrink-0 items-center justify-center px-2 text-meta leading-none transition-colors"
                    >{t("括号")}</button>
                    <button
                      type="button"
                      onClick={() => setWeightKind('numeric')}
                      aria-pressed={weightKind === 'numeric'}
                      className="mobile-touch inline-flex h-full shrink-0 items-center justify-center px-2 text-meta leading-none transition-colors"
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
                    className={`mobile-touch inline-flex h-7 shrink-0 items-center justify-center whitespace-nowrap rounded-md border px-1.5 text-meta font-semibold leading-none transition-colors disabled:pointer-events-none disabled:opacity-45 ${selectedTokens.length ? 'border-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)] text-[var(--nai-accent)] hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)]' : 'border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400'}`}
                    title={t("把选中的 Tag 按当前选择的类型添加/转换权重")}
                  >{t("添加权重")}</button>
                  <div className={`flex h-7 shrink-0 items-stretch overflow-hidden whitespace-nowrap rounded-md ring-1 ring-inset transition-colors [&>button]:shrink-0 ${selectedTokens.length ? 'ring-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)]' : 'ring-gray-200 opacity-50 dark:ring-gray-700'}`}>
                    <button
                      type="button"
                      onClick={event => applyWeight('down', undefined, event.shiftKey ? 0.01 : 0.1)}
                      disabled={!editable || !selectedTokens.length}
                      className={`mobile-touch inline-flex h-full shrink-0 items-center justify-center px-1.5 text-meta font-bold leading-none transition-colors hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)] disabled:pointer-events-none ${selectedTokens.length ? 'text-[var(--nai-accent)]' : 'text-gray-500 dark:text-gray-400'}`}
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
                      data-composite-input="true"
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
                      className={`mobile-touch inline-flex h-full shrink-0 items-center justify-center px-1.5 text-meta font-bold leading-none transition-colors hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)] disabled:pointer-events-none ${selectedTokens.length ? 'text-[var(--nai-accent)]' : 'text-gray-500 dark:text-gray-400'}`}
                      title={t("增强权重：括号加一层，数值加 0.1（Shift 为 0.01）")}
                    >+</button>
                  </div>
                  <button
                    type="button"
                    onClick={() => applyWeight('remove')}
                    disabled={!editable || !selectedTokens.length}
                    className={`mobile-touch ml-auto inline-flex h-7 shrink-0 items-center justify-center whitespace-nowrap rounded-md border px-1.5 text-meta font-semibold leading-none transition-colors disabled:pointer-events-none disabled:opacity-45 ${selectedTokens.length ? 'border-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)] text-[var(--nai-accent)] hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)]' : 'border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400'}`}
                  >{t("移除权重")}</button>
                </div>}
                {/* 窄栏第 2 行：翻译缺失项 + 右对齐撤销/屏蔽/删除（不再出现孤立第 3 行） */}
                <div className="flex items-center gap-1">
                  {!collapsibleTranslations && renderTranslateError('h-7')}
                  {!collapsibleTranslations && renderTranslateButton('h-7', 'px-1.5')}
                  <div className="ml-auto flex shrink-0 items-center gap-1">
                    <button type="button" aria-label={t("撤销")} title={t("撤销")} disabled={!editable || !historyRef.current.past.length} onClick={() => moveHistory()} className="mobile-touch flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-gray-800"><Undo2 className="h-3.5 w-3.5" /></button>
                    {renderMuteOrRestoreButton('h-7 w-7', 'h-3.5 w-3.5')}
                    {renderDeleteButton('h-7 w-7', 'h-3.5 w-3.5')}
                  </div>
                </div>
              </>
            ) : <>
            {showWeightControls && <>
            <div className="flex shrink-0 items-center gap-1 whitespace-nowrap">
              <div role="group" aria-label={t("权重类型")} title={t("权重类型")} data-segmented-size="sm" className="appearance-segmented segmented-track flex h-8 shrink-0 items-stretch overflow-hidden max-md:h-11">
              <button
                type="button"
                onClick={() => setWeightKind('brace')}
                aria-pressed={weightKind === 'brace'}
                className="mobile-touch inline-flex h-full shrink-0 items-center justify-center px-2.5 text-meta leading-none transition-colors"
              >{t("括号")}</button>
              <button
                type="button"
                onClick={() => setWeightKind('numeric')}
                aria-pressed={weightKind === 'numeric'}
                className="mobile-touch inline-flex h-full shrink-0 items-center justify-center px-2.5 text-meta leading-none transition-colors"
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
                className={`mobile-touch inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-md border px-2 text-meta font-semibold leading-none transition-colors disabled:pointer-events-none disabled:opacity-45 ${selectedTokens.length ? 'border-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)] text-[var(--nai-accent)] hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)]' : 'border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400'}`}
                title={t("把选中的 Tag 按当前选择的类型添加/转换权重")}
              >{t("添加权重")}</button>
            </div>
            <div className={`flex h-8 shrink-0 items-stretch overflow-hidden whitespace-nowrap rounded-md ring-1 ring-inset transition-colors max-md:h-11 [&>button]:shrink-0 ${selectedTokens.length ? 'ring-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)]' : 'ring-gray-200 opacity-50 dark:ring-gray-700'}`}>
              <button
                type="button"
                onClick={event => applyWeight('down', undefined, event.shiftKey ? 0.01 : 0.1)}
                disabled={!editable || !selectedTokens.length}
                className={`mobile-touch inline-flex h-full shrink-0 items-center justify-center px-2 text-meta font-bold leading-none transition-colors hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)] disabled:pointer-events-none ${selectedTokens.length ? 'text-[var(--nai-accent)]' : 'text-gray-500 dark:text-gray-400'}`}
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
                data-composite-input="true"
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
                className={`mobile-touch inline-flex h-full shrink-0 items-center justify-center px-2 text-meta font-bold leading-none transition-colors hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)] disabled:pointer-events-none ${selectedTokens.length ? 'text-[var(--nai-accent)]' : 'text-gray-500 dark:text-gray-400'}`}
                title={t("增强权重：括号加一层，数值加 0.1（Shift 为 0.01）")}
              >+</button>
            </div>
            <button
              type="button"
              onClick={() => applyWeight('remove')}
              disabled={!editable || !selectedTokens.length}
              className={`mobile-touch inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-md border px-2 text-meta font-semibold leading-none transition-colors disabled:pointer-events-none disabled:opacity-45 ${selectedTokens.length ? 'border-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)] text-[var(--nai-accent)] hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)]' : 'border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400'}`}
            >{t("移除权重")}</button>
            </>}
            {!collapsibleTranslations && renderTranslateError('h-8')}
            {!collapsibleTranslations && renderTranslateButton('h-8', 'px-2')}
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <button type="button" aria-label={t("撤销")} title={t("撤销")} disabled={!editable || !historyRef.current.past.length} onClick={() => moveHistory()} className="mobile-touch flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 disabled:opacity-35 dark:text-gray-300 dark:hover:bg-gray-800"><Undo2 className="h-4 w-4" /></button>
              {renderMuteOrRestoreButton('h-8 w-8', 'h-4 w-4')}
              {renderDeleteButton('h-8 w-8', 'h-4 w-4')}
            </div>
            </>}
          </div>
          )}
          </>
          )}
        </div>
        );
      })()}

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
                      className={`shrink-0 rounded-md px-2 py-0.5 text-meta font-medium transition-colors ${active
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
                  className="hidden shrink-0 rounded border border-gray-200/90 bg-white/80 px-1 py-0.5 font-mono text-micro leading-none text-gray-400 dark:border-gray-700 dark:bg-gray-800/80 dark:text-gray-500 sm:inline"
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

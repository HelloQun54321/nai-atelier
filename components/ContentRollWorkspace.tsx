import { PROMPT_PURPOSE_GROUPS, PROMPT_PURPOSES, purposeSectionKey, selectPurposeEntries, getPromptPurposeCandidateStatus, isPurposeSectionKey, type PromptPurposeId, type PromptPurposeCandidateReason } from '../services/promptPurposes.mjs';
import { promptLibraryCategoryLabel, type PromptLibraryCategoryTreeState } from '../services/promptLibraryCategoryTree';
import { promptLibraryCategoryNames } from '../services/promptLibraryCategories';
import { parsePromptLibraryTags, FRAGMENT_LABELS, librarySectionOf, type PromptFragmentKind } from '../services/promptLibraryEntries';
import { CollectionTagInput } from './inspiration/CollectionControls';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Copy, Dice5, Info, Lock, LockOpen, Pencil, RefreshCw, RotateCcw } from 'lucide-react';
import { t, useLanguage } from '../services/i18n';
import type { PromptChain } from '../types';
import { KINDS, META, rollSectionKey } from '../services/contentRoll';
import type { RollRow } from '../services/contentRoll';
import { draw, evidenceOf, rerollOne, rowOf } from '../services/contentRollDraw';
import type { ContentRollApplyPlan, ContentRollTarget, ContentRollEntryTarget } from '../services/contentRollApply';
import { GLOBAL_ROLL_KINDS, filterPicksByScope, pickByParticipation, planContentRollApply } from '../services/contentRollApply';
import type { ContentRollScope } from '../services/contentRollApply';
import { planRollToChain } from '../services/contentRollToChain';
import type { RollToChainScope, RollToChainSourceRow } from '../services/contentRollToChain';
import type { NAIParams } from '../types';
import { countRollLabCharacters, defaultPurposeRollParticipation } from '../services/labPromptLayout';
import { IconButton, InlineSpinner, ToolbarButton, ToolbarSelect, WorkspaceChrome, WorkspaceToolbar } from './DesignSystem';
import { getPromptLibraryDirectoryLegacyKind, getPromptLibraryDirectoryPath, getPromptLibraryDirectoryTarget, normalizePromptLibraryDirectorySelection, selectPromptLibraryDirectoryEntries, type PromptLibraryTreeState } from '../services/promptLibraryDirectories';
import { PromptLibraryDirectoryPicker } from './PromptLibraryDirectoryPicker';
import { LibraryDialog, usePromptLibrary, type PromptLibraryReadState } from './PromptLibraryAccess';
import { ToolbarPopover } from './ToolbarPopover';
import { InfoPopover } from './InfoPopover';
import './ContentRollWorkspace.css';

interface ContentRollWorkspaceProps extends PromptLibraryReadState {
  directories?: PromptLibraryTreeState;
  /** 仅实验室入口限制用途；省略时保留提示词库自由搭配。 */
  allowedPurposes?: readonly PromptPurposeId[];
  editing?: boolean;
  categoryNames?: string[];
  categoryTree?: PromptLibraryCategoryTreeState;
  active: boolean;
  chains: PromptChain[];
  notify: (message: string, kind?: 'success' | 'error') => void;
  /** 实验室当前已有角色（来自 playground 的 params.characters），用于「填入实验室」的目标选择 */
  playgroundRoles?: Array<{ id: string; label: string }>;
  /** 实验室当前参数（只读，用来显示「当前 → 将填入」） */
  playgroundParams?: NAIParams | null;
  /** 组好的应用计划交给 App 落盘（App 负责写 playground 参数）；返回是否成功 */
  onApplyRoll?: (plan: ContentRollApplyPlan, picks: Record<string, RollRow>) => Promise<boolean>;
  renderApplyPreview?: (picks: Record<string, RollRow>, target: ContentRollTarget) => React.ReactNode;
  onUseCombination?: (picks: Record<string, RollRow>) => void;
  /** 撤销上一次填入（App 用改动前的快照恢复） */
  onUndoApply?: () => Promise<boolean>;
  /** 实验室快捷入口固定写入目标；提示词库自由搭配不指定。 */
  entryTarget?: ContentRollEntryTarget | null;
  /** 是否有可撤销的填入 */
  canUndo?: boolean;
  /** 存为 Roll 内容（App 负责按白名单构造快照并落库），返回新记录 id */
  onSaveRoll?: (name: string, picks: Record<string, RollRow>, seed: string, seeds: Record<string, string>, copy?: boolean, tags?: string[]) => Promise<string>;
  /** 从提示词库「载入到一键 Roll」带过来的一组（消费一次） */
  seedRecord?: { picks: Record<string, unknown>; seed: string; seeds: Record<string, string>; sourceText?: string; tags?: string[] } | null;
  onSeedConsumed?: () => void;
  /** 作为「提示词库」的子分区渲染：不再自带页面顶栏与外层画布。 */
  /**
   * 把这一组写进风格串（新建或写进已有串）。
   * App 负责落库、刷新列表，并清掉目标串的编辑器草稿，避免旧草稿在自动保存时覆盖刚写入的分栏。
   */
  onWriteRollToChain?: (payload: {
    name: string;
    chain: PromptChain | null;
    params: NAIParams;
    variableValues: Record<string, string>;
  }) => Promise<string | undefined>;
  embedded?: boolean;
  toolbarSlot?: HTMLElement | null;
  notice?: string;
}

/** 一次抽取的结果（会话内保留最近 20 组；只存派生数据，不存条目对象）。 */
interface RollRecord {
  directoryIds?: string[];
  seed: string;
  seeds: Record<string, string>;
  picks: Record<string, RollRow>;
  locked: Record<string, string>;
  checks: Record<string, boolean>;
  scope?: ContentRollScope;
  at: number;
}

const shortText = (value: string, max = 48): string => {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

const STORE_KEY = 'nai-content-roll';
const HISTORY_LIMIT = 20;

const newSeed = (): string => `r${Math.floor(Math.random() * 0x7fffffff).toString(36)}`;

const readStore = (): { history: RollRecord[]; cursor: number } => {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return { history: [], cursor: -1 };
    const parsed = JSON.parse(raw) as { history?: RollRecord[]; cursor?: number };
    const history = Array.isArray(parsed.history) ? parsed.history.slice(-HISTORY_LIMIT) : [];
    const cursor = Number.isFinite(Number(parsed.cursor)) ? Number(parsed.cursor) : history.length - 1;
    return { history, cursor: Math.min(Math.max(cursor, -1), history.length - 1) };
  } catch {
    return { history: [], cursor: -1 };
  }
};

const restoreDirectoryPicks = (picks: Record<string, RollRow>, directories?: PromptLibraryTreeState): Record<string, RollRow> => !directories ? picks : Object.fromEntries(Object.entries(picks).map(([kind, row]) => {
  const directory = !kind.startsWith('directory:') && directories.nodes.find(node => getPromptLibraryDirectoryLegacyKind(directories, node.id) === kind);
  if (!directory) return [kind, row];
  const key = `directory:${directory.id}`;
  return [key, { ...row, kind: key, directoryId: directory.id, directoryName: directory.name, directoryPath: getPromptLibraryDirectoryPath(directories, directory.id).map(node => node.name), scope: getPromptLibraryDirectoryTarget(directories, directory.id) }];
}));

/**
 * 一键 Roll 工作区：按固定用途抽取、目录筛选候选，可固定、单栏「换一个」，并保留会话内的抽取历史。
 * 全部随机与证据逻辑在 services/contentRoll（快照/约束）与 services/contentRollDraw（池子/随机流），
 * 本组件只负责界面与本地草稿，不写库、不触发生成。
 */
export const ContentRollWorkspace: React.FC<ContentRollWorkspaceProps> = ({ directories, allowedPurposes, editing = false, active, chains, chainsLoading: suppliedChainsLoading, chainsError: suppliedChainsError, onRetryChains: suppliedRetryChains, categoryNames = [], categoryTree, notify, playgroundRoles = [], playgroundParams = null, onApplyRoll, renderApplyPreview, onUseCombination, onUndoApply, canUndo = false, onSaveRoll, seedRecord = null, onSeedConsumed, entryTarget = null, embedded = false, toolbarSlot = null, onWriteRollToChain, notice = '' }) => {
  useLanguage();
  const library = usePromptLibrary();
  const chainsLoading = suppliedChainsLoading ?? library?.chainsLoading;
  const chainsError = suppliedChainsError ?? library?.chainsError;
  const onRetryChains = suppliedRetryChains ?? library?.onRetryChains;
  const countsPending = !!(chainsLoading || chainsError);
  const [initial] = useState(() => {
    const saved = readStore();
    if (!directories) return saved;
    return { ...saved, history: saved.history.map(record => {
      const picks = restoreDirectoryPicks(record.picks, directories);
      const keyFor = (key: string) => Object.entries(picks).find(([, row]) => row.directoryId && getPromptLibraryDirectoryLegacyKind(directories, row.directoryId) === key)?.[0] || key;
      return { ...record, picks, checks: Object.fromEntries(Object.entries(record.checks || {}).map(([key, checked]) => [keyFor(key), checked])), locked: Object.fromEntries(Object.entries(record.locked || {}).map(([key, id]) => [keyFor(key), id])), directoryIds: record.directoryIds ?? (Object.keys(picks).some(key => isPurposeSectionKey(rollSectionKey(key))) ? undefined : Object.values(picks).flatMap(row => row.directoryId ? [row.directoryId] : [])) };
    }) };
  });
  const [history, setHistory] = useState<RollRecord[]>(initial.history);
  const [cursor, setCursor] = useState(initial.cursor);
  const [directoryIds, setDirectoryIds] = useState<string[] | null>(() => initial.history[initial.cursor]?.directoryIds ?? null);
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [locked, setLocked] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [targetId, setTargetId] = useState<string>('new');
  const [range, setRange] = useState<ContentRollScope>(() => {
    /* 本机默认「仅角色」；用户改过就记住，下次直接沿用 */
    try {
      const saved = window.localStorage.getItem('nai-content-roll-range');
      if (saved === 'all' || saved === 'character' || saved === 'global') return saved;
    } catch { /* 存储不可用时用默认值 */ }
    return 'character';
  });
  const targetTouched = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [applying, setApplying] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveTags, setSaveTags] = useState('');
  const tagSuggestions = promptLibraryCategoryNames(chains, [...categoryNames, ...(categoryTree?.nodes.map(node => node.name) || [])]);
  const [saving, setSaving] = useState(false);
  const [sourceText, setSourceText] = useState('');

  const purposeMode = !!directories || allowedPurposes !== undefined;
  const storedCurrent = cursor >= 0 ? history[cursor] : null;
  const current = useMemo(() => !storedCurrent || allowedPurposes === undefined ? storedCurrent : {
    ...storedCurrent, picks: Object.fromEntries(Object.entries(storedCurrent.picks).filter(([kind, row]) => {
      const key = rollSectionKey(kind);
      return isPurposeSectionKey(key) && allowedPurposes.includes(key.slice(8) as PromptPurposeId)
        && (!entryTarget || !row.scope || row.scope === (entryTarget.mode === 'global' ? 'global' : 'character'));
    })),
  }, [storedCurrent, allowedPurposes, entryTarget]);
  const selectedDirectoryIds = directories ? normalizePromptLibraryDirectorySelection(directories, directoryIds) : [];
  const sourceEntries = directories && directoryIds !== null ? selectPromptLibraryDirectoryEntries(chains, directories, selectedDirectoryIds) : chains;
  const excludedCandidates = sourceEntries.reduce<Partial<Record<PromptPurposeCandidateReason, number>>>((counts, entry) => {
    if (!librarySectionOf(entry)) return counts;
    const status = getPromptPurposeCandidateStatus(entry, undefined, directories);
    if (!status.eligible) counts[status.reason] = (counts[status.reason] || 0) + 1;
    return counts;
  }, {});
  const excludedCount = Object.values(excludedCandidates).reduce((sum, count) => sum + count, 0);
  const directoryUnits = purposeMode ? PROMPT_PURPOSES.filter(item => allowedPurposes === undefined || allowedPurposes.includes(item.id)).flatMap(item => {
    const key = purposeSectionKey(item.id);
    const unit = { id: key as string, purposeId: item.id, directoryId: '', name: item.label, path: [item.label], scope: entryTarget ? entryTarget.mode === 'global' ? 'global' as const : 'character' as const : META[key].scope };
    const scoped = Object.entries(current?.picks || {}).filter(([id, row]) => id !== key && rollSectionKey(id) === key
      && (!entryTarget || (row.scope || unit.scope) === unit.scope));
    return scoped.length ? scoped.map(([id, row]) => ({ ...unit, id, scope: row.scope || unit.scope })) : [unit];
  }) : [];
  const units = directoryUnits.filter(unit => entryTarget ? unit.scope === (entryTarget.mode === 'global' ? 'global' : 'character') : range === 'all' || unit.scope === range);
  const unitFor = (kind: string) => units.find(unit => unit.id === kind);
  const scopeFor = (kind: string) => current?.picks[kind]?.scope || unitFor(kind)?.scope || META[rollSectionKey(kind)]?.scope;
  const titleFor = (kind: string) => {
    const title = unitFor(kind)?.path.join(' / ') || current?.picks[kind]?.directoryPath?.join(' / ') || current?.picks[kind]?.directoryName || META[rollSectionKey(kind)]?.title || kind;
    return kind !== rollSectionKey(kind) ? `${title} · ${t(scopeFor(kind) === 'character' ? '角色' : '全局')}` : title;
  };
  const isActivePurpose = (section: string) => PROMPT_PURPOSES.some(item => purposeSectionKey(item.id) === section);
  const poolFor = (kind: string) => {
    const section = rollSectionKey(kind);
    if (isPurposeSectionKey(section)) return isActivePurpose(section) ? selectPurposeEntries(sourceEntries, section.slice(8) as PromptPurposeId, true, directories) : [];
    return directories && section.startsWith('directory:') ? selectPromptLibraryDirectoryEntries(chains, directories, [section.slice(10)]) : chains.filter(item => item.type === section);
  };

  const editRow = (kind: string, text: string, negative = current?.picks[kind]?.negative || '', entry?: PromptChain) => {
    const unit = unitFor(kind);
    const section = rollSectionKey(kind);
    const row = entry ? rowOf(entry, section, 'manual', false, poolFor(kind).length, unit)
      : { ...current?.picks[kind], kind: section, ...(unit ? { directoryId: unit.directoryId, directoryName: unit.name, directoryPath: unit.path, scope: unit.scope } : {}), id: `manual-${kind}`, name: t('手写片段'), text, negative, filled: !!(text.trim() || negative.trim()) };
    setConfirming(false);
    if (current) setHistory(previous => previous.map((record, index) => index === cursor ? { ...record, picks: { ...record.picks, [kind]: row } } : record));
    else { setHistory(previous => [...previous, { seed: 'manual', seeds: {}, picks: { [kind]: row }, locked: {}, checks: { ...checks }, directoryIds: directories ? directoryIds ?? undefined : undefined, scope: range, at: Date.now() }]); setCursor(history.length); }
  };
  const rollChains = [...sourceEntries, ...Object.entries(current?.picks || {}).filter(([kind, row]) => locked[kind] && row.id?.startsWith('manual-')).map(([kind, row]) => ({ id: row.id!, type: kind, basePrompt: row.text || '', negativePrompt: row.negative || '', name: row.name || '' } as PromptChain))];

  /* 实验室入口打开时按当前人数重算默认参与，不沿用历史里物化过的门禁结果。 */
  const skipHistoryParticipationOnce = useRef(false);
  useEffect(() => {
    setConfirming(false);
    if (!entryTarget) return;
    skipHistoryParticipationOnce.current = true;
    setChecks({});
    setLocked({});
  }, [entryTarget]);

  /* 默认目标＝当前启用角色；用户手动改过就不再覆盖 */
  useEffect(() => {
    if (targetTouched.current) return;
    const first = playgroundRoles[0];
    setTargetId(first ? first.id : 'new');
  }, [playgroundRoles]);

  /* 范围决定哪些分类参与抽取与应用（角色四类 / 场景镜头 / 全部） */
  const scopeChecks = useMemo(() => {
    if (purposeMode) return Object.fromEntries(units.map(unit => [unit.id, true]));
    if (entryTarget) return Object.fromEntries(KINDS.map(kind => [kind,
      entryTarget.mode === 'global' ? GLOBAL_ROLL_KINDS.includes(kind) : META[kind].scope === 'character',
    ]));
    if (range === 'all') return {} as Record<string, boolean>;
    const out: Record<string, boolean> = {};
    for (const kind of KINDS) out[kind] = range === 'global' ? META[kind].scope === 'global' : META[kind].scope !== 'global';
    return out;
  }, [range, entryTarget, purposeMode, units]);
  const labCharacterCount = useMemo(() => countRollLabCharacters(playgroundParams), [playgroundParams]);
  const participationOf = useCallback((kind: string) => (
    checks[kind] === undefined ? defaultPurposeRollParticipation(kind, labCharacterCount) : checks[kind] !== false
  ), [checks, labCharacterCount]);
  const effectiveChecks = useMemo(() => purposeMode ? Object.fromEntries([...new Set([...units.map(unit => unit.id), ...Object.keys(current?.picks || {})])].map(kind => [kind,
    units.some(unit => unit.id === kind) && participationOf(kind) || !isPurposeSectionKey(rollSectionKey(kind)) && !!current?.picks[kind]?.filled && participationOf(kind) && (entryTarget ? scopeFor(kind) === (entryTarget.mode === 'global' ? 'global' : 'character') : range === 'all' || scopeFor(kind) === range),
  ])) : Object.fromEntries(KINDS.map(kind => [kind, scopeChecks[kind] !== false && checks[kind] !== false])), [scopeChecks, checks, purposeMode, units, current, entryTarget, range, participationOf]);

  /* 会话草稿只留在本机：刷新后仍能看到上次这一组，但不会写库 */
  useEffect(() => {
    if (!active) return;
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify({ history: history.slice(-HISTORY_LIMIT).map((record, index) => index === cursor ? { ...record, checks, locked, directoryIds: directories ? directoryIds ?? undefined : undefined } : record), cursor }));
    } catch {
      /* localStorage 不可用时不影响使用 */
    }
  }, [active, history, cursor, checks, locked, directories, directoryIds]);

  /* 从提示词库载入的一组：转成一条历史记录（草稿只在本机） */
  useEffect(() => {
    if (!seedRecord) return;
    const picks = restoreDirectoryPicks(seedRecord.picks as Record<string, RollRow>, directories);
    const ids = directories ? Object.values(picks).flatMap(row => row.directoryId ? [row.directoryId] : []) : undefined;
    const hasRoles = Object.entries(picks).some(([kind, row]) => (row.scope || META[rollSectionKey(kind)]?.scope) === 'character');
    const hasGlobal = Object.entries(picks).some(([kind, row]) => (row.scope || META[rollSectionKey(kind)]?.scope) === 'global');
    const scope = hasRoles && hasGlobal || !hasRoles && !hasGlobal ? 'all' : hasGlobal ? 'global' : 'character';
    setSourceText(seedRecord.sourceText || '');
    setRange(scope);
    setHistory(previous => {
      const next = [...previous, { seed: seedRecord.seed, seeds: seedRecord.seeds || {}, picks, locked: {}, checks: {}, directoryIds: ids?.length ? ids : undefined, scope: scope as ContentRollScope, at: Date.now() }].slice(-HISTORY_LIMIT);
      setCursor(next.length - 1);
      return next;
    });
    setSaveName(seedRecord.seed);
    setSaveTags((seedRecord.tags || []).join(', '));
    setChecks({});
    setLocked({});
    if (ids?.length) setDirectoryIds(ids); else setDirectoryIds(null);
    notify(t('已把提示词库的这一组载入为当前一组；点「填入实验室」继续确认'));
    onSeedConsumed?.();
  }, [seedRecord, notify, onSeedConsumed]);

  /* 上一组 / 下一组：连参与与固定范围一起恢复，避免用新范围读旧结果 */
  const historyRef = useRef(history);
  useEffect(() => { historyRef.current = history; }, [history]);
  useEffect(() => {
    const record = historyRef.current[cursor];
    if (!record) return;
    if (skipHistoryParticipationOnce.current) {
      skipHistoryParticipationOnce.current = false;
      setLocked(record.locked || {});
      if (directories) setDirectoryIds(record.directoryIds ?? null);
      if (record.scope) setRange(record.scope);
      return;
    }
    setChecks(record.checks || {});
    setLocked(record.locked || {});
    if (directories) setDirectoryIds(record.directoryIds ?? null);
    if (record.scope) setRange(record.scope);
  }, [cursor, directories]);

  /* 实验室入口写入实际参与快照，但不把「人数门禁默认关闭互动」写成显式 false */
  const commit = useCallback((record: RollRecord) => {
    setHistory(previous => {
      const kept = previous.slice(0, cursor + 1);
      const scope: ContentRollScope = entryTarget ? entryTarget.mode === 'global' ? 'all' : 'character' : range;
      let storedChecks = record.checks;
      if (entryTarget) {
        storedChecks = { ...effectiveChecks };
        if (purposeMode) {
          for (const kind of Object.keys(storedChecks)) {
            if (rollSectionKey(kind) === purposeSectionKey('interaction') && checks[kind] === undefined) delete storedChecks[kind];
          }
        }
      }
      const next = [...kept, { ...record, directoryIds: directories ? directoryIds ?? undefined : undefined, scope, checks: storedChecks }].slice(-HISTORY_LIMIT);
      setCursor(next.length - 1);
      return next;
    });
  }, [cursor, range, entryTarget, effectiveChecks, purposeMode, checks, directories, directoryIds]);

  const rollOnce = useCallback(() => {
    setBusy(true);
    try {
      const result = draw({ chains: rollChains, seed: newSeed(), checks: effectiveChecks, locked, ...(purposeMode ? { units, directories, picks: current?.picks } : {}) });
      commit({ seed: result.seed, seeds: result.seeds, picks: result.picks, locked: result.locked, checks: { ...checks }, at: Date.now() });
      const missing = result.notes.filter(note => note.code !== 'pool_empty').length;
      notify(missing ? t('已抽取；有 {0} 条说明需要看一眼', [String(missing)]) : t('已按所选分类抽取'));
    } finally {
      setBusy(false);
    }
  }, [rollChains, checks, effectiveChecks, locked, commit, notify, directories, purposeMode, units, current]);

  /* 「再抽未固定项」：只换没固定的栏，并排除当前条目（候选不足时核会如实保留并说明） */
  const rollAgain = useCallback(() => {
    if (!current) return;
    setBusy(true);
    try {
      const avoid: Record<string, string | undefined> = {};
      for (const kind of purposeMode ? units.map(unit => unit.id) : KINDS) {
        if (locked[kind]) continue;
        avoid[kind] = current.picks[kind]?.id || undefined;
      }
      const result = draw({ chains: rollChains, seed: newSeed(), checks: effectiveChecks, locked, avoid, ...(purposeMode ? { units, directories, picks: current.picks } : {}) });
      commit({ seed: result.seed, seeds: result.seeds, picks: result.picks, locked: result.locked, checks: { ...checks }, at: Date.now() });
      const kept = result.notes.filter(note => note.code === 'avoid_short').length;
      notify(kept ? t('已重抽；{0} 栏只有一条候选，已保留并说明', [String(kept)]) : t('已重新抽取未固定的栏'));
    } finally {
      setBusy(false);
    }
  }, [rollChains, current, checks, effectiveChecks, locked, commit, notify, directories, purposeMode, units]);

  const rerollKind = useCallback((kind: string) => {
    if (!current) return;
    if (directories && !isPurposeSectionKey(rollSectionKey(kind)) && !directories.nodes.some(node => `directory:${node.id}` === rollSectionKey(kind))) {
      notify(t('来源目录已删除，当前内容仍可使用；无法重新抽取'), 'error');
      return;
    }
    const result = rerollOne({ chains: sourceEntries, checks: effectiveChecks, picks: current.picks, locked, ...(purposeMode ? { units, directories } : {}) }, kind, newSeed());
    if (!result.ok) {
      notify(result.message, 'error');
      return;
    }
    const swapped = history.map((record, index) => (index === cursor
      ? { ...record, picks: { ...record.picks, [kind]: result.row as unknown as RollRow }, seeds: { ...record.seeds, [kind]: String(result.seed) } }
      : record));
    setHistory(swapped);
    const note = result.note === 'avoid_short' ? t('（只有这一条可换，已保留）') : '';
    notify(t('已为「{0}」换了一条', [titleFor(kind)]) + note);
  }, [sourceEntries, effectiveChecks, locked, current, history, cursor, notify, directories, purposeMode, units]);

  const toggleCheck = (kind: string) => {
    const next = { ...checks, [kind]: effectiveChecks[kind] === false };
    setChecks(next);
    setHistory(previous => previous.map((record, index) => index === cursor ? { ...record, checks: next } : record));
  };
  const toggleLock = (kind: string) => {
    const id = current?.picks[kind]?.id || '';
    if (!id) {
      notify(t('这一栏还没有内容，先抽一次再固定'), 'error');
      return;
    }
    const next = { ...locked };
    if (next[kind]) delete next[kind];
    else next[kind] = id;
    setLocked(next);
    setHistory(records => records.map((record, index) => index === cursor ? { ...record, locked: next } : record));
  };

  const evidenceText = useMemo(() => {
    if (!current) return '';
    const evidence = evidenceOf({ ...current, chains, ...(purposeMode ? { units, directories } : {}) });
    return JSON.stringify(evidence, null, 2);
  }, [current, chains, purposeMode, directories, units]);

  const copyEvidence = async () => {
    try {
      await navigator.clipboard.writeText(evidenceText);
      notify(t('已复制这一组的证据（算法版本 / 随机码 / 每栏随机流 / 池指纹）'));
    } catch {
      notify(t('复制失败：浏览器拒绝了剪贴板权限'), 'error');
    }
  };

  const applyTarget: ContentRollTarget = entryTarget || (targetId === 'all-enabled'
    ? { mode: 'all-enabled' }
    : targetId && targetId !== 'new' ? { mode: 'existing', id: targetId } : { mode: 'new' });
  /* 参与范围：取消勾选的栏位即使还留着上次抽到的内容，也不进计划、不入库 */
  const activePicks = useMemo(
    () => (current ? pickByParticipation(entryTarget ? current.picks : filterPicksByScope(current.picks, range), effectiveChecks) : {}),
    [current, range, effectiveChecks, entryTarget],
  );
  const plan = current ? planContentRollApply(activePicks, playgroundParams, applyTarget, { seed: current.seed || 'content-roll' }) : null;

  const doApply = async () => {
    if (!current || !onApplyRoll || !plan || !canApply) return;
    setApplying(true);
    try {
      const ok = await onApplyRoll(plan, activePicks);
      if (ok) {
        setConfirming(false);
        notify(t('已填入实验室：角色 {0} 类、全局 {1} 类（可撤销）', [String(plan.roleWrites.length), String(Object.keys(plan.globalSections).length)]));
      }
    } catch (error) {
      notify(t('填入失败：{0}', [String((error as Error)?.message || error)]), 'error');
    } finally {
      setApplying(false);
    }
  };

  useEffect(() => {
    if (!active) return;
    const onAgentContentRoll = (event: Event) => {
      const detail = (event as CustomEvent<{ action?: string; slotId?: string; name?: string; resolve?: (v: unknown) => void }>).detail;
      if (!detail?.resolve) return;
      const action = String(detail.action || 'get_roll_state');
      if (action === 'get_roll_state') {
        detail.resolve({
          active: true,
          seed: current?.seed || '',
          locked,
          picks: Object.fromEntries(Object.entries(current?.picks || {}).map(([k, row]) => [k, { id: row.id, name: row.name, text: row.text, locked: Boolean(locked[k]) }])),
        });
        return;
      }
      if (action === 'draw') {
        rollOnce();
        detail.resolve({ ok: true, action: 'draw' });
        return;
      }
      if (action === 'reroll_slot' && detail.slotId) {
        rerollKind(detail.slotId);
        detail.resolve({ ok: true, action: 'reroll_slot', slotId: detail.slotId });
        return;
      }
      if (action === 'toggle_lock' && detail.slotId) {
        const slotId = detail.slotId;
        const wasLocked = Boolean(locked[slotId]);
        setLocked(prev => {
          const next = { ...prev };
          if (next[slotId]) delete next[slotId];
          else next[slotId] = current?.picks[slotId]?.id || 'locked';
          return next;
        });
        detail.resolve({ ok: true, action: 'toggle_lock', slotId, locked: !wasLocked });
        return;
      }
      if (action === 'apply_to_lab' && current && onApplyRoll && plan) {
        void onApplyRoll(plan, activePicks)
          .then(ok => detail.resolve?.({ ok, action: 'apply_to_lab' }))
          .catch(error => detail.resolve?.({ ok: false, error: error instanceof Error ? error.message : '填入实验室失败' }));
        return;
      }
      if (action === 'save_combination' && onSaveRoll && current) {
        void onSaveRoll(String(detail.name || `内容 Roll ${new Date().toLocaleTimeString()}`), activePicks, current.seed, current.seeds || {})
          .then(id => detail.resolve?.({ ok: true, action: 'save_combination', id }))
          .catch(error => detail.resolve?.({ ok: false, error: error instanceof Error ? error.message : '保存组合失败' }));
        return;
      }
      detail.resolve({ ok: false, error: '当前页面状态不支持该内容 Roll 操作或请先抽取一轮' });
    };
    window.addEventListener('nai-agent-content-roll', onAgentContentRoll);
    return () => window.removeEventListener('nai-agent-content-roll', onAgentContentRoll);
  });

  const doSave = async (copy = false) => {
    if (!current || !onSaveRoll || saving) return;
    const name = saveName.trim();
    if (!name) { notify(t('先给这条记录起个名字'), 'error'); return; }
    setSaving(true);
    try {
      const id = await onSaveRoll(name, activePicks, current.seed, current.seeds, copy, parsePromptLibraryTags(saveTags));
      if (!id) throw new Error(t('保存失败，请稍后重试'));
      setSaveOpen(false);
      notify(t('已保存组合「{0}」', [name]));
    } catch (error) {
      notify(t('保存失败：{0}', [String((error as Error)?.message || error)]), 'error');
    } finally {
      setSaving(false);
    }
  };

  const rows = purposeMode ? [...new Set([...units.map(unit => unit.id), ...Object.keys(current?.picks || {}).filter(kind => entryTarget ? scopeFor(kind) === (entryTarget.mode === 'global' ? 'global' : 'character') : range === 'all' || scopeFor(kind) === range)])].map(kind => ({ kind, meta: { short: titleFor(kind), title: titleFor(kind) }, row: current?.picks[kind] || null })) : KINDS.filter(kind => !entryTarget || scopeChecks[kind] !== false).map(kind => ({ kind, meta: { ...META[kind], short: FRAGMENT_LABELS[kind as PromptFragmentKind], title: FRAGMENT_LABELS[kind as PromptFragmentKind] }, row: current?.picks[kind] || null }));
  const missingTarget = entryTarget?.mode === 'existing' && !(playgroundParams?.characters || []).some(item => String(item.id) === entryTarget.id);
  /* ---------------- 写入风格串 ---------------- */

  const [chainTargetId, setChainTargetId] = useState('new');
  const [chainRoleId, setChainRoleId] = useState('new');
  const [chainScope, setChainScope] = useState<RollToChainScope>('split');
  const [chainPicked, setChainPicked] = useState<Set<string>>(new Set());
  const [chainConfirming, setChainConfirming] = useState(false);
  const [chainName, setChainName] = useState('');
  const [chainBusy, setChainBusy] = useState(false);

  const styleChains = useMemo(() => (Array.isArray(chains) ? chains : []).filter(item => item && item.type === 'style'), [chains]);
  const rollRows = useMemo<RollToChainSourceRow[]>(() => Object.keys(activePicks)
    .map(kind => ({ kind, row: activePicks[kind] as RollRow | undefined }))
    .filter(({ row }) => row && row.filled && String(row.text || '').trim())
    .map(({ kind, row }) => ({ ...row, kind, name: String(row!.name || ''), text: String(row!.text || ''), negative: String(row!.negative || '') })), [activePicks]);
  const selectedChain = useMemo(() => styleChains.find(item => item.id === chainTargetId) || null, [chainTargetId, styleChains]);
  const chainRoles = selectedChain?.params.characters || [];
  const effectiveChainRoleId = chainRoleId === 'new' || chainRoles.some(role => role.id === chainRoleId)
    ? chainRoleId
    : (chainRoles[0]?.id || 'new');
  const chainPlan = useMemo(
    () => planRollToChain(selectedChain, rollRows.filter(row => chainPicked.has(row.kind)), { scope: chainScope, targetRoleId: effectiveChainRoleId }),
    [chainPicked, chainScope, effectiveChainRoleId, rollRows, selectedChain],
  );
  const chainWriteOf = (kind: string) => chainPlan.writes.find(write => write.kind === kind) || null;
  const chainTargetLabel = (kind: string) => (chainScope === 'extra'
    ? t('补充栏')
    : scopeFor(kind) === 'character' ? effectiveChainRoleId === 'new' ? t('新建角色') : t('所选角色') : titleFor(kind));

  const openChainConfirm = () => {
    setChainPicked(new Set(rollRows.map(row => row.kind)));
    setChainName(selectedChain ? '' : t('组合 {0}', [new Date().toLocaleString()]));
    // 已有角色时默认写进角色 1，避免「新建」在空白槽旁再叠一个角色；用户仍可改回新建。
    if (chainRoles[0]?.id && chainRoleId === 'new') setChainRoleId(chainRoles[0].id);
    setChainConfirming(true);
  };

  const doWriteChain = async () => {
    if (!onWriteRollToChain || !chainPicked.size) return;
    setChainBusy(true);
    try {
      const name = chainName.trim() || t('组合 {0}', [new Date().toLocaleString()]);
      await onWriteRollToChain({
        name,
        chain: selectedChain,
        params: chainPlan.params,
        variableValues: chainPlan.variableValues as Record<string, string>,
      });
      setChainConfirming(false);
      const roleWrites = chainPlan.writes.filter(write => write.target === 'character').length;
      const globalWrites = chainPlan.writes.filter(write => write.target !== 'character').length;
      notify(chainScope === 'extra'
        ? t('已写入风格串：所选内容合并进补充栏')
        : t('已写入风格串：角色 {0} 栏、全局 {1} 栏', [String(roleWrites), String(globalWrites)]));
    } catch (error) {
      notify(t('写入失败：{0}', [String((error as Error)?.message || error)]), 'error');
    } finally {
      setChainBusy(false);
    }
  };


  const [editingKind, setEditingKind] = useState<string | null>(null);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const editingRow = rows.find(row => row.kind === editingKind);
  const resultRows = rows.filter(({ kind, row }) => effectiveChecks[kind] !== false && row?.filled && !!(row.text?.trim() || row.negative?.trim()));
  const preview = !missingTarget ? renderApplyPreview?.(activePicks, applyTarget) : null;
  const canApply = !!plan?.written.length && !missingTarget && !busy && !applying && !saving && (!entryTarget || !renderApplyPreview || !!preview);
  const selectedCount = rows.filter(({ kind }) => effectiveChecks[kind] !== false).length;
  const lockedCount = rows.filter(({ kind }) => effectiveChecks[kind] !== false && !!locked[kind]).length;
  const hasCandidates = rows.some(({ kind }) => poolFor(kind).some(chain => chain.basePrompt?.trim()));
  const canDraw = rows.some(({ kind }) => effectiveChecks[kind] !== false && !locked[kind] && poolFor(kind).some(chain => chain.basePrompt?.trim()));
  const renderEditor = ({ kind, meta, row }: typeof rows[number]) => {
    const isLocked = !!locked[kind], pool = poolFor(kind);
    return <div data-content-roll-editor={kind}>
      <select aria-label={t('选择{0}片段', [t(meta.short)])} value={row?.id && chains.some(item => item.id === row.id) ? row.id : ''} disabled={applying || isLocked} onChange={event => { const entry = chains.find(item => item.id === event.target.value); if (entry) editRow(kind, entry.basePrompt, entry.negativePrompt, entry); }} className="mt-2 h-10 w-full rounded-lg border border-gray-200 bg-transparent px-2 text-sm dark:border-gray-700">
        <option value="">{t('手写或选择片段')}</option>{pool.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <textarea aria-label={t('{0}内容', [t(meta.short)])} value={row?.text || ''} disabled={applying || isLocked} onChange={event => editRow(kind, event.target.value)} className="mt-2 min-h-32 w-full resize-y rounded-lg border border-gray-200 bg-transparent p-2 font-mono text-xs dark:border-gray-700" />
      <details className="mt-1 text-xs text-gray-500"><summary>{t('分类负面')}</summary><textarea aria-label={t('{0}负面', [t(meta.short)])} value={row?.negative || ''} disabled={applying || isLocked} onChange={event => editRow(kind, row?.text || '', event.target.value)} className="mt-1 w-full rounded border border-gray-200 bg-transparent p-2 dark:border-gray-700" /></details>
    </div>;
  };
  const renderRow = ({ kind, meta, row }: typeof rows[number]) => {
    const checked = effectiveChecks[kind] !== false, filled = !!row?.filled && !!(row.text?.trim() || row.negative?.trim());
    const pool = poolFor(kind), count = countsPending && !pool.length ? '—' : pool.length;
    const constraint = row?.constraints?.notes || row?.constraintNotes;
    const interactionGateHint = rollSectionKey(kind) === purposeSectionKey('interaction') && labCharacterCount !== null && labCharacterCount < 2 && !checked;
    const statusLabel = filled ? row?.name || t('手写片段') : countsPending && !pool.length ? t(chainsError ? '读取失败' : '加载中…') : pool.length ? t('等待抽取') : t('暂无可抽取片段');
    const detail = filled ? (row?.text || row?.negative || '') : '';
    const emptyHint = !filled ? t('可手写或选择片段') : '';
    return <article key={kind} data-content-roll-row={kind} data-content-roll-on={checked} data-filled={filled} data-locked={!!locked[kind]} className="content-roll-row border-b border-gray-200/80 dark:border-gray-800/80">
      <label className="content-roll-purpose mobile-touch flex min-w-0 items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={checked} disabled={scopeChecks[kind] === false || applying || saving} onChange={() => { toggleCheck(kind); setConfirming(false); }} aria-label={t('参与「{0}」的抽取', [t(meta.title)])} className="h-4 w-4 shrink-0 accent-indigo-500" /><span className="truncate" title={t(meta.title)}>{t(meta.title)}</span>
      </label>
      <span className="content-roll-count text-xs tabular-nums text-gray-400 dark:text-gray-500" title={t('共 {0} 条', [count])}>{count}</span>
      <div className="content-roll-result min-w-0">
        <p className="content-roll-result-line truncate text-sm" title={filled ? [row?.name || t('手写片段'), detail].filter(Boolean).join(' · ') : [statusLabel, emptyHint].filter(Boolean).join(' · ')}>
          <span className={filled ? 'font-medium text-gray-900 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400'} data-content-roll-name={filled ? kind : undefined}>{statusLabel}</span>
          {detail ? <span className="content-roll-result-tags font-mono text-xs text-gray-500 dark:text-gray-400"> · {detail}</span> : null}
          {constraint && <span data-content-roll-constraint={kind} className="ml-1 inline-flex align-middle"><InfoPopover label="说明" content={constraint} /></span>}
        </p>
        {interactionGateHint && <p data-content-roll-interaction-gate className="mt-0.5 text-xs leading-5 text-amber-700 dark:text-amber-300">{t('需 ≥2 名角色')}</p>}
      </div>
      <div className="content-roll-row-actions flex items-center justify-end gap-0.5">
        <IconButton label={locked[kind] ? '已固定' : '固定'} title={t(locked[kind] ? '解除固定' : '固定这一条')} aria-pressed={!!locked[kind]} disabled={!filled || !checked || applying || saving} onClick={() => toggleLock(kind)} className={locked[kind] ? 'text-indigo-600 dark:text-indigo-300' : ''}>{locked[kind] ? <Lock /> : <LockOpen />}<span className="sr-only">{t(locked[kind] ? '已固定' : '固定')}</span></IconButton>
        <IconButton label="换一个" disabled={!current || !checked || !!locked[kind] || applying || saving || !pool.some(chain => chain.basePrompt?.trim())} onClick={() => { rerollKind(kind); setConfirming(false); }}><RefreshCw /><span className="sr-only">{t('换一个')}</span></IconButton>
        <IconButton label={t('编辑{0}', [t(meta.title)])} disabled={applying || saving} onClick={event => { event.currentTarget.focus(); setEditingKind(kind); }}><Pencil /></IconButton>
      </div>
    </article>;
  };

  /* 有过抽取就保留预览（取消参与后仍可见当前组合／填入对照）；未抽过才显示一行引导。 */
  const previewReady = !!current || resultRows.length > 0;
  const toolbar = <>
    <ToolbarButton tone="primary" className="content-roll-draw" onClick={() => { setConfirming(false); (current ? rollAgain : rollOnce)(); }} disabled={busy || applying || saving || !canDraw}><Dice5 /><span>{t(current ? '再抽未固定项' : '抽一次')}</span></ToolbarButton>
    {directories && <PromptLibraryDirectoryPicker popover state={directories} selectedIds={selectedDirectoryIds} allSelected={directoryIds === null} onAllChange={all => { if (all) { setDirectoryIds(null); setHistory(previous => previous.map((record, index) => index === cursor ? { ...record, directoryIds: undefined } : record)); setConfirming(false); } }} onChange={ids => { setDirectoryIds(ids); setHistory(previous => previous.map((record, index) => index === cursor ? { ...record, directoryIds: ids } : record)); setConfirming(false); }} disabled={applying || saving} includeAll />}
    {!entryTarget && <ToolbarSelect label="选择抽取范围" value={range} disabled={applying || saving} containerClassName="content-roll-scope min-w-0" onChange={event => {
      const nextRange = event.target.value as ContentRollScope;
      setRange(nextRange); setConfirming(false);
      try { window.localStorage.setItem('nai-content-roll-range', nextRange); } catch { /* 存储不可用时仍可抽取。 */ }
    }}><option value="character">{t('仅角色')}</option><option value="global">{t(directories ? '仅全局' : '仅场景与镜头')}</option><option value="all">{t(directories ? '全部内容' : '角色＋场景')}</option></ToolbarSelect>}
    <div className="content-roll-history ml-auto flex shrink-0 items-center gap-0.5">
      <IconButton label="上一组" disabled={cursor <= 0 || applying || saving} onClick={() => { setCursor(index => Math.max(0, index - 1)); setConfirming(false); }}><ChevronLeft /></IconButton>
      <span aria-label={t('抽取记录')} className="min-w-8 px-0.5 text-center text-xs tabular-nums text-gray-500 dark:text-gray-400">{history.length ? `${cursor + 1}/${history.length}` : '—'}</span>
      <IconButton label="下一组" disabled={cursor >= history.length - 1 || applying || saving} onClick={() => { setCursor(index => Math.min(history.length - 1, index + 1)); setConfirming(false); }}><ChevronRight /></IconButton>
    </div>
  </>;

  return <div className={`content-roll-workspace flex min-h-0 flex-1 flex-col overflow-hidden ${embedded ? '' : 'workspace-canvas bg-gray-50 dark:bg-gray-950'}`}>
    {embedded ? toolbarSlot ? createPortal(toolbar, toolbarSlot) : <div className="content-roll-dialog-tools">{toolbar}</div> : <WorkspaceChrome><WorkspaceToolbar className="content-roll-dialog-tools">{toolbar}</WorkspaceToolbar></WorkspaceChrome>}
    <div className="workspace-scroll-viewport content-roll-scroll min-h-0 flex-1 overflow-y-auto">
      {sourceText && <details className="border-b border-gray-200 p-4 text-sm dark:border-gray-800"><summary>{t('来源原文')}</summary><pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-xs">{sourceText}</pre></details>}
      <div data-content-roll-layout="vertical">
        <section data-content-roll-choices="true" data-content-roll-results="true">
          {!entryTarget && <div className="content-roll-columns text-xs text-gray-400 dark:text-gray-500" aria-hidden="true"><span>{t('参与用途')}</span><span>{t('可抽取')}</span><span>{t('本次结果')}</span></div>}
          {purposeMode ? <>{PROMPT_PURPOSE_GROUPS.map(group => {
            const grouped = group.purposes.flatMap(id => rows.filter(row => rollSectionKey(row.kind) === purposeSectionKey(id)));
            const purposes = [...new Set(grouped.map(row => rollSectionKey(row.kind)))];
            const label = allowedPurposes === undefined ? group.label : purposes.length === 1 ? grouped[0].meta.title : group.label;
            return grouped.length > 0 && <div key={group.id} data-prompt-purpose-group={group.id}><p className={entryTarget ? 'sr-only' : 'content-roll-group text-xs font-medium text-gray-400 dark:text-gray-500'}>{t(label)}</p>{grouped.map(renderRow)}</div>;
          })}{rows.some(row => !isActivePurpose(rollSectionKey(row.kind))) && <div data-prompt-purpose-group="legacy">{rows.filter(row => !isActivePurpose(rollSectionKey(row.kind))).map(renderRow)}</div>}</> : rows.map(renderRow)}
        </section>
        <div className="content-roll-status flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-400 dark:text-gray-500">
          <span className="content-roll-participation tabular-nums">{t('参与 {0} / {1} 项', [selectedCount, rows.length])}{lockedCount ? ` · ${t('已固定 {0} 项', [lockedCount])}` : ''}</span>
          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1" role={chainsError && !chainsLoading ? 'alert' : chainsLoading ? undefined : 'status'}>
            {countsPending ? <>{chainsLoading ? <InlineSpinner label={t('加载中…')} /> : <span>{t(chainsError || '读取失败')}</span>}{chainsError && !chainsLoading && onRetryChains && <button type="button" className="mobile-touch px-2 text-indigo-600 dark:text-indigo-300" onClick={onRetryChains}>{t('重试')}</button>}</>
              : !hasCandidates ? <span>{t('当前范围暂无可抽取片段')}</span> : !selectedCount ? <span>{t('请选择参与抽取的用途')}</span> : null}
            {directories && !countsPending && excludedCount > 0 && <ToolbarPopover label={t('{0} 条未参与随机', [excludedCount])} title={t('查看原因')} icon={<Info />} width={360} zIndex={2100} className="content-roll-exclusions">
              <div data-content-roll-exclusions><p className="text-sm">{t('仅单用途片段参与')}</p><p className="mt-2 text-xs">{([
                ['unmarked', '未标注'], ['mixed', '多用途混合'], ['negative_only', '负面专用'], ['empty_prompt', '空正文'], ['non_fragment', '非片段'],
              ] as const).filter(([reason]) => excludedCandidates[reason]).map(([reason, label]) => t('{0} {1} 条', [t(label), excludedCandidates[reason]!])).join(' · ')}</p></div>
            </ToolbarPopover>}
            {current && <ToolbarPopover label="抽取记录" title={t('抽取记录')} icon={<Copy />} width={480} zIndex={2100} className="content-roll-exclusions">
              <p className="break-all text-xs text-gray-500">{t('组合复现码 {0}', [current?.seed || '—'])}</p>
              <ToolbarButton className="mt-3" onClick={() => void copyEvidence()}><Copy />{t('复制组合数据')}</ToolbarButton>
              <pre data-content-roll-evidence="true" className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-all font-mono text-xs text-gray-500">{evidenceText}</pre>
            </ToolbarPopover>}
          </div>
        </div>
        <section className="content-roll-preview border-t border-gray-200 dark:border-gray-800" data-content-roll-apply="true" data-empty={!previewReady || undefined}>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-medium text-gray-700 dark:text-gray-200">{t(entryTarget ? '填入预览' : '当前组合')}</h3>
            {previewReady && <button type="button" className="mobile-touch shrink-0 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" onClick={() => setPreviewExpanded(value => !value)} aria-expanded={previewExpanded}>{t(previewExpanded ? '收起全文' : '展开全文')}</button>}
          </div>
          {!previewReady ? <p className="content-roll-preview-empty mt-1.5 text-sm text-gray-500 dark:text-gray-400" data-content-roll-apply-preview="true">{t(missingTarget ? '目标角色已不存在，请重新打开随机搭配' : '暂无抽取结果')}</p> : <>
            {!entryTarget && !onUseCombination && range !== 'global' && <ToolbarSelect label="选择写入的目标角色" value={targetId} containerClassName="mt-2 w-full" disabled={applying} onChange={event => { targetTouched.current = true; setTargetId(event.target.value); setConfirming(false); }}>
              {playgroundRoles.length > 0 && <option value="all-enabled">{t('所有启用角色')}</option>}<option value="new">{t('新建角色')}</option>{playgroundRoles.map(role => <option key={role.id} value={role.id}>{role.label}</option>)}
            </ToolbarSelect>}
            <div className="content-roll-preview-text mt-2 space-y-2" data-expanded={previewExpanded} data-content-roll-apply-preview="true">
              {renderApplyPreview ? preview : !entryTarget && !confirming ? <>{(['global', 'character'] as const).filter(scope => range === 'all' || range === scope).map(scope => <div key={scope}><span className="text-xs text-gray-500">{t(scope === 'global' ? '全局提示词' : '角色提示词')}</span><p className="mt-1 whitespace-pre-wrap break-words font-mono text-sm">{resultRows.filter(({ kind }) => scopeFor(kind) === scope).map(({ row }) => row?.text).filter(Boolean).join(', ') || t('空白')}</p><span className="text-xs text-gray-500">{t(scope === 'global' ? '全局负面提示词' : '角色负面提示词')}</span><p className="mt-1 whitespace-pre-wrap break-words font-mono text-sm">{resultRows.filter(({ kind }) => scopeFor(kind) === scope).map(({ row }) => row?.negative).filter(Boolean).join(', ') || t('空白')}</p></div>)}</> : plan?.rows.filter(item => item.action === 'replace').map(item => <div key={item.itemId || item.kind} data-content-roll-apply-row={item.kind} data-content-roll-apply-item={item.itemId || item.kind} data-content-roll-apply-scope={item.targetScope} data-content-roll-apply-action={item.action}>
                <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">{t(item.title)}</span><p className="mt-1 break-words font-mono text-sm">{plan.target.mode === 'all-enabled' && item.targetScope === 'character' ? t('所有启用角色') : item.current || t('空白')} → {item.next || t('空白')}</p>{item.note && <span className="text-xs text-amber-600">{item.note}</span>}
              </div>)}
            </div>
            {!entryTarget && confirming && <div className="mt-3 flex gap-2"><ToolbarButton tone="primary" disabled={!canApply} onClick={() => void doApply()}>{t(applying ? '写入中…' : '确认填入')}</ToolbarButton><ToolbarButton disabled={applying} onClick={() => setConfirming(false)}>{t('取消')}</ToolbarButton></div>}
          </>}
        </section>
        {current && onWriteRollToChain ? (
          <section className="content-roll-chain border-t border-gray-200 px-5 py-3 dark:border-gray-800" data-content-roll-chain="true">
            {!chainConfirming ? (
              <button type="button" onClick={openChainConfirm} disabled={!rollRows.length}
                className="mobile-touch text-xs text-gray-500 underline-offset-2 hover:text-gray-700 hover:underline disabled:opacity-40 dark:hover:text-gray-300">
                {t('写入风格串…')}
              </button>
            ) : (
              <div className="space-y-2" data-content-roll-chain-preview="true">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">{t('写入风格串')}</span>
                  <label className="flex items-center gap-1 text-xs text-gray-500">
                    {t('目标')}
                    <select value={chainTargetId} onChange={event => {
                      const nextId = event.target.value;
                      setChainTargetId(nextId);
                      const nextRoles = styleChains.find(item => item.id === nextId)?.params.characters || [];
                      setChainRoleId(nextRoles[0]?.id || 'new');
                    }}
                      aria-label={t('选择写入的风格串')}
                      className="rounded-lg border border-gray-200 bg-transparent px-2 py-1 text-xs dark:border-gray-700">
                      <option value="new">{t('新建风格串')}</option>
                      {styleChains.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                  <label className="flex items-center gap-1 text-xs text-gray-500">
                    {t('写入范围')}
                    <select value={chainScope} onChange={event => setChainScope(event.target.value as RollToChainScope)}
                      aria-label={t('选择写入范围')}
                      className="rounded-lg border border-gray-200 bg-transparent px-2 py-1 text-xs dark:border-gray-700">
                      <option value="split">{t('按栏写入')}</option>
                      <option value="extra">{t('合并成一段写进补充')}</option>
                    </select>
                  </label>
                </div>
                {chainScope === 'split' && <select aria-label={t('风格串目标角色')} value={effectiveChainRoleId} onChange={event => setChainRoleId(event.target.value)} className="w-full rounded-lg border border-gray-200 bg-transparent p-2 text-sm dark:border-gray-700"><option value="new">{t('新建角色')}</option>{chainRoles.map((role, index) => <option key={role.id} value={role.id}>{t('角色 {0}', [index + 1])}</option>)}</select>}
                {!selectedChain ? (
                  <input value={chainName} onChange={event => setChainName(event.target.value)} maxLength={120}
                    aria-label={t('风格串名称')} placeholder={t('风格串名称（留空则自动命名）')}
                    className="h-8 w-full rounded-lg border border-gray-200 px-2 text-xs dark:border-gray-700 dark:bg-transparent dark:text-gray-100" />
                ) : null}
                {rollRows.map(row => {
                  const write = chainWriteOf(row.kind);
                  return (
                    <label key={row.kind} className="flex items-start gap-2 rounded-lg border border-gray-200 px-2 py-1 text-xs dark:border-gray-700" data-content-roll-chain-row={row.kind}>
                      <input type="checkbox" checked={chainPicked.has(row.kind)} disabled={chainBusy}
                        onChange={() => setChainPicked(previous => {
                          const next = new Set(previous);
                          if (next.has(row.kind)) next.delete(row.kind); else next.add(row.kind);
                          return next;
                        })}
                        className="mt-0.5" aria-label={t('写入「{0}」', [titleFor(row.kind)])} />
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold text-gray-700 dark:text-gray-200">{titleFor(row.kind)} → {chainTargetLabel(row.kind)}</span>
                        {write && write.previous ? <span className="ml-1 break-all font-mono text-gray-400 line-through">{shortText(write.previous, 40)}</span> : null}
                        <span className="ml-1 break-all font-mono text-gray-500 dark:text-gray-400">{shortText(row.text, 60)}</span>
                      </span>
                    </label>
                  );
                })}
                {chainPlan.skipped.length ? (
                  <p className="text-xs text-amber-600 dark:text-amber-400">{t('这些分类没有对应的栏位，已跳过：{0}', [chainPlan.skipped.join('、')])}</p>
                ) : null}
                <div className="flex items-center gap-2 pt-1">
                  <ToolbarButton tone="primary" onClick={() => void doWriteChain()} disabled={chainBusy || !chainPicked.size}>
                    {chainBusy ? t('写入中…') : selectedChain ? t('写入这条风格串') : t('新建并写入')}
                  </ToolbarButton>
                  <ToolbarButton onClick={() => setChainConfirming(false)} disabled={chainBusy}>{t('取消')}</ToolbarButton>
                </div>
              </div>
            )}
          </section>
        ) : null}
      </div>
    </div>
    <footer className="content-roll-footer shrink-0 border-t border-gray-200 dark:border-gray-800">
      <div className="flex items-center gap-2">
        <IconButton className="content-roll-undo" label={t('撤销上次填入')} disabled={!canUndo || applying || saving} onClick={() => void onUndoApply?.()} data-content-roll-undo="true"><RotateCcw /></IconButton>
        <div className="ml-auto flex min-w-0 items-center gap-2">
          {onSaveRoll && <ToolbarButton disabled={saving || applying || !resultRows.length} onClick={event => { event.currentTarget.focus(); setSaveName(saveName || t('组合 {0}', [new Date().toLocaleString()])); setSaveOpen(true); }}>{t('保存组合')}</ToolbarButton>}
          <ToolbarButton tone="primary" className="content-roll-apply-button" disabled={(!onApplyRoll && !onUseCombination) || !canApply} onClick={() => onUseCombination ? onUseCombination(activePicks) : entryTarget ? void doApply() : setConfirming(true)}>{t(applying ? '写入中…' : entryTarget ? entryTarget.mode === 'global' ? '填入全局' : '填入角色 {0}' : onUseCombination ? '送到实验室' : '使用', entryTarget?.mode === 'existing' ? [String((playgroundParams?.characters || []).findIndex(item => item.id === entryTarget.id) + 1)] : [])}<ArrowRight /></ToolbarButton>
        </div>
      </div>
      {notice ? <p role="status" className="content-roll-notice text-xs text-gray-500 dark:text-gray-400">{notice}</p> : null}
    </footer>
    {active && editingRow && <LibraryDialog title={t('编辑{0}', [t(editingRow.meta.title)])} busy={applying || saving} onClose={() => setEditingKind(null)}>
      {renderEditor(editingRow)}<div className="flex justify-end"><ToolbarButton onClick={() => setEditingKind(null)}>{t('完成')}</ToolbarButton></div>
    </LibraryDialog>}
    {active && saveOpen && <LibraryDialog title={t(editing ? '保存修改' : '保存组合')} busy={saving} onClose={() => setSaveOpen(false)}>
            <div className="mt-3 space-y-2" data-content-roll-save="true">
              <input autoFocus value={saveName} maxLength={80} disabled={saving} aria-label={t('给这条记录起名')}
                onChange={event => setSaveName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void doSave(); else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setSaveOpen(false); } }}
                className="h-10 w-full rounded-xl border border-gray-200 bg-transparent px-3 text-sm dark:border-gray-700 dark:text-gray-100" />
              <label className="block text-sm">{t('自定义标签')}<CollectionTagInput inlineSuggestions aria-label={t('组合标签')} value={saveTags} suggestions={tagSuggestions} suggestionLabel={name => promptLibraryCategoryLabel(categoryTree, name)} onChange={event => setSaveTags(event.target.value)} onPick={setSaveTags} disabled={saving} placeholder={t('用逗号分隔')} className="h-10 w-full rounded-xl border border-gray-200 bg-transparent px-3 text-sm dark:border-gray-700" /></label>
              <div className="flex gap-2"><ToolbarButton tone="save" disabled={saving} onClick={() => void doSave()}>{t(saving ? '保存中…' : editing ? '保存修改' : '保存')}</ToolbarButton>{editing && <ToolbarButton tone="save" disabled={saving} onClick={() => void doSave(true)}>{t('另存为新组合')}</ToolbarButton>}<ToolbarButton disabled={saving} onClick={() => setSaveOpen(false)}>{t('取消')}</ToolbarButton></div>
            </div>
    </LibraryDialog>}
  </div>;
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, Dices, Folder, ImagePlus, Layers, Pencil, Plus, Search, Sparkles, Trash2, WandSparkles, X } from 'lucide-react';
import type { PromptChain } from '../types';
import { getCustomChainTags } from '../services/chainTags';
import { contentRead } from '../services/contentRoll';
import { t, useLanguage } from '../services/i18n';
import type { PromptLibraryCategoryTreeState } from '../services/promptLibraryCategoryTree';
import { getPromptLibraryDirectoryPath, getPromptLibraryEntryDirectoryIds, inferPurposesFromDirectoryIds, type PromptLibraryTreeState } from '../services/promptLibraryDirectories';
import {
  buildCombinationPartFromFragment,
  createAssembledCombinationData,
  createRawCombinationData,
  getPromptCombinationInfo,
  librarySectionOf,
  type PromptCombinationPartInput,
} from '../services/promptLibraryEntries';
import { getEntryPurposes, PROMPT_PURPOSE_IDS, promptPurposeLabel, readPromptPurposes, type PromptPurposeId } from '../services/promptPurposes.mjs';
import { DirectoryTreeChecklist } from './DirectoryTreeChecklist';
import { IconButton, ToolbarButton } from './DesignSystem';
import { PromptLibraryDirectoryPicker } from './PromptLibraryDirectoryPicker';
import { PromptPurposePicker } from './PromptPurposePicker';
import { TagAutocompleteTextarea } from './TagAutocompleteTextarea';
import { TOOLBAR_FIELD_CLASS } from './ToolbarPopover';
import { isTopmostModal, useModalA11y } from './useModalA11y';
import { useMobileHistoryLayer } from './MobileUI';

const PURPOSE_DOT_CLASS: Record<PromptPurposeId, string> = {
  appearance: 'bg-sky-500',
  clothing: 'bg-violet-500',
  pose: 'bg-emerald-500',
  interaction: 'bg-pink-500',
  place: 'bg-teal-500',
  atmosphere: 'bg-amber-500',
  camera: 'bg-indigo-500',
};

const PURPOSE_SHORT_LABEL: Record<PromptPurposeId, string> = {
  appearance: '外貌',
  clothing: '服饰',
  pose: '动作',
  interaction: '互动',
  place: '场景',
  atmosphere: '光影',
  camera: '镜头',
};

const DEFAULT_RANDOM_PURPOSES: PromptPurposeId[] = [
  'appearance',
  'clothing',
  'pose',
  'place',
  'atmosphere',
  'camera',
];

const pickRandomFragment = (pool: PromptChain[], excludeIds: Set<string>): PromptChain | null => {
  if (!pool.length) return null;
  const fresh = pool.filter(item => !excludeIds.has(item.id));
  const candidates = fresh.length ? fresh : pool;
  return candidates[Math.floor(Math.random() * candidates.length)] || null;
};

interface DraftPart extends PromptCombinationPartInput {
  draftId: string;
}

export interface PromptCombinationComposerDialogProps {
  open: boolean;
  initialChain?: PromptChain | null;
  initialEntity?: 'fragment' | 'combination';
  initialMode?: 'assembled' | 'raw';
  initialTags?: string[];
  initialDirectoryIds?: string[];
  fragments: PromptChain[];
  directories?: PromptLibraryTreeState;
  categoryTree?: PromptLibraryCategoryTreeState;
  categoryNames?: string[];
  categoryLabel?: (name: string) => string;
  tagAssistEnabled?: boolean;
  onOpenAiGenerate?: (target: 'fragment' | 'combination') => void;
  onOpenAiExtract?: () => void;
  onReverseTag?: () => void;
  appendRawText?: { text: string; token: number } | null;
  onSaveFragment?: (text: string, name: string, directoryIds: string[], purposes: PromptPurposeId[], negativePrompt?: string) => Promise<string | void>;
  onSave: (data: Partial<PromptChain>, editingId?: string) => Promise<string | void>;
  onSaved?: (id?: string) => void;
  onClose: () => void;
}

const EMPTY_STRING_LIST: string[] = [];

const nextDraftId = (() => {
  let seq = 0;
  return () => {
    seq += 1;
    return `part-${seq}-${Date.now()}`;
  };
})();

/** 统一新建 / 编辑弹窗：新建时支持顶部切「片段 / 组合」（片段用 TagAutocompleteTextarea，组合支持片段拼装与整段提示词）；编辑时直接进入编辑组合。 */
export function PromptCombinationComposerDialog({
  open,
  initialChain = null,
  initialEntity = 'combination',
  initialMode = 'raw',
  initialTags = EMPTY_STRING_LIST,
  initialDirectoryIds = EMPTY_STRING_LIST,
  fragments,
  directories,
  categoryTree,
  categoryNames = EMPTY_STRING_LIST,
  categoryLabel,
  tagAssistEnabled = false,
  onOpenAiGenerate,
  onOpenAiExtract,
  onReverseTag,
  appendRawText,
  onSaveFragment,
  onSave,
  onSaved,
  onClose,
}: PromptCombinationComposerDialogProps) {
  useLanguage();
  const dialogRef = useModalA11y<HTMLDivElement>(open);
  const editingId = initialChain?.id;
  const allowFragmentTab = Boolean(!editingId && onSaveFragment);
  const [entity, setEntity] = useState<'fragment' | 'combination'>(editingId ? 'combination' : (allowFragmentTab ? initialEntity : 'combination'));
  const [mode, setMode] = useState<'assembled' | 'raw'>(initialMode);
  const [name, setName] = useState('');
  // 片段新建态草稿
  const [fragmentText, setFragmentText] = useState('');
  const [fragmentDirIds, setFragmentDirIds] = useState<string[]>(initialDirectoryIds);
  const [fragmentPurposes, setFragmentPurposes] = useState<PromptPurposeId[]>([]);
  // 组合态草稿
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [parts, setParts] = useState<DraftPart[]>([]);
  const [editingPartId, setEditingPartId] = useState<string | null>(null);
  const [rawText, setRawText] = useState('');
  const [rawNegative, setRawNegative] = useState('');
  const [showRawNegative, setShowRawNegative] = useState(false);

  // 左侧片段挑选筛选
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [pickerOpen, setPickerOpen] = useState(true);
  // 随机组合点亮范围（按 7 类用途）
  const [randomPurposes, setRandomPurposes] = useState<PromptPurposeId[]>(DEFAULT_RANDOM_PURPOSES);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pendingRef = useRef(false);
  const lastAppendTokenRef = useRef<number | null>(null);
  const fragmentClearSlotRef = useRef<HTMLSpanElement>(null);
  const comboClearSlotRef = useRef<HTMLSpanElement>(null);
  const negativeClearSlotRef = useRef<HTMLDivElement>(null);

  const requestClose = () => {
    if (pendingRef.current) return false;
    onClose();
    return true;
  };
  useMobileHistoryLayer(open, requestClose, 'prompt-combination-composer');

  // 每次打开时根据 initialChain 初始化草稿
  useEffect(() => {
    if (!open) return;
    setError('');
    setSearch('');
    setFolderFilter('all');
    setEditingPartId(null);
    if (initialChain) {
      const snapshot = (initialChain.params as unknown as Record<string, unknown> | undefined)?._rollContentSnapshot;
      const read = snapshot ? contentRead(snapshot) : null;
      const info = getPromptCombinationInfo(initialChain, read, directories);
      const nextMode: 'assembled' | 'raw' = info.mode === 'raw' ? 'raw' : 'assembled';
      setEntity('combination');
      setMode(nextMode);
      setName(initialChain.name || '');
      setSelectedTags(getCustomChainTags(initialChain.tags));
      if (nextMode === 'raw') {
        setRawText(info.fullPrompt);
        setRawNegative(info.fullNegative);
        setShowRawNegative(Boolean(info.fullNegative));
        setParts([]);
      } else {
        setParts(info.parts.map(part => ({
          draftId: nextDraftId(),
          entryId: part.entryId,
          entryName: part.entryName,
          purposeId: part.purposeId,
          directoryId: part.directoryId,
          directoryName: part.label,
          directoryPath: part.directoryPath,
          scope: part.scope,
          unitId: part.unitId,
          text: part.text,
          negative: part.negative,
          constraintNotes: part.constraintNotes,
        })));
        setPickerOpen(info.parts.length === 0);
        setRawText(info.fullPrompt);
        setRawNegative(info.fullNegative);
        setShowRawNegative(Boolean(info.fullNegative));
      }
      return;
    }
    setEntity(allowFragmentTab ? initialEntity : 'combination');
    setMode(initialMode);
    setPickerOpen(true);
    setName('');
    setFragmentText('');
    setFragmentDirIds(initialDirectoryIds.filter(Boolean));
    setFragmentPurposes([]);
    setSelectedTags(initialTags.filter(Boolean));
    setParts([]);
    setRawText('');
    setRawNegative('');
    setShowRawNegative(false);
  }, [open, initialChain, allowFragmentTab, initialEntity, initialMode, initialTags, initialDirectoryIds, directories]);

  useEffect(() => {
    if (!appendRawText || !appendRawText.text.trim() || lastAppendTokenRef.current === appendRawText.token) return;
    lastAppendTokenRef.current = appendRawText.token;
    if (entity === 'fragment') {
      setFragmentText(previous => {
        const trimmed = previous.trim();
        return trimmed ? `${trimmed}, ${appendRawText.text.trim()}` : appendRawText.text.trim();
      });
    } else {
      setRawText(previous => {
        const trimmed = previous.trim();
        return trimmed ? `${trimmed}, ${appendRawText.text.trim()}` : appendRawText.text.trim();
      });
      setMode('raw');
    }
    setError('');
  }, [appendRawText, entity]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && isTopmostModal(dialogRef.current)) {
        event.preventDefault();
        requestClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, dialogRef]);

  const selectableCategoryNodes = useMemo(
    () => categoryTree?.nodes || [],
    [categoryTree],
  );
  const folderOptions = useMemo(() => {
    const names = new Set<string>([...categoryNames, ...selectedTags]);
    for (const node of selectableCategoryNodes) names.add(node.id);
    return [...names].filter(Boolean);
  }, [categoryNames, selectableCategoryNodes, selectedTags]);
  const comboFolderSummary = useMemo(() => {
    const labels = selectedTags
      .filter(Boolean)
      .map(tag => (categoryLabel ? categoryLabel(tag) : tag));
    return labels.join('、') || t('未归类');
  }, [selectedTags, categoryLabel]);

  const fragmentItems = useMemo(
    () => fragments.filter(item => librarySectionOf(item) === 'items'),
    [fragments],
  );

  const purposePools = useMemo(() => {
    const pools = Object.fromEntries(
      PROMPT_PURPOSE_IDS.map(id => [id, [] as PromptChain[]]),
    ) as Record<PromptPurposeId, PromptChain[]>;
    for (const item of fragmentItems) {
      const polarity = (item.params as unknown as Record<string, unknown> | undefined)?._promptLibraryPolarity;
      if (polarity === 'negative' || !(item.basePrompt || '').trim()) continue;
      const purposes = getEntryPurposes(item, directories);
      for (const purposeId of purposes) {
        if (pools[purposeId]) pools[purposeId].push(item);
      }
    }
    return pools;
  }, [fragmentItems, directories]);

  const activeRandomPurposes = useMemo(
    () => PROMPT_PURPOSE_IDS.filter(id => randomPurposes.includes(id) && purposePools[id].length > 0),
    [randomPurposes, purposePools],
  );

  const toggleRandomPurpose = (purposeId: PromptPurposeId) => {
    if (!purposePools[purposeId].length) return;
    setRandomPurposes(current => (
      current.includes(purposeId)
        ? current.filter(id => id !== purposeId)
        : PROMPT_PURPOSE_IDS.filter(id => id === purposeId || current.includes(id))
    ));
    setError('');
  };

  const rollRandomCombination = () => {
    if (!activeRandomPurposes.length) {
      setError(t('请至少点亮一个有可用片段的用途'));
      return;
    }
    const previousIds = new Set(parts.map(part => part.entryId).filter((id): id is string => Boolean(id)));
    const usedIds = new Set<string>();
    const nextParts: DraftPart[] = [];
    for (const purposeId of activeRandomPurposes) {
      const pool = purposePools[purposeId];
      // 优先避开本轮已选与上一轮刚抽到的片段，连点抽一次更有新鲜感
      const exclude = new Set<string>([...usedIds, ...previousIds]);
      let picked = pickRandomFragment(pool, exclude);
      if (!picked || usedIds.has(picked.id)) {
        picked = pickRandomFragment(pool, usedIds);
      }
      if (!picked) continue;
      usedIds.add(picked.id);
      const built = buildCombinationPartFromFragment(picked, directories);
      if (!built.text.trim()) continue;
      nextParts.push({
        ...built,
        purposeId,
        draftId: nextDraftId(),
      });
    }
    if (!nextParts.length) {
      setError(t('暂无可用片段'));
      return;
    }
    setParts(nextParts);
    setMode('assembled');
    setPickerOpen(false);
    setEditingPartId(null);
    setError('');
  };

  const rerollSinglePart = (draftId: string, purposeId: PromptPurposeId) => {
    const pool = purposePools[purposeId];
    if (pool.length < 2) return;
    const exclude = new Set(parts.map(part => part.entryId).filter((id): id is string => Boolean(id)));
    const picked = pickRandomFragment(pool, exclude);
    if (!picked) return;
    const built = buildCombinationPartFromFragment(picked, directories);
    if (!built.text.trim()) return;
    setParts(current => current.map(part => (
      part.draftId === draftId
        ? { ...built, purposeId, draftId: part.draftId }
        : part
    )));
    setError('');
  };

  const filteredFragments = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return fragmentItems.filter(item => {
      if (folderFilter !== 'all' && directories) {
        const ids = getPromptLibraryEntryDirectoryIds(item, directories);
        if (folderFilter === 'unclassified') {
          if (ids.length > 0) return false;
        } else if (!ids.includes(folderFilter)) {
          return false;
        }
      }
      if (!q) return true;
      const hay = `${item.name || ''}\n${item.basePrompt || ''}`.toLocaleLowerCase();
      return hay.includes(q);
    });
  }, [fragmentItems, folderFilter, directories, search]);

  const pickedEntryIds = useMemo(
    () => new Set(parts.map(part => part.entryId).filter((id): id is string => Boolean(id))),
    [parts],
  );

  const assembledPreview = useMemo(
    () => parts.map(part => part.text.trim()).filter(Boolean).join(', '),
    [parts],
  );

  const switchMode = (nextMode: 'assembled' | 'raw') => {
    if (nextMode === mode) return;
    if (nextMode === 'raw') {
      if (!rawText.trim() && assembledPreview) setRawText(assembledPreview);
    } else {
      if (!parts.length && rawText.trim()) {
        setParts([{
          draftId: nextDraftId(),
          directoryName: t('手动补充'),
          directoryPath: [t('手动补充')],
          scope: 'global',
          unitId: 'extra',
          text: rawText.trim(),
          negative: rawNegative.trim() || undefined,
        }]);
      }
      setPickerOpen(true);
    }
    setMode(nextMode);
    setError('');
  };

  const toggleFragment = (fragment: PromptChain) => {
    if (pickedEntryIds.has(fragment.id)) {
      setParts(current => current.filter(part => part.entryId !== fragment.id));
      return;
    }
    const built = buildCombinationPartFromFragment(fragment, directories);
    if (!built.text.trim()) return;
    setParts(current => [...current, { ...built, draftId: nextDraftId() }]);
    setError('');
  };

  const addManualPart = () => {
    const draftId = nextDraftId();
    setParts(current => [...current, {
      draftId,
      directoryName: t('手动补充'),
      directoryPath: [t('手动补充')],
      scope: 'global',
      unitId: 'extra',
      text: '',
    }]);
    setEditingPartId(draftId);
  };

  const movePart = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= parts.length) return;
    setParts(current => {
      const copy = [...current];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return copy;
    });
  };

  const removePart = (draftId: string) => {
    setParts(current => current.filter(part => part.draftId !== draftId));
    if (editingPartId === draftId) setEditingPartId(null);
  };

  const updatePartText = (draftId: string, text: string) => {
    setParts(current => current.map(part => (part.draftId === draftId ? { ...part, text } : part)));
  };

  const toggleFolderTag = (tag: string) => {
    setSelectedTags(current => (current.includes(tag) ? current.filter(item => item !== tag) : [...current, tag]));
  };

  const inheritedPurposes = useMemo(
    () => (directories ? readPromptPurposes(inferPurposesFromDirectoryIds(fragmentDirIds, directories)) : []),
    [directories, fragmentDirIds],
  );
  const purposeSummary = fragmentPurposes.length
    ? `${t('已单独指定')}：${fragmentPurposes.map(id => t(promptPurposeLabel(id))).join('、')}`
    : inheritedPurposes.length
      ? `${t('跟随目录')}：${inheritedPurposes.map(id => t(promptPurposeLabel(id))).join('、')}`
      : t('未标记用途');

  const canSave = entity === 'fragment'
    ? Boolean(fragmentText.trim())
    : (mode === 'raw' ? Boolean(rawText.trim()) : parts.some(part => Boolean(part.text.trim())));

  const handleSubmit = async () => {
    if (pendingRef.current || !canSave) return;
    setError('');
    if (entity === 'fragment' && onSaveFragment) {
      pendingRef.current = true;
      setBusy(true);
      try {
        const savedId = await onSaveFragment(fragmentText, name, fragmentDirIds, fragmentPurposes, rawNegative);
        onSaved?.(typeof savedId === 'string' ? savedId : undefined);
        onClose();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : t('保存片段失败'));
      } finally {
        pendingRef.current = false;
        setBusy(false);
      }
      return;
    }
    let data: Partial<PromptChain>;
    try {
      data = mode === 'raw'
        ? createRawCombinationData(rawText, name, selectedTags, rawNegative)
        : createAssembledCombinationData(name, parts, selectedTags);
    } catch (cause) {
      setError(t((cause as Error).message));
      return;
    }
    pendingRef.current = true;
    setBusy(true);
    try {
      const savedId = await onSave(data, editingId);
      onSaved?.(typeof savedId === 'string' ? savedId : editingId);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('保存组合失败'));
    } finally {
      pendingRef.current = false;
      setBusy(false);
    }
  };

  if (!open) return null;

  const dialogTitle = editingId ? '编辑组合' : allowFragmentTab ? (entity === 'fragment' ? '新建片段' : '新建组合') : '新建组合';
  const renderPromptHelperBar = (slotRef: React.RefObject<HTMLSpanElement | null>) => (
    <div className="flex flex-wrap items-center gap-1">
      {onOpenAiGenerate && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onOpenAiGenerate(entity)}
          className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-indigo-600 disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-indigo-300"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>{t('AI 生成')}</span>
        </button>
      )}
      {onOpenAiExtract && (
        <button
          type="button"
          disabled={busy}
          onClick={onOpenAiExtract}
          className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-indigo-600 disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-indigo-300"
        >
          <WandSparkles className="h-3.5 w-3.5" />
          <span>{t('AI 提取')}</span>
        </button>
      )}
      {onReverseTag && (
        <button
          type="button"
          disabled={busy}
          onClick={onReverseTag}
          className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-indigo-600 disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-indigo-300"
        >
          <ImagePlus className="h-3.5 w-3.5" />
          <span>{t('图片反推')}</span>
        </button>
      )}
      <span ref={slotRef} className="inline-flex items-center" />
    </div>
  );

  return (
    <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/45 p-3 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t(dialogTitle)}
        className="content-library appearance-panel flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"
      >
        {/* 顶栏：全程固定宽度，新建时仅一组「片段 | 组合」切换 */}
        <header className="flex shrink-0 items-center gap-2 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
          <Layers className="h-5 w-5 text-indigo-500" />
          <h2 className="min-w-0 flex-1 truncate font-semibold">{t(dialogTitle)}</h2>
          {allowFragmentTab && (
            <div
              role="tablist"
              aria-label={t('新建类型')}
              className="grid shrink-0 grid-cols-2 gap-1 rounded-lg border border-gray-200/80 bg-gray-100/80 p-0.5 dark:border-gray-700 dark:bg-gray-950/60"
            >
              {([
                ['fragment', t('片段')],
                ['combination', t('组合')],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={entity === key}
                  disabled={busy}
                  onClick={() => {
                    if (key === entity) return;
                    if (key === 'combination' && !rawText.trim() && fragmentText.trim()) setRawText(fragmentText);
                    if (key === 'fragment' && !fragmentText.trim() && rawText.trim()) setFragmentText(rawText);
                    setEntity(key);
                    setError('');
                  }}
                  className={`mobile-touch rounded-md px-3 py-1 text-xs transition-colors ${
                    entity === key
                      ? 'bg-white font-semibold text-indigo-600 shadow-xs dark:bg-gray-800 dark:text-indigo-300'
                      : 'font-medium text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <IconButton label={t('关闭')} disabled={busy} onClick={requestClose}>
            <X />
          </IconButton>
        </header>

        {/* 单栏表单主体：片段与组合保持完全一致的上下字段顺序 */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {entity === 'fragment' ? (
            <div className="space-y-3 text-sm">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{t('提示词')}</span>
                  {renderPromptHelperBar(fragmentClearSlotRef)}
                </div>
                <TagAutocompleteTextarea
                  value={fragmentText}
                  onValueChange={next => { setFragmentText(next); setError(''); }}
                  clearActionSlotRef={fragmentClearSlotRef}
                  tagAssistEnabled={tagAssistEnabled}
                  showTranslations
                  allowAiTranslation
                  collapsibleTranslations
                  libraryEnabled={false}
                  promptLibraryActions={false}
                  compactToolbar
                  weightControlsOnSelect
                  hideUntranslatedPlaceholder
                  autoHeightMax="200px"
                  disabled={busy}
                  aria-label={t('提示词原文')}
                  placeholder={t('输入或粘贴提示词…')}
                  containerClassName="mt-1.5"
                  className="w-full min-h-36 rounded-xl border border-gray-200 bg-transparent px-3 py-2 font-mono text-sm outline-none focus:border-indigo-500 dark:border-gray-700"
                />
              </div>
              {showRawNegative ? (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{t('负面提示词')}</span>
                    <div className="flex items-center gap-1">
                      <div ref={negativeClearSlotRef} className="flex items-center gap-1" />
                      {!rawNegative.trim() && (
                        <button
                          type="button"
                          onClick={() => setShowRawNegative(false)}
                          aria-label={t('收起负面提示词')}
                          className="mobile-touch inline-flex h-6 w-6 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <TagAutocompleteTextarea
                    value={rawNegative}
                    onValueChange={setRawNegative}
                    clearActionSlotRef={negativeClearSlotRef}
                    tagAssistEnabled={tagAssistEnabled}
                    showTranslations
                    allowAiTranslation
                    collapsibleTranslations
                    libraryEnabled={false}
                    promptLibraryActions={false}
                    compactToolbar
                    weightControlsOnSelect
                    hideUntranslatedPlaceholder
                    autoHeightMax="120px"
                    disabled={busy}
                    aria-label={t('负面提示词')}
                    containerClassName="mt-1.5"
                    className="w-full min-h-16 rounded-xl border border-gray-200 bg-transparent px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500 dark:border-gray-700"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowRawNegative(true)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t('负面提示词')}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              {/* 组合模式专属：一行按 7 类用途点亮范围并随机抽取（不自动保存，满意再点保存组合） */}
              {fragmentItems.length > 0 && (
                <div
                  data-combination-random-bar="true"
                  className="flex flex-wrap items-center gap-1.5 rounded-xl border border-gray-200/80 bg-gray-50/60 px-2.5 py-2 dark:border-gray-800 dark:bg-gray-900/45"
                >
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1" role="group" aria-label={t('随机组合范围')}>
                    {PROMPT_PURPOSE_IDS.map(purposeId => {
                      const count = purposePools[purposeId].length;
                      const lit = count > 0 && randomPurposes.includes(purposeId);
                      const fullLabel = t(promptPurposeLabel(purposeId));
                      return (
                        <button
                          key={purposeId}
                          type="button"
                          disabled={busy || count === 0}
                          aria-pressed={lit}
                          title={count > 0 ? `${fullLabel} · ${count}` : `${fullLabel} · ${t('暂无可用片段')}`}
                          onClick={() => toggleRandomPurpose(purposeId)}
                          className={`mobile-touch inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                            lit
                              ? 'border-indigo-500/80 bg-indigo-50 font-semibold text-indigo-700 dark:border-indigo-400/70 dark:bg-indigo-950/60 dark:text-indigo-200'
                              : 'border-gray-200/90 bg-white/70 text-gray-500 hover:border-gray-300 hover:text-gray-700 dark:border-gray-700/80 dark:bg-gray-900/60 dark:text-gray-400 dark:hover:border-gray-600 dark:hover:text-gray-200'
                          }`}
                        >
                          <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${lit ? PURPOSE_DOT_CLASS[purposeId] : 'bg-gray-300 dark:bg-gray-600'}`} />
                          <span>{t(PURPOSE_SHORT_LABEL[purposeId])}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={busy || activeRandomPurposes.length === 0}
                    onClick={rollRandomCombination}
                    className="mobile-touch inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                  >
                    <Dices className="h-3.5 w-3.5" />
                    <span>{t('抽一次')}</span>
                  </button>
                </div>
              )}
              {mode === 'raw' ? (
                <div className="space-y-3">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{t('提示词')}</span>
                      {renderPromptHelperBar(comboClearSlotRef)}
                    </div>
                    <TagAutocompleteTextarea
                      value={rawText}
                      onValueChange={value => { setRawText(value); setError(''); }}
                      clearActionSlotRef={comboClearSlotRef}
                      tagAssistEnabled={tagAssistEnabled}
                      showTranslations
                      allowAiTranslation
                      collapsibleTranslations
                      libraryEnabled={false}
                      promptLibraryActions={false}
                      compactToolbar
                      weightControlsOnSelect
                      hideUntranslatedPlaceholder
                      autoHeightMax="200px"
                      disabled={busy}
                      aria-label={t('完整提示词')}
                      placeholder={t('输入或粘贴提示词…')}
                      containerClassName="mt-1.5"
                      className="w-full min-h-36 rounded-xl border border-gray-200 bg-transparent px-3 py-2 font-mono text-sm outline-none focus:border-indigo-500 dark:border-gray-700"
                    />
                  </div>
                  {showRawNegative ? (
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{t('负面提示词')}</span>
                        <div className="flex items-center gap-1">
                          <div ref={negativeClearSlotRef} className="flex items-center gap-1" />
                          {!rawNegative.trim() && (
                            <button
                              type="button"
                              onClick={() => setShowRawNegative(false)}
                              aria-label={t('收起负面提示词')}
                              className="mobile-touch inline-flex h-6 w-6 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <TagAutocompleteTextarea
                        value={rawNegative}
                        onValueChange={setRawNegative}
                        clearActionSlotRef={negativeClearSlotRef}
                        tagAssistEnabled={tagAssistEnabled}
                        showTranslations
                        allowAiTranslation
                        collapsibleTranslations
                        libraryEnabled={false}
                        promptLibraryActions={false}
                        compactToolbar
                        weightControlsOnSelect
                        hideUntranslatedPlaceholder
                        autoHeightMax="120px"
                        disabled={busy}
                        aria-label={t('负面提示词')}
                        containerClassName="mt-1.5"
                        className="w-full min-h-16 rounded-xl border border-gray-200 bg-transparent px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500 dark:border-gray-700"
                      />
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => switchMode('assembled')}
                        className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 disabled:opacity-40 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{t('从片段拼装')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowRawNegative(true)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{t('负面提示词')}</span>
                      </button>
                    </div>
                  )}
                  {showRawNegative && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => switchMode('assembled')}
                      className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 disabled:opacity-40 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t('从片段拼装')}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                  {t('组合成分')} · {parts.length}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setPickerOpen(open => !open)}
                    className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t(pickerOpen ? '收起片段库' : '挑选片段')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={addManualPart}
                    className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t('手动补充')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => switchMode('raw')}
                    className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                  >
                    <span>{t('整段输入')}</span>
                  </button>
                </div>
              </div>

              {pickerOpen && (
                <div className="space-y-2 rounded-xl border border-gray-200/80 bg-gray-50/50 p-2.5 dark:border-gray-800 dark:bg-gray-950/40">
                  <div className="relative">
                    <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                    <input
                      type="search"
                      aria-label={t('搜索片段')}
                      value={search}
                      disabled={busy}
                      placeholder={t('搜索片段名称或提示词')}
                      onChange={event => setSearch(event.target.value)}
                      className={`${TOOLBAR_FIELD_CLASS} !py-1.5 !pl-8 text-xs`}
                    />
                  </div>
                  {directories && directories.nodes.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => setFolderFilter('all')}
                        className={`rounded-full px-2 py-0.5 text-micro font-medium transition-colors ${folderFilter === 'all' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300'}`}
                      >
                        {t('全部')}
                      </button>
                      {directories.nodes.map(node => (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => setFolderFilter(node.id)}
                          className={`rounded-full px-2 py-0.5 text-micro font-medium transition-colors ${folderFilter === node.id ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300'}`}
                        >
                          {node.name}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                    {filteredFragments.length ? filteredFragments.map(fragment => {
                      const picked = pickedEntryIds.has(fragment.id);
                      const dirIds = directories ? getPromptLibraryEntryDirectoryIds(fragment, directories) : [];
                      const folderName = dirIds[0] && directories
                        ? getPromptLibraryDirectoryPath(directories, dirIds[0]).at(-1)?.name
                        : undefined;
                      const snippet = (fragment.basePrompt || '').trim();
                      return (
                        <button
                          key={fragment.id}
                          type="button"
                          disabled={busy || !snippet}
                          aria-pressed={picked}
                          onClick={() => toggleFragment(fragment)}
                          className={`mobile-touch flex w-full items-start gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                            picked
                              ? 'border-indigo-400/80 bg-indigo-50/70 dark:border-indigo-500/60 dark:bg-indigo-950/35'
                              : 'border-gray-200/80 bg-white/70 hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900/50 dark:hover:border-gray-700'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              picked
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : 'border-gray-300 dark:border-gray-600'
                            }`}
                          >
                            {picked ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3 opacity-60" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-semibold text-gray-800 dark:text-gray-100">
                                {fragment.name || t('未命名')}
                              </span>
                              {folderName && (
                                <span className="shrink-0 rounded-full bg-gray-200/70 px-1.5 py-0.25 text-micro text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                                  {folderName}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 line-clamp-1 break-words font-mono text-micro text-gray-500 dark:text-gray-400">
                              {snippet || t('空片段')}
                            </p>
                          </div>
                        </button>
                      );
                    }) : (
                      <div className="py-5 text-center text-xs text-gray-400 dark:text-gray-500">
                        {fragmentItems.length ? t('没有匹配的片段') : t('暂无片段')}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {parts.length > 0 && (
                <div className="divide-y divide-gray-200/70 overflow-hidden rounded-xl border border-gray-200/80 bg-gray-50/50 dark:divide-gray-800/80 dark:border-gray-800 dark:bg-gray-900/40">
                  {parts.map((part, index) => {
                    const dotClass = part.purposeId ? PURPOSE_DOT_CLASS[part.purposeId] : 'bg-gray-400';
                    const label = part.purposeId
                      ? t(promptPurposeLabel(part.purposeId))
                      : (part.directoryName || t('手动补充'));
                    const isEditing = editingPartId === part.draftId;
                    return (
                      <div key={part.draftId} className="space-y-1.5 px-2.5 py-2">
                        <div className="flex items-center gap-1.5">
                          <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} />
                          <span className="shrink-0 text-micro font-semibold text-gray-500 dark:text-gray-400">{label}</span>
                          <span className="min-w-0 flex-1 truncate text-xs font-medium text-gray-800 dark:text-gray-100">
                            {part.entryName || (part.entryId ? t('引用片段') : t('手动补充'))}
                          </span>
                          <div className="flex shrink-0 items-center gap-0.5">
                            {part.purposeId && purposePools[part.purposeId].length >= 2 && (
                              <button
                                type="button"
                                aria-label={t('换一条')}
                                title={t('换一条')}
                                disabled={busy}
                                onClick={() => rerollSinglePart(part.draftId, part.purposeId!)}
                                className="inline-flex h-6 w-6 items-center justify-center rounded text-gray-400 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-30 dark:hover:bg-indigo-950/50 dark:hover:text-indigo-300"
                              >
                                <Dices className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={t('上移')}
                              disabled={busy || index === 0}
                              onClick={() => movePart(index, -1)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-gray-400 hover:bg-gray-200/70 hover:text-gray-700 disabled:opacity-30 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={t('下移')}
                              disabled={busy || index === parts.length - 1}
                              onClick={() => movePart(index, 1)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-gray-400 hover:bg-gray-200/70 hover:text-gray-700 disabled:opacity-30 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={t('编辑此段')}
                              disabled={busy}
                              onClick={() => setEditingPartId(isEditing ? null : part.draftId)}
                              className={`inline-flex h-6 w-6 items-center justify-center rounded ${isEditing ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300' : 'text-gray-400 hover:bg-gray-200/70 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200'}`}
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={t('移除此段')}
                              disabled={busy}
                              onClick={() => removePart(part.draftId)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-gray-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        {isEditing ? (
                          <textarea
                            aria-label={t('编辑段落正文')}
                            rows={2}
                            value={part.text}
                            disabled={busy}
                            placeholder={t('输入这段提示词…')}
                            onChange={event => updatePartText(part.draftId, event.target.value)}
                            className={`${TOOLBAR_FIELD_CLASS} !py-1.5 font-mono! text-xs`}
                          />
                        ) : (
                          <p className="line-clamp-2 break-words font-mono text-micro leading-relaxed text-gray-600 dark:text-gray-300">
                            {part.text || t('空段落')}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {assembledPreview && (
                <div className="space-y-1">
                  <span className="text-micro font-semibold text-gray-500 dark:text-gray-400">{t('完整提示词预览')}</span>
                  <div
                    data-combination-preview="true"
                    className="max-h-20 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-gray-200/80 bg-gray-50/80 px-2.5 py-2 font-mono text-xs leading-relaxed text-gray-700 dark:border-gray-800 dark:bg-gray-950/60 dark:text-gray-200"
                  >
                    {assembledPreview}
                  </div>
                </div>
              )}
                </div>
              )}
            </div>
          )}

          {/* 名称（片段与组合统一位置） */}
          <label className="block text-sm">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{t('名称（可选）')}</span>
            <input
              aria-label={t(entity === 'fragment' ? '名称（可选）' : '组合名称')}
              className={`${TOOLBAR_FIELD_CLASS} mt-1.5`}
              value={name}
              maxLength={200}
              disabled={busy}
              onChange={event => setName(event.target.value)}
            />
          </label>

          {/* 文件夹（片段与组合统一折叠栏样式） */}
          {entity === 'fragment' ? (
            directories && (
              <PromptLibraryDirectoryPicker
                state={directories}
                selectedIds={fragmentDirIds}
                onChange={setFragmentDirIds}
                disabled={busy}
              />
            )
          ) : (
            <details className="group/fold min-w-0 rounded-xl border border-gray-200/80 bg-gray-50/40 dark:border-gray-800 dark:bg-gray-900/35">
              <summary className="mobile-touch flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100/70 dark:text-gray-200 dark:hover:bg-gray-800/50 [&::-webkit-details-marker]:hidden">
                <Folder className="h-4 w-4 shrink-0 text-gray-400" />
                <span className="shrink-0">{t('选择文件夹')}</span>
                <span className="min-w-0 flex-1 truncate text-right text-xs font-normal text-gray-500 dark:text-gray-400" title={comboFolderSummary}>
                  {comboFolderSummary}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-gray-400 transition-transform group-open/fold:rotate-180" />
              </summary>
              <div className="max-h-56 overflow-y-auto border-t border-gray-200/80 p-2 dark:border-gray-800">
                {selectableCategoryNodes.length > 0 ? (
                  <DirectoryTreeChecklist
                    collapsible
                    nodes={selectableCategoryNodes}
                    selectedIds={selectedTags}
                    disabled={busy}
                    onToggle={id => toggleFolderTag(id)}
                  />
                ) : folderOptions.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 p-1">
                    {folderOptions.map(tag => {
                      const active = selectedTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          disabled={busy}
                          aria-pressed={active}
                          onClick={() => toggleFolderTag(tag)}
                          className={`mobile-touch inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                            active
                              ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700 dark:border-indigo-400/70 dark:bg-indigo-950/50 dark:text-indigo-200'
                              : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:text-gray-300'
                          }`}
                        >
                          <Folder aria-hidden="true" className="h-3 w-3 shrink-0" />
                          <span>{categoryLabel ? categoryLabel(tag) : tag}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="px-2 py-2 text-center text-xs text-gray-400 dark:text-gray-500">{t('暂无文件夹')}</p>
                )}
              </div>
            </details>
          )}

          {/* 用途 Tag（仅片段） */}
          {entity === 'fragment' && (
            <details className="min-w-0">
              <summary className="appearance-input mobile-touch flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 [&::-webkit-details-marker]:hidden">
                <span className="shrink-0">{t('用途 Tag')}</span>
                <span className="min-w-0 flex-1 truncate text-gray-500 dark:text-gray-400" title={purposeSummary}>{purposeSummary}</span>
                <ChevronDown className="h-4 w-4 shrink-0" />
              </summary>
              <div className="mt-2 space-y-2">
                {fragmentPurposes.length > 0 && (
                  <div className="flex justify-end">
                    <button type="button" disabled={busy} onClick={() => setFragmentPurposes([])} className="mobile-touch text-xs font-semibold text-indigo-600 hover:underline disabled:opacity-40 dark:text-indigo-300">
                      {t('恢复默认')}
                    </button>
                  </div>
                )}
                <PromptPurposePicker hideLabel label="用途 Tag" value={fragmentPurposes} onChange={setFragmentPurposes} disabled={busy} />
              </div>
            </details>
          )}
        </div>

        {error && (
          <p role="alert" className="shrink-0 px-4 pb-1 text-xs text-red-600 dark:text-red-400">{error}</p>
        )}

        {/* 底栏 */}
        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-gray-200 px-4 py-3 dark:border-gray-800">
          <ToolbarButton disabled={busy} onClick={requestClose}>{t('取消')}</ToolbarButton>
          <ToolbarButton tone="save" disabled={busy || !canSave} onClick={() => { void handleSubmit(); }}>
            {t(busy ? '保存中…' : editingId ? '保存修改' : entity === 'fragment' ? '保存片段' : '保存组合')}
          </ToolbarButton>
        </footer>
      </div>
    </div>
  );
}

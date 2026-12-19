import { PromptPurposePicker } from './PromptPurposePicker';
import { normalizePromptPurposeId, PROMPT_PURPOSE_IDS, promptPurposeLabel, readPromptPurposes, type PromptPurposeId } from '../services/promptPurposes.mjs';

const normalizeInitialPurposes = (value: readonly PromptPurposeId[]): PromptPurposeId[] => {
  const normalized = new Set<string>();
  for (const id of value) {
    if (typeof id !== 'string') continue;
    const mapped = normalizePromptPurposeId(id);
    if ((PROMPT_PURPOSE_IDS as readonly string[]).includes(mapped)) normalized.add(mapped);
  }
  return PROMPT_PURPOSE_IDS.filter(id => normalized.has(id)) as PromptPurposeId[];
};
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ClipboardPaste, ImagePlus, Sparkles, WandSparkles, X } from 'lucide-react';
import { t } from '../services/i18n';
import { COLLECTED_PROMPT_CATEGORIES, prepareCollectedPrompt } from '../services/collectedPrompt';
import { IconButton, ToolbarButton } from './DesignSystem';
import { TagAutocompleteTextarea } from './TagAutocompleteTextarea';
import { TOOLBAR_FIELD_CLASS } from './ToolbarPopover';
import { isTopmostModal, useModalA11y } from './useModalA11y';
import { useMobileHistoryLayer } from './MobileUI';
import { inferPurposesFromDirectoryIds, LEGACY_PROMPT_LIBRARY_DIRECTORY_IDS, type PromptLibraryTreeState } from '../services/promptLibraryDirectories';
import { PromptLibraryDirectoryPicker } from './PromptLibraryDirectoryPicker';
import { useConfirmDialog } from './ConfirmDialog';

export function PromptCaptureDialog({ open, onClose, onSave, onSaved, initialText = '', initialName = '', initialCategory = '', initialTags = '', initialPurposes = [], editing = false, categoryDisabled = false, directories, initialDirectoryIds, directoriesError, reloadDirectories, allowCombination = false, combinationFolders = [], combinationFolderLabel, tagAssistEnabled = false, onOpenAiGenerate, onOpenAiExtract, onReverseTag, appendText }: {
  open: boolean; onClose: () => void; onSave: (text: string, name: string, category: string, tags: string[], directoryIds?: string[], purposes?: PromptPurposeId[]) => Promise<string | void>;
  onSaved?: (id?: string) => void;
  initialText?: string; initialName?: string; initialCategory?: string; initialTags?: string; initialPurposes?: PromptPurposeId[];
  editing?: boolean;
  categoryDisabled?: boolean;
  directories?: PromptLibraryTreeState;
  initialDirectoryIds?: string[];
  directoriesError?: string;
  reloadDirectories?: () => Promise<void>;
  allowCombination?: boolean;
  combinationFolders?: string[];
  combinationFolderLabel?: (tag: string) => string;
  tagAssistEnabled?: boolean;
  onOpenAiGenerate?: () => void;
  onOpenAiExtract?: () => void;
  onReverseTag?: () => void;
  appendText?: { text: string; token: number } | null;
}) {
  const resolveInitialDirs = (dirs?: string[], cat = '') =>
    dirs || (cat && cat in LEGACY_PROMPT_LIBRARY_DIRECTORY_IDS ? [LEGACY_PROMPT_LIBRARY_DIRECTORY_IDS[cat as keyof typeof LEGACY_PROMPT_LIBRARY_DIRECTORY_IDS]] : []);

  const [text, setText] = useState(initialText);
  const [name, setName] = useState(initialName);
  const [category, setCategory] = useState(initialCategory);
  const [directoryIds, setDirectoryIds] = useState<string[]>(() => resolveInitialDirs(initialDirectoryIds, initialCategory));
  const [tags, setTags] = useState(initialTags);
  const [comboTags, setComboTags] = useState<string[]>([]);
  const [purposes, setPurposes] = useState<PromptPurposeId[]>(() => normalizeInitialPurposes(initialPurposes));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const confirm = useConfirmDialog();
  const initialDraft = useRef({ text, name, category, tags, directoryIds, purposes });
  const closing = useRef(false);
  const isCombinationMode = Boolean(allowCombination && directories && !editing && !categoryDisabled && category === 'combination');
  const saveCategory = categoryDisabled ? '' : isCombinationMode ? 'combination' : directories ? category ? 'general' : '' : category;
  const pending = useRef(false);
  const promptClearSlotRef = useRef<HTMLSpanElement>(null);
  const wasOpen = useRef(open);
  const lastAppendTokenRef = useRef<number | null>(null);
  const lastInitial = useRef({ text: initialText, name: initialName, category: initialCategory, tags: initialTags, purposes: JSON.stringify(initialPurposes), directories: JSON.stringify(initialDirectoryIds) });
  const dialog = useModalA11y<HTMLDivElement>(open);
  const requestClose = () => {
    if (pending.current || closing.current) return false;
    const dirty = editing && JSON.stringify({ text, name, category, tags, directoryIds, purposes }) !== JSON.stringify(initialDraft.current);
    if (!dirty) { onClose(); return; }
    closing.current = true;
    void confirm({ title: t('放弃未保存的修改？'), message: t('返回{0}将丢弃本次编辑的改动。', [t('提示词库')]), confirmLabel: t('放弃修改'), tone: 'danger', rememberKey: 'prompt-library-original.leave', onSave: () => save(true) })
      .then(leave => { if (leave) onClose(); }).finally(() => { closing.current = false; });
    return false;
  };
  useMobileHistoryLayer(open, requestClose, 'prompt-capture');
  useEffect(() => {
    if (!open) { wasOpen.current = false; return; }
    if (wasOpen.current) return;
    wasOpen.current = true;
    const next = { text: initialText, name: initialName, category: initialCategory, tags: initialTags, purposes: JSON.stringify(initialPurposes), directories: JSON.stringify(initialDirectoryIds) };
    if (Object.keys(next).some(key => next[key as keyof typeof next] !== lastInitial.current[key as keyof typeof next])) {
      const nextDirs = initialDirectoryIds || [];
      const nextPurposes = normalizeInitialPurposes(initialPurposes);
      setPurposes(nextPurposes); setDirectoryIds(nextDirs);
      initialDraft.current = { text: next.text, name: next.name, category: next.category, tags: next.tags, purposes: nextPurposes, directoryIds: nextDirs };
      setText(next.text); setName(next.name); setCategory(next.category); setTags(next.tags); setError('');
    }
    lastInitial.current = next;
  }, [open]);
  useEffect(() => {
    if (!appendText || !appendText.text.trim() || lastAppendTokenRef.current === appendText.token) return;
    lastAppendTokenRef.current = appendText.token;
    setText(previous => {
      const trimmed = previous.trim();
      return trimmed ? `${trimmed}, ${appendText.text.trim()}` : appendText.text.trim();
    });
    setError('');
  }, [appendText]);
  useEffect(() => {
    if (!open) return;
    dialog.current?.querySelector('textarea')?.focus();
  }, [open, dialog]);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && isTopmostModal(dialog.current)) { event.preventDefault(); requestClose(); }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open, text, name, category, tags, directoryIds, purposes, onClose, dialog]);
  const save = async (keepOpen = false) => {
    if (pending.current || directoriesError) return false;
    if (isCombinationMode) {
      if (!text.trim()) { setError(t('组合还没有内容')); return false; }
    } else {
      try { prepareCollectedPrompt(text, name, saveCategory); } catch (e) { setError(t((e as Error).message)); return false; }
    }
    pending.current = true; setBusy(true); setError('');
    let id: string | void;
    try {
      const parsedTags = isCombinationMode
        ? [...new Set(comboTags)]
        : [...new Set(tags.split(/[,，]/).map(value => value.trim()).filter(Boolean))];
      id = await onSave(
        text,
        name,
        saveCategory,
        parsedTags,
        !isCombinationMode && directories && saveCategory ? directoryIds : undefined,
        isCombinationMode ? [] : purposes,
      );
    }
    catch (e) { setError(t(editing ? '保存失败：{0}' : '收录失败：{0}', [(e as Error).message])); return false; }
    finally { pending.current = false; setBusy(false); }
    onSaved?.(typeof id === 'string' ? id : undefined);
    setText(''); setName('');
    // 保存并继续：保留目录分类与自由标签，清空人工用途覆盖以继续跟随当前目录。
    if (keepOpen) {
      setPurposes([]);
      return true;
    }
    setCategory(initialCategory); setTags(''); setComboTags([]); setPurposes([]); onClose();
    return true;
  };
  if (!open) return null;
  const inheritedPurposes = directories && saveCategory ? readPromptPurposes(inferPurposesFromDirectoryIds(directoryIds, directories)) : [];
  const purposeSummary = purposes.length
    ? `${t('已单独指定')}：${purposes.map(id => t(promptPurposeLabel(id))).join('、')}`
    : inheritedPurposes.length
      ? `${t('跟随目录')}：${inheritedPurposes.map(id => t(promptPurposeLabel(id))).join('、')}`
      : t('未标记用途');
  const dialogTitle = editing ? '编辑原文' : allowCombination ? (isCombinationMode ? '新建组合' : '新建片段') : '粘贴收录';
  const hasCreateHelpers = Boolean(!editing && (onOpenAiGenerate || onOpenAiExtract || onReverseTag));
  return <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/40 p-3 backdrop-blur-sm">
    <div ref={dialog} role="dialog" aria-modal="true" aria-label={t(dialogTitle)}
      className="content-library appearance-panel flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
      <header className="flex shrink-0 items-center gap-2 border-b border-gray-200 px-4 py-3 dark:border-gray-700"><ClipboardPaste className="h-5 w-5 text-indigo-500" /><h2 className="flex-1 font-semibold">{t(dialogTitle)}</h2><IconButton label="关闭" disabled={busy} onClick={requestClose}><X /></IconButton></header>
      <div className="min-h-0 space-y-4 overflow-y-auto p-4">
      <div className="block text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="prompt-capture-textarea">{t('提示词原文')}</label>
          <div className="flex flex-wrap items-center gap-1">
            {hasCreateHelpers && (
              <>
                {onOpenAiGenerate && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onOpenAiGenerate}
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
              </>
            )}
            <span ref={promptClearSlotRef} className="inline-flex items-center" />
          </div>
        </div>
        <TagAutocompleteTextarea
          id="prompt-capture-textarea"
          aria-label={t('提示词原文')}
          clearActionSlotRef={promptClearSlotRef}
          value={text}
          onValueChange={next => { setText(next); setError(''); }}
          tagAssistEnabled={tagAssistEnabled && !editing}
          showTranslations
          allowAiTranslation
          collapsibleTranslations
          libraryEnabled={false}
          promptLibraryActions={false}
          compactToolbar
          weightControlsOnSelect
          hideUntranslatedPlaceholder
          autoHeightMax="220px"
          disabled={busy}
          onPaste={event => {
            // 整段粘贴保留 CRLF；textarea 的展示规范化不回写剪贴板原文。
            const input = event.currentTarget;
            if (!text || (input.selectionStart === 0 && input.selectionEnd === input.value.length)) {
              event.preventDefault(); setText(event.clipboardData.getData('text/plain')); setError('');
            }
          }}
          placeholder={t('在这里粘贴提示词，按原文保存')}
          containerClassName="mt-2"
          className="w-full min-h-36 rounded-xl border border-gray-200 bg-transparent px-3 py-2 font-mono text-sm outline-none focus:border-indigo-500 dark:border-gray-700"
        /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">{t('名称（可选）')}<input aria-label={t('名称（可选）')} className={`${TOOLBAR_FIELD_CLASS} mt-2`} value={name} maxLength={200} disabled={busy} onChange={event => setName(event.target.value)} /></label>
        <label className="block text-sm">{t('分类')}<select aria-label={t('分类')} className={`${TOOLBAR_FIELD_CLASS} mt-2`} value={isCombinationMode ? 'combination' : directories ? category ? 'fragment' : '' : saveCategory} disabled={busy || categoryDisabled || !!directoriesError} onChange={event => setCategory(event.target.value)}>
          {allowCombination && directories && !editing ? (
            <>
              <option value="fragment">{t('片段')}</option>
              <option value="combination">{t('组合')}</option>
            </>
          ) : (
            <>
              <option value="">{t('原文（不分类）')}</option>
              {directories ? <option value="fragment">{t('片段')}</option> : COLLECTED_PROMPT_CATEGORIES.map(item => <option key={item.kind} value={item.kind}>{t(item.label)}</option>)}
            </>
          )}
        </select></label>
      </div>
      {isCombinationMode && combinationFolders.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-sm text-gray-700 dark:text-gray-200">{t('组合文件夹')}</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('组合文件夹')}>
            {combinationFolders.map(folder => {
              const active = comboTags.includes(folder);
              return (
                <button
                  key={folder}
                  type="button"
                  disabled={busy}
                  aria-pressed={active}
                  onClick={() => setComboTags(current => (current.includes(folder) ? current.filter(item => item !== folder) : [...current, folder]))}
                  className={`mobile-touch rounded-full border px-2.5 py-1 text-xs transition-colors ${
                    active
                      ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700 dark:border-indigo-400/70 dark:bg-indigo-950/50 dark:text-indigo-200'
                      : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:text-gray-300'
                  }`}
                >
                  {combinationFolderLabel ? combinationFolderLabel(folder) : folder}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {directories && !!category && !isCombinationMode && !categoryDisabled && (
        <PromptLibraryDirectoryPicker
          state={directories}
          selectedIds={directoryIds}
          onChange={setDirectoryIds}
          disabled={busy}
        />
      )}
      {directoriesError && <p role="alert" className="text-sm text-red-600">{directoriesError}{reloadDirectories && <ToolbarButton onClick={() => void reloadDirectories().catch(() => {})}>{t('重试')}</ToolbarButton>}</p>}
      {!isCombinationMode && (
        <details className="min-w-0">
          <summary className="appearance-input mobile-touch flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 [&::-webkit-details-marker]:hidden">
            <span className="shrink-0">{t('用途 Tag')}</span>
            <span className="min-w-0 flex-1 truncate text-gray-500 dark:text-gray-400" title={purposeSummary}>{purposeSummary}</span>
            <ChevronDown className="h-4 w-4 shrink-0" />
          </summary>
          <div className="mt-2 space-y-2">
            {purposes.length > 0 && (
              <div className="flex justify-end">
                <button type="button" disabled={busy} onClick={() => setPurposes([])} className="mobile-touch text-xs font-semibold text-indigo-600 hover:underline disabled:opacity-40 dark:text-indigo-300">
                  {t('恢复默认')}
                </button>
              </div>
            )}
            <PromptPurposePicker hideLabel label="用途 Tag" value={purposes} onChange={setPurposes} disabled={busy} />
          </div>
        </details>
      )}
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>
      <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-gray-200 p-4 dark:border-gray-700"><ToolbarButton disabled={busy} onClick={requestClose}>{t('取消')}</ToolbarButton><ToolbarButton tone="save" disabled={busy || !!directoriesError || !text.trim()} onClick={() => void save()}>{t(busy ? '保存中…' : editing ? (saveCategory ? '另存片段' : '保存修改') : isCombinationMode ? '保存组合' : (saveCategory ? '保存片段' : '保存原文'))}</ToolbarButton></footer>
    </div>
  </div>;
}

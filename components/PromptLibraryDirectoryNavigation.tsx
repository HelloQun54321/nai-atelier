import React, { useMemo, useState } from 'react';
import type { PromptChain } from '../types';
import { t, useLanguage } from '../services/i18n';
import { resetPromptLibraryDirectories } from '../services/promptLibraryDirectories';
import { getPromptLibraryDirectoryPath, getPromptLibraryDirectoryPurpose, getPromptLibraryEntryDirectoryIds, isPromptLibraryFragmentEntry, PROMPT_LIBRARY_PURPOSE_FROM_DIRECTORY, type PromptLibraryTreeState } from '../services/promptLibraryTree.mjs';
import { normalizePromptPurposeId, PROMPT_PURPOSE_IDS, promptPurposeLabel } from '../services/promptPurposes.mjs';
import { librarySectionOf } from '../services/promptLibraryEntries';
import { useOptionalConfirmDialog } from './ConfirmDialog';
import { DirectoryTreeNavigation } from './DirectoryTreeNavigation';

export const PROMPT_LIBRARY_ENTRY_DRAG_TYPE = 'application/x-nai-prompt-library-entry-ids';

export interface PromptLibraryDirectorySelection {
  directoryIds: string[];
  allDirectories: boolean;
  unclassified: boolean;
}

interface PromptLibraryDirectoryNavigationProps {
  id?: string;
  state: PromptLibraryTreeState;
  entries: PromptChain[];
  selectedIds: string[];
  allSelected: boolean;
  unclassified: boolean;
  onSelect: (selection: PromptLibraryDirectorySelection) => void;
  expanded: boolean;
  onCreate?: (parentId: string | null) => void;
  onRename?: (id: string) => void;
  onDelete?: (id: string) => void;
  onMove?: (id: string, parentId: string | null) => void;
  onReset?: () => void;
  onDropEntries?: (ids: string[], targetDirectoryId: string) => Promise<void> | void;
  onRequestClose?: () => void;
  disabled?: boolean;
  embedded?: boolean;
  countsPending?: boolean;
}

export function PromptLibraryDirectoryNavigation({
  id,
  state,
  entries,
  selectedIds,
  allSelected,
  unclassified,
  onSelect,
  expanded,
  onCreate,
  onRename,
  onDelete,
  onMove,
  onReset,
  onDropEntries,
  onRequestClose,
  disabled = false,
  embedded = false,
  countsPending = false,
}: PromptLibraryDirectoryNavigationProps) {
  useLanguage();
  const confirmAction = useOptionalConfirmDialog();
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');
  const nodeById = useMemo(() => new Map(state.nodes.map(node => [node.id, node])), [state.nodes]);
  const knownNodeIds = useMemo(() => new Set(state.nodes.map(node => node.id)), [state.nodes]);

  const describeNodePurpose = (nodeId: string) => {
    const node = nodeById.get(nodeId);
    if (!node) return null;
    const rawEffective = getPromptLibraryDirectoryPurpose(state, nodeId);
    const normalizedEffective = rawEffective ? normalizePromptPurposeId(rawEffective) : '';
    const effectivePurpose = (PROMPT_PURPOSE_IDS as readonly string[]).includes(normalizedEffective) ? normalizedEffective : undefined;
    const explicitNormalized = node.purpose && node.purpose !== 'none' ? normalizePromptPurposeId(node.purpose) : '';
    const explicitPurpose = Boolean(explicitNormalized && (PROMPT_PURPOSE_IDS as readonly string[]).includes(explicitNormalized));
    const isPresetDirect = !node.purpose && Boolean(PROMPT_LIBRARY_PURPOSE_FROM_DIRECTORY[node.id as keyof typeof PROMPT_LIBRARY_PURPOSE_FROM_DIRECTORY]);
    const isInherited = !explicitPurpose && !isPresetDirect && Boolean(effectivePurpose);
    return { node, effectivePurpose, isInherited };
  };

  const counts = useMemo(() => {
    const values = new Map<string, Set<string>>([['*', new Set()], ['', new Set()], ...state.nodes.map(node => [node.id, new Set<string>()] as [string, Set<string>])]);
    for (const entry of entries) {
      const section = librarySectionOf(entry);
      if (!section) continue;
      values.get('*')!.add(entry.id);
      if (section === 'originals') { values.get('')!.add(entry.id); continue; }
      if (!isPromptLibraryFragmentEntry(entry)) continue;
      const directoryIds = getPromptLibraryEntryDirectoryIds(entry, state);
      if (!directoryIds.length) values.get('')!.add(entry.id);
      for (const directoryId of directoryIds) for (const node of getPromptLibraryDirectoryPath(state, directoryId)) values.get(node.id)?.add(entry.id);
    }
    return new Map<string, number | string>([...values].map(([key, ids]) => [key, countsPending && !ids.size ? '—' : ids.size]));
  }, [entries, state, countsPending]);

  const drop = (event: React.DragEvent, targetId: string) => {
    if (!event.dataTransfer.types.includes(PROMPT_LIBRARY_ENTRY_DRAG_TYPE)) return;
    event.preventDefault();
    setDragOver(null);
    if (disabled || !knownNodeIds.has(targetId) || !onDropEntries) return;
    try {
      const parsed: unknown = JSON.parse(event.dataTransfer.getData(PROMPT_LIBRARY_ENTRY_DRAG_TYPE));
      if (Array.isArray(parsed)) {
        const validIds = parsed.filter((item): item is string => typeof item === 'string' && Boolean(item));
        if (validIds.length) void onDropEntries(validIds, targetId);
      }
    } catch { /* 忽略非提示词条目拖拽载荷 */ }
  };

  const select = (value: string) => onSelect({ directoryIds: value && value !== '*' ? [value] : [], allDirectories: value === '*', unclassified: value === '' });
  const canReset = Boolean(onReset || onCreate || onRename || onDelete);
  const handleReset = async () => {
    if (disabled || resetting) return;
    if (onReset) { onReset(); return; }
    const message = t('将恢复为默认的 6 个文件夹（人物 / 服饰 / 动作 / 场景 / 镜头 / 常用）；其他文件夹中的片段移至「未归类」并保留用途，提示词内容不受影响。');
    const confirmed = confirmAction
      ? await confirmAction({
          title: t('恢复默认文件夹？'),
          message,
          confirmLabel: t('恢复默认'),
          cancelLabel: t('取消'),
          tone: 'danger',
        })
      : (typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(`${t('恢复默认文件夹？')}\n${message}`) : false);
    if (!confirmed) return;
    setResetting(true);
    setResetError('');
    try {
      await resetPromptLibraryDirectories(state.revision);
      onSelect({ directoryIds: [], allDirectories: true, unclassified: false });
    } catch (error) {
      setResetError(error instanceof Error ? error.message : t('恢复默认文件夹失败'));
    } finally {
      setResetting(false);
    }
  };
  if (!expanded) return null;
  return (
    <DirectoryTreeNavigation
      id={id}
      label={t('提示词文件夹导航')}
      title={t('文件夹')}
      className="prompt-library-directory-navigation"
      nodes={state.nodes}
      selectedId={allSelected ? '*' : unclassified && !selectedIds.length ? '' : selectedIds.length === 1 && !unclassified ? selectedIds[0] : '#selected'}
      selectedIds={allSelected ? ['*'] : [...selectedIds, ...(unclassified ? [''] : [])]}
      onSelect={select}
      expanded={expanded}
      preferenceKey="nai-prompt-library-directory-branches"
      counts={counts}
      onCreate={onCreate}
      onRename={onRename}
      onDelete={onDelete}
      onMove={onMove}
      onReset={canReset ? () => { void handleReset(); } : undefined}
      onRequestClose={onRequestClose}
      disabled={disabled}
      actionDisabled={disabled || resetting}
      embedded={embedded}
      widthClassName="md:w-60"
      selectLabel={t('选择文件夹')}
      createLabel={t('新建文件夹')}
      renameLabel={t('编辑文件夹')}
      deleteLabel={t('删除文件夹')}
      resetLabel={t('恢复默认文件夹')}
      collapseHeaderActions
      header={resetError ? <div role="alert" className="mb-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">{resetError}</div> : undefined}
      nodeProps={nodeId => {
        const info = describeNodePurpose(nodeId);
        const pathLabel = info ? getPromptLibraryDirectoryPath(state, nodeId).map(node => node.name).join(' / ') : '';
        const purposeText = info?.effectivePurpose ? t(promptPurposeLabel(info.effectivePurpose)) : '';
        const title = info
          ? (purposeText
            ? `${pathLabel} · ${t(info.isInherited ? '继承用途' : '默认用途')}：${purposeText}`
            : `${pathLabel} · ${t('未绑定用途（仅作文件夹）')}`)
          : undefined;
        return {
          ...(title ? { title } : {}),
          ...(onDropEntries ? {
            onDragOver: event => {
              if (!disabled && knownNodeIds.has(nodeId) && event.dataTransfer.types.includes(PROMPT_LIBRARY_ENTRY_DRAG_TYPE)) {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'link';
                setDragOver(nodeId);
              }
            },
            onDragLeave: () => setDragOver(current => (current === nodeId ? null : current)),
            onDrop: event => drop(event, nodeId),
            className: dragOver === nodeId ? 'ring-2 ring-indigo-500' : '',
          } : {}),
        };
      }}
    />
  );
}

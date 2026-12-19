import React, { useMemo, useState } from 'react';
import type { PromptChain } from '../types';
import { getCustomChainTags } from '../services/chainTags';
import { promptLibraryCategoryCounts } from '../services/promptLibraryCategories';
import { emptyPromptLibraryCategoryTree, listPromptLibraryCustomCharacters, PROMPT_LIBRARY_CHARACTER_ROOT, projectPromptLibraryCategoryTree, type PromptLibraryCategoryTreeState } from '../services/promptLibraryCategoryTree';
import { isPromptLibraryCharacterProjection } from '../services/promptLibraryEntries';
import { t, useLanguage } from '../services/i18n';
import { useOptionalConfirmDialog } from './ConfirmDialog';
import { DirectoryNodeDialog } from './DirectoryNodeDialog';
import { DirectoryTreeNavigation } from './DirectoryTreeNavigation';

export const PROMPT_LIBRARY_COMBINATION_DRAG_TYPE = 'application/x-nai-prompt-library-combination-ids';

export interface PromptLibraryCategorySelection { category: string | null; unclassified: boolean }
const encode = (id: string) => 'category:' + id;
const decode = (value: string) => value.startsWith('category:') ? value.slice('category:'.length) : value;
const isProtectedCategory = (id: string) => id === PROMPT_LIBRARY_CHARACTER_ROOT;

export function PromptLibraryCategoryNavigation({
  id,
  chains,
  customCharacters: suppliedCharacters,
  names,
  tree: storedTree,
  selected,
  unclassified,
  expanded,
  onSelect,
  onRequestClose,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  onMoveCombinationsToCategory,
  notify,
  disabled = false,
  countsPending = false,
}: {
  id: string;
  chains: PromptChain[];
  customCharacters?: Array<{ id: string; name: string }>;
  names: string[];
  tree?: PromptLibraryCategoryTreeState;
  selected: string | null;
  unclassified: boolean;
  expanded: boolean;
  countsPending?: boolean;
  onSelect: (selection: PromptLibraryCategorySelection) => void;
  onRequestClose?: () => void;
  onCreateCategory?: (name: string, parentId: string | null) => Promise<void>;
  onUpdateCategory?: (id: string, patch: { name?: string; parentId?: string | null }) => Promise<void>;
  onDeleteCategory?: (id: string) => Promise<void>;
  onMoveCombinationsToCategory?: (ids: string[], targetCategoryId: string) => Promise<void>;
  notify?: (message: string, type?: 'success' | 'error') => void;
  disabled?: boolean;
}) {
  useLanguage();
  const confirmAction = useOptionalConfirmDialog();
  const [editing, setEditing] = useState<{ mode: 'new'; parentId: string | null } | { mode: 'edit'; id: string; parentId: string | null } | null>(null);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [dragOver, setDragOver] = useState<string | null>(null);

  const entries = useMemo(() => [...new Map(chains.map(chain => [chain.id, chain])).values()], [chains]);
  const validCombinationIds = useMemo(
    () => new Set(entries.filter(chain => !isPromptLibraryCharacterProjection(chain)).map(chain => chain.id)),
    [entries],
  );
  const characters = useMemo(() => suppliedCharacters ?? listPromptLibraryCustomCharacters(chains), [suppliedCharacters, chains]);
  const tree = useMemo(
    () => projectPromptLibraryCategoryTree(entries, getCustomChainTags([...names, ...(selected ? [selected] : [])]), storedTree || emptyPromptLibraryCategoryTree(), characters),
    [entries, names, selected, storedTree, characters],
  );
  const nodes = useMemo(() => tree.nodes.map(node => ({ ...node, id: encode(node.id), parentId: node.parentId === null ? null : encode(node.parentId) })), [tree]);
  const counts = useMemo(() => {
    const values = new Map<string, number | string>(promptLibraryCategoryCounts(entries, names, tree).map(([categoryName, count]) => [encode(categoryName), count] as const));
    if (countsPending) for (const [key, count] of values) if (count === 0) values.set(key, '—');
    return values;
  }, [tree, entries, names, countsPending]);
  const folderIds = useMemo(() => new Set(tree.nodes.map(node => node.id)), [tree]);
  const uncategorized = useMemo(() => entries.filter(chain => !getCustomChainTags(chain.tags).some(tag => folderIds.has(tag))).length, [entries, folderIds]);
  const busy = disabled || saving;
  const canEditSelected = selected !== null && folderIds.has(selected) && !isProtectedCategory(selected);

  const openNew = (encodedParentId: string | null) => {
    if (busy || !onCreateCategory) return;
    const rawParent = encodedParentId ? decode(encodedParentId) : '';
    setEditing({ mode: 'new', parentId: rawParent || null });
    setName('');
    setParentId(rawParent);
    setDialogError('');
  };

  const openEdit = (encodedId: string) => {
    if (busy || !onUpdateCategory) return;
    const rawId = decode(encodedId);
    if (isProtectedCategory(rawId)) return;
    const node = tree.nodes.find(item => item.id === rawId);
    if (!node) return;
    setEditing({ mode: 'edit', id: node.id, parentId: node.parentId });
    setName(node.name);
    setParentId(node.parentId || '');
    setDialogError('');
  };

  const submitDialog = async () => {
    const trimmed = name.trim();
    if (!editing || !trimmed || busy) return;
    setSaving(true);
    setDialogError('');
    try {
      const nextParent = parentId.trim() || null;
      if (editing.mode === 'new') {
        if (!onCreateCategory) return;
        await onCreateCategory(trimmed, nextParent);
        setEditing(null);
        onSelect({ category: trimmed, unclassified: false });
      } else {
        if (!onUpdateCategory) return;
        const patch: { name?: string; parentId?: string | null } = {};
        if (trimmed !== editing.id) patch.name = trimmed;
        if (nextParent !== editing.parentId) patch.parentId = nextParent;
        if (Object.keys(patch).length > 0) {
          await onUpdateCategory(editing.id, patch);
        }
        setEditing(null);
        if (selected === editing.id && trimmed !== editing.id) {
          onSelect({ category: trimmed, unclassified: false });
        }
      }
    } catch (cause) {
      setDialogError(cause instanceof Error ? cause.message : t('保存文件夹失败'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (encodedId: string) => {
    if (busy || !onDeleteCategory) return;
    const rawId = decode(encodedId);
    if (isProtectedCategory(rawId)) return;
    const node = tree.nodes.find(item => item.id === rawId);
    if (!node) return;
    const message = t('仅删除文件夹，里面的组合与子文件夹都会保留。');
    const title = t('删除文件夹「{0}」？', [node.name]);
    const confirmed = confirmAction
      ? await confirmAction({ title, message, confirmLabel: t('删除文件夹'), cancelLabel: t('取消'), tone: 'danger' })
      : (typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(`${title}\n${message}`) : false);
    if (!confirmed) return;
    setSaving(true);
    try {
      await onDeleteCategory(rawId);
      if (selected === rawId) onSelect({ category: null, unclassified: false });
    } catch (cause) {
      notify?.(cause instanceof Error ? cause.message : t('删除文件夹失败'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const moveFolder = async (encodedId: string, encodedParentId: string | null) => {
    if (busy || !onUpdateCategory) return;
    const rawId = decode(encodedId);
    if (isProtectedCategory(rawId)) return;
    const targetParentId = encodedParentId ? decode(encodedParentId) : null;
    setSaving(true);
    try {
      await onUpdateCategory(rawId, { parentId: targetParentId });
    } catch (cause) {
      notify?.(cause instanceof Error ? cause.message : t('保存文件夹失败'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const dropCombinations = (event: React.DragEvent, targetId: string) => {
    if (!event.dataTransfer.types.includes(PROMPT_LIBRARY_COMBINATION_DRAG_TYPE)) return;
    event.preventDefault();
    setDragOver(null);
    if (busy || !folderIds.has(targetId) || !onMoveCombinationsToCategory) return;
    try {
      const parsed: unknown = JSON.parse(event.dataTransfer.getData(PROMPT_LIBRARY_COMBINATION_DRAG_TYPE));
      if (Array.isArray(parsed)) {
        const validIds = parsed.filter((item): item is string => typeof item === 'string' && validCombinationIds.has(item));
        if (validIds.length) {
          void Promise.resolve(onMoveCombinationsToCategory(validIds, targetId)).catch(cause => {
            notify?.(cause instanceof Error ? cause.message : t('保存文件夹失败'), 'error');
          });
        }
      }
    } catch { /* 忽略非组合条目拖拽载荷 */ }
  };

  return <>
    <DirectoryTreeNavigation
      id={id}
      label={t('组合文件夹导航')}
      title={t('文件夹')}
      selectLabel={t('选择文件夹')}
      createLabel={t('新建文件夹')}
      renameLabel={t('编辑文件夹')}
      deleteLabel={t('删除文件夹')}
      nodes={nodes}
      selectedId={selected !== null ? encode(selected) : unclassified ? '' : '*'}
      onSelect={value => onSelect({ category: value.startsWith('category:') ? decode(value) : null, unclassified: value === '' })}
      expanded={expanded}
      disabled={disabled}
      actionDisabled={busy}
      onRequestClose={onRequestClose}
      onCreate={onCreateCategory ? openNew : undefined}
      onRename={onUpdateCategory && canEditSelected ? openEdit : undefined}
      onDelete={onDeleteCategory && canEditSelected ? (encodedId => { void remove(encodedId); }) : undefined}
      onMove={onUpdateCategory ? ((encodedId, encodedParentId) => { void moveFolder(encodedId, encodedParentId); }) : undefined}
      preferenceKey="nai-prompt-library-combination-category-branches"
      counts={counts}
      totalCount={countsPending && !entries.length ? '—' : entries.length}
      unclassifiedCount={countsPending && !uncategorized ? '—' : uncategorized}
      nodeProps={value => {
        if (!value.startsWith('category:')) return {};
        const rawId = decode(value);
        const protectedNode = isProtectedCategory(rawId);
        return {
          'aria-label': t('文件夹「{0}」', [rawId]),
          ...(protectedNode ? { draggable: false } : {}),
          ...(onMoveCombinationsToCategory ? {
            onDragOver: event => {
              if (!busy && folderIds.has(rawId) && event.dataTransfer.types.includes(PROMPT_LIBRARY_COMBINATION_DRAG_TYPE)) {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'link';
                setDragOver(value);
              }
            },
            onDragLeave: () => setDragOver(current => (current === value ? null : current)),
            onDrop: event => dropCombinations(event, rawId),
            className: dragOver === value ? 'ring-2 ring-indigo-500' : '',
          } : {}),
        };
      }}
    />
    {editing && (
      <DirectoryNodeDialog
        title={editing.mode === 'new' ? '新建文件夹' : '编辑文件夹'}
        nodes={tree.nodes}
        name={name}
        parentId={parentId}
        editingId={editing.mode === 'edit' ? editing.id : undefined}
        nameLabel={t('文件夹名称')}
        parentLabel={t('上级文件夹')}
        maxLength={60}
        busy={saving}
        disabled={disabled}
        error={dialogError}
        onNameChange={setName}
        onParentChange={setParentId}
        onSubmit={submitDialog}
        onClose={() => { if (!saving) setEditing(null); }}
      />
    )}
  </>;
}

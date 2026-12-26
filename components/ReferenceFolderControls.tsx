import React, { useEffect, useMemo, useState } from 'react';
import { t } from '../services/i18n';
import { createUuid } from '../services/id';
import {
  getReferenceFolderIds, referenceFolderTree, removeReferenceFolder, updateReferenceFolderMemberships,
  type ReferenceFolder,
} from '../services/referenceFolders';
import type { useReferenceFolders } from '../services/useReferenceFolders';
import { DirectoryNodeDialog } from './DirectoryNodeDialog';
import { DirectoryTreeChecklist } from './DirectoryTreeChecklist';
import { CloseButton, ToolbarButton } from './DesignSystem';
import { useConfirmDialog } from './ConfirmDialog';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { useMobileHistoryLayer } from './MobileUI';
import { ImageActivityContext } from './SmartImage';
import { isTopmostModal, useModalA11y } from './useModalA11y';

type Store = ReturnType<typeof useReferenceFolders>;
type Notify = (message: string, type?: 'success' | 'error') => void;

/** 「全部目录」与「未归类」用两个不可能与真实目录 id 冲突的保留值。 */
export const REFERENCE_FOLDER_ALL = '*';
export const REFERENCE_FOLDER_NONE = '';

export function ReferenceFolderFilter({ store, value, onChange, disabled = false }: { store: Store; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const tree = useMemo(() => referenceFolderTree(store.state.folders), [store.state.folders]);
  return <select
    aria-label={t('按目录筛选')}
    value={value}
    disabled={disabled || !store.ready}
    onChange={event => onChange(event.target.value)}
    className="h-9 min-w-32 rounded-xl border border-gray-200 bg-transparent px-2 text-xs dark:border-gray-800"
  >
    <option value={REFERENCE_FOLDER_ALL}>{t('全部目录')}</option>
    <option value={REFERENCE_FOLDER_NONE}>{t('未归类')}</option>
    {tree.map(node => <option key={node.id} value={node.id}>{`${'　'.repeat(node.depth)}${node.name}`}</option>)}
  </select>;
}

type FolderDialogProps = { store: Store; onClose: () => void; notify: Notify };

/** 整理目录可从漫画选择器打开，脱离图库的裁剪区域，与新建目录按打开顺序叠放。 */
export function ReferenceFolderDialog({ open, ...props }: FolderDialogProps & { open: boolean }) {
  return open ? <ImagePreviewPortal><FolderDialogContent {...props} /></ImagePreviewPortal> : null;
}

function FolderDialogContent({ store, onClose, notify }: FolderDialogProps) {
  const [editing, setEditing] = useState<ReferenceFolder | 'new' | null>(null);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const confirm = useConfirmDialog();
  const busy = store.busy;
  const blocked = busy || !store.ready || Boolean(store.error);
  const tree = useMemo(() => referenceFolderTree(store.state.folders), [store.state.folders]);

  const active = React.useContext(ImageActivityContext);
  const dialog = useModalA11y<HTMLDivElement>(active);
  const requestClose = useMobileHistoryLayer(active, () => {
    if (busy || !isTopmostModal(dialog.current)) return false;
    onClose();
  }, 'reference-folders');
  useEffect(() => {
    if (!active) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || !isTopmostModal(dialog.current)) return;
      event.preventDefault();
      if (!busy) requestClose();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [active, busy, dialog, requestClose]);

  const submit = async () => {
    if (!editing) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    const folders = editing === 'new'
      ? [...store.state.folders, { id: createUuid(), name: trimmed, parentId: parentId || null }]
      : store.state.folders.map(folder => folder.id === editing.id ? { ...folder, name: trimmed, parentId: parentId || null } : folder);
    try { await store.save({ ...store.state, folders }); setEditing(null); setName(''); setParentId(''); notify(t('目录已保存'), 'success'); }
    catch (error: any) { notify(error?.message || t('目录保存失败'), 'error'); }
  };

  const remove = async (folder: ReferenceFolder) => {
    if (!await confirm({ title: t('删除目录「{0}」？', [folder.name]), message: t('只删除目录本身，里面的参考图会保留并变成未归类。'), confirmLabel: t('删除'), tone: 'danger' })) return;
    try { await store.save(removeReferenceFolder(store.state, folder.id)); notify(t('目录已删除'), 'success'); }
    catch (error: any) { notify(error?.message || t('目录删除失败'), 'error'); }
  };

  return <>
    <div hidden={!active} className={active ? 'fixed inset-0 z-[2100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm' : 'hidden'} onMouseDown={event => { if (event.target === event.currentTarget && !busy && isTopmostModal(dialog.current)) requestClose(); }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-label={t('整理参考目录')} className="appearance-panel max-h-[80dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-900">
        <div className="mb-4 flex items-center justify-between"><h2 className="font-bold">{t('整理参考目录')}</h2><CloseButton disabled={busy} onClick={requestClose} /></div>
        {store.error && <p role="alert" className="mb-3 text-xs text-red-600">{store.error}</p>}
        <div className="space-y-1">{tree.map(node => <div key={node.id} className="flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-gray-50 dark:hover:bg-gray-800" style={{ paddingLeft: `${8 + node.depth * 16}px` }}>
          <span className="min-w-0 flex-1 truncate text-sm">{node.name}</span>
          <button type="button" disabled={blocked} onClick={() => { setEditing(node); setName(node.name); setParentId(node.parentId || ''); }} className="mobile-touch shrink-0 px-2 text-xs text-gray-500 disabled:opacity-40">{t('重命名')}</button>
          <button type="button" disabled={blocked} onClick={() => void remove(node)} className="mobile-touch shrink-0 px-2 text-xs text-red-600 disabled:opacity-40">{t('删除')}</button>
        </div>)}{!tree.length && <p className="py-6 text-center text-xs text-gray-500">{t('还没有目录，先新建一个')}</p>}</div>
        <ToolbarButton tone="primary" disabled={blocked} onClick={() => { setEditing('new'); setName(''); setParentId(''); }} className="mobile-touch mt-4 w-full">{t('新建目录')}</ToolbarButton>
      </div>
    </div>
    {editing && <DirectoryNodeDialog
      title={editing === 'new' ? '新建目录' : '重命名目录'}
      nodes={store.state.folders}
      name={name}
      parentId={parentId}
      editingId={editing === 'new' ? undefined : editing.id}
      busy={busy}
      disabled={blocked}
      onNameChange={setName}
      onParentChange={setParentId}
      onSubmit={submit}
      onClose={() => setEditing(null)}
    />}
  </>;
}

/** 详情页把某张参考放进一个或多个目录：与风格串一致，多归属即时保存。 */
export function ReferenceFolderChecklist({ store, assetId, notify }: { store: Store; assetId: string; notify: Notify }) {
  const selectedIds = getReferenceFolderIds(store.state, assetId);
  const toggle = async (id: string, checked: boolean) => {
    try { await store.save(updateReferenceFolderMemberships(store.state, [assetId], { [id]: checked })); }
    catch (error: any) { notify(error?.message || t('目录保存失败'), 'error'); }
  };
  return <DirectoryTreeChecklist
    nodes={store.state.folders}
    selectedIds={selectedIds}
    onToggle={(id, checked) => void toggle(id, checked)}
    disabled={store.busy || !store.ready || Boolean(store.error)}
    label={t('所在目录')}
    collapsible
  />;
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookmarkPlus,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  LayoutGrid,
  Pencil,
  Pin,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import type { ComicPageDraft } from '../../services/comic/comicTypes';
import type { ComicTemplateScope } from '../../services/comic/comicGeometry';
import type { ComicCustomTemplate, ComicTemplateLibraryPrefs } from '../../services/comic/comicCustomTemplates';
import { CloseButton, SegmentedControl } from '../DesignSystem';
import { SETTINGS_BTN_PRIMARY, SETTINGS_INPUT_CLASS } from '../SettingsUI';
import { isTopmostModal, useModalA11y } from '../useModalA11y';
import {
  ComicTemplatePreview,
  getBuiltinTemplatePreviewPanels,
  toPreviewPanelsFromCustom,
} from './ComicTemplatePreview';
import { buildComicTemplateLibraryEntries, type ComicTemplateLibraryEntry } from './comicTemplateLibraryView';

type TemplateSourceFilter = 'all' | 'custom' | 'builtin';

export interface ComicTemplateManagerModalProps {
  open: boolean;
  draft: ComicPageDraft;
  customTemplates: ComicCustomTemplate[];
  templatePrefs: ComicTemplateLibraryPrefs;
  isSpread: boolean;
  scope: ComicTemplateScope;
  onScopeChange: (scope: ComicTemplateScope) => void;
  onClose: () => void;
  onApplyBuiltin: (templateId: string, scope: ComicTemplateScope) => void;
  onApplyCustom: (templateId: string, scope: ComicTemplateScope) => void;
  onSaveCurrent: (label: string) => void;
  onRenameCustom: (templateId: string, label: string) => void;
  onOverwriteCustom: (templateId: string) => void;
  onDuplicateBuiltin: (templateId: string) => void;
  onDuplicateCustom: (templateId: string) => void;
  onDeleteCustom: (templateId: string) => void;
  onTogglePin: (templateId: string) => void;
  onToggleHide: (templateId: string) => void;
  onRestoreAllHidden: () => void;
  onImportJson: (file: File) => void | Promise<void>;
  onExportJson: () => void | Promise<void>;
}

const ACTION_BUTTON_CLASS =
  'inline-flex h-6 w-6 flex-none items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100';

const HEADER_TOOL_BUTTON_CLASS =
  'inline-flex h-7 flex-none items-center gap-1 whitespace-nowrap rounded-lg border border-gray-200 bg-white px-2 text-meta font-semibold text-gray-700 transition-colors hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800/80 dark:text-gray-200 dark:hover:border-gray-600 dark:hover:bg-gray-800';

export const ComicTemplateManagerModal: React.FC<ComicTemplateManagerModalProps> = ({
  open,
  draft,
  customTemplates,
  templatePrefs,
  isSpread,
  scope,
  onScopeChange,
  onClose,
  onApplyBuiltin,
  onApplyCustom,
  onSaveCurrent,
  onRenameCustom,
  onOverwriteCustom,
  onDuplicateBuiltin,
  onDuplicateCustom,
  onDeleteCustom,
  onTogglePin,
  onToggleHide,
  onRestoreAllHidden,
  onImportJson,
  onExportJson,
}) => {
  useLanguage();
  const dialogRef = useModalA11y<HTMLDivElement>(open, { initialFocus: 'container' });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevOpenRef = useRef(false);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<TemplateSourceFilter>('all');
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');

  const entries = useMemo(
    () => buildComicTemplateLibraryEntries(customTemplates, templatePrefs),
    [customTemplates, templatePrefs],
  );
  const hiddenCount = entries.filter(entry => entry.hidden).length;

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open || wasOpen) return;
    setSearch('');
    setSourceFilter('all');
    setNewName('');
    setEditingId(null);
    setEditingLabel('');
  }, [open]);

  useEffect(() => {
    if (editingId && !customTemplates.some(item => item.id === editingId)) {
      setEditingId(null);
      setEditingLabel('');
    }
  }, [customTemplates, editingId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (!isTopmostModal(dialogRef.current)) return;
      event.preventDefault();
      if (editingId) {
        setEditingId(null);
        setEditingLabel('');
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, editingId, onClose, dialogRef]);

  if (!open) return null;

  const currentPanelCount = draft.creationMode === 'ai-page' ? draft.aiPage.guidePanels.length : draft.panels.length;

  const submitNewTemplate = () => {
    const fallback = `${draft.title || t('自定义分镜')} (${t('{0} 格', [currentPanelCount])})`;
    onSaveCurrent(newName.trim() || fallback);
    setNewName('');
  };

  const beginRename = (entry: ComicTemplateLibraryEntry) => {
    if (entry.kind !== 'custom') return;
    setEditingId(entry.id);
    setEditingLabel(entry.label);
  };

  const commitRename = () => {
    if (!editingId) return;
    const label = editingLabel.trim();
    if (label) onRenameCustom(editingId, label);
    setEditingId(null);
    setEditingLabel('');
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditingLabel('');
  };

  const applyEntry = (entry: ComicTemplateLibraryEntry) => {
    if (entry.kind === 'builtin') onApplyBuiltin(entry.id, scope);
    else onApplyCustom(entry.id, scope);
    onClose();
  };

  const normalizedSearch = search.trim().toLowerCase();
  const filteredEntries = entries.filter(entry => {
    if (sourceFilter === 'custom' && entry.kind !== 'custom') return false;
    if (sourceFilter === 'builtin' && entry.kind !== 'builtin') return false;
    if (!normalizedSearch) return true;
    const label = t(entry.label).toLowerCase();
    const description = entry.kind === 'builtin' ? t(entry.builtin.description).toLowerCase() : '';
    return label.includes(normalizedSearch)
      || entry.label.toLowerCase().includes(normalizedSearch)
      || description.includes(normalizedSearch);
  });

  const renderCard = (entry: ComicTemplateLibraryEntry) => {
    const displayLabel = t(entry.label);
    const pinned = entry.pinned;
    const hidden = entry.hidden;
    const isCustom = entry.kind === 'custom';
    const isEditing = isCustom && editingId === entry.id;
    const previewPanels = entry.kind === 'custom'
      ? toPreviewPanelsFromCustom(entry.custom.panels)
      : getBuiltinTemplatePreviewPanels(entry.builtin);
    const pinLabel = pinned ? t('取消置顶 {0}', [displayLabel]) : t('置顶 {0}', [displayLabel]);
    const hideLabel = hidden ? t('显示 {0}', [displayLabel]) : t('隐藏 {0}', [displayLabel]);
    const copyLabel = t('复制为自定义 {0}', [displayLabel]);
    return (
      <article
        key={`${entry.kind}:${entry.id}`}
        data-template-id={entry.id}
        className={`flex flex-col gap-2 rounded-xl border border-gray-200/90 bg-white p-2 text-center transition-colors dark:border-gray-700/80 dark:bg-gray-800/80 ${hidden ? 'opacity-60' : ''} ${pinned ? 'border-indigo-300/80 dark:border-indigo-700/70' : ''}`}
      >
        <button
          type="button"
          aria-label={t('套用模板 {0}', [displayLabel])}
          title={entry.kind === 'builtin' ? t(entry.builtin.description) : displayLabel}
          onClick={() => applyEntry(entry)}
          className="flex h-24 w-full items-center justify-center rounded-lg bg-gray-50/60 p-1.5 transition-colors hover:bg-indigo-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-gray-900/40 dark:hover:bg-indigo-950/30"
        >
          <ComicTemplatePreview panels={previewPanels} className="h-20 w-auto" />
        </button>

        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-1">
            {isEditing ? (
              <>
                <input
                  autoFocus
                  type="text"
                  aria-label={t('模板名称')}
                  value={editingLabel}
                  onChange={event => setEditingLabel(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      event.stopPropagation();
                      commitRename();
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      event.stopPropagation();
                      cancelRename();
                    }
                  }}
                  className="h-6 min-w-0 flex-1 rounded-md border border-indigo-400 bg-white px-1.5 text-meta text-gray-900 outline-none focus:border-indigo-500 dark:border-indigo-500 dark:bg-gray-950 dark:text-gray-100"
                />
                <button
                  type="button"
                  aria-label={t('保存名称')}
                  title={t('保存名称')}
                  onClick={commitRename}
                  className={ACTION_BUTTON_CLASS}
                >
                  <Check className="h-3 w-3" aria-hidden="true" />
                </button>
              </>
            ) : (
              <span
                title={displayLabel}
                className="min-w-0 flex-1 truncate text-left text-xs font-semibold text-gray-800 dark:text-gray-100"
              >
                {displayLabel}
              </span>
            )}
            {entry.pinned && (
              <span
                title={t('已置顶')}
                aria-label={t('已置顶')}
                className="inline-flex h-4 w-4 flex-none items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                <Pin className="h-3 w-3 fill-current" aria-hidden="true" />
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1 text-micro text-gray-500 dark:text-gray-400">
            <span className="tabular-nums">{t('{0} 格', [entry.panelCount])}</span>
            <span className={`rounded px-1 py-px font-medium ${isCustom ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300' : 'bg-gray-100 text-gray-500 dark:bg-gray-700/70 dark:text-gray-300'}`}>
              {isCustom ? t('自定义') : t('内置')}
            </span>
            {hidden && (
              <span className="rounded bg-amber-50 px-1 py-px font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                {t('已隐藏')}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-0.5 border-t border-gray-100 pt-1 dark:border-gray-700/70">
          <button
            type="button"
            title={pinLabel}
            aria-label={pinLabel}
            onClick={() => onTogglePin(entry.id)}
            className={`${ACTION_BUTTON_CLASS} ${pinned ? 'text-indigo-600 dark:text-indigo-300' : ''}`}
          >
            <Pin className={`h-3.5 w-3.5 ${pinned ? 'fill-current' : ''}`} aria-hidden="true" />
          </button>
          <button
            type="button"
            title={hideLabel}
            aria-label={hideLabel}
            onClick={() => onToggleHide(entry.id)}
            className={ACTION_BUTTON_CLASS}
          >
            {hidden ? <Eye className="h-3.5 w-3.5" aria-hidden="true" /> : <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
          </button>
          <button
            type="button"
            title={copyLabel}
            aria-label={copyLabel}
            onClick={() => {
              if (entry.kind === 'builtin') onDuplicateBuiltin(entry.id);
              else onDuplicateCustom(entry.id);
            }}
            className={ACTION_BUTTON_CLASS}
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          {isCustom && (
            <>
              <button
                type="button"
                title={t('用当前页覆盖 {0}', [displayLabel])}
                aria-label={t('用当前页覆盖 {0}', [displayLabel])}
                onClick={() => onOverwriteCustom(entry.id)}
                className={ACTION_BUTTON_CLASS}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                title={t('重命名 {0}', [displayLabel])}
                aria-label={t('重命名 {0}', [displayLabel])}
                onClick={() => beginRename(entry)}
                className={ACTION_BUTTON_CLASS}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                title={t('删除自定义模板 {0}', [displayLabel])}
                aria-label={t('删除自定义模板 {0}', [displayLabel])}
                onClick={() => onDeleteCustom(entry.id)}
                className={`${ACTION_BUTTON_CLASS} hover:text-red-600 dark:hover:text-red-400`}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </article>
    );
  };

  const content = (
    <div
      className="fixed inset-0 z-[2100] flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('分镜模板管理')}
        onClick={event => event.stopPropagation()}
        className="appearance-panel flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900"
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-200/80 px-4 py-3 dark:border-gray-800/80">
          <div className="flex min-w-0 items-center gap-2">
            <LayoutGrid className="h-4 w-4 flex-none text-indigo-500" aria-hidden="true" />
            <h2 className="whitespace-nowrap text-sm font-bold text-gray-900 dark:text-gray-100">
              {t('分镜模板管理')}
            </h2>
            <span className="whitespace-nowrap rounded-full bg-gray-100 px-2 py-0.5 text-micro font-semibold tabular-nums text-gray-600 dark:bg-gray-800 dark:text-gray-300">
              {t('自定义 {0} · 内置 {1}', [customTemplates.length, entries.filter(entry => entry.kind === 'builtin').length])}
            </span>
          </div>

          {isSpread && (
            <SegmentedControl
              mode="buttons"
              size="sm"
              ariaLabel={t('对开页区域')}
              value={scope}
              onChange={onScopeChange}
              options={[
                { value: 'full', label: '整页' },
                { value: 'left', label: '左半' },
                { value: 'right', label: '右半' },
              ]}
            />
          )}

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <label className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-400" aria-hidden="true" />
              <input
                type="text"
                aria-label={t('搜索模板')}
                placeholder={t('搜索模板…')}
                value={search}
                onChange={event => setSearch(event.target.value)}
                className={`${SETTINGS_INPUT_CLASS} h-7! w-32! pl-7! pr-2! text-meta sm:w-44!`}
              />
            </label>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={HEADER_TOOL_BUTTON_CLASS}
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
              {t('导入')}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              aria-label={t('导入模板 JSON')}
              className="hidden"
              onChange={event => {
                const file = event.target.files?.[0];
                event.currentTarget.value = '';
                if (file) void onImportJson(file);
              }}
            />
            <button
              type="button"
              onClick={() => void onExportJson()}
              className={HEADER_TOOL_BUTTON_CLASS}
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              {t('导出')}
            </button>
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={onRestoreAllHidden}
                className="inline-flex h-7 flex-none items-center whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-2 text-meta font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-950/60"
              >
                {t('全部显示')}
              </button>
            )}
            <CloseButton size="sm" onClick={onClose} />
          </div>
        </div>

        <div className="flex items-center gap-1.5 border-b border-gray-200/70 px-4 py-2 dark:border-gray-800/70">
          <input
            type="text"
            aria-label={t('自定义模板名称')}
            value={newName}
            onChange={event => setNewName(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submitNewTemplate();
              }
            }}
            placeholder={t('输入名称，将当前页面存为模板…')}
            className={`${SETTINGS_INPUT_CLASS} h-8! flex-1!`}
          />
          <button
            data-appearance="control"
            data-tone="primary"
            type="button"
            onClick={submitNewTemplate}
            className={`${SETTINGS_BTN_PRIMARY} h-8! min-h-8! px-2.5!`}
          >
            <BookmarkPlus className="h-3 w-3" aria-hidden="true" />
            {t('存为新模板')}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-gray-200/70 px-4 py-2 dark:border-gray-800/70">
          <SegmentedControl
            mode="buttons"
            size="sm"
            ariaLabel={t('模板来源')}
            value={sourceFilter}
            onChange={setSourceFilter}
            options={[
              { value: 'all', label: '全部' },
              { value: 'custom', label: <>{t('自定义')} ({customTemplates.length})</> },
              { value: 'builtin', label: <>{t('内置')} ({entries.filter(entry => entry.kind === 'builtin').length})</> },
            ]}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {filteredEntries.length === 0 ? (
            <div className="flex min-h-24 items-center justify-center rounded-xl border border-dashed border-gray-200 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
              {t('没有符合条件的模板')}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {filteredEntries.map(renderCard)}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return content;
  return createPortal(content, document.body);
};

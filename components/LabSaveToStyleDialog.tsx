import React, { useEffect, useMemo, useState } from 'react';
import { Check, Layers, LoaderCircle, Plus } from 'lucide-react';
import { t, useLanguage } from '../services/i18n';
import type { LocalGenItem, PromptChain } from '../types';
import { CloseButton, ToolbarSearch } from './DesignSystem';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { SmartImage } from './SmartImage';
import { useMobileHistoryLayer } from './MobileUI';
import { isTopmostModal, useModalA11y } from './useModalA11y';
import { isPlaygroundChainId } from '../services/workspaceTabs';

export interface LabSaveToStyleSelection {
  mode: 'create' | 'merge';
  name: string;
  targetChainId?: string;
  linkImageIds: string[];
  updateExistingParams: boolean;
}

interface LabSaveToStyleDialogProps {
  open: boolean;
  defaultName: string;
  trialImages: LocalGenItem[];
  defaultSelectedIds: string[];
  coverImageId?: string;
  chains: PromptChain[];
  busy?: boolean;
  onConfirm: (selection: LabSaveToStyleSelection) => void | Promise<void>;
  onClose: () => void;
}

/** 实验室/草稿「存为风格串」弹窗：支持新建并打包试跑图，或直接归入已有风格串。 */
export const LabSaveToStyleDialog: React.FC<LabSaveToStyleDialogProps> = ({
  open,
  defaultName,
  trialImages,
  defaultSelectedIds,
  coverImageId,
  chains,
  busy = false,
  onConfirm,
  onClose,
}) => {
  useLanguage();
  const [mode, setMode] = useState<'create' | 'merge'>('create');
  const [name, setName] = useState(defaultName);
  const [selectedIds, setSelectedIds] = useState<string[]>(defaultSelectedIds);
  const [query, setQuery] = useState('');
  const [targetChainId, setTargetChainId] = useState('');
  const [updateExistingParams, setUpdateExistingParams] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useModalA11y<HTMLDivElement>(open);

  useMobileHistoryLayer(open, onClose, 'modal');

  useEffect(() => {
    if (!open) return;
    setMode('create');
    setName(defaultName);
    setSelectedIds(defaultSelectedIds);
    setQuery('');
    setTargetChainId('');
    setUpdateExistingParams(false);
  }, [open, defaultName, defaultSelectedIds]);

  const isWorking = busy || submitting;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isWorking || !isTopmostModal(dialogRef.current)) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialogRef, isWorking, onClose, open]);

  const styleChains = useMemo(
    () => chains
      .filter(chain => (chain.type || 'style') === 'style' && !isPlaygroundChainId(chain.id))
      .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)),
    [chains],
  );

  const filteredChains = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return styleChains;
    return styleChains.filter(chain =>
      chain.name.toLocaleLowerCase().includes(needle)
      || (chain.tags || []).some(tag => tag.toLocaleLowerCase().includes(needle))
      || (chain.basePrompt || '').toLocaleLowerCase().includes(needle),
    );
  }, [query, styleChains]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allTrialIds = useMemo(() => trialImages.map(item => item.id), [trialImages]);

  if (!open) return null;

  const toggleImage = (id: string) => {
    if (isWorking) return;
    setSelectedIds(current => (current.includes(id) ? current.filter(item => item !== id) : [...current, id]));
  };

  const canSubmit = !isWorking && (
    mode === 'create'
      ? Boolean(name.trim())
      : Boolean(targetChainId && (selectedIds.length > 0 || updateExistingParams))
  );

  const handleSubmit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      await onConfirm({
        mode,
        name: name.trim(),
        targetChainId: mode === 'merge' ? targetChainId : undefined,
        linkImageIds: selectedIds,
        updateExistingParams: mode === 'merge' ? updateExistingParams : false,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ImagePreviewPortal>
      <div
        className="fixed inset-0 z-[1350] flex items-center justify-center bg-black/55 p-4"
        onClick={() => { if (!isWorking) onClose(); }}
      >
        <form
          ref={dialogRef as unknown as React.RefObject<HTMLFormElement>}
          role="dialog"
          aria-modal="true"
          aria-label={t('存为风格串')}
          onSubmit={event => { void handleSubmit(event); }}
          onClick={event => event.stopPropagation()}
          className="appearance-panel flex max-h-[86dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900"
        >
          <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
            <div className="inline-flex rounded-xl bg-gray-100 p-0.5 dark:bg-gray-800/90" role="tablist" aria-label={t('保存方式')}>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'create'}
                onClick={() => setMode('create')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${mode === 'create' ? 'bg-white text-indigo-600 shadow-xs dark:bg-gray-900 dark:text-indigo-300' : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'}`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('存为新风格串')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'merge'}
                onClick={() => setMode('merge')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${mode === 'merge' ? 'bg-white text-indigo-600 shadow-xs dark:bg-gray-900 dark:text-indigo-300' : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'}`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('归入已有风格串')}</span>
              </button>
            </div>
            <CloseButton onClick={() => { if (!isWorking) onClose(); }} label={t('关闭')} />
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
            {mode === 'create' ? (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="lab-save-style-name" className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                  {t('名称')}
                </label>
                <input
                  id="lab-save-style-name"
                  type="text"
                  value={name}
                  onChange={event => setName(event.target.value)}
                  placeholder={t('输入风格串名称')}
                  autoFocus
                  className="h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                />
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                <ToolbarSearch
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  placeholder={t('搜索风格串名称、标签或提示词…')}
                  aria-label={t('搜索目标风格串')}
                  containerClassName="w-full !max-w-none"
                />
                <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-gray-200/80 p-1.5 dark:border-gray-800">
                  {styleChains.length === 0 ? (
                    <p className="py-6 text-center text-xs text-gray-500 dark:text-gray-400">{t('还没有已保存的风格串')}</p>
                  ) : filteredChains.length === 0 ? (
                    <p className="py-6 text-center text-xs text-gray-500 dark:text-gray-400">{t('没有匹配的风格串')}</p>
                  ) : filteredChains.map(chain => {
                    const selected = targetChainId === chain.id;
                    return (
                      <button
                        key={chain.id}
                        type="button"
                        onClick={() => setTargetChainId(chain.id)}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition ${selected ? 'bg-indigo-50 ring-1 ring-indigo-400/70 dark:bg-indigo-500/15 dark:ring-indigo-500/60' : 'hover:bg-gray-100/80 dark:hover:bg-gray-800/70'}`}
                      >
                        <div className="h-9 w-9 shrink-0 overflow-hidden rounded-md bg-gray-100 dark:bg-gray-800">
                          {chain.previewImage ? (
                            <SmartImage src={chain.previewImage} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-gray-400">
                              <Layers className="h-4 w-4" aria-hidden="true" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">{chain.name}</div>
                          {chain.tags && chain.tags.length > 0 && (
                            <div className="truncate text-[11px] text-gray-400 dark:text-gray-500">{chain.tags.slice(0, 3).join(' · ')}</div>
                          )}
                        </div>
                        {selected && <Check className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 self-start rounded-lg px-1 py-0.5 text-xs font-medium text-gray-700 dark:text-gray-300">
                  <input
                    type="checkbox"
                    checked={updateExistingParams}
                    onChange={event => setUpdateExistingParams(event.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800"
                  />
                  <span>{t('同时覆盖该风格串的提示词与参数')}</span>
                </label>
              </div>
            )}

            {trialImages.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">{t('带入试跑图')}</span>
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                      {selectedIds.length} / {trialImages.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setSelectedIds(allTrialIds)}
                      className="rounded-lg px-2 py-1 font-medium text-gray-600 transition hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                    >
                      {t('全选')}
                    </button>
                    {coverImageId && allTrialIds.includes(coverImageId) && (
                      <button
                        type="button"
                        onClick={() => setSelectedIds([coverImageId])}
                        className="rounded-lg px-2 py-1 font-medium text-gray-600 transition hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                      >
                        {t('仅当前图')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="rounded-lg px-2 py-1 font-medium text-gray-500 transition hover:bg-gray-100 hover:text-gray-800 dark:text-gray-500 dark:hover:bg-gray-800 dark:hover:text-gray-300"
                    >
                      {t('不带图')}
                    </button>
                  </div>
                </div>
                <div className="grid max-h-56 grid-cols-4 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-5">
                  {trialImages.map(item => {
                    const checked = selectedSet.has(item.id);
                    const isCover = coverImageId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleImage(item.id)}
                        aria-pressed={checked}
                        className={`group relative aspect-[2/3] overflow-hidden rounded-xl border-2 bg-gray-100 transition dark:bg-gray-800 ${checked ? 'border-indigo-500 ring-2 ring-indigo-500/25' : 'border-transparent opacity-65 hover:opacity-95'}`}
                      >
                        <SmartImage src={item.imageUrl} alt="" className="h-full w-full object-cover" />
                        <span
                          aria-hidden="true"
                          className={`absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full border shadow-xs transition ${checked ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-white/80 bg-black/40 text-transparent'}`}
                        >
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                        {isCover && (
                          <span className="absolute bottom-1 left-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                            {t('封面')}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-gray-200 px-4 py-3 dark:border-gray-800">
            <button
              type="button"
              disabled={isWorking}
              onClick={onClose}
              className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
            >
              {t('取消')}
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isWorking && <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>
                {mode === 'create'
                  ? (selectedIds.length > 0 ? t('存为风格串（带 {0} 张图）', [selectedIds.length]) : t('存为风格串'))
                  : (selectedIds.length > 0 ? t('归入风格串（{0} 张图）', [selectedIds.length]) : t('更新风格串'))}
              </span>
            </button>
          </div>
        </form>
      </div>
    </ImagePreviewPortal>
  );
};

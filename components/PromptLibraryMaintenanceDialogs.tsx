import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, Package, ScanSearch, Trash2, Upload, X } from 'lucide-react';
import type { PromptChain } from '../types';
import { t, useLanguage } from '../services/i18n';
import { downloadFile } from '../services/fileDownload';
import type { PromptLibraryTreeState } from '../services/promptLibraryDirectories';
import { getPromptEntryCopyText, librarySectionOf } from '../services/promptLibraryEntries';
import type { PromptPurposeId } from '../services/promptPurposes.mjs';
import {
  buildImportedCombinationData,
  buildPromptLibraryPackage,
  findPromptLibraryDuplicates,
  normalizePromptSignature,
  parsePromptLibraryPackage,
  resolveImportedFragmentDirectoryIds,
  type PromptLibraryMaintenanceScope,
  type PromptLibraryPackage,
} from '../services/promptLibraryMaintenance';
import { useConfirmDialog } from './ConfirmDialog';
import { EmptyState, IconButton, ToolbarButton } from './DesignSystem';
import { SmartImage } from './SmartImage';
import { useMobileHistoryLayer } from './MobileUI';
import { isTopmostModal, useModalA11y } from './useModalA11y';

export interface PromptLibraryDuplicatesDialogProps {
  open: boolean;
  chains: PromptChain[];
  initialScope?: PromptLibraryMaintenanceScope;
  onDeleteIds: (ids: string[]) => Promise<void>;
  onOpenEntry?: (chain: PromptChain) => void;
  notify: (message: string, type?: 'success' | 'error') => void;
  onClose: () => void;
}

export function PromptLibraryDuplicatesDialog({
  open,
  chains,
  initialScope = 'all',
  onDeleteIds,
  onOpenEntry,
  notify,
  onClose,
}: PromptLibraryDuplicatesDialogProps) {
  useLanguage();
  const confirm = useConfirmDialog();
  const dialogRef = useModalA11y<HTMLDivElement>(open);
  const [scope, setScope] = useState<PromptLibraryMaintenanceScope>(initialScope);
  const [keepChoice, setKeepChoice] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const requestClose = () => {
    if (busy) return false;
    onClose();
    return true;
  };
  useMobileHistoryLayer(open, requestClose, 'prompt-library-duplicates');

  useEffect(() => {
    if (!open) return;
    setScope(initialScope);
    setKeepChoice({});
  }, [open, initialScope]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && isTopmostModal(dialogRef.current)) {
        event.preventDefault();
        requestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, dialogRef]);

  const groups = useMemo(
    () => (open ? findPromptLibraryDuplicates(chains, scope) : []),
    [open, chains, scope],
  );

  const exactRemovableIds = useMemo(() => {
    const ids: string[] = [];
    for (const group of groups) {
      if (!group.exact) continue;
      const keepId = keepChoice[group.id] || group.recommendedKeepId;
      for (const item of group.items) {
        if (item.id !== keepId) ids.push(item.id);
      }
    }
    return ids;
  }, [groups, keepChoice]);

  const removeDuplicateIds = async (ids: string[], label: string) => {
    if (!ids.length || busy) return;
    if (!await confirm({
      title: t('确认清理重复项？'),
      message: t('{0}将删除 {1} 条重复记录，保留选中的主条目。', [label, ids.length]),
      confirmLabel: t('删除重复项'),
      tone: 'danger',
    })) return;
    setBusy(true);
    try {
      await onDeleteIds(ids);
      notify(t('已清理 {0} 条重复项', [ids.length]), 'success');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : t('清理重复项失败'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1250] flex items-center justify-center bg-black/45 p-3 backdrop-blur-sm"
      onMouseDown={event => {
        if (event.target === event.currentTarget && isTopmostModal(dialogRef.current)) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('查找重复项')}
        className="appearance-panel flex h-[min(84dvh,720px)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
          <ScanSearch className="h-5 w-5 text-indigo-500" />
          <h2 className="min-w-0 flex-1 truncate font-semibold">{t('查找重复项')}</h2>
          <div className="flex shrink-0 items-center gap-1 rounded-lg border border-gray-200/80 bg-gray-100/80 p-0.5 dark:border-gray-700 dark:bg-gray-950/60">
            {([
              ['all', t('全部')],
              ['items', t('片段')],
              ['saved', t('组合')],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                disabled={busy}
                onClick={() => setScope(value)}
                className={`mobile-touch rounded-md px-2.5 py-1 text-xs transition-colors ${
                  scope === value
                    ? 'bg-white font-semibold text-indigo-600 shadow-xs dark:bg-gray-800 dark:text-indigo-300'
                    : 'font-medium text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <IconButton label={t('关闭')} disabled={busy} onClick={requestClose}>
            <X />
          </IconButton>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {groups.length === 0 ? (
            <EmptyState
              className="min-h-60"
              icon={<ScanSearch aria-hidden="true" />}
              title={t('没有发现重复项')}
            />
          ) : groups.map(group => {
            const keepId = keepChoice[group.id] || group.recommendedKeepId;
            const dropIds = group.items.filter(item => item.id !== keepId).map(item => item.id);
            return (
              <section
                key={group.id}
                className="overflow-hidden rounded-xl border border-gray-200/80 bg-gray-50/50 dark:border-gray-800 dark:bg-gray-950/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200/70 px-3 py-2 dark:border-gray-800/80">
                  <div className="flex items-center gap-2 text-xs">
                    <span className={`rounded-full px-2 py-0.5 font-semibold ${
                      group.exact
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200'
                        : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-200'
                    }`}>
                      {group.exact ? t('完全相同') : t('相似度 {0}%', [Math.round(group.similarity * 100)])}
                    </span>
                    <span className="text-gray-500 dark:text-gray-400">
                      {t(group.scope === 'items' ? '片段' : '组合')} · {t('{0} 条', [group.items.length])}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !dropIds.length}
                    onClick={() => void removeDuplicateIds(dropIds, '')}
                    className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t('删除其余 {0} 条', [dropIds.length])}</span>
                  </button>
                </div>
                <div className="divide-y divide-gray-200/60 dark:divide-gray-800/70">
                  {group.items.map(item => {
                    const keeping = item.id === keepId;
                    const text = getPromptEntryCopyText(item);
                    return (
                      <div key={item.id} className="flex items-start gap-2.5 px-3 py-2.5">
                        <button
                          type="button"
                          disabled={busy}
                          aria-pressed={keeping}
                          onClick={() => setKeepChoice(current => ({ ...current, [group.id]: item.id }))}
                          className={`mobile-touch mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                            keeping
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-gray-300 bg-white text-transparent hover:border-gray-400 dark:border-gray-600 dark:bg-gray-900'
                          }`}
                          title={keeping ? t('保留此条') : t('切换为保留此条')}
                          aria-label={t('保留「{0}」', [item.name || t('未命名')])}
                        >
                          <Check className="h-3 w-3" />
                        </button>
                        {item.previewImage && (
                          <div className="h-12 w-9 shrink-0 overflow-hidden rounded-md border border-gray-200/80 bg-gray-100 dark:border-gray-700 dark:bg-gray-800">
                            <SmartImage src={item.previewImage} alt={item.name || ''} thumbnailVariant="thumb-240" className="h-full w-full object-cover" containerClassName="h-full w-full" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => { onOpenEntry?.(item); requestClose(); }}
                              className="truncate text-left text-xs font-semibold text-gray-900 hover:text-indigo-600 dark:text-gray-100 dark:hover:text-indigo-300"
                            >
                              {item.name || t('未命名')}
                            </button>
                            {keeping && (
                              <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-micro font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                {t('保留')}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-2 break-words font-mono text-micro text-gray-500 dark:text-gray-400">
                            {text}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-gray-200 px-4 py-3 dark:border-gray-800">
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {groups.length ? t('共 {0} 组重复', [groups.length]) : ''}
          </span>
          <div className="flex items-center gap-2">
            {exactRemovableIds.length > 0 && (
              <ToolbarButton
                tone="danger"
                disabled={busy}
                onClick={() => void removeDuplicateIds(exactRemovableIds, t('全部完全相同组'))}
              >
                <Trash2 />
                <span>{t('一键清理完全重复 ({0})', [exactRemovableIds.length])}</span>
              </ToolbarButton>
            )}
            <ToolbarButton disabled={busy} onClick={requestClose}>{t('关闭')}</ToolbarButton>
          </div>
        </footer>
      </div>
    </div>
  );
}

export interface PromptLibraryPackageDialogProps {
  open: boolean;
  chains: PromptChain[];
  directories?: PromptLibraryTreeState;
  onImportFragment?: (
    text: string,
    name: string,
    directoryIds: string[],
    purposes: PromptPurposeId[],
    negativePrompt?: string,
    bilingual?: string,
    description?: string,
  ) => Promise<string | void>;
  onImportCombination?: (data: Partial<PromptChain>) => Promise<string | void>;
  notify: (message: string, type?: 'success' | 'error') => void;
  onClose: () => void;
}

export function PromptLibraryPackageDialog({
  open,
  chains,
  directories,
  onImportFragment,
  onImportCombination,
  notify,
  onClose,
}: PromptLibraryPackageDialogProps) {
  useLanguage();
  const dialogRef = useModalA11y<HTMLDivElement>(open);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'export' | 'import'>('export');
  const [exportScope, setExportScope] = useState<PromptLibraryMaintenanceScope>('all');
  const [parsedPkg, setParsedPkg] = useState<PromptLibraryPackage | null>(null);
  const [fileName, setFileName] = useState('');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');

  const requestClose = () => {
    if (busy) return false;
    onClose();
    return true;
  };
  useMobileHistoryLayer(open, requestClose, 'prompt-library-package');

  useEffect(() => {
    if (!open) return;
    setError('');
    setProgress('');
    setParsedPkg(null);
    setFileName('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && isTopmostModal(dialogRef.current)) {
        event.preventDefault();
        requestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, dialogRef]);

  const counts = useMemo(() => {
    let items = 0;
    let saved = 0;
    for (const chain of chains) {
      const section = librarySectionOf(chain);
      if (section === 'items') items += 1;
      else if (section === 'saved') saved += 1;
    }
    return { items, saved, all: items + saved };
  }, [chains]);

  const existingSignatures = useMemo(() => {
    const fragmentSigs = new Set<string>();
    const comboSigs = new Set<string>();
    for (const chain of chains) {
      const section = librarySectionOf(chain);
      const sig = normalizePromptSignature(getPromptEntryCopyText(chain));
      if (!sig) continue;
      if (section === 'items') fragmentSigs.add(sig);
      else if (section === 'saved') comboSigs.add(sig);
    }
    return { fragmentSigs, comboSigs };
  }, [chains]);

  const importSummary = useMemo(() => {
    if (!parsedPkg) return null;
    let dupFragments = 0;
    let dupCombinations = 0;
    for (const item of parsedPkg.fragments) {
      if (existingSignatures.fragmentSigs.has(normalizePromptSignature(item.prompt))) dupFragments += 1;
    }
    for (const item of parsedPkg.combinations) {
      if (existingSignatures.comboSigs.has(normalizePromptSignature(item.prompt))) dupCombinations += 1;
    }
    return {
      fragments: parsedPkg.fragments.length,
      combinations: parsedPkg.combinations.length,
      dupFragments,
      dupCombinations,
    };
  }, [parsedPkg, existingSignatures]);

  const handleExport = async () => {
    if (busy) return;
    const pkg = buildPromptLibraryPackage(chains, exportScope, directories);
    if (!pkg.fragments.length && !pkg.combinations.length) {
      setError(t('当前范围内没有可导出的条目'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json;charset=utf-8' });
      await downloadFile(blob, `atelier-prompt-library-${stamp}.json`, undefined, { category: 'presets' });
      notify(t('已导出 {0} 条片段、{1} 条组合', [pkg.fragments.length, pkg.combinations.length]), 'success');
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('导出失败'));
    } finally {
      setBusy(false);
    }
  };

  const handleSelectFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const text = await file.text();
      const pkg = parsePromptLibraryPackage(text);
      setParsedPkg(pkg);
      setFileName(file.name);
    } catch (cause) {
      setParsedPkg(null);
      setFileName('');
      setError(cause instanceof Error ? cause.message : t('解析文件失败'));
    }
  };

  const handleImport = async () => {
    if (!parsedPkg || busy) return;
    setBusy(true);
    setError('');
    let importedFragments = 0;
    let importedCombinations = 0;
    let skipped = 0;
    try {
      const seenFrags = new Set(existingSignatures.fragmentSigs);
      const seenCombos = new Set(existingSignatures.comboSigs);
      const total = parsedPkg.fragments.length + parsedPkg.combinations.length;
      let done = 0;

      if (onImportFragment) {
        for (const item of parsedPkg.fragments) {
          done += 1;
          setProgress(`${done} / ${total}`);
          const sig = normalizePromptSignature(item.prompt);
          if (skipDuplicates && sig && seenFrags.has(sig)) {
            skipped += 1;
            continue;
          }
          const dirIds = resolveImportedFragmentDirectoryIds(item, directories);
          await onImportFragment(
            item.prompt,
            item.name,
            dirIds,
            item.purposes || [],
            item.negativePrompt,
            item.bilingual,
            item.description,
          );
          if (sig) seenFrags.add(sig);
          importedFragments += 1;
        }
      }

      if (onImportCombination) {
        for (const item of parsedPkg.combinations) {
          done += 1;
          setProgress(`${done} / ${total}`);
          const sig = normalizePromptSignature(item.prompt);
          if (skipDuplicates && sig && seenCombos.has(sig)) {
            skipped += 1;
            continue;
          }
          const data = buildImportedCombinationData(item);
          await onImportCombination(data);
          if (sig) seenCombos.add(sig);
          importedCombinations += 1;
        }
      }

      notify(
        skipped > 0
          ? t('导入完成：新增 {0} 片段、{1} 组合，跳过 {2} 条重复', [importedFragments, importedCombinations, skipped])
          : t('导入完成：新增 {0} 片段、{1} 组合', [importedFragments, importedCombinations]),
        'success',
      );
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('导入失败'));
    } finally {
      setBusy(false);
      setProgress('');
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1250] flex items-center justify-center bg-black/45 p-3 backdrop-blur-sm"
      onMouseDown={event => {
        if (event.target === event.currentTarget && isTopmostModal(dialogRef.current)) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('导入 / 导出提示词包')}
        className="appearance-panel flex max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
          <Package className="h-5 w-5 text-indigo-500" />
          <h2 className="min-w-0 flex-1 truncate font-semibold">{t('导入 / 导出提示词包')}</h2>
          <div className="grid shrink-0 grid-cols-2 gap-1 rounded-lg border border-gray-200/80 bg-gray-100/80 p-0.5 dark:border-gray-700 dark:bg-gray-950/60">
            {([
              ['export', t('导出')],
              ['import', t('导入')],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                disabled={busy}
                onClick={() => { setTab(key); setError(''); }}
                className={`mobile-touch rounded-md px-3 py-1 text-xs transition-colors ${
                  tab === key
                    ? 'bg-white font-semibold text-indigo-600 shadow-xs dark:bg-gray-800 dark:text-indigo-300'
                    : 'font-medium text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <IconButton label={t('关闭')} disabled={busy} onClick={requestClose}>
            <X />
          </IconButton>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm">
          {tab === 'export' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {([
                  ['all', t('全部'), counts.all],
                  ['items', t('仅片段'), counts.items],
                  ['saved', t('仅组合'), counts.saved],
                ] as const).map(([value, label, count]) => (
                  <button
                    key={value}
                    type="button"
                    disabled={busy}
                    onClick={() => setExportScope(value)}
                    className={`mobile-touch flex flex-col items-center justify-center rounded-xl border px-3 py-3 transition-colors ${
                      exportScope === value
                        ? 'border-indigo-500 bg-indigo-50/70 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-200'
                        : 'border-gray-200 bg-gray-50/60 text-gray-700 hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900/50 dark:text-gray-300'
                    }`}
                  >
                    <span className="text-xs font-semibold">{label}</span>
                    <span className="mt-1 text-lg font-bold tabular-nums">{count}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                aria-label={t('选择提示词包 JSON 文件')}
                className="hidden"
                onChange={event => {
                  const file = event.target.files?.[0];
                  event.currentTarget.value = '';
                  void handleSelectFile(file);
                }}
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={event => { event.preventDefault(); }}
                onDrop={event => {
                  event.preventDefault();
                  const file = event.dataTransfer.files?.[0];
                  if (file) void handleSelectFile(file);
                }}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 bg-gray-50/60 px-4 py-6 text-gray-500 transition-colors hover:border-indigo-400 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-950/40 dark:text-gray-400 dark:hover:border-indigo-500 dark:hover:text-indigo-300"
              >
                <Upload className="h-6 w-6" />
                <span className="text-xs font-medium">{fileName || t('选择或拖入 .json 提示词包')}</span>
              </button>

              {importSummary && (
                <div className="space-y-2.5 rounded-xl border border-gray-200/80 bg-gray-50/60 p-3 dark:border-gray-800 dark:bg-gray-950/40">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-gray-700 dark:text-gray-200">
                    <span>{t('片段')}：<strong className="tabular-nums">{importSummary.fragments}</strong></span>
                    <span>{t('组合')}：<strong className="tabular-nums">{importSummary.combinations}</strong></span>
                    {(importSummary.dupFragments + importSummary.dupCombinations) > 0 && (
                      <span className="text-amber-600 dark:text-amber-300">
                        {t('已存在重复：{0}', [importSummary.dupFragments + importSummary.dupCombinations])}
                      </span>
                    )}
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      disabled={busy}
                      onChange={event => setSkipDuplicates(event.target.checked)}
                      className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800"
                    />
                    <span>{t('跳过已存在的重复项')}</span>
                  </label>
                </div>
              )}
            </div>
          )}

          {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-gray-200 px-4 py-3 dark:border-gray-800">
          <ToolbarButton disabled={busy} onClick={requestClose}>{t('取消')}</ToolbarButton>
          {tab === 'export' ? (
            <ToolbarButton
              tone="primary"
              disabled={busy || counts[exportScope] === 0}
              onClick={() => void handleExport()}
            >
              <Download />
              <span>{t('导出 JSON')}</span>
            </ToolbarButton>
          ) : (
            <ToolbarButton
              tone="save"
              disabled={busy || !parsedPkg}
              onClick={() => void handleImport()}
            >
              <Upload />
              <span>{busy && progress ? `${t('导入中')} ${progress}` : t('确认导入')}</span>
            </ToolbarButton>
          )}
        </footer>
      </div>
    </div>
  );
}

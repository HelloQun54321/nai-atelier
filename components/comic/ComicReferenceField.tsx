import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, ScanSearch, Sparkles, X } from 'lucide-react';
import type { NAIParams } from '../../types';
import { t, useLanguage } from '../../services/i18n';
import { readActiveNaiKey } from '../../services/naiKeyStorage';
import { useNaiRuntime } from '../../services/naiRuntime';
import { resolveComicReferenceCapabilities } from '../../services/comic/comicReferences';
import type { ComicPageDraft } from '../../services/comic/comicTypes';
import { ReferenceWorkspace } from '../reference/ReferenceWorkspace';
import { COMIC_FIELD_LABEL_CLASS } from './ComicInspectorShared';

interface ComicReferenceFieldProps {
  draft: ComicPageDraft;
  notify?: (message: string, type?: 'success' | 'error') => void;
  onUpdateDraft: (updater: (current: ComicPageDraft) => ComicPageDraft, commit?: boolean) => void;
}

/**
 * 漫画画风页「参考选择」：紧凑列出当前模型可用的参考类型。
 * 精准参考走 V5 常规/图生图链路；氛围参考的存储、编译与渲染分支一并保留，待 V5 系列开放能力后自动出现。
 */
export const ComicReferenceField: React.FC<ComicReferenceFieldProps> = ({ draft, notify, onUpdateDraft }) => {
  useLanguage();
  const runtime = useNaiRuntime();
  const capabilities = resolveComicReferenceCapabilities(draft.v5Model, runtime);
  const [openKind, setOpenKind] = useState<'precise' | 'vibe' | null>(null);

  const referenceParams = useMemo<NAIParams>(() => ({
    model: draft.v5Model,
    width: draft.width,
    height: draft.height,
    steps: draft.steps,
    scale: draft.scale,
    sampler: draft.sampler,
    ...(draft.characterReferences ? { characterReferences: draft.characterReferences } : {}),
    ...(draft.vibes ? { vibes: draft.vibes } : {}),
  }), [
    draft.v5Model,
    draft.width,
    draft.height,
    draft.steps,
    draft.scale,
    draft.sampler,
    draft.characterReferences,
    draft.vibes,
  ]);

  const handleReferenceParams = useCallback((next: NAIParams) => {
    onUpdateDraft(current => ({
      ...current,
      characterReferences: next.characterReferences,
      vibes: next.vibes,
    }), false);
  }, [onUpdateDraft]);

  const handleReferenceNotify = useCallback((message: string, type?: 'success' | 'error') => {
    notify?.(message, type);
  }, [notify]);

  const handleReferenceMarkChange = useCallback(() => {
    onUpdateDraft(current => current, false);
  }, [onUpdateDraft]);

  useEffect(() => {
    if (!openKind) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenKind(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openKind]);

  if (!capabilities.precise && !capabilities.vibe) return null;

  const rows = [
    capabilities.precise
      ? {
        kind: 'precise' as const,
        label: t('精准参考'),
        icon: <ScanSearch className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />,
        selectLabel: t('选择精准参考'),
        clearLabel: t('清除精准参考'),
        value: draft.characterReferences,
      }
      : null,
    capabilities.vibe
      ? {
        kind: 'vibe' as const,
        label: t('氛围参考'),
        icon: <Sparkles className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />,
        selectLabel: t('选择氛围参考'),
        clearLabel: t('清除氛围参考'),
        value: draft.vibes,
      }
      : null,
  ].filter((row): row is NonNullable<typeof row> => row !== null);

  const modalOpen = openKind !== null && (openKind === 'precise' ? capabilities.precise : capabilities.vibe);

  return (
    <div className="space-y-1.5">
      <span className={COMIC_FIELD_LABEL_CLASS}>{t('参考选择')}</span>
      {rows.map(row => {
        const count = row.value?.slots?.length ?? 0;
        const enabled = row.value?.enabled === true;
        const status = count === 0
          ? t('未选择参考图')
          : enabled
            ? t('已选 {0} 张', [count])
            : `${t('已选 {0} 张', [count])} · ${t('已停用')}`;
        return (
          <div
            key={row.kind}
            data-comic-reference={row.kind}
            className="flex min-w-0 items-center rounded-xl border border-gray-200 bg-white transition hover:border-indigo-300 dark:border-gray-700 dark:bg-gray-950 dark:hover:border-indigo-500"
          >
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={row.selectLabel}
              onClick={() => setOpenKind(row.kind)}
              className="mobile-touch flex min-h-9 min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-xs text-gray-800 dark:text-gray-100"
            >
              {row.icon}
              <span className="shrink-0 font-medium">{row.label}</span>
              <span className={`ml-auto truncate text-micro tabular-nums ${count > 0 && enabled ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-400 dark:text-gray-500'}`}>
                {status}
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden="true" />
            </button>
            {count > 0 && (
              <button
                type="button"
                aria-label={row.clearLabel}
                title={row.clearLabel}
                onClick={() => onUpdateDraft(current => (
                  row.kind === 'precise'
                    ? { ...current, characterReferences: undefined }
                    : { ...current, vibes: undefined }
                ), false)}
                className="mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        );
      })}
      {modalOpen && createPortal(
        <div
          className="ui-backdrop-enter fixed inset-0 z-[2500] flex items-center justify-center bg-black/55 p-2 backdrop-blur-sm sm:p-4"
          onMouseDown={event => { if (event.target === event.currentTarget) setOpenKind(null); }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('参考选择')}
            className="appearance-panel flex max-h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900"
          >
            <div className="flex flex-none items-center justify-between gap-3 border-b border-gray-200/80 px-4 py-2.5 dark:border-gray-800">
              <span className="text-sm font-bold text-gray-900 dark:text-gray-100">{t('参考选择')}</span>
              <button
                type="button"
                autoFocus
                aria-label={t('关闭')}
                title={t('关闭')}
                onClick={() => setOpenKind(null)}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
              <ReferenceWorkspace
                params={referenceParams}
                setParams={handleReferenceParams}
                markChange={handleReferenceMarkChange}
                apiKey={openKind ? readActiveNaiKey() : ''}
                notify={handleReferenceNotify}
                visible
                initialTab={openKind ?? undefined}
              />
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};

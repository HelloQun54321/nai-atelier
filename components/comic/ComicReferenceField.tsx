import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, ImageOff, ScanSearch, Sparkles, X } from 'lucide-react';
import type { CharacterReferenceSelection, NAIParams } from '../../types';
import { t, useLanguage } from '../../services/i18n';
import { readActiveNaiKey } from '../../services/naiKeyStorage';
import { useNaiRuntime } from '../../services/naiRuntime';
import { characterReferenceTypeLabel } from '../../services/characterReferenceTypes';
import { resolveComicReferenceCapabilities } from '../../services/comic/comicReferences';
import type { ComicPageDraft } from '../../services/comic/comicTypes';
import { SmartImage } from '../SmartImage';
import { ReferenceWorkspace } from '../reference/ReferenceWorkspace';
import { COMIC_CONTROL_PROPS, COMIC_FIELD_LABEL_CLASS } from './ComicInspectorShared';

const MAX_VISIBLE_REFERENCE_THUMBS = 5;

interface ComicReferenceRowSlot {
  id: string;
  name?: string;
  typeLabel?: string;
}

interface ComicReferenceRow {
  kind: 'precise' | 'vibe';
  label: string;
  icon: React.ReactNode;
  selectLabel: string;
  clearLabel: string;
  enabled: boolean;
  slots: ComicReferenceRowSlot[];
}

/** 精准参考/氛围参考卡片内的紧凑缩略图；加载失败时退回温和占位，避免裂图。 */
const ComicReferenceThumb: React.FC<{ thumbUrl: string; title: string }> = ({ thumbUrl, title }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [thumbUrl]);
  return (
    <span
      title={title}
      className="relative block h-12 w-9 flex-none overflow-hidden rounded-md border border-gray-200/90 bg-gray-100 dark:border-gray-700 dark:bg-gray-900"
    >
      {failed ? (
        <span className="flex h-full w-full items-center justify-center text-gray-300 dark:text-gray-600" aria-hidden="true">
          <ImageOff className="h-3.5 w-3.5" />
        </span>
      ) : (
        <SmartImage
          eager
          src={thumbUrl}
          alt={title}
          className="h-full w-full object-cover"
          containerClassName="relative h-full w-full overflow-hidden bg-gray-100 dark:bg-gray-900"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
};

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

  const rows: ComicReferenceRow[] = [];
  if (capabilities.precise) {
    rows.push({
      kind: 'precise',
      label: t('精准参考'),
      icon: <ScanSearch className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />,
      selectLabel: t('选择精准参考'),
      clearLabel: t('清除精准参考'),
      enabled: draft.characterReferences?.enabled === true,
      slots: (draft.characterReferences?.slots ?? []).map((slot: CharacterReferenceSelection) => ({
        id: slot.assetId,
        name: slot.assetName,
        typeLabel: characterReferenceTypeLabel(slot.type),
      })),
    });
  }
  if (capabilities.vibe) {
    rows.push({
      kind: 'vibe',
      label: t('氛围参考'),
      icon: <Sparkles className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />,
      selectLabel: t('选择氛围参考'),
      clearLabel: t('清除氛围参考'),
      enabled: draft.vibes?.enabled === true,
      slots: (draft.vibes?.slots ?? []).map(slot => ({
        id: slot.vibeId,
        name: slot.vibeName,
      })),
    });
  }

  const modalOpen = openKind !== null && (openKind === 'precise' ? capabilities.precise : capabilities.vibe);

  return (
    <div className="space-y-1.5">
      {rows.map(row => {
        const count = row.slots.length;
        const enabled = row.enabled;
        const isEmpty = count === 0;
        const visibleSlots = row.slots.slice(0, MAX_VISIBLE_REFERENCE_THUMBS);
        const overflowCount = count - visibleSlots.length;
        const singleSlot = count === 1 ? row.slots[0] : undefined;
        return (
          <div key={row.kind} className="min-w-0 space-y-1">
            <div className="flex min-w-0 items-center gap-1.5 px-0.5">
              {row.icon}
              <span className={`min-w-0 truncate ${COMIC_FIELD_LABEL_CLASS}`}>{row.label}</span>
            </div>
            <div
              data-comic-reference={row.kind}
              className="appearance-group min-w-0 rounded-xl border border-gray-200/80 transition hover:border-[color-mix(in_srgb,var(--nai-accent)_36%,transparent)] dark:border-gray-700/70"
            >
              <div className="flex min-w-0 items-center">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-label={row.selectLabel}
                  onClick={() => setOpenKind(row.kind)}
                  {...COMIC_CONTROL_PROPS}
                  className="mobile-touch flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-[var(--workspace-control-radius,0.5rem)] bg-transparent px-2.5 py-1.5 text-left text-xs text-gray-800 transition-colors hover:bg-gray-50/70 dark:text-gray-100 dark:hover:bg-gray-800/40"
                >
                  <span className={`inline-flex min-w-0 items-center gap-1 truncate text-micro tabular-nums ${count > 0 && enabled ? 'text-[var(--nai-accent)]' : 'text-gray-400 dark:text-gray-500'}`}>
                    <span className="truncate">{isEmpty ? t('未选择参考图') : t('已选 {0} 张', [count])}</span>
                    {!isEmpty && !enabled && (
                      <span className="shrink-0 rounded bg-gray-100 px-1 py-0.5 font-medium text-gray-500 dark:bg-gray-800 dark:text-gray-400">{t('已停用')}</span>
                    )}
                  </span>
                  <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden="true" />
                </button>
                {count > 0 && (
                  <button
                    type="button"
                    aria-label={row.clearLabel}
                    title={row.clearLabel}
                    onClick={event => {
                      event.stopPropagation();
                      onUpdateDraft(current => (
                        row.kind === 'precise'
                          ? { ...current, characterReferences: undefined }
                          : { ...current, vibes: undefined }
                      ), false);
                    }}
                    className="mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              {count > 0 && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setOpenKind(row.kind)}
                  className={`flex w-full min-w-0 cursor-pointer items-center gap-2 px-2.5 pb-2.5 text-left ${enabled ? '' : 'opacity-45 grayscale'}`}
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    {visibleSlots.map((slot, index) => (
                      <ComicReferenceThumb
                        key={`${slot.id}-${index}`}
                        thumbUrl={row.kind === 'precise'
                          ? `/api/character-references/${encodeURIComponent(slot.id)}/thumbnail`
                          : `/api/vibes/${encodeURIComponent(slot.id)}/thumbnail`}
                        title={[slot.name, slot.typeLabel ? t(slot.typeLabel) : undefined].filter(Boolean).join(' · ') || t('参考图')}
                      />
                    ))}
                    {overflowCount > 0 && (
                      <span className="flex h-12 w-9 flex-none items-center justify-center rounded-md border border-dashed border-gray-300 bg-gray-50 text-micro font-semibold tabular-nums text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
                        +{overflowCount}
                      </span>
                    )}
                  </div>
                  {singleSlot && (
                    <div className="min-w-0 flex-1">
                      {singleSlot.name && (
                        <div className="truncate text-micro font-medium text-gray-700 dark:text-gray-200" title={singleSlot.name}>
                          {singleSlot.name}
                        </div>
                      )}
                      {singleSlot.typeLabel && (
                        <div className="truncate text-micro text-gray-400 dark:text-gray-500">{t(singleSlot.typeLabel)}</div>
                      )}
                    </div>
                  )}
                </button>
              )}
            </div>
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

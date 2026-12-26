import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, ImageOff, Lock, Palette, X } from 'lucide-react';
import type { NAIParams } from '../../types';
import { t, useLanguage } from '../../services/i18n';
import { useNaiRuntime } from '../../services/naiRuntime';
import { filterComicStyleReferences, resolveComicReferenceCapabilities } from '../../services/comic/comicReferences';
import type { ComicPageDraft } from '../../services/comic/comicTypes';
import { CharacterReferenceManager } from '../CharacterReferenceManager';
import { CloseButton } from '../DesignSystem';
import { ImagePreviewPortal } from '../ImagePreviewPortal';
import { SmartImage } from '../SmartImage';
import { isTopmostModal, useModalA11y } from '../useModalA11y';
import { COMIC_CONTROL_PROPS } from './ComicInspectorShared';

const MAX_VISIBLE_REFERENCE_THUMBS = 5;
const noop = () => {};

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

/** 漫画仅在自由排版时允许全局画风参考。切换模式时保留草稿中的画风选择。 */
export const ComicReferenceField: React.FC<ComicReferenceFieldProps> = ({ draft, notify, onUpdateDraft }) => {
  useLanguage();
  const runtime = useNaiRuntime();
  const supported = resolveComicReferenceCapabilities(draft.v5Model, runtime).precise;
  const locked = draft.aiPage?.layoutLockMode !== 'txt2img';
  const [open, setOpen] = useState(false);
  const modalOpen = supported && !locked && open;
  const dialogRef = useModalA11y<HTMLDivElement>(modalOpen);

  const params = useMemo<NAIParams>(() => ({
    model: draft.v5Model,
    width: draft.width,
    height: draft.height,
    steps: draft.steps,
    scale: draft.scale,
    sampler: draft.sampler,
    characterReferences: locked ? undefined : filterComicStyleReferences(draft.characterReferences),
  }), [draft.v5Model, draft.width, draft.height, draft.steps, draft.scale, draft.sampler, draft.characterReferences, locked]);

  const changeReferences = (references: NAIParams['characterReferences']) => {
    onUpdateDraft(current => current.aiPage?.layoutLockMode === 'txt2img'
      ? { ...current, characterReferences: filterComicStyleReferences(references) }
      : current, false);
  };

  useEffect(() => {
    if (!modalOpen) {
      setOpen(false);
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || !isTopmostModal(dialogRef.current)) return;
      // 图库详情优先处理 Esc，仅在未消费时收起选择器。
      queueMicrotask(() => { if (!event.defaultPrevented) setOpen(false); });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, dialogRef]);

  if (!supported) return null;
  const slots = params.characterReferences?.slots ?? [];
  const enabled = params.characterReferences?.enabled;
  const visibleSlots = slots.slice(0, MAX_VISIBLE_REFERENCE_THUMBS);
  const overflowCount = slots.length - visibleSlots.length;
  const title = t('全局画风参考');

  return (
    <div data-comic-reference="precise" className="appearance-group flex min-w-0 items-start rounded-xl border border-gray-200/80 dark:border-gray-700/70">
      <button
        type="button"
        disabled={locked}
        aria-haspopup="dialog"
        aria-label={t('选择精准参考')}
        title={locked ? t('仅 AI 自由排版可用') : title}
        onClick={() => setOpen(true)}
        {...COMIC_CONTROL_PROPS}
        data-control-size="custom"
        className="mobile-touch flex min-h-9 min-w-0 flex-1 flex-col justify-center gap-1.5 rounded-xl bg-transparent px-2.5 py-1.5 text-left text-xs text-gray-700 transition-colors enabled:hover:bg-gray-50/70 disabled:cursor-not-allowed disabled:text-gray-400 dark:text-gray-200 dark:enabled:hover:bg-gray-800/40 dark:disabled:text-gray-500"
      >
        <span className={`flex w-full min-w-0 items-center gap-1.5 ${locked ? 'text-gray-500 dark:text-gray-400' : ''}`}>
          <Palette className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="mr-auto truncate font-medium">{title}</span>
          {locked ? (
            <>
              <span className="text-micro">{t('仅 AI 自由排版可用')}</span>
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </>
          ) : (
            <>
              {slots.length > 0 && (
                <span className={`shrink-0 text-micro tabular-nums ${enabled ? 'text-[var(--nai-accent)]' : 'text-gray-400'}`}>
                  {enabled ? t('已选 {0} 张', [slots.length]) : t('已停用')}
                </span>
              )}
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden="true" />
            </>
          )}
        </span>
        {slots.length > 0 && (
          <span className={`flex w-full flex-wrap items-center gap-1.5 ${enabled ? '' : 'opacity-45 grayscale'}`}>
            {visibleSlots.map((slot, index) => (
              <ComicReferenceThumb
                key={`${slot.assetId}-${index}`}
                thumbUrl={`/api/character-references/${encodeURIComponent(slot.assetId)}/thumbnail`}
                title={slot.assetName || t('参考图')}
              />
            ))}
            {overflowCount > 0 && (
              <span className="flex h-12 w-9 items-center justify-center rounded-md border border-dashed border-gray-300 text-micro text-gray-500 dark:border-gray-700 dark:text-gray-400">
                +{overflowCount}
              </span>
            )}
            {slots.length === 1 && <span className="min-w-0 flex-1 truncate">{slots[0].assetName}</span>}
          </span>
        )}
      </button>
      {slots.length > 0 && (
        <button
          type="button"
          aria-label={t('清除精准参考')}
          title={t('清除精准参考')}
          onClick={() => changeReferences(undefined)}
          className="mr-1 mt-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
      {modalOpen && (
        <ImagePreviewPortal>
          <div
            className="ui-backdrop-enter fixed inset-0 z-[2100] flex items-center justify-center bg-black/55 p-2 backdrop-blur-sm sm:p-4"
            onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}
          >
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-label={title}
              className="appearance-panel flex max-h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900"
            >
              <div className="flex flex-none items-center justify-between gap-3 border-b border-gray-200/80 px-4 py-2.5 dark:border-gray-800">
                <span className="text-sm font-bold text-gray-900 dark:text-gray-100">{title}</span>
                <CloseButton size="sm" onClick={() => setOpen(false)} />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
                <CharacterReferenceManager
                  styleOnly
                  params={params}
                  setParams={next => changeReferences(next.characterReferences)}
                  markChange={noop}
                  notify={notify ?? noop}
                />
              </div>
            </div>
          </div>
        </ImagePreviewPortal>
      )}
    </div>
  );
};

import { GenerationOptionsPopover } from '../GenerationOptions';
import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, ImagePlus, Square, UserRoundPlus, WandSparkles } from 'lucide-react';
import { t } from '../../services/i18n';
import type { ComicAnchor, ComicBookCastMember, ComicBreakoutLayer } from '../../services/comic/comicTypes';
import { CloseButton, InlineSpinner, ToolbarButton } from '../DesignSystem';
import { ImagePreviewPortal } from '../ImagePreviewPortal';
import { useMobileHistoryLayer } from '../MobileUI';
import { isTopmostModal, useModalA11y } from '../useModalA11y';
import { COMIC_ACTIVE_CONTROL_CLASS, COMIC_CONTROL_PROPS, COMIC_FIELD_LABEL_CLASS } from './ComicInspectorShared';

type Subject = Pick<ComicBreakoutLayer, 'prompt' | 'negativePrompt' | 'excludeAnchorIdsOnRedraw'>;

interface ComicBreakoutDialogProps {
  initial?: Subject;
  sourceAnchor?: ComicAnchor;
  anchors?: ComicAnchor[];
  panelNumber: number;
  cast: ComicBookCastMember[];
  busy: boolean;
  progress: string;
  costLabel?: string;
  generationOptions?: React.ReactNode;
  onSubmit: (input: Subject) => void;
  onStop: () => void;
  onClose: () => void;
}

const inputClass = 'block w-full min-w-0 resize-y rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm leading-relaxed outline-none focus:border-[var(--nai-accent)] disabled:opacity-60 dark:border-gray-700 dark:bg-gray-950/60';

// 按整组词匹配，避免把 catgirl 误作已含 cat。
function containsCast(value: string, tags?: string) {
  const normalize = (text: string) => text.trim().replace(/\s*,\s*/g, ',');
  return !tags?.trim() || (',' + normalize(value) + ',').includes(',' + normalize(tags) + ',');
}

function prependCast(value: string, tags?: string) {
  const chunk = tags?.trim();
  if (!chunk || containsCast(value, chunk)) return value;
  return [chunk, value.trim()].filter(Boolean).join(', ');
}

export const ComicBreakoutDialog: React.FC<ComicBreakoutDialogProps> = ({
  initial, sourceAnchor, anchors = [], panelNumber, cast, busy, progress, costLabel, generationOptions, onSubmit, onStop, onClose,
}) => {
  const [prompt, setPrompt] = useState(initial?.prompt ?? sourceAnchor?.prompt ?? '');
  const [negativePrompt, setNegativePrompt] = useState(initial?.negativePrompt ?? sourceAnchor?.negativePrompt ?? '');
  const [negativeOpen, setNegativeOpen] = useState(false);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useModalA11y<HTMLDivElement>(true, { initialFocus: 'container' });
  const requestClose = useMobileHistoryLayer(true, () => {
    if (busy) return false;
    onClose();
  }, 'comic-breakout');
  const title = initial ? t('重新生成破格前景') : t('添加破格前景');
  const [excluded, setExcluded] = useState(initial?.excludeAnchorIdsOnRedraw ?? []);
  const candidates = anchors.filter(a => a.enabled && a.kind === 'character' && (
    a.id === sourceAnchor?.id || initial?.excludeAnchorIdsOnRedraw?.includes(a.id)
    || (!sourceAnchor && a.prompt.trim() && containsCast(prompt, a.prompt))
    || (!sourceAnchor && cast.some(member => a.sourceCharacterId === (member.characterChainId || member.id)
      && member.prompt.trim() && containsCast(prompt, member.prompt)))
  ));
  const availableCast = cast.filter(member => member.prompt.trim());

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || busy || !isTopmostModal(dialogRef.current)) return;
      event.preventDefault();
      requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, dialogRef, requestClose]);

  return (
    <div
      className="ui-backdrop-enter fixed inset-0 z-[2100] flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm"
      onMouseDown={event => { if (event.target === event.currentTarget && !busy) requestClose(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="appearance-panel flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white text-gray-900 shadow-xl dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
      >
        <div className="flex items-center gap-2 px-4 pt-3">
          <ImagePlus className="h-4 w-4 text-indigo-500" aria-hidden="true" />
          <h2 className="min-w-0 flex-1 text-sm font-bold">{title}</h2>
          {panelNumber > 0 && <span className={COMIC_FIELD_LABEL_CLASS}>{t('第 {0} 格', [panelNumber])}</span>}
          <CloseButton label={t('关闭')} size="sm" disabled={busy} onClick={requestClose} />
        </div>
        <div className="comic-scroll-area min-h-0 space-y-3 overflow-y-auto px-4 py-3">
          {availableCast.length > 0 && (
            <div role="group" aria-label={t('本话角色')} className="flex max-h-24 flex-wrap items-center gap-1.5 overflow-y-auto">
              <span className={COMIC_FIELD_LABEL_CLASS}>{t('本话角色')}</span>
              {availableCast.map(member => {
                const included = containsCast(prompt, member.prompt) && containsCast(negativePrompt, member.negativePrompt);
                const Icon = included ? Check : UserRoundPlus;
                const label = member.label.trim() || t('未命名角色');
                return (
                  <button
                    key={member.id}
                    type="button"
                    {...COMIC_CONTROL_PROPS}
                    data-control-size="compact"
                    data-active={included || undefined}
                    className={`inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-lg border px-2 text-xs hover:border-[var(--nai-accent)] ${included ? COMIC_ACTIVE_CONTROL_CLASS : 'border-gray-200 dark:border-gray-700'}`}
                    disabled={busy}
                    title={label}
                    onClick={() => {
                      setPrompt(current => prependCast(current, member.prompt));
                      setNegativePrompt(current => prependCast(current, member.negativePrompt));
                      promptRef.current?.focus();
                    }}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--nai-accent)]" aria-hidden="true" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          )}
          {candidates.map(a => (
            <label key={a.id} className="flex min-h-9 items-center gap-2 text-xs">
              <input type="checkbox" disabled={busy} checked={excluded.includes(a.id)}
                onChange={e => setExcluded(e.target.checked ? [...excluded, a.id] : excluded.filter(id => id !== a.id))} />
              {t('重绘底格时排除「{0}」', [a.label || a.prompt])}
            </label>
          ))}
          <textarea
            ref={promptRef}
            rows={4}
            aria-label={t('前景提示词')}
            placeholder={t('主体与动作')}
            value={prompt}
            disabled={busy}
            onChange={event => setPrompt(event.currentTarget.value)}
            className={inputClass}
          />
          <div>
            <button
              type="button"
              aria-expanded={negativeOpen}
              onClick={() => setNegativeOpen(open => !open)}
              className={`flex min-h-7 items-center gap-1 ${COMIC_FIELD_LABEL_CLASS}`}
            >
              <ChevronRight aria-hidden="true" className={`h-3.5 w-3.5 ${negativeOpen ? 'rotate-90' : ''}`} />
              {t('负面词')}
              {negativePrompt.trim() && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--nai-accent)]" />}
            </button>
            {negativeOpen && (
              <textarea
                aria-label={t('前景负面词')}
                rows={2}
                disabled={busy}
                value={negativePrompt}
                onChange={event => setNegativePrompt(event.currentTarget.value)}
                className={inputClass}
              />
            )}
          </div>
        </div>
        <div className="flex flex-none flex-wrap items-center justify-end gap-2 px-4 pb-4">
          {busy ? (
            <>
              <span role="status" className="flex min-w-0 flex-1 items-center gap-2 text-xs">
                <InlineSpinner />{progress || t('生成中…')}
              </span>
              <ToolbarButton onClick={onStop} tone="danger">
                <Square aria-hidden="true" />{t('停止生成')}
              </ToolbarButton>
            </>
          ) : (
            <>
              {costLabel && <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{costLabel}</span>}
              <div className="flex items-stretch gap-1.5">
                <ToolbarButton
                  tone="primary"
                  disabled={!prompt.trim()}
                  onClick={() => onSubmit({ prompt: prompt.trim(), negativePrompt: negativePrompt.trim() || undefined,
                    ...(candidates.length || initial?.excludeAnchorIdsOnRedraw
                      ? { excludeAnchorIdsOnRedraw: candidates.filter(a => excluded.includes(a.id)).map(a => a.id) } : {}),
                  })}
                >
                  <WandSparkles aria-hidden="true" />{t('生成透明前景')}
                </ToolbarButton>
                {generationOptions && <GenerationOptionsPopover compactButton above width={360} zIndex={2120}>
                  {generationOptions}
                </GenerationOptionsPopover>}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/** 在实际弹层挂载后再管理焦点。 */
export const ComicBreakoutModal: React.FC<ComicBreakoutDialogProps> = props => (
  <ImagePreviewPortal><ComicBreakoutDialog {...props} /></ImagePreviewPortal>
);

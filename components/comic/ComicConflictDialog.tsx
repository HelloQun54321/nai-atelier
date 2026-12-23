import React, { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { t } from '../../services/i18n';
import { isTopmostModal, useModalA11y } from '../useModalA11y';
import { useMobileHistoryLayer } from '../MobileUI';

interface ComicConflictDialogProps {
  open: boolean;
  message?: string;
  busy?: boolean;
  onDismiss: () => void;
  onLoadLatest: () => void | Promise<void>;
  onOverwrite: () => void | Promise<void>;
  onSaveAsCopy: () => void | Promise<void>;
}

/** 漫画作品跨标签/保存冲突处理弹窗：沿用确认弹窗的遮罩、手机底部面板、焦点与返回键规格。 */
export const ComicConflictDialog: React.FC<ComicConflictDialogProps> = ({
  open,
  message,
  busy = false,
  onDismiss,
  onLoadLatest,
  onOverwrite,
  onSaveAsCopy,
}) => {
  const dialogRef = useModalA11y<HTMLDivElement>(open);

  useMobileHistoryLayer(open, () => {
    if (busy) return false;
    onDismiss();
  }, 'confirm');

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy && isTopmostModal(dialogRef.current)) onDismiss();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [busy, dialogRef, onDismiss, open]);

  if (!open) return null;

  const neutralButtonClass = 'mobile-touch rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-750 dark:focus:ring-offset-gray-900';
  const primaryButtonClass = 'mobile-touch rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white shadow-lg shadow-indigo-600/20 transition-colors hover:bg-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-50 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90 dark:hover:from-indigo-500 dark:hover:to-violet-600 dark:focus:ring-offset-gray-850';
  const dangerButtonClass = 'mobile-touch rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white shadow-lg shadow-red-600/20 transition-colors hover:bg-red-500 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 disabled:opacity-50 dark:focus:ring-offset-gray-850';

  return (
    <div
      className="ui-backdrop-enter fixed inset-0 z-[2400] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm md:items-center md:p-4"
      onClick={() => { if (!busy) onDismiss(); }}
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="comic-conflict-dialog-title"
        aria-describedby="comic-conflict-dialog-description"
        aria-busy={busy}
        className="appearance-panel ui-sheet-enter mobile-safe-bottom w-full max-w-lg rounded-t-3xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-800 dark:bg-gray-900 md:rounded-2xl md:p-6"
        onClick={event => event.stopPropagation()}
      >
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="comic-conflict-dialog-title" className="text-lg font-bold text-gray-900 dark:text-white">{t('版本冲突')}</h2>
            <p id="comic-conflict-dialog-description" className="mt-2 max-h-[50vh] overflow-y-auto whitespace-pre-line break-words text-sm leading-6 text-gray-600 dark:text-gray-300">
              {t(message || '该作品已在其他标签页或窗口更新')}
              {'\n'}
              {t('当前页有尚未保存的修改，请选择要保留的版本，或继续编辑。')}
            </p>
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 md:flex md:flex-wrap md:justify-end">
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={onDismiss}
            className={neutralButtonClass}
          >
            {t('继续编辑')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => { void onSaveAsCopy(); }}
            className={neutralButtonClass}
          >
            {t('另存为副本')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => { void onLoadLatest(); }}
            className={dangerButtonClass}
          >
            {t('加载最新')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => { void onOverwrite(); }}
            className={primaryButtonClass}
          >
            {t('覆盖保存')}
          </button>
        </div>
      </div>
    </div>
  );
};

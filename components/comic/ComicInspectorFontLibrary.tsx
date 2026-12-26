import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Pencil, Star, Trash2, Upload, X } from 'lucide-react';
import { t } from '../../services/i18n';
import { resolveComicFont } from '../../services/comic/comicArtwork';
import type { ComicFontCatalogState } from '../../services/comic/comicFonts';
import type { ComicBubbleItem, ComicTextItem } from '../../services/comic/comicTypes';
import { isTopmostModal, useModalA11y } from '../useModalA11y';
import { InlineSpinner } from '../DesignSystem';
import { SETTINGS_INPUT_CLASS } from '../SettingsUI';
import {
  COMIC_CONTROL_PROPS,
  COMIC_FIELD_LABEL_CLASS,
  ComicInspectorSection,
  ComicMiniIconButton,
} from './ComicInspectorShared';

interface ComicInspectorFontLibraryProps {
  fontCatalog: ComicFontCatalogState;
  defaultFontId?: string | null;
  downloadingFontId: string | null;
  selectedBubble?: ComicBubbleItem;
  selectedText?: ComicTextItem;
  embedded?: boolean;
  /** 弹窗模式开关：传入 open / onClose 时渲染全站标准模态弹窗。 */
  open?: boolean;
  onClose?: () => void;
  onTriggerFontUpload: () => void;
  onDownloadFont: (id: string) => void;
  onRenameCustomFont?: (id: string, name: string) => void;
  onSetDefaultFont?: (fontId: string | null) => void;
  onDeleteFont: (id: string) => void;
  onUpdateBubble?: (id: string, updater: (item: ComicBubbleItem) => ComicBubbleItem, commit?: boolean) => void;
  onUpdateText?: (id: string, updater: (item: ComicTextItem) => ComicTextItem, commit?: boolean) => void;
}

const FONT_ROW_CLASS = 'appearance-group flex items-center justify-between gap-2 rounded-xl border border-gray-200/80 px-3 py-2 dark:border-gray-700/80';
const FONT_ACTION_BTN_CLASS = 'inline-flex h-7 flex-none items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 text-micro font-semibold text-gray-700 transition-colors hover:border-gray-300 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-gray-600 dark:hover:bg-gray-800';

/** 漫画工作台：开源漫画字体与本机导入字体管理区（标准模态弹窗 / 兼容区段双模式）。 */
export const ComicInspectorFontLibrary: React.FC<ComicInspectorFontLibraryProps> = ({
  fontCatalog,
  defaultFontId = null,
  downloadingFontId,
  embedded = false,
  open,
  onClose,
  onTriggerFontUpload,
  onDownloadFont,
  onRenameCustomFont,
  onSetDefaultFont,
  onDeleteFont,
}) => {
  const [renamingFontId, setRenamingFontId] = useState<string | null>(null);
  const [renameFontValue, setRenameFontValue] = useState('');
  const installedCount = fontCatalog.fonts.filter(f => f.installed).length + fontCatalog.customFonts.length;
  const modalMode = open !== undefined || onClose !== undefined;
  const modalVisible = modalMode && Boolean(open);
  const dialogRef = useModalA11y<HTMLDivElement>(modalVisible);

  useEffect(() => {
    if (!modalVisible || !onClose) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || !isTopmostModal(dialogRef.current)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (renamingFontId) {
        setRenamingFontId(null);
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [dialogRef, modalVisible, onClose, renamingFontId]);

  const listContent = (
    <div className="space-y-1.5">
      {fontCatalog.fonts.map(font => {
        const isBusy = downloadingFontId === font.id || font.downloading;
        const isDefault = defaultFontId === font.id;
        return (
          <div key={font.id} className={FONT_ROW_CLASS}>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-xs font-semibold text-gray-800 dark:text-gray-100">{font.name}</span>
                {font.installed && (
                  <span className="rounded bg-emerald-50 px-1 py-0.5 text-micro font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {t('已缓存')}
                  </span>
                )}
                {isDefault && (
                  <span className="rounded bg-amber-50 px-1 py-0.5 text-micro font-semibold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                    {t('默认')}
                  </span>
                )}
              </div>
              <div className="truncate text-micro text-gray-400">
                {font.styleTag} · ~{font.approxSizeMB}MB
              </div>
              {font.installed && (
                <div
                  style={{ fontFamily: resolveComicFont(font.id).cssFamily }}
                  className="mt-0.5 truncate text-xs text-gray-700 dark:text-gray-200"
                >
                  {t('「就是现在！」 Abc 123')}
                </div>
              )}
            </div>
            {font.installed ? (
              <div className="flex flex-none items-center gap-0.5">
                {onSetDefaultFont && (
                  <ComicMiniIconButton
                    label={isDefault ? t('取消默认字体') : t('设为默认字体')}
                    onClick={() => onSetDefaultFont(font.id)}
                    className={isDefault ? '!text-amber-500' : ''}
                  >
                    <Star className={`h-3.5 w-3.5 ${isDefault ? 'fill-amber-400' : ''}`} />
                  </ComicMiniIconButton>
                )}
                <ComicMiniIconButton
                  label={t('从本机缓存移除 {0}', [font.name])}
                  danger
                  onClick={() => onDeleteFont(font.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </ComicMiniIconButton>
              </div>
            ) : (
              <button
                type="button"
                {...COMIC_CONTROL_PROPS}
                data-control-size="compact"
                disabled={Boolean(downloadingFontId) || isBusy}
                onClick={() => onDownloadFont(font.id)}
                className={FONT_ACTION_BTN_CLASS}
              >
                {isBusy ? <InlineSpinner className="!text-current" /> : <Download className="h-3.5 w-3.5" />}
                <span>{isBusy ? t('下载中…') : t('下载')}</span>
              </button>
            )}
          </div>
        );
      })}

      {fontCatalog.customFonts.length > 0 && (
        <div className="space-y-1.5 pt-2">
          <div className={COMIC_FIELD_LABEL_CLASS}>{t('我导入的本机字体')}</div>
          {fontCatalog.customFonts.map(font => {
            const isDefault = defaultFontId === font.id;
            const isRenaming = renamingFontId === font.id;
            return (
              <div key={font.id} className={FONT_ROW_CLASS}>
                <div className="min-w-0 flex-1">
                  {isRenaming ? (
                    <input
                      type="text"
                      autoFocus
                      data-control-size="compact"
                      aria-label={t('重命名字体')}
                      value={renameFontValue}
                      onChange={e => setRenameFontValue(e.target.value)}
                      onBlur={() => {
                        const clean = renameFontValue.trim();
                        if (clean && clean !== font.name) onRenameCustomFont?.(font.id, clean);
                        setRenamingFontId(null);
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          const clean = renameFontValue.trim();
                          if (clean && clean !== font.name) onRenameCustomFont?.(font.id, clean);
                          setRenamingFontId(null);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          e.stopPropagation();
                          setRenamingFontId(null);
                        }
                      }}
                      className={`${SETTINGS_INPUT_CLASS} h-7 px-1.5 text-meta font-medium`}
                    />
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span className="min-w-0 truncate text-xs font-medium text-gray-800 dark:text-gray-100">{font.name}</span>
                      {isDefault && (
                        <span className="rounded bg-amber-50 px-1 py-0.5 text-micro font-semibold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                          {t('默认')}
                        </span>
                      )}
                    </div>
                  )}
                  <div
                    style={{ fontFamily: resolveComicFont(font.id).cssFamily }}
                    className="mt-0.5 truncate text-xs text-gray-700 dark:text-gray-200"
                  >
                    {t('「就是现在！」 Abc 123')}
                  </div>
                </div>
                <div className="flex flex-none items-center gap-0.5">
                  {onSetDefaultFont && (
                    <ComicMiniIconButton
                      label={isDefault ? t('取消默认字体') : t('设为默认字体')}
                      onClick={() => onSetDefaultFont(font.id)}
                      className={isDefault ? '!text-amber-500' : ''}
                    >
                      <Star className={`h-3.5 w-3.5 ${isDefault ? 'fill-amber-400' : ''}`} />
                    </ComicMiniIconButton>
                  )}
                  {onRenameCustomFont && (
                    <ComicMiniIconButton
                      label={t('重命名字体 {0}', [font.name])}
                      onClick={() => {
                        setRenamingFontId(font.id);
                        setRenameFontValue(font.name);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </ComicMiniIconButton>
                  )}
                  <ComicMiniIconButton
                    label={t('删除导入字体 {0}', [font.name])}
                    danger
                    onClick={() => onDeleteFont(font.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </ComicMiniIconButton>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  if (modalMode) {
    if (!modalVisible) return null;
    return createPortal(
      <div
        className="fixed inset-0 z-[2100] flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-4"
        onMouseDown={e => {
          if (e.target === e.currentTarget) onClose?.();
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('字体库')}
          className="operation-dialog appearance-panel flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-gray-200/90 bg-white shadow-2xl dark:border-gray-700/90 dark:bg-gray-900"
        >
          <div className="flex flex-none items-center justify-between gap-2 border-b border-gray-200/80 px-4 py-3 dark:border-gray-800">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">{t('字体库')}</h2>
              <span className="rounded-md bg-gray-100 px-1.5 py-0.5 font-mono text-micro font-semibold text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                {installedCount}/{fontCatalog.fonts.length}
              </span>
            </div>
            <div className="flex flex-none items-center gap-1.5">
              <button
                type="button"
                {...COMIC_CONTROL_PROPS}
                data-control-size="compact"
                onClick={onTriggerFontUpload}
                className={FONT_ACTION_BTN_CLASS}
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{t('导入本机字体')}</span>
              </button>
              <ComicMiniIconButton label={t('关闭字体库')} onClick={() => onClose?.()}>
                <X className="h-3.5 w-3.5" />
              </ComicMiniIconButton>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            {listContent}
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  if (embedded) {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-micro font-semibold text-gray-400">
            {t('已缓存字体')} · {installedCount}/{fontCatalog.fonts.length}
          </span>
          <button
            type="button"
            {...COMIC_CONTROL_PROPS}
            data-control-size="compact"
            onClick={onTriggerFontUpload}
            className={FONT_ACTION_BTN_CLASS}
          >
            <Upload className="h-3 w-3" />
            <span>{t('导入本机字体')}</span>
          </button>
        </div>
        {listContent}
      </div>
    );
  }

  return (
    <ComicInspectorSection
      title={t('字体库')}
      meta={`${installedCount}/${fontCatalog.fonts.length}`}
      collapsible
      defaultCollapsed
      actions={(
        <ComicMiniIconButton
          label={t('导入本机字体')}
          onClick={e => {
            e.preventDefault();
            e.stopPropagation();
            onTriggerFontUpload();
          }}
        >
          <Upload className="h-3.5 w-3.5" />
        </ComicMiniIconButton>
      )}
    >
      {listContent}
    </ComicInspectorSection>
  );
};

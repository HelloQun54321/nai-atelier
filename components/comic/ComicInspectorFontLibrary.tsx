import React, { useState } from 'react';
import { Download, Pencil, Star, Trash2, Upload } from 'lucide-react';
import { t } from '../../services/i18n';
import { resolveComicFont } from '../../services/comic/comicArtwork';
import type { ComicFontCatalogState } from '../../services/comic/comicFonts';
import type { ComicBubbleItem, ComicTextItem } from '../../services/comic/comicTypes';
import { InlineSpinner } from '../DesignSystem';
import { SETTINGS_BTN_NEUTRAL, SETTINGS_INPUT_CLASS } from '../SettingsUI';
import {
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
  onTriggerFontUpload: () => void;
  onDownloadFont: (id: string) => void;
  onRenameCustomFont?: (id: string, name: string) => void;
  onSetDefaultFont?: (fontId: string | null) => void;
  onDeleteFont: (id: string) => void;
  onUpdateBubble?: (id: string, updater: (item: ComicBubbleItem) => ComicBubbleItem, commit?: boolean) => void;
  onUpdateText?: (id: string, updater: (item: ComicTextItem) => ComicTextItem, commit?: boolean) => void;
}

/** 漫画工作台：开源漫画字体与本机导入字体管理区。 */
export const ComicInspectorFontLibrary: React.FC<ComicInspectorFontLibraryProps> = ({
  fontCatalog,
  defaultFontId = null,
  downloadingFontId,
  selectedBubble,
  selectedText,
  embedded = false,
  onTriggerFontUpload,
  onDownloadFont,
  onRenameCustomFont,
  onSetDefaultFont,
  onDeleteFont,
  onUpdateBubble,
  onUpdateText,
}) => {
  const [renamingFontId, setRenamingFontId] = useState<string | null>(null);
  const [renameFontValue, setRenameFontValue] = useState('');
  const installedCount = fontCatalog.fonts.filter(f => f.installed).length + fontCatalog.customFonts.length;

  const listContent = (
    <div className="space-y-1.5">
        {fontCatalog.fonts.map(font => {
          const isBusy = downloadingFontId === font.id || font.downloading;
          const isDefault = defaultFontId === font.id;
          return (
            <div
              key={font.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-2.5 py-2 dark:border-gray-800 dark:bg-gray-900"
            >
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
                  {(selectedBubble || selectedText) && (onUpdateBubble || onUpdateText) && (
                    <button
                      type="button"
                      data-appearance="control"
                      data-tone="neutral"
                      data-active="true"
                      onClick={() => {
                        if (selectedBubble && onUpdateBubble) onUpdateBubble(selectedBubble.id, i => ({ ...i, fontFamily: font.id }), true);
                        else if (selectedText && onUpdateText) onUpdateText(selectedText.id, i => ({ ...i, fontFamily: font.id }), true);
                      }}
                      className="h-7 rounded-lg bg-indigo-50 px-2 text-micro font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60"
                    >
                      {t('应用')}
                    </button>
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
                  data-appearance="control"
                  data-tone="neutral"
                  disabled={Boolean(downloadingFontId) || isBusy}
                  onClick={() => onDownloadFont(font.id)}
                  className={`${SETTINGS_BTN_NEUTRAL} h-7 flex-none px-2.5 text-micro`}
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
                <div
                  key={font.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-2.5 py-2 dark:border-gray-800 dark:bg-gray-900"
                >
                  <div className="min-w-0 flex-1">
                    {isRenaming ? (
                      <input
                        type="text"
                        autoFocus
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
                    {(selectedBubble || selectedText) && (onUpdateBubble || onUpdateText) && (
                      <button
                        type="button"
                        data-appearance="control"
                        data-tone="neutral"
                        data-active="true"
                        onClick={() => {
                          if (selectedBubble && onUpdateBubble) onUpdateBubble(selectedBubble.id, i => ({ ...i, fontFamily: font.id }), true);
                          else if (selectedText && onUpdateText) onUpdateText(selectedText.id, i => ({ ...i, fontFamily: font.id }), true);
                        }}
                        className="h-7 rounded-lg bg-indigo-50 px-2 text-micro font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60"
                      >
                        {t('应用')}
                      </button>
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

  if (embedded) {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-micro font-semibold text-gray-400">
            {t('已缓存字体')} · {installedCount}/{fontCatalog.fonts.length}
          </span>
          <button
            type="button"
            data-appearance="control"
            data-tone="neutral"
            onClick={onTriggerFontUpload}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 text-micro font-semibold text-gray-700 transition-colors hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-indigo-700"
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

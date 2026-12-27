import React, { useMemo, useRef, useState } from 'react';
import { Bookmark, BookmarkCheck, BookmarkPlus, Check, Clock, Pencil, Trash2, X } from 'lucide-react';
import { t } from '../services/i18n';
import {
  addManualReadingBookmark,
  ReadingBookmarkDraft,
  ReadingBookmarkEntry,
  ReadingBookmarkScope,
  removeReadingBookmark,
  renameReadingBookmark,
  useReadingBookmarks,
} from '../services/readingBookmarks';
import { ToolbarButton } from './DesignSystem';
import { IMAGE_CARD_ACTION_CLASS } from './ImageShareActions';
import { AnchoredToolbarPopover } from './ToolbarPopover';
import { SmartImage } from './SmartImage';

const formatRelativeTime = (timestamp: number): string => {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return t('刚刚');
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return t('{0} 分钟前', [diffMin]);
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return t('{0} 小时前', [diffHour]);
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return t('{0} 天前', [diffDay]);
  return new Date(timestamp).toLocaleDateString();
};

export interface ReadingBookmarkButtonProps<TState = Record<string, unknown>> {
  scope: ReadingBookmarkScope;
  disabled?: boolean;
  /** 返回当前视口顶部卡片的书签草稿；返回 null 时表示当前无内容可标记。 */
  onCaptureCurrent: () => ReadingBookmarkDraft<TState> | null;
  /** 点击书签项时恢复筛选状态并定位到目标卡片。 */
  onJump: (entry: ReadingBookmarkEntry<TState>) => void | Promise<void>;
  notify?: (message: string, type?: 'success' | 'error') => void;
  className?: string;
}

export function ReadingBookmarkButton<TState = Record<string, unknown>>({
  scope,
  disabled = false,
  onCaptureCurrent,
  onJump,
  notify,
  className = '',
}: ReadingBookmarkButtonProps<TState>) {
  const anchor = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const { auto, manual } = useReadingBookmarks<TState>(scope);

  const manualCount = manual.length;
  const hasAny = Boolean(auto || manualCount > 0);
  const badgeText = useMemo(() => (manualCount > 0 ? String(manualCount) : ''), [manualCount]);

  const handleAddCurrent = () => {
    const draft = onCaptureCurrent();
    if (!draft) {
      notify?.(t('当前没有可标记的内容'), 'error');
      return;
    }
    const saved = addManualReadingBookmark(scope, draft);
    if (saved) notify?.(t('已加入书签'));
  };

  const handleJump = (entry: ReadingBookmarkEntry<TState>) => {
    setOpen(false);
    setEditingId(null);
    void onJump(entry);
  };

  const beginRename = (entry: ReadingBookmarkEntry<TState>, event: React.MouseEvent) => {
    event.stopPropagation();
    setEditingId(entry.id);
    setEditingDraft(entry.label);
  };

  const commitRename = (id: string) => {
    if (editingDraft.trim()) renameReadingBookmark(scope, id, editingDraft);
    setEditingId(null);
    setEditingDraft('');
  };

  const renderThumbnail = (entry: ReadingBookmarkEntry<TState>) => (
    <div
      data-safe-mode-work={entry.previewImage ? 'true' : undefined}
      className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-gray-100 dark:border-gray-700 dark:bg-gray-800 flex items-center justify-center"
    >
      {entry.previewImage ? (
        <SmartImage src={entry.previewImage} alt={entry.label} thumbnailVariant="thumb-320" className="h-full w-full object-cover" />
      ) : (
        <Bookmark className="h-4 w-4 text-gray-400 dark:text-gray-500" />
      )}
    </div>
  );

  return (
    <div ref={anchor} className={`mobile-browse-action relative flex-none ${className}`}>
      <ToolbarButton
        active={open || manualCount > 0}
        disabled={disabled}
        onClick={() => {
          setOpen(value => !value);
          setEditingId(null);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t('书签')}
        title={manualCount > 0 ? t('书签（{0}）', [manualCount]) : t('书签')}
        className="mobile-touch !px-2.5 md:!px-3"
      >
        {manualCount > 0 ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
        {badgeText && <span className="hidden min-[480px]:inline text-xs font-semibold tabular-nums">{badgeText}</span>}
      </ToolbarButton>

      {open && (
        <AnchoredToolbarPopover
          anchorRef={anchor}
          title={t('书签')}
          width={336}
          allowMobile
          compact
          onClose={() => {
            setOpen(false);
            setEditingId(null);
          }}
        >
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleAddCurrent}
              className="mobile-touch flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-600 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90 dark:hover:from-indigo-500 dark:hover:to-violet-600"
            >
              <BookmarkPlus className="h-4 w-4" />
              <span>{t('标记当前位置')}</span>
            </button>

            {auto && (
              <div className="space-y-1">
                <div className="flex items-center justify-between px-0.5 text-micro font-semibold text-gray-500 dark:text-gray-400">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {t('上次看到')}
                  </span>
                  <span>{formatRelativeTime(auto.updatedAt)}</span>
                </div>
                <div className="group flex items-center gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/60 p-1.5 transition hover:border-indigo-400 dark:border-indigo-500/30 dark:bg-indigo-950/30 dark:hover:border-indigo-400/60">
                  <button
                    type="button"
                    onClick={() => handleJump(auto)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    {renderThumbnail(auto)}
                    <div className="min-w-0 flex-1">
                      <div data-safe-mode-title="true" className="truncate text-xs font-semibold text-gray-900 dark:text-gray-100">
                        {auto.label}
                      </div>
                      {auto.summary && (
                        <div className="truncate text-micro text-gray-500 dark:text-gray-400">{auto.summary}</div>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={t('清除上次看到')}
                    title={t('清除')}
                    onClick={event => {
                      event.stopPropagation();
                      removeReadingBookmark(scope, auto.id);
                    }}
                    className="mobile-touch inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-gray-400 transition hover:bg-white/80 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {manual.length > 0 && (
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
                {manual.map(entry => {
                  const isEditing = editingId === entry.id;
                  return (
                    <div
                      key={entry.id}
                      className="group flex items-center gap-2 rounded-xl border border-gray-200/90 bg-white p-1.5 transition hover:border-indigo-400 dark:border-gray-700/80 dark:bg-gray-850 dark:hover:border-indigo-500/60"
                    >
                      {isEditing ? (
                        <div className="flex min-w-0 flex-1 items-center gap-1.5 px-1">
                          <input
                            type="text"
                            value={editingDraft}
                            autoFocus
                            maxLength={80}
                            aria-label={t('重命名书签')}
                            onChange={event => setEditingDraft(event.target.value)}
                            onKeyDown={event => {
                              if (event.key === 'Enter') { event.preventDefault(); commitRename(entry.id); }
                              if (event.key === 'Escape') { event.preventDefault(); setEditingId(null); }
                            }}
                            className="h-8 min-w-0 flex-1 rounded-lg border border-indigo-400 bg-white px-2 text-xs text-gray-900 outline-none dark:border-indigo-500 dark:bg-gray-900 dark:text-gray-100"
                          />
                          <button
                            type="button"
                            aria-label={t('保存名称')}
                            onClick={() => commitRename(entry.id)}
                            className="mobile-touch inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white hover:bg-indigo-500"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleJump(entry)}
                            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          >
                            {renderThumbnail(entry)}
                            <div className="min-w-0 flex-1">
                              <div data-safe-mode-title="true" className="truncate text-xs font-semibold text-gray-900 dark:text-gray-100">
                                {entry.label}
                              </div>
                              <div className="truncate text-micro text-gray-500 dark:text-gray-400">
                                {[entry.summary, formatRelativeTime(entry.updatedAt)].filter(Boolean).join(' · ')}
                              </div>
                            </div>
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              aria-label={t('重命名书签：{0}', [entry.label])}
                              title={t('重命名')}
                              onClick={event => beginRename(entry, event)}
                              className="mobile-touch inline-flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={t('删除书签：{0}', [entry.label])}
                              title={t('删除')}
                              onClick={event => {
                                event.stopPropagation();
                                removeReadingBookmark(scope, entry.id);
                              }}
                              className="mobile-touch inline-flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {!hasAny && (
              <p className="py-3 text-center text-xs text-gray-400 dark:text-gray-500">{t('暂无书签')}</p>
            )}
          </div>
        </AnchoredToolbarPopover>
      )}
    </div>
  );
}

/** 卡片悬停快捷书签按钮：已标记的卡片常亮实心书签图标，未标记的卡片悬停显露。 */
export const CardBookmarkActionButton: React.FC<{
  active: boolean;
  label: string;
  onToggle: () => void;
  className?: string;
}> = ({ active, label, onToggle, className = '' }) => (
  <button
    type="button"
    data-image-action-item
    aria-pressed={active}
    aria-label={active ? t('移除书签：{0}', [label]) : t('加入书签：{0}', [label])}
    title={active ? t('移除书签') : t('加入书签')}
    onClick={event => {
      event.stopPropagation();
      onToggle();
    }}
    className={`${active ? '!border-amber-400 !bg-amber-500 !text-white shadow-md' : 'hover-reveal-md'} ${IMAGE_CARD_ACTION_CLASS} inline-flex shrink-0 items-center justify-center transition ${className}`}
  >
    <Bookmark className={`h-4 w-4 ${active ? 'fill-current' : ''}`} />
  </button>
);

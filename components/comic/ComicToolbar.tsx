import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Save,
  Plus,
  Redo2,
  Settings2,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import type { ComicBook } from '../../services/comic/comicBookshelf';
import type {
  ComicBookSpec,
  ComicExportFormat,
  ComicPageDraft,
  ComicStudioPreferences,
} from '../../services/comic/comicTypes';
import {
  IconButton,
  InlineSpinner,
  SegmentedControl,
  ToolbarButton,
  ToolbarDivider,
  WorkspaceToolbar,
} from '../DesignSystem';
import { SETTINGS_BTN_NEUTRAL, SETTINGS_BTN_PRIMARY } from '../SettingsUI';
import { AnchoredToolbarPopover } from '../ToolbarPopover';
import { MobileOverflowMenu } from '../MobileUI';
import { useMobileLayout } from '../TouchActionMenu';
import { ComicPageThumbVisual } from './ComicPageStrip';
import { ComicCanvasAssistPopover } from './ComicSettingsPopover';

interface ComicToolbarProps {
  draft: ComicPageDraft;
  book?: ComicBook;
  bookTitle?: string;
  activePageId?: string;
  pageIndex?: number;
  pageTotal?: number;
  canUndo: boolean;
  canRedo: boolean;
  exporting: boolean;
  exportingZip?: boolean;
  zipProgressText?: string;
  onOpenBookshelf?: () => void;
  onOpenCreateBook?: () => void;
  onOpenBookSpec?: () => void;
  onSelectPage?: (bookId: string, pageId: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  /** 手动保存当前页状态：idle=可保存，saving=保存中，saved=刚保存成功。 */
  saveState?: 'idle' | 'saving' | 'saved';
  onSaveNow?: () => void;
  onExport: () => void;
  onExportBookZip?: (book: ComicBook) => void;
  preferences?: ComicStudioPreferences;
  onUpdatePreferences?: (patch: Partial<ComicStudioPreferences>) => void;
  bookSpec?: ComicBookSpec;
  onLiveBookLayoutChange?: (patch: Partial<ComicBookSpec>, options?: { commit?: boolean; reorderNow?: boolean }) => void;
  centerSlot?: React.ReactNode;
  /** 纸张的水平中线，按浏览器视口坐标定位。 */
  paperCenterX?: number;
  onUpdateDraft?: (updater: (current: ComicPageDraft) => ComicPageDraft, commit?: boolean) => void;
}

/** 漫画工坊顶栏：始终静止，不随当前工具插入任何动态选项。 */
export const ComicToolbar: React.FC<ComicToolbarProps> = ({
  draft,
  book,
  bookTitle,
  activePageId,
  pageIndex = 0,
  pageTotal = 1,
  canUndo,
  canRedo,
  exporting,
  exportingZip = false,
  zipProgressText,
  onOpenBookshelf,
  onOpenCreateBook,
  onOpenBookSpec,
  onSelectPage,
  onUndo,
  onRedo,
  saveState = 'idle',
  onSaveNow,
  onExport,
  onExportBookZip,
  preferences,
  onUpdatePreferences,
  bookSpec,
  onLiveBookLayoutChange,
  centerSlot,
  paperCenterX,
  onUpdateDraft,
}) => {
  useLanguage();
  const mobile = useMobileLayout();
  const [activePopover, setActivePopover] = useState<null | 'breadcrumb' | 'export' | 'assist'>(null);
  const togglePopover = (kind: 'breadcrumb' | 'export' | 'assist') =>
    setActivePopover(cur => (cur === kind ? null : kind));
  const breadcrumbBtnRef = useRef<HTMLButtonElement>(null);
  const exportBtnRef = useRef<HTMLSpanElement>(null);
  const assistBtnRef = useRef<HTMLSpanElement>(null);
  const centerTrackRef = useRef<HTMLDivElement>(null);
  const centerInnerRef = useRef<HTMLDivElement>(null);
  const hasCenterSlot = Boolean(centerSlot);

  // 以纸张中线为轴分配工具区，宽度不足则由工具条收起文字，给两侧操作让位。
  useLayoutEffect(() => {
    const track = centerTrackRef.current;
    const inner = centerInnerRef.current;
    if (!track || !inner) return;

    const update = () => {
      const { left, width } = track.getBoundingClientRect();
      const shift = paperCenterX === undefined ? 0 : paperCenterX - (left + width / 2);
      // 单侧留出偏移量的两倍，余下区域的中心即为目标中线。至少留出六个图标的位置。
      const margin = `clamp(0px, ${Math.round(Math.abs(shift) * 2)}px, 100% - 64 * var(--spacing))`;
      inner.style.marginLeft = shift > 0 ? margin : '';
      inner.style.marginRight = shift < 0 ? margin : '';
    };

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(track);
    update();
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [paperCenterX, hasCenterSlot]);

  const pages = book?.pages || [];

  return (
    <WorkspaceToolbar scrollable={false}>
      <div className="@container relative flex w-full min-w-0 items-center gap-2">
      {/* 左区：文档面包屑 */}
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          ref={breadcrumbBtnRef}
          type="button"
          aria-label={t('切换页面与作品')}
          title={bookTitle || t('速写单页集')}
          aria-haspopup="dialog"
          aria-expanded={activePopover === 'breadcrumb'}
          onClick={() => togglePopover('breadcrumb')}
          className="inline-flex h-9 min-w-0 items-center gap-1 rounded-xl px-1 transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 @[36rem]:gap-2 @[36rem]:px-2.5 dark:hover:bg-gray-800"
        >
          <span className="max-w-32 truncate text-sm font-semibold text-gray-900 dark:text-gray-100 sm:max-w-44 md:hidden md:@[36rem]:inline">
            {bookTitle || t('速写单页集')}
          </span>
          <span className="flex-none rounded-md bg-gray-100 px-1.5 py-0.5 text-micro font-medium tabular-nums text-gray-500 dark:bg-gray-800 dark:text-gray-400">
            {pageIndex + 1}/{Math.max(1, pageTotal)}
          </span>
          <ChevronDown className="h-3.5 w-3.5 flex-none text-gray-400" aria-hidden="true" />
        </button>

      </div>

      {/* 中区：桌面端内嵌画布工具条（由父级按断点注入），弹性占用中段空间并与左右区互不重叠 */}
      {centerSlot && (
        <div ref={centerTrackRef} className="hidden min-w-[min(16rem,45cqw)] flex-1 items-center px-1 md:flex">
          <div ref={centerInnerRef} className="@container flex min-w-0 flex-1 justify-center">
            {centerSlot}
          </div>
        </div>
      )}

      {/* 右区：撤销 重做 | 导出 | 设置 */}
      <div className="ml-auto flex flex-none items-center gap-1">
        <IconButton tone="ghost" label={t('撤销')} disabled={!canUndo} onClick={onUndo}>
          <Undo2 />
        </IconButton>
        <IconButton tone="ghost" label={t('重做')} disabled={!canRedo} onClick={onRedo}>
          <Redo2 />
        </IconButton>
        <ToolbarDivider className="hidden sm:inline-block" />
        {onSaveNow && (
          <span className="inline-flex flex-none">
            <ToolbarButton
              tone="neutral"
              aria-label={saveState === 'saving' ? t('保存中…') : saveState === 'saved' ? t('已保存') : t('保存当前页')}
              aria-keyshortcuts="Control+S Meta+S"
              title={`${t('保存当前页')} (Ctrl+S)`}
              disabled={saveState === 'saving'}
              onClick={onSaveNow}
              className="px-2 sm:px-2.5"
            >
              {saveState === 'saving' ? <InlineSpinner /> : saveState === 'saved' ? <Check /> : <Save />}
              <span className="hidden sm:max-md:inline @[64rem]:inline">
                {saveState === 'saving' ? t('保存中…') : saveState === 'saved' ? t('已保存') : t('保存')}
              </span>
            </ToolbarButton>
          </span>
        )}
        <span ref={exportBtnRef} className="inline-flex flex-none">
          <ToolbarButton
            tone="neutral"
            aria-label={t('导出')}
            title={t('导出')}
            aria-haspopup="dialog"
            aria-expanded={activePopover === 'export'}
            data-glass-active={activePopover === 'export' || undefined}
            onClick={() => togglePopover('export')}
            className={`px-2.5 sm:px-3 ${activePopover === 'export' ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : ''}`}
          >
            {exporting ? <InlineSpinner /> : <Download />}
            <span className="hidden sm:max-md:inline @[64rem]:inline">{exporting ? t('导出中…') : t('导出')}</span>
          </ToolbarButton>
        </span>
        {mobile ? (
          <span ref={assistBtnRef} className="inline-flex flex-none">
            <MobileOverflowMenu items={preferences && onUpdatePreferences && bookSpec && onLiveBookLayoutChange
              ? [{ label: '画布与版式设置', icon: <Settings2 />, onClick: () => setActivePopover('assist') }]
              : []} />
          </span>
        ) : preferences && onUpdatePreferences && bookSpec && onLiveBookLayoutChange && (
          <span ref={assistBtnRef} className="inline-flex flex-none">
            <IconButton
              tone="ghost"
              label={t('画布与版式设置')}
              aria-haspopup="dialog"
              aria-expanded={activePopover === 'assist'}
              data-glass-active={activePopover === 'assist' || undefined}
              onClick={() => togglePopover('assist')}
              className={activePopover === 'assist' ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : ''}
            >
              <Settings2 />
            </IconButton>
          </span>
        )}
      </div>

      {activePopover === 'export' && (
        <AnchoredToolbarPopover
          title={t('导出')}
          anchorRef={exportBtnRef}
          allowMobile
          width={280}
          onClose={() => setActivePopover(null)}
        >
          <div className="space-y-3 text-xs">
            {preferences && onUpdatePreferences && (
              <>
                <div className="space-y-1">
                  <span className="block text-micro font-medium text-gray-600 dark:text-gray-300">{t('导出倍率')}</span>
                  <SegmentedControl<'1' | '2'>
                    mode="buttons"
                    size="sm"
                    ariaLabel={t('导出倍率')}
                    value={String(preferences.exportScale) as '1' | '2'}
                    onChange={v => onUpdatePreferences({ exportScale: v === '2' ? 2 : 1 })}
                    className="w-full [&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-1.5"
                    options={[
                      { value: '1', label: '1×' },
                      { value: '2', label: '2×' },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <span className="block text-micro font-medium text-gray-600 dark:text-gray-300">{t('导出格式')}</span>
                  <SegmentedControl<ComicExportFormat>
                    mode="buttons"
                    size="sm"
                    ariaLabel={t('导出格式')}
                    value={preferences.exportFormat}
                    onChange={format => onUpdatePreferences({ exportFormat: format })}
                    className="w-full [&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-1.5"
                    options={[
                      { value: 'png', label: 'PNG' },
                      { value: 'webp', label: 'WebP' },
                    ]}
                  />
                </div>
              </>
            )}
            <button
              type="button"
              data-appearance="control"
              data-tone="primary"
              disabled={exporting}
              onClick={() => {
                onExport();
                setActivePopover(null);
              }}
              className={`${SETTINGS_BTN_PRIMARY} w-full`}
            >
              {exporting ? t('导出中…') : t('导出当前页')}
            </button>
            {book && onExportBookZip && (
              <button
                type="button"
                data-appearance="control"
                data-tone="neutral"
                disabled={exportingZip}
                onClick={() => {
                  onExportBookZip(book);
                  setActivePopover(null);
                }}
                className={`${SETTINGS_BTN_NEUTRAL} w-full`}
              >
                {exportingZip && zipProgressText ? zipProgressText : t('整话打包 ZIP')}
              </button>
            )}
          </div>
        </AnchoredToolbarPopover>
      )}

      {activePopover === 'assist' && preferences && onUpdatePreferences && bookSpec && onLiveBookLayoutChange && (
        <ComicCanvasAssistPopover
          anchorRef={assistBtnRef}
          preferences={preferences}
          spec={bookSpec}
          snapEnabled={draft.snapEnabled}
          onToggleSnap={onUpdateDraft ? () => onUpdateDraft(cur => ({ ...cur, snapEnabled: !cur.snapEnabled }), true) : undefined}
          onUpdatePreferences={onUpdatePreferences}
          onLayoutChange={onLiveBookLayoutChange}
          onOpenBookSpec={onOpenBookSpec}
          onClose={() => setActivePopover(null)}
        />
      )}

      </div>

      {/* 页面与作品弹层：页面列表 + 打开书架 */}
      {activePopover === 'breadcrumb' && (
        <AnchoredToolbarPopover
          title={t('页面与作品')}
          anchorRef={breadcrumbBtnRef}
          allowMobile
          width={360}
          onClose={() => setActivePopover(null)}
        >
          <div className="space-y-3">
            {book && pages.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1 md:grid md:max-h-64 md:grid-cols-3 md:overflow-y-auto">
                {pages.map((page, index) => {
                  const isActive = page.id === (activePageId || draft.id);
                  const pageNum = String(index + 1).padStart(2, '0');
                  return (
                    <button
                      key={page.id}
                      type="button"
                      onClick={() => {
                        onSelectPage?.(book.id, page.id);
                        setActivePopover(null);
                      }}
                      className={`flex w-24 flex-none flex-col rounded-xl border p-1.5 text-left transition-colors md:w-auto ${isActive ? 'border-indigo-300 bg-indigo-50/60 ring-2 ring-indigo-500/15 dark:border-indigo-700 dark:bg-indigo-950/30' : 'border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700'}`}
                    >
                      <div
                        className="w-full overflow-hidden rounded-lg bg-white ring-1 ring-black/5 dark:bg-gray-900"
                        style={{ aspectRatio: `${page.width} / ${page.height}` }}
                      >
                        <ComicPageThumbVisual page={page} />
                      </div>
                      <div className="mt-1 flex h-5 items-center px-0.5">
                        <span className={`text-micro font-semibold tabular-nums ${isActive ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-400'}`}>
                          {pageNum}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {(onOpenBookSpec || onOpenCreateBook) && (
              <div className="grid grid-cols-2 gap-1.5">
                {onOpenBookSpec && (
                  <ToolbarButton
                    tone="neutral"
                    onClick={() => {
                      setActivePopover(null);
                      onOpenBookSpec();
                    }}
                    className="w-full"
                  >
                    <SlidersHorizontal />
                    <span>{t('作品规格')}</span>
                  </ToolbarButton>
                )}
                {onOpenCreateBook && (
                  <ToolbarButton
                    tone="neutral"
                    onClick={() => {
                      setActivePopover(null);
                      onOpenCreateBook();
                    }}
                    className="w-full"
                  >
                    <Plus />
                    <span>{t('新建作品')}</span>
                  </ToolbarButton>
                )}
              </div>
            )}

            {onOpenBookshelf && (
              <ToolbarButton
                tone="neutral"
                onClick={() => {
                  setActivePopover(null);
                  onOpenBookshelf();
                }}
                className="w-full"
              >
                <BookOpen />
                <span>{t('打开书架')}</span>
              </ToolbarButton>
            )}
          </div>
        </AnchoredToolbarPopover>
      )}

    </WorkspaceToolbar>
  );
};

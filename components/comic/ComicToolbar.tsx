import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Download,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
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
import { isDefaultComicPageTitle } from '../../services/comic/comicGeometry';
import { AnchoredToolbarPopover, TOOLBAR_FIELD_CLASS } from '../ToolbarPopover';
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
  pageStripOpen?: boolean;
  inspectorOpen: boolean;
  onTogglePageStrip?: () => void;
  onOpenBookshelf?: () => void;
  onOpenCreateBook?: () => void;
  onOpenBookSpec?: () => void;
  onSelectPage?: (bookId: string, pageId: string) => void;
  onChangeTitle: (title: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleInspector: () => void;
  onExport: () => void;
  onExportBookZip?: (book: ComicBook) => void;
  preferences?: ComicStudioPreferences;
  onUpdatePreferences?: (patch: Partial<ComicStudioPreferences>) => void;
  bookSpec?: ComicBookSpec;
  onLiveBookLayoutChange?: (patch: Partial<ComicBookSpec>, options?: { commit?: boolean; reorderNow?: boolean }) => void;
  centerSlot?: React.ReactNode;
  /** 漫画画布容器 ref，用于将顶栏中区工具条与画布中心轴对齐。 */
  canvasAnchorRef?: React.RefObject<HTMLElement | null>;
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
  pageStripOpen = true,
  inspectorOpen,
  onTogglePageStrip,
  onOpenBookshelf,
  onOpenCreateBook,
  onOpenBookSpec,
  onSelectPage,
  onChangeTitle,
  onUndo,
  onRedo,
  onToggleInspector,
  onExport,
  onExportBookZip,
  preferences,
  onUpdatePreferences,
  bookSpec,
  onLiveBookLayoutChange,
  centerSlot,
  canvasAnchorRef,
  onUpdateDraft,
}) => {
  useLanguage();
  const [activePopover, setActivePopover] = useState<null | 'breadcrumb' | 'export' | 'assist'>(null);
  const togglePopover = (kind: 'breadcrumb' | 'export' | 'assist') =>
    setActivePopover(cur => (cur === kind ? null : kind));
  const breadcrumbBtnRef = useRef<HTMLButtonElement>(null);
  const exportBtnRef = useRef<HTMLSpanElement>(null);
  const assistBtnRef = useRef<HTMLSpanElement>(null);
  const centerTrackRef = useRef<HTMLDivElement>(null);
  const centerInnerRef = useRef<HTMLDivElement>(null);
  const hasCenterSlot = Boolean(centerSlot);

  // 将顶栏中区工具条按画布容器中心轴平移，并夹紧在可用中段轨道内防止与左右区重叠。
  useLayoutEffect(() => {
    const track = centerTrackRef.current;
    const inner = centerInnerRef.current;
    if (!track || !inner) return;

    let observer: ResizeObserver | null = null;
    let observedCanvas: HTMLElement | null = null;
    const update = () => {
      const canvas = canvasAnchorRef?.current ?? null;
      if (observer && canvas && canvas !== observedCanvas) {
        observer.observe(canvas);
        observedCanvas = canvas;
      }
      const trackRect = track.getBoundingClientRect();
      const innerRect = inner.getBoundingClientRect();
      const canvasRect = canvas?.getBoundingClientRect();
      if (!canvas || !canvasRect || trackRect.width <= 0 || innerRect.width <= 0 || canvasRect.width <= 0) {
        inner.style.transform = '';
        return;
      }
      const trackCenter = trackRect.left + trackRect.width / 2;
      const canvasCenter = canvasRect.left + canvasRect.width / 2;
      const desiredShift = canvasCenter - trackCenter;
      const maxShift = Math.max(0, (trackRect.width - innerRect.width) / 2 - 4);
      const clampedShift = Math.round(Math.max(-maxShift, Math.min(maxShift, desiredShift)));
      inner.style.transform = clampedShift === 0 ? '' : `translateX(${clampedShift}px)`;
    };

    observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(track);
    observer?.observe(inner);
    update();
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [canvasAnchorRef, hasCenterSlot, pageStripOpen, inspectorOpen]);

  const pages = book?.pages || [];
  const isDefaultTitle = isDefaultComicPageTitle(draft.title);
  const breadcrumbTitle = isDefaultTitle
    ? `第 ${pageIndex + 1} 页`
    : (draft.title || t('未命名漫画页'));
  const titleFieldValue = isDefaultTitle ? `第 ${pageIndex + 1} 页` : draft.title;

  return (
    <WorkspaceToolbar scrollable={false}>
      <div className="relative flex w-full min-w-0 items-center gap-2">
      {/* 左区：页条收起/展开按钮（固定位置，不随页条状态跳动）+ 文档面包屑 */}
      <div className="flex min-w-0 items-center gap-1.5">
        {onTogglePageStrip && (
          <span className="hidden flex-none md:inline-flex">
            <IconButton
              tone="ghost"
              label={t(pageStripOpen ? '收起漫画页条' : '展开漫画页条')}
              aria-pressed={pageStripOpen}
              onClick={onTogglePageStrip}
            >
              {pageStripOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
            </IconButton>
          </span>
        )}
        <button
          ref={breadcrumbBtnRef}
          type="button"
          aria-label={t('切换页面与作品')}
          aria-haspopup="dialog"
          aria-expanded={activePopover === 'breadcrumb'}
          onClick={() => togglePopover('breadcrumb')}
          className="flex h-10 min-w-0 items-center gap-1.5 rounded-xl px-2.5 transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:bg-gray-800"
        >
          <BookOpen className="h-4 w-4 flex-none text-gray-400" aria-hidden="true" />
          <span className="hidden max-w-36 truncate text-sm font-medium text-gray-500 dark:text-gray-400 sm:inline">
            {bookTitle || t('速写单页集')}
          </span>
          <span className="hidden flex-none text-gray-300 dark:text-gray-600 sm:inline" aria-hidden="true">/</span>
          <span className="max-w-48 truncate text-sm font-bold text-gray-900 dark:text-gray-100">
            {breadcrumbTitle}
          </span>
          <span className="flex-none text-micro tabular-nums text-gray-400">
            {pageIndex + 1}/{Math.max(1, pageTotal)}
          </span>
          <ChevronDown className="h-3.5 w-3.5 flex-none text-gray-400" aria-hidden="true" />
        </button>

      </div>

      {/* 中区：桌面端内嵌画布工具条（由父级按断点注入），弹性占用中段空间并与左右区互不重叠 */}
      {centerSlot && (
        <div ref={centerTrackRef} className="@container hidden min-w-0 flex-1 items-center justify-center px-1 md:flex">
          <div ref={centerInnerRef} className="inline-flex max-w-full flex-none">
            {centerSlot}
          </div>
        </div>
      )}

      {/* 右区：撤销 重做 | 导出 | 设置 | 右栏开关 */}
      <div className="ml-auto flex flex-none items-center gap-1">
        <IconButton tone="ghost" label={t('撤销')} disabled={!canUndo} onClick={onUndo}>
          <Undo2 />
        </IconButton>
        <IconButton tone="ghost" label={t('重做')} disabled={!canRedo} onClick={onRedo}>
          <Redo2 />
        </IconButton>
        <ToolbarDivider className="hidden sm:inline-block" />
        <span ref={exportBtnRef} className="inline-flex flex-none">
          <ToolbarButton
            tone="neutral"
            aria-label={t('导出')}
            aria-haspopup="dialog"
            aria-expanded={activePopover === 'export'}
            data-glass-active={activePopover === 'export' || undefined}
            onClick={() => togglePopover('export')}
            className={`px-2.5 sm:px-3 ${activePopover === 'export' ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : ''}`}
          >
            {exporting ? <InlineSpinner /> : <Download />}
            <span className="hidden sm:inline">{exporting ? t('导出中…') : t('导出')}</span>
          </ToolbarButton>
        </span>
        {preferences && onUpdatePreferences && bookSpec && onLiveBookLayoutChange && (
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
        <span className="hidden flex-none md:inline-flex">
          <IconButton
            tone="ghost"
            label={inspectorOpen ? t('收起属性面板') : t('展开属性面板')}
            aria-pressed={inspectorOpen}
            onClick={onToggleInspector}
          >
            {inspectorOpen ? <PanelRightClose /> : <PanelRightOpen />}
          </IconButton>
        </span>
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

      {/* 面包屑弹层：页标题 + 页面列表 + 打开书架 */}
      {activePopover === 'breadcrumb' && (
        <AnchoredToolbarPopover
          title={t('页面与作品')}
          anchorRef={breadcrumbBtnRef}
          allowMobile
          width={360}
          onClose={() => setActivePopover(null)}
        >
          <div className="space-y-3">
            <input
              type="text"
              aria-label={t('漫画页标题')}
              value={titleFieldValue}
              onChange={event => onChangeTitle(event.target.value)}
              placeholder={t('未命名漫画页')}
              className={`${TOOLBAR_FIELD_CLASS} mt-0`}
            />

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
                      <div className="mt-1 flex items-center gap-1 px-0.5">
                        <span className={`flex-none text-micro font-semibold tabular-nums ${isActive ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-400'}`}>
                          {pageNum}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-micro text-gray-500 dark:text-gray-400">
                          {page.title || t('未命名漫画页')}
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

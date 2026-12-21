import React, { useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Download,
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
import type { ComicStoryboardAiConfig } from '../../services/promptAgent';
import type {
  ComicAiPagePlan,
  ComicCreationMode,
  ComicExportFormat,
  ComicPageDraft,
  ComicStudioPreferences,
  ComicV5ModelId,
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
import { AnchoredToolbarPopover, TOOLBAR_FIELD_CLASS } from '../ToolbarPopover';
import { ComicPageThumbVisual } from './ComicPageStrip';
import { ComicCanvasAssistPopover, ComicGenerationPopover } from './ComicSettingsPopover';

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
  lastGeneratedSeed?: number;
  aiStoryboardConfig?: ComicStoryboardAiConfig | null;
  togglingAiCreativeDirect?: boolean;
  planningAiStoryboard?: boolean;
  onUpdatePreferences?: (patch: Partial<ComicStudioPreferences>) => void;
  onChangeMode?: (mode: ComicCreationMode) => void;
  onUpdateDraft?: (updater: (current: ComicPageDraft) => ComicPageDraft, commit?: boolean) => void;
  onUpdateAiPage?: (updater: (aiPage: ComicAiPagePlan) => ComicAiPagePlan, commit?: boolean) => void;
  onOpenAiConfigModal?: () => void;
  onToggleAiCreativeDirect?: () => void;
}

const shortModelLabel = (model: ComicV5ModelId): string => {
  if (model === 'nai-diffusion-5-full-medium') return 'V5 Medium';
  if (model === 'nai-diffusion-5-curated') return 'V5 Curated';
  return 'V5 High';
};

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
  lastGeneratedSeed,
  aiStoryboardConfig,
  togglingAiCreativeDirect,
  planningAiStoryboard,
  onUpdatePreferences,
  onChangeMode,
  onUpdateDraft,
  onUpdateAiPage,
  onOpenAiConfigModal,
  onToggleAiCreativeDirect,
}) => {
  useLanguage();
  const [activePopover, setActivePopover] = useState<null | 'breadcrumb' | 'generation' | 'export' | 'assist'>(null);
  const togglePopover = (kind: 'breadcrumb' | 'generation' | 'export' | 'assist') =>
    setActivePopover(cur => (cur === kind ? null : kind));
  const breadcrumbBtnRef = useRef<HTMLButtonElement>(null);
  const generationBtnRef = useRef<HTMLSpanElement>(null);
  const exportBtnRef = useRef<HTMLSpanElement>(null);
  const assistBtnRef = useRef<HTMLSpanElement>(null);
  const pages = book?.pages || [];

  return (
    <WorkspaceToolbar scrollable={false}>
      <div className="relative flex w-full min-w-0 items-center gap-2">
      {/* 左区：页条展开按钮 + 文档面包屑 */}
      <div className="flex min-w-0 items-center gap-1.5">
        {onTogglePageStrip && !pageStripOpen && (
          <span className="hidden flex-none md:inline-flex">
            <IconButton
              tone="ghost"
              label={t('展开漫画页条')}
              onClick={onTogglePageStrip}
            >
              <PanelLeftOpen />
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
            {draft.title || t('未命名漫画页')}
          </span>
          <span className="flex-none text-micro tabular-nums text-gray-400">
            {pageIndex + 1}/{Math.max(1, pageTotal)}
          </span>
          <ChevronDown className="h-3.5 w-3.5 flex-none text-gray-400" aria-hidden="true" />
        </button>

      </div>

      {/* 中区：生成与模式状态胶囊（桌面按左右侧栏真实宽度偏移，与漫画页及底部操作条严格共轴居中） */}
      {onUpdateDraft && (
        <span
          ref={generationBtnRef}
          className={`ml-2 hidden flex-none sm:inline-flex lg:absolute lg:ml-0 lg:-translate-x-1/2 lg:transition-[left] lg:duration-150 ${
            pageStripOpen && inspectorOpen
              ? 'lg:left-[max(260px,calc(50%-112px))] 2xl:left-[max(260px,calc(50%-124px))]'
              : !pageStripOpen && inspectorOpen
                ? 'lg:left-[max(260px,calc(50%-180px))] 2xl:left-[max(260px,calc(50%-200px))]'
                : pageStripOpen && !inspectorOpen
                  ? 'lg:left-[calc(50%+68px)] 2xl:left-[calc(50%+76px)]'
                  : 'lg:left-1/2'
          }`}
        >
          <ToolbarButton
            tone="neutral"
            aria-label={t('生成与模式设置')}
            aria-haspopup="dialog"
            aria-expanded={activePopover === 'generation'}
            data-glass-active={activePopover === 'generation' || undefined}
            onClick={() => togglePopover('generation')}
            className={`comic-status-pill rounded-xl border border-gray-200/85 bg-gray-100/75 px-3 text-xs font-medium dark:border-white/12 dark:bg-white/[0.06] ${activePopover === 'generation' ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : ''}`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
            <span className="font-semibold text-gray-700 dark:text-gray-200">
              {draft.creationMode === 'ai-page' ? t('AI 整页') : t('逐格')}
            </span>
            <span className="text-gray-300 dark:text-gray-600" aria-hidden="true">·</span>
            <span className="font-semibold text-gray-700 dark:text-gray-200">{shortModelLabel(draft.v5Model)}</span>
            <span className="text-gray-300 dark:text-gray-600" aria-hidden="true">·</span>
            <span className="text-gray-600 dark:text-gray-300">{draft.colorMode === 'monochrome' ? t('黑白') : t('全彩')}</span>
          </ToolbarButton>
        </span>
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
        {preferences && onUpdatePreferences && (
          <span ref={assistBtnRef} className="inline-flex flex-none">
            <IconButton
              tone="ghost"
              label={t('画布辅助')}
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
            data-glass-active={inspectorOpen || undefined}
            onClick={onToggleInspector}
            className={inspectorOpen ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : ''}
          >
            {inspectorOpen ? <PanelRightClose /> : <PanelRightOpen />}
          </IconButton>
        </span>
      </div>

      {activePopover === 'generation' && onUpdateDraft && (
        <ComicGenerationPopover
          anchorRef={generationBtnRef}
          draft={draft}
          lastGeneratedSeed={lastGeneratedSeed}
          aiStoryboardConfig={aiStoryboardConfig}
          togglingAiCreativeDirect={togglingAiCreativeDirect}
          planningAiStoryboard={planningAiStoryboard}
          onChangeMode={onChangeMode}
          onUpdateDraft={onUpdateDraft}
          onUpdateAiPage={onUpdateAiPage}
          onOpenAiConfigModal={onOpenAiConfigModal}
          onToggleAiCreativeDirect={onToggleAiCreativeDirect}
          onClose={() => setActivePopover(null)}
        />
      )}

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

      {activePopover === 'assist' && preferences && onUpdatePreferences && (
        <ComicCanvasAssistPopover
          anchorRef={assistBtnRef}
          preferences={preferences}
          snapEnabled={draft.snapEnabled}
          onToggleSnap={onUpdateDraft ? () => onUpdateDraft(cur => ({ ...cur, snapEnabled: !cur.snapEnabled }), true) : undefined}
          onUpdatePreferences={onUpdatePreferences}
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
              value={draft.title}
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

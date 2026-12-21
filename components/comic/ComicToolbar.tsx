import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  BookmarkPlus,
  ChevronDown,
  Download,
  LayoutGrid,
  LayoutTemplate,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  Settings2,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import {
  COMIC_LAYOUT_TEMPLATES,
  COMIC_LAYOUT_TEMPLATE_CATEGORIES,
  type ComicLayoutTemplateCategory,
  type ComicTemplateScope,
} from '../../services/comic/comicGeometry';
import type { ComicBook } from '../../services/comic/comicBookshelf';
import type { ComicCustomTemplate } from '../../services/comic/comicCustomTemplates';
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
  CloseButton,
  IconButton,
  InlineSpinner,
  SegmentedControl,
  ToolbarButton,
  ToolbarDivider,
  WorkspaceToolbar,
} from '../DesignSystem';
import { ImagePreviewPortal } from '../ImagePreviewPortal';
import { SETTINGS_BTN_NEUTRAL, SETTINGS_BTN_PRIMARY } from '../SettingsUI';
import { AnchoredToolbarPopover, TOOLBAR_FIELD_CLASS } from '../ToolbarPopover';
import { ComicPageThumbVisual } from './ComicPageStrip';
import { ComicCanvasAssistPopover, ComicGenerationPopover } from './ComicSettingsPopover';
import {
  ComicTemplatePreview,
  getBuiltinTemplatePreviewPanels,
  toPreviewPanelsFromCustom,
} from './ComicTemplatePreview';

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
  onSelectPaperPreset: (presetId: string) => void;
  onApplyTemplate: (templateId: string, scope?: ComicTemplateScope) => void;
  customTemplates: ComicCustomTemplate[];
  onSaveCustomTemplate: (label: string) => void;
  onApplyCustomTemplate: (templateId: string, scope?: ComicTemplateScope) => void;
  onDeleteCustomTemplate: (templateId: string) => void;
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
  onSelectPaperPreset,
  onApplyTemplate,
  customTemplates,
  onSaveCustomTemplate,
  onApplyCustomTemplate,
  onDeleteCustomTemplate,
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
  const [activePopover, setActivePopover] = useState<null | 'breadcrumb' | 'generation' | 'templates' | 'export' | 'assist'>(null);
  const togglePopover = (kind: 'breadcrumb' | 'generation' | 'templates' | 'export' | 'assist') =>
    setActivePopover(cur => (cur === kind ? null : kind));
  const [newTemplateName, setNewTemplateName] = useState('');
  const [templateCategory, setTemplateCategory] = useState<'all' | ComicLayoutTemplateCategory>('all');
  const [templateScope, setTemplateScope] = useState<ComicTemplateScope>('full');
  const [wideTemplatesOpen, setWideTemplatesOpen] = useState(false);
  const breadcrumbBtnRef = useRef<HTMLButtonElement>(null);
  const pageMenuBtnRef = useRef<HTMLSpanElement>(null);
  const generationBtnRef = useRef<HTMLSpanElement>(null);
  const exportBtnRef = useRef<HTMLSpanElement>(null);
  const assistBtnRef = useRef<HTMLSpanElement>(null);
  const isSpreadPaper = draft.paperPresetId === 'manga-spread';
  const pages = book?.pages || [];

  useEffect(() => {
    if (!isSpreadPaper) setTemplateScope('full');
  }, [isSpreadPaper]);

  useEffect(() => {
    if (!wideTemplatesOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWideTemplatesOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [wideTemplatesOpen]);

  return (
    <WorkspaceToolbar scrollable={false}>
      {/* 左区：作品/页面面包屑 + 画幅规格 */}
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

        {onUpdateDraft && (
          <span ref={generationBtnRef} className="hidden flex-none sm:inline-flex">
            <ToolbarButton
              tone="neutral"
              aria-label={t('生成与模式设置')}
              aria-haspopup="dialog"
              aria-expanded={activePopover === 'generation'}
              onClick={() => togglePopover('generation')}
              className={`text-xs font-medium ${activePopover === 'generation' ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : ''}`}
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

        <span ref={pageMenuBtnRef} className="hidden flex-none sm:inline-flex">
          <ToolbarButton
            tone="neutral"
            aria-label={t('分镜模板')}
            aria-haspopup="dialog"
            aria-expanded={activePopover === 'templates'}
            onClick={() => togglePopover('templates')}
            className={`text-xs font-medium ${activePopover === 'templates' ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : ''}`}
          >
            <LayoutTemplate className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
            <span>{t('分镜模板')}</span>
          </ToolbarButton>
        </span>
      </div>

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
          onOpenBookSpec={onOpenBookSpec}
          onClose={() => setActivePopover(null)}
        />
      )}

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

      {/* 分镜模板弹层 */}
      {activePopover === 'templates' && (
        <AnchoredToolbarPopover
          title={t('分镜模板')}
          anchorRef={pageMenuBtnRef}
          onClose={() => setActivePopover(null)}
          width={416}
        >
          <div className="space-y-3 p-1 text-xs">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-gray-700 dark:text-gray-200">
                  <LayoutTemplate className="h-3.5 w-3.5 text-indigo-500" />
                  {t('一键分镜模板')}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    setWideTemplatesOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-meta font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                >
                  <LayoutGrid className="h-3 w-3" />
                  {t('大图浏览')}
                </button>
              </div>

              {isSpreadPaper && (
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="px-1 text-meta font-medium text-gray-500 dark:text-gray-400">{t('对开页区域')}</span>
                  <SegmentedControl
                    mode="buttons"
                    size="sm"
                    ariaLabel={t('对开页区域')}
                    value={templateScope}
                    onChange={setTemplateScope}
                    options={[
                      { value: 'full', label: '整页' },
                      { value: 'left', label: '左半页' },
                      { value: 'right', label: '右半页' },
                    ]}
                  />
                </div>
              )}

              {/* 个人自定义分镜模板保存与复用 */}
              <div className="mb-2 flex items-center gap-1.5 rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-1.5 dark:border-indigo-900/60 dark:bg-indigo-950/20">
                <input
                  type="text"
                  aria-label={t('自定义模板名称')}
                  value={newTemplateName}
                  onChange={e => setNewTemplateName(e.target.value)}
                  placeholder={t('将当前分镜存为模板…')}
                  className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-meta text-gray-800 outline-none focus:border-indigo-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                />
                <button
                  data-appearance="control"
                  data-tone="primary"
                  type="button"
                  onClick={() => {
                    const label = newTemplateName.trim() || `${draft.title || t('自定义分镜')} (${draft.creationMode === 'ai-page' ? draft.aiPage.guidePanels.length : draft.panels.length}${t('格')})`;
                    onSaveCustomTemplate(label);
                    setNewTemplateName('');
                  }}
                  className={`${SETTINGS_BTN_PRIMARY} h-7! min-h-7! px-2.5! text-meta`}
                >
                  <BookmarkPlus className="h-3 w-3" /> {t('存为模板')}
                </button>
              </div>

              {/* 分镜分类切换 */}
              <div className="mb-2 flex flex-wrap items-center gap-1">
                {([
                  { id: 'all', label: '全部', count: COMIC_LAYOUT_TEMPLATES.length },
                  ...COMIC_LAYOUT_TEMPLATE_CATEGORIES.map(cat => ({
                    id: cat.id,
                    label: cat.label,
                    count: COMIC_LAYOUT_TEMPLATES.filter(tpl => tpl.category === cat.id).length,
                  })),
                ] as Array<{ id: 'all' | ComicLayoutTemplateCategory; label: string; count: number }>).map(cat => {
                  const active = templateCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setTemplateCategory(cat.id)}
                      className={`rounded-lg border px-2 py-0.5 text-meta font-medium transition-colors ${active ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'}`}
                    >
                      {t(cat.label)} ({cat.count})
                    </button>
                  );
                })}
              </div>

              <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
                {customTemplates.length > 0 && (
                  <div className="space-y-1">
                    <div className="px-1 text-micro font-semibold text-indigo-600 dark:text-indigo-300">{t('我的自定义模板')} ({customTemplates.length})</div>
                    {customTemplates.map(tpl => (
                      <div
                        key={tpl.id}
                        className="flex items-center gap-2 rounded-lg border border-indigo-200/80 bg-indigo-50/30 px-2 py-1 dark:border-indigo-900/60 dark:bg-indigo-950/20"
                      >
                        <ComicTemplatePreview panels={toPreviewPanelsFromCustom(tpl.panels)} className="h-9 w-auto" />
                        <button
                          type="button"
                          onClick={() => { onApplyCustomTemplate(tpl.id, templateScope); setActivePopover(null); }}
                          className="flex min-w-0 flex-1 flex-col text-left"
                        >
                          <span className="truncate font-semibold text-gray-800 dark:text-gray-100">{tpl.label}</span>
                          <span className="text-micro text-gray-500 dark:text-gray-400">{t('{0} 格', [tpl.panels.length])}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={t('删除自定义模板 {0}', [tpl.label])}
                          onClick={() => onDeleteCustomTemplate(tpl.id)}
                          className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-3 gap-1.5">
                  {COMIC_LAYOUT_TEMPLATES
                    .filter(tpl => templateCategory === 'all' || tpl.category === templateCategory)
                    .map(tpl => (
                      <button
                        key={tpl.id}
                        type="button"
                        title={t(tpl.description)}
                        onClick={() => { onApplyTemplate(tpl.id, templateScope); setActivePopover(null); }}
                        className="flex flex-col items-center gap-1 rounded-lg border border-gray-200/80 bg-white p-1.5 text-center transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30"
                      >
                        <ComicTemplatePreview panels={getBuiltinTemplatePreviewPanels(tpl)} className="h-14 w-auto" />
                        <span className="w-full truncate text-meta font-semibold text-gray-800 dark:text-gray-100">{t(tpl.label)}</span>
                        <span className="text-micro text-gray-500 dark:text-gray-400">{t('{0} 格', [tpl.panelCount])}</span>
                      </button>
                    ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-gray-200 pt-2.5 dark:border-gray-800">
              <span className="tabular-nums text-gray-400">{draft.width}×{draft.height}</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  onClick={() => onSelectPaperPreset(isSpreadPaper ? 'manga-portrait' : 'manga-spread')}
                  className={`${SETTINGS_BTN_NEUTRAL} h-7! min-h-7! px-2.5! text-meta`}
                >
                  {isSpreadPaper ? t('切回竖页') : t('切为跨页')}
                </button>
                {onOpenBookSpec && (
                  <button
                    type="button"
                    data-appearance="control"
                    data-tone="neutral"
                    onClick={() => {
                      setActivePopover(null);
                      onOpenBookSpec();
                    }}
                    className={`${SETTINGS_BTN_NEUTRAL} h-7! min-h-7! px-2.5! text-meta`}
                  >
                    {t('规格')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </AnchoredToolbarPopover>
      )}

      {/* 大图分镜模板库弹窗 */}
      {wideTemplatesOpen && (
        <ImagePreviewPortal>
          <div
            className="fixed inset-0 z-[2100] flex items-center justify-center bg-black/50 p-4"
            onClick={() => setWideTemplatesOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t('漫画分镜模板库')}
              onClick={e => e.stopPropagation()}
              className="appearance-panel relative z-[2101] flex max-h-[86vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-gray-800 dark:bg-gray-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200/80 px-4 py-3 dark:border-gray-800/80">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="h-4 w-4 text-indigo-500" />
                  <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">{t('漫画分镜模板库')}</h2>
                  <span className="text-xs tabular-nums text-gray-400">{COMIC_LAYOUT_TEMPLATES.length}</span>
                </div>
                {isSpreadPaper && (
                  <SegmentedControl
                    mode="buttons"
                    size="sm"
                    ariaLabel={t('对开页区域')}
                    value={templateScope}
                    onChange={setTemplateScope}
                    options={[
                      { value: 'full', label: '整页' },
                      { value: 'left', label: '左半页' },
                      { value: 'right', label: '右半页' },
                    ]}
                  />
                )}
                <CloseButton
                  size="sm"
                  label="关闭模板库"
                  onClick={() => setWideTemplatesOpen(false)}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-b border-gray-200/70 px-4 py-2 dark:border-gray-800/70">
                {([
                  { id: 'all', label: '全部', count: COMIC_LAYOUT_TEMPLATES.length },
                  ...COMIC_LAYOUT_TEMPLATE_CATEGORIES.map(cat => ({
                    id: cat.id,
                    label: cat.label,
                    count: COMIC_LAYOUT_TEMPLATES.filter(tpl => tpl.category === cat.id).length,
                  })),
                ] as Array<{ id: 'all' | ComicLayoutTemplateCategory; label: string; count: number }>).map(cat => {
                  const active = templateCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setTemplateCategory(cat.id)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${active ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'}`}
                    >
                      {t(cat.label)} ({cat.count})
                    </button>
                  );
                })}
              </div>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                {customTemplates.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-indigo-600 dark:text-indigo-300">{t('我的自定义模板')} ({customTemplates.length})</div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                      {customTemplates.map(tpl => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => { onApplyCustomTemplate(tpl.id, templateScope); setWideTemplatesOpen(false); }}
                          className="flex flex-col items-center gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/30 p-3 text-center transition-colors hover:border-indigo-400 hover:bg-indigo-50 dark:border-indigo-900/60 dark:bg-indigo-950/20 dark:hover:bg-indigo-950/40"
                        >
                          <ComicTemplatePreview
                            panels={toPreviewPanelsFromCustom(tpl.panels)}
                            className={draft.width > draft.height ? 'aspect-[4/3] w-full' : 'aspect-[3/4] w-24'}
                          />
                          <div className="w-full truncate text-xs font-semibold text-gray-800 dark:text-gray-100">{tpl.label}</div>
                          <div className="text-meta text-gray-500 dark:text-gray-400">{t('{0} 格', [tpl.panels.length])}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {COMIC_LAYOUT_TEMPLATES
                    .filter(tpl => templateCategory === 'all' || tpl.category === templateCategory)
                    .map(tpl => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => { onApplyTemplate(tpl.id, templateScope); setWideTemplatesOpen(false); }}
                        className="flex flex-col items-center gap-2 rounded-xl border border-gray-200/90 bg-white p-3 text-center transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-gray-700 dark:bg-gray-800/90 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30"
                      >
                        <ComicTemplatePreview
                          panels={getBuiltinTemplatePreviewPanels(tpl)}
                          className={draft.width > draft.height ? 'aspect-[4/3] w-full' : 'aspect-[3/4] w-24'}
                        />
                        <div className="w-full truncate text-xs font-bold text-gray-800 dark:text-gray-100">{t(tpl.label)}</div>
                        <div className="text-micro font-medium text-indigo-600 dark:text-indigo-300">{t('{0} 格', [tpl.panelCount])}</div>
                      </button>
                    ))}
                </div>
              </div>
            </div>
          </div>
        </ImagePreviewPortal>
      )}
    </WorkspaceToolbar>
  );
};

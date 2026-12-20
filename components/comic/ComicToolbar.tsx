import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  BookmarkPlus,
  ChevronDown,
  Download,
  Grid,
  LayoutGrid,
  LayoutTemplate,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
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
  COMIC_PAPER_PRESETS,
  type ComicLayoutTemplateCategory,
  type ComicTemplateScope,
} from '../../services/comic/comicGeometry';
import type { ComicBook } from '../../services/comic/comicBookshelf';
import type { ComicCustomTemplate } from '../../services/comic/comicCustomTemplates';
import type { ComicFontCatalogState } from '../../services/comic/comicFonts';
import type { ComicStoryboardAiConfig } from '../../services/promptAgent';
import type {
  ComicAiPagePlan,
  ComicCreationMode,
  ComicPageDraft,
  ComicReadingDirection,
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
import { SETTINGS_BTN_PRIMARY } from '../SettingsUI';
import { AnchoredToolbarPopover, TOOLBAR_FIELD_CLASS } from '../ToolbarPopover';
import { ComicPageThumbVisual } from './ComicPageStrip';
import { ComicSettingsPopover, type ComicSettingsTab } from './ComicSettingsPopover';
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
  pageStripOpen?: boolean;
  inspectorOpen: boolean;
  onTogglePageStrip?: () => void;
  onOpenBookshelf?: () => void;
  onSelectPage?: (bookId: string, pageId: string) => void;
  onChangeTitle: (title: string) => void;
  onSelectPaperPreset: (presetId: string) => void;
  onSetCustomPaperSize: (width: number, height: number) => void;
  onApplyTemplate: (templateId: string, scope?: ComicTemplateScope) => void;
  customTemplates: ComicCustomTemplate[];
  onSaveCustomTemplate: (label: string) => void;
  onApplyCustomTemplate: (templateId: string, scope?: ComicTemplateScope) => void;
  onDeleteCustomTemplate: (templateId: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleInspector: () => void;
  onExport: () => void;
  preferences?: ComicStudioPreferences;
  lastGeneratedSeed?: number;
  aiStoryboardConfig?: ComicStoryboardAiConfig | null;
  togglingAiCreativeDirect?: boolean;
  planningAiStoryboard?: boolean;
  fontCatalog?: ComicFontCatalogState;
  defaultFontId?: string | null;
  downloadingFontId?: string | null;
  onUpdatePreferences?: (patch: Partial<ComicStudioPreferences>) => void;
  onApplyMarginsToPage?: (marginX: number, marginY: number) => void;
  onApplyGuttersToPage?: (gutterX: number, gutterY: number) => void;
  onApplyReadingDirection?: (direction: ComicReadingDirection, reorderNow: boolean) => void;
  onApplyDefaultStyleToPage?: (patch: { borderWidth?: number; borderColor?: string; backgroundColor?: string }) => void;
  onChangeMode?: (mode: ComicCreationMode) => void;
  onUpdateDraft?: (updater: (current: ComicPageDraft) => ComicPageDraft, commit?: boolean) => void;
  onUpdateAiPage?: (updater: (aiPage: ComicAiPagePlan) => ComicAiPagePlan, commit?: boolean) => void;
  onOpenAiConfigModal?: () => void;
  onToggleAiCreativeDirect?: () => void;
  onDownloadFont?: (id: string) => void;
  onUploadCustomFont?: (fileOrFiles: File | File[]) => void;
  onRenameCustomFont?: (id: string, name: string) => void;
  onSetDefaultFont?: (fontId: string | null) => void;
  onDeleteFont?: (id: string) => void;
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
  pageStripOpen = true,
  inspectorOpen,
  onTogglePageStrip,
  onOpenBookshelf,
  onSelectPage,
  onChangeTitle,
  onSelectPaperPreset,
  onSetCustomPaperSize,
  onApplyTemplate,
  customTemplates,
  onSaveCustomTemplate,
  onApplyCustomTemplate,
  onDeleteCustomTemplate,
  onUndo,
  onRedo,
  onToggleInspector,
  onExport,
  preferences,
  lastGeneratedSeed,
  aiStoryboardConfig,
  togglingAiCreativeDirect,
  planningAiStoryboard,
  fontCatalog,
  defaultFontId,
  downloadingFontId,
  onUpdatePreferences,
  onApplyMarginsToPage,
  onApplyGuttersToPage,
  onApplyReadingDirection,
  onApplyDefaultStyleToPage,
  onChangeMode,
  onUpdateDraft,
  onUpdateAiPage,
  onOpenAiConfigModal,
  onToggleAiCreativeDirect,
  onDownloadFont,
  onUploadCustomFont,
  onRenameCustomFont,
  onSetDefaultFont,
  onDeleteFont,
}) => {
  useLanguage();
  const [breadcrumbOpen, setBreadcrumbOpen] = useState(false);
  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<ComicSettingsTab>('layout');
  const [settingsAnchorTarget, setSettingsAnchorTarget] = useState<'gear' | 'status'>('gear');
  const [customW, setCustomW] = useState(String(draft.width));
  const [customH, setCustomH] = useState(String(draft.height));
  const [newTemplateName, setNewTemplateName] = useState('');
  const [templateCategory, setTemplateCategory] = useState<'all' | ComicLayoutTemplateCategory>('all');
  const [templateScope, setTemplateScope] = useState<ComicTemplateScope>('full');
  const [wideTemplatesOpen, setWideTemplatesOpen] = useState(false);
  const breadcrumbBtnRef = useRef<HTMLButtonElement>(null);
  const pageMenuBtnRef = useRef<HTMLSpanElement>(null);
  const settingsBtnRef = useRef<HTMLSpanElement>(null);
  const statusSettingsBtnRef = useRef<HTMLSpanElement>(null);
  const hasSettingsHandler = Boolean(
    preferences
    && onUpdatePreferences
    && onApplyMarginsToPage
    && onApplyGuttersToPage
    && onApplyReadingDirection
    && onApplyDefaultStyleToPage,
  );
  const openSettingsAt = (tab: ComicSettingsTab, target: 'gear' | 'status') => {
    if (settingsOpen && settingsTab === tab && settingsAnchorTarget === target) {
      setSettingsOpen(false);
      return;
    }
    setSettingsTab(tab);
    setSettingsAnchorTarget(target);
    setSettingsOpen(true);
  };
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

  useEffect(() => {
    setCustomW(String(draft.width));
    setCustomH(String(draft.height));
  }, [draft.width, draft.height]);

  const applyCustomSize = () => {
    const w = Math.max(256, Math.min(4096, Math.round(Number(customW) || draft.width)));
    const h = Math.max(256, Math.min(4096, Math.round(Number(customH) || draft.height)));
    onSetCustomPaperSize(w, h);
    setPageMenuOpen(false);
  };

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
          aria-expanded={breadcrumbOpen}
          onClick={() => setBreadcrumbOpen(open => !open)}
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

        {hasSettingsHandler && (
          <span ref={statusSettingsBtnRef} className="hidden flex-none sm:inline-flex">
            <ToolbarButton
              tone="neutral"
              aria-label={t('生成与模式设置')}
              aria-haspopup="dialog"
              aria-expanded={settingsOpen && settingsTab === 'generation'}
              onClick={() => openSettingsAt('generation', 'status')}
              className={`text-xs font-medium ${settingsOpen && settingsTab === 'generation' && settingsAnchorTarget === 'status' ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : ''}`}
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
            aria-label={t('画幅与模板')}
            aria-haspopup="dialog"
            aria-expanded={pageMenuOpen}
            onClick={() => setPageMenuOpen(open => !open)}
            className="text-xs font-medium"
          >
            <LayoutTemplate className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
            <span className="tabular-nums text-gray-600 dark:text-gray-300">{draft.width}×{draft.height}</span>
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
        <ToolbarButton
          tone="neutral"
          disabled={exporting}
          onClick={onExport}
          aria-label={t('导出 PNG')}
          className="px-2.5 sm:px-3"
        >
          {exporting ? <InlineSpinner /> : <Download />}
          <span className="hidden sm:inline">{exporting ? t('导出中…') : t('导出')}</span>
        </ToolbarButton>
        {hasSettingsHandler && (
          <span ref={settingsBtnRef} className="inline-flex flex-none">
            <IconButton
              tone="ghost"
              label={t('漫画工坊设置')}
              aria-haspopup="dialog"
              aria-expanded={settingsOpen && settingsAnchorTarget === 'gear'}
              onClick={() => openSettingsAt('layout', 'gear')}
              className={settingsOpen ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : ''}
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

      {/* 右上角漫画工坊低频设置弹层 */}
      {settingsOpen && preferences && onUpdatePreferences && onApplyMarginsToPage && onApplyGuttersToPage && onApplyReadingDirection && onApplyDefaultStyleToPage && (
        <ComicSettingsPopover
          anchorRef={settingsAnchorTarget === 'status' ? statusSettingsBtnRef : settingsBtnRef}
          initialTab={settingsTab}
          draft={draft}
          preferences={preferences}
          lastGeneratedSeed={lastGeneratedSeed}
          aiStoryboardConfig={aiStoryboardConfig}
          togglingAiCreativeDirect={togglingAiCreativeDirect}
          planningAiStoryboard={planningAiStoryboard}
          fontCatalog={fontCatalog}
          defaultFontId={defaultFontId}
          downloadingFontId={downloadingFontId}
          onUpdatePreferences={onUpdatePreferences}
          onApplyMarginsToPage={onApplyMarginsToPage}
          onApplyGuttersToPage={onApplyGuttersToPage}
          onApplyReadingDirection={onApplyReadingDirection}
          onApplyDefaultStyleToPage={onApplyDefaultStyleToPage}
          onChangeMode={onChangeMode}
          onUpdateDraft={onUpdateDraft}
          onUpdateAiPage={onUpdateAiPage}
          onOpenAiConfigModal={onOpenAiConfigModal}
          onToggleAiCreativeDirect={onToggleAiCreativeDirect}
          onDownloadFont={onDownloadFont}
          onUploadCustomFont={onUploadCustomFont}
          onRenameCustomFont={onRenameCustomFont}
          onSetDefaultFont={onSetDefaultFont}
          onDeleteFont={onDeleteFont}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* 面包屑弹层：页标题 + 页面列表 + 打开书架 */}
      {breadcrumbOpen && (
        <AnchoredToolbarPopover
          title={t('页面与作品')}
          anchorRef={breadcrumbBtnRef}
          allowMobile
          width={360}
          onClose={() => setBreadcrumbOpen(false)}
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
                        setBreadcrumbOpen(false);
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

            {onOpenBookshelf && (
              <ToolbarButton
                tone="neutral"
                onClick={() => {
                  setBreadcrumbOpen(false);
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

      {/* 页面设定 + 画幅 + 分镜模板一体化浮层 */}
      {pageMenuOpen && (
        <AnchoredToolbarPopover
          title={t('页面规格与分镜模板')}
          anchorRef={pageMenuBtnRef}
          onClose={() => setPageMenuOpen(false)}
          width={416}
        >
          <div className="space-y-3 p-1 text-xs">
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 font-bold text-gray-700 dark:text-gray-200">
                <Grid className="h-3.5 w-3.5 text-indigo-500" />
                {t('纸张画幅')}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {COMIC_PAPER_PRESETS.map(preset => {
                  const active = draft.paperPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => { onSelectPaperPreset(preset.id); setPageMenuOpen(false); }}
                      className={`rounded-lg border px-2.5 py-1.5 text-left transition-colors ${active ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700'}`}
                    >
                      <div className="font-semibold">{t(preset.label)}</div>
                      <div className="text-meta tabular-nums text-gray-500 dark:text-gray-400">{preset.width} × {preset.height}</div>
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-gray-200/80 bg-gray-50/70 p-1.5 dark:border-gray-700 dark:bg-gray-800/60">
                <input
                  type="number"
                  aria-label={t('自定义画幅宽度')}
                  min={256}
                  max={4096}
                  step={64}
                  value={customW}
                  onChange={e => setCustomW(e.target.value)}
                  className="w-20 rounded-lg border border-gray-200 bg-white px-1.5 py-1 text-xs tabular-nums text-gray-800 outline-none focus:border-indigo-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                />
                <span className="text-gray-400">×</span>
                <input
                  type="number"
                  aria-label={t('自定义画幅高度')}
                  min={256}
                  max={4096}
                  step={64}
                  value={customH}
                  onChange={e => setCustomH(e.target.value)}
                  className="w-20 rounded-lg border border-gray-200 bg-white px-1.5 py-1 text-xs tabular-nums text-gray-800 outline-none focus:border-indigo-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                />
                <button
                  data-appearance="control"
                  data-tone="primary"
                  type="button"
                  onClick={applyCustomSize}
                  className={`${SETTINGS_BTN_PRIMARY} ml-auto h-7! min-h-7! px-2.5! text-meta`}
                >
                  {t('应用')}
                </button>
              </div>
            </div>

            <div className="border-t border-gray-200 pt-2.5 dark:border-gray-800">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-gray-700 dark:text-gray-200">
                  <LayoutTemplate className="h-3.5 w-3.5 text-indigo-500" />
                  {t('一键分镜模板')}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPageMenuOpen(false);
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
                          onClick={() => { onApplyCustomTemplate(tpl.id, templateScope); setPageMenuOpen(false); }}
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
                        onClick={() => { onApplyTemplate(tpl.id, templateScope); setPageMenuOpen(false); }}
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

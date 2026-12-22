import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Brush,
  Eraser,
  Hand,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  MessageCircle,
  MoreHorizontal,
  MousePointer2,
  Move,
  Scissors,
  Search,
  SlidersHorizontal,
  SquarePlus,
  Sticker,
  Trash2,
  Type,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import type { ComicPageDraft, ComicTool } from '../../services/comic/comicTypes';
import {
  COMIC_LAYOUT_TEMPLATES,
  COMIC_LAYOUT_TEMPLATE_CATEGORIES,
  type ComicLayoutTemplateCategory,
  type ComicTemplateScope,
} from '../../services/comic/comicGeometry';
import type { ComicCustomTemplate } from '../../services/comic/comicCustomTemplates';
import { CloseButton, SegmentedControl } from '../DesignSystem';
import { ImagePreviewPortal } from '../ImagePreviewPortal';
import { SETTINGS_BTN_NEUTRAL, SETTINGS_BTN_PRIMARY } from '../SettingsUI';
import { AnchoredToolbarPopover } from '../ToolbarPopover';
import {
  ComicTemplatePreview,
  getBuiltinTemplatePreviewPanels,
  toPreviewPanelsFromCustom,
} from './ComicTemplatePreview';

interface ComicToolRailProps {
  activeTool: ComicTool;
  /** 渲染位置：'dock' 为底部悬浮胶囊（手机），'toolbar' 为桌面顶栏内嵌。 */
  placement?: 'dock' | 'toolbar';
  foregroundColor: string;
  layerCount?: number;
  layersDrawerOpen?: boolean;
  inspectorOpen?: boolean;
  draft?: ComicPageDraft;
  customTemplates?: ComicCustomTemplate[];
  onSelectTool: (tool: ComicTool) => void;
  onChangeForegroundColor: (color: string) => void;
  onToggleLayersDrawer?: () => void;
  onOpenInspector?: () => void;
  onSelectPaperPreset?: (presetId: string) => void;
  onApplyTemplate?: (templateId: string, scope?: ComicTemplateScope) => void;
  onSaveCustomTemplate?: (label: string) => void;
  onApplyCustomTemplate?: (templateId: string, scope?: ComicTemplateScope) => void;
  onDeleteCustomTemplate?: (templateId: string) => void;
}

interface ToolDef {
  id: ComicTool;
  label: string;
  shortLabel: string;
  shortcut: string;
  tip: string;
  icon: React.ElementType;
}

const PRIMARY_TOOLS: ToolDef[] = [
  { id: 'select', label: '选择与移动', shortLabel: '选择', shortcut: 'V', tip: '选择与移动 (V)：选格、拖移、矩形缩放与共享格缝联动', icon: MousePointer2 },
  { id: 'draw-panel', label: '添加分镜格', shortLabel: '加格', shortcut: 'R', tip: '添加分镜格 (R)：拖拽避缝拉框，单击空白区一键填白', icon: SquarePlus },
  { id: 'slice', label: '切分画格', shortLabel: '切格', shortcut: 'C', tip: '切分画格 (C)：默认正交直切并磁吸等分线（按住 Alt 自由斜切）', icon: Scissors },
  { id: 'bubble', label: '添加气泡', shortLabel: '气泡', shortcut: 'B', tip: '添加气泡 (B)：在工具选项条选框形后点击画布放置', icon: MessageCircle },
  { id: 'text', label: '添加文字', shortLabel: '文字', shortcut: 'T', tip: '添加文字 (T)：点击画布放置拟声词或效果字', icon: Type },
];

const SECONDARY_TOOLS: ToolDef[] = [
  { id: 'frame-image', label: '格内移图', shortLabel: '移图', shortcut: 'M', tip: '格内移图 (M)：直接拖拽调整画格内成图的构图位置', icon: Move },
  { id: 'sticker', label: '添加贴纸', shortLabel: '贴纸', shortcut: 'S', tip: '添加贴纸 (S)：在工具选项条选样式后点击画布放置', icon: Sticker },
  { id: 'brush', label: '画笔', shortLabel: '画笔', shortcut: 'P', tip: '画笔 (P)：在独立手绘层作画（不伤分镜画面）', icon: Brush },
  { id: 'eraser', label: '橡皮擦', shortLabel: '橡皮', shortcut: 'E', tip: '橡皮擦 (E)：擦除独立手绘层笔迹', icon: Eraser },
  { id: 'hand', label: '抓手平移', shortLabel: '抓手', shortcut: 'H', tip: '抓手平移 (H)：左键直接拖动画布视野（日常也可空格拖拽）', icon: Hand },
  { id: 'zoom', label: '缩放镜', shortLabel: '缩放', shortcut: 'Z', tip: '缩放镜 (Z)：点击放大，按住 Alt 点击缩小', icon: Search },
];

/**
 * 画布底部居中悬浮轻工具胶囊：
 * 仅常驻分格与嵌字 5 个高频工具，低频工具（移图、贴纸、画笔、橡皮、抓手、图层叠加）收入「更多」弹层，
 * 彻底告别贴在全局侧栏旁的 PS 第二条竖工具栏。
 */
export const ComicToolRail: React.FC<ComicToolRailProps> = ({
  activeTool,
  placement = 'dock',
  foregroundColor,
  layerCount = 2,
  layersDrawerOpen = false,
  inspectorOpen = false,
  draft,
  customTemplates = [],
  onSelectTool,
  onChangeForegroundColor,
  onToggleLayersDrawer,
  onOpenInspector,
  onSelectPaperPreset,
  onApplyTemplate,
  onSaveCustomTemplate,
  onApplyCustomTemplate,
  onDeleteCustomTemplate,
}) => {
  useLanguage();
  const isToolbar = placement === 'toolbar';
  const toolButtonSizeClass = isToolbar ? 'h-8 w-8 rounded-lg' : 'h-9 w-9 rounded-xl';
  const toolButtonExpandClass = isToolbar
    ? '@[30rem]:w-auto @[30rem]:gap-1.5 @[30rem]:px-2.5'
    : '@[46rem]:w-auto @[46rem]:gap-1.5 @[46rem]:px-3';
  const toolButtonLabelClass = isToolbar
    ? 'hidden whitespace-nowrap @[30rem]:inline'
    : 'hidden whitespace-nowrap @[46rem]:inline';
  const activeButtonClass = isToolbar
    ? 'bg-white text-indigo-700 shadow-xs ring-1 ring-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800/70'
    : 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60';
  const idleButtonClass = isToolbar
    ? 'text-gray-600 hover:bg-white/80 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-700/70 dark:hover:text-white'
    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white';
  const idleMoreButtonClass = isToolbar
    ? 'text-gray-500 hover:bg-white/80 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-700/70 dark:hover:text-gray-100'
    : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100';
  const [moreOpen, setMoreOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [wideTemplatesOpen, setWideTemplatesOpen] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [templateCategory, setTemplateCategory] = useState<'all' | ComicLayoutTemplateCategory>('all');
  const [templateScope, setTemplateScope] = useState<ComicTemplateScope>('full');
  const wrapRef = useRef<HTMLDivElement>(null);
  const templateBtnRef = useRef<HTMLButtonElement>(null);
  const isSpreadPaper = draft?.paperPresetId === 'manga-spread';

  const activeSecondary = SECONDARY_TOOLS.find(item => item.id === activeTool);

  useEffect(() => {
    if (!isSpreadPaper) setTemplateScope('full');
  }, [isSpreadPaper]);

  useEffect(() => {
    if (!wideTemplatesOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setWideTemplatesOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [wideTemplatesOpen]);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

  return (
    <div
      ref={wrapRef}
      role="toolbar"
      aria-label={t('漫画画布工具')}
      className={isToolbar
        ? 'pointer-events-auto relative inline-flex max-w-full flex-none items-center gap-0.5 whitespace-nowrap rounded-xl border border-gray-200/80 bg-gray-100/75 p-0.5 dark:border-gray-800 dark:bg-gray-800/65'
        : 'appearance-panel pointer-events-auto relative inline-flex max-w-full flex-none items-center whitespace-nowrap rounded-2xl border border-gray-200 bg-white/95 p-1 shadow-lg dark:border-gray-800 dark:bg-gray-900/95'}
    >
      {/* 内层横向滚动区：保证手机窄屏可滑动且隐藏滚动条，同时不裁切外层的「更多」弹层 */}
      <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:overflow-visible">
        {PRIMARY_TOOLS.map((item, index) => {
          const Icon = item.icon;
          const active = activeTool === item.id;
          return (
            <React.Fragment key={item.id}>
              <button
                type="button"
                aria-label={t(item.label)}
                aria-pressed={active}
                data-glass-active={active || undefined}
                title={t(item.tip)}
                onClick={() => {
                  onSelectTool(item.id);
                  setMoreOpen(false);
                  setTemplatesOpen(false);
                }}
                className={`inline-flex ${toolButtonSizeClass} flex-none items-center justify-center whitespace-nowrap text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${toolButtonExpandClass} ${active ? activeButtonClass : idleButtonClass}`}
              >
                <Icon className="h-4 w-4 flex-none" aria-hidden="true" />
                <span className={toolButtonLabelClass}>{t(item.shortLabel)}</span>
              </button>
              {index === 0 && draft && onApplyTemplate && (
                <button
                  type="button"
                  ref={templateBtnRef}
                  aria-label={t('分镜模板')}
                  aria-haspopup="dialog"
                  aria-expanded={templatesOpen}
                  data-glass-active={templatesOpen || undefined}
                  title={t('分镜模板')}
                  onClick={() => {
                    setMoreOpen(false);
                    setTemplatesOpen(open => !open);
                  }}
                  className={`inline-flex ${toolButtonSizeClass} flex-none items-center justify-center whitespace-nowrap text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${toolButtonExpandClass} ${templatesOpen ? activeButtonClass : idleButtonClass}`}
                >
                  <LayoutTemplate className="h-4 w-4 flex-none" aria-hidden="true" />
                  <span className={toolButtonLabelClass}>{t('模板')}</span>
                </button>
              )}
            </React.Fragment>
          );
        })}

        <span aria-hidden="true" className="mx-1 h-5 w-px flex-none self-center bg-gray-200 dark:bg-gray-700" />

        <button
          type="button"
          aria-label={t('更多画布工具')}
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          data-glass-active={Boolean(activeSecondary || moreOpen || layersDrawerOpen) || undefined}
          title={t('更多工具（移图、贴纸、画笔、图层与叠加图片）')}
          onClick={() => {
            setMoreOpen(open => !open);
            setTemplatesOpen(false);
          }}
          className={`inline-flex ${toolButtonSizeClass} flex-none items-center justify-center whitespace-nowrap text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${activeSecondary ? (isToolbar ? '@[30rem]:w-auto @[30rem]:gap-1.5 @[30rem]:px-2.5' : '@[46rem]:w-auto @[46rem]:gap-1.5 @[46rem]:px-2.5') : ''} ${activeSecondary || moreOpen || layersDrawerOpen ? activeButtonClass : idleMoreButtonClass}`}
        >
          {activeSecondary ? (
            <>
              <activeSecondary.icon className="h-4 w-4 flex-none" aria-hidden="true" />
              <span className={toolButtonLabelClass}>{t(activeSecondary.shortLabel)}</span>
            </>
          ) : (
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {!isToolbar && onOpenInspector && (
        <span className="inline-flex flex-none items-center md:hidden">
          <span aria-hidden="true" className="mx-1 h-5 w-px flex-none self-center bg-gray-200 dark:bg-gray-700" />
          <button
            type="button"
            aria-label={t('编辑')}
            aria-pressed={inspectorOpen}
            title={t('编辑')}
            onClick={() => {
              setMoreOpen(false);
              setTemplatesOpen(false);
              onOpenInspector();
            }}
            className={`inline-flex h-9 w-9 flex-none items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${inspectorOpen ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white'}`}
          >
            <SlidersHorizontal className="h-4 w-4 flex-none" aria-hidden="true" />
          </button>
        </span>
      )}

      {moreOpen && (
        <div
          role="menu"
          aria-label={t('更多画布工具菜单')}
          className={`appearance-panel appearance-popover absolute right-0 ${isToolbar ? 'top-full mt-2' : 'bottom-full mb-2'} z-[2101] w-56 rounded-xl border border-gray-200 bg-white p-2 text-xs shadow-xl dark:border-gray-800 dark:bg-gray-900`}
        >
          <div className="grid grid-cols-2 gap-1">
            {SECONDARY_TOOLS.map(item => {
              const Icon = item.icon;
              const active = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  aria-label={t(item.label)}
                  aria-pressed={active}
                  title={t(item.tip)}
                  onClick={() => {
                    onSelectTool(item.id);
                    setMoreOpen(false);
                    setTemplatesOpen(false);
                  }}
                  className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-left font-medium transition-colors ${active ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'}`}
                >
                  <Icon className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{t(item.shortLabel)}</span>
                  <span className={`text-micro tabular-nums ${active ? 'text-indigo-600/75 dark:text-indigo-300/75' : 'text-gray-400'}`}>{item.shortcut}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 border-t border-gray-200/80 pt-2 dark:border-gray-800">
            <label className="inline-flex cursor-pointer items-center gap-2 text-meta font-medium text-gray-600 dark:text-gray-300">
              <span
                className="relative flex h-5 w-5 items-center justify-center rounded-md border border-gray-300 shadow-xs dark:border-gray-600"
                style={{ backgroundColor: foregroundColor }}
              >
                <input
                  type="color"
                  aria-label={t('前景色')}
                  value={foregroundColor}
                  onChange={event => onChangeForegroundColor(event.target.value)}
                  className="sr-only"
                />
              </span>
              <span>{t('前景色')}</span>
            </label>

            {onToggleLayersDrawer && (
              <button
                type="button"
                aria-pressed={layersDrawerOpen}
                onClick={() => {
                  onToggleLayersDrawer();
                  setMoreOpen(false);
                  setTemplatesOpen(false);
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-meta font-semibold transition-colors ${layersDrawerOpen ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-gray-200 bg-gray-50 text-gray-700 hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200'}`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('图层与叠图')}</span>
                <span className="rounded-full bg-gray-200/90 px-1.5 text-micro tabular-nums text-gray-600 dark:bg-gray-700 dark:text-gray-300">{layerCount}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 分镜模板弹层：底栏向上弹出、顶栏向下弹出 */}
      {draft && onApplyTemplate && templatesOpen && (
        <AnchoredToolbarPopover
          title={t('分镜模板')}
          anchorRef={templateBtnRef}
          above={!isToolbar}
          allowMobile
          width={416}
          onClose={() => setTemplatesOpen(false)}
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
                    setTemplatesOpen(false);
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
                    onSaveCustomTemplate?.(label);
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
                          onClick={() => { onApplyCustomTemplate?.(tpl.id, templateScope); setTemplatesOpen(false); }}
                          className="flex min-w-0 flex-1 flex-col text-left"
                        >
                          <span className="truncate font-semibold text-gray-800 dark:text-gray-100">{tpl.label}</span>
                          <span className="text-micro text-gray-500 dark:text-gray-400">{t('{0} 格', [tpl.panels.length])}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={t('删除自定义模板 {0}', [tpl.label])}
                          onClick={() => onDeleteCustomTemplate?.(tpl.id)}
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
                        onClick={() => { onApplyTemplate(tpl.id, templateScope); setTemplatesOpen(false); }}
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
              <button
                type="button"
                data-appearance="control"
                data-tone="neutral"
                onClick={() => onSelectPaperPreset?.(isSpreadPaper ? 'manga-portrait' : 'manga-spread')}
                className={`${SETTINGS_BTN_NEUTRAL} h-7! min-h-7! px-2.5! text-meta`}
              >
                {isSpreadPaper ? t('切回竖页') : t('切为跨页')}
              </button>
            </div>
          </div>
        </AnchoredToolbarPopover>
      )}

      {/* 大图分镜模板库弹窗 */}
      {draft && onApplyTemplate && wideTemplatesOpen && (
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
                          onClick={() => { onApplyCustomTemplate?.(tpl.id, templateScope); setWideTemplatesOpen(false); }}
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
    </div>
  );
};

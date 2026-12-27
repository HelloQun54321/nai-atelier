import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  LayoutGrid,
  LayoutTemplate,
  MessageCircle,
  MousePointer2,
  Pin,
  Scissors,
  SlidersHorizontal,
  SquarePlus,
  Type,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import type { ComicDialogueMode, ComicPageDraft, ComicTool } from '../../services/comic/comicTypes';
import type { ComicTemplateScope } from '../../services/comic/comicGeometry';
import type { ComicCustomTemplate, ComicTemplateLibraryPrefs } from '../../services/comic/comicCustomTemplates';
import { SegmentedControl, ToolbarDivider } from '../DesignSystem';
import { MobileAssistantContext } from '../MobileUI';
import { SETTINGS_BTN_PRIMARY } from '../SettingsUI';
import { AnchoredToolbarPopover } from '../ToolbarPopover';
import {
  ComicTemplatePreview,
  getBuiltinTemplatePreviewPanels,
  toPreviewPanelsFromCustom,
} from './ComicTemplatePreview';
import { buildComicTemplateLibraryEntries } from './comicTemplateLibraryView';

interface ComicToolRailProps {
  activeTool: ComicTool;
  /** 渲染位置：'dock' 为手机底部悬浮工具坞，'toolbar' 为桌面顶栏内嵌。 */
  placement?: 'dock' | 'toolbar';
  inspectorOpen?: boolean;
  draft?: ComicPageDraft;
  dialogueMode?: ComicDialogueMode;
  customTemplates?: ComicCustomTemplate[];
  templatePrefs?: ComicTemplateLibraryPrefs;
  templateScope?: ComicTemplateScope;
  onTemplateScopeChange?: (scope: ComicTemplateScope) => void;
  onSelectTool: (tool: ComicTool) => void;
  onOpenInspector?: () => void;
  onOpenTemplateManager?: () => void;
  onApplyTemplate?: (templateId: string, scope?: ComicTemplateScope) => void;
  onSaveCustomTemplate?: (label: string) => void;
  onApplyCustomTemplate?: (templateId: string, scope?: ComicTemplateScope) => void;
}

interface ToolDef {
  id: ComicTool;
  label: string;
  shortLabel: string;
  shortcut: string;
  icon: React.ElementType;
}

const PRIMARY_TOOLS: ToolDef[] = [
  { id: 'select', label: '选择与移动', shortLabel: '选择', shortcut: 'V', icon: MousePointer2 },
  { id: 'draw-panel', label: '添加分镜格', shortLabel: '加格', shortcut: 'R', icon: SquarePlus },
  { id: 'slice', label: '切分画格', shortLabel: '切格', shortcut: 'C', icon: Scissors },
  { id: 'bubble', label: '添加气泡', shortLabel: '气泡', shortcut: 'B', icon: MessageCircle },
  { id: 'text', label: '添加文字', shortLabel: '文字', shortcut: 'T', icon: Type },
];

const EMPTY_PREFS: ComicTemplateLibraryPrefs = { pinnedIds: [], hiddenIds: [], updatedAt: 0 };

/**
 * 画布轻量工具条：保留 6 颗核心工具（选择｜模板 加格 切格｜气泡 文字），
 * 桌面端去壳平铺在顶栏中区，手机端保留悬浮工具坞。
 */
export const ComicToolRail: React.FC<ComicToolRailProps> = ({
  activeTool,
  placement = 'dock',
  inspectorOpen = false,
  draft,
  dialogueMode,
  customTemplates = [],
  templatePrefs = EMPTY_PREFS,
  templateScope,
  onTemplateScopeChange,
  onSelectTool,
  onOpenInspector,
  onOpenTemplateManager,
  onApplyTemplate,
  onSaveCustomTemplate,
  onApplyCustomTemplate,
}) => {
  const language = useLanguage();
  const isToolbar = placement === 'toolbar';
  const assistant = React.useContext(MobileAssistantContext);
  const shortLabels = language === 'zh-CN' || language === 'zh-TW';
  const toolButtonSizeClass = isToolbar ? 'h-8 w-8 rounded-lg' : 'h-10 w-[40px] snap-start rounded-xl';
  // 桌面按纸张中线两边能容纳的宽度切换普通、紧凑和图标三档。
  const toolButtonExpandClass = !isToolbar
    ? '@[46rem]:w-auto @[46rem]:px-3'
    : shortLabels
      ? '@[26rem]:w-auto @[26rem]:px-1.5 @[32rem]:px-3'
      : '@[33rem]:w-auto @[33rem]:px-1.5 @[38rem]:px-3';
  const toolButtonLabelClass = !isToolbar
    ? 'hidden @[46rem]:inline'
    : shortLabels ? 'hidden @[26rem]:inline' : 'hidden @[33rem]:inline';
  // 桌面顶栏与手机工具坞共用同一激活/悬停反馈，跟随主题强调色并用内描边避免横向滚动容器裁切。
  const activeButtonClass = 'bg-[color-mix(in_srgb,var(--nai-accent)_12%,transparent)] text-[var(--nai-accent-text-700,#4338ca)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--nai-accent)_34%,transparent)] dark:bg-[color-mix(in_srgb,var(--nai-accent)_22%,transparent)] dark:text-[var(--nai-accent-text-300,#a5b4fc)] dark:ring-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)]';
  const idleButtonClass = 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white';
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [internalScope, setInternalScope] = useState<ComicTemplateScope>('full');
  const [newTemplateName, setNewTemplateName] = useState('');
  const templateBtnRef = useRef<HTMLButtonElement>(null);
  const isSpreadPaper = draft?.paperPresetId === 'manga-spread';
  const resolvedScope = templateScope ?? internalScope;
  const setResolvedScope = (nextScope: ComicTemplateScope) => {
    if (onTemplateScopeChange) onTemplateScopeChange(nextScope);
    else setInternalScope(nextScope);
  };
  const templateEntries = buildComicTemplateLibraryEntries(customTemplates, templatePrefs);
  const visibleTemplateEntries = templateEntries.filter(entry => !entry.hidden);
  const hiddenTemplateCount = templateEntries.length - visibleTemplateEntries.length;

  useEffect(() => {
    if (!isSpreadPaper && !templateScope) setInternalScope('full');
  }, [isSpreadPaper, templateScope]);

  const submitQuickSave = () => {
    if (!draft || !onSaveCustomTemplate) return;
    const count = draft.panels.length;
    const label = newTemplateName.trim() || `${draft.title || t('自定义分镜')} (${count}${t('格')})`;
    onSaveCustomTemplate(label);
    setNewTemplateName('');
  };

  return (
    <div
      role="toolbar"
      aria-label={t('漫画画布工具')}
      className={isToolbar
        ? 'pointer-events-auto relative inline-flex min-w-0 max-w-full flex-none items-center whitespace-nowrap'
        : 'appearance-panel pointer-events-auto relative inline-flex min-w-0 max-w-full max-[450px]:w-full flex-none items-center whitespace-nowrap rounded-2xl border border-gray-200 bg-white/95 p-1 shadow-lg dark:border-gray-800 dark:bg-gray-900/95'}
    >
      {/* 内层横向滚动区：手机窄屏与极窄桌面均可滑动，避免工具组挤压左右区 */}
      <div className={`flex min-w-0 items-center overflow-x-auto [scrollbar-width:none]! [&::-webkit-scrollbar]:hidden ${isToolbar ? 'gap-1 @[16rem]:gap-1.5' : 'comic-mobile-tools gap-[2px] min-[450px]:gap-1'}`}>
        {PRIMARY_TOOLS.map((item, index) => {
          const Icon = item.icon;
          const bubbleDisabled = dialogueMode === 'ai-bubble' && item.id === 'bubble';
          const active = activeTool === item.id && !bubbleDisabled;
          return (
            <React.Fragment key={item.id}>
              <button
                type="button"
                aria-label={t(item.label)}
                aria-pressed={active}
                aria-disabled={bubbleDisabled || undefined}
                disabled={bubbleDisabled}
                data-control-size="compact"
                data-glass-active={active || undefined}
                title={bubbleDisabled ? t('当前为 AI 出气泡模式，后期请使用文字或涂抹遮字') : `${t(item.label)} (${item.shortcut})`}
                onClick={() => {
                  if (bubbleDisabled) return;
                  onSelectTool(item.id);
                  setTemplatesOpen(false);
                }}
                className={`inline-flex ${toolButtonSizeClass} flex-none items-center justify-center gap-1.5 whitespace-nowrap text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--nai-accent)] disabled:cursor-not-allowed disabled:opacity-40 ${toolButtonExpandClass} ${active ? activeButtonClass : idleButtonClass}`}
              >
                <Icon className="h-4 w-4 flex-none" aria-hidden="true" />
                <span className={toolButtonLabelClass}>{t(item.shortLabel)}</span>
              </button>
              {index === 0 && <ToolbarDivider className="hidden min-[450px]:block" />}
              {index === 0 && draft && onApplyTemplate && (
                <button
                  type="button"
                  ref={templateBtnRef}
                  aria-label={t('分镜模板')}
                  aria-haspopup="dialog"
                  aria-expanded={templatesOpen}
                  data-control-size="compact"
                  data-glass-active={templatesOpen || undefined}
                  title={t('分镜模板')}
                  onClick={() => setTemplatesOpen(open => !open)}
                  className={`inline-flex ${toolButtonSizeClass} flex-none items-center justify-center gap-1.5 whitespace-nowrap text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--nai-accent)] ${toolButtonExpandClass} ${templatesOpen ? activeButtonClass : idleButtonClass}`}
                >
                  <LayoutTemplate className="h-4 w-4 flex-none" aria-hidden="true" />
                  <span className={toolButtonLabelClass}>{t('模板')}</span>
                </button>
              )}
              {index === 2 && <ToolbarDivider className="hidden min-[450px]:block" />}
            </React.Fragment>
          );
        })}
      </div>

      {!isToolbar && onOpenInspector && (
        <span className="ml-1 inline-flex flex-none items-center gap-1 md:hidden">
          <ToolbarDivider />
          <button
            type="button"
            aria-label={t('编辑')}
            aria-pressed={inspectorOpen}
            title={t('编辑')}
            data-control-size="compact"
            onClick={() => {
              setTemplatesOpen(false);
              onOpenInspector();
            }}
            className={`inline-flex h-10 min-w-10 gap-1 px-2 flex-none items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${inspectorOpen ? activeButtonClass : idleButtonClass}`}
          >
            <SlidersHorizontal className="h-4 w-4 flex-none" aria-hidden="true" />
            <span className="text-xs font-semibold max-[450px]:hidden">{t('编辑')}</span>
          </button>
        </span>
      )}

      {!isToolbar && assistant}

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
                  <LayoutTemplate className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
                  {t('分镜模板')}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTemplatesOpen(false);
                    onOpenTemplateManager?.();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-meta font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                >
                  <LayoutGrid className="h-3 w-3" aria-hidden="true" />
                  {t('模板管理')}
                </button>
              </div>

              {isSpreadPaper && (
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="px-1 text-meta font-medium text-gray-500 dark:text-gray-400">{t('对开页区域')}</span>
                  <SegmentedControl
                    mode="buttons"
                    size="sm"
                    ariaLabel={t('对开页区域')}
                    value={resolvedScope}
                    onChange={setResolvedScope}
                    options={[
                      { value: 'full', label: '整页' },
                      { value: 'left', label: '左半' },
                      { value: 'right', label: '右半' },
                    ]}
                  />
                </div>
              )}

              {/* 快捷保存条 */}
              <div className="mb-2 flex items-center gap-1.5 rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-1.5 dark:border-indigo-900/60 dark:bg-indigo-950/20">
                <input
                  type="text"
                  aria-label={t('自定义模板名称')}
                  value={newTemplateName}
                  onChange={event => setNewTemplateName(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      submitQuickSave();
                    }
                  }}
                  placeholder={t('将当前分镜存为模板…')}
                  className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-meta text-gray-800 outline-none focus:border-indigo-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                />
                <button
                  data-appearance="control"
                  data-tone="primary"
                  type="button"
                  onClick={submitQuickSave}
                  className={`${SETTINGS_BTN_PRIMARY} h-7! min-h-7! px-2.5! text-meta`}
                >
                  <BookmarkPlus className="h-3 w-3" aria-hidden="true" /> {t('存为模板')}
                </button>
              </div>

              {/* 平铺显示全部未隐藏模板：置顶 → 自定义 → 内置 */}
              {visibleTemplateEntries.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-gray-200 p-4 text-center dark:border-gray-700">
                  <span className="text-meta text-gray-500 dark:text-gray-400">{t('全部模板已隐藏')}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setTemplatesOpen(false);
                      onOpenTemplateManager?.();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-meta font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                  >
                    {t('打开模板管理')}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {visibleTemplateEntries.map(entry => {
                    const displayLabel = t(entry.label);
                    const previewPanels = entry.kind === 'custom'
                      ? toPreviewPanelsFromCustom(entry.custom.panels)
                      : getBuiltinTemplatePreviewPanels(entry.builtin);
                    return (
                      <button
                        key={`${entry.kind}:${entry.id}`}
                        type="button"
                        aria-label={t('套用模板 {0}', [displayLabel])}
                        title={entry.kind === 'builtin' ? t(entry.builtin.description) : displayLabel}
                        onClick={() => {
                          if (entry.kind === 'builtin') onApplyTemplate?.(entry.id, resolvedScope);
                          else onApplyCustomTemplate?.(entry.id, resolvedScope);
                          setTemplatesOpen(false);
                        }}
                        className="relative flex flex-col items-center gap-1 rounded-lg border border-gray-200/80 bg-white p-1.5 text-center transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30"
                      >
                        {entry.pinned && (
                          <span
                            className="absolute right-1 top-1 text-indigo-500 dark:text-indigo-300"
                            title={t('已置顶')}
                            aria-label={t('已置顶')}
                          >
                            <Pin className="h-3 w-3 fill-current" aria-hidden="true" />
                          </span>
                        )}
                        <ComicTemplatePreview panels={previewPanels} className="h-14 w-auto" />
                        <span className="w-full truncate text-meta font-semibold text-gray-800 dark:text-gray-100">{displayLabel}</span>
                        <span className="flex items-center justify-center gap-1 text-micro text-gray-500 dark:text-gray-400">
                          {entry.kind === 'custom' && (
                            <span className="rounded bg-indigo-50 px-1 py-px font-semibold text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
                              {t('自定义')}
                            </span>
                          )}
                          <span className="tabular-nums">{t('{0} 格', [entry.panelCount])}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-gray-200 pt-2.5 dark:border-gray-800">
              <span className="tabular-nums text-gray-400">{draft.width}×{draft.height}</span>
              {hiddenTemplateCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTemplatesOpen(false);
                    onOpenTemplateManager?.();
                  }}
                  className="text-meta font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-300 dark:hover:text-indigo-200"
                >
                  {t('已隐藏 {0} 个', [hiddenTemplateCount])}
                </button>
              )}
            </div>
          </div>
        </AnchoredToolbarPopover>
      )}
    </div>
  );
};

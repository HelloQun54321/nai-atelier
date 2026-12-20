import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownUp,
  Dices,
  Link2,
  Lock,
  ShieldAlert,
  ShieldOff,
  SlidersHorizontal,
  Unlink2,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import { displayModelName, type ComicStoryboardAiConfig } from '../../services/promptAgent';
import type { ComicFontCatalogState } from '../../services/comic/comicFonts';
import { COMIC_PAPER_PRESETS } from '../../services/comic/comicGeometry';
import { resolveLayoutLockConfig } from '../../services/comic/comicLayoutTemplateRenderer';
import {
  resolveDraftGutters,
  resolveDraftMargins,
  resolveReadingDirection,
} from '../../services/comic/comicPreferences';
import { COMIC_V5_MODELS } from '../../services/comic/comicPromptBuilder';
import type {
  ComicAiPagePlan,
  ComicColorMode,
  ComicCreationMode,
  ComicDialogueMode,
  ComicExportFormat,
  ComicNewPageLayout,
  ComicPageDraft,
  ComicReadingDirection,
  ComicStudioPreferences,
  ComicV5ModelId,
} from '../../services/comic/comicTypes';
import { InlineSpinner, SegmentedControl } from '../DesignSystem';
import {
  SETTINGS_BTN_NEUTRAL,
  SETTINGS_INPUT_CLASS,
  SettingsDisclosure,
  SettingsSelect,
} from '../SettingsUI';
import { AnchoredToolbarPopover, TOOLBAR_FIELD_CLASS } from '../ToolbarPopover';
import { ComicInspectorFontLibrary } from './ComicInspectorFontLibrary';
import {
  COMIC_FIELD_LABEL_CLASS,
  ComicMiniIconButton,
  GutterStylePreviewIcon,
  shortModelLabel,
} from './ComicInspectorShared';

export type ComicSettingsTab = 'layout' | 'generation' | 'fonts';

interface ComicSettingsPopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  initialTab?: ComicSettingsTab;
  draft: ComicPageDraft;
  preferences: ComicStudioPreferences;
  lastGeneratedSeed?: number;
  aiStoryboardConfig?: ComicStoryboardAiConfig | null;
  togglingAiCreativeDirect?: boolean;
  planningAiStoryboard?: boolean;
  fontCatalog?: ComicFontCatalogState;
  defaultFontId?: string | null;
  downloadingFontId?: string | null;
  onUpdatePreferences: (patch: Partial<ComicStudioPreferences>) => void;
  onApplyMarginsToPage: (marginX: number, marginY: number) => void;
  onApplyGuttersToPage: (gutterX: number, gutterY: number) => void;
  onApplyReadingDirection: (direction: ComicReadingDirection, reorderNow: boolean) => void;
  onApplyDefaultStyleToPage: (patch: { borderWidth?: number; borderColor?: string; backgroundColor?: string }) => void;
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
  onClose: () => void;
}

const ToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1 text-left transition-colors hover:bg-gray-100/70 dark:hover:bg-white/[0.04]"
  >
    <span className="text-xs font-medium text-gray-700 dark:text-gray-200">{label}</span>
    <span
      aria-hidden="true"
      className={`relative inline-flex h-5 w-9 flex-none items-center rounded-full transition-colors ${
        checked ? 'bg-indigo-600 dark:bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
        }`}
      />
    </span>
  </button>
);

export const ComicSettingsPopover: React.FC<ComicSettingsPopoverProps> = ({
  anchorRef,
  initialTab = 'layout',
  draft,
  preferences,
  lastGeneratedSeed,
  aiStoryboardConfig = null,
  togglingAiCreativeDirect = false,
  planningAiStoryboard = false,
  fontCatalog,
  defaultFontId = null,
  downloadingFontId = null,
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
  onClose,
}) => {
  useLanguage();
  const [activeTab, setActiveTab] = useState<ComicSettingsTab>(initialTab);
  const fontFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const { marginX, marginY } = resolveDraftMargins(draft, preferences);
  const { gutterX, gutterY } = resolveDraftGutters(draft);
  const readingDirection = resolveReadingDirection(draft, preferences);
  const aiPage = draft.aiPage;
  const lockCfg = resolveLayoutLockConfig(draft);
  const isLocked = lockCfg.enabled;
  const isFlashback = aiPage.gutterStyle === 'black-flashback';
  const hasSketchStrokes = (draft.drawingLayers || []).some(l => l.strokes.length > 0) || draft.strokes.length > 0;
  const isMedium = draft.v5Model === 'nai-diffusion-5-full-medium';
  const canShowFonts = Boolean(fontCatalog && onDownloadFont && onUploadCustomFont && onDeleteFont);
  const canShowGeneration = Boolean(onUpdateDraft);
  const tabOptions: { value: ComicSettingsTab; label: string }[] = [
    { value: 'layout', label: t('版式') },
    ...(canShowGeneration ? [{ value: 'generation' as const, label: t('生成') }] : []),
    ...(canShowFonts ? [{ value: 'fonts' as const, label: t('字体') }] : []),
  ];
  const resolvedTab: ComicSettingsTab = tabOptions.some(item => item.value === activeTab) ? activeTab : 'layout';

  const marginXPct = Math.round(marginX * 1000) / 10;
  const marginYPct = Math.round(marginY * 1000) / 10;
  const marginXPx = Math.round(marginX * draft.width);
  const marginYPx = Math.round(marginY * draft.height);

  const handleMarginXChange = (pct: number) => {
    const nextX = Math.round(Math.max(0, Math.min(18, pct)) * 100) / 10000;
    const nextY = preferences.marginLinked ? nextX : marginY;
    onUpdatePreferences({ defaultMarginX: nextX, defaultMarginY: nextY });
    onApplyMarginsToPage(nextX, nextY);
  };

  const handleMarginYChange = (pct: number) => {
    const nextY = Math.round(Math.max(0, Math.min(18, pct)) * 100) / 10000;
    onUpdatePreferences({ defaultMarginY: nextY });
    onApplyMarginsToPage(marginX, nextY);
  };

  const handleGutterXChange = (px: number) => {
    const nextX = Math.max(0, Math.min(48, Math.round(px)));
    const nextY = preferences.gutterLinked ? nextX : gutterY;
    onUpdatePreferences({ defaultGutterX: nextX, defaultGutterY: nextY });
    onApplyGuttersToPage(nextX, nextY);
  };

  const handleGutterYChange = (px: number) => {
    const nextY = Math.max(0, Math.min(48, Math.round(px)));
    onUpdatePreferences({ defaultGutterY: nextY });
    onApplyGuttersToPage(gutterX, nextY);
  };

  return (
    <AnchoredToolbarPopover
      title={t('漫画工坊设置')}
      anchorRef={anchorRef}
      allowMobile
      width={384}
      onClose={onClose}
    >
      <div className="max-h-[calc(100dvh-7.5rem)] space-y-2.5 overflow-y-auto pr-0.5 text-xs">
        {tabOptions.length > 1 && (
          <div className="sticky top-0 z-10 -mx-0.5 bg-inherit pb-1">
            <SegmentedControl<ComicSettingsTab>
              mode="tabs"
              size="sm"
              ariaLabel={t('漫画工坊设置分类')}
              value={resolvedTab}
              onChange={setActiveTab}
              className="w-full [&>button]:min-w-0 [&>button]:flex-1"
              options={tabOptions}
            />
          </div>
        )}

        {resolvedTab === 'layout' && (
          <>
        {/* 一、页面版式基准 */}
        <section className="space-y-2">
          <div className="text-micro font-semibold text-gray-400">{t('页面版式')}</div>

          {/* 页边距 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-gray-700 dark:text-gray-200">{t('页边距')}</span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-micro tabular-nums text-gray-400">
                  {preferences.marginLinked
                    ? `${marginXPct}% · ${marginXPx}px`
                    : `${t('左右')} ${marginXPct}% / ${t('上下')} ${marginYPct}%`}
                </span>
                <button
                  type="button"
                  aria-label={preferences.marginLinked ? t('拆分左右与上下页边距') : t('联动页边距')}
                  title={preferences.marginLinked ? t('点击分别调整左右/上下') : t('点击联动调整')}
                  onClick={() => {
                    const nextLinked = !preferences.marginLinked;
                    onUpdatePreferences({
                      marginLinked: nextLinked,
                      ...(nextLinked ? { defaultMarginY: marginX } : {}),
                    });
                    if (nextLinked && Math.abs(marginX - marginY) > 1e-4) {
                      onApplyMarginsToPage(marginX, marginX);
                    }
                  }}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/10 dark:hover:text-gray-200"
                >
                  {preferences.marginLinked ? <Link2 className="h-3.5 w-3.5" /> : <Unlink2 className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
            {preferences.marginLinked ? (
              <input
                type="range"
                aria-label={t('页边距')}
                min={0}
                max={12}
                step={0.5}
                value={marginXPct}
                onChange={e => handleMarginXChange(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="flex justify-between text-micro text-gray-500 dark:text-gray-400">
                    <span>{t('左右')}</span>
                    <span className="font-mono tabular-nums">{marginXPx}px</span>
                  </span>
                  <input
                    type="range"
                    aria-label={t('左右页边距')}
                    min={0}
                    max={12}
                    step={0.5}
                    value={marginXPct}
                    onChange={e => handleMarginXChange(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </label>
                <label className="space-y-1">
                  <span className="flex justify-between text-micro text-gray-500 dark:text-gray-400">
                    <span>{t('上下')}</span>
                    <span className="font-mono tabular-nums">{marginYPx}px</span>
                  </span>
                  <input
                    type="range"
                    aria-label={t('上下页边距')}
                    min={0}
                    max={12}
                    step={0.5}
                    value={marginYPct}
                    onChange={e => handleMarginYChange(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </label>
              </div>
            )}
          </div>

          {/* 格间距（横/竖） */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-gray-700 dark:text-gray-200">{t('格间距')}</span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-micro tabular-nums text-gray-400">
                  {preferences.gutterLinked
                    ? `${gutterX}px`
                    : `${t('横')} ${gutterY} / ${t('竖')} ${gutterX}px`}
                </span>
                <button
                  type="button"
                  aria-label={preferences.gutterLinked ? t('拆分横竖格间距') : t('联动横竖格间距')}
                  title={preferences.gutterLinked ? t('点击分别调整横缝/竖缝') : t('点击联动调整')}
                  onClick={() => {
                    const nextLinked = !preferences.gutterLinked;
                    onUpdatePreferences({
                      gutterLinked: nextLinked,
                      ...(nextLinked ? { defaultGutterY: gutterX } : {}),
                    });
                    if (nextLinked && gutterX !== gutterY) {
                      onApplyGuttersToPage(gutterX, gutterX);
                    }
                  }}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/10 dark:hover:text-gray-200"
                >
                  {preferences.gutterLinked ? <Link2 className="h-3.5 w-3.5" /> : <Unlink2 className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
            {preferences.gutterLinked ? (
              <input
                type="range"
                aria-label={t('格间距')}
                min={0}
                max={40}
                step={2}
                value={gutterX}
                onChange={e => handleGutterXChange(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="flex justify-between text-micro text-gray-500 dark:text-gray-400">
                    <span>{t('横缝（行间）')}</span>
                    <span className="font-mono tabular-nums">{gutterY}px</span>
                  </span>
                  <input
                    type="range"
                    aria-label={t('横向格间距')}
                    min={0}
                    max={40}
                    step={2}
                    value={gutterY}
                    onChange={e => handleGutterYChange(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </label>
                <label className="space-y-1">
                  <span className="flex justify-between text-micro text-gray-500 dark:text-gray-400">
                    <span>{t('竖缝（列间）')}</span>
                    <span className="font-mono tabular-nums">{gutterX}px</span>
                  </span>
                  <input
                    type="range"
                    aria-label={t('纵向格间距')}
                    min={0}
                    max={40}
                    step={2}
                    value={gutterX}
                    onChange={e => handleGutterXChange(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </label>
              </div>
            )}
          </div>

          {/* 阅读方向 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-gray-700 dark:text-gray-200">{t('阅读方向')}</span>
              <button
                type="button"
                onClick={() => onApplyReadingDirection(readingDirection, true)}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-micro font-medium text-indigo-600 transition-colors hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
              >
                <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                <span>{t('重排格号')}</span>
              </button>
            </div>
            <SegmentedControl<ComicReadingDirection>
              mode="buttons"
              size="sm"
              ariaLabel={t('阅读方向')}
              value={readingDirection}
              onChange={dir => {
                onUpdatePreferences({ readingDirection: dir });
                onApplyReadingDirection(dir, true);
              }}
              className="w-full [&>button]:min-w-0 [&>button]:flex-1"
              options={[
                { value: 'rtl', label: t('右 → 左（日漫）') },
                { value: 'ltr', label: t('左 → 右（条漫）') },
              ]}
            />
          </div>

          {/* 框线与纸张底色 */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="flex items-center justify-between text-micro font-medium text-gray-600 dark:text-gray-300">
                <span>{t('默认框线')}</span>
                <span className="font-mono tabular-nums text-gray-400">{preferences.defaultBorderWidth}px</span>
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="range"
                  aria-label={t('默认框线粗细')}
                  min={0}
                  max={6}
                  step={0.5}
                  value={preferences.defaultBorderWidth}
                  onChange={e => {
                    const w = Number(e.target.value);
                    onUpdatePreferences({ defaultBorderWidth: w });
                    onApplyDefaultStyleToPage({ borderWidth: w });
                  }}
                  className="min-w-0 flex-1 accent-indigo-600"
                />
                <input
                  type="color"
                  aria-label={t('默认框线颜色')}
                  value={preferences.defaultBorderColor}
                  onChange={e => {
                    const color = e.target.value;
                    onUpdatePreferences({ defaultBorderColor: color });
                    onApplyDefaultStyleToPage({ borderColor: color });
                  }}
                  className="h-6 w-6 flex-none cursor-pointer rounded-md border border-gray-300 bg-transparent p-0.5 dark:border-gray-700"
                />
              </div>
            </label>
            <div className="space-y-1">
              <span className="block text-micro font-medium text-gray-600 dark:text-gray-300">{t('页面底色')}</span>
              <SegmentedControl<'#ffffff' | '#0f172a'>
                mode="buttons"
                size="sm"
                ariaLabel={t('页面底色')}
                value={draft.backgroundColor.toLowerCase() === '#0f172a' ? '#0f172a' : '#ffffff'}
                onChange={bg => {
                  onUpdatePreferences({ defaultBackgroundColor: bg });
                  onApplyDefaultStyleToPage({ backgroundColor: bg });
                }}
                className="w-full [&>button]:min-w-0 [&>button]:flex-1"
                options={[
                  { value: '#ffffff', label: t('白底') },
                  { value: '#0f172a', label: t('黑底') },
                ]}
              />
            </div>
          </div>

          {/* 新建页默认 */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="block text-micro font-medium text-gray-600 dark:text-gray-300">{t('新建页初始骨架')}</span>
              <select
                aria-label={t('新建页初始骨架')}
                value={preferences.newPageLayout}
                onChange={e => onUpdatePreferences({ newPageLayout: e.target.value as ComicNewPageLayout })}
                className={`${TOOLBAR_FIELD_CLASS} mt-0 h-8 py-0 text-xs`}
              >
                <option value="classic-4-121">{t('经典四格')}</option>
                <option value="single-frame">{t('满框底格（切格起手）')}</option>
                <option value="blank">{t('空白画布')}</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-micro font-medium text-gray-600 dark:text-gray-300">{t('新建页画幅')}</span>
              <select
                aria-label={t('新建页画幅')}
                value={preferences.newPagePaperMode}
                onChange={e => onUpdatePreferences({ newPagePaperMode: e.target.value })}
                className={`${TOOLBAR_FIELD_CLASS} mt-0 h-8 py-0 text-xs`}
              >
                <option value="current">{t('沿用当前页')}</option>
                {COMIC_PAPER_PRESETS.map(p => (
                  <option key={p.id} value={p.id}>{t(p.label)}</option>
                ))}
              </select>
            </label>
          </div>
        </section>

        {/* 二、画格智能辅助 */}
        <section className="space-y-0.5 border-t border-gray-200/80 pt-2.5 dark:border-gray-800">
          <div className="mb-0.5 text-micro font-semibold text-gray-400">{t('画格辅助')}</div>
          <ToggleRow
            label={t('页边距边界锁（出血格除外）')}
            checked={preferences.constrainToMargins}
            onChange={v => onUpdatePreferences({ constrainToMargins: v })}
          />
          <ToggleRow
            label={t('显示页边距虚线框')}
            checked={preferences.showMarginGuides}
            onChange={v => onUpdatePreferences({ showMarginGuides: v })}
          />
          <ToggleRow
            label={t('共享格缝联动推拉')}
            checked={preferences.linkedGutterResize}
            onChange={v => onUpdatePreferences({ linkedGutterResize: v })}
          />
          <ToggleRow
            label={t('允许自由扯顶点与旋转')}
            checked={preferences.allowFreeVertexEdit}
            onChange={v => onUpdatePreferences({ allowFreeVertexEdit: v })}
          />
        </section>

        {/* 三、嵌字与导出默认 */}
        <section className="space-y-2 border-t border-gray-200/80 pt-2.5 dark:border-gray-800">
          <div className="text-micro font-semibold text-gray-400">{t('嵌字与导出')}</div>
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <span className="block text-micro font-medium text-gray-600 dark:text-gray-300">{t('默认文字')}</span>
              <SegmentedControl<'vertical' | 'horizontal'>
                mode="buttons"
                size="sm"
                ariaLabel={t('默认气泡文字方向')}
                value={preferences.defaultBubbleWritingMode}
                onChange={mode => onUpdatePreferences({ defaultBubbleWritingMode: mode })}
                className="w-full [&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-1.5"
                options={[
                  { value: 'vertical', label: t('竖排') },
                  { value: 'horizontal', label: t('横排') },
                ]}
              />
            </div>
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
          </div>
        </section>
          </>
        )}

        {resolvedTab === 'generation' && onUpdateDraft && (
          <div className="space-y-3">
            {/* 常显 4 项核心生成配置 */}
            <div className="space-y-2.5">
              {onChangeMode && (
                <div className="space-y-1">
                  <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('创作模式')}</span>
                  <SegmentedControl<ComicCreationMode>
                    mode="buttons"
                    size="sm"
                    ariaLabel={t('创作模式')}
                    value={draft.creationMode}
                    onChange={onChangeMode}
                    className="w-full [&>button]:min-w-0 [&>button]:flex-1"
                    options={[
                      { value: 'manual', label: t('逐格') },
                      { value: 'ai-page', label: t('AI 整页'), title: t('AI 整页锚点一图成型（含自动双区拼合）') },
                    ]}
                  />
                </div>
              )}

              <div className="space-y-1">
                <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('V5 模型档位')}</span>
                <SegmentedControl<ComicV5ModelId>
                  mode="buttons"
                  size="sm"
                  ariaLabel={t('V5 模型档位')}
                  value={draft.v5Model}
                  onChange={modelId => onUpdateDraft(cur => ({
                    ...cur,
                    v5Model: modelId,
                    steps: modelId === 'nai-diffusion-5-full-medium' ? 14 : 23,
                  }), true)}
                  className="w-full [&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-1.5"
                  options={COMIC_V5_MODELS.map(model => ({
                    value: model.id as ComicV5ModelId,
                    label: shortModelLabel(model.id),
                  }))}
                />
              </div>

              <div className="space-y-1">
                <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('色彩模式')}</span>
                <SegmentedControl<ComicColorMode>
                  mode="buttons"
                  size="sm"
                  ariaLabel={t('色彩模式')}
                  value={draft.colorMode}
                  onChange={colorMode => onUpdateDraft(cur => ({ ...cur, colorMode }), true)}
                  className="w-full [&>button]:min-w-0 [&>button]:flex-1"
                  options={[
                    {
                      value: 'color',
                      label: (
                        <span className="inline-flex items-center gap-1.5">
                          <span aria-hidden="true" className="h-3 w-3 flex-none rounded-full bg-gradient-to-tr from-rose-400 via-amber-300 to-sky-400 ring-1 ring-black/10" />
                          <span>{t('全彩漫画')}</span>
                        </span>
                      ),
                    },
                    {
                      value: 'monochrome',
                      label: (
                        <span className="inline-flex items-center gap-1.5">
                          <span aria-hidden="true" className="h-3 w-3 flex-none rounded-full bg-gradient-to-r from-gray-900 from-50% to-white to-50% ring-1 ring-gray-400" />
                          <span>{t('黑白网点漫')}</span>
                        </span>
                      ),
                    },
                  ]}
                />
              </div>

              <label className="block">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('对白与气泡策略')}</span>
                <SettingsSelect
                  containerClassName="w-full"
                  aria-label={t('对白与气泡策略')}
                  value={draft.dialogueMode}
                  onChange={e => onUpdateDraft(cur => ({ ...cur, dialogueMode: e.target.value as ComicDialogueMode }), true)}
                >
                  <option value="clean-vector">{t('无气泡纯画面 + 画布矢量气泡')}</option>
                  <option value="empty-bubble">{t('空白气泡直出 + 后期嵌字')}</option>
                  <option value="ai-text">{t('AI 锚点直出短字 / 拟声词')}</option>
                </SettingsSelect>
              </label>
            </div>

            {/* 默认折叠：高级生图参数 */}
            <SettingsDisclosure
              summary={`${t('高级生图参数')} · ${isMedium ? 14 : draft.steps}${t('步')} · CFG ${draft.scale.toFixed(1)}${draft.seed !== undefined ? ` · #${draft.seed}` : ''}`}
              className="border-t border-gray-200/80 pt-2 dark:border-gray-800"
              summaryClassName="text-xs"
            >
              <div className="mt-2 space-y-2.5">
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className={COMIC_FIELD_LABEL_CLASS}>{t('随机种子 (Seed)')}</span>
                    {lastGeneratedSeed !== undefined && (
                      <button
                        type="button"
                        data-appearance="control"
                        data-tone="neutral"
                        data-active="true"
                        onClick={() => onUpdateDraft(cur => ({ ...cur, seed: lastGeneratedSeed }), true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-micro font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                      >
                        <Lock className="h-2.5 w-2.5" />
                        <span>{t('锁上次 Seed')} ({lastGeneratedSeed})</span>
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={4294967295}
                      aria-label={t('随机种子')}
                      value={draft.seed ?? ''}
                      onChange={e => {
                        const raw = e.target.value.trim();
                        onUpdateDraft(cur => ({
                          ...cur,
                          seed: raw === '' ? undefined : Math.max(0, Math.min(4294967295, Math.floor(Number(raw) || 0))),
                        }), false);
                      }}
                      onBlur={() => onUpdateDraft(cur => cur, true)}
                      placeholder={t('留空随机')}
                      className={`${SETTINGS_INPUT_CLASS} min-w-0 flex-1 font-mono`}
                    />
                    <button
                      type="button"
                      data-appearance="control"
                      data-tone="neutral"
                      title={t('清空 Seed，恢复随机')}
                      aria-label={t('随机 Seed')}
                      onClick={() => onUpdateDraft(cur => ({ ...cur, seed: undefined }), true)}
                      className={SETTINGS_BTN_NEUTRAL}
                    >
                      <Dices className="h-3.5 w-3.5" /> {t('随机')}
                    </button>
                  </div>
                </div>

                <label className="block">
                  <span className="mb-1 flex items-center justify-between text-meta text-gray-600 dark:text-gray-300">
                    <span>{t('步数 (Steps)')}</span>
                    <span className="font-mono tabular-nums">{isMedium ? '14' : draft.steps}</span>
                  </span>
                  <input
                    type="range"
                    aria-label={t('生图步数')}
                    min={10}
                    max={28}
                    disabled={isMedium}
                    value={isMedium ? 14 : draft.steps}
                    onChange={e => onUpdateDraft(cur => ({ ...cur, steps: Number(e.target.value) }), false)}
                    className="w-full accent-indigo-600 disabled:opacity-40"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 flex items-center justify-between text-meta text-gray-600 dark:text-gray-300">
                    <span>{t('引导强度 (CFG)')}</span>
                    <span className="font-mono tabular-nums">{draft.scale.toFixed(1)}</span>
                  </span>
                  <input
                    type="range"
                    aria-label={t('引导强度')}
                    min={1}
                    max={12}
                    step={0.5}
                    value={draft.scale}
                    onChange={e => onUpdateDraft(cur => ({ ...cur, scale: Number(e.target.value) }), false)}
                    className="w-full accent-indigo-600"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('采样器')}</span>
                    <SettingsSelect
                      containerClassName="w-full"
                      aria-label={t('采样器')}
                      disabled={isMedium}
                      value={isMedium ? 'k_euler_ancestral' : draft.sampler}
                      onChange={e => onUpdateDraft(cur => ({ ...cur, sampler: e.target.value }), true)}
                    >
                      <option value="k_euler_ancestral">Euler Ancestral</option>
                      <option value="k_euler">Euler</option>
                      <option value="k_dpmpp_2s_ancestral">DPM++ 2S Ancestral</option>
                      <option value="k_dpmpp_2m_sde">DPM++ 2M SDE</option>
                      <option value="k_dpmpp_sde">DPM++ SDE</option>
                    </SettingsSelect>
                  </label>
                  <label className="block">
                    <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('噪声调度')}</span>
                    <SettingsSelect
                      containerClassName="w-full"
                      aria-label={t('噪声调度')}
                      value={draft.noiseSchedule}
                      onChange={e => onUpdateDraft(cur => ({ ...cur, noiseSchedule: e.target.value as ComicPageDraft['noiseSchedule'] }), true)}
                    >
                      <option value="karras">Karras</option>
                      <option value="exponential">Exponential</option>
                      <option value="polyexponential">Polyexponential</option>
                      <option value="native">Native</option>
                    </SettingsSelect>
                  </label>
                </div>

                <label className="block">
                  <span className="mb-1 flex items-center justify-between text-meta text-gray-600 dark:text-gray-300">
                    <span>{t('CFG 重缩放')}</span>
                    <span className="font-mono tabular-nums">{(isMedium ? 0 : draft.cfgRescale).toFixed(2)}</span>
                  </span>
                  <input
                    type="range"
                    aria-label={t('CFG 重缩放')}
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={isMedium}
                    value={isMedium ? 0 : draft.cfgRescale}
                    onChange={e => onUpdateDraft(cur => ({ ...cur, cfgRescale: Number(e.target.value) }), false)}
                    className="w-full accent-indigo-600 disabled:opacity-40"
                  />
                </label>
              </div>
            </SettingsDisclosure>

            {/* 默认折叠：AI 整页设置 */}
            {onUpdateAiPage && (
              <SettingsDisclosure
                summary={`${t('AI 整页设置')} · ${lockCfg.mode === 'txt2img' ? t('不锁框') : t('锁框')}${isFlashback ? ` · ${t('黑底')}` : ''}`}
                className="border-t border-gray-200/80 pt-2 dark:border-gray-800"
                summaryClassName="text-xs"
              >
                <div className="mt-2 space-y-2.5">
                  {onOpenAiConfigModal && (() => {
                    const resolved = aiStoryboardConfig?.resolved;
                    const sourceBadge = resolved?.source === 'custom'
                      ? t('独立')
                      : resolved?.source === 'saved'
                        ? t('已保存')
                        : t('助手');
                    const modelTitle = resolved?.configured
                      ? displayModelName(resolved.model)
                      : resolved
                        ? t('未配置 AI 模型')
                        : t('默认跟随助手');
                    const unconfigured = Boolean(resolved && !resolved.configured);
                    const creativeOn = resolved?.creativeDirectEffective === true;
                    return (
                      <div
                        className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-meta ${unconfigured ? 'border-amber-300/90 bg-amber-50/70 dark:border-amber-800/80 dark:bg-amber-950/30' : 'border-gray-200 bg-gray-50/60 dark:border-gray-800 dark:bg-gray-950/30'}`}
                      >
                        <button
                          type="button"
                          onClick={onOpenAiConfigModal}
                          title={resolved?.configured ? `${resolved.providerName || resolved.provider} · ${resolved.model}` : t('配置漫画 AI 编排模型')}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left transition-colors hover:text-indigo-600 dark:hover:text-indigo-300"
                        >
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-micro font-semibold ${unconfigured ? 'bg-amber-200/80 text-amber-900 dark:bg-amber-900/70 dark:text-amber-200' : 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60'}`}>
                            {sourceBadge}
                          </span>
                          <span className={`min-w-0 truncate font-medium ${unconfigured ? 'text-amber-800 dark:text-amber-200' : 'text-gray-700 dark:text-gray-200'}`}>
                            {modelTitle}
                          </span>
                        </button>
                        {resolved?.configured && onToggleAiCreativeDirect && (
                          <button
                            type="button"
                            data-appearance="control"
                            data-tone="neutral"
                            disabled={togglingAiCreativeDirect || planningAiStoryboard}
                            aria-pressed={creativeOn}
                            aria-label={creativeOn ? t('当前模型已开启破限，点击关闭') : t('当前模型已关闭破限，点击开启')}
                            title={creativeOn ? t('破限已开 · 点击为当前模型关闭') : t('破限已关 · 点击为当前模型开启')}
                            onClick={onToggleAiCreativeDirect}
                            className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-micro font-semibold transition-colors disabled:opacity-50 ${creativeOn ? 'border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-700/80 dark:bg-amber-950/60 dark:text-amber-200' : 'border-gray-200 bg-white text-gray-500 hover:border-gray-300 hover:text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400'}`}
                          >
                            {togglingAiCreativeDirect ? (
                              <InlineSpinner className="!text-current" />
                            ) : creativeOn ? (
                              <ShieldAlert className="h-3 w-3" />
                            ) : (
                              <ShieldOff className="h-3 w-3" />
                            )}
                            <span>{creativeOn ? t('破限开') : t('破限关')}</span>
                          </button>
                        )}
                        <ComicMiniIconButton
                          label={t('配置漫画 AI 模型')}
                          onClick={onOpenAiConfigModal}
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                        </ComicMiniIconButton>
                      </div>
                    );
                  })()}

                  <ToggleRow
                    label={t('严格按画布框线出图')}
                    checked={lockCfg.mode !== 'txt2img'}
                    onChange={checked => onUpdateAiPage(cur => ({
                      ...cur,
                      layoutLockMode: checked ? 'infill' : 'txt2img',
                    }), true)}
                  />

                  {isLocked && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-appearance="control"
                        data-tone="neutral"
                        data-active={!isFlashback || undefined}
                        aria-pressed={!isFlashback}
                        onClick={() => onUpdateAiPage(cur => ({ ...cur, gutterStyle: 'white' }), true)}
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-meta font-medium transition-colors ${!isFlashback ? 'border-indigo-200 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300'}`}
                      >
                        <GutterStylePreviewIcon />
                        <span className="truncate">{t('白底常规')}</span>
                      </button>
                      <button
                        type="button"
                        data-appearance="control"
                        data-tone="neutral"
                        data-active={isFlashback || undefined}
                        aria-pressed={isFlashback}
                        onClick={() => onUpdateAiPage(cur => ({ ...cur, gutterStyle: 'black-flashback' }), true)}
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-meta font-medium transition-colors ${isFlashback ? 'border-indigo-500 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300'}`}
                      >
                        <GutterStylePreviewIcon flashback />
                        <span className="truncate">{t('黑底回忆杀')}</span>
                      </button>
                    </div>
                  )}

                  <label className="block">
                    <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>
                      {t('全页统一环境光照词')}
                    </span>
                    <input
                      type="text"
                      aria-label={t('全页统一环境光照词')}
                      value={aiPage.sceneAtmosphere || ''}
                      onChange={e => onUpdateAiPage(cur => ({ ...cur, sceneAtmosphere: e.target.value }), false)}
                      placeholder="e.g. warm afternoon library sunlight, soft shadows"
                      className={`${SETTINGS_INPUT_CLASS} h-8 px-2 text-meta`}
                    />
                  </label>

                  {isLocked && (hasSketchStrokes || draft.texts.length > 0) && (
                    <div className="space-y-0.5">
                      {hasSketchStrokes && (
                        <ToggleRow
                          label={t('手绘草图引导')}
                          checked={Boolean(aiPage.projectSketchLayer)}
                          onChange={checked => onUpdateAiPage(cur => ({ ...cur, projectSketchLayer: checked }), true)}
                        />
                      )}
                      {draft.texts.length > 0 && (
                        <ToggleRow
                          label={t('拟声词融画')}
                          checked={Boolean(aiPage.projectSfxText)}
                          onChange={checked => onUpdateAiPage(cur => ({ ...cur, projectSfxText: checked }), true)}
                        />
                      )}
                    </div>
                  )}
                </div>
              </SettingsDisclosure>
            )}
          </div>
        )}

        {resolvedTab === 'fonts' && fontCatalog && onDownloadFont && onUploadCustomFont && onDeleteFont && (
          <>
            <input
              ref={fontFileInputRef}
              type="file"
              multiple
              accept=".ttf,.otf,.woff2,.woff"
              className="hidden"
              onChange={e => {
                const files = Array.from(e.target.files || []);
                if (files.length > 0) onUploadCustomFont(files);
                e.target.value = '';
              }}
            />
            <ComicInspectorFontLibrary
              embedded
              fontCatalog={fontCatalog}
              defaultFontId={defaultFontId}
              downloadingFontId={downloadingFontId}
              onTriggerFontUpload={() => fontFileInputRef.current?.click()}
              onDownloadFont={onDownloadFont}
              onRenameCustomFont={onRenameCustomFont}
              onSetDefaultFont={onSetDefaultFont}
              onDeleteFont={onDeleteFont}
            />
          </>
        )}
      </div>
    </AnchoredToolbarPopover>
  );
};

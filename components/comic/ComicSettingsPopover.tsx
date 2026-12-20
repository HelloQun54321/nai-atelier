import React from 'react';
import { ArrowDownUp, Link2, Unlink2 } from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import { COMIC_PAPER_PRESETS } from '../../services/comic/comicGeometry';
import {
  resolveDraftGutters,
  resolveDraftMargins,
  resolveReadingDirection,
} from '../../services/comic/comicPreferences';
import type {
  ComicExportFormat,
  ComicNewPageLayout,
  ComicPageDraft,
  ComicReadingDirection,
  ComicStudioPreferences,
} from '../../services/comic/comicTypes';
import { SegmentedControl } from '../DesignSystem';
import { AnchoredToolbarPopover, TOOLBAR_FIELD_CLASS } from '../ToolbarPopover';

interface ComicSettingsPopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  draft: ComicPageDraft;
  preferences: ComicStudioPreferences;
  onUpdatePreferences: (patch: Partial<ComicStudioPreferences>) => void;
  onApplyMarginsToPage: (marginX: number, marginY: number) => void;
  onApplyGuttersToPage: (gutterX: number, gutterY: number) => void;
  onApplyReadingDirection: (direction: ComicReadingDirection, reorderNow: boolean) => void;
  onApplyDefaultStyleToPage: (patch: { borderWidth?: number; borderColor?: string; backgroundColor?: string }) => void;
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
  draft,
  preferences,
  onUpdatePreferences,
  onApplyMarginsToPage,
  onApplyGuttersToPage,
  onApplyReadingDirection,
  onApplyDefaultStyleToPage,
  onClose,
}) => {
  useLanguage();
  const { marginX, marginY } = resolveDraftMargins(draft, preferences);
  const { gutterX, gutterY } = resolveDraftGutters(draft);
  const readingDirection = resolveReadingDirection(draft, preferences);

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
      </div>
    </AnchoredToolbarPopover>
  );
};

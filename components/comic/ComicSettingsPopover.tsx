import React, { useState } from 'react';
import { ArrowDownUp, Link2, SlidersHorizontal, Unlink2 } from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import type {
  ComicBookSpec,
  ComicReadingDirection,
  ComicStudioPreferences,
} from '../../services/comic/comicTypes';
import { SegmentedControl } from '../DesignSystem';
import { AnchoredToolbarPopover } from '../ToolbarPopover';
import { COMIC_SWATCH_SURFACE_CLASS } from './ComicInspectorShared';

const COMIC_SLIM_RANGE_CLASS = 'w-full min-w-0 cursor-pointer accent-indigo-600 [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-gray-200 dark:[&::-webkit-slider-runnable-track]:bg-gray-700 [&::-webkit-slider-thumb]:mt-[-4px] [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-indigo-600 [&::-webkit-slider-thumb]:shadow-sm';

const COMIC_LINK_BUTTON_CLASS = (linked: boolean) => `inline-flex h-5 w-5 flex-none items-center justify-center rounded-md border transition-colors ${
  linked
    ? 'border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300'
    : 'border-gray-200 bg-white text-gray-400 hover:border-gray-300 hover:bg-gray-50 hover:text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-gray-600 dark:hover:text-gray-200'
}`;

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

interface ComicCanvasAssistPopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  preferences: ComicStudioPreferences;
  spec: ComicBookSpec;
  snapEnabled?: boolean;
  onToggleSnap?: () => void;
  onUpdatePreferences: (patch: Partial<ComicStudioPreferences>) => void;
  onLayoutChange: (patch: Partial<ComicBookSpec>, options?: { commit?: boolean; reorderNow?: boolean }) => void;
  onOpenBookSpec?: () => void;
  onClose: () => void;
}

export const ComicCanvasAssistPopover: React.FC<ComicCanvasAssistPopoverProps> = ({
  anchorRef,
  preferences,
  spec,
  snapEnabled = true,
  onToggleSnap,
  onUpdatePreferences,
  onLayoutChange,
  onOpenBookSpec,
  onClose,
}) => {
  useLanguage();
  const [reorderNow, setReorderNow] = useState(false);

  const marginXPct = Math.round(spec.marginX * 1000) / 10;
  const marginYPct = Math.round(spec.marginY * 1000) / 10;

  const handleMarginXChange = (pct: number) => {
    const nextX = Math.round(Math.max(0, Math.min(12, pct)) * 100) / 10000;
    onLayoutChange(
      spec.marginLinked ? { marginX: nextX, marginY: nextX } : { marginX: nextX },
      { commit: false },
    );
  };

  const handleMarginYChange = (pct: number) => {
    const nextY = Math.round(Math.max(0, Math.min(12, pct)) * 100) / 10000;
    onLayoutChange({ marginY: nextY }, { commit: false });
  };

  const toggleMarginLinked = () => {
    onLayoutChange(
      spec.marginLinked
        ? { marginLinked: false }
        : { marginLinked: true, marginY: spec.marginX },
    );
  };

  const handleGutterXChange = (px: number) => {
    const nextX = Math.max(0, Math.min(40, Math.round(px)));
    onLayoutChange(
      spec.gutterLinked ? { gutterX: nextX, gutterY: nextX } : { gutterX: nextX },
      { commit: false },
    );
  };

  const handleGutterYChange = (px: number) => {
    const nextY = Math.max(0, Math.min(40, Math.round(px)));
    onLayoutChange({ gutterY: nextY }, { commit: false });
  };

  const toggleGutterLinked = () => {
    onLayoutChange(
      spec.gutterLinked
        ? { gutterLinked: false }
        : { gutterLinked: true, gutterY: spec.gutterX },
    );
  };

  const handleReadingDirectionChange = (dir: ComicReadingDirection) => {
    onLayoutChange({ readingDirection: dir }, { reorderNow });
  };

  return (
    <AnchoredToolbarPopover
      title={t('画布与版式设置')}
      anchorRef={anchorRef}
      allowMobile
      width={348}
      onClose={onClose}
    >
      <div className="max-h-[min(78vh,640px)] space-y-3 overflow-y-auto pr-0.5 text-xs">
        {/* 上区 · 原稿版式（实时驱动当前画布并同步活动作品规格） */}
        <section className="space-y-2.5">
          <div className="text-micro font-semibold text-gray-500 dark:text-gray-400">{t('原稿版式')}</div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="flex min-w-0 items-baseline gap-1">
                  <span className="text-micro font-semibold text-gray-700 dark:text-gray-200">{t('页边距')}</span>
                  {spec.marginLinked && (
                    <span className="font-mono text-micro tabular-nums text-gray-400">{marginXPct}%</span>
                  )}
                </span>
                <button
                  type="button"
                  aria-label={spec.marginLinked ? t('拆分左右与上下页边距') : t('联动页边距')}
                  title={spec.marginLinked ? t('拆分左右与上下页边距') : t('联动页边距')}
                  aria-pressed={spec.marginLinked}
                  onClick={toggleMarginLinked}
                  className={COMIC_LINK_BUTTON_CLASS(spec.marginLinked)}
                >
                  {spec.marginLinked ? <Link2 className="h-3 w-3" /> : <Unlink2 className="h-3 w-3" />}
                </button>
              </div>
              {spec.marginLinked ? (
                <input
                  type="range"
                  aria-label={t('页边距')}
                  min={0}
                  max={12}
                  step={0.5}
                  value={marginXPct}
                  onChange={e => handleMarginXChange(Number(e.target.value))}
                  className={COMIC_SLIM_RANGE_CLASS}
                />
              ) : (
                <div className="space-y-1">
                  <label className="flex items-center gap-1">
                    <span className="w-6 flex-none text-micro text-gray-500 dark:text-gray-400">{t('左右')}</span>
                    <input
                      type="range"
                      aria-label={t('左右页边距')}
                      min={0}
                      max={12}
                      step={0.5}
                      value={marginXPct}
                      onChange={e => handleMarginXChange(Number(e.target.value))}
                      className={COMIC_SLIM_RANGE_CLASS}
                    />
                    <span className="w-9 flex-none text-right font-mono text-micro tabular-nums text-gray-400">{marginXPct}%</span>
                  </label>
                  <label className="flex items-center gap-1">
                    <span className="w-6 flex-none text-micro text-gray-500 dark:text-gray-400">{t('上下')}</span>
                    <input
                      type="range"
                      aria-label={t('上下页边距')}
                      min={0}
                      max={12}
                      step={0.5}
                      value={marginYPct}
                      onChange={e => handleMarginYChange(Number(e.target.value))}
                      className={COMIC_SLIM_RANGE_CLASS}
                    />
                    <span className="w-9 flex-none text-right font-mono text-micro tabular-nums text-gray-400">{marginYPct}%</span>
                  </label>
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="flex min-w-0 items-baseline gap-1">
                  <span className="text-micro font-semibold text-gray-700 dark:text-gray-200">{t('格间距')}</span>
                  {spec.gutterLinked && (
                    <span className="font-mono text-micro tabular-nums text-gray-400">{spec.gutterX}px</span>
                  )}
                </span>
                <button
                  type="button"
                  aria-label={spec.gutterLinked ? t('拆分横竖格间距') : t('联动横竖格间距')}
                  title={spec.gutterLinked ? t('拆分横竖格间距') : t('联动横竖格间距')}
                  aria-pressed={spec.gutterLinked}
                  onClick={toggleGutterLinked}
                  className={COMIC_LINK_BUTTON_CLASS(spec.gutterLinked)}
                >
                  {spec.gutterLinked ? <Link2 className="h-3 w-3" /> : <Unlink2 className="h-3 w-3" />}
                </button>
              </div>
              {spec.gutterLinked ? (
                <input
                  type="range"
                  aria-label={t('格间距')}
                  min={0}
                  max={40}
                  step={2}
                  value={spec.gutterX}
                  onChange={e => handleGutterXChange(Number(e.target.value))}
                  className={COMIC_SLIM_RANGE_CLASS}
                />
              ) : (
                <div className="space-y-1">
                  <label className="flex items-center gap-1">
                    <span className="w-6 flex-none text-micro text-gray-500 dark:text-gray-400">{t('横')}</span>
                    <input
                      type="range"
                      aria-label={t('横向格间距')}
                      min={0}
                      max={40}
                      step={2}
                      value={spec.gutterY}
                      onChange={e => handleGutterYChange(Number(e.target.value))}
                      className={COMIC_SLIM_RANGE_CLASS}
                    />
                    <span className="w-9 flex-none text-right font-mono text-micro tabular-nums text-gray-400">{spec.gutterY}px</span>
                  </label>
                  <label className="flex items-center gap-1">
                    <span className="w-6 flex-none text-micro text-gray-500 dark:text-gray-400">{t('竖')}</span>
                    <input
                      type="range"
                      aria-label={t('纵向格间距')}
                      min={0}
                      max={40}
                      step={2}
                      value={spec.gutterX}
                      onChange={e => handleGutterXChange(Number(e.target.value))}
                      className={COMIC_SLIM_RANGE_CLASS}
                    />
                    <span className="w-9 flex-none text-right font-mono text-micro tabular-nums text-gray-400">{spec.gutterX}px</span>
                  </label>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-micro font-semibold text-gray-700 dark:text-gray-200">{t('阅读方向')}</span>
              <button
                type="button"
                aria-pressed={reorderNow}
                onClick={() => {
                  const next = !reorderNow;
                  setReorderNow(next);
                  if (next) onLayoutChange({ readingDirection: spec.readingDirection }, { reorderNow: true });
                }}
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-micro font-medium transition-colors ${
                  reorderNow
                    ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-300'
                    : 'text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/10 dark:hover:text-gray-200'
                }`}
              >
                <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                <span>{t('重排格号')}</span>
              </button>
            </div>
            <SegmentedControl<ComicReadingDirection>
              mode="buttons"
              size="sm"
              ariaLabel={t('阅读方向')}
              value={spec.readingDirection}
              onChange={handleReadingDirectionChange}
              className="w-full [&>button]:min-w-0 [&>button]:flex-1"
              options={[
                { value: 'rtl', label: t('右→左') },
                { value: 'ltr', label: t('左→右') },
              ]}
            />
          </div>

          <div className="space-y-1">
            <span className="block text-micro font-semibold text-gray-700 dark:text-gray-200">{t('默认气泡文字')}</span>
            <SegmentedControl<'vertical' | 'horizontal'>
              mode="buttons"
              size="sm"
              ariaLabel={t('默认气泡文字')}
              value={spec.defaultBubbleWritingMode}
              onChange={value => onLayoutChange({ defaultBubbleWritingMode: value })}
              className="w-full [&>button]:min-w-0 [&>button]:flex-1"
              options={[
                { value: 'vertical', label: t('竖排') },
                { value: 'horizontal', label: t('横排') },
              ]}
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-micro font-semibold text-gray-700 dark:text-gray-200">{t('默认框线')}</span>
              <span className="font-mono text-micro tabular-nums text-gray-400">{spec.borderWidth}px</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="range"
                aria-label={t('默认框线粗细')}
                min={0}
                max={6}
                step={0.5}
                value={spec.borderWidth}
                onChange={e => onLayoutChange({ borderWidth: Number(e.target.value) }, { commit: false })}
                className={COMIC_SLIM_RANGE_CLASS}
              />
              <input
                type="color"
                data-swatch="true"
                aria-label={t('默认框线颜色')}
                value={spec.borderColor}
                onChange={e => onLayoutChange({ borderColor: e.target.value })}
                className={`h-6 w-6 flex-none cursor-pointer rounded-md bg-transparent p-0.5 ${COMIC_SWATCH_SURFACE_CLASS}`}
              />
            </div>
          </div>

          {onOpenBookSpec && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBookSpec();
              }}
              className="flex w-full items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-left text-xs font-medium text-gray-700 transition-colors hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-gray-600 dark:hover:bg-gray-800"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 flex-none text-gray-400" aria-hidden="true" />
              <span className="truncate">{t('纸张画幅与作品名…')}</span>
            </button>
          )}
        </section>

        {/* 下区 · 画布辅助 */}
        <div className="border-t border-gray-200 pt-2.5 dark:border-gray-800">
          <div className="mb-1 text-micro font-semibold text-gray-500 dark:text-gray-400">{t('画布辅助')}</div>
          <div className="space-y-0.5">
            {onToggleSnap && (
              <ToggleRow
                label={t('边缘与网格吸附')}
                checked={snapEnabled}
                onChange={() => onToggleSnap()}
              />
            )}
            <ToggleRow
              label={t('页边距边界锁（超出页边的格除外）')}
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
              label={t('自动避让重叠画格')}
              checked={preferences.autoAvoidPanels}
              onChange={checked => onUpdatePreferences({ autoAvoidPanels: checked })}
            />
            <ToggleRow
              label={t('允许自由扯顶点与旋转')}
              checked={preferences.allowFreeVertexEdit}
              onChange={v => onUpdatePreferences({ allowFreeVertexEdit: v })}
            />
          </div>
        </div>
      </div>
    </AnchoredToolbarPopover>
  );
};

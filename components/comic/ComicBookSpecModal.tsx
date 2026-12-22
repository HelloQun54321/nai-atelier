import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownUp, BookOpen, Link2, SlidersHorizontal, Unlink2 } from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import type { PromptChain } from '../../types';
import { getPaperPresetLayoutDefaults } from '../../services/comic/comicBookshelf';
import { COMIC_PAPER_PRESETS } from '../../services/comic/comicGeometry';
import type {
  ComicBookSpec,
  ComicPaperPreset,
  ComicColorMode,
  ComicCreationMode,
  ComicDialogueMode,
  ComicReadingDirection,
} from '../../services/comic/comicTypes';
import { CloseButton, SegmentedControl, ToolbarButton } from '../DesignSystem';
import { SETTINGS_INPUT_CLASS, SettingsDisclosure, SettingsSelect } from '../SettingsUI';
import { StyleChainPickerField } from '../StyleChainPickerDialog';
import { isTopmostModal, useModalA11y } from '../useModalA11y';
import { COMIC_FIELD_LABEL_CLASS } from './ComicInspectorShared';

const COMIC_SLIM_RANGE_CLASS = 'w-full min-w-0 cursor-pointer accent-indigo-600 [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-gray-200 dark:[&::-webkit-slider-runnable-track]:bg-gray-700 [&::-webkit-slider-thumb]:mt-[-4px] [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-indigo-600 [&::-webkit-slider-thumb]:shadow-sm';

const COMIC_LINK_BUTTON_CLASS = (linked: boolean) => `inline-flex h-5 w-5 flex-none items-center justify-center rounded-md border transition-colors ${
  linked
    ? 'border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300'
    : 'border-gray-200 bg-white text-gray-400 hover:border-gray-300 hover:bg-gray-50 hover:text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-gray-600 dark:hover:text-gray-200'
}`;

export interface ComicBookSpecModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialTitle: string;
  initialSpec: ComicBookSpec;
  chains?: PromptChain[];
  onClose: () => void;
  onConfirm: (payload: {
    title: string;
    spec: ComicBookSpec;
    reorderNow?: boolean;
  }) => void;
}

export const ComicBookSpecModal: React.FC<ComicBookSpecModalProps> = ({
  open,
  mode,
  initialTitle,
  initialSpec,
  chains,
  onClose,
  onConfirm,
}) => {
  useLanguage();
  const dialogRef = useModalA11y<HTMLDivElement>(open, {
    initialFocus: mode === 'create' ? 'first' : 'container',
  });
  const [title, setTitle] = useState(initialTitle);
  const [spec, setSpec] = useState<ComicBookSpec>(initialSpec);
  const [detailsOpen, setDetailsOpen] = useState(mode === 'edit');
  const [reorderNow, setReorderNow] = useState(false);
  const prevOpenRef = useRef(false);

  // 每次由关到开时同步外部传入的标题与规格，并重置手动标记
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open || wasOpen) return;
    setTitle(initialTitle);
    setSpec({ ...initialSpec });
    setDetailsOpen(mode === 'edit');
    setReorderNow(false);
  }, [open, initialTitle, initialSpec, mode]);

  // Esc 关闭（嵌套画风弹窗打开时由其自身处理）
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (!isTopmostModal(dialogRef.current)) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, dialogRef, onClose]);

  if (!open) return null;

  const updateSpec = (patch: Partial<ComicBookSpec>) => {
    setSpec(cur => ({ ...cur, ...patch }));
  };

  const submit = () => {
    const cleanTitle = title.trim();
    if (mode === 'create' && !cleanTitle) return;
    onConfirm({
      title: cleanTitle,
      spec: { ...spec },
      reorderNow: mode === 'edit' ? reorderNow : undefined,
    });
  };

  // 页边距在规格中为归一化值（0.04 = 4%），滑杆用百分比
  const marginXPct = Math.round(spec.marginX * 1000) / 10;
  const marginYPct = Math.round(spec.marginY * 1000) / 10;

  const handleMarginXChange = (pct: number) => {
    const nextX = Math.round(Math.max(0, Math.min(12, pct)) * 100) / 10000;
    updateSpec(spec.marginLinked ? { marginX: nextX, marginY: nextX } : { marginX: nextX });
  };

  const handleMarginYChange = (pct: number) => {
    const nextY = Math.round(Math.max(0, Math.min(12, pct)) * 100) / 10000;
    updateSpec({ marginY: nextY });
  };

  const toggleMarginLinked = () => {
    const nextLinked = !spec.marginLinked;
    updateSpec(nextLinked ? { marginLinked: true, marginY: spec.marginX } : { marginLinked: false });
  };

  const handleGutterXChange = (px: number) => {
    const nextX = Math.max(0, Math.min(40, Math.round(px)));
    updateSpec(spec.gutterLinked ? { gutterX: nextX, gutterY: nextX } : { gutterX: nextX });
  };

  const handleGutterYChange = (px: number) => {
    const nextY = Math.max(0, Math.min(40, Math.round(px)));
    updateSpec({ gutterY: nextY });
  };

  const toggleGutterLinked = () => {
    const nextLinked = !spec.gutterLinked;
    updateSpec(nextLinked ? { gutterLinked: true, gutterY: spec.gutterX } : { gutterLinked: false });
  };

  const handleReadingDirectionChange = (dir: ComicReadingDirection) => {
    updateSpec({ readingDirection: dir });
    if (mode === 'edit' && dir !== initialSpec.readingDirection) {
      setReorderNow(true);
    }
  };

  const selectPreset = (preset: ComicPaperPreset) => {
    const patch: Partial<ComicBookSpec> = {
      paperPresetId: preset.id,
      width: preset.width,
      height: preset.height,
    };
    if (mode === 'create') {
      const layout = getPaperPresetLayoutDefaults(preset.id);
      patch.readingDirection = layout.readingDirection;
      patch.defaultBubbleWritingMode = layout.defaultBubbleWritingMode;
      patch.marginX = layout.marginX;
      patch.marginY = layout.marginY;
      patch.marginLinked = layout.marginLinked;
      patch.gutterX = layout.gutterX;
      patch.gutterY = layout.gutterY;
      patch.gutterLinked = layout.gutterLinked;
      patch.borderWidth = layout.borderWidth;
      patch.borderColor = layout.borderColor;
    }
    updateSpec(patch);
  };

  const handleCustomDimension = (value: string, field: 'width' | 'height') => {
    const next = Number(value);
    if (!Number.isFinite(next) || next <= 0) return;
    updateSpec({ [field]: next, paperPresetId: 'custom' } as Partial<ComicBookSpec>);
  };

  const handleSelectChain = (chain: PromptChain) => {
    updateSpec({
      styleChainId: chain.id,
      globalBasePrompt: chain.basePrompt,
      globalNegativePrompt: chain.negativePrompt,
    });
  };

  const clearChain = () => {
    updateSpec({ styleChainId: undefined, globalBasePrompt: undefined, globalNegativePrompt: undefined });
  };

  const selectedChain = chains?.find(chain => chain.id === spec.styleChainId) ?? null;
  const isWhiteBackground = spec.backgroundColor.toLowerCase() !== '#0f172a';
  const marginSummary = t('边距 {0}%', [marginXPct]);
  const gutterSummary = spec.gutterLinked
    ? t('格距 {0}px', [spec.gutterX])
    : t('格距 {0}×{1}px', [spec.gutterX, spec.gutterY]);
  const layoutSummary = `${spec.readingDirection === 'rtl' ? t('右→左') : t('左→右')} · ${spec.defaultBubbleWritingMode === 'vertical' ? t('竖排') : t('横排')} · ${marginSummary} · ${gutterSummary}`;
  // 展开态只保留标题，折叠态才展示摘要，避免标题行重复信息
  const detailsSummary = detailsOpen
    ? t('原稿版式细节')
    : `${t('原稿版式细节')} · ${layoutSummary} · ${isWhiteBackground ? t('白底') : t('黑底')}`;

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'Enter') return;
    const tag = (event.target as HTMLElement).tagName;
    if (tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
    event.preventDefault();
    submit();
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'create' ? t('新建漫画作品') : t('作品规格设置')}
      className="fixed inset-0 z-[1650] flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900"
        onClick={e => e.stopPropagation()}
      >
        {/* 弹窗顶栏 */}
        <div className="flex flex-none items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
          <div className="flex items-center gap-2.5">
            {mode === 'create' ? (
              <BookOpen className="h-4.5 w-4.5 text-indigo-500" aria-hidden="true" />
            ) : (
              <SlidersHorizontal className="h-4.5 w-4.5 text-indigo-500" aria-hidden="true" />
            )}
            <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              {mode === 'create' ? t('新建漫画作品') : t('作品规格设置')}
            </h2>
          </div>
          <CloseButton size="sm" label="关闭" onClick={onClose} />
        </div>

        {/* 主体（可滚动） */}
        <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-4 py-3 text-xs">
          <label className="block space-y-1">
            <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('作品名称')}</span>
            <input
              type="text"
              autoFocus={mode === 'create'}
              aria-label={t('作品名称')}
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder={t('例如：第 1 话 雨中重逢')}
              className={SETTINGS_INPUT_CLASS}
            />
          </label>

          <div className="space-y-1.5">
            <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('纸张画幅')}</span>
            <div className="grid grid-cols-2 gap-2">
              {COMIC_PAPER_PRESETS.map(preset => {
                const selected = spec.paperPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => selectPreset(preset)}
                    className={`rounded-xl border px-3 py-2 text-left transition ${selected ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-gray-600'}`}
                  >
                    <span className="block text-xs font-semibold">{preset.label}</span>
                    <span className="mt-0.5 block font-mono text-micro tabular-nums text-gray-400">
                      {preset.width}×{preset.height}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                aria-label={t('自定义画幅宽度')}
                value={spec.width}
                onChange={e => handleCustomDimension(e.target.value, 'width')}
                className={`${SETTINGS_INPUT_CLASS} min-w-0 font-mono tabular-nums`}
              />
              <span className="flex-none text-gray-400" aria-hidden="true">×</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                aria-label={t('自定义画幅高度')}
                value={spec.height}
                onChange={e => handleCustomDimension(e.target.value, 'height')}
                className={`${SETTINGS_INPUT_CLASS} min-w-0 font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 space-y-1">
              <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('创作模式')}</span>
              <SegmentedControl<ComicCreationMode>
                mode="buttons"
                size="sm"
                ariaLabel={t('创作模式')}
                value={spec.creationMode}
                onChange={value => updateSpec({ creationMode: value })}
                className="w-full [&>button]:min-w-0 [&>button]:flex-1"
                options={[
                  { value: 'manual', label: t('逐格') },
                  { value: 'ai-page', label: t('AI 整页') },
                ]}
              />
            </div>
            <div className="min-w-0 space-y-1">
              <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('色彩模式')}</span>
              <SegmentedControl<ComicColorMode>
                mode="buttons"
                size="sm"
                ariaLabel={t('色彩模式')}
                value={spec.colorMode}
                onChange={value => updateSpec({ colorMode: value })}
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
          </div>

          {mode === 'create' && chains && chains.length > 0 && (
            <div className="space-y-1">
              <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('初始画风')}</span>
              <StyleChainPickerField
                selectedChain={selectedChain}
                chains={chains}
                zIndex={1700}
                onSelect={handleSelectChain}
                onClear={clearChain}
              />
            </div>
          )}

          {mode === 'create' && (
            <p className="text-micro text-gray-500 dark:text-gray-400">{layoutSummary}</p>
          )}

          {mode === 'edit' && (
          <SettingsDisclosure
            summary={detailsSummary}
            open={detailsOpen}
            onToggle={setDetailsOpen}
            className="border-t border-gray-200/80 pt-2 dark:border-gray-800"
            summaryClassName="text-xs"
          >
            <div className="mt-3 space-y-3.5">
              {/* 页边距与格间距（2 列并排紧凑布局） */}
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-baseline gap-1">
                      <span className="font-semibold text-gray-700 dark:text-gray-200">{t('页边距')}</span>
                      {spec.marginLinked && (
                        <span className="font-mono text-micro tabular-nums text-gray-400">{marginXPct}%</span>
                      )}
                    </div>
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
                      <label className="flex items-center gap-1.5">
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
                        <span className="w-10 flex-none text-right font-mono text-micro tabular-nums text-gray-400">{marginXPct}%</span>
                      </label>
                      <label className="flex items-center gap-1.5">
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
                        <span className="w-10 flex-none text-right font-mono text-micro tabular-nums text-gray-400">{marginYPct}%</span>
                      </label>
                    </div>
                  )}
                </div>

                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-baseline gap-1">
                      <span className="font-semibold text-gray-700 dark:text-gray-200">{t('格间距')}</span>
                      {spec.gutterLinked && (
                        <span className="font-mono text-micro tabular-nums text-gray-400">{spec.gutterX}px</span>
                      )}
                    </div>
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
                      <label className="flex items-center gap-1.5">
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
                        <span className="w-10 flex-none text-right font-mono text-micro tabular-nums text-gray-400">{spec.gutterY}px</span>
                      </label>
                      <label className="flex items-center gap-1.5">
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
                        <span className="w-10 flex-none text-right font-mono text-micro tabular-nums text-gray-400">{spec.gutterX}px</span>
                      </label>
                    </div>
                  )}
                </div>
              </div>

              {/* 阅读方向 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-gray-700 dark:text-gray-200">{t('阅读方向')}</span>
                  {mode === 'edit' && (
                    <button
                      type="button"
                      aria-pressed={reorderNow}
                      onClick={() => setReorderNow(cur => !cur)}
                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-micro font-medium transition-colors ${reorderNow ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-300' : 'text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/10 dark:hover:text-gray-200'}`}
                    >
                      <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                      <span>{t('重排格号')}</span>
                    </button>
                  )}
                </div>
                <SegmentedControl<ComicReadingDirection>
                  mode="buttons"
                  size="sm"
                  ariaLabel={t('阅读方向')}
                  value={spec.readingDirection}
                  onChange={handleReadingDirectionChange}
                  className="w-full [&>button]:min-w-0 [&>button]:flex-1"
                  options={[
                    { value: 'rtl', label: t('右 → 左（日漫）') },
                    { value: 'ltr', label: t('左 → 右（条漫）') },
                  ]}
                />
              </div>

              {/* 默认框线与页面底色 */}
              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="flex items-center justify-between text-micro font-medium text-gray-600 dark:text-gray-300">
                    <span>{t('默认框线')}</span>
                    <span className="font-mono tabular-nums text-gray-400">{spec.borderWidth}px</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="range"
                      aria-label={t('默认框线粗细')}
                      min={0}
                      max={6}
                      step={0.5}
                      value={spec.borderWidth}
                      onChange={e => updateSpec({ borderWidth: Number(e.target.value) })}
                      className="min-w-0 flex-1 accent-indigo-600"
                    />
                    <input
                      type="color"
                      aria-label={t('默认框线颜色')}
                      value={spec.borderColor}
                      onChange={e => updateSpec({ borderColor: e.target.value })}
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
                    value={isWhiteBackground ? '#ffffff' : '#0f172a'}
                    onChange={bg => updateSpec({ backgroundColor: bg })}
                    className="w-full [&>button]:min-w-0 [&>button]:flex-1"
                    options={[
                      { value: '#ffffff', label: t('白底') },
                      { value: '#0f172a', label: t('黑底') },
                    ]}
                  />
                </div>
              </div>

              {/* 默认气泡文字 */}
              <div className="space-y-1">
                <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('默认气泡文字')}</span>
                <SegmentedControl<'vertical' | 'horizontal'>
                  mode="buttons"
                  size="sm"
                  ariaLabel={t('默认气泡文字')}
                  value={spec.defaultBubbleWritingMode}
                  onChange={value => updateSpec({ defaultBubbleWritingMode: value })}
                  className="w-full [&>button]:min-w-0 [&>button]:flex-1"
                  options={[
                    { value: 'vertical', label: t('竖排') },
                    { value: 'horizontal', label: t('横排') },
                  ]}
                />
              </div>

              {/* 对白与气泡策略 */}
              <label className="block">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('对白与气泡策略')}</span>
                <SettingsSelect
                  containerClassName="w-full"
                  aria-label={t('对白与气泡策略')}
                  value={spec.dialogueMode}
                  onChange={e => updateSpec({ dialogueMode: e.target.value as ComicDialogueMode })}
                >
                  <option value="clean-vector">{t('无气泡纯画面 + 画布矢量气泡')}</option>
                  <option value="empty-bubble">{t('空白气泡直出 + 后期嵌字')}</option>
                  <option value="ai-text">{t('AI 锚点直出短字 / 拟声词')}</option>
                </SettingsSelect>
              </label>
            </div>
          </SettingsDisclosure>
          )}
        </div>

        {/* 弹窗底栏 */}
        <div className="flex flex-none items-center justify-end gap-2 border-t border-gray-200 px-4 py-3 dark:border-gray-800">
          <ToolbarButton onClick={onClose} className="text-xs">
            {t('取消')}
          </ToolbarButton>
          <ToolbarButton
            tone="primary"
            disabled={mode === 'create' && !title.trim()}
            onClick={submit}
            className="text-xs"
          >
            {mode === 'create' ? t('创建作品') : t('保存规格')}
          </ToolbarButton>
        </div>
      </div>
    </div>
  );
};

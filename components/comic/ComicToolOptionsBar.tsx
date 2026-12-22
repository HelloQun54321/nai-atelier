import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Circle,
  Contrast,
  Layers,
  MoveHorizontal,
  MoveVertical,
  RotateCcw,
  Square,
  Trash2,
  ZoomIn,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import { COMIC_BUBBLE_SHAPES } from '../../services/comic/comicArtwork';
import type { ComicCustomAsset } from '../../services/comic/comicAssets';
import type {
  ComicBubbleShape,
  ComicPageDraft,
  ComicPanel,
  ComicSliceMode,
  ComicStickerKind,
  ComicTool,
} from '../../services/comic/comicTypes';
import { SegmentedControl } from '../DesignSystem';
import { AnchoredToolbarPopover } from '../ToolbarPopover';
import { ComicBubbleShapeIcon } from './ComicBubbleShapeIcon';

export interface ComicToolOptionsBarProps {
  activeTool: ComicTool;
  /** 悬浮位置：'bottom' 为画布底部向上放出，'top' 为画布顶部向下放出。 */
  placement?: 'bottom' | 'top';
  draft: ComicPageDraft;
  drawPanelAsOverlay?: boolean;
  sliceMode?: ComicSliceMode;
  canQuickDividePanel?: boolean;
  activePanel?: ComicPanel;
  brushColor: string;
  brushSize: number;
  brushOpacity: number;
  defaultStickerKind: ComicStickerKind;
  defaultBubbleShape: ComicBubbleShape;
  defaultCustomBubbleAssetId?: string | null;
  customBubbleAssets?: ComicCustomAsset[];
  defaultBubbleWritingMode: 'horizontal' | 'vertical';
  onChangeDrawPanelAsOverlay?: (overlay: boolean) => void;
  onChangeSliceMode?: (mode: ComicSliceMode) => void;
  onQuickDividePanel?: (axis: 'horizontal' | 'vertical', parts: 2 | 3) => void;
  onUpdatePageSettings: (patch: Partial<Pick<ComicPageDraft, 'gutterPx' | 'gutterX' | 'gutterY'>>) => void;
  onChangeBrush: (patch: { color?: string; size?: number; opacity?: number }) => void;
  onClearStrokes: () => void;
  onChangeDefaultStickerKind: (kind: ComicStickerKind) => void;
  onChangeDefaultBubbleStyle: (patch: {
    shape?: ComicBubbleShape;
    customAssetId?: string | null;
    writingMode?: 'horizontal' | 'vertical';
  }) => void;
  onUpdateActivePanelImage?: (patch: { scale?: number; reset?: boolean }) => void;
}

const STICKER_KINDS: Array<{ id: ComicStickerKind; label: string }> = [
  { id: 'speedlines', label: '集中线' },
  { id: 'sweat', label: '汗滴' },
  { id: 'anger', label: '怒筋' },
  { id: 'sparkle', label: '星芒' },
  { id: 'exclamation', label: '!' },
  { id: 'question', label: '?' },
  { id: 'shock', label: '震惊线' },
  { id: 'heart', label: '爱心' },
];

const BRUSH_SWATCHES = ['#111827', '#ffffff', '#ef4444', '#2563eb', '#f59e0b', '#10b981'];

const Divider = () => (
  <span aria-hidden="true" className="mx-1 h-5 w-px flex-none bg-gray-200 dark:bg-gray-700" />
);

/**
 * 画布底部工具选项条（位于底部工具条正上方 8px）：
 * 承接所有随当前工具动态变化的选项，保证顶栏始终静止不动。
 */
export const ComicToolOptionsBar: React.FC<ComicToolOptionsBarProps> = ({
  activeTool,
  placement = 'bottom',
  draft,
  drawPanelAsOverlay = false,
  sliceMode = 'orthogonal',
  canQuickDividePanel = false,
  activePanel,
  brushColor,
  brushSize,
  brushOpacity,
  defaultStickerKind,
  defaultBubbleShape,
  defaultCustomBubbleAssetId = null,
  customBubbleAssets = [],
  defaultBubbleWritingMode,
  onChangeDrawPanelAsOverlay,
  onChangeSliceMode,
  onQuickDividePanel,
  onUpdatePageSettings,
  onChangeBrush,
  onClearStrokes,
  onChangeDefaultStickerKind,
  onChangeDefaultBubbleStyle,
  onUpdateActivePanelImage,
}) => {
  useLanguage();
  const [bubbleShapeMenuOpen, setBubbleShapeMenuOpen] = useState(false);
  const [entered, setEntered] = useState(false);
  const bubbleShapeBtnRef = useRef<HTMLButtonElement>(null);

  const hasOptions =
    activeTool === 'brush'
    || activeTool === 'eraser'
    || activeTool === 'bubble'
    || activeTool === 'sticker'
    || activeTool === 'slice'
    || activeTool === 'draw-panel'
    || (activeTool === 'frame-image' && Boolean(activePanel?.image?.url));

  useEffect(() => {
    if (activeTool !== 'bubble') setBubbleShapeMenuOpen(false);
  }, [activeTool]);

  useEffect(() => {
    if (!hasOptions) {
      setEntered(false);
      return;
    }
    setEntered(false);
    const id = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(id);
  }, [hasOptions, activeTool]);

  if (!hasOptions) return null;

  const currentCustomBubble = defaultCustomBubbleAssetId
    ? customBubbleAssets.find(a => a.id === defaultCustomBubbleAssetId)
    : undefined;
  const currentShape = COMIC_BUBBLE_SHAPES.find(s => s.id === defaultBubbleShape) || COMIC_BUBBLE_SHAPES[0];

  return (
    <div
      role="toolbar"
      aria-label={t('工具选项')}
      className={`appearance-panel pointer-events-auto inline-flex h-11 max-w-[min(100%,calc(100vw-24px))] items-center gap-1 overflow-x-auto whitespace-nowrap rounded-2xl border border-gray-200 bg-white/95 px-2 shadow-lg transition-[opacity,transform] duration-[120ms] ease-out motion-reduce:translate-y-0 motion-reduce:transition-none dark:border-gray-800 dark:bg-gray-900/95 ${entered ? 'translate-y-0 opacity-100' : placement === 'top' ? '-translate-y-1 opacity-0' : 'translate-y-1 opacity-0'}`}
    >
      {(activeTool === 'brush' || activeTool === 'eraser') && (
        <>
          <label
            title={t('粗细')}
            className="flex flex-none items-center gap-1.5 px-1 text-gray-500 dark:text-gray-400"
          >
            <Circle className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
            <input
              type="range"
              aria-label={t('粗细')}
              min={2}
              max={64}
              value={brushSize}
              onChange={e => onChangeBrush({ size: Number(e.target.value) })}
              className="w-24 accent-indigo-600"
            />
            <span className="w-7 flex-none text-right text-micro tabular-nums">{brushSize}</span>
          </label>
          {activeTool === 'brush' && (
            <>
              <Divider />
              <label
                title={t('透明度')}
                className="flex flex-none items-center gap-1.5 px-1 text-gray-500 dark:text-gray-400"
              >
                <Contrast className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                <input
                  type="range"
                  aria-label={t('透明度')}
                  min={10}
                  max={100}
                  value={Math.round(brushOpacity * 100)}
                  onChange={e => onChangeBrush({ opacity: Number(e.target.value) / 100 })}
                  className="w-24 accent-indigo-600"
                />
                <span className="w-7 flex-none text-right text-micro tabular-nums">{Math.round(brushOpacity * 100)}%</span>
              </label>
              <Divider />
              <div className="flex flex-none items-center gap-1.5 px-1">
                {BRUSH_SWATCHES.map(color => (
                  <button
                    key={color}
                    type="button"
                    aria-label={color}
                    aria-pressed={brushColor === color}
                    onClick={() => onChangeBrush({ color })}
                    style={{ backgroundColor: color }}
                    className={`h-4 w-4 rounded-full border transition ${brushColor === color ? 'border-indigo-500 ring-2 ring-indigo-300 dark:ring-indigo-700' : 'border-gray-300 dark:border-gray-600'}`}
                  />
                ))}
              </div>
            </>
          )}
          {draft.strokes.length > 0 && (
            <>
              <Divider />
              <button
                type="button"
                aria-label={t('清手绘层')}
                title={t('清手绘层')}
                onClick={onClearStrokes}
                className="inline-flex h-8 w-8 flex-none items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-gray-400 dark:hover:bg-red-950/35 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}
        </>
      )}

      {activeTool === 'bubble' && (
        <>
          <button
            ref={bubbleShapeBtnRef}
            type="button"
            aria-label={t('气泡框形')}
            title={currentCustomBubble ? currentCustomBubble.name : t(currentShape.label)}
            aria-expanded={bubbleShapeMenuOpen}
            aria-haspopup="listbox"
            onClick={() => setBubbleShapeMenuOpen(v => !v)}
            className="inline-flex h-8 flex-none items-center gap-1.5 rounded-lg bg-indigo-50 px-2 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 transition-colors hover:bg-indigo-100/70 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60"
          >
            {currentCustomBubble ? (
              <img src={currentCustomBubble.url} alt="" className="h-4 w-5 flex-none object-contain" />
            ) : (
              <ComicBubbleShapeIcon shape={currentShape.id} className="h-4 w-5 flex-none" />
            )}
            <span className="hidden max-w-20 truncate whitespace-nowrap sm:inline">
              {currentCustomBubble ? currentCustomBubble.name : t(currentShape.label)}
            </span>
            <ChevronDown className="h-3.5 w-3.5 flex-none opacity-75" aria-hidden="true" />
          </button>
          {bubbleShapeMenuOpen && (
            <AnchoredToolbarPopover
              anchorRef={bubbleShapeBtnRef}
              title={t('选择默认气泡框形')}
              width={288}
              above={placement !== 'top'}
              compact
              allowMobile
              onClose={() => setBubbleShapeMenuOpen(false)}
            >
              <div role="listbox" aria-label={t('选择默认气泡框形')} className="space-y-2 p-0.5">
                <div className="grid grid-cols-4 gap-1">
                  {COMIC_BUBBLE_SHAPES.map(shape => {
                    const selected = !defaultCustomBubbleAssetId && defaultBubbleShape === shape.id;
                    return (
                      <button
                        key={shape.id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => {
                          onChangeDefaultBubbleStyle({ shape: shape.id, customAssetId: null });
                          setBubbleShapeMenuOpen(false);
                        }}
                        className={`flex flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-micro font-medium transition-colors ${selected ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'}`}
                      >
                        <ComicBubbleShapeIcon shape={shape.id} className="h-5 w-7" />
                        <span className="w-full truncate text-center">{t(shape.label)}</span>
                      </button>
                    );
                  })}
                </div>
                {customBubbleAssets.length > 0 && (
                  <div className="border-t border-gray-200/80 pt-1.5 dark:border-gray-800">
                    <div className="mb-1 px-1 text-micro font-semibold text-gray-400">{t('自定义气泡')}</div>
                    <div className="grid max-h-36 grid-cols-4 gap-1 overflow-y-auto">
                      {customBubbleAssets.map(asset => {
                        const selected = defaultCustomBubbleAssetId === asset.id;
                        return (
                          <button
                            key={asset.id}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              onChangeDefaultBubbleStyle({ customAssetId: asset.id });
                              setBubbleShapeMenuOpen(false);
                            }}
                            className={`flex flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-micro font-medium transition-colors ${selected ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'}`}
                          >
                            <img src={asset.url} alt={asset.name} className="h-5 w-7 object-contain" />
                            <span className="w-full truncate text-center">{asset.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </AnchoredToolbarPopover>
          )}
          <Divider />
          <SegmentedControl
            mode="buttons"
            size="sm"
            ariaLabel={t('气泡文字方向')}
            value={defaultBubbleWritingMode}
            onChange={mode => onChangeDefaultBubbleStyle({ writingMode: mode })}
            options={[
              {
                value: 'horizontal',
                label: <MoveHorizontal className="h-3.5 w-3.5" aria-hidden="true" />,
                title: t('默认横排'),
              },
              {
                value: 'vertical',
                label: <MoveVertical className="h-3.5 w-3.5" aria-hidden="true" />,
                title: t('默认竖排'),
              },
            ]}
          />
        </>
      )}

      {activeTool === 'sticker' && (
        <SegmentedControl
          mode="buttons"
          size="sm"
          ariaLabel={t('贴纸样式')}
          value={defaultStickerKind}
          onChange={onChangeDefaultStickerKind}
          options={STICKER_KINDS.map(item => ({
            value: item.id,
            label: item.label,
            title: t(item.label),
          }))}
        />
      )}

      {activeTool === 'slice' && (
        <>
          <SegmentedControl<ComicSliceMode>
            mode="buttons"
            size="sm"
            ariaLabel={t('切格方式')}
            value={sliceMode}
            onChange={mode => onChangeSliceMode?.(mode)}
            options={[
              { value: 'orthogonal', label: t('正交直切'), title: t('自动锁定横/竖直切并磁吸等分线（按住 Alt 临时斜切）') },
              { value: 'diagonal', label: t('自由斜切'), title: t('沿直线斜切分镜（按住 Shift 按 15° 吸附）') },
            ]}
          />
          {onQuickDividePanel && (
            <>
              <Divider />
              <div className="flex flex-none items-center gap-1" role="group" aria-label={t('一键等分')}>
                {([
                  { axis: 'horizontal', parts: 2, label: '横2' },
                  { axis: 'vertical', parts: 2, label: '竖2' },
                  { axis: 'horizontal', parts: 3, label: '横3' },
                ] as const).map(item => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={!canQuickDividePanel}
                    title={t('将当前格等分为 {0}', [item.label])}
                    onClick={() => onQuickDividePanel(item.axis, item.parts)}
                    className="inline-flex h-7 items-center justify-center rounded-lg border border-gray-200/80 bg-white/80 px-2 text-meta font-semibold text-gray-600 transition-colors hover:border-indigo-300 hover:bg-indigo-50/70 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700/80 dark:bg-gray-800/80 dark:text-gray-300 dark:hover:border-indigo-700 dark:hover:text-indigo-200"
                  >
                    {t(item.label)}
                  </button>
                ))}
              </div>
            </>
          )}
          <Divider />
          <label
            title={t('格间距')}
            className="flex flex-none items-center gap-1.5 px-1 text-gray-500 dark:text-gray-400"
          >
            <span className="hidden text-meta font-semibold sm:inline">{t('格间距')}</span>
            <input
              type="range"
              aria-label={t('格间距')}
              min={0}
              max={48}
              value={draft.gutterPx}
              onChange={e => {
                const v = Number(e.target.value);
                onUpdatePageSettings({ gutterPx: v, gutterX: v, gutterY: v });
              }}
              className="w-20 accent-indigo-600"
            />
            <span className="w-6 flex-none text-right text-micro tabular-nums">{draft.gutterPx}</span>
          </label>
        </>
      )}

      {activeTool === 'frame-image' && activePanel?.image?.url && (
        <>
          <label
            title={t('缩放')}
            className="flex flex-none items-center gap-1.5 px-1 text-gray-500 dark:text-gray-400"
          >
            <ZoomIn className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
            <input
              type="range"
              aria-label={t('缩放')}
              min={50}
              max={400}
              value={Math.round((activePanel.image.scale || 1) * 100)}
              onChange={e => onUpdateActivePanelImage?.({ scale: Number(e.target.value) / 100 })}
              className="w-24 accent-indigo-600"
            />
            <span className="min-w-8 flex-none text-right text-micro tabular-nums">{Math.round((activePanel.image.scale || 1) * 100)}%</span>
          </label>
          <Divider />
          <button
            type="button"
            aria-label={t('归位')}
            title={t('归位')}
            onClick={() => onUpdateActivePanelImage?.({ reset: true })}
            className="inline-flex h-8 w-8 flex-none items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </>
      )}

      {activeTool === 'draw-panel' && (
        <SegmentedControl
          mode="buttons"
          size="sm"
          ariaLabel={t('绘制模式')}
          value={drawPanelAsOverlay ? 'overlay' : 'normal'}
          onChange={value => onChangeDrawPanelAsOverlay?.(value === 'overlay')}
          options={[
            {
              value: 'normal',
              label: (
                <span className="inline-flex items-center gap-1">
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('普通画格')}</span>
                </span>
              ),
              title: t('普通画格'),
            },
            {
              value: 'overlay',
              label: (
                <span className="inline-flex items-center gap-1">
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('叠加画框')}</span>
                </span>
              ),
              title: t('叠加画框 (Shift+R)'),
            },
          ]}
        />
      )}
    </div>
  );
};

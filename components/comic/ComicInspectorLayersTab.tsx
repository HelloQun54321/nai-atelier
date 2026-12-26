import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  BookOpen,
  Brush,
  ChevronRight,
  Copy,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  MessageCircle,
  Pipette,
  RotateCcw,
  Trash2,
  Type,
} from 'lucide-react';
import { t } from '../../services/i18n';
import {
  SETTINGS_TEXTAREA_CLASS,
  SettingsDisclosure,
  SettingsSelect,
} from '../SettingsUI';
import { EmptyState, SegmentedControl, ToolbarButton } from '../DesignSystem';
import {
  COMIC_CUSTOM_ASSET_ACCEPT,
  compressBubbleImageToDataUrl,
} from '../../services/comic/comicAssets';
import { COMIC_BUBBLE_SHAPES, COMIC_FONT_PRESETS } from '../../services/comic/comicArtwork';
import { syncComicLayerStack } from '../../services/comic/comicLayers';
import { getPendingAiBubbleConversions, resolveBubbleConvertedAnchor } from '../../services/comic/comicBubbleMode';
import type { ComicFontCatalogState } from '../../services/comic/comicFonts';
import type { ComicInpaintModelStatus } from '../../services/comicInpaintService';
import type {
  ComicBubbleItem,
  ComicDialogueMode,
  ComicFontFamily,
  ComicPageDraft,
  ComicSelection,
  ComicTextItem,
  ComicTool,
} from '../../services/comic/comicTypes';
import { ComicBubbleShapeIcon } from './ComicBubbleShapeIcon';
import {
  COMIC_ACTIVE_CONTROL_CLASS,
  COMIC_CONTROL_PROPS,
  COMIC_FIELD_LABEL_CLASS,
  COMIC_SWATCH_SURFACE_CLASS,
  ComicInspectorSection,
  ComicMiniIconButton,
  CORE_BUBBLE_SHAPE_IDS,
} from './ComicInspectorShared';
import { ComicInspectorFontLibrary } from './ComicInspectorFontLibrary';

interface ComicInspectorLayersTabProps {
  draft: ComicPageDraft;
  dialogueMode?: ComicDialogueMode;
  selection: ComicSelection;
  activeTool: ComicTool;
  brushColor: string;
  brushSize: number;
  onBrushColorChange: (color: string) => void;
  onBrushSizeChange: (size: number) => void;
  onSelectTool: (tool: ComicTool) => void;
  onClearBrushStrokes: () => void;
  autoAddTextAfterClean?: boolean;
  onAutoAddTextAfterCleanChange?: (enabled: boolean) => void;
  cleaningInProgress?: boolean;
  lamaStatus?: ComicInpaintModelStatus | null;
  onStartLamaDownload?: () => void;
  onPauseLamaDownload?: () => void;
  onDeleteLamaModel?: () => void;
  hasPageImage?: boolean;
  fontCatalog: ComicFontCatalogState;
  defaultFontId?: string | null;
  downloadingFontId: string | null;
  onSelect: (selection: ComicSelection) => void;
  onUpdateBubble: (id: string, updater: (item: ComicBubbleItem) => ComicBubbleItem, commit?: boolean) => void;
  onDuplicateBubble?: (id: string) => void;
  onDeleteBubble: (id: string) => void;
  onUpdateText: (id: string, updater: (item: ComicTextItem) => ComicTextItem, commit?: boolean) => void;
  onDuplicateText?: (textId: string) => void;
  onDeleteText: (id: string) => void;
  onMoveOverlayLayer?: (kind: 'bubble' | 'text' | 'sticker' | 'image', id: string, direction: 'up' | 'down') => void;
  /** AI 出气泡模式下把被忽略的手工气泡转为气泡定位点。 */
  onConvertBubbleToAnchor?: (id: string) => void;
  onConvertAllBubblesToAnchors?: () => void;
  onDownloadFont: (id: string) => void;
  onUploadCustomFont: (fileOrFiles: File | File[]) => void;
  onRenameCustomFont?: (id: string, name: string) => void;
  onSetDefaultFont?: (fontId: string | null) => void;
  onDeleteFont: (id: string) => void;
}

const OUTLINE_ROW_CLASS = 'group flex h-9 items-center gap-2 rounded-lg border border-transparent px-2 transition-colors';
const MASK_SWATCHES = ['#ffffff', '#0f172a'] as const;
const COMIC_RANGE_CLASS = 'w-full min-w-0 flex-1 cursor-pointer [accent-color:var(--nai-accent)]';
const COMIC_COLOR_INPUT_CLASS = `h-7 w-8 flex-none cursor-pointer rounded-md bg-transparent ${COMIC_SWATCH_SURFACE_CLASS}`;
const COMIC_GHOST_BTN_CLASS = 'inline-flex h-7 flex-none items-center justify-center gap-1 rounded-lg border border-gray-200 bg-white px-2 text-micro font-semibold text-gray-600 transition-colors hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-gray-600 dark:hover:bg-gray-800';
const COMIC_FONT_MANAGE_BTN_CLASS = 'inline-flex h-9 flex-none items-center justify-center gap-1 rounded-xl border border-gray-200 bg-white px-2.5 text-xs font-semibold text-gray-700 transition-colors hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-gray-600 dark:hover:bg-gray-800';
const COMIC_CHIP_ACTIVE_CLASS = COMIC_ACTIVE_CONTROL_CLASS;

const WRITING_MODE_OPTIONS = [
  { value: 'horizontal', label: '横排' },
  { value: 'vertical', label: '竖排' },
] as const;
const TAIL_OPTIONS = [
  { value: 'tail', label: '有尾' },
  { value: 'no-tail', label: '无尾' },
] as const;
const TEXT_WEIGHT_OPTIONS = [
  { value: 'regular', label: '常规' },
  { value: 'bold', label: '加粗' },
] as const;
const BUBBLE_COLOR_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'white', label: '白底' },
  { value: 'black', label: '黑底' },
  { value: 'clear', label: '透明' },
];
const TEXT_COLOR_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'black', label: '黑字白边' },
  { value: 'white', label: '白字黑边' },
  { value: 'red', label: '红字白边' },
];
type ComicEraseMode = 'bubble-clean' | 'lama-erase' | 'brush';
const ERASE_MODE_OPTIONS: ReadonlyArray<{ value: ComicEraseMode; label: string }> = [
  { value: 'bubble-clean', label: '洗气泡' },
  { value: 'lama-erase', label: '智能消' },
  { value: 'brush', label: '纯色涂' },
];

/** 漫画工作台步骤 3：极简涂抹遮字、气泡嵌字、独立文字与页面嵌字列表。 */
export const ComicInspectorLayersTab: React.FC<ComicInspectorLayersTabProps> = ({
  draft,
  dialogueMode,
  selection,
  activeTool,
  brushColor,
  brushSize,
  onBrushColorChange,
  onBrushSizeChange,
  onSelectTool,
  onClearBrushStrokes,
  autoAddTextAfterClean,
  onAutoAddTextAfterCleanChange,
  cleaningInProgress = false,
  lamaStatus = null,
  onStartLamaDownload,
  onPauseLamaDownload,
  onDeleteLamaModel,
  hasPageImage = false,
  fontCatalog,
  defaultFontId = null,
  downloadingFontId,
  onSelect,
  onUpdateBubble,
  onDuplicateBubble,
  onDeleteBubble,
  onUpdateText,
  onDuplicateText,
  onDeleteText,
  onMoveOverlayLayer,
  onConvertBubbleToAnchor,
  onConvertAllBubblesToAnchors,
  onDownloadFont,
  onUploadCustomFont,
  onRenameCustomFont,
  onSetDefaultFont,
  onDeleteFont,
}) => {
  const aiBubbleMode = dialogueMode === 'ai-bubble';
  const [showAllBubbleShapes, setShowAllBubbleShapes] = useState(false);
  const [fontLibraryOpen, setFontLibraryOpen] = useState(false);
  const fontFileInputRef = useRef<HTMLInputElement>(null);
  const customBubbleInputRef = useRef<HTMLInputElement>(null);

  const selectedBubble = !aiBubbleMode && selection?.kind === 'bubble'
    ? draft.bubbles.find(item => item.id === selection.id)
    : undefined;
  const selectedText = selection?.kind === 'text'
    ? draft.texts.find(item => item.id === selection.id)
    : undefined;

  const syncedLayerStack = useMemo(() => syncComicLayerStack(draft).layerStack || [], [draft]);
  // 按真实图层栈 z-order（顶层在上）仅列出气泡 / 文字，不含底图、遮字笔迹、旧贴纸与旧图片
  const overlayEntries = useMemo(() => {
    const entries: Array<{ kind: 'bubble' | 'text'; id: string }> = [];
    for (let index = syncedLayerStack.length - 1; index >= 0; index -= 1) {
      const node = syncedLayerStack[index];
      if (node.kind !== 'bubble' && node.kind !== 'text') continue;
      if (!node.refId) continue;
      entries.push({ kind: node.kind, id: node.refId });
    }
    return entries;
  }, [syncedLayerStack]);
  const pendingAiBubbleCount = useMemo(() => getPendingAiBubbleConversions(draft).length, [draft]);

  const eraseActive = activeTool === 'bubble-clean' || activeTool === 'lama-erase' || activeTool === 'brush' || activeTool === 'eraser' || activeTool === 'eyedropper';
  const eraseMode: ComicEraseMode = activeTool === 'bubble-clean'
    ? 'bubble-clean'
    : activeTool === 'lama-erase'
      ? 'lama-erase'
      : 'brush';
  const normalizedBrushColor = brushColor.toLowerCase();
  const autoAddTextEnabled = autoAddTextAfterClean !== false;
  const lamaPercent = lamaStatus
    ? Math.max(0, Math.min(100, Math.round((lamaStatus.receivedBytes / Math.max(1, lamaStatus.totalBytes || 1)) * 100)))
    : 0;
  const lamaTotalMb = lamaStatus
    ? Math.max(1, Math.round((lamaStatus.totalBytes || 208044816) / 1_000_000))
    : 208;
  const lamaStatusText = !lamaStatus
    ? ''
    : lamaStatus.stage === 'downloading'
      ? t('下载中 {0}%', [lamaPercent])
      : lamaStatus.stage === 'verifying'
        ? t('校验中…')
        : lamaStatus.stage === 'paused'
          ? t('已暂停 {0}%', [lamaPercent])
          : lamaStatus.stage === 'error'
            ? (lamaStatus.error || t('下载失败'))
            : `${lamaTotalMb} MB`;
  const lamaShowProgress = Boolean(
    lamaStatus && (lamaStatus.stage === 'downloading' || lamaStatus.stage === 'paused' || lamaStatus.stage === 'verifying'),
  );
  const lamaPauseAction = lamaStatus?.stage === 'downloading';

  const applyCustomBubbleImage = async (bubbleId: string, file: File) => {
    try {
      const { dataUrl } = await compressBubbleImageToDataUrl(file, 512);
      if (!dataUrl) return;
      onUpdateBubble(bubbleId, item => ({
        ...item,
        customImageUrl: dataUrl,
        customAssetId: undefined,
        hasTail: false,
      }), true);
    } catch {
      // 图片无法解码时保持当前气泡样式不变
    }
  };

  const fontOptionGroups = (
    <>
      {(fontCatalog.fonts.some(f => f.installed) || fontCatalog.customFonts.length > 0) && (
        <optgroup label={t('已安装开源 / 本机漫画字体')}>
          {fontCatalog.fonts.filter(f => f.installed).map(f => (
            <option key={f.id} value={f.id}>{`${f.name} (${f.styleTag})`}</option>
          ))}
          {fontCatalog.customFonts.map(f => (
            <option key={f.id} value={f.id}>{`${f.name} (${t('本机导入')})`}</option>
          ))}
        </optgroup>
      )}
      <optgroup label={t('系统默认字体（回退）')}>
        {COMIC_FONT_PRESETS.map(preset => (
          <option key={preset.id} value={preset.id}>{t(preset.label)}</option>
        ))}
      </optgroup>
    </>
  );

  return (
    <div className="comic-scroll-area min-h-0 flex-1 overflow-y-auto text-xs">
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

      {/* 1. 顶部极简「去字遮字」 */}
      <ComicInspectorSection
        title={t('去字遮字')}
        actions={(
          <button
            type="button"
            aria-label={t('去字遮字')}
            aria-pressed={eraseActive}
            {...COMIC_CONTROL_PROPS}
            data-control-size="compact"
            data-active={eraseActive || undefined}
            onClick={() => onSelectTool(eraseActive ? 'select' : (hasPageImage ? 'bubble-clean' : 'brush'))}
            className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-meta font-semibold transition-colors ${
              eraseActive
                ? COMIC_CHIP_ACTIVE_CLASS
                : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-gray-600 dark:hover:bg-gray-800'
            }`}
          >
            <Brush className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{eraseActive ? t('退出') : t('开启')}</span>
          </button>
        )}
      >
        {eraseActive && (
          <div className="space-y-2">
            <SegmentedControl
              mode="buttons"
              size="sm"
              ariaLabel={t('去字方式')}
              value={eraseMode}
              onChange={onSelectTool}
              options={ERASE_MODE_OPTIONS}
              className="w-full [&>button]:min-w-0 [&>button]:flex-1 [&>button]:min-h-7!"
            />

            {eraseMode === 'bubble-clean' && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoAddTextAfterClean !== false}
                  {...COMIC_CONTROL_PROPS}
                  data-control-size="compact"
                  onClick={() => onAutoAddTextAfterCleanChange?.(!autoAddTextEnabled)}
                  className="flex h-7 w-full items-center justify-between gap-2 rounded-lg text-left text-meta font-medium text-gray-700 transition-colors dark:text-gray-200"
                >
                  <span>{t('洗白后自动加文字')}</span>
                  <span aria-hidden="true" className={`relative h-5 w-9 flex-none rounded-full transition-colors ${autoAddTextEnabled ? 'bg-[var(--nai-accent)]' : 'bg-gray-300 dark:bg-gray-700'}`}>
                    <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${autoAddTextEnabled ? 'translate-x-4' : ''}`} />
                  </span>
                </button>
                {!hasPageImage && (
                  <p className="text-micro text-gray-400 dark:text-gray-500">{t('需先生成或载入整页底图')}</p>
                )}
              </div>
            )}

            {eraseMode === 'lama-erase' && (!lamaStatus || !lamaStatus.available ? (
              <p className="text-micro text-gray-400 dark:text-gray-500">{t('需电脑端或局域网服务启用本地 LaMa 修复')}</p>
            ) : lamaStatus.downloaded ? (
              <div className="space-y-1.5">
                <div className="flex h-7 items-center gap-2">
                  <span className={`flex-none ${COMIC_FIELD_LABEL_CLASS}`}>{t('粗细')}</span>
                  <input
                    type="range"
                    aria-label={t('智能消笔刷粗细')}
                    min={8}
                    max={96}
                    step={2}
                    value={Math.max(8, brushSize)}
                    onChange={e => onBrushSizeChange(Number(e.target.value))}
                    className={COMIC_RANGE_CLASS}
                  />
                  <span className="w-9 flex-none text-right font-mono tabular-nums text-micro text-gray-400">{brushSize}px</span>
                  <ComicMiniIconButton
                    label={t('删除本地 LaMa 模型（释放 208 MB）')}
                    disabled={lamaStatus.busy || cleaningInProgress}
                    onClick={() => onDeleteLamaModel?.()}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </ComicMiniIconButton>
                </div>
                {!hasPageImage && (
                  <p className="text-micro text-gray-400 dark:text-gray-500">{t('需先生成或载入整页底图')}</p>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex h-7 items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-meta font-medium text-gray-700 dark:text-gray-200">{t('LaMa 修复模型')}</span>
                  <span className="min-w-0 max-w-[52%] truncate text-right text-micro tabular-nums text-gray-400 dark:text-gray-500">{lamaStatusText}</span>
                  <button
                    type="button"
                    {...COMIC_CONTROL_PROPS}
                    data-control-size="compact"
                    disabled={
                      lamaStatus.stage === 'verifying'
                      || (!lamaPauseAction && (lamaStatus.busy || cleaningInProgress))
                    }
                    onClick={lamaPauseAction ? () => onPauseLamaDownload?.() : () => onStartLamaDownload?.()}
                    className={`${COMIC_GHOST_BTN_CLASS} disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    {lamaStatus.stage === 'downloading' ? t('暂停') : lamaStatus.stage === 'paused' ? t('继续') : t('下载')}
                  </button>
                </div>
                {lamaShowProgress && (
                  <div
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={lamaPercent}
                    className="h-0.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800"
                  >
                    <div className="h-full rounded-full bg-[var(--nai-accent)] transition-[width] duration-300" style={{ width: `${lamaPercent}%` }} />
                  </div>
                )}
              </div>
            ))}

            {eraseMode === 'brush' && (
              <>
                {/* 第 1 行：白/黑统一色块 + 当前色圆点 + 吸管 + 橡皮 / 清空 */}
            <div className="flex h-7 items-center gap-1">
              {MASK_SWATCHES.map(color => {
                const active = normalizedBrushColor === color;
                return (
                  <button
                    key={color}
                    type="button"
                    aria-label={color === '#ffffff' ? t('纯白') : t('纯黑')}
                    aria-pressed={active}
                    title={color === '#ffffff' ? t('纯白 (#ffffff)') : t('纯黑 (#0f172a)')}
                    {...COMIC_CONTROL_PROPS}
                    data-control-size="compact"
                    data-active={active || undefined}
                    data-swatch="true"
                    onClick={() => {
                      onBrushColorChange(color);
                      if (activeTool === 'eraser') onSelectTool('brush');
                    }}
                    style={{ backgroundColor: color }}
                    className={`h-7 w-7 flex-none rounded-lg border transition ${active ? 'border-[var(--nai-accent)] ring-2 ring-[var(--nai-accent)] ring-offset-1 ring-offset-[var(--nai-panel-solid-surface,#ffffff)] dark:ring-offset-[var(--nai-panel-solid-surface,#0f172a)]' : COMIC_SWATCH_SURFACE_CLASS}`}
                  />
                );
              })}
              <span
                aria-label={t('当前颜色')}
                title={`${t('当前颜色')} ${brushColor}`}
                style={{ backgroundColor: brushColor }}
                className={`mx-0.5 h-4 w-4 flex-none rounded-full ${COMIC_SWATCH_SURFACE_CLASS}`}
              />
              <span aria-hidden="true" className="h-4 w-px flex-none bg-gray-200 dark:bg-gray-700" />
              <button
                type="button"
                aria-label={t('吸管取色')}
                aria-pressed={activeTool === 'eyedropper'}
                title={t('吸管取色（画布上 Alt 点击亦可）')}
                {...COMIC_CONTROL_PROPS}
                data-control-size="compact"
                data-active={activeTool === 'eyedropper' || undefined}
                onClick={() => onSelectTool('eyedropper')}
                className={`${COMIC_GHOST_BTN_CLASS} min-w-0 flex-1 ${activeTool === 'eyedropper' ? COMIC_CHIP_ACTIVE_CLASS : ''}`}
              >
                <Pipette className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="truncate">{t('吸管')}</span>
              </button>
              <button
                type="button"
                aria-label={t('橡皮')}
                aria-pressed={activeTool === 'eraser'}
                {...COMIC_CONTROL_PROPS}
                data-control-size="compact"
                data-active={activeTool === 'eraser' || undefined}
                onClick={() => onSelectTool(activeTool === 'eraser' ? 'brush' : 'eraser')}
                className={`${COMIC_GHOST_BTN_CLASS} min-w-0 flex-1 ${activeTool === 'eraser' ? COMIC_CHIP_ACTIVE_CLASS : ''}`}
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="truncate">{t('橡皮')}</span>
              </button>
              <button
                type="button"
                aria-label={t('清空遮字笔迹')}
                title={t('清空本页遮字笔迹（Ctrl+Z 可撤销）')}
                {...COMIC_CONTROL_PROPS}
                data-control-size="compact"
                onClick={onClearBrushStrokes}
                className={`${COMIC_GHOST_BTN_CLASS} min-w-0 flex-1 hover:border-rose-300 hover:text-rose-600 dark:hover:border-rose-800 dark:hover:text-rose-400`}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="truncate">{t('清空')}</span>
              </button>
            </div>

            {/* 第 2 行：笔刷粗细滑块 + 数值 */}
            <label className="flex h-7 items-center gap-2">
              <span className={`flex-none ${COMIC_FIELD_LABEL_CLASS}`}>{t('粗细')}</span>
              <input
                type="range"
                aria-label={t('笔刷粗细')}
                min={4}
                max={64}
                step={1}
                value={brushSize}
                onChange={e => onBrushSizeChange(Number(e.target.value))}
                className={COMIC_RANGE_CLASS}
              />
              <span className="w-9 flex-none text-right font-mono tabular-nums text-micro text-gray-400">{brushSize}px</span>
            </label>
              </>
            )}
          </div>
        )}
      </ComicInspectorSection>

      {/* 2. 选中气泡属性区 */}
      {selectedBubble && (() => {
        const isCustomBubble = Boolean(selectedBubble.customImageUrl);
        const visibleShapeIds = CORE_BUBBLE_SHAPE_IDS.includes(selectedBubble.shape)
          ? CORE_BUBBLE_SHAPE_IDS
          : [...CORE_BUBBLE_SHAPE_IDS.slice(0, 3), selectedBubble.shape];
        const displayedShapes = showAllBubbleShapes
          ? COMIC_BUBBLE_SHAPES
          : COMIC_BUBBLE_SHAPES.filter(s => visibleShapeIds.includes(s.id));
        const bubbleColorValue = selectedBubble.fillColor === '#ffffff'
          ? 'white'
          : selectedBubble.fillColor === '#111827'
            ? 'black'
            : selectedBubble.fillColor === 'transparent'
              ? 'clear'
              : '';
        return (
          <ComicInspectorSection
            title={t('当前对白气泡')}
            actions={(
              <>
                {onDuplicateBubble && (
                  <ComicMiniIconButton
                    label={t('复制气泡')}
                    onClick={() => onDuplicateBubble(selectedBubble.id)}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </ComicMiniIconButton>
                )}
                <ComicMiniIconButton
                  label={t('删除气泡')}
                  danger
                  onClick={() => onDeleteBubble(selectedBubble.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </ComicMiniIconButton>
              </>
            )}
          >
            <textarea
              rows={2}
              aria-label={t('气泡台词')}
              value={selectedBubble.text}
              onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, text: e.target.value }), false)}
              onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)}
              className={SETTINGS_TEXTAREA_CLASS}
            />

                {/* 12 款内置矢量气泡：固定 4 列，收起 1 行 4 款 / 展开 3 行 12 款 */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-4 gap-1">
                    {displayedShapes.map(shape => {
                      const active = !isCustomBubble && selectedBubble.shape === shape.id;
                      return (
                        <button
                          key={shape.id}
                          type="button"
                          aria-pressed={active}
                          {...COMIC_CONTROL_PROPS}
                          data-control-size="custom"
                          data-active={active || undefined}
                          onClick={() => onUpdateBubble(selectedBubble.id, i => ({
                            ...i,
                            shape: shape.id,
                            customAssetId: undefined,
                            customImageUrl: undefined,
                            hasTail: shape.supportsTail ? i.hasTail : false,
                          }), true)}
                          className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1 text-micro font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[var(--nai-accent)] ${
                            active
                              ? COMIC_CHIP_ACTIVE_CLASS
                              : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-gray-600 dark:hover:bg-gray-800'
                          }`}
                        >
                          <ComicBubbleShapeIcon shape={shape.id} className="h-5 w-8" />
                          <span className="w-full truncate text-center">{t(shape.label)}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    data-control-size="compact"
                    aria-expanded={showAllBubbleShapes}
                    onClick={() => setShowAllBubbleShapes(open => !open)}
                    className="flex h-7 w-full items-center justify-center gap-1 rounded-lg text-micro font-semibold text-[var(--nai-accent)] transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/60"
                  >
                    <ChevronRight
                      className={`h-3.5 w-3.5 flex-none transition-transform ${showAllBubbleShapes ? 'rotate-90' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{showAllBubbleShapes ? t('收起样式') : `${t('更多样式')} (${COMIC_BUBBLE_SHAPES.length})`}</span>
                  </button>


                </div>

                {/* 排向与尾巴分段开关 */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <SegmentedControl
                    mode="buttons"
                    size="sm"
                    ariaLabel={t('气泡排向')}
                    options={WRITING_MODE_OPTIONS}
                    value={selectedBubble.writingMode}
                    onChange={writingMode => onUpdateBubble(selectedBubble.id, i => ({ ...i, writingMode }), true)}
                  />
                  {!isCustomBubble && (
                    <SegmentedControl
                      mode="buttons"
                      size="sm"
                      ariaLabel={t('气泡尾巴')}
                      options={TAIL_OPTIONS}
                      value={selectedBubble.hasTail ? 'tail' : 'no-tail'}
                      onChange={value => onUpdateBubble(selectedBubble.id, i => ({ ...i, hasTail: value === 'tail' }), true)}
                    />
                  )}
                </div>

                {/* 字号单独紧凑一行 */}
                <label className="flex h-7 items-center gap-2">
                  <span className={`flex-none ${COMIC_FIELD_LABEL_CLASS}`}>{t('字号')}</span>
                  <input
                    type="range"
                    aria-label={t('气泡字号')}
                    min={12}
                    max={56}
                    value={selectedBubble.fontSize}
                    onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, fontSize: Number(e.target.value) }), false)}
                    onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                    onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                    className={COMIC_RANGE_CLASS}
                  />
                  <span className="w-9 flex-none text-right font-mono tabular-nums text-micro text-gray-400">{selectedBubble.fontSize}px</span>
                </label>

                {/* 字体下拉 + 管理字体 */}
                <div className="flex h-9 items-center gap-1.5">
                  <span className={`flex-none ${COMIC_FIELD_LABEL_CLASS}`}>{t('字体')}</span>
                  <SettingsSelect
                    aria-label={t('气泡字体')}
                    value={selectedBubble.fontFamily || 'comic-sans'}
                    onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, fontFamily: e.target.value as ComicFontFamily }), true)}
                    containerClassName="min-w-0 flex-1"
                  >
                    {fontOptionGroups}
                  </SettingsSelect>
                  <button
                    type="button"
                    {...COMIC_CONTROL_PROPS}
                    onClick={() => setFontLibraryOpen(true)}
                    aria-label={t('管理字体')} title={t('管理字体')} className={COMIC_FONT_MANAGE_BTN_CLASS}
                  >
                    <Type className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                {/* 快捷配色预设（仅矢量气泡） */}
                {!isCustomBubble && (
                  <SegmentedControl<string>
                    mode="buttons"
                    size="sm"
                    ariaLabel={t('气泡快捷配色')}
                    options={BUBBLE_COLOR_OPTIONS}
                    value={bubbleColorValue}
                    onChange={value => {
                      if (value === 'white') {
                        onUpdateBubble(selectedBubble.id, i => ({ ...i, fillColor: '#ffffff', textColor: '#111827', strokeColor: '#111827', strokeWidth: i.strokeWidth || 3 }), true);
                      } else if (value === 'black') {
                        onUpdateBubble(selectedBubble.id, i => ({ ...i, fillColor: '#111827', textColor: '#ffffff', strokeColor: '#111827', strokeWidth: i.strokeWidth || 3 }), true);
                      } else {
                        onUpdateBubble(selectedBubble.id, i => ({ ...i, fillColor: 'transparent', textColor: '#111827', strokeColor: '#ffffff', strokeWidth: 0 }), true);
                      }
                    }}
                  />
                )}

                <SettingsDisclosure
                  summary={t('更多外观')}
                  className="border-t border-gray-200/70 pt-1 dark:border-gray-800/70"
                  summaryClassName="text-meta"
                >
                  <div className="mt-2 space-y-2">
                    {/* 自定义气泡底图 + 翻转收在同一条 h-7 行内 */}
                    <input
                      ref={customBubbleInputRef}
                      type="file"
                      accept={COMIC_CUSTOM_ASSET_ACCEPT}
                      aria-label={t('自定义气泡图')}
                      className="hidden"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void applyCustomBubbleImage(selectedBubble.id, file);
                      }}
                    />
                    <div className="flex h-7 items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={isCustomBubble ? t('换图') : t('自定义气泡图')}
                        {...COMIC_CONTROL_PROPS}
                        data-control-size="compact"
                        onClick={() => customBubbleInputRef.current?.click()}
                        className={COMIC_GHOST_BTN_CLASS}
                      >
                        <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isCustomBubble ? t('换图') : t('自定义气泡图')}</span>
                      </button>
                      {isCustomBubble && (
                        <>
                          <button
                            type="button"
                            aria-label={t('恢复矢量')}
                            {...COMIC_CONTROL_PROPS}
                            data-control-size="compact"
                            onClick={() => onUpdateBubble(selectedBubble.id, i => ({
                              ...i,
                              customImageUrl: undefined,
                              customAssetId: undefined,
                              flipX: false,
                              flipY: false,
                            }), true)}
                            className={COMIC_GHOST_BTN_CLASS}
                          >
                            <span>{t('恢复矢量')}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={t('水平翻转')}
                            aria-pressed={Boolean(selectedBubble.flipX)}
                            {...COMIC_CONTROL_PROPS}
                            data-control-size="compact"
                            data-active={selectedBubble.flipX || undefined}
                            onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, flipX: !i.flipX }), true)}
                            className={`${COMIC_GHOST_BTN_CLASS} ${selectedBubble.flipX ? COMIC_CHIP_ACTIVE_CLASS : ''}`}
                          >
                            <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t('水平')}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={t('垂直翻转')}
                            aria-pressed={Boolean(selectedBubble.flipY)}
                            {...COMIC_CONTROL_PROPS}
                            data-control-size="compact"
                            data-active={selectedBubble.flipY || undefined}
                            onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, flipY: !i.flipY }), true)}
                            className={`${COMIC_GHOST_BTN_CLASS} ${selectedBubble.flipY ? COMIC_CHIP_ACTIVE_CLASS : ''}`}
                          >
                            <FlipVertical2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t('垂直')}</span>
                          </button>
                        </>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('旋转')} {selectedBubble.rotation}°</span>
                        <input
                          type="range"
                          aria-label={t('气泡旋转角度')}
                          min={isCustomBubble ? -180 : -45}
                          max={isCustomBubble ? 180 : 45}
                          value={selectedBubble.rotation}
                          onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, rotation: Number(e.target.value) }), false)}
                          onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                          onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                          className={`block ${COMIC_RANGE_CLASS}`}
                        />
                      </label>
                      {!isCustomBubble && (
                        <label className="block">
                          <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('边框粗细')} {selectedBubble.strokeWidth}px</span>
                          <input
                            type="range"
                            aria-label={t('气泡边框粗细')}
                            min={0}
                            max={10}
                            value={selectedBubble.strokeWidth}
                            onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, strokeWidth: Number(e.target.value) }), false)}
                            onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                            onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                            className={`block ${COMIC_RANGE_CLASS}`}
                          />
                        </label>
                      )}
                      {isCustomBubble && (
                        <label className="flex items-center gap-1.5 self-end pb-0.5 text-meta text-gray-600 dark:text-gray-300">
                          <span>{t('字色')}</span>
                          <input
                            type="color"
                            data-swatch="true"
                            aria-label={t('气泡字色')}
                            value={selectedBubble.textColor}
                            onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textColor: e.target.value }), true)}
                            className={COMIC_COLOR_INPUT_CLASS}
                          />
                        </label>
                      )}
                    </div>

                    {isCustomBubble ? (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-3">
                          <label className="block">
                            <span className="mb-0.5 block text-micro text-gray-500">{t('文字水平内边距')} {Math.round((selectedBubble.textInsetX ?? 0.14) * 100)}%</span>
                            <input
                              type="range"
                              min={4}
                              max={40}
                              value={Math.round((selectedBubble.textInsetX ?? 0.14) * 100)}
                              onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textInsetX: Number(e.target.value) / 100 }), false)}
                              onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                              onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                              className={`block ${COMIC_RANGE_CLASS}`}
                            />
                          </label>
                          <label className="block">
                            <span className="mb-0.5 block text-micro text-gray-500">{t('文字垂直内边距')} {Math.round((selectedBubble.textInsetY ?? 0.14) * 100)}%</span>
                            <input
                              type="range"
                              min={4}
                              max={40}
                              value={Math.round((selectedBubble.textInsetY ?? 0.14) * 100)}
                              onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textInsetY: Number(e.target.value) / 100 }), false)}
                              onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                              onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                              className={`block ${COMIC_RANGE_CLASS}`}
                            />
                          </label>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <label className="block">
                            <span className="mb-0.5 block text-micro text-gray-500">{t('文字横向偏移')} {Math.round((selectedBubble.textOffsetX ?? 0) * 100)}%</span>
                            <input
                              type="range"
                              min={-30}
                              max={30}
                              value={Math.round((selectedBubble.textOffsetX ?? 0) * 100)}
                              onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textOffsetX: Number(e.target.value) / 100 }), false)}
                              onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                              onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                              className={`block ${COMIC_RANGE_CLASS}`}
                            />
                          </label>
                          <label className="block">
                            <span className="mb-0.5 block text-micro text-gray-500">{t('文字纵向偏移')} {Math.round((selectedBubble.textOffsetY ?? 0) * 100)}%</span>
                            <input
                              type="range"
                              min={-30}
                              max={30}
                              value={Math.round((selectedBubble.textOffsetY ?? 0) * 100)}
                              onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textOffsetY: Number(e.target.value) / 100 }), false)}
                              onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                              onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)}
                              className={`block ${COMIC_RANGE_CLASS}`}
                            />
                          </label>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-3 text-meta text-gray-600 dark:text-gray-300">
                        <label className="flex items-center gap-1.5">
                          <span>{t('底色')}</span>
                          <input
                            type="color"
                            data-swatch="true"
                            aria-label={t('气泡底色')}
                            value={selectedBubble.fillColor === 'transparent' ? '#ffffff' : selectedBubble.fillColor}
                            onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, fillColor: e.target.value }), true)}
                            className={COMIC_COLOR_INPUT_CLASS}
                          />
                        </label>
                        <label className="flex items-center gap-1.5">
                          <span>{t('字色')}</span>
                          <input
                            type="color"
                            data-swatch="true"
                            aria-label={t('气泡字色')}
                            value={selectedBubble.textColor}
                            onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textColor: e.target.value }), true)}
                            className={COMIC_COLOR_INPUT_CLASS}
                          />
                        </label>
                        <label className="flex items-center gap-1.5">
                          <span>{t('边框')}</span>
                          <input
                            type="color"
                            data-swatch="true"
                            aria-label={t('气泡边框颜色')}
                            value={selectedBubble.strokeColor === 'transparent' ? '#111827' : selectedBubble.strokeColor}
                            onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, strokeColor: e.target.value }), true)}
                            className={COMIC_COLOR_INPUT_CLASS}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </SettingsDisclosure>
          </ComicInspectorSection>
        );
      })()}

      {/* 3. 独立文字编辑 */}
      {selectedText && (() => {
        const textColorValue = selectedText.color === '#111827'
          ? 'black'
          : selectedText.color === '#ffffff'
            ? 'white'
            : selectedText.color === '#dc2626'
              ? 'red'
              : '';
        return (
          <ComicInspectorSection
            title={t('独立文字')}
            actions={(
              <>
                {onDuplicateText && (
                  <ComicMiniIconButton
                    label={t('复制文字')}
                    onClick={() => onDuplicateText(selectedText.id)}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </ComicMiniIconButton>
                )}
                <ComicMiniIconButton
                  label={t('删除文字')}
                  danger
                  onClick={() => onDeleteText(selectedText.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </ComicMiniIconButton>
              </>
            )}
          >
            <textarea
              rows={2}
              aria-label={t('文字内容')}
              value={selectedText.text}
              onChange={e => onUpdateText(selectedText.id, i => ({ ...i, text: e.target.value }), false)}
              onBlur={() => onUpdateText(selectedText.id, i => i, true)}
              className={SETTINGS_TEXTAREA_CLASS}
            />

            {/* 排向与字重分段开关 */}
            <div className="flex flex-wrap items-center gap-1.5">
              <SegmentedControl
                mode="buttons"
                size="sm"
                ariaLabel={t('文字排向')}
                options={WRITING_MODE_OPTIONS}
                value={selectedText.writingMode}
                onChange={writingMode => onUpdateText(selectedText.id, i => ({ ...i, writingMode }), true)}
              />
              <SegmentedControl
                mode="buttons"
                size="sm"
                ariaLabel={t('文字字重')}
                options={TEXT_WEIGHT_OPTIONS}
                value={selectedText.bold ? 'bold' : 'regular'}
                onChange={value => onUpdateText(selectedText.id, i => ({ ...i, bold: value === 'bold' }), true)}
              />
            </div>

            {/* 字号单独紧凑一行 */}
            <label className="flex h-7 items-center gap-2">
              <span className={`flex-none ${COMIC_FIELD_LABEL_CLASS}`}>{t('字号')}</span>
              <input
                type="range"
                aria-label={t('文字字号')}
                min={14}
                max={96}
                value={selectedText.fontSize}
                onChange={e => onUpdateText(selectedText.id, i => ({ ...i, fontSize: Number(e.target.value) }), false)}
                onPointerUp={() => onUpdateText(selectedText.id, i => i, true)}
                onBlur={() => onUpdateText(selectedText.id, i => i, true)}
                className={COMIC_RANGE_CLASS}
              />
              <span className="w-9 flex-none text-right font-mono tabular-nums text-micro text-gray-400">{selectedText.fontSize}px</span>
            </label>

            {/* 字体下拉 + 管理字体 */}
            <div className="flex h-9 items-center gap-1.5">
              <span className={`flex-none ${COMIC_FIELD_LABEL_CLASS}`}>{t('字体')}</span>
              <SettingsSelect
                aria-label={t('文字字体')}
                value={selectedText.fontFamily || 'impact'}
                onChange={e => onUpdateText(selectedText.id, i => ({ ...i, fontFamily: e.target.value as ComicFontFamily }), true)}
                containerClassName="min-w-0 flex-1"
              >
                {fontOptionGroups}
              </SettingsSelect>
              <button
                type="button"
                {...COMIC_CONTROL_PROPS}
                onClick={() => setFontLibraryOpen(true)}
                aria-label={t('管理字体')} title={t('管理字体')} className={COMIC_FONT_MANAGE_BTN_CLASS}
              >
                <Type className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* 等权配色分段：黑字白边 / 白字黑边 / 红字白边 */}
            <SegmentedControl<string>
              mode="buttons"
              size="sm"
              ariaLabel={t('文字配色')}
              options={TEXT_COLOR_OPTIONS}
              value={textColorValue}
              onChange={value => {
                if (value === 'black') {
                  onUpdateText(selectedText.id, i => ({ ...i, color: '#111827', strokeColor: '#ffffff' }), true);
                } else if (value === 'white') {
                  onUpdateText(selectedText.id, i => ({ ...i, color: '#ffffff', strokeColor: '#111827' }), true);
                } else {
                  onUpdateText(selectedText.id, i => ({ ...i, color: '#dc2626', strokeColor: '#ffffff' }), true);
                }
              }}
            />

            <SettingsDisclosure
              summary={t('更多外观')}
              className="border-t border-gray-200/70 pt-1 dark:border-gray-800/70"
              summaryClassName="text-meta"
            >
              <div className="mt-2 space-y-2">
                <label className="flex h-7 items-center gap-2">
                  <span className={`flex-none ${COMIC_FIELD_LABEL_CLASS}`}>{t('旋转')}</span>
                  <input
                    type="range"
                    aria-label={t('文字旋转角度')}
                    min={-90}
                    max={90}
                    value={selectedText.rotation}
                    onChange={e => onUpdateText(selectedText.id, i => ({ ...i, rotation: Number(e.target.value) }), false)}
                    onPointerUp={() => onUpdateText(selectedText.id, i => i, true)}
                    onBlur={() => onUpdateText(selectedText.id, i => i, true)}
                    className={COMIC_RANGE_CLASS}
                  />
                  <span className="w-9 flex-none text-right font-mono tabular-nums text-micro text-gray-400">{selectedText.rotation}°</span>
                </label>
                <div className="flex items-center gap-4 text-meta text-gray-600 dark:text-gray-300">
                  <label className="flex items-center gap-1.5">
                    <span>{t('字色')}</span>
                    <input
                      type="color"
                      data-swatch="true"
                      aria-label={t('文字字色')}
                      value={selectedText.color}
                      onChange={e => onUpdateText(selectedText.id, i => ({ ...i, color: e.target.value }), true)}
                      className={COMIC_COLOR_INPUT_CLASS}
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span>{t('描边')}</span>
                    <input
                      type="color"
                      data-swatch="true"
                      aria-label={t('文字描边色')}
                      value={selectedText.strokeColor || '#ffffff'}
                      onChange={e => onUpdateText(selectedText.id, i => ({ ...i, strokeColor: e.target.value }), true)}
                      className={COMIC_COLOR_INPUT_CLASS}
                    />
                  </label>
                </div>
              </div>
            </SettingsDisclosure>
          </ComicInspectorSection>
        );
      })()}

      {/* 4. 页面嵌字列表（单层滚动，不设内层滚动容器） */}
      <ComicInspectorSection
        collapsible={Boolean(selectedBubble || selectedText)}
        title={t('页面嵌字列表')}
        meta={overlayEntries.length}
        actions={aiBubbleMode && pendingAiBubbleCount > 0 && onConvertAllBubblesToAnchors ? (
          <button
            type="button"
            aria-label={t('全部转为气泡定位')}
            {...COMIC_CONTROL_PROPS}
            data-control-size="compact"
            onClick={onConvertAllBubblesToAnchors}
            className="inline-flex h-6 flex-none items-center gap-1 rounded-md border border-gray-200 bg-white px-1.5 text-micro font-semibold text-gray-600 transition-colors hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-gray-600 dark:hover:bg-gray-800"
          >
            <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
            <span>{t('全部转为气泡定位')}</span>
          </button>
        ) : undefined}
      >
        {overlayEntries.length === 0 ? (
          <EmptyState
            icon={<Type aria-hidden="true" />}
            title={t('本页还没有嵌字')}
            action={(
              <div className="flex flex-wrap justify-center gap-2">
                {!aiBubbleMode && (
                  <ToolbarButton tone="primary" aria-pressed={activeTool === 'bubble'} onClick={() => onSelectTool('bubble')}>
                    <MessageCircle aria-hidden="true" />{t('气泡')}
                  </ToolbarButton>
                )}
                <ToolbarButton aria-pressed={activeTool === 'text'} onClick={() => onSelectTool('text')}>
                  <Type aria-hidden="true" />{t('文字')}
                </ToolbarButton>
                <ToolbarButton aria-label={t('管理字体')} title={t('管理字体')} onClick={() => setFontLibraryOpen(true)}>
                  <BookOpen aria-hidden="true" />
                </ToolbarButton>
              </div>
            )}
          />
        ) : (
          <div className="space-y-0.5">
            {overlayEntries.map((entry, index) => {
              const { kind, id } = entry;
              const isIgnoredAiBubble = aiBubbleMode && kind === 'bubble';
              const active = !isIgnoredAiBubble && selection?.kind === kind && selection.id === id;
              let leading: React.ReactNode = null;
              let label = '';
              let deleteLabel = t('删除');
              let handleDelete: (() => void) | undefined;
              let aiBubbleConverted = false;
              if (kind === 'bubble') {
                const bubble = draft.bubbles.find(item => item.id === id);
                if (!bubble) return null;
                leading = bubble.customImageUrl ? (
                  <img src={bubble.customImageUrl} alt="" className="h-3.5 w-3.5 flex-none object-contain" />
                ) : (
                  <MessageCircle className="h-3.5 w-3.5 flex-none text-amber-500" />
                );
                label = bubble.text || t('空白气泡');
                deleteLabel = t('删除气泡');
                handleDelete = () => onDeleteBubble(bubble.id);
                aiBubbleConverted = isIgnoredAiBubble && Boolean(resolveBubbleConvertedAnchor(draft, bubble));
              } else {
                const item = draft.texts.find(txt => txt.id === id);
                if (!item) return null;
                leading = <Type className="h-3.5 w-3.5 flex-none text-[var(--nai-accent)]" />;
                label = item.text;
                deleteLabel = t('删除文字');
                handleDelete = () => onDeleteText(item.id);
              }
              return (
                <div
                  key={`${kind}:${id}`}
                  data-overlay-kind={kind}
                  data-active={active || undefined}
                  className={`${OUTLINE_ROW_CLASS} ${isIgnoredAiBubble ? 'opacity-70' : active ? COMIC_CHIP_ACTIVE_CLASS : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'}`}
                >
                  <button
                    type="button"
                    disabled={isIgnoredAiBubble}
                    onClick={() => onSelect({ kind, id })}
                    className={`flex min-w-0 flex-1 items-center gap-2 text-left ${isIgnoredAiBubble ? 'cursor-default' : ''}`}
                  >
                    {leading}
                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-gray-800 dark:text-gray-100">
                      {label}
                    </span>
                    {isIgnoredAiBubble && (
                      <span className="flex-none rounded bg-slate-100 px-1 py-px text-micro font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {aiBubbleConverted ? t('已转为气泡定位') : t('AI 出气泡模式忽略')}
                      </span>
                    )}
                  </button>
                  {isIgnoredAiBubble && !aiBubbleConverted && onConvertBubbleToAnchor && (
                    <button
                      type="button"
                      aria-label={t('转为气泡定位')}
                      title={t('转为气泡定位')}
                      {...COMIC_CONTROL_PROPS}
                      data-control-size="compact"
                      onClick={() => onConvertBubbleToAnchor(id)}
                      className="inline-flex h-6 flex-none items-center gap-1 rounded-md border border-gray-200 bg-white px-1.5 text-micro font-semibold text-gray-600 transition-colors hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-gray-600 dark:hover:bg-gray-800"
                    >
                      <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
                      <span>{t('转为气泡定位')}</span>
                    </button>
                  )}
                  {!isIgnoredAiBubble && (
                    <>
                      <ComicMiniIconButton
                        label={t('上移一层')}
                        disabled={index === 0 || !onMoveOverlayLayer}
                        onClick={() => onMoveOverlayLayer?.(kind, id, 'up')}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </ComicMiniIconButton>
                      <ComicMiniIconButton
                        label={t('下移一层')}
                        disabled={index === overlayEntries.length - 1 || !onMoveOverlayLayer}
                        onClick={() => onMoveOverlayLayer?.(kind, id, 'down')}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </ComicMiniIconButton>
                    </>
                  )}
                  <ComicMiniIconButton label={deleteLabel} danger onClick={handleDelete}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </ComicMiniIconButton>
                </div>
              );
            })}
          </div>
        )}
      </ComicInspectorSection>

      {/* 5. 字体库标准模态弹窗 */}
      <ComicInspectorFontLibrary
        open={fontLibraryOpen}
        onClose={() => setFontLibraryOpen(false)}
        fontCatalog={fontCatalog}
        defaultFontId={defaultFontId}
        downloadingFontId={downloadingFontId}
        onTriggerFontUpload={() => fontFileInputRef.current?.click()}
        onDownloadFont={onDownloadFont}
        onRenameCustomFont={onRenameCustomFont}
        onSetDefaultFont={onSetDefaultFont}
        onDeleteFont={onDeleteFont}
        onUpdateBubble={onUpdateBubble}
        onUpdateText={onUpdateText}
      />
    </div>
  );
};

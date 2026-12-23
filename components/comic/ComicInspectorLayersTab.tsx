import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Brush,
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
import {
  COMIC_CUSTOM_ASSET_ACCEPT,
  compressBubbleImageToDataUrl,
} from '../../services/comic/comicAssets';
import { COMIC_BUBBLE_SHAPES, COMIC_FONT_PRESETS } from '../../services/comic/comicArtwork';
import { syncComicLayerStack } from '../../services/comic/comicLayers';
import type { ComicFontCatalogState } from '../../services/comic/comicFonts';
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
  COMIC_FIELD_LABEL_CLASS,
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
  fontCatalog: ComicFontCatalogState;
  defaultFontId?: string | null;
  downloadingFontId: string | null;
  onSelect: (selection: ComicSelection) => void;
  onUpdateBubble: (id: string, updater: (item: ComicBubbleItem) => ComicBubbleItem, commit?: boolean) => void;
  onDuplicateBubble?: (id: string) => void;
  onDeleteBubble: (id: string) => void;
  onUpdateText: (id: string, updater: (item: ComicTextItem) => ComicTextItem, commit?: boolean) => void;
  onDeleteText: (id: string) => void;
  onMoveOverlayLayer?: (kind: 'bubble' | 'text' | 'sticker' | 'image', id: string, direction: 'up' | 'down') => void;
  onDownloadFont: (id: string) => void;
  onUploadCustomFont: (fileOrFiles: File | File[]) => void;
  onRenameCustomFont?: (id: string, name: string) => void;
  onSetDefaultFont?: (fontId: string | null) => void;
  onDeleteFont: (id: string) => void;
}

const SELECTED_ITEM_CLASS = 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60';
const OUTLINE_ROW_CLASS = 'group flex h-9 items-center gap-2 rounded-lg px-2 transition-colors';
const MASK_SWATCHES = ['#ffffff', '#0f172a'] as const;

/** 漫画工作台步骤 3：极简涂抹遮字、气泡嵌字、独立文字与字体库。 */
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
  fontCatalog,
  defaultFontId = null,
  downloadingFontId,
  onSelect,
  onUpdateBubble,
  onDuplicateBubble,
  onDeleteBubble,
  onUpdateText,
  onDeleteText,
  onMoveOverlayLayer,
  onDownloadFont,
  onUploadCustomFont,
  onRenameCustomFont,
  onSetDefaultFont,
  onDeleteFont,
}) => {
  const aiBubbleMode = dialogueMode === 'ai-bubble';
  const [showAllBubbleShapes, setShowAllBubbleShapes] = useState(false);
  const fontFileInputRef = useRef<HTMLInputElement>(null);
  const customBubbleInputRef = useRef<HTMLInputElement>(null);

  const selectedBubble = selection?.kind === 'bubble'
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

  const brushActive = activeTool === 'brush' || activeTool === 'eraser' || activeTool === 'eyedropper';
  const normalizedBrushColor = brushColor.toLowerCase();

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

  return (
    <div className="min-h-0 flex-1 overflow-y-auto text-xs">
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

      {/* 1. 顶部极简「涂抹遮字」 */}
      <ComicInspectorSection
        title={t('涂抹遮字')}
        actions={(
          <button
            type="button"
            aria-label={t('涂抹遮字')}
            aria-pressed={brushActive}
            onClick={() => onSelectTool(brushActive ? 'select' : 'brush')}
            className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-meta font-semibold transition-colors ${
              brushActive
                ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60'
                : 'border border-gray-200 bg-white text-gray-600 hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'
            }`}
          >
            <Brush className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{brushActive ? t('退出') : t('开启')}</span>
          </button>
        )}
      >
        {brushActive && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              {MASK_SWATCHES.map(color => {
                const active = normalizedBrushColor === color;
                return (
                  <button
                    key={color}
                    type="button"
                    aria-label={color === '#ffffff' ? t('纯白') : t('纯黑')}
                    aria-pressed={active}
                    title={color === '#ffffff' ? t('纯白 (#ffffff)') : t('纯黑 (#0f172a)')}
                    onClick={() => {
                      onBrushColorChange(color);
                      if (activeTool === 'eraser') onSelectTool('brush');
                    }}
                    style={{ backgroundColor: color }}
                    className={`h-6 w-6 flex-none rounded-md border transition ${active ? 'border-indigo-500 ring-2 ring-indigo-500/30' : 'border-gray-300 dark:border-gray-600'}`}
                  />
                );
              })}
              <span
                aria-label={t('当前颜色')}
                title={`${t('当前颜色')} ${brushColor}`}
                style={{ backgroundColor: brushColor }}
                className="h-5 w-5 flex-none rounded-full border border-gray-300 shadow-inner dark:border-gray-600"
              />
              <button
                type="button"
                aria-label={t('吸管取色')}
                aria-pressed={activeTool === 'eyedropper'}
                title={t('吸管取色（画布上 Alt 点击亦可）')}
                onClick={() => onSelectTool('eyedropper')}
                className={`ml-auto inline-flex h-7 items-center gap-1 rounded-lg px-2 text-meta font-semibold transition-colors ${
                  activeTool === 'eyedropper'
                    ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60'
                    : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
                }`}
              >
                <Pipette className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('吸管')}</span>
              </button>
            </div>

            <label className="block">
              <span className={`mb-1 flex items-center justify-between ${COMIC_FIELD_LABEL_CLASS}`}>
                <span>{t('粗细')}</span>
                <span className="font-mono tabular-nums text-gray-400">{brushSize}px</span>
              </span>
              <input
                type="range"
                aria-label={t('笔刷粗细')}
                min={4}
                max={64}
                step={1}
                value={brushSize}
                onChange={e => onBrushSizeChange(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </label>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={t('橡皮')}
                aria-pressed={activeTool === 'eraser'}
                onClick={() => onSelectTool(activeTool === 'eraser' ? 'brush' : 'eraser')}
                className={`inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border text-meta font-semibold transition-colors ${
                  activeTool === 'eraser'
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300'
                    : 'border-gray-200 bg-white text-gray-600 hover:border-indigo-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('橡皮')}</span>
              </button>
              <button
                type="button"
                aria-label={t('清空遮字笔迹')}
                title={t('清空本页遮字笔迹（Ctrl+Z 可撤销）')}
                onClick={onClearBrushStrokes}
                className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border border-gray-200 bg-white text-meta font-semibold text-gray-600 transition-colors hover:border-rose-300 hover:text-rose-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-rose-800 dark:hover:text-rose-400"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('清空')}</span>
              </button>
            </div>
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
        return (
          <ComicInspectorSection
            title={t('当前对白气泡')}
            actions={(
              <>
                {!aiBubbleMode && onDuplicateBubble && (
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

            {aiBubbleMode ? (
              <p className="text-meta text-gray-500 dark:text-gray-400">{t('当前为 AI 出气泡模式')}</p>
            ) : (
              <>
            {/* 12 款内置矢量气泡 */}
            <div className="space-y-1.5">
              <div className={`grid gap-1 ${showAllBubbleShapes ? 'grid-cols-3' : 'grid-cols-4'}`}>
                {displayedShapes.map(shape => {
                  const active = !isCustomBubble && selectedBubble.shape === shape.id;
                  return (
                    <button
                      key={shape.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateBubble(selectedBubble.id, i => ({
                        ...i,
                        shape: shape.id,
                        customAssetId: undefined,
                        customImageUrl: undefined,
                        hasTail: shape.supportsTail ? i.hasTail : false,
                      }), true)}
                      className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1 text-micro font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-indigo-500 ${active ? 'border-indigo-200 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'border-gray-200 bg-white text-gray-700 hover:border-indigo-300 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-indigo-700'}`}
                    >
                      <ComicBubbleShapeIcon shape={shape.id} className="h-5 w-8" />
                      <span className="w-full truncate text-center">{t(shape.label)}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                aria-expanded={showAllBubbleShapes}
                onClick={() => setShowAllBubbleShapes(open => !open)}
                className="w-full text-center text-micro font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
              >
                {showAllBubbleShapes ? t('收起样式') : `${t('更多样式')} (${COMIC_BUBBLE_SHAPES.length})`}
              </button>

              {/* 极简自定义气泡底图：本地选图 → 压缩为 512px dataURL 写入当前气泡 */}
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
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-label={isCustomBubble ? t('换图') : t('自定义气泡图')}
                  onClick={() => customBubbleInputRef.current?.click()}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 text-micro font-semibold text-gray-600 transition-colors hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                >
                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isCustomBubble ? t('换图') : t('自定义气泡图')}</span>
                </button>
                {isCustomBubble && (
                  <>
                    <button
                      type="button"
                      aria-label={t('恢复矢量')}
                      onClick={() => onUpdateBubble(selectedBubble.id, i => ({
                        ...i,
                        customImageUrl: undefined,
                        customAssetId: undefined,
                        flipX: false,
                        flipY: false,
                      }), true)}
                      className="inline-flex h-7 items-center rounded-lg px-2 text-micro font-semibold text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                    >
                      {t('恢复矢量')}
                    </button>
                    <button
                      type="button"
                      aria-label={t('水平翻转')}
                      aria-pressed={Boolean(selectedBubble.flipX)}
                      onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, flipX: !i.flipX }), true)}
                      className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-micro font-semibold transition-colors ${selectedBubble.flipX ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-gray-200 bg-white text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'}`}
                    >
                      <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('水平')}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={t('垂直翻转')}
                      aria-pressed={Boolean(selectedBubble.flipY)}
                      onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, flipY: !i.flipY }), true)}
                      className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-micro font-semibold transition-colors ${selectedBubble.flipY ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-gray-200 bg-white text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'}`}
                    >
                      <FlipVertical2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('垂直')}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-appearance="control"
                data-tone="neutral"
                onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, writingMode: i.writingMode === 'vertical' ? 'horizontal' : 'vertical' }), true)}
                className="rounded-lg border border-gray-200 bg-white px-2 py-1 font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200"
              >
                {selectedBubble.writingMode === 'vertical' ? t('改为横排') : t('改为竖排')}
              </button>
              {!isCustomBubble && (
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, hasTail: !i.hasTail }), true)}
                  className="rounded-lg border border-gray-200 bg-white px-2 py-1 font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200"
                >
                  {selectedBubble.hasTail ? t('指向尾巴：开') : t('指向尾巴：关')}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('字号')} {selectedBubble.fontSize}px</span>
                <input type="range" min={12} max={56} value={selectedBubble.fontSize} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, fontSize: Number(e.target.value) }), false)} onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)} onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)} className="w-full accent-indigo-600" />
              </label>
              <div className="block">
                <div className="mb-1 flex items-center justify-between gap-1">
                  <span className={COMIC_FIELD_LABEL_CLASS}>{t('漫画字体')}</span>
                  <button
                    type="button"
                    onClick={() => fontFileInputRef.current?.click()}
                    className="text-micro font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    + {t('导入')}
                  </button>
                </div>
                <SettingsSelect
                  aria-label={t('气泡字体')}
                  value={selectedBubble.fontFamily || 'comic-sans'}
                  onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, fontFamily: e.target.value as ComicFontFamily }), true)}
                  containerClassName="w-full"
                >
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
                </SettingsSelect>
              </div>
            </div>

            {/* 快捷配色预设（仅矢量气泡） */}
            {!isCustomBubble && (
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, fillColor: '#ffffff', textColor: '#111827', strokeColor: '#111827', strokeWidth: i.strokeWidth || 3 }), true)}
                  className={`rounded-lg border px-2 py-1 text-micro font-semibold transition-colors ${selectedBubble.fillColor === '#ffffff' && selectedBubble.textColor === '#111827' ? 'border-indigo-200 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'border-gray-200 bg-white text-gray-700 hover:border-indigo-300 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200'}`}
                >
                  {t('白底黑字')}
                </button>
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, fillColor: '#111827', textColor: '#ffffff', strokeColor: '#111827', strokeWidth: i.strokeWidth || 3 }), true)}
                  className={`rounded-lg border px-2 py-1 text-micro font-semibold transition-colors ${selectedBubble.fillColor === '#111827' ? 'border-indigo-500 bg-gray-900 text-white' : 'border-gray-200 bg-gray-900 text-white opacity-85 hover:opacity-100'}`}
                >
                  {t('黑底白字')}
                </button>
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, fillColor: 'transparent', textColor: '#111827', strokeColor: '#ffffff', strokeWidth: 0 }), true)}
                  className={`rounded-lg border px-2 py-1 text-micro font-semibold transition-colors ${selectedBubble.fillColor === 'transparent' ? 'border-indigo-200 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'border-gray-200 bg-white/70 text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300'}`}
                >
                  {t('透明嵌字')}
                </button>
              </div>
            )}

            <SettingsDisclosure
              summary={t('外观微调')}
              className="border-t border-gray-200/70 pt-1 dark:border-gray-800/70"
              summaryClassName="text-meta"
            >
              <div className="mt-2 space-y-2">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('旋转')} {selectedBubble.rotation}°</span>
                    <input type="range" aria-label={t('气泡旋转角度')} min={isCustomBubble ? -180 : -45} max={isCustomBubble ? 180 : 45} value={selectedBubble.rotation} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, rotation: Number(e.target.value) }), false)} onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)} onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)} className="w-full accent-indigo-600" />
                  </label>
                  {!isCustomBubble && (
                    <label className="block">
                      <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('边框粗细')} {selectedBubble.strokeWidth}px</span>
                      <input type="range" aria-label={t('气泡边框粗细')} min={0} max={10} value={selectedBubble.strokeWidth} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, strokeWidth: Number(e.target.value) }), false)} onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)} onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)} className="w-full accent-indigo-600" />
                    </label>
                  )}
                  {isCustomBubble && (
                    <label className="flex items-center gap-1.5 pt-3 text-meta text-gray-600 dark:text-gray-300">
                      <span>{t('字色')}</span>
                      <input
                        type="color"
                        aria-label={t('气泡字色')}
                        value={selectedBubble.textColor}
                        onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textColor: e.target.value }), true)}
                        className="h-5 w-6 cursor-pointer rounded border border-gray-300 bg-transparent"
                      />
                    </label>
                  )}
                </div>

                {isCustomBubble ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="mb-0.5 block text-micro text-gray-500">{t('文字水平内边距')} {Math.round((selectedBubble.textInsetX ?? 0.14) * 100)}%</span>
                        <input type="range" min={4} max={40} value={Math.round((selectedBubble.textInsetX ?? 0.14) * 100)} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textInsetX: Number(e.target.value) / 100 }), false)} onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)} onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)} className="w-full accent-indigo-600" />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-micro text-gray-500">{t('文字垂直内边距')} {Math.round((selectedBubble.textInsetY ?? 0.14) * 100)}%</span>
                        <input type="range" min={4} max={40} value={Math.round((selectedBubble.textInsetY ?? 0.14) * 100)} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textInsetY: Number(e.target.value) / 100 }), false)} onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)} onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)} className="w-full accent-indigo-600" />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="mb-0.5 block text-micro text-gray-500">{t('文字横向偏移')} {Math.round((selectedBubble.textOffsetX ?? 0) * 100)}%</span>
                        <input type="range" min={-30} max={30} value={Math.round((selectedBubble.textOffsetX ?? 0) * 100)} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textOffsetX: Number(e.target.value) / 100 }), false)} onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)} onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)} className="w-full accent-indigo-600" />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-micro text-gray-500">{t('文字纵向偏移')} {Math.round((selectedBubble.textOffsetY ?? 0) * 100)}%</span>
                        <input type="range" min={-30} max={30} value={Math.round((selectedBubble.textOffsetY ?? 0) * 100)} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textOffsetY: Number(e.target.value) / 100 }), false)} onPointerUp={() => onUpdateBubble(selectedBubble.id, i => i, true)} onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)} className="w-full accent-indigo-600" />
                      </label>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3 text-meta text-gray-600 dark:text-gray-300">
                    <label className="flex items-center gap-1">
                      <span>{t('底色')}</span>
                      <input
                        type="color"
                        aria-label={t('气泡底色')}
                        value={selectedBubble.fillColor === 'transparent' ? '#ffffff' : selectedBubble.fillColor}
                        onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, fillColor: e.target.value }), true)}
                        className="h-5 w-6 cursor-pointer rounded border border-gray-300 bg-transparent"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>{t('字色')}</span>
                      <input
                        type="color"
                        aria-label={t('气泡字色')}
                        value={selectedBubble.textColor}
                        onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textColor: e.target.value }), true)}
                        className="h-5 w-6 cursor-pointer rounded border border-gray-300 bg-transparent"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>{t('边框')}</span>
                      <input
                        type="color"
                        aria-label={t('气泡边框颜色')}
                        value={selectedBubble.strokeColor === 'transparent' ? '#111827' : selectedBubble.strokeColor}
                        onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, strokeColor: e.target.value }), true)}
                        className="h-5 w-6 cursor-pointer rounded border border-gray-300 bg-transparent"
                      />
                    </label>
                  </div>
                )}
              </div>
            </SettingsDisclosure>
              </>
            )}
          </ComicInspectorSection>
        );
      })()}

      {/* 3. 独立文字编辑 */}
      {selectedText && (
        <ComicInspectorSection
          title={t('独立文字')}
          actions={(
            <ComicMiniIconButton
              label={t('删除文字')}
              danger
              onClick={() => onDeleteText(selectedText.id)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </ComicMiniIconButton>
          )}
        >
          <textarea
            rows={2}
            value={selectedText.text}
            onChange={e => onUpdateText(selectedText.id, i => ({ ...i, text: e.target.value }), false)}
            onBlur={() => onUpdateText(selectedText.id, i => i, true)}
            className={SETTINGS_TEXTAREA_CLASS}
          />
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" data-appearance="control" data-tone="neutral" onClick={() => onUpdateText(selectedText.id, i => ({ ...i, writingMode: i.writingMode === 'vertical' ? 'horizontal' : 'vertical' }), true)} className="rounded-lg border border-gray-200 bg-white px-2 py-1 font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200">
              {selectedText.writingMode === 'vertical' ? t('改为横排') : t('改为竖排')}
            </button>
            <button type="button" data-appearance="control" data-tone="neutral" onClick={() => onUpdateText(selectedText.id, i => ({ ...i, bold: !i.bold }), true)} className="rounded-lg border border-gray-200 bg-white px-2 py-1 font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200">
              {selectedText.bold ? t('粗体：开') : t('粗体：关')}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('字号')} {selectedText.fontSize}px</span>
              <input type="range" min={14} max={96} value={selectedText.fontSize} onChange={e => onUpdateText(selectedText.id, i => ({ ...i, fontSize: Number(e.target.value) }), false)} onPointerUp={() => onUpdateText(selectedText.id, i => i, true)} onBlur={() => onUpdateText(selectedText.id, i => i, true)} className="w-full accent-indigo-600" />
            </label>
            <div className="block">
              <div className="mb-1 flex items-center justify-between gap-1">
                <span className={COMIC_FIELD_LABEL_CLASS}>{t('漫画字体')}</span>
                <button
                  type="button"
                  onClick={() => fontFileInputRef.current?.click()}
                  className="text-micro font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  + {t('导入')}
                </button>
              </div>
              <SettingsSelect
                aria-label={t('文字字体')}
                value={selectedText.fontFamily || 'impact'}
                onChange={e => onUpdateText(selectedText.id, i => ({ ...i, fontFamily: e.target.value as ComicFontFamily }), true)}
                containerClassName="w-full"
              >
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
              </SettingsSelect>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              data-appearance="control"
              data-tone="neutral"
              onClick={() => onUpdateText(selectedText.id, i => ({ ...i, color: '#111827', strokeColor: '#ffffff' }), true)}
              className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-micro font-semibold text-gray-800 hover:border-indigo-300 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-100"
            >
              {t('黑字白边')}
            </button>
            <button
              type="button"
              data-appearance="control"
              data-tone="neutral"
              onClick={() => onUpdateText(selectedText.id, i => ({ ...i, color: '#ffffff', strokeColor: '#111827' }), true)}
              className="rounded-lg border border-gray-700 bg-gray-900 px-2 py-1 text-micro font-semibold text-white hover:border-indigo-400"
            >
              {t('白字黑边')}
            </button>
            <button
              type="button"
              data-appearance="control"
              data-tone="neutral"
              onClick={() => onUpdateText(selectedText.id, i => ({ ...i, color: '#dc2626', strokeColor: '#ffffff' }), true)}
              className="rounded-lg border border-red-200 bg-white px-2 py-1 text-micro font-semibold text-red-600 hover:border-red-400 dark:border-red-900/60 dark:bg-gray-900 dark:text-red-400"
            >
              {t('红字白边')}
            </button>
          </div>
          <SettingsDisclosure
            summary={t('外观微调')}
            className="border-t border-gray-200/70 pt-1 dark:border-gray-800/70"
            summaryClassName="text-meta"
          >
            <div className="mt-2 space-y-2">
              <label className="block">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('旋转')} {selectedText.rotation}°</span>
                <input type="range" aria-label={t('文字旋转角度')} min={-90} max={90} value={selectedText.rotation} onChange={e => onUpdateText(selectedText.id, i => ({ ...i, rotation: Number(e.target.value) }), false)} onPointerUp={() => onUpdateText(selectedText.id, i => i, true)} onBlur={() => onUpdateText(selectedText.id, i => i, true)} className="w-full accent-indigo-600" />
              </label>
              <div className="flex items-center gap-4 text-meta text-gray-600 dark:text-gray-300">
                <label className="flex items-center gap-1.5"><span>{t('字色')}</span><input type="color" value={selectedText.color} onChange={e => onUpdateText(selectedText.id, i => ({ ...i, color: e.target.value }), true)} className="h-5 w-7 rounded border" /></label>
                <label className="flex items-center gap-1.5"><span>{t('描边')}</span><input type="color" value={selectedText.strokeColor || '#ffffff'} onChange={e => onUpdateText(selectedText.id, i => ({ ...i, strokeColor: e.target.value }), true)} className="h-5 w-7 rounded border" /></label>
              </div>
            </div>
          </SettingsDisclosure>
        </ComicInspectorSection>
      )}

      {/* 4. 极简页面嵌字与叠图列表（仅气泡与文字） */}
      {overlayEntries.length > 0 && (
        <ComicInspectorSection title={t('页面嵌字与叠图')} meta={overlayEntries.length}>
          <div className="max-h-48 space-y-0.5 overflow-y-auto">
            {overlayEntries.map((entry, index) => {
              const { kind, id } = entry;
              const active = selection?.kind === kind && selection.id === id;
              let leading: React.ReactNode = null;
              let label = '';
              let deleteLabel = t('删除');
              let handleDelete: (() => void) | undefined;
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
              } else {
                const item = draft.texts.find(txt => txt.id === id);
                if (!item) return null;
                leading = <Type className="h-3.5 w-3.5 flex-none text-indigo-500" />;
                label = item.text;
                deleteLabel = t('删除文字');
                handleDelete = () => onDeleteText(item.id);
              }
              return (
                <div
                  key={`${kind}:${id}`}
                  data-overlay-kind={kind}
                  className={`${OUTLINE_ROW_CLASS} ${active ? SELECTED_ITEM_CLASS : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'}`}
                >
                  <button
                    type="button"
                    onClick={() => onSelect({ kind, id })}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    {leading}
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-800 dark:text-gray-100">
                      {label}
                    </span>
                  </button>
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
                  <ComicMiniIconButton label={deleteLabel} danger onClick={handleDelete}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </ComicMiniIconButton>
                </div>
              );
            })}
          </div>
        </ComicInspectorSection>
      )}

      {/* 5. 字体库 */}
      <ComicInspectorFontLibrary
        fontCatalog={fontCatalog}
        defaultFontId={defaultFontId}
        downloadingFontId={downloadingFontId}
        selectedBubble={selectedBubble}
        selectedText={selectedText}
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

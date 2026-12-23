import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  Lock,
  MessageCircle,
  Plus,
  RotateCcw,
  ScanSearch,
  Sparkles,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import { t } from '../../services/i18n';
import { InlineSpinner } from '../DesignSystem';
import {
  SETTINGS_TEXTAREA_CLASS,
  SettingsDisclosure,
  SettingsSelect,
} from '../SettingsUI';
import {
  COMIC_CUSTOM_ASSET_ACCEPT,
  computeNormalizedAssetBox,
  type ComicCustomAsset,
  type ComicCustomAssetKind,
} from '../../services/comic/comicAssets';
import { COMIC_BUBBLE_SHAPES, COMIC_FONT_PRESETS } from '../../services/comic/comicArtwork';
import {
  COMIC_BLEND_MODES,
  findLayerNodeForSelection,
  syncComicLayerStack,
} from '../../services/comic/comicLayers';
import type { ComicFontCatalogState } from '../../services/comic/comicFonts';
import type { ComicBubbleCandidate } from '../../services/comic/comicBubbleDetector';
import type {
  ComicBlendMode,
  ComicBubbleItem,
  ComicFontFamily,
  ComicImageLayerItem,
  ComicLayerNode,
  ComicPageDraft,
  ComicSelection,
  ComicStickerItem,
  ComicTextItem,
} from '../../services/comic/comicTypes';
import { ComicBubbleShapeIcon } from './ComicBubbleShapeIcon';
import {
  COMIC_FIELD_LABEL_CLASS,
  ComicInspectorSection,
  ComicMiniIconButton,
  ComicStickerIcon,
  CORE_BUBBLE_SHAPE_IDS,
  STICKER_KINDS,
} from './ComicInspectorShared';
import { ComicInspectorAssetLibrary, type ComicCustomAssetMetadataPatch } from './ComicInspectorAssetLibrary';
import { ComicInspectorFontLibrary } from './ComicInspectorFontLibrary';
import { ComicBubbleCandidatePanel } from './ComicBubbleCandidatePanel';

interface ComicInspectorLayersTabProps {
  draft: ComicPageDraft;
  selection: ComicSelection;
  overlayCount: number;
  customAssets: ComicCustomAsset[];
  fontCatalog: ComicFontCatalogState;
  defaultFontId?: string | null;
  downloadingFontId: string | null;
  bubbleCandidates?: ComicBubbleCandidate[] | null;
  detectingBubbles?: boolean;
  onAutoDetectWhiteBubbles?: () => void;
  onToggleBubbleCandidate?: (id: string) => void;
  onEditBubbleCandidateText?: (id: string, text: string) => void;
  onBulkSelectBubbleCandidates?: (mode: 'all' | 'with-text' | 'none') => void;
  onConfirmBubbleCandidates?: () => void;
  onCancelBubbleCandidates?: () => void;
  onSelect: (selection: ComicSelection) => void;
  onUpdateDraft: (updater: (current: ComicPageDraft) => ComicPageDraft, commit?: boolean) => void;
  onUpdateBubble: (id: string, updater: (item: ComicBubbleItem) => ComicBubbleItem, commit?: boolean) => void;
  onDeleteBubble: (id: string) => void;
  onUpdateText: (id: string, updater: (item: ComicTextItem) => ComicTextItem, commit?: boolean) => void;
  onDeleteText: (id: string) => void;
  onUpdateSticker: (id: string, updater: (item: ComicStickerItem) => ComicStickerItem, commit?: boolean) => void;
  onDeleteSticker: (id: string) => void;
  onQuickAddBubble?: () => void;
  onQuickAddText?: () => void;
  onQuickAddSticker?: () => void;
  onUpdateImageLayer: (id: string, updater: (item: ComicImageLayerItem) => ComicImageLayerItem, commit?: boolean) => void;
  onDeleteImageLayer: (id: string) => void;
  onMoveOverlayLayer?: (kind: 'bubble' | 'text' | 'sticker' | 'image', id: string, direction: 'up' | 'down') => void;
  onUploadCustomAssets?: (files: File[], kind: ComicCustomAssetKind, options?: { insertToCanvas?: boolean; applyToSelectedBubble?: boolean }) => void;
  onInsertCustomAsset?: (asset: ComicCustomAsset, targetBubbleId?: string) => void;
  onRenameCustomAsset?: (id: string, name: string) => void;
  onUpdateCustomAsset?: (id: string, patch: ComicCustomAssetMetadataPatch) => void;
  onDeleteCustomAsset?: (id: string) => void;
  onApplyTemporaryBubbleImage?: (bubbleId: string, file: File) => void;
  onImportImageFiles?: (files: File[], options?: { saveToLibrary?: boolean }) => void;
  onSaveImageLayerToLibrary?: (imageLayer: ComicImageLayerItem) => void;
  onDownloadFont: (id: string) => void;
  onUploadCustomFont: (fileOrFiles: File | File[]) => void;
  onRenameCustomFont?: (id: string, name: string) => void;
  onSetDefaultFont?: (fontId: string | null) => void;
  onDeleteFont: (id: string) => void;
}

const SELECTED_ITEM_CLASS = 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60';
const QUICK_TILE_CLASS = 'group flex h-14 flex-col items-center justify-center gap-1 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600 transition-colors hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-800 dark:text-gray-300 dark:hover:border-indigo-700 dark:hover:text-indigo-300';
const OUTLINE_ROW_CLASS = 'group flex h-9 items-center gap-2 rounded-lg px-2 transition-colors';

/** 漫画工作台步骤 3：气泡嵌字、效果文字、贴纸、透明底图片图层、素材库与字体库。 */
export const ComicInspectorLayersTab: React.FC<ComicInspectorLayersTabProps> = ({
  draft,
  selection,
  overlayCount,
  customAssets,
  fontCatalog,
  defaultFontId = null,
  downloadingFontId,
  bubbleCandidates,
  detectingBubbles = false,
  onAutoDetectWhiteBubbles,
  onToggleBubbleCandidate,
  onEditBubbleCandidateText,
  onBulkSelectBubbleCandidates,
  onConfirmBubbleCandidates,
  onCancelBubbleCandidates,
  onSelect,
  onUpdateDraft,
  onUpdateBubble,
  onDeleteBubble,
  onUpdateText,
  onDeleteText,
  onUpdateSticker,
  onDeleteSticker,
  onQuickAddBubble,
  onQuickAddText,
  onQuickAddSticker,
  onUpdateImageLayer,
  onDeleteImageLayer,
  onMoveOverlayLayer,
  onUploadCustomAssets,
  onInsertCustomAsset,
  onRenameCustomAsset,
  onUpdateCustomAsset,
  onDeleteCustomAsset,
  onApplyTemporaryBubbleImage,
  onImportImageFiles,
  onSaveImageLayerToLibrary,
  onDownloadFont,
  onUploadCustomFont,
  onRenameCustomFont,
  onSetDefaultFont,
  onDeleteFont,
}) => {
  const [showAllBubbleShapes, setShowAllBubbleShapes] = useState(false);
  const fontFileInputRef = useRef<HTMLInputElement>(null);
  const quickImageInputRef = useRef<HTMLInputElement>(null);
  const bubbleAssetInputRef = useRef<HTMLInputElement>(null);
  const tempBubbleInputRef = useRef<HTMLInputElement>(null);

  const selectedBubble = selection?.kind === 'bubble'
    ? draft.bubbles.find(item => item.id === selection.id)
    : undefined;
  const selectedText = selection?.kind === 'text'
    ? draft.texts.find(item => item.id === selection.id)
    : undefined;
  const selectedSticker = selection?.kind === 'sticker'
    ? draft.stickers.find(item => item.id === selection.id)
    : undefined;
  const selectedImageLayer = selection?.kind === 'image'
    ? (draft.imageLayers || []).find(item => item.id === selection.id)
    : undefined;

  const syncedLayerStack = useMemo(() => syncComicLayerStack(draft).layerStack || [], [draft]);
  // 按真实图层栈 z-order（顶层在上、底层在下）列出气泡 / 文字 / 贴纸 / 图片，不含底图与手绘层
  const overlayEntries = useMemo(() => {
    const entries: Array<{ kind: 'bubble' | 'text' | 'sticker' | 'image'; id: string }> = [];
    for (let index = syncedLayerStack.length - 1; index >= 0; index -= 1) {
      const node = syncedLayerStack[index];
      if (node.kind !== 'bubble' && node.kind !== 'text' && node.kind !== 'sticker' && node.kind !== 'image') continue;
      if (!node.refId) continue;
      entries.push({ kind: node.kind, id: node.refId });
    }
    return entries;
  }, [syncedLayerStack]);
  const selectedImageLayerNode = useMemo(
    () => (selection?.kind === 'image' ? findLayerNodeForSelection(syncedLayerStack, selection) : undefined),
    [selection, syncedLayerStack],
  );
  const customBubbleAssets = useMemo(
    () => customAssets.filter(item => item.kind === 'bubble'),
    [customAssets],
  );
  const hasAiPageImage = Boolean(draft.aiPage.generatedPageImage?.url);

  const updateLayerNodeProp = (layerId: string, updater: (node: ComicLayerNode) => ComicLayerNode, commit = true) => {
    onUpdateDraft(cur => {
      const synced = syncComicLayerStack(cur);
      return {
        ...synced,
        layerStack: (synced.layerStack || []).map(node => (node.id === layerId ? updater(node) : node)),
      };
    }, commit);
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto text-xs">
      {/* 共用隐藏字体文件选择器（气泡/文字「+ 导入」与字体库「导入本机字体」共用） */}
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

      {/* 1. 顶部快捷添加分区：气泡 / 文字 / 贴纸 / 图片 */}
      {(onQuickAddBubble || onQuickAddText || onQuickAddSticker || onImportImageFiles) && (
        <ComicInspectorSection title={t('添加')}>
          <div className="grid grid-cols-4 gap-1.5">
            {onQuickAddBubble && (
              <button
                type="button"
                aria-label={t('添加气泡')}
                onClick={onQuickAddBubble}
                className={QUICK_TILE_CLASS}
              >
                <MessageCircle className="h-4 w-4 text-gray-500 transition-colors group-hover:text-indigo-600 dark:text-gray-400 dark:group-hover:text-indigo-300" />
                <span className="truncate">{t('气泡')}</span>
              </button>
            )}
            {onQuickAddText && (
              <button
                type="button"
                aria-label={t('添加文字')}
                onClick={onQuickAddText}
                className={QUICK_TILE_CLASS}
              >
                <Type className="h-4 w-4 text-gray-500 transition-colors group-hover:text-indigo-600 dark:text-gray-400 dark:group-hover:text-indigo-300" />
                <span className="truncate">{t('文字')}</span>
              </button>
            )}
            {onQuickAddSticker && (
              <button
                type="button"
                aria-label={t('添加贴纸')}
                onClick={onQuickAddSticker}
                className={QUICK_TILE_CLASS}
              >
                <Sparkles className="h-4 w-4 text-gray-500 transition-colors group-hover:text-indigo-600 dark:text-gray-400 dark:group-hover:text-indigo-300" />
                <span className="truncate">{t('贴纸')}</span>
              </button>
            )}
            {onImportImageFiles && (
              <>
                <input
                  ref={quickImageInputRef}
                  type="file"
                  multiple
                  accept={COMIC_CUSTOM_ASSET_ACCEPT}
                  className="hidden"
                  onChange={e => {
                    const files = Array.from(e.target.files || []);
                    if (files.length > 0) onImportImageFiles(files, { saveToLibrary: true });
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  aria-label={t('添加图片')}
                  title={t('导入透明底 PNG/WebP/SVG 等图片图层并自动存进素材库')}
                  onClick={() => quickImageInputRef.current?.click()}
                  className={QUICK_TILE_CLASS}
                >
                  <ImagePlus className="h-4 w-4 text-gray-500 transition-colors group-hover:text-indigo-600 dark:text-gray-400 dark:group-hover:text-indigo-300" />
                  <span className="truncate">{t('图片')}</span>
                </button>
              </>
            )}
          </div>
          {draft.creationMode === 'ai-page' && onAutoDetectWhiteBubbles && (
            <div className="space-y-1">
              <button
                type="button"
                data-appearance="control"
                data-tone="neutral"
                disabled={!hasAiPageImage || detectingBubbles}
                onClick={onAutoDetectWhiteBubbles}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-2.5 text-meta font-semibold text-gray-700 transition-colors hover:border-indigo-300 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200"
              >
                {detectingBubbles ? <InlineSpinner className="!text-current" /> : <ScanSearch className="h-3.5 w-3.5 text-indigo-500" />}
                <span>{detectingBubbles ? t('识别中…') : t('识别空白气泡')}</span>
              </button>
              {!hasAiPageImage && (
                <p className="text-micro text-gray-400 dark:text-gray-500">{t('先生成画面后可识别空白气泡')}</p>
              )}
            </div>
          )}
        </ComicInspectorSection>
      )}

      {bubbleCandidates && bubbleCandidates.length > 0
        && onToggleBubbleCandidate && onEditBubbleCandidateText
        && onBulkSelectBubbleCandidates && onConfirmBubbleCandidates && onCancelBubbleCandidates && (
        <div className="px-4 pt-3">
          <ComicBubbleCandidatePanel
            bubbleCandidates={bubbleCandidates}
            onToggleBubbleCandidate={onToggleBubbleCandidate}
            onEditBubbleCandidateText={onEditBubbleCandidateText}
            onBulkSelectBubbleCandidates={onBulkSelectBubbleCandidates}
            onConfirmBubbleCandidates={onConfirmBubbleCandidates}
            onCancelBubbleCandidates={onCancelBubbleCandidates}
          />
        </div>
      )}

      {/* 2. 选中叠加物的属性分区（紧跟在添加区下面，点选列表后第一眼可见） */}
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
              <ComicMiniIconButton
                label={t('删除气泡')}
                danger
                onClick={() => onDeleteBubble(selectedBubble.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </ComicMiniIconButton>
            )}
          >
            <textarea
              rows={2}
              value={selectedBubble.text}
              onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, text: e.target.value }), false)}
              onBlur={() => onUpdateBubble(selectedBubble.id, i => i, true)}
              className={SETTINGS_TEXTAREA_CLASS}
            />

            {/* 气泡样式：内置矢量气泡 + 自定义透明气泡 */}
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

              {/* 自定义透明气泡选择与快捷导入 */}
              <div className="space-y-1.5 rounded-xl border border-gray-200 bg-gray-50/60 p-2 dark:border-gray-800 dark:bg-gray-950/30">
                <div className="flex items-center justify-between gap-1">
                  <span className={COMIC_FIELD_LABEL_CLASS}>{t('自定义气泡')}</span>
                  <div className="flex items-center gap-1">
                    {onApplyTemporaryBubbleImage && (
                      <>
                        <input
                          ref={tempBubbleInputRef}
                          type="file"
                          accept={COMIC_CUSTOM_ASSET_ACCEPT}
                          className="hidden"
                          onChange={e => {
                            const file = e.target.files?.[0];
                            if (file) onApplyTemporaryBubbleImage(selectedBubble.id, file);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          data-appearance="control"
                          data-tone="neutral"
                          title={t('仅替换当前气泡图片（不存入素材库）')}
                          onClick={() => tempBubbleInputRef.current?.click()}
                          className="h-7 rounded-lg px-2 text-micro font-semibold text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
                        >
                          {t('仅本页换图')}
                        </button>
                      </>
                    )}
                    {onUploadCustomAssets && (
                      <>
                        <input
                          ref={bubbleAssetInputRef}
                          type="file"
                          multiple
                          accept={COMIC_CUSTOM_ASSET_ACCEPT}
                          className="hidden"
                          onChange={e => {
                            const files = Array.from(e.target.files || []);
                            if (files.length > 0) {
                              onUploadCustomAssets(files, 'bubble', { applyToSelectedBubble: true });
                            }
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          data-appearance="control"
                          data-tone="neutral"
                          data-active="true"
                          onClick={() => bubbleAssetInputRef.current?.click()}
                          className="inline-flex h-7 items-center gap-0.5 rounded-lg bg-indigo-50 px-2 text-micro font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60"
                        >
                          <Plus className="h-3 w-3" />
                          <span>{t('导入')}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {customBubbleAssets.length > 0 && (
                  <div className="grid max-h-28 grid-cols-4 gap-1 overflow-y-auto">
                    {customBubbleAssets.map(asset => {
                      const active = selectedBubble.customAssetId === asset.id || selectedBubble.customImageUrl === asset.url;
                      return (
                        <button
                          key={asset.id}
                          type="button"
                          title={asset.name}
                          aria-pressed={active}
                          onClick={() => {
                            const box = computeNormalizedAssetBox(
                              asset.width || 512,
                              asset.height || 360,
                              draft.width,
                              draft.height,
                              Math.max(selectedBubble.width, selectedBubble.height, 0.28),
                            );
                            onUpdateBubble(selectedBubble.id, i => ({
                              ...i,
                              customAssetId: asset.id,
                              customImageUrl: asset.url,
                              hasTail: false,
                              width: box.width,
                              height: box.height,
                            }), true);
                          }}
                          className={`flex flex-col items-center gap-0.5 rounded-md border p-1 transition-colors ${active ? 'border-indigo-200 bg-indigo-50 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:ring-indigo-800/60' : 'border-gray-200 bg-white hover:border-indigo-300 dark:border-gray-800 dark:bg-gray-900'}`}
                        >
                          <div
                            className="flex h-6 w-full items-center justify-center overflow-hidden rounded-xs"
                            style={{
                              backgroundImage: 'linear-gradient(45deg, rgba(148,163,184,0.2) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.2) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.2) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.2) 75%)',
                              backgroundSize: '8px 8px',
                              backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
                            }}
                          >
                            <img src={asset.url} alt={asset.name} className="h-full w-full object-contain" />
                          </div>
                          <span className="w-full truncate text-center text-micro text-gray-600 dark:text-gray-300">{asset.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {isCustomBubble ? (
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, writingMode: i.writingMode === 'vertical' ? 'horizontal' : 'vertical' }), true)}
                  className="rounded-lg border border-gray-200 bg-white px-1.5 py-1 font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200"
                >
                  {selectedBubble.writingMode === 'vertical' ? t('改为横排') : t('改为竖排')}
                </button>
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  data-active={Boolean(selectedBubble.flipX) || undefined}
                  aria-pressed={Boolean(selectedBubble.flipX)}
                  onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, flipX: !i.flipX }), true)}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1 font-medium ${selectedBubble.flipX ? 'border-indigo-200 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'border-gray-200 bg-white text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200'}`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  <span>{t('水平翻转')}</span>
                </button>
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  data-active={Boolean(selectedBubble.flipY) || undefined}
                  aria-pressed={Boolean(selectedBubble.flipY)}
                  onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, flipY: !i.flipY }), true)}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1 font-medium ${selectedBubble.flipY ? 'border-indigo-200 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'border-gray-200 bg-white text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200'}`}
                >
                  <FlipVertical2 className="h-3.5 w-3.5" />
                  <span>{t('垂直翻转')}</span>
                </button>
              </div>
            ) : (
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
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, hasTail: !i.hasTail }), true)}
                  className="rounded-lg border border-gray-200 bg-white px-2 py-1 font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200"
                >
                  {selectedBubble.hasTail ? t('指向尾巴：开') : t('指向尾巴：关')}
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('字号')} {selectedBubble.fontSize}px</span>
                <input type="range" min={12} max={56} value={selectedBubble.fontSize} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, fontSize: Number(e.target.value) }), false)} className="w-full accent-indigo-600" />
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

            {/* 快捷配色预设 */}
            {!isCustomBubble && (
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  data-active={(selectedBubble.fillColor === '#ffffff' && selectedBubble.textColor === '#111827') || undefined}
                  onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, fillColor: '#ffffff', textColor: '#111827', strokeColor: '#111827', strokeWidth: i.strokeWidth || 3 }), true)}
                  className={`rounded-lg border px-2 py-1 text-micro font-semibold transition-colors ${selectedBubble.fillColor === '#ffffff' && selectedBubble.textColor === '#111827' ? 'border-indigo-200 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'border-gray-200 bg-white text-gray-700 hover:border-indigo-300 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200'}`}
                >
                  {t('白底黑字')}
                </button>
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  data-active={selectedBubble.fillColor === '#111827' || undefined}
                  onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, fillColor: '#111827', textColor: '#ffffff', strokeColor: '#111827', strokeWidth: i.strokeWidth || 3 }), true)}
                  className={`rounded-lg border px-2 py-1 text-micro font-semibold transition-colors ${selectedBubble.fillColor === '#111827' ? 'border-indigo-500 bg-gray-900 text-white' : 'border-gray-200 bg-gray-900 text-white opacity-85 hover:opacity-100'}`}
                >
                  {t('黑底白字')}
                </button>
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  data-active={selectedBubble.fillColor === 'transparent' || undefined}
                  onClick={() => onUpdateBubble(selectedBubble.id, i => ({ ...i, fillColor: 'transparent', textColor: '#111827', strokeColor: '#ffffff', strokeWidth: 0 }), true)}
                  className={`rounded-lg border px-2 py-1 text-micro font-semibold transition-colors ${selectedBubble.fillColor === 'transparent' ? 'border-indigo-200 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'border-gray-200 bg-white/70 text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300'}`}
                >
                  {t('透明嵌字')}
                </button>
              </div>
            )}

            {/* 低频外观细节（默认折叠） */}
            <SettingsDisclosure
              summary={t('外观微调')}
              className="border-t border-gray-200/70 pt-1 dark:border-gray-800/70"
              summaryClassName="text-meta"
            >
              <div className="mt-2 space-y-2">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('旋转')} {selectedBubble.rotation}°</span>
                    <input type="range" aria-label={t('气泡旋转角度')} min={isCustomBubble ? -180 : -45} max={isCustomBubble ? 180 : 45} value={selectedBubble.rotation} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, rotation: Number(e.target.value) }), false)} className="w-full accent-indigo-600" />
                  </label>
                  {!isCustomBubble && (
                    <label className="block">
                      <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('边框粗细')} {selectedBubble.strokeWidth}px</span>
                      <input type="range" aria-label={t('气泡边框粗细')} min={0} max={10} value={selectedBubble.strokeWidth} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, strokeWidth: Number(e.target.value) }), false)} className="w-full accent-indigo-600" />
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
                        <input type="range" min={4} max={40} value={Math.round((selectedBubble.textInsetX ?? 0.14) * 100)} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textInsetX: Number(e.target.value) / 100 }), false)} className="w-full accent-indigo-600" />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-micro text-gray-500">{t('文字垂直内边距')} {Math.round((selectedBubble.textInsetY ?? 0.14) * 100)}%</span>
                        <input type="range" min={4} max={40} value={Math.round((selectedBubble.textInsetY ?? 0.14) * 100)} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textInsetY: Number(e.target.value) / 100 }), false)} className="w-full accent-indigo-600" />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="mb-0.5 block text-micro text-gray-500">{t('文字横向偏移')} {Math.round((selectedBubble.textOffsetX ?? 0) * 100)}%</span>
                        <input type="range" min={-30} max={30} value={Math.round((selectedBubble.textOffsetX ?? 0) * 100)} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textOffsetX: Number(e.target.value) / 100 }), false)} className="w-full accent-indigo-600" />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-micro text-gray-500">{t('文字纵向偏移')} {Math.round((selectedBubble.textOffsetY ?? 0) * 100)}%</span>
                        <input type="range" min={-30} max={30} value={Math.round((selectedBubble.textOffsetY ?? 0) * 100)} onChange={e => onUpdateBubble(selectedBubble.id, i => ({ ...i, textOffsetY: Number(e.target.value) / 100 }), false)} className="w-full accent-indigo-600" />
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
          </ComicInspectorSection>
        );
      })()}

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
              <input type="range" min={14} max={96} value={selectedText.fontSize} onChange={e => onUpdateText(selectedText.id, i => ({ ...i, fontSize: Number(e.target.value) }), false)} className="w-full accent-indigo-600" />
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
                <input type="range" aria-label={t('文字旋转角度')} min={-90} max={90} value={selectedText.rotation} onChange={e => onUpdateText(selectedText.id, i => ({ ...i, rotation: Number(e.target.value) }), false)} className="w-full accent-indigo-600" />
              </label>
              <div className="flex items-center gap-4 text-meta text-gray-600 dark:text-gray-300">
                <label className="flex items-center gap-1.5"><span>{t('字色')}</span><input type="color" value={selectedText.color} onChange={e => onUpdateText(selectedText.id, i => ({ ...i, color: e.target.value }), true)} className="h-5 w-7 rounded border" /></label>
                <label className="flex items-center gap-1.5"><span>{t('描边')}</span><input type="color" value={selectedText.strokeColor || '#ffffff'} onChange={e => onUpdateText(selectedText.id, i => ({ ...i, strokeColor: e.target.value }), true)} className="h-5 w-7 rounded border" /></label>
              </div>
            </div>
          </SettingsDisclosure>
        </ComicInspectorSection>
      )}

      {selectedSticker && (
        <ComicInspectorSection
          title={t('当前贴纸')}
          actions={(
            <ComicMiniIconButton
              label={t('删除贴纸')}
              danger
              onClick={() => onDeleteSticker(selectedSticker.id)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </ComicMiniIconButton>
          )}
        >
          {/* 8 款贴纸图标可视化网格 */}
          <div className="grid grid-cols-4 gap-1">
            {STICKER_KINDS.map(item => {
              const active = selectedSticker.kind === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUpdateSticker(selectedSticker.id, s => ({ ...s, kind: item.id }), true)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1.5 text-micro font-medium transition-colors ${active ? 'border-indigo-200 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'border-gray-200 bg-white text-gray-700 hover:border-indigo-300 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200'}`}
                >
                  <ComicStickerIcon kind={item.id} className="h-5 w-5" />
                  <span className="w-full truncate text-center">{t(item.label)}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <label className="min-w-0 flex-1">
              <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('尺寸')} {Math.round(selectedSticker.width * 100)}%</span>
              <input type="range" min={6} max={90} value={Math.round(selectedSticker.width * 100)} onChange={e => { const v = Number(e.target.value) / 100; onUpdateSticker(selectedSticker.id, s => ({ ...s, width: v, height: v }), false); }} className="w-full accent-indigo-600" />
            </label>
            <div className="flex flex-none items-center gap-1 pt-3">
              {['#111827', '#ef4444', '#f59e0b', '#2563eb'].map(swatch => (
                <button
                  key={swatch}
                  type="button"
                  aria-label={swatch}
                  onClick={() => onUpdateSticker(selectedSticker.id, s => ({ ...s, color: swatch }), true)}
                  style={{ backgroundColor: swatch }}
                  className={`h-4 w-4 rounded-full border ${selectedSticker.color === swatch ? 'ring-2 ring-indigo-500 ring-offset-1' : 'border-gray-300'}`}
                />
              ))}
              <input type="color" aria-label={t('颜色')} value={selectedSticker.color} onChange={e => onUpdateSticker(selectedSticker.id, s => ({ ...s, color: e.target.value }), true)} className="h-5 w-6 rounded border bg-transparent" />
            </div>
          </div>
          <SettingsDisclosure
            summary={t('外观微调')}
            className="border-t border-gray-200/70 pt-1 dark:border-gray-800/70"
            summaryClassName="text-meta"
          >
            <label className="mt-2 block">
              <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('旋转')} {selectedSticker.rotation}°</span>
              <input type="range" min={-180} max={180} value={selectedSticker.rotation} onChange={e => onUpdateSticker(selectedSticker.id, s => ({ ...s, rotation: Number(e.target.value) }), false)} className="w-full accent-indigo-600" />
            </label>
          </SettingsDisclosure>
        </ComicInspectorSection>
      )}

      {selectedImageLayer && (
        <ComicInspectorSection
          titleSlot={(
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div
                className="flex h-6 w-6 flex-none items-center justify-center overflow-hidden rounded border border-gray-300/80 dark:border-gray-700"
                style={{
                  backgroundImage: 'linear-gradient(45deg, rgba(148,163,184,0.22) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.22) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.22) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.22) 75%)',
                  backgroundSize: '8px 8px',
                  backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
                }}
              >
                <img src={selectedImageLayer.url} alt={selectedImageLayer.name} className="h-full w-full object-contain" />
              </div>
              <span className="truncate text-xs font-bold text-gray-800 dark:text-gray-100">{selectedImageLayer.name}</span>
            </div>
          )}
          actions={(
            <>
              {selectedImageLayer.url.startsWith('data:') && onSaveImageLayerToLibrary && (
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  data-active="true"
                  onClick={() => onSaveImageLayerToLibrary(selectedImageLayer)}
                  className="h-7 rounded-lg bg-indigo-50 px-2 text-micro font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60"
                >
                  {t('存素材库')}
                </button>
              )}
              <ComicMiniIconButton
                label={t('删除图片图层')}
                danger
                onClick={() => onDeleteImageLayer(selectedImageLayer.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </ComicMiniIconButton>
            </>
          )}
        >
          <div className="grid grid-cols-4 gap-1">
            <button
              type="button"
              data-appearance="control"
              data-tone="neutral"
              data-active={Boolean(selectedImageLayer.flipX) || undefined}
              aria-pressed={Boolean(selectedImageLayer.flipX)}
              onClick={() => onUpdateImageLayer(selectedImageLayer.id, item => ({ ...item, flipX: !item.flipX }), true)}
              className={`inline-flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1 text-micro font-medium ${selectedImageLayer.flipX ? 'border-indigo-200 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'border-gray-200 bg-white text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200'}`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
              <span>{t('水平')}</span>
            </button>
            <button
              type="button"
              data-appearance="control"
              data-tone="neutral"
              data-active={Boolean(selectedImageLayer.flipY) || undefined}
              aria-pressed={Boolean(selectedImageLayer.flipY)}
              onClick={() => onUpdateImageLayer(selectedImageLayer.id, item => ({ ...item, flipY: !item.flipY }), true)}
              className={`inline-flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1 text-micro font-medium ${selectedImageLayer.flipY ? 'border-indigo-200 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'border-gray-200 bg-white text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200'}`}
            >
              <FlipVertical2 className="h-3.5 w-3.5" />
              <span>{t('垂直')}</span>
            </button>
            <button
              type="button"
              data-appearance="control"
              data-tone="neutral"
              data-active={(selectedImageLayer.lockAspect !== false) || undefined}
              aria-pressed={selectedImageLayer.lockAspect !== false}
              onClick={() => onUpdateImageLayer(selectedImageLayer.id, item => ({ ...item, lockAspect: item.lockAspect === false }), true)}
              className={`inline-flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1 text-micro font-medium ${selectedImageLayer.lockAspect !== false ? 'border-indigo-200 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'border-gray-200 bg-white text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200'}`}
            >
              {selectedImageLayer.lockAspect !== false ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
              <span>{t('比例锁')}</span>
            </button>
            <button
              type="button"
              data-appearance="control"
              data-tone="neutral"
              onClick={() => onUpdateImageLayer(selectedImageLayer.id, item => {
                const box = computeNormalizedAssetBox(
                  item.naturalWidth || 512,
                  item.naturalHeight || 512,
                  draft.width,
                  draft.height,
                  Math.max(item.width, item.height, 0.3),
                );
                return { ...item, width: box.width, height: box.height, lockAspect: true };
              }, true)}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-gray-200 bg-white px-1.5 py-1 text-micro font-medium text-gray-700 hover:border-indigo-300 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('原比例')}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('宽度')} {Math.round(selectedImageLayer.width * 100)}%</span>
              <input
                type="range"
                min={5}
                max={120}
                value={Math.round(selectedImageLayer.width * 100)}
                onChange={e => {
                  const nextW = Number(e.target.value) / 100;
                  onUpdateImageLayer(selectedImageLayer.id, item => {
                    if (item.lockAspect !== false && item.width > 0) {
                      const nextH = Math.min(1.5, Math.max(0.04, Number(((item.height / item.width) * nextW).toFixed(3))));
                      return { ...item, width: nextW, height: nextH };
                    }
                    return { ...item, width: nextW };
                  }, false);
                }}
                className="w-full accent-indigo-600"
              />
            </label>
            <label className="block">
              <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('高度')} {Math.round(selectedImageLayer.height * 100)}%</span>
              <input
                type="range"
                min={5}
                max={120}
                value={Math.round(selectedImageLayer.height * 100)}
                onChange={e => {
                  const nextH = Number(e.target.value) / 100;
                  onUpdateImageLayer(selectedImageLayer.id, item => {
                    if (item.lockAspect !== false && item.height > 0) {
                      const nextW = Math.min(1.5, Math.max(0.04, Number(((item.width / item.height) * nextH).toFixed(3))));
                      return { ...item, width: nextW, height: nextH };
                    }
                    return { ...item, height: nextH };
                  }, false);
                }}
                className="w-full accent-indigo-600"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('旋转')} {selectedImageLayer.rotation}°</span>
              <input type="range" min={-180} max={180} value={selectedImageLayer.rotation} onChange={e => onUpdateImageLayer(selectedImageLayer.id, item => ({ ...item, rotation: Number(e.target.value) }), false)} className="w-full accent-indigo-600" />
            </label>
            {selectedImageLayerNode && (
              <label className="block">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('不透明度')} {Math.round(selectedImageLayerNode.opacity * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(selectedImageLayerNode.opacity * 100)}
                  onChange={e => updateLayerNodeProp(selectedImageLayerNode.id, node => ({ ...node, opacity: Number(e.target.value) / 100 }), false)}
                  onMouseUp={() => updateLayerNodeProp(selectedImageLayerNode.id, node => node, true)}
                  className="w-full accent-indigo-600"
                />
              </label>
            )}
          </div>

          {selectedImageLayerNode && (
            <label className="block">
              <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('混合模式')}</span>
              <SettingsSelect
                aria-label={t('图片混合模式')}
                value={selectedImageLayerNode.blendMode}
                onChange={e => updateLayerNodeProp(selectedImageLayerNode.id, node => ({ ...node, blendMode: e.target.value as ComicBlendMode }), true)}
                containerClassName="w-full"
              >
                {COMIC_BLEND_MODES.map(mode => (
                  <option key={mode.id} value={mode.id}>{t(mode.label)}</option>
                ))}
              </SettingsSelect>
            </label>
          )}
        </ComicInspectorSection>
      )}

      {/* 3. 页面叠层列表：按真实 z-order（顶层在上）列出，可点击选中、上移/下移一层与删除 */}
      {overlayCount > 0 && (
      <ComicInspectorSection title={t('页面嵌字与叠图')} meta={overlayCount}>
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
              } else if (kind === 'text') {
                const item = draft.texts.find(txt => txt.id === id);
                if (!item) return null;
                leading = <Type className="h-3.5 w-3.5 flex-none text-indigo-500" />;
                label = item.text;
                deleteLabel = t('删除文字');
                handleDelete = () => onDeleteText(item.id);
              } else if (kind === 'sticker') {
                const sticker = draft.stickers.find(st => st.id === id);
                if (!sticker) return null;
                leading = <ComicStickerIcon kind={sticker.kind} className="h-3.5 w-3.5 flex-none text-purple-500" />;
                label = t(STICKER_KINDS.find(k => k.id === sticker.kind)?.label || sticker.kind);
                deleteLabel = t('删除贴纸');
                handleDelete = () => onDeleteSticker(sticker.id);
              } else {
                const img = (draft.imageLayers || []).find(item => item.id === id);
                if (!img) return null;
                leading = <img src={img.url} alt="" className="h-4 w-4 flex-none rounded-xs object-contain" />;
                label = img.name;
                deleteLabel = t('删除图片图层');
                handleDelete = () => onDeleteImageLayer(img.id);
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

      {/* 4. 默认折叠：素材库与字体库 */}
      <ComicInspectorAssetLibrary
        customAssets={customAssets}
        selectedBubble={selectedBubble}
        onUploadCustomAssets={onUploadCustomAssets}
        onInsertCustomAsset={onInsertCustomAsset}
        onRenameCustomAsset={onRenameCustomAsset}
        onUpdateCustomAsset={onUpdateCustomAsset}
        onDeleteCustomAsset={onDeleteCustomAsset}
      />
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

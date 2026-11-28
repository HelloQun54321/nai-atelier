import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  History,
  ImagePlus,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { LocalGenItem } from '../../types';
import { t, useLanguage } from '../../services/i18n';
import { createUuid } from '../../services/id';
import {
  COMIC_CUSTOM_ASSET_ACCEPT,
  readImageDimensionsFromUrl,
  readImageFileDimensions,
  uploadComicAsset,
} from '../../services/comic/comicAssets';
import {
  clampInsertOffset,
  clampInsertScale,
  computeInsertPageDrawRect,
  createDefaultInsertTransform,
  renderInsertPageToPngFile,
  type ComicInsertPageBgMode,
  type ComicInsertPageTransform,
  type ComicInsertPosition,
} from '../../services/comic/comicInsertPage';
import { InlineSpinner } from '../DesignSystem';
import { HistoryImagePicker } from '../HistoryImagePicker';
import { isTopmostModal, useModalA11y } from '../useModalA11y';

export interface ComicInsertedPageEntry {
  title: string;
  imageUrl: string;
  width: number;
  height: number;
  background: ComicInsertPageBgMode;
}

interface PendingInsertItem {
  id: string;
  title: string;
  previewUrl: string;
  revokeOnCleanup: boolean;
  naturalWidth: number;
  naturalHeight: number;
  transform: ComicInsertPageTransform;
}

interface ComicInsertPageModalProps {
  open: boolean;
  targetWidth: number;
  targetHeight: number;
  initialFiles?: File[];
  onClose: () => void;
  onConfirm: (entries: ComicInsertedPageEntry[], position: ComicInsertPosition) => void;
  notify: (message: string, type?: 'success' | 'error') => void;
}

const CHECKER_BG_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, rgba(148,163,184,0.25) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.25) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.25) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.25) 75%)',
  backgroundSize: '14px 14px',
  backgroundPosition: '0 0, 0 7px, 7px -7px, -7px 0',
};

/**
 * 漫画「导入图片为插入页」交互式统一尺寸裁剪/缩放窗口（类社交媒体上传头像/封面体验）。
 * - 严格按当前漫画话画幅比例显示取景框，框外半透明遮罩标出裁切边界；
 * - 支持指针拖拽平移、滚轮/滑块缩放、填满/完整显示切换、90° 旋转、留边底色（白/黑/透明）与多张队列批量微调；
 * - 确认后按当前话像素尺寸统一导出高质 PNG 并持久化到 R2，插入为可继续嵌字与叠框的标准漫画页。
 */
export const ComicInsertPageModal: React.FC<ComicInsertPageModalProps> = ({
  open,
  targetWidth,
  targetHeight,
  initialFiles,
  onClose,
  onConfirm,
  notify,
}) => {
  useLanguage();
  const modalRef = useModalA11y<HTMLDivElement>(open);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const [items, setItems] = useState<PendingInsertItem[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [position, setPosition] = useState<ComicInsertPosition>('after-current');
  const [submitting, setSubmitting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [historyPickerOpen, setHistoryPickerOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dragOverFiles, setDragOverFiles] = useState(false);

  // 测量中间视口容器，精确算出严格锁定 targetWidth/targetHeight 比例的取景框像素尺寸
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 460, h: 380 });
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
    frameW: number;
    frameH: number;
  } | null>(null);

  const cleanupItems = useCallback((list: PendingInsertItem[]) => {
    for (const item of list) {
      if (item.revokeOnCleanup && item.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(item.previewUrl);
      }
    }
  }, []);

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const appendFiles = useCallback(async (files: File[]) => {
    const valid = files.filter(f => f.type.startsWith('image/') || /\.(png|webp|gif|jpe?g|svg)$/i.test(f.name));
    if (valid.length === 0) return;
    const added: PendingInsertItem[] = [];
    for (const file of valid) {
      const url = URL.createObjectURL(file);
      const dims = await readImageFileDimensions(file, url);
      const cleanTitle = file.name.replace(/\.(png|webp|gif|jpe?g|svg)$/i, '').trim().slice(0, 40) || '插入页';
      added.push({
        id: createUuid(),
        title: cleanTitle,
        previewUrl: url,
        revokeOnCleanup: true,
        naturalWidth: dims.width,
        naturalHeight: dims.height,
        transform: createDefaultInsertTransform('cover', 'white'),
      });
    }
    setItems(prev => {
      const next = [...prev, ...added];
      return next;
    });
    setActiveId(prev => prev || added[0]?.id || '');
  }, []);

  const appendHistoryItem = useCallback(async (gen: LocalGenItem) => {
    setHistoryPickerOpen(false);
    let width = gen.params?.width || targetWidth;
    let height = gen.params?.height || targetHeight;
    try {
      const dims = await readImageDimensionsFromUrl(gen.imageUrl);
      width = dims.width;
      height = dims.height;
    } catch {
      // 保留参数尺寸
    }
    const created: PendingInsertItem = {
      id: createUuid(),
      title: `插页 ${itemsRef.current.length + 1}`,
      previewUrl: gen.imageUrl,
      revokeOnCleanup: false,
      naturalWidth: width,
      naturalHeight: height,
      transform: createDefaultInsertTransform('cover', 'white'),
    };
    setItems(prev => [...prev, created]);
    setActiveId(created.id);
  }, [targetHeight, targetWidth]);

  useEffect(() => {
    if (!open) {
      cleanupItems(itemsRef.current);
      setItems([]);
      setActiveId('');
      setSubmitting(false);
      setProgressText('');
      setHistoryPickerOpen(false);
      return;
    }
    if (initialFiles && initialFiles.length > 0) {
      void appendFiles(initialFiles);
    }
  }, [open, initialFiles, appendFiles, cleanupItems]);

  useEffect(() => {
    if (!open) return;
    const updateStage = () => {
      const el = stageRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };
    updateStage();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateStage) : null;
    if (ro && stageRef.current) ro.observe(stageRef.current);
    window.addEventListener('resize', updateStage);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateStage);
    };
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !historyPickerOpen && isTopmostModal(modalRef.current)) {
        event.preventDefault();
        if (!submitting) onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, historyPickerOpen, submitting, onClose, modalRef]);

  const activeItem = useMemo(
    () => items.find(i => i.id === activeId) || items[0] || null,
    [items, activeId],
  );

  // 取景框在视口内的精确像素尺寸（四边留出适当暗色裁切预览余量）
  const frameBox = useMemo(() => {
    const padX = 40;
    const padY = 32;
    const availW = Math.max(140, stageSize.w - padX * 2);
    const availH = Math.max(140, stageSize.h - padY * 2);
    const pageAspect = Math.max(0.1, targetWidth / Math.max(1, targetHeight));
    let w = availW;
    let h = w / pageAspect;
    if (h > availH) {
      h = availH;
      w = h * pageAspect;
    }
    return {
      width: Math.round(w),
      height: Math.round(h),
    };
  }, [stageSize.w, stageSize.h, targetWidth, targetHeight]);

  const updateActiveTransform = useCallback(
    (updater: (cur: ComicInsertPageTransform) => ComicInsertPageTransform) => {
      if (!activeItem) return;
      setItems(prev => prev.map(item => (
        item.id === activeItem.id ? { ...item, transform: updater(item.transform) } : item
      )));
    },
    [activeItem],
  );

  const updateActiveTitle = useCallback((nextTitle: string) => {
    if (!activeItem) return;
    setItems(prev => prev.map(item => (
      item.id === activeItem.id ? { ...item, title: nextTitle } : item
    )));
  }, [activeItem]);

  const removeItem = useCallback((id: string) => {
    setItems(prev => {
      const target = prev.find(i => i.id === id);
      if (target && target.revokeOnCleanup && target.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(target.previewUrl);
      }
      const next = prev.filter(i => i.id !== id);
      if (activeId === id) {
        setActiveId(next[0]?.id || '');
      }
      return next;
    });
  }, [activeId]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeItem || submitting) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragging(true);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: activeItem.transform.offsetX,
      origOffsetY: activeItem.transform.offsetY,
      frameW: frameBox.width,
      frameH: frameBox.height,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = (e.clientX - drag.startX) / Math.max(1, drag.frameW);
    const dy = (e.clientY - drag.startY) / Math.max(1, drag.frameH);
    updateActiveTransform(cur => ({
      ...cur,
      offsetX: clampInsertOffset(drag.origOffsetX + dx),
      offsetY: clampInsertOffset(drag.origOffsetY + dy),
    }));
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      dragRef.current = null;
      setDragging(false);
    }
  };

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!activeItem || submitting) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    updateActiveTransform(cur => ({
      ...cur,
      scale: clampInsertScale(cur.scale * factor),
    }));
  };

  const handleSubmit = async () => {
    if (items.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const results: ComicInsertedPageEntry[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        setProgressText(items.length > 1 ? t('正在处理第 {0}/{1} 页…', [i + 1, items.length]) : t('正在统一尺寸并保存…'));
        const rendered = await renderInsertPageToPngFile(
          item.previewUrl,
          targetWidth,
          targetHeight,
          item.transform,
          item.title,
        );
        const uploaded = await uploadComicAsset(rendered.file, 'image', { name: item.title || `插页 ${i + 1}` });
        results.push({
          title: item.title.trim() || `插页 ${i + 1}`,
          imageUrl: uploaded.asset.url,
          width: rendered.width,
          height: rendered.height,
          background: item.transform.background,
        });
      }
      onConfirm(results, position);
      onClose();
    } catch (error) {
      notify(error instanceof Error ? error.message : t('导入插入页失败'), 'error');
    } finally {
      setSubmitting(false);
      setProgressText('');
    }
  };

  if (!open) return null;

  const drawRect = activeItem
    ? computeInsertPageDrawRect(
      activeItem.naturalWidth,
      activeItem.naturalHeight,
      frameBox.width,
      frameBox.height,
      activeItem.transform,
    )
    : null;

  const frameBgClass = activeItem?.transform.background === 'black'
    ? 'bg-slate-950'
    : activeItem?.transform.background === 'white'
      ? 'bg-white'
      : '';

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[1500] flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px] sm:p-5"
        onMouseDown={e => { if (e.target === e.currentTarget && !submitting) onClose(); }}
      >
        <div
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('导入图片为插入页')}
          onDragOver={e => { e.preventDefault(); setDragOverFiles(true); }}
          onDragLeave={() => setDragOverFiles(false)}
          onDrop={e => {
            e.preventDefault();
            setDragOverFiles(false);
            const dropped = Array.from(e.dataTransfer.files || []);
            if (dropped.length > 0) void appendFiles(dropped);
          }}
          className={`appearance-panel flex h-[88dvh] max-h-[820px] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border bg-white shadow-2xl dark:bg-gray-900 ${dragOverFiles ? 'border-indigo-500 ring-2 ring-indigo-400/50' : 'border-gray-200/90 dark:border-gray-700/90'}`}
        >
          {/* 顶栏 */}
          <div className="flex flex-none items-center justify-between gap-2 border-b border-gray-200/80 px-4 py-3 dark:border-gray-800">
            <div className="flex min-w-0 items-center gap-2">
              <ImagePlus className="h-4 w-4 shrink-0 text-indigo-500" />
              <h2 className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">
                {t('导入图片为插入页')}
              </h2>
              <span className="rounded-md bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                {targetWidth} × {targetHeight}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={COMIC_CUSTOM_ASSET_ACCEPT}
                className="hidden"
                onChange={e => {
                  const files = Array.from(e.target.files || []);
                  if (files.length > 0) void appendFiles(files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
              >
                <Upload className="h-3 w-3 text-indigo-500" />
                <span>{t('选择图片')}</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setHistoryPickerOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
              >
                <History className="h-3 w-3 text-emerald-500" />
                <span className="hidden sm:inline">{t('历史图库')}</span>
              </button>
              <button
                type="button"
                aria-label={t('关闭')}
                disabled={submitting}
                onClick={onClose}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* 主体：交互式取景裁切舞台 */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {!activeItem ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-dashed border-indigo-300 bg-indigo-50/70 text-indigo-500 dark:border-indigo-800 dark:bg-indigo-950/40">
                  <ImagePlus className="h-7 w-7" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-gray-800 dark:text-gray-100">{t('选择或拖入图片，统一调整为当前漫画画幅')}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {t('支持透明底 PNG / WebP / GIF / SVG / JPG，可一次导入多张并逐张拖拽定位与缩放')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-500"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{t('从电脑选择图片')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryPickerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:border-indigo-400 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                  >
                    <History className="h-3.5 w-3.5 text-emerald-500" />
                    <span>{t('从生成历史选图')}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* 交互式定位/缩放视口 */}
                <div
                  ref={stageRef}
                  aria-label={t('插入页画面定位与缩放视口')}
                  onPointerDown={handleStagePointerDown}
                  onPointerMove={handleStagePointerMove}
                  onPointerUp={handleStagePointerUp}
                  onPointerCancel={handleStagePointerUp}
                  onWheel={handleStageWheel}
                  className={`relative min-h-0 flex-1 overflow-hidden bg-slate-900/90 select-none touch-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
                >
                  {/* 居中取景框（严格锁定 targetWidth : targetHeight） */}
                  <div
                    className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
                    style={{ width: frameBox.width, height: frameBox.height }}
                  >
                    {/* 底层：取景框实际画纸底色（透明模式显示棋盘格） */}
                    <div
                      className={`absolute inset-0 ${frameBgClass}`}
                      style={activeItem.transform.background === 'transparent' ? CHECKER_BG_STYLE : undefined}
                    />

                    {/* 可拖出框外的完整图片（框外被外层半透明暗幕盖住，框内全亮呈现，还原社交媒体头像裁剪质感） */}
                    {drawRect && (
                      <img
                        src={activeItem.previewUrl}
                        alt={activeItem.title}
                        draggable={false}
                        style={{
                          position: 'absolute',
                          left: drawRect.centerX - drawRect.drawWidth / 2,
                          top: drawRect.centerY - drawRect.drawHeight / 2,
                          width: drawRect.drawWidth,
                          height: drawRect.drawHeight,
                          maxWidth: 'none',
                          transform: activeItem.transform.rotation ? `rotate(${activeItem.transform.rotation}deg)` : undefined,
                          transformOrigin: 'center center',
                        }}
                      />
                    )}

                    {/* 框外四向暗色半透明遮罩（box-shadow 扩散到整片舞台，框内完全清晰无遮挡） */}
                    <div
                      className="absolute inset-0 rounded-[2px] border-2 border-white/95"
                      style={{ boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.62)' }}
                    />

                    {/* 拖拽时显现柔和九宫格构图辅助线 */}
                    <div
                      className={`absolute inset-0 transition-opacity duration-150 ${dragging ? 'opacity-75' : 'opacity-25'}`}
                    >
                      <div className="absolute inset-y-0 left-1/3 w-px bg-white/70" />
                      <div className="absolute inset-y-0 left-2/3 w-px bg-white/70" />
                      <div className="absolute inset-x-0 top-1/3 h-px bg-white/70" />
                      <div className="absolute inset-x-0 top-2/3 h-px bg-white/70" />
                    </div>
                  </div>
                </div>

                {/* 控制条：缩放滑块 + 填满/完整/旋转/底色/重置 */}
                <div className="flex-none space-y-2.5 border-t border-gray-200/80 bg-gray-50/80 px-4 py-3 text-xs dark:border-gray-800 dark:bg-gray-900/80">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* 缩放滑条 */}
                    <div className="flex min-w-[200px] flex-1 items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={t('缩小')}
                        onClick={() => updateActiveTransform(cur => ({ ...cur, scale: clampInsertScale(cur.scale - 0.1) }))}
                        className="rounded-lg border border-gray-200 bg-white p-1 text-gray-600 hover:border-indigo-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="range"
                        aria-label={t('画面缩放比例')}
                        min={25}
                        max={400}
                        value={Math.round(activeItem.transform.scale * 100)}
                        onChange={e => updateActiveTransform(cur => ({ ...cur, scale: clampInsertScale(Number(e.target.value) / 100) }))}
                        className="flex-1 accent-indigo-600"
                      />
                      <button
                        type="button"
                        aria-label={t('放大')}
                        onClick={() => updateActiveTransform(cur => ({ ...cur, scale: clampInsertScale(cur.scale + 0.1) }))}
                        className="rounded-lg border border-gray-200 bg-white p-1 text-gray-600 hover:border-indigo-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-11 text-right font-mono text-[11px] font-semibold text-gray-600 dark:text-gray-300">
                        {Math.round(activeItem.transform.scale * 100)}%
                      </span>
                    </div>

                    {/* 适应模式 + 旋转 + 复位 */}
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        aria-pressed={activeItem.transform.fitMode === 'cover'}
                        onClick={() => updateActiveTransform(cur => ({ ...cur, fitMode: 'cover', scale: 1, offsetX: 0, offsetY: 0 }))}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${activeItem.transform.fitMode === 'cover' ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200' : 'border-gray-200 bg-white text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300'}`}
                      >
                        <Maximize2 className="h-3 w-3" />
                        <span>{t('填满画幅')}</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={activeItem.transform.fitMode === 'contain'}
                        onClick={() => updateActiveTransform(cur => ({ ...cur, fitMode: 'contain', scale: 1, offsetX: 0, offsetY: 0 }))}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${activeItem.transform.fitMode === 'contain' ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200' : 'border-gray-200 bg-white text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300'}`}
                      >
                        <Minimize2 className="h-3 w-3" />
                        <span>{t('完整显示')}</span>
                      </button>
                      <button
                        type="button"
                        title={t('顺时针旋转 90°')}
                        aria-label={t('旋转 90 度')}
                        onClick={() => updateActiveTransform(cur => ({ ...cur, rotation: (cur.rotation + 90) % 360 }))}
                        className="rounded-lg border border-gray-200 bg-white p-1.5 text-gray-600 hover:border-indigo-400 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title={t('居中复位')}
                        aria-label={t('居中复位')}
                        onClick={() => updateActiveTransform(cur => ({ ...cur, offsetX: 0, offsetY: 0, scale: 1, rotation: 0 }))}
                        className="rounded-lg border border-gray-200 bg-white p-1.5 text-gray-600 hover:border-indigo-400 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 第二行：页标题 + 留边/透明底色 + 插入位置 */}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      aria-label={t('插入页标题')}
                      value={activeItem.title}
                      onChange={e => updateActiveTitle(e.target.value)}
                      placeholder={t('本页名称（如 封面 / 彩页）')}
                      className="min-w-[140px] flex-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs text-gray-800 outline-none focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                    />
                    <div className="inline-flex items-center rounded-lg border border-gray-200 bg-white p-0.5 text-[11px] dark:border-gray-700 dark:bg-gray-800" role="group" aria-label={t('插入页背景底色')}>
                      {([
                        { id: 'white', label: '白底' },
                        { id: 'black', label: '黑底' },
                        { id: 'transparent', label: '透明底' },
                      ] as Array<{ id: ComicInsertPageBgMode; label: string }>).map(bg => (
                        <button
                          key={bg.id}
                          type="button"
                          aria-pressed={activeItem.transform.background === bg.id}
                          onClick={() => updateActiveTransform(cur => ({ ...cur, background: bg.id }))}
                          className={`rounded-md px-2 py-1 font-semibold transition ${activeItem.transform.background === bg.id ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:text-gray-900 dark:text-gray-300'}`}
                        >
                          {t(bg.label)}
                        </button>
                      ))}
                    </div>
                    <select
                      aria-label={t('插入位置')}
                      value={position}
                      onChange={e => setPosition(e.target.value as ComicInsertPosition)}
                      className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-gray-700 outline-none focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                    >
                      <option value="after-current">{t('插在当前页之后')}</option>
                      <option value="start">{t('作为首页（封面）')}</option>
                      <option value="end">{t('追加到本话末尾')}</option>
                    </select>
                  </div>

                  {/* 多图队列缩略条 */}
                  {items.length > 1 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pt-0.5">
                      {items.map((item, idx) => {
                        const isCur = item.id === activeItem.id;
                        return (
                          <div
                            key={item.id}
                            className={`group relative flex h-12 w-10 flex-none overflow-hidden rounded-lg border transition ${isCur ? 'border-indigo-500 ring-2 ring-indigo-500/30' : 'border-gray-200 dark:border-gray-700'}`}
                          >
                            <button
                              type="button"
                              onClick={() => setActiveId(item.id)}
                              className="h-full w-full"
                              title={item.title}
                            >
                              <img src={item.previewUrl} alt={item.title} className="h-full w-full object-cover" />
                            </button>
                            <span className="pointer-events-none absolute bottom-0.5 left-0.5 rounded bg-black/65 px-1 font-mono text-[9px] font-bold text-white">
                              {idx + 1}
                            </span>
                            <button
                              type="button"
                              aria-label={t('移除待导入图片 {0}', [item.title])}
                              onClick={() => removeItem(item.id)}
                              className="absolute top-0.5 right-0.5 rounded bg-black/65 p-0.5 text-white opacity-0 transition hover:bg-red-600 group-hover:opacity-100"
                            >
                              <Trash2 className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        title={t('继续添加图片')}
                        className="flex h-12 w-10 flex-none items-center justify-center rounded-lg border border-dashed border-gray-300 text-gray-400 hover:border-indigo-400 hover:text-indigo-500 dark:border-gray-700"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* 底部确认栏 */}
          <div className="flex flex-none items-center justify-between gap-2 border-t border-gray-200/80 px-4 py-3 dark:border-gray-800">
            <span className="text-[11px] text-gray-500 dark:text-gray-400">
              {submitting
                ? progressText
                : items.length > 0
                  ? t('已选 {0} 张 · 拖拽调位置，滚轮或滑块调大小', [items.length])
                  : t('输出尺寸将自动统一为 {0} × {1}', [targetWidth, targetHeight])}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
              >
                {t('取消')}
              </button>
              <button
                type="button"
                disabled={items.length === 0 || submitting}
                onClick={() => void handleSubmit()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {submitting ? <InlineSpinner className="h-3.5 w-3.5 text-white" /> : <Check className="h-3.5 w-3.5" />}
                <span>
                  {items.length > 1 ? t('导入 {0} 页插页', [items.length]) : t('确认导入为插入页')}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <HistoryImagePicker
        open={historyPickerOpen}
        allowImportParams={false}
        onClose={() => setHistoryPickerOpen(false)}
        onSelect={item => void appendHistoryItem(item)}
      />
    </>,
    document.body,
  );
};

import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  Copy,
  ImagePlus,
  Maximize2,
  Plus,
  Trash2,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import type { ComicBook } from '../../services/comic/comicBookshelf';
import {
  buildComicBubbleRenderModel,
  computeAutoFitFontSize,
  resolveComicFont,
  resolveComicTextWeight,
} from '../../services/comic/comicArtwork';
import { resolveBubbleTextBox } from '../../services/comic/comicAssets';
import { panelFramePath, resolveComicFrameColor } from '../../services/comic/comicBleed.mjs';
import { getPanelBoundingBox } from '../../services/comic/comicGeometry';
import { resolveEffectiveLayerProps, syncComicLayerStack } from '../../services/comic/comicLayers';
import type { ComicNewPageOptions, ComicPageDraft } from '../../services/comic/comicTypes';
import { ImageLightbox } from '../ImageLightbox';
import { PressRevealSurface } from '../PressRevealSurface';
import { blendModeToCss, COMIC_ACCENT_COLOR, DrawingLayerCanvas, renderStickerSvg } from './ComicCanvasArtwork';
import { ComicBreakoutArtwork } from './ComicBreakoutArtwork';

interface ComicPageStripProps {
  book?: ComicBook;
  activePageId: string;
  notify?: (message: string, type?: 'success' | 'error') => void;
  onSelectPage: (bookId: string, pageId: string) => void;
  onAddPage: (bookId: string, options?: ComicNewPageOptions) => void;
  onOpenInsertPage?: (bookId: string) => void;
  onDuplicatePage: (bookId: string, pageId: string) => void;
  onDeletePage: (bookId: string, pageId: string) => void;
  onOpenBookshelf: () => void;
}

/** 提取某页可直接在大图查看器里展示的已生成原图（优先整页成图，回退旧版首个已出图分镜）。 */
function resolvePagePreviewUrl(page: ComicPageDraft): string | undefined {
  return page.aiPage?.generatedPageImage?.url
    || page.panels.find(panel => panel.image?.url)?.image?.url;
}

const PANEL_INSET_COLOR = '#d97706';
const ADD_MENU_WIDTH = 124;
const ADD_MENU_GAP = 4;
const ADD_MENU_MARGIN = 8;
const ADD_MENU_ESTIMATED_HEIGHT = 132;

/**
 * 左侧页条与顶栏页面弹层共用的整页缩略图：
 * 按真实图层栈顺序、显隐、不透明度与混合模式渲染分格/底图、手绘、图片层、气泡与台词、文字与贴纸，
 * 与主画布/导出保持同一套几何与字体模型。
 */
export const ComicPageThumbVisual: React.FC<{ page: ComicPageDraft }> = memo(({ page }) => {
  const syncedPage = useMemo(() => syncComicLayerStack(page), [page]);
  const pageW = page.width;
  const pageH = page.height;
  const isMonoThumb = page.colorMode === 'monochrome';
  const isFlashbackThumb = page.aiPage?.gutterStyle === 'black-flashback';
  const isDarkThumbSurface = isFlashbackThumb || page.backgroundColor?.toLowerCase() === '#0f172a';
  const thumbBg = page.backgroundColor || '#ffffff';
  const halftoneId = `comic-thumb-halftone-${page.id}`;
  const halftoneSize = Math.max(24, pageW * 0.02);
  const halftoneFill = isDarkThumbSurface ? '#e5e7eb' : '#475569';
  const halftoneOpacity = isDarkThumbSurface ? 0.28 : 0.26;

  const sortedPanels = useMemo(
    () => [...page.panels].sort((a, b) => a.zIndex - b.zIndex),
    [page.panels],
  );
  const layerStack = syncedPage.layerStack || [];
  const drawingMap = useMemo(
    () => new Map((syncedPage.drawingLayers || []).map(layer => [layer.id, layer])),
    [syncedPage.drawingLayers],
  );
  const bubbleMap = useMemo(() => new Map(syncedPage.bubbles.map(item => [item.id, item])), [syncedPage.bubbles]);
  const textMap = useMemo(() => new Map(syncedPage.texts.map(item => [item.id, item])), [syncedPage.texts]);
  const stickerMap = useMemo(() => new Map(syncedPage.stickers.map(item => [item.id, item])), [syncedPage.stickers]);
  const imageLayerMap = useMemo(
    () => new Map((syncedPage.imageLayers || []).map(item => [item.id, item])),
    [syncedPage.imageLayers],
  );
  const pageImageUrl = page.aiPage?.generatedPageImage?.url || '';
  const hasPageImage = Boolean(pageImageUrl);
  const isAiFreeLayout = page.aiPage?.layoutLockMode === 'txt2img';

  const artwork = (
    <svg
      viewBox={`0 0 ${pageW} ${pageH}`}
      className="h-full w-full"
      style={{ backgroundColor: thumbBg }}
      data-layout-mode={isAiFreeLayout ? 'free' : 'locked'}
      aria-hidden="true"
    >
      <defs>
        {isMonoThumb && (
          <pattern id={halftoneId} width={halftoneSize} height={halftoneSize} patternUnits="userSpaceOnUse" patternTransform="rotate(15)">
            <circle cx={halftoneSize * 0.25} cy={halftoneSize * 0.25} r={halftoneSize * 0.11} fill={halftoneFill} fillOpacity={halftoneOpacity} />
          </pattern>
        )}
        {!hasPageImage && sortedPanels.filter(panel => panel.image?.url).map(panel => (
          <clipPath key={panel.id} id={`comic-strip-clip-${page.id}-${panel.id}`}>
            <polygon points={panel.points.map(p => `${p.x * pageW},${p.y * pageH}`).join(' ')} />
          </clipPath>
        ))}
      </defs>

      {page.paperPresetId === 'manga-spread' && (
        <line x1={pageW / 2} y1={0} x2={pageW / 2} y2={pageH} stroke="#94a3b8" strokeWidth={2} strokeDasharray="10 8" opacity={0.55} />
      )}

      {layerStack.map(layerNode => {
        if (layerNode.kind === 'group') return null;
        const eff = resolveEffectiveLayerProps(layerNode, layerStack);
        if (!eff.visible || eff.opacity <= 0) return null;
        const layerStyle: React.CSSProperties = {
          opacity: eff.opacity,
          mixBlendMode: blendModeToCss(eff.blendMode),
        };

        if (layerNode.kind === 'panels') {
          return (
            <g key={layerNode.id} style={layerStyle}>
              {hasPageImage && (
                <image
                  href={pageImageUrl}
                  x={0}
                  y={0}
                  width={pageW}
                  height={pageH}
                  preserveAspectRatio="xMidYMid slice"
                />
              )}
              {!hasPageImage && sortedPanels.map(panel => {
                if (panel.points.length < 3) return null;
                const bounds = getPanelBoundingBox(panel.points, pageW, pageH);
                const pts = panel.points.map(p => `${p.x * pageW},${p.y * pageH}`).join(' ');
                const clipId = `comic-strip-clip-${page.id}-${panel.id}`;
                const hasImage = Boolean(panel.image?.url);
                const imgW = panel.image?.width || bounds.width;
                const imgH = panel.image?.height || bounds.height;
                const coverScale = Math.max(bounds.width / Math.max(1, imgW), bounds.height / Math.max(1, imgH)) * (panel.image?.scale || 1);
                const drawW = imgW * coverScale;
                const drawH = imgH * coverScale;
                const drawX = bounds.cx - drawW / 2 + (panel.image?.offsetX || 0) * bounds.width;
                const drawY = bounds.cy - drawH / 2 + (panel.image?.offsetY || 0) * bounds.height;
                const outline = isAiFreeLayout || panel.borderWidth > 0
                  ? panelFramePath(panel.points, pageW, pageH, panel.rotation)
                  : '';
                return (
                  <g
                    key={panel.id}
                    transform={panel.rotation ? `rotate(${panel.rotation} ${bounds.cx} ${bounds.cy})` : undefined}
                  >
                    <polygon
                      points={pts}
                      fill={isAiFreeLayout
                        ? (panel.inset ? PANEL_INSET_COLOR : COMIC_ACCENT_COLOR)
                        : (panel.backgroundColor || '#f8fafc')}
                      fillOpacity={isAiFreeLayout ? (isDarkThumbSurface ? 0.15 : 0.06) : undefined}
                    />
                    {isMonoThumb && !hasImage && !isAiFreeLayout && (
                      <polygon
                        points={pts}
                        fill={`url(#${halftoneId})`}
                        stroke="none"
                        data-halftone-thumb="panel"
                      />
                    )}
                    {hasImage && panel.image && (
                      <g clipPath={`url(#${clipId})`}>
                        <image
                          href={panel.image.url}
                          x={drawX}
                          y={drawY}
                          width={drawW}
                          height={drawH}
                          preserveAspectRatio="xMidYMid slice"
                        />
                      </g>
                    )}
                    {outline && isAiFreeLayout && (
                      <path
                        d={outline}
                        fill="none"
                        stroke={panel.inset ? PANEL_INSET_COLOR : COMIC_ACCENT_COLOR}
                        strokeOpacity={isDarkThumbSurface ? 0.85 : 0.72}
                        strokeWidth={Math.max(4, Math.round(pageW * 0.006))}
                        strokeDasharray={`${Math.max(16, Math.round(pageW * 0.022))} ${Math.max(11, Math.round(pageW * 0.015))}`}
                        strokeLinejoin="miter"
                      />
                    )}
                    {outline && !isAiFreeLayout && (
                      <path
                        d={outline}
                        fill="none"
                        stroke={resolveComicFrameColor(panel.borderColor, isFlashbackThumb)}
                        strokeWidth={Math.max(4, panel.borderWidth * 1.5)}
                        strokeLinejoin="miter"
                      />
                    )}
                  </g>
                );
              })}
              {page.aiPage?.breakoutLayers?.map(layer => {
                if (layer.visible === false || !layer.imageUrl) return null;
                const panel = page.panels.find(item => item.id === layer.homePanelId);
                return panel && (
                  <ComicBreakoutArtwork
                    key={layer.id}
                    layer={layer}
                    panel={panel}
                    pageW={pageW}
                    pageH={pageH}
                    thumbnail
                  />
                );
              })}
            </g>
          );
        }

        if (layerNode.kind === 'drawing' && layerNode.refId) {
          const drawingLayer = drawingMap.get(layerNode.refId);
          if (!drawingLayer || drawingLayer.strokes.length === 0) return null;
          return (
            <g key={layerNode.id} style={layerStyle}>
              <DrawingLayerCanvas
                strokes={drawingLayer.strokes}
                pageW={pageW}
                pageH={pageH}
                opacity={1}
                blendMode="normal"
              />
            </g>
          );
        }

        if (layerNode.kind === 'image' && layerNode.refId) {
          const imgLayer = imageLayerMap.get(layerNode.refId);
          if (!imgLayer) return null;
          const cx = imgLayer.x * pageW;
          const cy = imgLayer.y * pageH;
          const w = imgLayer.width * pageW;
          const h = imgLayer.height * pageH;
          const flipTransform = (imgLayer.flipX || imgLayer.flipY)
            ? `translate(${cx} ${cy}) scale(${imgLayer.flipX ? -1 : 1} ${imgLayer.flipY ? -1 : 1}) translate(${-cx} ${-cy})`
            : undefined;
          return (
            <g key={layerNode.id} style={layerStyle}>
              <g transform={imgLayer.rotation ? `rotate(${imgLayer.rotation} ${cx} ${cy})` : undefined}>
                <g transform={flipTransform}>
                  <image
                    href={imgLayer.url}
                    x={cx - w / 2}
                    y={cy - h / 2}
                    width={w}
                    height={h}
                    preserveAspectRatio="none"
                  />
                </g>
              </g>
            </g>
          );
        }

        if (layerNode.kind === 'bubble' && layerNode.refId) {
          if (page.dialogueMode === 'ai-bubble') return null;
          const bubble = bubbleMap.get(layerNode.refId);
          if (!bubble) return null;
          const cx = bubble.x * pageW;
          const cy = bubble.y * pageH;
          const rx = (bubble.width * pageW) / 2;
          const ry = (bubble.height * pageH) / 2;
          const tx = bubble.tailX * pageW;
          const ty = bubble.tailY * pageH;
          const isTransparentFill = !bubble.fillColor || bubble.fillColor === 'transparent';
          const strokeColor = bubble.strokeWidth > 0 ? bubble.strokeColor : 'none';
          const strokeW = bubble.strokeWidth;
          let localTx = tx;
          let localTy = ty;
          if (bubble.rotation) {
            const rad = (-bubble.rotation * Math.PI) / 180;
            const dx = tx - cx;
            const dy = ty - cy;
            localTx = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
            localTy = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
          }
          const hasCustomImage = Boolean(bubble.customImageUrl);
          const model = buildComicBubbleRenderModel(cx, cy, rx, ry, bubble.shape, bubble.id, {
            enabled: !hasCustomImage && bubble.hasTail && !isTransparentFill,
            tx: localTx,
            ty: localTy,
          });
          const fontMeta = resolveComicFont(bubble.fontFamily);
          const textBox = resolveBubbleTextBox(bubble, cx, cy, rx, ry);
          const fittedSize = computeAutoFitFontSize(
            bubble.text,
            bubble.fontSize,
            textBox.width,
            textBox.height,
            bubble.writingMode,
          );
          const flipTransform = (bubble.flipX || bubble.flipY)
            ? `translate(${cx} ${cy}) scale(${bubble.flipX ? -1 : 1} ${bubble.flipY ? -1 : 1}) translate(${-cx} ${-cy})`
            : undefined;
          return (
            <g key={layerNode.id} style={layerStyle}>
              <g transform={bubble.rotation ? `rotate(${bubble.rotation} ${cx} ${cy})` : undefined}>
                {hasCustomImage ? (
                  <g transform={flipTransform}>
                    <image
                      href={bubble.customImageUrl}
                      x={cx - rx}
                      y={cy - ry}
                      width={rx * 2}
                      height={ry * 2}
                      preserveAspectRatio="none"
                    />
                  </g>
                ) : (
                  <>
                    {model.radialLines && strokeW > 0 && (
                      <g opacity={0.72}>
                        {model.radialLines.map((seg, idx) => (
                          <line
                            key={idx}
                            x1={seg.x1}
                            y1={seg.y1}
                            x2={seg.x2}
                            y2={seg.y2}
                            stroke={strokeColor}
                            strokeWidth={Math.max(1, strokeW * 0.42)}
                            strokeLinecap="round"
                          />
                        ))}
                      </g>
                    )}
                    {model.tailPath && strokeW > 0 && model.strokeBody && (
                      <path
                        d={model.tailPath}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={strokeW * 2}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    )}
                    {strokeW > 0 && model.strokeBody && (
                      <path
                        d={model.bodyPath}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isTransparentFill ? strokeW : strokeW * 2}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    )}
                    {model.tailPath && !isTransparentFill && (
                      <path d={model.tailPath} fill={bubble.fillColor} stroke="none" />
                    )}
                    {!isTransparentFill && (
                      <path d={model.bodyPath} fill={bubble.fillColor} stroke="none" />
                    )}
                    {model.trailPaths && model.trailPaths.map((tp, idx) => (
                      <g key={idx}>
                        {strokeW > 0 && (
                          <path d={tp} fill="none" stroke={strokeColor} strokeWidth={strokeW * 1.6} strokeLinejoin="round" />
                        )}
                        {!isTransparentFill && (
                          <path d={tp} fill={bubble.fillColor} stroke="none" />
                        )}
                      </g>
                    ))}
                    {model.overrunLines && strokeW > 0 && (
                      <g>
                        {model.overrunLines.map((seg, idx) => (
                          <line
                            key={idx}
                            x1={seg.x1}
                            y1={seg.y1}
                            x2={seg.x2}
                            y2={seg.y2}
                            stroke={strokeColor}
                            strokeWidth={Math.max(1.2, strokeW * 0.85)}
                            strokeLinecap="round"
                            opacity={0.92}
                          />
                        ))}
                      </g>
                    )}
                  </>
                )}
                {bubble.text && (
                  <foreignObject x={textBox.x} y={textBox.y} width={textBox.width} height={textBox.height}>
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        textAlign: 'center',
                        color: bubble.textColor,
                        fontFamily: fontMeta.cssFamily,
                        fontSize: `${fittedSize}px`,
                        fontWeight: fontMeta.defaultWeight,
                        lineHeight: 1.22,
                        writingMode: bubble.writingMode === 'vertical' ? 'vertical-rl' : 'horizontal-tb',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        overflow: 'hidden',
                        userSelect: 'none',
                      }}
                    >
                      {bubble.text}
                    </div>
                  </foreignObject>
                )}
              </g>
            </g>
          );
        }

        if (layerNode.kind === 'text' && layerNode.refId) {
          const item = textMap.get(layerNode.refId);
          if (!item || !item.text) return null;
          const cx = item.x * pageW;
          const cy = item.y * pageH;
          const fontMeta = resolveComicFont(item.fontFamily || 'impact');
          const displayLines = item.text.split('\n');
          const lineStep = item.fontSize * 1.22;
          const isVertical = item.writingMode === 'vertical';
          return (
            <g
              key={layerNode.id}
              style={layerStyle}
              transform={`translate(${cx} ${cy}) rotate(${item.rotation})`}
            >
              <text
                x={0}
                y={0}
                textAnchor="middle"
                dominantBaseline="central"
                fontFamily={fontMeta.cssFamily}
                fontSize={item.fontSize}
                fontWeight={resolveComicTextWeight(fontMeta, item.bold)}
                fill={item.color}
                stroke={item.strokeColor || undefined}
                strokeWidth={item.strokeColor ? Math.max(2, item.fontSize * 0.14) : 0}
                strokeLinejoin="round"
                paintOrder="stroke"
                style={{ writingMode: isVertical ? 'vertical-rl' : 'horizontal-tb' }}
              >
                {displayLines.length <= 1 ? displayLines[0] : displayLines.map((line, idx) => (
                  <tspan
                    key={idx}
                    x={isVertical ? ((displayLines.length - 1) * lineStep) / 2 - idx * lineStep : 0}
                    y={isVertical ? 0 : -((displayLines.length - 1) * lineStep) / 2 + idx * lineStep}
                  >
                    {line || ' '}
                  </tspan>
                ))}
              </text>
            </g>
          );
        }

        if (layerNode.kind === 'sticker' && layerNode.refId) {
          const sticker = stickerMap.get(layerNode.refId);
          if (!sticker) return null;
          return (
            <g key={layerNode.id} style={layerStyle}>
              {renderStickerSvg(sticker, pageW, pageH)}
            </g>
          );
        }

        return null;
      })}

    </svg>
  );
  return <span className="block h-full w-full overflow-hidden" data-safe-mode-canvas="true">{artwork}</span>;
});

/**
 * 左侧竖向作品组漫画滚动展示条：
 * - 直接浏览、切换、复制与移除本作品组内留存的漫画页（移出本组不影响全局生成历史原图）；
 * - 复用 Atelier 统一的 PressRevealSurface / ImageCardActions 图片悬浮操作与 ImageLightbox 大图查看器。
 */
export const ComicPageStrip: React.FC<ComicPageStripProps> = ({
  book,
  activePageId,
  notify,
  onSelectPage,
  onAddPage,
  onOpenInsertPage,
  onDuplicatePage,
  onDeletePage,
  onOpenBookshelf: _onOpenBookshelf,
}) => {
  useLanguage();
  const [lightboxPageId, setLightboxPageId] = useState<string | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [addMenuPosition, setAddMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);
  const addMenuPanelRef = useRef<HTMLDivElement>(null);
  const addMenuTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!addMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (addMenuRef.current?.contains(target) || addMenuPanelRef.current?.contains(target)) return;
      setAddMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAddMenuOpen(false);
    };
    const closeMenu = () => setAddMenuOpen(false);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('scroll', closeMenu, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
    };
  }, [addMenuOpen]);

  // 基于触发按钮定位 Portal 菜单，并夹紧视口左右与底部边界，避免被父级隔离层裁切。
  const updateAddMenuPosition = () => {
    const trigger = addMenuTriggerRef.current;
    if (!trigger || typeof window === 'undefined') return;
    const rect = trigger.getBoundingClientRect();
    const left = Math.max(
      ADD_MENU_MARGIN,
      Math.min(rect.right - ADD_MENU_WIDTH, window.innerWidth - ADD_MENU_WIDTH - ADD_MENU_MARGIN),
    );
    const below = rect.bottom + ADD_MENU_GAP;
    const above = rect.top - ADD_MENU_GAP - ADD_MENU_ESTIMATED_HEIGHT;
    const fitsBelow = below + ADD_MENU_ESTIMATED_HEIGHT <= window.innerHeight - ADD_MENU_MARGIN;
    const top = !fitsBelow && above >= ADD_MENU_MARGIN
      ? above
      : Math.max(ADD_MENU_MARGIN, Math.min(below, window.innerHeight - ADD_MENU_ESTIMATED_HEIGHT - ADD_MENU_MARGIN));
    setAddMenuPosition(previous => (previous && previous.top === top && previous.left === left ? previous : { top, left }));
  };
  const pages = book?.pages || [];

  const viewablePages = useMemo(
    () => pages
      .map((page, idx) => ({ page, idx, src: resolvePagePreviewUrl(page) }))
      .filter((item): item is { page: ComicPageDraft; idx: number; src: string } => Boolean(item.src)),
    [pages],
  );

  const lightboxIndex = lightboxPageId
    ? viewablePages.findIndex(item => item.page.id === lightboxPageId)
    : -1;
  const activeLightbox = lightboxIndex >= 0 ? viewablePages[lightboxIndex] : null;

  if (!book) return null;

  return (
    <>
      <aside
        aria-label={t('作品组漫画列表')}
        className="appearance-panel hidden h-full w-[136px] flex-none flex-col border-r border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 md:flex 2xl:w-[152px]"
      >
        {/* 顶栏：页面标题 + 数量 + 新建/导入图标按钮（页条开关固定在顶栏左侧） */}
        <div className="flex h-10 flex-none items-center gap-1.5 pl-3 pr-2">
          <span className="text-xs font-bold text-gray-800 dark:text-gray-100">{t('页面')}</span>
          <span className="text-micro tabular-nums text-gray-400">{pages.length}</span>
          <div className="ml-auto flex items-center gap-0.5">
            <div ref={addMenuRef} className="relative flex items-center">
              <button
                type="button"
                aria-label={t('新建页')}
                title={t('新建页')}
                onClick={() => onAddPage(book.id)}
                className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                ref={addMenuTriggerRef}
                type="button"
                aria-label={t('选择新建页样式')}
                title={t('选择新建页样式')}
                aria-haspopup="menu"
                aria-expanded={addMenuOpen}
                onClick={() => {
                  if (addMenuOpen) {
                    setAddMenuOpen(false);
                    return;
                  }
                  updateAddMenuPosition();
                  setAddMenuOpen(true);
                }}
                className="-ml-0.5 inline-flex h-7 w-4 flex-none items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
              >
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              </button>
              {addMenuOpen && addMenuPosition && typeof document !== 'undefined' && createPortal(
                <div
                  ref={addMenuPanelRef}
                  role="menu"
                  aria-label={t('新建页样式')}
                  style={{ top: addMenuPosition.top, left: addMenuPosition.left, width: ADD_MENU_WIDTH }}
                  className="fixed z-[2100] flex flex-col gap-0.5 rounded-xl border border-gray-200 bg-white p-1 shadow-xl dark:border-gray-800 dark:bg-gray-900"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { onAddPage(book.id, { layout: 'classic-4-121' }); setAddMenuOpen(false); }}
                    className="rounded-lg px-2 py-1.5 text-left text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
                  >
                    {t('经典四格')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { onAddPage(book.id, { layout: 'single-frame' }); setAddMenuOpen(false); }}
                    className="rounded-lg px-2 py-1.5 text-left text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
                  >
                    {t('满框底格')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { onAddPage(book.id, { layout: 'blank' }); setAddMenuOpen(false); }}
                    className="rounded-lg px-2 py-1.5 text-left text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
                  >
                    {t('空白画布')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { onAddPage(book.id, { paperPresetId: 'manga-spread' }); setAddMenuOpen(false); }}
                    className="rounded-lg px-2 py-1.5 text-left text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
                  >
                    {t('跨页横版')}
                  </button>
                </div>,
                document.body,
              )}
            </div>
            {onOpenInsertPage && (
              <button
                type="button"
                aria-label={t('导入插页')}
                title={t('导入外部图片或历史成图，统一调整画幅后作为插页/封面')}
                onClick={() => onOpenInsertPage(book.id)}
                className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* 竖向滚动缩略图列表 */}
        <div className="comic-scroll-area min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-2">
          {pages.map((page, index) => {
            const isActive = page.id === activePageId;
            const previewUrl = resolvePagePreviewUrl(page);
            const pageNum = String(index + 1).padStart(2, '0');
            const pageTag = `P${pageNum}`;
            return (
              <PressRevealSurface
                key={page.id}
                as="article"
                className={`group relative rounded-xl border p-1.5 transition-colors ${isActive ? 'border-indigo-300 ring-2 ring-indigo-500/15 dark:border-indigo-700' : 'border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700'}`}
              >
                <button
                  type="button"
                  aria-label={t('切换到 {0}', [pageTag])}
                  aria-current={isActive ? 'page' : undefined}
                  data-agent-action="browse"
                  className="block w-full cursor-pointer overflow-hidden rounded-lg border-0 bg-white p-0 text-left ring-1 ring-black/5 focus-visible:outline-offset-[-3px] dark:bg-gray-900"
                  style={{ aspectRatio: `${page.width} / ${page.height}` }}
                  onClick={() => onSelectPage(book.id, page.id)}
                >
                  <ComicPageThumbVisual page={page} />
                </button>

                {/* 缩略图下方：页码 + 悬停操作 */}
                <div className="mt-1 flex h-5 items-center px-0.5">
                  <span className={`text-micro font-semibold tabular-nums ${isActive ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-400'}`}>
                    {pageNum}
                  </span>
                  <div className="ml-auto flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                    {previewUrl && (
                      <button
                        type="button"
                        aria-label={t('放大查看 {0}', [page.title || `P${pageNum}`])}
                        title={t('放大查看原图')}
                        onClick={event => {
                          event.stopPropagation();
                          setLightboxPageId(page.id);
                        }}
                        className="inline-flex h-5 w-5 items-center justify-center rounded text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                      >
                        <Maximize2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={t('复制 {0}', [page.title || `P${pageNum}`])}
                      title={t('复制此页')}
                      onClick={event => {
                        event.stopPropagation();
                        onDuplicatePage(book.id, page.id);
                      }}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    </button>
                    {pages.length > 1 && (
                      <button
                        type="button"
                        aria-label={t('从作品组移除 {0}', [page.title || `P${pageNum}`])}
                        title={t('从本作品组移除（历史记录原图保留）')}
                        onClick={event => {
                          event.stopPropagation();
                          onDeletePage(book.id, page.id);
                        }}
                        className="inline-flex h-5 w-5 items-center justify-center rounded text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/35 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </PressRevealSurface>
            );
          })}
        </div>

      </aside>

      {/* 复用 Atelier 大图预览查看器（带缩放、下载、复制、翻页） */}
      {activeLightbox && (
        <ImageLightbox
          src={activeLightbox.src}
          alt={activeLightbox.page.title || `P${activeLightbox.idx + 1}`}
          filename={`${activeLightbox.page.title || `comic-p${activeLightbox.idx + 1}`}.png`}
          notify={notify}
          pager={viewablePages.length > 1 ? {
            index: lightboxIndex,
            count: viewablePages.length,
            onChange: next => {
              const target = viewablePages[next];
              if (target) setLightboxPageId(target.page.id);
            },
          } : undefined}
          onClose={() => setLightboxPageId(null)}
        />
      )}
    </>
  );
};

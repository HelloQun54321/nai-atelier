import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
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
import { planComicAiZones } from '../../services/comic/comicAiPageEngine';
import { getPanelBoundingBox } from '../../services/comic/comicGeometry';
import { resolveEffectiveLayerProps, syncComicLayerStack } from '../../services/comic/comicLayers';
import { getGuidePanelPolygon } from '../../services/comic/comicLayoutTemplateRenderer';
import type { ComicBubbleShape, ComicNewPageOptions, ComicPageDraft } from '../../services/comic/comicTypes';
import { ImageLightbox } from '../ImageLightbox';
import { PressRevealSurface } from '../PressRevealSurface';
import { blendModeToCss, DrawingLayerCanvas, renderStickerSvg } from './ComicCanvasArtwork';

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

/** 提取某页可直接在大图查看器里展示的已生成原图（AI 整页优先，其次首个已出图分镜）。 */
function resolvePagePreviewUrl(page: ComicPageDraft): string | undefined {
  if (page.creationMode === 'ai-page' && page.aiPage.generatedPageImage?.url) {
    return page.aiPage.generatedPageImage.url;
  }
  return page.panels.find(panel => panel.image?.url)?.image?.url;
}

const PANEL_INSET_COLOR = '#d97706';

/**
 * 左侧页条与顶栏页面弹层共用的整页缩略图：
 * 按真实图层栈顺序、显隐、不透明度与混合模式渲染分格/底图、手绘、图片层、气泡与台词、文字、
 * 贴纸、AI 引导格（含叠框白边）、破格前景块与 AI 气泡锚点，与主画布/导出保持同一套几何与字体模型。
 */
export const ComicPageThumbVisual: React.FC<{ page: ComicPageDraft }> = memo(({ page }) => {
  const syncedPage = useMemo(() => syncComicLayerStack(page), [page]);
  const pageW = page.width;
  const pageH = page.height;
  const isAiPage = page.creationMode === 'ai-page';
  const aiPage = page.aiPage;
  const isMonoThumb = page.colorMode === 'monochrome';
  const isFlashbackThumb = isAiPage
    ? aiPage.gutterStyle === 'black-flashback'
    : page.backgroundColor?.toLowerCase() === '#0f172a';
  const isDarkThumbSurface = isAiPage && isFlashbackThumb;
  const thumbBg = isAiPage && isFlashbackThumb && !aiPage.generatedPageImage?.url
    ? '#08080a'
    : page.backgroundColor || '#ffffff';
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

  const hasAiGenerated = Boolean(aiPage.generatedPageImage?.url)
    || Boolean(aiPage.zoneImages?.['0']?.url || aiPage.zoneImages?.['1']?.url);
  const showAiGuides = isAiPage && (aiPage.showGuideOverlay || !aiPage.generatedPageImage?.url);
  const showAiAnchorBubbles = isAiPage && (aiPage.showGuideOverlay || !aiPage.generatedPageImage?.url);
  const aiZonePlan = useMemo(
    () => (isAiPage && !aiPage.generatedPageImage?.url
      && (aiPage.zoneImages?.['0']?.url || aiPage.zoneImages?.['1']?.url)
      ? planComicAiZones(page)
      : null),
    [isAiPage, aiPage, page],
  );
  const orderedGuidePanels = useMemo(
    () => (isAiPage
      ? [
        ...aiPage.guidePanels.filter(gp => !gp.inset),
        ...aiPage.guidePanels.filter(gp => gp.inset),
      ]
      : []),
    [isAiPage, aiPage.guidePanels],
  );
  const aiBubbleAnchors = useMemo(
    () => (showAiAnchorBubbles ? aiPage.anchors.filter(anchor => anchor.enabled && anchor.kind === 'bubble') : []),
    [showAiAnchorBubbles, aiPage.anchors],
  );

  return (
    <svg
      viewBox={`0 0 ${pageW} ${pageH}`}
      className="h-full w-full"
      style={{ backgroundColor: thumbBg }}
      aria-hidden="true"
    >
      <defs>
        {isMonoThumb && (
          <pattern id={halftoneId} width={halftoneSize} height={halftoneSize} patternUnits="userSpaceOnUse" patternTransform="rotate(15)">
            <circle cx={halftoneSize * 0.25} cy={halftoneSize * 0.25} r={halftoneSize * 0.11} fill={halftoneFill} fillOpacity={halftoneOpacity} />
          </pattern>
        )}
        {!isAiPage && sortedPanels.map(panel => (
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
          if (isAiPage) {
            const displayBaseUrl = aiPage.generatedPageImage?.url;
            const isFlashbackGuide = aiPage.gutterStyle === 'black-flashback';
            return (
              <g key={layerNode.id} style={layerStyle}>
                {displayBaseUrl ? (
                  <image
                    href={displayBaseUrl}
                    x={0}
                    y={0}
                    width={pageW}
                    height={pageH}
                    preserveAspectRatio="xMidYMid slice"
                  />
                ) : (
                  aiZonePlan?.zones.map(zone => {
                    const savedZone = aiPage.zoneImages?.[String(zone.zoneIndex) as '0' | '1'];
                    if (!savedZone?.url) return null;
                    return (
                      <image
                        key={zone.zoneIndex}
                        href={savedZone.url}
                        x={zone.rect.x * pageW}
                        y={zone.rect.y * pageH}
                        width={zone.rect.width * pageW}
                        height={zone.rect.height * pageH}
                        preserveAspectRatio="xMidYMid slice"
                      />
                    );
                  })
                )}
                {showAiGuides && (
                  <g>
                    {orderedGuidePanels.map(gp => {
                      const poly = getGuidePanelPolygon(gp);
                      const bounds = getPanelBoundingBox(poly, pageW, pageH);
                      const pointsAttr = poly.map(pt => `${(pt.x * pageW).toFixed(1)},${(pt.y * pageH).toFixed(1)}`).join(' ');
                      const baseFill = hasAiGenerated
                        ? 'rgba(99, 102, 241, 0.06)'
                        : (gp.fillColor?.trim() || (isFlashbackGuide ? '#3f4552' : '#eef1f6'));
                      const strokeColor = gp.inset
                        ? PANEL_INSET_COLOR
                        : isMonoThumb
                          ? (isFlashbackGuide ? '#e5e7eb' : '#4b5563')
                          : (isFlashbackGuide ? '#e2e8f0' : 'var(--color-indigo-500, #6366f1)');
                      const strokeWidth = aiPage.layoutLockMode !== 'txt2img' && !gp.borderless ? 4 : 2.5;
                      return (
                        <g key={gp.id}>
                          {gp.inset && !hasAiGenerated && (
                            <polygon
                              points={pointsAttr}
                              fill="none"
                              stroke="#ffffff"
                              strokeWidth={14}
                              strokeLinejoin="miter"
                            />
                          )}
                          <polygon
                            points={pointsAttr}
                            fill={baseFill}
                            stroke={strokeColor}
                            strokeOpacity={hasAiGenerated ? 0.72 : (gp.borderless ? 0.55 : 0.78)}
                            strokeWidth={Math.max(strokeWidth, 4)}
                            strokeDasharray={gp.borderless ? '8 6' : (aiPage.layoutLockMode !== 'txt2img' && !hasAiGenerated ? undefined : '10 6')}
                          />
                          {isMonoThumb && !hasAiGenerated && (
                            <polygon
                              points={pointsAttr}
                              fill={`url(#${halftoneId})`}
                              stroke="none"
                              data-halftone-thumb="guide"
                            />
                          )}
                          {gp.speedlines && !hasAiGenerated && (
                            <g opacity={0.35} stroke={isFlashbackGuide ? '#e5e7eb' : '#475569'} strokeWidth={1.4}>
                              {Array.from({ length: 16 }).map((_, rayIdx) => {
                                const ang = (rayIdx / 16) * Math.PI * 2;
                                const r1 = Math.min(bounds.width, bounds.height) * 0.22;
                                const r2 = Math.min(bounds.width, bounds.height) * 0.46;
                                return (
                                  <line
                                    key={rayIdx}
                                    x1={bounds.cx + Math.cos(ang) * r1}
                                    y1={bounds.cy + Math.sin(ang) * r1}
                                    x2={bounds.cx + Math.cos(ang) * r2}
                                    y2={bounds.cy + Math.sin(ang) * r2}
                                  />
                                );
                              })}
                            </g>
                          )}
                        </g>
                      );
                    })}
                    {(aiPage.breakoutZones || []).map((bz, idx) => {
                      const bx = bz.x * pageW;
                      const by = bz.y * pageH;
                      const bw = bz.width * pageW;
                      const bh = bz.height * pageH;
                      return (
                        <g key={`breakout-thumb-${bz.id}`}>
                          <rect
                            x={bx}
                            y={by}
                            width={bw}
                            height={bh}
                            rx={16}
                            fill={hasAiGenerated ? 'rgba(244, 63, 94, 0.08)' : (bz.tintColor?.trim() || 'rgba(182, 185, 192, 0.85)')}
                            stroke="#ffffff"
                            strokeWidth={12}
                            strokeLinejoin="round"
                          />
                          <rect
                            x={bx}
                            y={by}
                            width={bw}
                            height={bh}
                            rx={16}
                            fill="none"
                            stroke="#f43f5e"
                            strokeWidth={2.5}
                            strokeDasharray="10 5"
                          />
                          <rect x={bx + 10} y={by + 10} width={108} height={26} rx={6} fill="rgba(225, 29, 72, 0.92)" />
                          <text x={bx + 64} y={by + 23} textAnchor="middle" dominantBaseline="central" fontSize={14} fontWeight={700} fill="#ffffff">
                            {t('破格前景')} {idx + 1}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                )}
              </g>
            );
          }
          return (
            <g key={layerNode.id} style={layerStyle}>
              {sortedPanels.map(panel => {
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
                const isInsetOutline = Boolean(panel.inset);
                return (
                  <g
                    key={panel.id}
                    transform={panel.rotation ? `rotate(${panel.rotation} ${bounds.cx} ${bounds.cy})` : undefined}
                  >
                    <polygon points={pts} fill={panel.backgroundColor || '#f8fafc'} />
                    {isMonoThumb && !hasImage && (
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
                    {(isInsetOutline || panel.borderWidth > 0) && (
                      <polygon
                        points={pts}
                        fill="none"
                        stroke={isInsetOutline ? PANEL_INSET_COLOR : (panel.borderColor || '#111827')}
                        strokeWidth={isInsetOutline && panel.borderWidth === 0
                          ? Math.max(6, pageW * 0.008)
                          : Math.max(4, panel.borderWidth * 1.5)}
                        strokeDasharray={isInsetOutline && panel.borderWidth === 0 ? '12 8' : undefined}
                        strokeLinejoin="miter"
                      />
                    )}
                  </g>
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

      {showAiAnchorBubbles && aiBubbleAnchors.map(anchor => {
        const cx = anchor.x * pageW;
        const cy = anchor.y * pageH;
        const rx = ((anchor.bubbleWidth ?? 0.24) * pageW) / 2;
        const ry = ((anchor.bubbleHeight ?? 0.14) * pageH) / 2;
        const shape = (anchor.bubbleShape || 'soft') as ComicBubbleShape;
        const writingMode = anchor.bubbleWritingMode || 'vertical';
        const model = buildComicBubbleRenderModel(cx, cy, rx, ry, shape, `ai-anchor-${anchor.id}`);
        const textVal = anchor.bubbleText?.trim() || '';
        const fittedSize = computeAutoFitFontSize(
          textVal || t('台词'),
          anchor.bubbleFontSize ?? 20,
          rx * 1.5,
          ry * 1.5,
          writingMode,
        );
        return (
          <g key={`thumb-ai-bubble-${anchor.id}`} opacity={0.88}>
            <path
              d={model.bodyPath}
              fill="rgba(255, 251, 235, 0.94)"
              stroke={PANEL_INSET_COLOR}
              strokeWidth={2.5}
              strokeDasharray="8 5"
              strokeLinejoin="round"
            />
            <foreignObject x={cx - rx * 0.78} y={cy - ry * 0.78} width={rx * 1.56} height={ry * 1.56}>
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  color: textVal ? '#111827' : '#78350f',
                  fontSize: `${fittedSize}px`,
                  fontWeight: 700,
                  lineHeight: 1.22,
                  writingMode: writingMode === 'vertical' ? 'vertical-rl' : 'horizontal-tb',
                  wordBreak: 'break-word',
                  overflow: 'hidden',
                  userSelect: 'none',
                }}
              >
                {textVal || t('台词')}
              </div>
            </foreignObject>
          </g>
        );
      })}
    </svg>
  );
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
  const addMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!addMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(event.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAddMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [addMenuOpen]);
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
                type="button"
                aria-label={t('选择新建页样式')}
                title={t('选择新建页样式')}
                aria-haspopup="menu"
                aria-expanded={addMenuOpen}
                onClick={() => setAddMenuOpen(open => !open)}
                className="-ml-0.5 inline-flex h-7 w-4 flex-none items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
              >
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              </button>
              {addMenuOpen && (
                <div
                  role="menu"
                  aria-label={t('新建页样式')}
                  className="absolute right-0 top-full z-[2100] mt-1 flex w-[124px] flex-col gap-0.5 rounded-xl border border-gray-200 bg-white p-1 shadow-xl dark:border-gray-800 dark:bg-gray-900"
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
                </div>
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
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-2">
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

import { downloadFile } from '../fileDownload';
import { formatLocalExportStamp } from '../exportOrganization';
import { t } from '../i18n';
import { localHistory } from '../localHistory';
import { resolveBubbleTextBox } from './comicAssets';
import { panelFrameSegments, resolveComicFrameColor } from './comicBleed.mjs';
import { drawComicBreakout } from './comicBreakoutRenderer';
import {
  buildComicBubbleRenderModel,
  computeAutoFitFontSize,
  drawComicBubbleOnCanvas,
  resolveComicFont,
  resolveComicTextWeight,
  seededUnit,
} from './comicArtwork';
import { ensureComicFontsReady } from './comicFonts';
import type { ComicBook } from './comicBookshelf';
import { getPanelBoundingBox } from './comicGeometry';
import {
  blendModeToCanvasOp,
  resolveEffectiveLayerProps,
  syncComicLayerStack,
} from './comicLayers';
import type {
  ComicExportFormat,
  ComicFontFamily,
  ComicPageDraft,
  ComicPanel,
  ComicStickerItem,
} from './comicTypes';

export interface ComicExportOptions {
  scale?: 1 | 2;
  format?: ComicExportFormat;
}

const loadImageElement = (url: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('加载分镜图片失败'));
  img.src = url;
});

const tracePanelPath = (ctx: CanvasRenderingContext2D, panel: ComicPanel, pageW: number, pageH: number) => {
  if (panel.points.length < 3) return;
  ctx.beginPath();
  panel.points.forEach((pt, idx) => {
    const px = pt.x * pageW;
    const py = pt.y * pageH;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
};

/** 格底与图片仍按完整多边形裁剪，只有框线在出血处断开。 */
const strokePanelFrame = (ctx: CanvasRenderingContext2D, panel: ComicPanel, page: ComicPageDraft) => {
  if (panel.borderWidth <= 0 || page.aiPage?.layoutLockMode === 'txt2img') return;
  const segments = panelFrameSegments(panel.points, page.width, page.height, panel.rotation);
  if (!segments.length) return;
  ctx.beginPath();
  for (const segment of segments) {
    const first = segment[0];
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < segment.length; i++) {
      const point = segment[i];
      if (point === first) ctx.closePath();
      else ctx.lineTo(point.x, point.y);
    }
  }
  ctx.strokeStyle = resolveComicFrameColor(panel.borderColor, page.aiPage?.gutterStyle === 'black-flashback');
  ctx.lineWidth = panel.borderWidth;
  ctx.lineJoin = 'miter';
  ctx.stroke();
};

// 竖排下需顺时针旋转 90° 的字符（括号、破折号、省略号、连接号与拉丁字母数字）
const VERTICAL_ROTATED_CHAR_RE = /^[「」『』（）()［］[\]【】《》〈〉〔〕｛｝{}—―─…⋯～~–=＝_<>A-Za-z0-9-]$/;
// 日/中文竖排位于字格右上角的顿号与句逗号
const VERTICAL_TOP_RIGHT_PUNCT_RE = /^[、。，．]$/;

const strokeAndFillText = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fontSize: number, strokeColor?: string) => {
  if (strokeColor) {
    ctx.lineWidth = Math.max(2, fontSize * 0.14);
    ctx.strokeStyle = strokeColor;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
  }
  ctx.fillText(text, x, y);
};

export const drawWrappedText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  maxWidth: number,
  maxHeight: number,
  fontSize: number,
  writingMode: 'horizontal' | 'vertical',
  color: string,
  strokeColor?: string,
  bold = false,
  fontFamily?: ComicFontFamily,
) => {
  const clean = text.trim();
  if (!clean) return;
  const fontMeta = resolveComicFont(fontFamily);
  const weight = resolveComicTextWeight(fontMeta, bold);
  ctx.save();
  ctx.font = `${weight} ${fontSize}px ${fontMeta.cssFamily}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (writingMode === 'vertical') {
    const colGap = fontSize * 1.22;
    const charStep = fontSize * 1.05;
    const maxCharsPerCol = Math.max(1, Math.floor(maxHeight / charStep));
    const paragraphs = clean.split('\n');
    const columns: string[][] = [];
    for (const para of paragraphs) {
      const chars = Array.from(para);
      if (!chars.length) { columns.push([]); continue; }
      for (let i = 0; i < chars.length; i += maxCharsPerCol) {
        columns.push(chars.slice(i, i + maxCharsPerCol));
      }
    }
    const totalW = Math.max(0, columns.length - 1) * colGap;
    columns.forEach((col, colIdx) => {
      // 日漫竖排从右往左排
      const x = cx + totalW / 2 - colIdx * colGap;
      const colH = Math.max(0, col.length - 1) * charStep;
      col.forEach((ch, rowIdx) => {
        const y = cy - colH / 2 + rowIdx * charStep;
        if (VERTICAL_ROTATED_CHAR_RE.test(ch)) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(Math.PI / 2);
          strokeAndFillText(ctx, ch, 0, 0, fontSize, strokeColor);
          ctx.restore();
          return;
        }
        if (VERTICAL_TOP_RIGHT_PUNCT_RE.test(ch)) {
          strokeAndFillText(ctx, ch, x + fontSize * 0.28, y - fontSize * 0.28, fontSize, strokeColor);
          return;
        }
        const metrics = typeof ctx.measureText === 'function' ? ctx.measureText(ch) : undefined;
        const ascent = metrics?.actualBoundingBoxAscent;
        const descent = metrics?.actualBoundingBoxDescent;
        if (typeof ascent === 'number' && typeof descent === 'number' && Number.isFinite(ascent) && Number.isFinite(descent) && (ascent > 0 || descent > 0)) {
          ctx.save();
          ctx.textBaseline = 'alphabetic';
          strokeAndFillText(ctx, ch, x, y + (ascent - descent) / 2, fontSize, strokeColor);
          ctx.restore();
        } else {
          strokeAndFillText(ctx, ch, x, y, fontSize, strokeColor);
        }
      });
    });
    ctx.restore();
    return;
  }

  const lines: string[] = [];
  for (const para of clean.split('\n')) {
    let line = '';
    for (const ch of Array.from(para)) {
      const candidate = line + ch;
      if (line && ctx.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = ch;
      } else {
        line = candidate;
      }
    }
    if (line || para === '') lines.push(line);
  }
  const lineH = fontSize * 1.22;
  const totalH = Math.max(0, lines.length - 1) * lineH;
  lines.forEach((line, idx) => {
    const y = cy - totalH / 2 + idx * lineH;
    strokeAndFillText(ctx, line, cx, y, fontSize, strokeColor);
  });
  ctx.restore();
};

export const drawSticker = (ctx: CanvasRenderingContext2D, sticker: ComicStickerItem, pageW: number, pageH: number) => {
  const cx = sticker.x * pageW;
  const cy = sticker.y * pageH;
  const w = sticker.width * pageW;
  const h = sticker.height * pageH;
  const r = Math.min(w, h) / 2;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((sticker.rotation * Math.PI) / 180);
  // 与外层图层/编组 globalAlpha 严格相乘（避免覆盖丢失父级不透明度或二次重复乘算）
  const baseAlpha = typeof ctx.globalAlpha === 'number' && Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
  const stickerAlpha = Number.isFinite(sticker.opacity) ? sticker.opacity : 1;
  ctx.globalAlpha = Math.max(0, Math.min(1, baseAlpha * stickerAlpha));
  ctx.strokeStyle = sticker.color;
  ctx.fillStyle = sticker.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (sticker.kind) {
    case 'speedlines': {
      const rays = 42;
      for (let i = 0; i < rays; i++) {
        const jitter = (seededUnit(sticker.id, i * 3) - 0.5) * 0.08;
        const a = (i / rays) * Math.PI * 2 + jitter;
        const inner = r * (0.42 + seededUnit(sticker.id, i * 3 + 1) * 0.24);
        const halfSpread = 0.012 + seededUnit(sticker.id, i * 3 + 2) * 0.022;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a - halfSpread) * (w * 0.54), Math.sin(a - halfSpread) * (h * 0.54));
        ctx.lineTo(Math.cos(a + halfSpread) * (w * 0.54), Math.sin(a + halfSpread) * (h * 0.54));
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'sweat': {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.92);
      ctx.bezierCurveTo(r * 0.58, -r * 0.08, r * 0.68, r * 0.88, 0, r * 0.88);
      ctx.bezierCurveTo(-r * 0.68, r * 0.88, -r * 0.58, -r * 0.08, 0, -r * 0.92);
      ctx.closePath();
      ctx.fillStyle = '#e0f2fe';
      ctx.fill();
      ctx.lineWidth = Math.max(2.5, r * 0.11);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.18, -r * 0.15);
      ctx.bezierCurveTo(-r * 0.34, r * 0.15, -r * 0.28, r * 0.52, -r * 0.04, r * 0.58);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2.5, r * 0.14);
      ctx.stroke();
      break;
    }
    case 'anger': {
      const d = r * 0.2;
      const e = r * 0.78;
      for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(sx * e, sy * r * 0.18);
        ctx.quadraticCurveTo(sx * d, sy * d, sx * r * 0.18, sy * e);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(5.5, r * 0.22);
        ctx.stroke();
        ctx.strokeStyle = sticker.color;
        ctx.lineWidth = Math.max(3, r * 0.13);
        ctx.stroke();
      }
      break;
    }
    case 'sparkle': {
      const drawFourStar = (scale: number) => {
        const s = r * scale;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.quadraticCurveTo(s * 0.09, -s * 0.09, s, 0);
        ctx.quadraticCurveTo(s * 0.09, s * 0.09, 0, s);
        ctx.quadraticCurveTo(-s * 0.09, s * 0.09, -s, 0);
        ctx.quadraticCurveTo(-s * 0.09, -s * 0.09, 0, -s);
        ctx.closePath();
        ctx.fill();
      };
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, r * 0.06);
      drawFourStar(0.95);
      ctx.save();
      ctx.translate(r * 0.56, -r * 0.56);
      drawFourStar(0.36);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(-r * 0.55, r * 0.52, Math.max(2, r * 0.09), 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'shock': {
      for (let i = -3; i <= 3; i++) {
        const x = i * (w * 0.12);
        const lenFactor = 0.72 + (Math.abs(i) % 2) * 0.22;
        const thick = Math.max(2, r * (0.045 + (3 - Math.abs(i)) * 0.015));
        ctx.beginPath();
        ctx.moveTo(x - thick, -h * 0.45 * lenFactor);
        ctx.lineTo(x + thick, -h * 0.45 * lenFactor);
        ctx.lineTo(x + (i % 2 ? 2 : -2), h * 0.46 * lenFactor);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'heart': {
      ctx.beginPath();
      ctx.moveTo(0, r * 0.78);
      ctx.bezierCurveTo(-r * 1.1, r * 0.12, -r * 0.95, -r * 0.85, 0, -r * 0.24);
      ctx.bezierCurveTo(r * 0.95, -r * 0.85, r * 1.1, r * 0.12, 0, r * 0.78);
      ctx.closePath();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2.5, r * 0.09);
      ctx.stroke();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r * 0.48, -r * 0.25);
      ctx.quadraticCurveTo(-r * 0.42, -r * 0.48, -r * 0.22, -r * 0.45);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2.2, r * 0.1);
      ctx.stroke();
      break;
    }
    case 'exclamation':
    case 'question': {
      ctx.rotate((-8 * Math.PI) / 180);
      ctx.font = `900 ${Math.round(r * 1.7)}px ${resolveComicFont('impact').cssFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(4, r * 0.22);
      ctx.strokeStyle = '#ffffff';
      const symbol = sticker.kind === 'exclamation' ? '!' : '?';
      ctx.strokeText(symbol, 0, 0);
      ctx.fillText(symbol, 0, 0);
      break;
    }
  }
  ctx.restore();
};

/** 将当前漫画页按 PS 图层栈顺序、不透明度与混合模式合成导出为高清 PNG/WebP Blob。 */
export const renderComicPageToBlob = async (
  rawPage: ComicPageDraft,
  options?: ComicExportOptions,
): Promise<Blob> => {
  const page = syncComicLayerStack(rawPage);
  const pageImageUrl = page.aiPage?.generatedPageImage?.url || '';
  const scale = options?.scale === 2 ? 2 : 1;
  const format: ComicExportFormat = options?.format === 'webp' ? 'webp' : 'png';
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(page.width * scale);
  canvas.height = Math.round(page.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    throw new Error('浏览器画布初始化失败');
  }
  if (scale !== 1) {
    ctx.scale(scale, scale);
  }

  let pooledDrawCanvas: HTMLCanvasElement | null = null;
  let pooledDrawCtx: CanvasRenderingContext2D | null = null;

  const releasePooledDrawCanvas = (): void => {
    if (pooledDrawCanvas) {
      pooledDrawCanvas.width = 0;
      pooledDrawCanvas.height = 0;
      pooledDrawCanvas = null;
      pooledDrawCtx = null;
    }
  };

  const acquirePooledDrawContext = (): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null => {
    if (!pooledDrawCanvas) {
      pooledDrawCanvas = document.createElement('canvas');
      pooledDrawCanvas.width = page.width;
      pooledDrawCanvas.height = page.height;
      pooledDrawCtx = pooledDrawCanvas.getContext('2d');
    }
    if (!pooledDrawCtx) return null;
    pooledDrawCtx.save();
    if (typeof pooledDrawCtx.setTransform === 'function') {
      pooledDrawCtx.setTransform(1, 0, 0, 1, 0, 0);
    }
    pooledDrawCtx.globalAlpha = 1;
    pooledDrawCtx.globalCompositeOperation = 'source-over';
    pooledDrawCtx.clearRect(0, 0, page.width, page.height);
    pooledDrawCtx.restore();
    return { canvas: pooledDrawCanvas, ctx: pooledDrawCtx };
  };

  try {
    // 确保内置/自定义漫画字体已完成目录同步与字重加载，避免跨页/书架直接导出时回退系统字体
    await ensureComicFontsReady([
      ...page.bubbles.map(b => b.fontFamily),
      ...page.texts.map(item => item.fontFamily || 'impact'),
    ]);

    // 纸张底色
    ctx.fillStyle = page.backgroundColor || '#ffffff';
    ctx.fillRect(0, 0, page.width, page.height);

    // 预加载分镜格图片、导入的图片图层与自定义气泡图片（同 URL 复用解码）
    const imageMap = new Map<string, HTMLImageElement>();
    const customImageMap = new Map<string, HTMLImageElement>();
    const customBubbleImageMap = new Map<string, HTMLImageElement>();
    const urlPromiseCache = new Map<string, Promise<HTMLImageElement>>();
    const loadImageCached = (url: string): Promise<HTMLImageElement> => {
      let pending = urlPromiseCache.get(url);
      if (!pending) {
        pending = loadImageElement(url);
        urlPromiseCache.set(url, pending);
      }
      return pending;
    };
    const pageImagePromise: Promise<HTMLImageElement | null> = pageImageUrl
      ? loadImageCached(pageImageUrl).catch(() => {
        // 整页成图加载失败时回退逐格导出
        return null;
      })
      : Promise.resolve(null);
    // 先加载整页成图；仅当没有整页成图或加载失败回退逐格渲染时才预加载逐格图片，避免多余网络/解码开销。
    const pageImage = await pageImagePromise;
    const hasUsablePageImage = Boolean(
      pageImage && pageImage.naturalWidth > 0 && pageImage.naturalHeight > 0,
    );
    await Promise.all([
      ...(hasUsablePageImage
        ? []
        : page.panels
          .filter(panel => panel.image?.url)
          .map(async panel => {
            try {
              const img = await loadImageCached(panel.image!.url);
              imageMap.set(panel.id, img);
            } catch {
              // 某张外链图片失败时不阻塞整页导出
            }
          })),
      ...(page.imageLayers || [])
        .filter(item => Boolean(item.url))
        .map(async item => {
          try {
            const img = await loadImageCached(item.url);
            customImageMap.set(item.id, img);
          } catch {
            // 忽略失效图片层
          }
        }),
      ...page.bubbles
        .filter(b => Boolean(b.customImageUrl))
        .map(async b => {
          try {
            const img = await loadImageCached(b.customImageUrl!);
            customBubbleImageMap.set(b.id, img);
          } catch {
            // 加载失败时回退为矢量气泡
          }
        }),
    ]);

    const stack = page.layerStack || [];
    const drawingMap = new Map((page.drawingLayers || []).map(d => [d.id, d]));
    const bubbleMap = new Map(page.bubbles.map(b => [b.id, b]));
    const textMap = new Map(page.texts.map(t => [t.id, t]));
    const stickerMap = new Map(page.stickers.map(s => [s.id, s]));
    const customImgItemMap = new Map((page.imageLayers || []).map(img => [img.id, img]));

    for (const node of stack) {
      if (node.kind === 'group') continue;
      const eff = resolveEffectiveLayerProps(node, stack);
      if (!eff.visible || eff.opacity <= 0) continue;

      ctx.save();
      ctx.globalAlpha = eff.opacity;
      ctx.globalCompositeOperation = blendModeToCanvasOp(eff.blendMode);

      if (node.kind === 'panels') {
        if (hasUsablePageImage && pageImage) {
          // 整页成图已烧入格线与矢量修边，按 cover 铺满整页，不再叠加逐格底色与黑框
          const coverScale = Math.max(page.width / pageImage.naturalWidth, page.height / pageImage.naturalHeight);
          const drawW = pageImage.naturalWidth * coverScale;
          const drawH = pageImage.naturalHeight * coverScale;
          ctx.drawImage(
            pageImage,
            (page.width - drawW) / 2,
            (page.height - drawH) / 2,
            drawW,
            drawH,
          );
        } else {
          const sortedPanels = [...page.panels].sort((a, b) => a.zIndex - b.zIndex);
          for (const panel of sortedPanels) {
            if (panel.points.length < 3) continue;
            const bounds = getPanelBoundingBox(panel.points, page.width, page.height);
            ctx.save();
            if (panel.rotation) {
              ctx.translate(bounds.cx, bounds.cy);
              ctx.rotate((panel.rotation * Math.PI) / 180);
              ctx.translate(-bounds.cx, -bounds.cy);
            }
            tracePanelPath(ctx, panel, page.width, page.height);
            ctx.fillStyle = panel.backgroundColor || '#ffffff';
            ctx.fill();

            const img = imageMap.get(panel.id);
            if (img && panel.image) {
              ctx.save();
              tracePanelPath(ctx, panel, page.width, page.height);
              ctx.clip();
              const coverScale = Math.max(bounds.width / img.naturalWidth, bounds.height / img.naturalHeight) * (panel.image.scale || 1);
              const drawW = img.naturalWidth * coverScale;
              const drawH = img.naturalHeight * coverScale;
              const drawX = bounds.cx - drawW / 2 + (panel.image.offsetX || 0) * bounds.width;
              const drawY = bounds.cy - drawH / 2 + (panel.image.offsetY || 0) * bounds.height;
              ctx.drawImage(img, drawX, drawY, drawW, drawH);
              ctx.restore();
            }

            strokePanelFrame(ctx, panel, page);
            ctx.restore();
          }
        }
        // 前景按数组顺序叠在底图与边框上，先于后期嵌字绘制。隐藏或已失去宿主的前景不请求图片。
        for (const layer of page.aiPage?.breakoutLayers ?? []) {
          if (layer.visible === false) continue;
          const panel = page.panels.find(item => item.id === layer.homePanelId);
          if (!panel) continue;
          const image = layer.imageUrl ? await loadImageCached(layer.imageUrl).catch(() => null) : null;
          if (!image || !image.naturalWidth || !image.naturalHeight) {
            throw new Error(t('破格前景加载失败，无法导出'));
          }
          drawComicBreakout(ctx, image, layer, panel, page.width, page.height, scale);
        }
        ctx.restore();
        continue;
      }

      if (node.kind === 'drawing' && node.refId) {
        const dl = drawingMap.get(node.refId);
        if (dl && dl.strokes.some(stroke => stroke.points.length > 0)) {
          // 复用单一离屏手绘画布，避免长条漫多手绘层重复分配 N 张整页 Canvas
          const pooled = acquirePooledDrawContext();
          if (pooled) {
            const { canvas: drawLayer, ctx: dctx } = pooled;
            for (const stroke of dl.strokes) {
              if (stroke.points.length === 0) continue;
              dctx.save();
              dctx.lineCap = 'round';
              dctx.lineJoin = 'round';
              dctx.lineWidth = stroke.size;
              if (stroke.tool === 'eraser') {
                dctx.globalCompositeOperation = 'destination-out';
                dctx.strokeStyle = 'rgba(0,0,0,1)';
              } else {
                dctx.globalCompositeOperation = 'source-over';
                dctx.globalAlpha = stroke.opacity;
                dctx.strokeStyle = stroke.color;
              }
              dctx.beginPath();
              stroke.points.forEach((pt, idx) => {
                const x = pt.x * page.width;
                const y = pt.y * page.height;
                if (idx === 0) dctx.moveTo(x, y);
                else dctx.lineTo(x, y);
              });
              if (stroke.points.length === 1) {
                dctx.lineTo(stroke.points[0].x * page.width + 0.1, stroke.points[0].y * page.height + 0.1);
              }
              dctx.stroke();
              dctx.restore();
            }
            ctx.drawImage(drawLayer, 0, 0);
          }
        }
        ctx.restore();
        continue;
      }

      if (node.kind === 'image' && node.refId) {
        const item = customImgItemMap.get(node.refId);
        const img = customImageMap.get(node.refId);
        if (item && img) {
          const cx = item.x * page.width;
          const cy = item.y * page.height;
          const w = item.width * page.width;
          const h = item.height * page.height;
          ctx.save();
          ctx.translate(cx, cy);
          if (item.rotation) {
            ctx.rotate((item.rotation * Math.PI) / 180);
          }
          if (item.flipX || item.flipY) {
            ctx.scale(item.flipX ? -1 : 1, item.flipY ? -1 : 1);
          }
          try {
            ctx.drawImage(img, -w / 2, -h / 2, w, h);
          } catch {
            // 忽略异常图片帧，保证其余图层正常导出
          }
          ctx.restore();
        }
        ctx.restore();
        continue;
      }

      if (node.kind === 'bubble' && node.refId) {
        if (page.dialogueMode === 'ai-bubble') {
          ctx.restore();
          continue;
        }
        const bubble = bubbleMap.get(node.refId);
        if (bubble) {
          const cx = bubble.x * page.width;
          const cy = bubble.y * page.height;
          const rx = (bubble.width * page.width) / 2;
          const ry = (bubble.height * page.height) / 2;
          const tx = bubble.tailX * page.width;
          const ty = bubble.tailY * page.height;
          const isTransparentFill = !bubble.fillColor || bubble.fillColor === 'transparent';
          const customBubbleImg = bubble.customImageUrl ? customBubbleImageMap.get(bubble.id) : undefined;

          ctx.save();
          let localTx = tx;
          let localTy = ty;
          if (bubble.rotation) {
            const rad = (-bubble.rotation * Math.PI) / 180;
            const dx = tx - cx;
            const dy = ty - cy;
            localTx = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
            localTy = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
            ctx.translate(cx, cy);
            ctx.rotate((bubble.rotation * Math.PI) / 180);
            ctx.translate(-cx, -cy);
          }

          let drewCustomBubble = false;
          if (customBubbleImg) {
            ctx.save();
            ctx.translate(cx, cy);
            if (bubble.flipX || bubble.flipY) {
              ctx.scale(bubble.flipX ? -1 : 1, bubble.flipY ? -1 : 1);
            }
            try {
              ctx.drawImage(customBubbleImg, -rx, -ry, rx * 2, ry * 2);
              drewCustomBubble = true;
            } catch {
              drewCustomBubble = false;
            }
            ctx.restore();
          }

          if (!drewCustomBubble) {
            // 自定义气泡图加载失败时，确保回退为可见白底描边矢量气泡
            const isFallbackFromCustom = Boolean(bubble.customImageUrl);
            const fallbackFill = isFallbackFromCustom && isTransparentFill ? '#ffffff' : bubble.fillColor;
            const fallbackStrokeWidth = isFallbackFromCustom && bubble.strokeWidth <= 0 ? 2 : bubble.strokeWidth;
            const fallbackStrokeColor = bubble.strokeColor || '#111827';
            const fallbackTransparent = !fallbackFill || fallbackFill === 'transparent';
            const model = buildComicBubbleRenderModel(cx, cy, rx, ry, bubble.shape, bubble.id, {
              enabled: bubble.hasTail && !fallbackTransparent,
              tx: localTx,
              ty: localTy,
            });
            drawComicBubbleOnCanvas(ctx, model, {
              fillColor: fallbackFill,
              strokeColor: fallbackStrokeColor,
              strokeWidth: fallbackStrokeWidth,
              cx,
              cy,
              rx,
              ry,
            });
          }

          const textBox = resolveBubbleTextBox(bubble, cx, cy, rx, ry);
          const fittedSize = computeAutoFitFontSize(
            bubble.text,
            bubble.fontSize,
            textBox.width,
            textBox.height,
            bubble.writingMode,
          );
          ctx.save();
          ctx.beginPath();
          ctx.rect(textBox.x, textBox.y, textBox.width, textBox.height);
          ctx.clip();
          drawWrappedText(
            ctx,
            bubble.text,
            textBox.cx,
            textBox.cy,
            textBox.width,
            textBox.height,
            fittedSize,
            bubble.writingMode,
            bubble.textColor,
            undefined,
            false,
            bubble.fontFamily,
          );
          ctx.restore();
          ctx.restore();
        }
        ctx.restore();
        continue;
      }

      if (node.kind === 'text' && node.refId) {
        const item = textMap.get(node.refId);
        if (item) {
          const cx = item.x * page.width;
          const cy = item.y * page.height;
          ctx.save();
          if (item.rotation) {
            ctx.translate(cx, cy);
            ctx.rotate((item.rotation * Math.PI) / 180);
            ctx.translate(-cx, -cy);
          }
          drawWrappedText(
            ctx,
            item.text,
            cx,
            cy,
            page.width * 0.7,
            page.height * 0.7,
            item.fontSize,
            item.writingMode,
            item.color,
            item.strokeColor || undefined,
            item.bold,
            item.fontFamily || 'impact',
          );
          ctx.restore();
        }
        ctx.restore();
        continue;
      }

      if (node.kind === 'sticker' && node.refId) {
        const sticker = stickerMap.get(node.refId);
        if (sticker) {
          // 外层已设置 ctx.globalAlpha = eff.opacity，drawSticker 内与其精确相乘
          drawSticker(ctx, sticker, page.width, page.height);
        }
      }
      ctx.restore();
    }

    const mimeType = format === 'webp' ? 'image/webp' : 'image/png';
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error(format === 'webp' ? '导出 WebP 失败' : '导出 PNG 失败'));
      }, mimeType, format === 'webp' ? 0.94 : undefined);
    });
  } finally {
    releasePooledDrawCanvas();
    canvas.width = 0;
    canvas.height = 0;
  }
};

export const exportComicPageAndArchive = async (
  page: ComicPageDraft,
  options?: ComicExportOptions,
): Promise<{ historyId?: string; archiveError?: string; filename: string }> => {
  const format: ComicExportFormat = options?.format === 'webp' ? 'webp' : 'png';
  const scale = options?.scale === 2 ? 2 : 1;
  const blob = await renderComicPageToBlob(page, { scale, format });
  const safeName = (page.title || 'comic-page').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'comic-page';
  const stamp = formatLocalExportStamp();
  const ext = format === 'webp' ? 'webp' : 'png';
  const filename = `${safeName}_${stamp}.${ext}`;

  await downloadFile(blob, filename, undefined, { category: 'comic' });

  // 已确认决策：导出整页 PNG 时同步归档一份整页成品到生成历史，方便回看、收藏与后续书架引用保护
  try {
    const combinedPrompt = [
      page.globalBasePrompt,
      ...page.panels.map(panel => panel.prompt).filter(Boolean),
    ].filter(Boolean).join(' | ');
    const saved = await localHistory.add(
      blob,
      combinedPrompt || `[漫画整页] ${page.title || '未命名漫画页'}`,
      {
        model: page.v5Model,
        width: page.width,
        height: page.height,
        steps: page.steps,
        scale: page.scale,
        sampler: page.sampler,
        noiseSchedule: page.noiseSchedule,
        qualityPresetId: page.qualityPresetId,
        ucPresetId: page.ucPresetId,
      },
      page.globalNegativePrompt,
      {
        sourceChainId: 'comic',
        sourceChainName: `漫画 · ${page.title || '未命名漫画页'}`,
        sourceChainType: 'comic',
      },
    );
    return { historyId: saved.id, filename };
  } catch (error) {
    return {
      filename,
      archiveError: error instanceof Error ? error.message : '归档到生成历史失败',
    };
  }
};

/**
 * 第四期：整话批量打包导出高清 PNG ZIP（按页序命名 01_页名.png、02_页名.png…）。
 */
export const exportComicBookAsZip = async (
  book: ComicBook,
  onProgress?: (current: number, total: number) => void,
): Promise<{ filename: string; pageCount: number }> => {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const total = book.pages.length;

  for (let i = 0; i < total; i++) {
    const page = book.pages[i];
    onProgress?.(i + 1, total);
    const blob = await renderComicPageToBlob(page);
    const num = String(i + 1).padStart(2, '0');
    const safePageName = (page.title || `第${i + 1}页`).replace(/[\\/:*?"<>|]+/g, '_').trim() || `page_${num}`;
    zip.file(`${num}_${safePageName}.png`, blob);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const safeBookName = (book.title || 'comic-book').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'comic-book';
  const stamp = formatLocalExportStamp();
  const filename = `${safeBookName}_${total}p_${stamp}.zip`;
  await downloadFile(zipBlob, filename, undefined, { category: 'comic' });
  return { filename, pageCount: total };
};

/** 导出可重新打开继续编辑的漫画工程包（.comic.json，保留全部矢量分镜、锚点、气泡、笔迹与参数）。 */
export const exportComicBookProjectJson = async (book: ComicBook): Promise<{ filename: string }> => {
  const payload = {
    format: 'nai-atelier-comic-project',
    schemaVersion: 1,
    exportedAt: Date.now(),
    book,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const safeBookName = (book.title || 'comic-project').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'comic-project';
  const stamp = formatLocalExportStamp();
  const filename = `${safeBookName}_${stamp}.comic.json`;
  await downloadFile(blob, filename, undefined, { category: 'comic' });
  return { filename };
};



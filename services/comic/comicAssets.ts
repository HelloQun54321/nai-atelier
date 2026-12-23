import type { ComicBubbleItem } from './comicTypes';

export const COMIC_CUSTOM_ASSET_ACCEPT = 'image/png,image/webp,image/gif,image/jpeg,image/svg+xml,.png,.webp,.gif,.jpg,.jpeg,.svg';

/** 从 SVG 文本中解析 width/height 或 viewBox 宽高。 */
export const parseSvgViewBoxSize = (svgText: string): { width: number; height: number } | null => {
  if (!svgText) return null;
  const openTagMatch = svgText.match(/<svg\b([^>]*)>/i);
  if (!openTagMatch) return null;
  const attrs = openTagMatch[1] || '';

  const parsePx = (raw: string | undefined): number | null => {
    if (!raw) return null;
    const match = raw.trim().match(/^(\d+(?:\.\d+)?)(?:px)?$/i);
    if (!match) return null;
    const n = Number(match[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  const wAttr = attrs.match(/\bwidth\s*=\s*["']([^"']+)["']/i)?.[1];
  const hAttr = attrs.match(/\bheight\s*=\s*["']([^"']+)["']/i)?.[1];
  const wPx = parsePx(wAttr);
  const hPx = parsePx(hAttr);
  if (wPx && hPx) {
    return { width: Math.round(wPx), height: Math.round(hPx) };
  }

  const vbMatch = attrs.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  if (vbMatch) {
    const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3]) && parts[2] > 0 && parts[3] > 0) {
      return { width: Math.round(parts[2]), height: Math.round(parts[3]) };
    }
  }
  return null;
};

export const readImageFileAsDataUrl = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result || ''));
  reader.onerror = () => reject(new Error('读取图片文件失败'));
  reader.readAsDataURL(file);
});

export const readImageDimensionsFromUrl = (url: string): Promise<{ width: number; height: number }> => new Promise((resolve, reject) => {
  if (typeof Image === 'undefined') {
    reject(new Error('无图像解码环境'));
    return;
  }
  const img = new Image();
  img.onload = () => {
    const w = img.naturalWidth || 0;
    const h = img.naturalHeight || 0;
    if (w > 0 && h > 0) resolve({ width: w, height: h });
    else reject(new Error('图片尺寸无效'));
  };
  img.onerror = () => reject(new Error('图片解码失败'));
  img.src = url;
});

/** 读取图片文件的真实宽高（SVG 先读 viewBox/属性，光栅图用 Image 解码，保留透明底图原始比例）。 */
export const readImageFileDimensions = async (
  file: File,
  preloadedDataUrl?: string,
): Promise<{ width: number; height: number }> => {
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  if (isSvg) {
    try {
      const text = await file.text();
      const parsed = parseSvgViewBoxSize(text);
      if (parsed) return parsed;
    } catch {
      // 忽略继续尝试 Image 解码
    }
  }

  try {
    const src = preloadedDataUrl || (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : await readImageFileAsDataUrl(file));
    try {
      return await readImageDimensionsFromUrl(src);
    } finally {
      if (!preloadedDataUrl && src.startsWith('blob:') && typeof URL !== 'undefined') {
        URL.revokeObjectURL(src);
      }
    }
  } catch {
    return { width: 512, height: 512 };
  }
};

/**
 * 将用户选择的气泡图片压缩为前端 dataURL：
 * - 使用 Canvas 保持宽高比缩放到最长边 ≤ maxSide（默认 512px）；
 * - 优先导出带透明通道的 image/webp（quality 0.86）；
 * - 不支持 WebP 或非浏览器/测试环境回退 image/png 或原始 dataURL。
 */
export const compressBubbleImageToDataUrl = async (
  file: File,
  maxSide = 512,
): Promise<{ dataUrl: string; width: number; height: number }> => {
  const fallback = async (): Promise<{ dataUrl: string; width: number; height: number }> => {
    const dataUrl = await readImageFileAsDataUrl(file);
    const dims = await readImageFileDimensions(file, dataUrl);
    return { dataUrl, width: dims.width, height: dims.height };
  };

  if (typeof document === 'undefined' || typeof Image === 'undefined') return fallback();

  const loadImage = (src: string): Promise<HTMLImageElement> => {
    const { promise, resolve, reject } = Promise.withResolvers<HTMLImageElement>();
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = src;
    return promise;
  };

  let sourceUrl = '';
  try {
    sourceUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : await readImageFileAsDataUrl(file);
    const img = await loadImage(sourceUrl);
    const naturalW = img.naturalWidth || 0;
    const naturalH = img.naturalHeight || 0;
    if (!naturalW || !naturalH) return fallback();

    const limit = Math.max(1, Math.round(Number.isFinite(maxSide) ? maxSide : 512));
    const scale = Math.min(1, limit / Math.max(naturalW, naturalH));
    const width = Math.max(1, Math.round(naturalW * scale));
    const height = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return fallback();

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = '';
    try {
      dataUrl = canvas.toDataURL('image/webp', 0.86);
    } catch {
      dataUrl = '';
    }
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/png');
    }
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return fallback();
    return { dataUrl, width, height };
  } catch {
    return fallback();
  } finally {
    if (sourceUrl.startsWith('blob:') && typeof URL !== 'undefined') {
      URL.revokeObjectURL(sourceUrl);
    }
  }
};

/**
 * 根据原图宽高与漫画纸张尺寸计算画布归一化宽高（保持原图真实长宽比，不拉扁）。
 */
export const computeNormalizedAssetBox = (
  naturalW: number,
  naturalH: number,
  pageW: number,
  pageH: number,
  maxSpan = 0.45,
): { width: number; height: number } => {
  const safeW = Math.max(1, naturalW || 1);
  const safeH = Math.max(1, naturalH || 1);
  const safePageW = Math.max(1, pageW || 1);
  const safePageH = Math.max(1, pageH || 1);
  const imgAspect = safeW / safeH;
  const pageAspect = safePageW / safePageH;
  const normAspect = imgAspect / pageAspect;

  let width: number;
  let height: number;
  if (normAspect >= 1) {
    width = maxSpan;
    height = width / normAspect;
  } else {
    height = maxSpan;
    width = height * normAspect;
  }

  return {
    width: Math.min(0.85, Math.max(0.08, Number(width.toFixed(3)))),
    height: Math.min(0.85, Math.max(0.08, Number(height.toFixed(3)))),
  };
};

/**
 * 统一计算气泡内嵌字安全区矩形（Canvas 2D 导出与画布 SVG 预览共用同一套算法）。
 * - 内置矢量气泡保持原 `rx * 1.54 / ry * 1.54` 安全区行为不变；
 * - 自定义图片气泡支持可调 `textInsetX/Y`（默认 0.14）与 `textOffsetX/Y`（默认 0）。
 */
export const resolveBubbleTextBox = (
  bubble: Pick<ComicBubbleItem, 'customImageUrl' | 'textInsetX' | 'textInsetY' | 'textOffsetX' | 'textOffsetY'>,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): { x: number; y: number; width: number; height: number; cx: number; cy: number } => {
  if (!bubble.customImageUrl) {
    const width = Math.max(12, rx * 1.54);
    const height = Math.max(12, ry * 1.54);
    return {
      x: cx - width / 2,
      y: cy - height / 2,
      width,
      height,
      cx,
      cy,
    };
  }

  const fullW = Math.max(16, rx * 2);
  const fullH = Math.max(16, ry * 2);
  const insetX = Math.max(0.04, Math.min(0.4, Number.isFinite(bubble.textInsetX) ? Number(bubble.textInsetX) : 0.14));
  const insetY = Math.max(0.04, Math.min(0.4, Number.isFinite(bubble.textInsetY) ? Number(bubble.textInsetY) : 0.14));
  const offsetX = Math.max(-0.3, Math.min(0.3, Number.isFinite(bubble.textOffsetX) ? Number(bubble.textOffsetX) : 0));
  const offsetY = Math.max(-0.3, Math.min(0.3, Number.isFinite(bubble.textOffsetY) ? Number(bubble.textOffsetY) : 0));

  const width = Math.max(16, fullW * (1 - insetX * 2));
  const height = Math.max(16, fullH * (1 - insetY * 2));
  const boxCx = cx + fullW * offsetX;
  const boxCy = cy + fullH * offsetY;
  return {
    x: boxCx - width / 2,
    y: boxCy - height / 2,
    width,
    height,
    cx: boxCx,
    cy: boxCy,
  };
};

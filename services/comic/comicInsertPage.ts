import { createUuid } from '../id';
import { createInitialComicDraft, normalizeComicDialogueMode, rectToPolygon } from './comicGeometry';
import { syncComicLayerStack } from './comicLayers';
import type { ComicPageDraft } from './comicTypes';

export type ComicInsertPageFitMode = 'cover' | 'contain';
export type ComicInsertPageBgMode = 'white' | 'black' | 'transparent';
export type ComicInsertPosition = 'after-current' | 'start' | 'end';

export interface ComicInsertPageTransform {
  /** 相对目标漫画页宽度的中心水平偏移（0 表示居中）。 */
  offsetX: number;
  /** 相对目标漫画页高度的中心垂直偏移（0 表示居中）。 */
  offsetY: number;
  /** 在基准适应模式上的缩放倍率（0.25..5，默认 1）。 */
  scale: number;
  /** 顺时针旋转角度（度，默认 0）。 */
  rotation: number;
  /** cover = 填满整个漫画页（无留边）；contain = 完整显示整张图（按需留边）。 */
  fitMode: ComicInsertPageFitMode;
  /** 留边或透明图片底色。 */
  background: ComicInsertPageBgMode;
}

export const createDefaultInsertTransform = (
  fitMode: ComicInsertPageFitMode = 'cover',
  background: ComicInsertPageBgMode = 'white',
): ComicInsertPageTransform => ({
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  rotation: 0,
  fitMode,
  background,
});

export const clampInsertScale = (value: number): number => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.round(Math.min(5, Math.max(0.25, n)) * 1000) / 1000;
};

export const clampInsertOffset = (value: number): number => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.min(2.5, Math.max(-2.5, n)) * 10000) / 10000;
};

/**
 * 计算图片在目标漫画页（或任意同比例预览视口）中的精确绘制中心与宽高。
 * 预览弹窗与 Canvas 2D 导出共用此公式，保证所见即所得。
 */
export const computeInsertPageDrawRect = (
  imgWidth: number,
  imgHeight: number,
  targetWidth: number,
  targetHeight: number,
  transform: ComicInsertPageTransform,
): {
  baseScale: number;
  effectiveScale: number;
  drawWidth: number;
  drawHeight: number;
  centerX: number;
  centerY: number;
} => {
  const safeImgW = Math.max(1, imgWidth || 1);
  const safeImgH = Math.max(1, imgHeight || 1);
  const safeTargetW = Math.max(1, targetWidth || 1);
  const safeTargetH = Math.max(1, targetHeight || 1);

  // 考虑 90° / 270° 旋转时的有效包围宽高，确保「填满 / 完整适应」贴合旋转后的方向
  const rad = ((transform.rotation || 0) * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));
  const rotatedW = safeImgW * absCos + safeImgH * absSin;
  const rotatedH = safeImgW * absSin + safeImgH * absCos;

  const baseScale = transform.fitMode === 'contain'
    ? Math.min(safeTargetW / Math.max(1, rotatedW), safeTargetH / Math.max(1, rotatedH))
    : Math.max(safeTargetW / Math.max(1, rotatedW), safeTargetH / Math.max(1, rotatedH));

  const effectiveScale = baseScale * clampInsertScale(transform.scale);
  return {
    baseScale,
    effectiveScale,
    drawWidth: safeImgW * effectiveScale,
    drawHeight: safeImgH * effectiveScale,
    centerX: safeTargetW / 2 + clampInsertOffset(transform.offsetX) * safeTargetW,
    centerY: safeTargetH / 2 + clampInsertOffset(transform.offsetY) * safeTargetH,
  };
};

const loadImage = (url: string): Promise<HTMLImageElement> => {
  const { promise, resolve, reject } = Promise.withResolvers<HTMLImageElement>();
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('读取待插入图片失败'));
  img.src = url;
  return promise;
};

const renderInsertPageCanvas = async (
  imageUrl: string,
  targetWidth: number,
  targetHeight: number,
  transform: ComicInsertPageTransform,
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> => {
  if (typeof document === 'undefined') throw new Error('浏览器画布初始化失败');
  const width = Math.max(64, Math.round(targetWidth));
  const height = Math.max(64, Math.round(targetHeight));
  const img = await loadImage(imageUrl);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器画布初始化失败');

  ctx.clearRect(0, 0, width, height);
  if (transform.background === 'white') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  } else if (transform.background === 'black') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, height);
  }

  const rect = computeInsertPageDrawRect(
    img.naturalWidth || width,
    img.naturalHeight || height,
    width,
    height,
    transform,
  );

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(rect.centerX, rect.centerY);
  if (transform.rotation) {
    ctx.rotate((transform.rotation * Math.PI) / 180);
  }
  ctx.drawImage(img, -rect.drawWidth / 2, -rect.drawHeight / 2, rect.drawWidth, rect.drawHeight);
  ctx.restore();

  return { canvas, width, height };
};

/**
 * 将调整好定位、缩放与旋转的图片按当前漫画话标准分辨率渲染为压缩 WebP dataURL。
 * 优先导出透明 image/webp（quality 0.85）；不支持 WebP 或测试环境自动回退 PNG。
 */
export const renderInsertPageToWebpDataUrl = async (
  imageUrl: string,
  targetWidth: number,
  targetHeight: number,
  transform: ComicInsertPageTransform,
): Promise<{ dataUrl: string; width: number; height: number; mimeType: 'image/webp' | 'image/png' }> => {
  const { canvas, width, height } = await renderInsertPageCanvas(imageUrl, targetWidth, targetHeight, transform);
  try {
    let dataUrl = '';
    try {
      dataUrl = canvas.toDataURL('image/webp', 0.85);
    } catch {
      dataUrl = '';
    }
    let mimeType: 'image/webp' | 'image/png' = 'image/webp';
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/png');
      mimeType = 'image/png';
    }
    if (!dataUrl || !dataUrl.startsWith('data:image/')) throw new Error('导出插入页图片失败');
    return { dataUrl, width, height, mimeType };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
};

/**
 * 将调整好定位、缩放与旋转的图片按当前漫画话标准分辨率渲染为统一尺寸的 PNG 文件。
 * 保留透明通道（当选择透明底时），高画质重采样。
 */
export const renderInsertPageToPngFile = async (
  imageUrl: string,
  targetWidth: number,
  targetHeight: number,
  transform: ComicInsertPageTransform,
  title: string,
): Promise<{ file: File; width: number; height: number }> => {
  const { canvas, width, height } = await renderInsertPageCanvas(imageUrl, targetWidth, targetHeight, transform);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(result => {
      if (result) resolve(result);
      else reject(new Error('合成插入页图片失败'));
    }, 'image/png');
  });

  const safeName = (title || 'insert-page').replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 48) || 'insert-page';
  const file = new File([blob], `${safeName}.png`, { type: 'image/png' });
  canvas.width = 0;
  canvas.height = 0;
  return { file, width, height };
};

/**
 * 创建一张标准尺寸的无边框满页插入漫画页（支持后续继续叠漫画框、气泡、标题字、贴图，并兼容整话阅读与导出）。
 */
export const createInsertedComicPageDraft = (
  refPage: ComicPageDraft,
  options: {
    title: string;
    imageUrl: string;
    width: number;
    height: number;
    background?: ComicInsertPageBgMode;
    historyId?: string;
  },
): ComicPageDraft => {
  const base = createInitialComicDraft();
  const bgColor = options.background === 'black'
    ? '#0f172a'
    : options.background === 'transparent'
      ? 'transparent'
      : '#ffffff';

  const draft: ComicPageDraft = {
    ...base,
    id: createUuid(),
    title: options.title.trim() || '插入页',
    paperPresetId: refPage.paperPresetId,
    width: refPage.width,
    height: refPage.height,
    backgroundColor: bgColor === 'transparent' ? '#ffffff' : bgColor,
    gutterPx: refPage.gutterPx,
    creationMode: 'manual',
    dialogueMode: normalizeComicDialogueMode(refPage.dialogueMode),
    colorPreference: refPage.colorPreference,
    v5Model: refPage.v5Model,
    styleChainId: refPage.styleChainId,
    globalBasePrompt: refPage.globalBasePrompt,
    globalNegativePrompt: refPage.globalNegativePrompt,
    ...(refPage.seed !== undefined ? { seed: refPage.seed } : {}),
    panels: [
      {
        id: createUuid(),
        name: options.title.trim() || '整页插图',
        points: rectToPolygon(0, 0, 1, 1),
        rotation: 0,
        zIndex: 1,
        borderColor: '#111827',
        borderWidth: 0,
        backgroundColor: bgColor === 'transparent' ? 'transparent' : bgColor,
        bleed: true,
        prompt: '',
        negativePrompt: '',
        anchors: [],
        useCoords: false,
        image: {
          url: options.imageUrl,
          ...(options.historyId ? { historyId: options.historyId } : {}),
          width: options.width,
          height: options.height,
          offsetX: 0,
          offsetY: 0,
          scale: 1,
        },
      },
    ],
    aiPage: {
      ...base.aiPage,
      castCharacterIds: [...(refPage.aiPage.castCharacterIds || [])],
      gutterStyle: refPage.aiPage.gutterStyle || 'white',
      layoutLockMode: refPage.aiPage.layoutLockMode === 'txt2img' ? 'txt2img' : 'infill',
      autoTrimFrames: refPage.aiPage.autoTrimFrames !== false,
      carveBubbleHoles: refPage.aiPage.carveBubbleHoles ?? true,
      ...(refPage.aiPage.sceneAtmosphere ? { sceneAtmosphere: refPage.aiPage.sceneAtmosphere } : {}),
    },
    updatedAt: Date.now(),
  };

  return syncComicLayerStack(draft);
};

/**
 * 按用户指定的插入位置计算新插入页列表合并后的页序数组。
 */
export const insertPagesIntoList = (
  pages: ComicPageDraft[],
  inserted: ComicPageDraft[],
  position: ComicInsertPosition,
  currentPageId: string,
): ComicPageDraft[] => {
  if (inserted.length === 0) return pages;
  if (position === 'start') {
    return [...inserted, ...pages];
  }
  if (position === 'end') {
    return [...pages, ...inserted];
  }
  const currentIdx = pages.findIndex(p => p.id === currentPageId);
  if (currentIdx < 0) return [...pages, ...inserted];
  const next = [...pages];
  next.splice(currentIdx + 1, 0, ...inserted);
  return next;
};

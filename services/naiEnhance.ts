import {
  dataUrlToBlob,
  IMAGE_EDIT_MAX_AREA,
  IMAGE_EDIT_MAX_DIMENSION,
  IMAGE_EDIT_MIN_DIMENSION,
  snapImageEditDimensions,
} from './imageEdit';

/** 官方增强（Enhance）5 档力度编号。 */
export type EnhanceMagnitude = 1 | 2 | 3 | 4 | 5;

/** 增强缩放倍率：1× 原尺寸或 1.5× 放大。 */
export type EnhanceScaleOption = 1 | 1.5;

/** 官方增强力度预设定义。 */
export interface EnhancePreset {
  magnitude: EnhanceMagnitude;
  label: string;
  strength: number;
  noise: number;
}

/** NovelAI 官方 5 档 Enhance 力度预设。 */
export const ENHANCE_MAGNITUDE_PRESETS: readonly EnhancePreset[] = [
  { magnitude: 1, label: '微调', strength: 0.2, noise: 0 },
  { magnitude: 2, label: '轻度', strength: 0.4, noise: 0 },
  { magnitude: 3, label: '标准', strength: 0.5, noise: 0 },
  { magnitude: 4, label: '显著', strength: 0.6, noise: 0 },
  { magnitude: 5, label: '重塑', strength: 0.7, noise: 0.1 },
];

/**
 * 按倍率计算增强目标尺寸：先按 scale 放大，再经 snapImageEditDimensions 对齐 64px，
 * 并保证不超过 4096 单边与 4,194,304 总像素上限；同时标记是否被上限裁齐。
 */
export const computeEnhanceDimensions = (
  width: number,
  height: number,
  scale: EnhanceScaleOption,
): { width: number; height: number; clamped: boolean } => {
  const safeWidth = Math.max(1, Number.isFinite(width) && width > 0 ? width : IMAGE_EDIT_MIN_DIMENSION);
  const safeHeight = Math.max(1, Number.isFinite(height) && height > 0 ? height : IMAGE_EDIT_MIN_DIMENSION);
  const rawWidth = safeWidth * scale;
  const rawHeight = safeHeight * scale;

  const unclampedWidth = Math.max(
    IMAGE_EDIT_MIN_DIMENSION,
    Math.round(rawWidth / IMAGE_EDIT_MIN_DIMENSION) * IMAGE_EDIT_MIN_DIMENSION,
  );
  const unclampedHeight = Math.max(
    IMAGE_EDIT_MIN_DIMENSION,
    Math.round(rawHeight / IMAGE_EDIT_MIN_DIMENSION) * IMAGE_EDIT_MIN_DIMENSION,
  );

  const snapped = snapImageEditDimensions(rawWidth, rawHeight, IMAGE_EDIT_MAX_AREA);
  const clamped = rawWidth > IMAGE_EDIT_MAX_DIMENSION
    || rawHeight > IMAGE_EDIT_MAX_DIMENSION
    || unclampedWidth * unclampedHeight > IMAGE_EDIT_MAX_AREA
    || snapped.width < unclampedWidth
    || snapped.height < unclampedHeight;

  return {
    width: snapped.width,
    height: snapped.height,
    clamped,
  };
};

/** 加载图片来源，优先使用 fetch + createImageBitmap，缺失时回退到 HTMLImageElement。 */
const loadEnhanceImageSource = async (
  imageUrl: string,
): Promise<{ source: CanvasImageSource; cleanup: () => void }> => {
  if (typeof createImageBitmap === 'function' && typeof fetch === 'function') {
    try {
      const blob = await dataUrlToBlob(imageUrl);
      const bitmap = await createImageBitmap(blob);
      return { source: bitmap, cleanup: () => bitmap.close() };
    } catch {
      // 回退到 HTMLImageElement，兼容无法通过 fetch 解码的场景。
    }
  }
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (/^https?:\/\//i.test(imageUrl)) image.crossOrigin = 'anonymous';
    image.onload = () => resolve({ source: image, cleanup: () => undefined });
    image.onerror = () => reject(new Error('无法加载待增强图片'));
    image.src = imageUrl;
  });
};

/**
 * 将源图高质量缩放到指定尺寸并导出 PNG DataURL。
 * 非透明模式下先垫白底，与官方图像编辑前处理保持一致。
 */
export const scaleImageDataUrlForEnhance = async (
  imageUrl: string,
  targetWidth: number,
  targetHeight: number,
  preserveTransparency = false,
): Promise<{ dataUrl: string; width: number; height: number }> => {
  if (typeof document === 'undefined') {
    throw new Error('当前环境不支持图片缩放画布');
  }
  const width = Math.max(1, Math.round(Number(targetWidth) || 0));
  const height = Math.max(1, Math.round(Number(targetHeight) || 0));
  const loaded = await loadEnhanceImageSource(imageUrl);

  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法创建增强缩放画布');

    if (!preserveTransparency) {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(loaded.source, 0, 0, width, height);

    return {
      dataUrl: canvas.toDataURL('image/png'),
      width,
      height,
    };
  } finally {
    loaded.cleanup();
  }
};

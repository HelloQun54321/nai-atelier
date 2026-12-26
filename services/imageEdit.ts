import { CharacterParams, ImageEditCanvasExpansion, ImageEditOperation, ImageToImageSizeMode } from '../types';
import type { PanelTrimComposition } from './comic/comicPanelTrim.mjs';

export const IMAGE_EDIT_MODEL_SUFFIX = '-inpainting';
export const IMAGE_EDIT_MIN_DIMENSION = 64;
export const IMAGE_EDIT_MAX_DIMENSION = 4096;
export const IMAGE_EDIT_MAX_AREA = 4_194_304;
export const IMAGE_EDIT_SUPPORTED_SAMPLERS = new Set([
  'k_euler_ancestral', 'k_euler',
  'k_dpmpp_2s_ancestral', 'k_dpmpp_2m_sde', 'k_dpmpp_2m', 'k_dpmpp_sde',
]);
export const IMAGE_EDIT_FOCUSED_MIN_CONTEXT = 32;
export const IMAGE_EDIT_FOCUSED_MAX_CONTEXT = 96;
export const IMAGE_EDIT_FOCUSED_CONTEXT_STEP = 8;

/** 兼容旧版 0–1 百分比设置，并统一到官方 32–96 像素步进。 */
export const normalizeMinimumContextArea = (value: number | undefined) => {
  const numeric = Number(value);
  const pixels = Number.isFinite(numeric) && numeric >= 0 && numeric <= 1
    ? IMAGE_EDIT_FOCUSED_MIN_CONTEXT + numeric * (IMAGE_EDIT_FOCUSED_MAX_CONTEXT - IMAGE_EDIT_FOCUSED_MIN_CONTEXT)
    : numeric;
  if (!Number.isFinite(pixels)) return 64;
  const stepped = Math.round((pixels - IMAGE_EDIT_FOCUSED_MIN_CONTEXT) / IMAGE_EDIT_FOCUSED_CONTEXT_STEP) * IMAGE_EDIT_FOCUSED_CONTEXT_STEP + IMAGE_EDIT_FOCUSED_MIN_CONTEXT;
  return Math.max(IMAGE_EDIT_FOCUSED_MIN_CONTEXT, Math.min(IMAGE_EDIT_FOCUSED_MAX_CONTEXT, stepped));
};

export const IMAGE_EDIT_FOCUSED_MAX_SELECTION_AREA = 589_824;
export const IMAGE_EDIT_TARGET_AREA = 1_048_576;
/** 扩图仅在有新增区域的一侧，向原图内留出少量接缝重绘空间。 */
export const OUTPAINT_SEAM_OVERLAP = 32;

export interface ImageEditRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const getOutpaintPreservedRect = (width: number, height: number, expansion: ImageEditCanvasExpansion): ImageEditRect => {
  const insetLeft = expansion.left > 0 ? Math.min(OUTPAINT_SEAM_OVERLAP, width) : 0;
  const insetRight = expansion.right > 0 ? Math.min(OUTPAINT_SEAM_OVERLAP, width - insetLeft) : 0;
  const insetTop = expansion.top > 0 ? Math.min(OUTPAINT_SEAM_OVERLAP, height) : 0;
  const insetBottom = expansion.bottom > 0 ? Math.min(OUTPAINT_SEAM_OVERLAP, height - insetTop) : 0;
  return { x: expansion.left + insetLeft, y: expansion.top + insetTop,
    width: width - insetLeft - insetRight, height: height - insetTop - insetBottom };
};

export interface ImageEditFocusedGeometry {
  crop: ImageEditRect;
  inner: ImageEditRect;
  requestWidth: number;
  requestHeight: number;
  fullSizeMask: boolean;
}

const clampUnit = (value: number) => Math.max(0, Math.min(1, value));

/** 将整张底图上的角色中心换算为 Focused 局部请求画布中的 0–1 坐标。 */
export const transformCharacterCoordinatesForFocused = (
  characters: CharacterParams[] | undefined,
  geometry: ImageEditFocusedGeometry,
  sourceWidth: number,
  sourceHeight: number,
): CharacterParams[] | undefined => {
  if (!characters) return undefined;
  const width = Math.max(1, Number(sourceWidth) || 1);
  const height = Math.max(1, Number(sourceHeight) || 1);
  return characters.map(character => ({
    ...character,
    x: clampUnit((Number(character.x) * width - geometry.crop.x) / Math.max(1, geometry.crop.width)),
    y: clampUnit((Number(character.y) * height - geometry.crop.y) / Math.max(1, geometry.crop.height)),
  }));
};

/** 扩图后把角色中心从旧画布坐标换算到新画布坐标。 */
export const transformCharacterCoordinatesForOutpaint = (
  characters: CharacterParams[] | undefined,
  sourceWidth: number,
  sourceHeight: number,
  expansion: ImageEditCanvasExpansion,
): CharacterParams[] | undefined => {
  if (!characters) return undefined;
  const width = Math.max(1, Number(sourceWidth) || 1);
  const height = Math.max(1, Number(sourceHeight) || 1);
  const top = Math.max(0, Math.floor(Number(expansion.top) || 0));
  const left = Math.max(0, Math.floor(Number(expansion.left) || 0));
  const nextWidth = width + left + Math.max(0, Math.floor(Number(expansion.right) || 0));
  const nextHeight = height + top + Math.max(0, Math.floor(Number(expansion.bottom) || 0));
  return characters.map(character => ({
    ...character,
    x: clampUnit((Number(character.x) * width + left) / Math.max(1, nextWidth)),
    y: clampUnit((Number(character.y) * height + top) / Math.max(1, nextHeight)),
  }));
};

/** 裁剪／完整填充规范化时，角色定位跟随图片的同一几何变换。 */
export const transformCharacterCoordinatesForImageRect = (
  characters: CharacterParams[] | undefined,
  sourceWidth: number,
  sourceHeight: number,
  sourceRect: ImageEditRect,
  destinationRect: ImageEditRect,
  targetWidth: number,
  targetHeight: number,
): CharacterParams[] | undefined => characters?.map(character => ({
  ...character,
  x: clampUnit(((character.x * sourceWidth - sourceRect.x) * destinationRect.width / Math.max(1, sourceRect.width) + destinationRect.x) / Math.max(1, targetWidth)),
  y: clampUnit(((character.y * sourceHeight - sourceRect.y) * destinationRect.height / Math.max(1, sourceRect.height) + destinationRect.y) / Math.max(1, targetHeight)),
}));

export type OutpaintAnchor =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'center-left'
  | 'center'
  | 'center-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export interface OutpaintRatioOption {
  id: string;
  label: string;
  ratio: string;
  widthRatio: number;
  heightRatio: number;
}

export const OUTPAINT_RATIO_PRESETS: OutpaintRatioOption[] = [
  { id: '16:9', label: '16:9 电脑横屏壁纸', ratio: '16:9', widthRatio: 16, heightRatio: 9 },
  { id: '9:16', label: '9:16 手机全屏壁纸', ratio: '9:16', widthRatio: 9, heightRatio: 16 },
  { id: '1:1', label: '1:1 方形头像/贴纸', ratio: '1:1', widthRatio: 1, heightRatio: 1 },
  { id: '4:3', label: '4:3 传统横屏插画', ratio: '4:3', widthRatio: 4, heightRatio: 3 },
  { id: '3:4', label: '3:4 传统竖屏插画', ratio: '3:4', widthRatio: 3, heightRatio: 4 },
  { id: '21:9', label: '21:9 超宽带鱼屏', ratio: '21:9', widthRatio: 21, heightRatio: 9 },
  { id: '2:3', label: '2:3 官方经典写真', ratio: '2:3', widthRatio: 2, heightRatio: 3 },
  { id: '3:2', label: '3:2 官方经典横图', ratio: '3:2', widthRatio: 3, heightRatio: 2 },
];

export const isSameOutpaintExpansion = (left: ImageEditCanvasExpansion, right: ImageEditCanvasExpansion) =>
  (['top', 'right', 'bottom', 'left'] as const).every(side => left[side] === right[side]);

/**
 * 根据源图尺寸、目标比例与九向锚点，智能计算各方向所需的 expansion 像素量（保证最终新画布为 64 的整数倍）。
 */
export const calculateOutpaintTargetExpansion = (
  sourceWidth: number,
  sourceHeight: number,
  widthRatio: number,
  heightRatio: number,
  anchor: OutpaintAnchor = 'center'
): ImageEditCanvasExpansion => {
  const srcW = Math.max(IMAGE_EDIT_MIN_DIMENSION, Math.floor(Number(sourceWidth) || IMAGE_EDIT_MIN_DIMENSION));
  const srcH = Math.max(IMAGE_EDIT_MIN_DIMENSION, Math.floor(Number(sourceHeight) || IMAGE_EDIT_MIN_DIMENSION));
  const wRatio = Math.max(1, Number(widthRatio) || 1);
  const hRatio = Math.max(1, Number(heightRatio) || 1);
  const targetRatio = wRatio / hRatio;
  const currentRatio = srcW / srcH;

  let targetW: number;
  let targetH: number;

  if (currentRatio < targetRatio) {
    // 当前图偏瘦 -> 保持高度，向两侧扩宽
    targetH = Math.ceil(srcH / 64) * 64;
    const calculatedW = targetH * targetRatio;
    targetW = Math.ceil(calculatedW / 64) * 64;
  } else {
    // 当前图偏胖 -> 保持宽度，向上下扩高
    targetW = Math.ceil(srcW / 64) * 64;
    const calculatedH = targetW / targetRatio;
    targetH = Math.ceil(calculatedH / 64) * 64;
  }

  targetW = Math.max(targetW, Math.ceil(srcW / 64) * 64);
  targetH = Math.max(targetH, Math.ceil(srcH / 64) * 64);

  targetW = Math.min(IMAGE_EDIT_MAX_DIMENSION, targetW);
  targetH = Math.min(IMAGE_EDIT_MAX_DIMENSION, targetH);

  const deltaW = Math.max(0, targetW - srcW);
  const deltaH = Math.max(0, targetH - srcH);

  let left = 0;
  let right = 0;
  let top = 0;
  let bottom = 0;

  if (anchor === 'top-left' || anchor === 'center-left' || anchor === 'bottom-left') {
    left = 0;
    right = deltaW;
  } else if (anchor === 'top-right' || anchor === 'center-right' || anchor === 'bottom-right') {
    left = deltaW;
    right = 0;
  } else {
    left = Math.floor((deltaW / 2) / 64) * 64;
    right = deltaW - left;
  }

  if (anchor === 'top-left' || anchor === 'top-center' || anchor === 'top-right') {
    top = 0;
    bottom = deltaH;
  } else if (anchor === 'bottom-left' || anchor === 'bottom-center' || anchor === 'bottom-right') {
    top = deltaH;
    bottom = 0;
  } else {
    top = Math.floor((deltaH / 2) / 64) * 64;
    bottom = deltaH - top;
  }

  return { top, right, bottom, left };
};

const clampRect = (width: number, height: number, rect: ImageEditRect): ImageEditRect => {
  const x = Math.max(0, Math.min(Math.floor(width - 1), Math.floor(rect.x)));
  const y = Math.max(0, Math.min(Math.floor(height - 1), Math.floor(rect.y)));
  const right = Math.max(x + 1, Math.min(width, Math.ceil(rect.x + rect.width)));
  const bottom = Math.max(y + 1, Math.min(height, Math.ceil(rect.y + rect.height)));
  return { x, y, width: right - x, height: bottom - y };
};

export type ImageEditNormalizationMode = 'crop' | 'contain' | 'stretch';

export interface ImageEditNormalizationTarget {
  width: number;
  height: number;
}

/**
 * 返回编辑接口可接受的最近画布尺寸。
 * 不会无故放大合法图片；超出单边或总面积上限时先按比例缩小，再向下对齐到 64。
 */
export const getImageEditNormalizationTarget = (width: number, height: number, maxArea = IMAGE_EDIT_MAX_AREA): ImageEditNormalizationTarget => {
  const sourceWidth = Math.max(1, Math.floor(Number(width) || 1));
  const sourceHeight = Math.max(1, Math.floor(Number(height) || 1));
  const areaLimit = Math.max(IMAGE_EDIT_MIN_DIMENSION ** 2, Math.min(IMAGE_EDIT_MAX_AREA, maxArea));
  if (!validateImageEditDimensions(sourceWidth, sourceHeight) && sourceWidth * sourceHeight <= areaLimit) return { width: sourceWidth, height: sourceHeight };

  const scale = Math.min(
    1,
    IMAGE_EDIT_MAX_DIMENSION / sourceWidth,
    IMAGE_EDIT_MAX_DIMENSION / sourceHeight,
    Math.sqrt(areaLimit / (sourceWidth * sourceHeight)),
  );
  let targetWidth = Math.max(IMAGE_EDIT_MIN_DIMENSION, Math.floor(sourceWidth * scale / IMAGE_EDIT_MIN_DIMENSION) * IMAGE_EDIT_MIN_DIMENSION);
  let targetHeight = Math.max(IMAGE_EDIT_MIN_DIMENSION, Math.floor(sourceHeight * scale / IMAGE_EDIT_MIN_DIMENSION) * IMAGE_EDIT_MIN_DIMENSION);
  targetWidth = Math.min(IMAGE_EDIT_MAX_DIMENSION, targetWidth);
  targetHeight = Math.min(IMAGE_EDIT_MAX_DIMENSION, targetHeight);
  while (targetWidth * targetHeight > areaLimit) {
    if (targetWidth >= targetHeight && targetWidth > IMAGE_EDIT_MIN_DIMENSION) targetWidth -= IMAGE_EDIT_MIN_DIMENSION;
    else if (targetHeight > IMAGE_EDIT_MIN_DIMENSION) targetHeight -= IMAGE_EDIT_MIN_DIMENSION;
    else break;
  }
  return { width: targetWidth, height: targetHeight };
};

/** 输出尺寸独立于底图；免费档读取官方运行时，自定义值交由提交校验。 */
export const getImageToImageOutputDimensions = (
  width: number, height: number, mode: ImageToImageSizeMode | undefined,
  custom: { width: number; height: number }, freeMaxArea: number,
): ImageEditNormalizationTarget => mode === 'free'
  ? getImageEditNormalizationTarget(width, height, freeMaxArea)
  : mode === 'custom' ? { width: custom.width, height: custom.height } : { width, height };

/** 保持比例居中裁剪时，源图中真正会被使用的矩形。 */
export const getCenteredImageEditCrop = (sourceWidth: number, sourceHeight: number, targetWidth: number, targetHeight: number): ImageEditRect => {
  const sourceRatio = sourceWidth / Math.max(1, sourceHeight);
  const targetRatio = targetWidth / Math.max(1, targetHeight);
  if (sourceRatio > targetRatio) {
    const cropWidth = sourceHeight * targetRatio;
    return { x: (sourceWidth - cropWidth) / 2, y: 0, width: cropWidth, height: sourceHeight };
  }
  const cropHeight = sourceWidth / Math.max(0.0001, targetRatio);
  return { x: 0, y: (sourceHeight - cropHeight) / 2, width: sourceWidth, height: cropHeight };
};

/** 完整适配时，源图在目标画布中的等比放置矩形。 */
export const getContainedImageEditRect = (sourceWidth: number, sourceHeight: number, targetWidth: number, targetHeight: number): ImageEditRect => {
  const scale = Math.min(targetWidth / Math.max(1, sourceWidth), targetHeight / Math.max(1, sourceHeight));
  const fitWidth = sourceWidth * scale;
  const fitHeight = sourceHeight * scale;
  return { x: (targetWidth - fitWidth) / 2, y: (targetHeight - fitHeight) / 2, width: fitWidth, height: fitHeight };
};

/** 将 Focused 选区限制在官方当前的原始面积上限内。 */
export const limitFocusedImageEditRect = (width: number, height: number, rect: ImageEditRect): ImageEditRect => {
  const limited = clampRect(width, height, rect);
  if (limited.width * limited.height <= IMAGE_EDIT_FOCUSED_MAX_SELECTION_AREA) return limited;
  const scale = Math.sqrt(IMAGE_EDIT_FOCUSED_MAX_SELECTION_AREA / (limited.width * limited.height));
  return {
    ...limited,
    width: Math.min(Math.max(1, Math.floor(limited.width * scale)), width - limited.x),
    height: Math.min(Math.max(1, Math.floor(limited.height * scale)), height - limited.y),
  };
};

/**
 * 复刻 NovelAI Web 的 Focused 选区尺寸策略：选区最多约 768²，
 * 生成画布按 64 倍数放大到尽量接近 1MP。上下文只作为选区内部的安全边界，
 * 不会把边界外区域误标为需要重绘的内容。
 */
export const getFocusedImageEditGeometry = (
  width: number,
  height: number,
  focusedRect: ImageEditRect,
  minimumContextArea: number | undefined,
): ImageEditFocusedGeometry => {
  const crop = limitFocusedImageEditRect(width, height, focusedRect);
  const context = normalizeMinimumContextArea(minimumContextArea);
  const inset = Math.min(context, Math.floor((Math.min(crop.width, crop.height) - 2) / 2));
  const inner = {
    x: crop.x + Math.max(0, inset),
    y: crop.y + Math.max(0, inset),
    width: Math.max(1, crop.width - Math.max(0, inset) * 2),
    height: Math.max(1, crop.height - Math.max(0, inset) * 2),
  };
  const scale = Math.sqrt(IMAGE_EDIT_TARGET_AREA / Math.max(1, crop.width * crop.height));
  let requestWidth = Math.max(64, Math.floor(crop.width * scale / 64) * 64);
  let requestHeight = Math.max(64, Math.floor(crop.height * scale / 64) * 64);
  while (requestWidth * requestHeight > IMAGE_EDIT_TARGET_AREA) {
    if (requestWidth >= requestHeight && requestWidth > 64) requestWidth -= 64;
    else if (requestHeight > 64) requestHeight -= 64;
    else break;
  }
  return { crop, inner, requestWidth, requestHeight, fullSizeMask: false };
};

export const imageEditRequestDimensions = (
  width: number,
  height: number,
  operation: ImageEditOperation,
  focused: boolean,
  focusedRect?: ImageEditRect | null,
  minimumContextArea?: number,
) => {
  if (operation === 'inpaint' && focused && focusedRect) {
    const geometry = getFocusedImageEditGeometry(width, height, focusedRect, minimumContextArea);
    return { width: geometry.requestWidth, height: geometry.requestHeight };
  }
  return { width, height };
};

export interface ImageEditCanvasResult {
  image: HTMLCanvasElement;
  mask: HTMLCanvasElement;
  width: number;
  height: number;
}

export const validateImageEditDimensions = (width: number, height: number) => {
  if (!Number.isInteger(width) || !Number.isInteger(height)) return '图片尺寸必须是整数';
  if (width < IMAGE_EDIT_MIN_DIMENSION || height < IMAGE_EDIT_MIN_DIMENSION) return '图片尺寸不能小于 64 像素';
  if (width > IMAGE_EDIT_MAX_DIMENSION || height > IMAGE_EDIT_MAX_DIMENSION) return '单边尺寸不能超过 4096 像素';
  if (width % IMAGE_EDIT_MIN_DIMENSION !== 0 || height % IMAGE_EDIT_MIN_DIMENSION !== 0) return '图片宽高必须是 64 的倍数';
  if (width * height > IMAGE_EDIT_MAX_AREA) return '图片总像素不能超过 4,194,304';
  return null;
};

/**
 * 把任意尺寸吸附到最近的官方合法尺寸：先按 64 四舍五入并收进单边上限，
 * 面积仍超限时交给规范化按比例缩小。用于图生图输出，避免只靠报错拦住用户。
 */
export const snapImageEditDimensions = (width: number, height: number, maxArea = IMAGE_EDIT_MAX_AREA) => {
  const align = (value: number) => Math.min(
    IMAGE_EDIT_MAX_DIMENSION,
    Math.max(IMAGE_EDIT_MIN_DIMENSION, Math.round((Number(value) || 0) / IMAGE_EDIT_MIN_DIMENSION) * IMAGE_EDIT_MIN_DIMENSION),
  );
  const aligned = { width: align(width), height: align(height) };
  return validateImageEditDimensions(aligned.width, aligned.height)
    ? getImageEditNormalizationTarget(aligned.width, aligned.height, maxArea)
    : aligned;
};

export const resolveImageEditModel = (model: string | undefined, runtimeModels: string[]) => {
  const baseModel = String(model || '').trim() || 'nai-diffusion-4-5-full';
  const candidate = baseModel.endsWith(IMAGE_EDIT_MODEL_SUFFIX) ? baseModel : `${baseModel}${IMAGE_EDIT_MODEL_SUFFIX}`;
  if (runtimeModels.includes(candidate)) return candidate;
  throw new Error(`当前模型不支持图像编辑：${baseModel}`);
};

export const validateImageEditSampler = (sampler: string) => {
  const normalized = String(sampler || '').trim();
  if (!IMAGE_EDIT_SUPPORTED_SAMPLERS.has(normalized) && !normalized.startsWith('k_')) throw new Error(`当前采样器不支持图像编辑：${sampler || '未设置'}`);
};

export const stripDataUrl = (value: string) => String(value || '').replace(/^data:image\/(?:png|jpeg|jpg|webp);base64,/i, '').replace(/\s+/g, '');

export const dataUrlToBlob = async (value: string) => {
  const response = await fetch(value);
  if (!response.ok) throw new Error('读取底图失败');
  return response.blob();
};

export const canvasToDataUrl = (canvas: HTMLCanvasElement) => canvas.toDataURL('image/png');

export const createOutpaintCanvas = async (source: Blob, expansion: ImageEditCanvasExpansion): Promise<ImageEditCanvasResult> => {
  const bitmap = await createImageBitmap(source);
  const sourceWidth = bitmap.width;
  const sourceHeight = bitmap.height;
  const top = Math.max(0, Math.floor(expansion.top));
  const right = Math.max(0, Math.floor(expansion.right));
  const bottom = Math.max(0, Math.floor(expansion.bottom));
  const left = Math.max(0, Math.floor(expansion.left));
  const width = sourceWidth + left + right;
  const height = sourceHeight + top + bottom;
  const dimensionError = validateImageEditDimensions(width, height);
  if (dimensionError) {
    bitmap.close();
    throw new Error(dimensionError);
  }
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  const imageContext = image.getContext('2d');
  if (!imageContext) {
    bitmap.close();
    throw new Error('无法创建扩图画布');
  }

  // 官方 Web 在发送 Infill 前以白色补齐透明像素；扩图画布保持相同底色语义。
  imageContext.fillStyle = '#ffffff';
  imageContext.fillRect(0, 0, width, height);
  imageContext.drawImage(bitmap, left, top);
  bitmap.close();

  const mask = document.createElement('canvas');
  mask.width = width;
  mask.height = height;
  const maskContext = mask.getContext('2d');
  if (!maskContext) throw new Error('无法创建扩图蒙版');
  maskContext.fillStyle = '#ffffff';
  maskContext.fillRect(0, 0, width, height);
  // 蒙版若恰好截止在补白边界，模型会把它当作硬分界；只沿扩展侧向内重绘 32px。
  const preserved = getOutpaintPreservedRect(sourceWidth, sourceHeight, { top, right, bottom, left });
  maskContext.clearRect(preserved.x, preserved.y, preserved.width, preserved.height);
  return { image, mask, width, height };
};

/** 从主 seed 安全派生图生图/重绘的 extra_noise_seed，避免 seed=0 时溢出为 -1。 */
export const deriveExtraNoiseSeed = (seed: number): number => (seed > 0 ? seed - 1 : 0);

/** 常用图生图 / 新建画布尺寸预设（均对齐 64px 且前 3 档落在 Opus 免费像素内）。 */
export const IMG2IMG_DIMENSION_PRESETS: ReadonlyArray<{ id: string; label: string; width: number; height: number }> = [
  { id: 'portrait', label: '竖图', width: 832, height: 1216 },
  { id: 'landscape', label: '横图', width: 1216, height: 832 },
  { id: 'square', label: '方图', width: 1024, height: 1024 },
  { id: 'large-portrait', label: '大竖', width: 1024, height: 1536 },
  { id: 'large-landscape', label: '大横', width: 1536, height: 1024 },
];

export const buildImageEditParameters = (operation: ImageEditOperation, image: string, mask: string | undefined, strength: number, noise: number, focused: boolean, minimumContextArea?: number, colorCorrect = false) => ({
  image: stripDataUrl(image),
  ...(mask ? { mask: stripDataUrl(mask) } : {}),
  ...(operation === 'image-to-image'
    ? { strength, color_correct: Boolean(colorCorrect) }
    : {
      inpaintImg2ImgStrength: strength,
      ...(strength !== 1 ? { img2img: { strength, color_correct: true } } : {}),
    }),
  noise,
  // Infill 返回待合成生成图，官方 Web 明确关闭服务端原图回贴并在客户端合成一次。
  add_original_image: operation === 'image-to-image',
  ...(focused && operation === 'inpaint' ? { _local_focused_inpainting: true, _local_minimum_context_area: normalizeMinimumContextArea(minimumContextArea) } : {}),
});

const createCanvas = (width: number, height: number) => {
  if (typeof document === 'undefined') throw new Error('当前环境不支持图片编辑画布');
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};

const canvasToBlob = (canvas: HTMLCanvasElement, type = 'image/png') => new Promise<Blob>((resolve, reject) => {
  canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('图片处理失败')), type);
});

const loadBitmap = async (value: Blob | string): Promise<ImageBitmap> => {
  const blob = typeof value === 'string' ? await dataUrlToBlob(value) : value;
  return createImageBitmap(blob);
};

const buildThresholdMask = (source: CanvasImageSource, sourceWidth: number, sourceHeight: number, targetWidth: number, targetHeight: number) => {
  const canvas = createCanvas(targetWidth, targetHeight);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建蒙版画布');
  context.imageSmoothingEnabled = false;
  context.drawImage(source, 0, 0, sourceWidth, sourceHeight, 0, 0, targetWidth, targetHeight);
  const image = context.getImageData(0, 0, targetWidth, targetHeight);
  for (let index = 0; index < image.data.length; index += 4) {
    const active = image.data[index + 3] > 155;
    const value = active ? 255 : 0;
    image.data[index] = value;
    image.data[index + 1] = value;
    image.data[index + 2] = value;
    image.data[index + 3] = value;
  }
  context.putImageData(image, 0, 0);
  return canvas;
};

/** 官方 1/8 蒙版先膨胀 4 像素，再放大和羽化。 */
export const dilateImageEditMaskAlpha = (source: Uint8ClampedArray, width: number, height: number, radius = 4) => {
  if (radius <= 0) return new Uint8ClampedArray(source);
  const horizontal = new Uint8ClampedArray(source.length);
  const output = new Uint8ClampedArray(source.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let value = 0;
      for (let offset = -radius; offset <= radius; offset += 1) {
        value = Math.max(value, source[y * width + Math.max(0, Math.min(width - 1, x + offset))]);
      }
      horizontal[y * width + x] = value;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let value = 0;
      for (let offset = -radius; offset <= radius; offset += 1) {
        value = Math.max(value, horizontal[Math.max(0, Math.min(height - 1, y + offset)) * width + x]);
      }
      output[y * width + x] = value;
    }
  }
  return output;
};

export const resizeImageEditMaskAlpha = (source: Uint8ClampedArray, sourceWidth: number, sourceHeight: number, targetWidth: number, targetHeight: number) => {
  const output = new Uint8ClampedArray(targetWidth * targetHeight);
  for (let y = 0; y < targetHeight; y += 1) {
    const sourceY = Math.min(sourceHeight - 1, Math.floor(y * sourceHeight / targetHeight));
    for (let x = 0; x < targetWidth; x += 1) {
      const sourceX = Math.min(sourceWidth - 1, Math.floor(x * sourceWidth / targetWidth));
      output[y * targetWidth + x] = source[sourceY * sourceWidth + sourceX];
    }
  }
  return output;
};

/** 官方请求发送前会将 1/8 蒙版最近邻放大回全尺寸，并以不透明黑色补齐保留区。 */
export const buildOpaqueImageEditMaskRgba = (source: Uint8ClampedArray, sourceWidth: number, sourceHeight: number, targetWidth: number, targetHeight: number) => {
  const scaled = resizeImageEditMaskAlpha(source, sourceWidth, sourceHeight, targetWidth, targetHeight);
  const output = new Uint8ClampedArray(targetWidth * targetHeight * 4);
  for (let pixel = 0, index = 0; pixel < scaled.length; pixel += 1, index += 4) {
    output[index] = scaled[pixel];
    output[index + 1] = scaled[pixel];
    output[index + 2] = scaled[pixel];
    output[index + 3] = 255;
  }
  return output;
};

/** 官方蒙版 Worker 在半径 20、两轮时使用的定点盒式模糊。 */
export const blurImageEditMaskAlpha = (source: Uint8ClampedArray, width: number, height: number) => {
  const current = new Uint8ClampedArray(source);
  const radius = 20;
  const radiusPlusOne = radius + 1;
  const multiplier = 39;
  const shift = 16;
  const maxX = width - 1;
  const maxY = height - 1;
  const horizontal = new Int16Array(current.length);
  for (let iteration = 0; iteration < 2; iteration += 1) {
    for (let y = 0; y < height; y += 1) {
      const rowOffset = y * width;
      let sum = current[rowOffset] * radiusPlusOne;
      for (let offset = 1; offset <= Math.min(maxX, radius); offset += 1) sum += current[rowOffset + offset];
      if (radius > maxX) sum += current[rowOffset + maxX] * (radius - maxX);
      for (let x = 0; x < width; x += 1) {
        horizontal[rowOffset + x] = sum;
        const removeX = Math.max(x - radius, 0);
        const addX = Math.min(x + radiusPlusOne, maxX);
        sum += current[rowOffset + addX] - current[rowOffset + removeX];
      }
    }
    for (let x = 0; x < width; x += 1) {
      let sum = horizontal[x] * radiusPlusOne;
      for (let offset = 1; offset <= Math.min(maxY, radius); offset += 1) sum += horizontal[offset * width + x];
      if (radius > maxY) sum += horizontal[maxY * width + x] * (radius - maxY);
      for (let y = 0; y < height; y += 1) {
        current[y * width + x] = (sum * multiplier) >> shift;
        const removeY = Math.max(y - radius, 0);
        const addY = Math.min(y + radiusPlusOne, maxY);
        sum += horizontal[addY * width + x] - horizontal[removeY * width + x];
      }
    }
  }
  return current;
};

const readImageEditMaskAlpha = (canvas: HTMLCanvasElement) => {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法读取 API 蒙版数据');
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const alpha = new Uint8ClampedArray(canvas.width * canvas.height);
  for (let index = 0, pixel = 0; index < data.length; index += 4, pixel += 1) alpha[pixel] = data[index];
  return alpha;
};

const buildRequestMaskFromLowResolutionMask = (lowResolutionMaskCanvas: HTMLCanvasElement, targetWidth: number, targetHeight: number) => {
  const canvas = createCanvas(targetWidth, targetHeight);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建请求蒙版画布');
  const image = context.createImageData(targetWidth, targetHeight);
  image.data.set(buildOpaqueImageEditMaskRgba(
    readImageEditMaskAlpha(lowResolutionMaskCanvas),
    lowResolutionMaskCanvas.width,
    lowResolutionMaskCanvas.height,
    targetWidth,
    targetHeight,
  ));
  context.putImageData(image, 0, 0);
  return canvas;
};

/** 沿用标准羽化；扩图的蒙版内必须完整覆盖生成图，避免把新增区的白色补底混回结果。 */
export const buildImageEditCompositeMaskAlpha = (alpha: Uint8ClampedArray, width: number, height: number, targetWidth: number, targetHeight: number, operation: ImageEditOperation) => {
  const dilated = dilateImageEditMaskAlpha(alpha, width, height, 4);
  const scaled = resizeImageEditMaskAlpha(dilated, width, height, targetWidth, targetHeight);
  const blurred = blurImageEditMaskAlpha(scaled, targetWidth, targetHeight);
  if (operation === 'outpaint') {
    const painted = resizeImageEditMaskAlpha(alpha, width, height, targetWidth, targetHeight);
    for (let pixel = 0; pixel < blurred.length; pixel += 1) {
      // 两轮 20px 模糊的影响范围大于 32px 膨胀，边界附近的补白原本会残留约 2%。
      // 保留区仍用原羽化权重；蒙版内由生成图全量覆盖，手工调整的蒙版同样遵循此规则。
      if (painted[pixel] === 255) blurred[pixel] = 255;
    }
  }
  return blurred;
};

/** 从内部 1/8 二值蒙版构建回贴蒙版，扩图额外消除白色补底的残留。 */
const buildCompositeMaskFromLowResolutionMask = (lowResolutionMaskCanvas: HTMLCanvasElement, targetWidth: number, targetHeight: number, operation: ImageEditOperation) => {
  const blurred = buildImageEditCompositeMaskAlpha(readImageEditMaskAlpha(lowResolutionMaskCanvas), lowResolutionMaskCanvas.width, lowResolutionMaskCanvas.height, targetWidth, targetHeight, operation);

  const compositeCanvas = createCanvas(targetWidth, targetHeight);
  const compositeContext = compositeCanvas.getContext('2d');
  if (!compositeContext) throw new Error('无法创建合成蒙版画布');
  const compositeImage = compositeContext.createImageData(targetWidth, targetHeight);
  for (let index = 0, pixel = 0; index < compositeImage.data.length; index += 4, pixel += 1) {
    compositeImage.data[index] = 255;
    compositeImage.data[index + 1] = 255;
    compositeImage.data[index + 2] = 255;
    compositeImage.data[index + 3] = blurred[pixel];
  }
  compositeContext.putImageData(compositeImage, 0, 0);
  return compositeCanvas;
};

const hasMaskInRect = (context: CanvasRenderingContext2D, rect: ImageEditRect) => {
  const x = Math.max(0, Math.floor(rect.x));
  const y = Math.max(0, Math.floor(rect.y));
  const width = Math.max(1, Math.min(context.canvas.width - x, Math.ceil(rect.width)));
  const height = Math.max(1, Math.min(context.canvas.height - y, Math.ceil(rect.height)));
  const pixels = context.getImageData(x, y, width, height).data;
  for (let index = 3; index < pixels.length; index += 4) if (pixels[index] >= 155) return true;
  return false;
};

export interface PreparedImageEdit {
  image: string;
  mask?: string;
  originalImage: Blob;
  compositeMask?: Blob;
  panelTrimComposition?: PanelTrimComposition;
  requestWidth: number;
  requestHeight: number;
  sourceWidth: number;
  sourceHeight: number;
  focusedGeometry?: ImageEditFocusedGeometry;
}

/** 全尺寸蒙版先按 1/8 二值化再恢复请求尺寸；回贴沿用标准羽化并按扩图语义处理补白。 */
export const prepareImageEdit = async (edit: {
  operation: ImageEditOperation;
  image: string;
  mask?: string;
  focused?: boolean;
  focusedRect?: ImageEditRect;
  minimumContextArea?: number;
  /** 图生图在 V5 透明背景开启时保留底图 Alpha 通道，不垫白底。 */
  preserveTransparency?: boolean;
}): Promise<PreparedImageEdit> => {
  const originalImage = await dataUrlToBlob(edit.image);
  const imageBitmap = await loadBitmap(originalImage);
  const originalWidth = imageBitmap.width;
  const originalHeight = imageBitmap.height;
  const sourceMask = edit.mask ? await loadBitmap(edit.mask) : null;
  const sourceMaskCanvas = sourceMask ? createCanvas(originalWidth, originalHeight) : null;
  const sourceMaskContext = sourceMaskCanvas?.getContext('2d') || null;
  if (sourceMask && sourceMaskContext) {
    sourceMaskContext.imageSmoothingEnabled = false;
    sourceMaskContext.drawImage(sourceMask, 0, 0, originalWidth, originalHeight);
  }

  let requestImageCanvas: HTMLCanvasElement;
  let lowResolutionMaskCanvas: HTMLCanvasElement | undefined;
  let requestMaskCanvas: HTMLCanvasElement | undefined;
  let compositeMaskCanvas: HTMLCanvasElement | undefined;
  let focusedGeometry: ImageEditFocusedGeometry | undefined;

  if (edit.operation === 'inpaint' && edit.focused && edit.focusedRect) {
    focusedGeometry = getFocusedImageEditGeometry(originalWidth, originalHeight, edit.focusedRect, edit.minimumContextArea);
    requestImageCanvas = createCanvas(focusedGeometry.requestWidth, focusedGeometry.requestHeight);
    const requestImageContext = requestImageCanvas.getContext('2d');
    if (!requestImageContext) throw new Error('无法创建聚焦重绘图片画布');
    requestImageContext.fillStyle = '#ffffff';
    requestImageContext.fillRect(0, 0, requestImageCanvas.width, requestImageCanvas.height);
    requestImageContext.imageSmoothingQuality = 'high';
    requestImageContext.drawImage(imageBitmap, focusedGeometry.crop.x, focusedGeometry.crop.y, focusedGeometry.crop.width, focusedGeometry.crop.height, 0, 0, focusedGeometry.requestWidth, focusedGeometry.requestHeight);

    const focusedCropMaskCanvas = createCanvas(focusedGeometry.crop.width, focusedGeometry.crop.height);
    const focusedCropContext = focusedCropMaskCanvas.getContext('2d');
    if (!focusedCropContext) throw new Error('无法创建聚焦重绘裁剪蒙版');
    if (sourceMaskCanvas && sourceMaskContext && hasMaskInRect(sourceMaskContext, focusedGeometry.inner)) {
      focusedCropContext.drawImage(sourceMaskCanvas, focusedGeometry.crop.x, focusedGeometry.crop.y, focusedGeometry.crop.width, focusedGeometry.crop.height, 0, 0, focusedGeometry.crop.width, focusedGeometry.crop.height);
      const compositeImage = focusedCropContext.getImageData(0, 0, focusedCropMaskCanvas.width, focusedCropMaskCanvas.height);
      const innerX = focusedGeometry.inner.x - focusedGeometry.crop.x;
      const innerY = focusedGeometry.inner.y - focusedGeometry.crop.y;
      for (let y = 0; y < focusedCropMaskCanvas.height; y += 1) {
        for (let x = 0; x < focusedCropMaskCanvas.width; x += 1) {
          if (x < innerX || x >= innerX + focusedGeometry.inner.width || y < innerY || y >= innerY + focusedGeometry.inner.height) {
            compositeImage.data[(y * focusedCropMaskCanvas.width + x) * 4 + 3] = 0;
          }
        }
      }
      focusedCropContext.putImageData(compositeImage, 0, 0);
    } else {
      focusedCropContext.fillStyle = '#ffffff';
      focusedCropContext.fillRect(focusedGeometry.inner.x - focusedGeometry.crop.x, focusedGeometry.inner.y - focusedGeometry.crop.y, focusedGeometry.inner.width, focusedGeometry.inner.height);
      focusedGeometry.fullSizeMask = true;
    }

    const focusedRequestMaskCanvas = createCanvas(focusedGeometry.requestWidth, focusedGeometry.requestHeight);
    const focusedRequestMaskContext = focusedRequestMaskCanvas.getContext('2d');
    if (!focusedRequestMaskContext) throw new Error('无法创建聚焦重绘请求蒙版画布');
    focusedRequestMaskContext.imageSmoothingEnabled = false;
    focusedRequestMaskContext.drawImage(focusedCropMaskCanvas, 0, 0, focusedCropMaskCanvas.width, focusedCropMaskCanvas.height, 0, 0, focusedRequestMaskCanvas.width, focusedRequestMaskCanvas.height);

    lowResolutionMaskCanvas = buildThresholdMask(focusedRequestMaskCanvas, focusedGeometry.requestWidth, focusedGeometry.requestHeight, Math.max(8, focusedGeometry.requestWidth / 8), Math.max(8, focusedGeometry.requestHeight / 8));
    requestMaskCanvas = buildRequestMaskFromLowResolutionMask(lowResolutionMaskCanvas, focusedGeometry.requestWidth, focusedGeometry.requestHeight);
    compositeMaskCanvas = buildCompositeMaskFromLowResolutionMask(lowResolutionMaskCanvas, focusedGeometry.requestWidth, focusedGeometry.requestHeight, edit.operation);
  } else {
    requestImageCanvas = createCanvas(originalWidth, originalHeight);
    const requestImageContext = requestImageCanvas.getContext('2d');
    if (!requestImageContext) throw new Error('无法创建图片编辑画布');
    if (!edit.preserveTransparency) {
      requestImageContext.fillStyle = '#ffffff';
      requestImageContext.fillRect(0, 0, originalWidth, originalHeight);
    }
    requestImageContext.drawImage(imageBitmap, 0, 0, originalWidth, originalHeight);

    if (sourceMaskCanvas) {
      const requestWidth = requestImageCanvas.width;
      const requestHeight = requestImageCanvas.height;
      lowResolutionMaskCanvas = buildThresholdMask(sourceMaskCanvas, originalWidth, originalHeight, Math.max(8, requestWidth / 8), Math.max(8, requestHeight / 8));
      requestMaskCanvas = buildRequestMaskFromLowResolutionMask(lowResolutionMaskCanvas, requestWidth, requestHeight);
      compositeMaskCanvas = buildCompositeMaskFromLowResolutionMask(lowResolutionMaskCanvas, originalWidth, originalHeight, edit.operation);
    }
  }

  imageBitmap.close();
  sourceMask?.close();
  const requestWidth = requestImageCanvas.width;
  const requestHeight = requestImageCanvas.height;

  return {
    image: canvasToDataUrl(requestImageCanvas),
    mask: requestMaskCanvas ? canvasToDataUrl(requestMaskCanvas) : undefined,
    originalImage,
    compositeMask: compositeMaskCanvas ? await canvasToBlob(compositeMaskCanvas) : undefined,
    requestWidth,
    requestHeight,
    sourceWidth: originalWidth,
    sourceHeight: originalHeight,
    focusedGeometry,
  };
};

/** 将 NovelAI 编辑结果按预处理的羽化蒙版合成回原图，Focused 结果会先缩回原选区；只消费原图、羽化蒙版与聚焦几何。 */
export const composeImageEditResult = async (result: Blob, prepared: Pick<PreparedImageEdit, 'originalImage' | 'compositeMask' | 'focusedGeometry' | 'panelTrimComposition'>) => {
  if (prepared.panelTrimComposition) {
    const { composeTrimmedPanelsCanvas } = await import('./comic/comicPanelTrimCanvas');
    return composeTrimmedPanelsCanvas(result, prepared.panelTrimComposition, prepared.originalImage);
  }
  if (!prepared.compositeMask) return result;
  const baseBitmap = await loadBitmap(prepared.originalImage);
  const resultBitmap = await loadBitmap(result);
  const maskBitmap = await loadBitmap(prepared.compositeMask);
  const output = createCanvas(baseBitmap.width, baseBitmap.height);
  const outputContext = output.getContext('2d');
  if (!outputContext) throw new Error('无法创建图片合成画布');
  outputContext.drawImage(baseBitmap, 0, 0);

  const generated = createCanvas(baseBitmap.width, baseBitmap.height);
  const generatedContext = generated.getContext('2d');
  const fullMask = createCanvas(baseBitmap.width, baseBitmap.height);
  const fullMaskContext = fullMask.getContext('2d');
  if (!generatedContext || !fullMaskContext) throw new Error('无法创建图片合成图层');
  const geometry = prepared.focusedGeometry;
  if (geometry) {
    generatedContext.drawImage(resultBitmap, 0, 0, resultBitmap.width, resultBitmap.height, geometry.crop.x, geometry.crop.y, geometry.crop.width, geometry.crop.height);
    fullMaskContext.drawImage(maskBitmap, 0, 0, maskBitmap.width, maskBitmap.height, geometry.crop.x, geometry.crop.y, geometry.crop.width, geometry.crop.height);
  } else {
    generatedContext.drawImage(resultBitmap, 0, 0, baseBitmap.width, baseBitmap.height);
    fullMaskContext.drawImage(maskBitmap, 0, 0, maskBitmap.width, maskBitmap.height, 0, 0, baseBitmap.width, baseBitmap.height);
  }

  generatedContext.globalCompositeOperation = 'destination-in';
  generatedContext.drawImage(fullMask, 0, 0);
  generatedContext.globalCompositeOperation = 'source-over';

  outputContext.globalCompositeOperation = 'destination-out';
  outputContext.drawImage(fullMask, 0, 0);
  outputContext.globalCompositeOperation = 'lighter';
  outputContext.drawImage(generated, 0, 0);
  outputContext.globalCompositeOperation = 'source-over';

  baseBitmap.close();
  resultBitmap.close();
  maskBitmap.close();
  return canvasToBlob(output);
};

export type ImageQuickTransform = 'rotate-cw' | 'rotate-ccw' | 'flip-h' | 'flip-v';

/** 对底图执行无损 90° 旋转或水平/垂直翻转，并返回 PNG DataURL 与新尺寸。 */
export const transformImageDataUrl = async (dataUrl: string, transform: ImageQuickTransform): Promise<{ dataUrl: string; width: number; height: number }> => {
  const bitmap = await loadBitmap(dataUrl);
  try {
    const swap = transform === 'rotate-cw' || transform === 'rotate-ccw';
    const width = swap ? bitmap.height : bitmap.width;
    const height = swap ? bitmap.width : bitmap.height;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建图片变换画布');
    ctx.save();
    if (transform === 'rotate-cw') {
      ctx.translate(width, 0);
      ctx.rotate(Math.PI / 2);
    } else if (transform === 'rotate-ccw') {
      ctx.translate(0, height);
      ctx.rotate(-Math.PI / 2);
    } else if (transform === 'flip-h') {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    } else if (transform === 'flip-v') {
      ctx.translate(0, height);
      ctx.scale(1, -1);
    }
    ctx.drawImage(bitmap, 0, 0);
    ctx.restore();
    return { dataUrl: canvasToDataUrl(canvas), width, height };
  } finally {
    bitmap.close();
  }
};

/** 生成指定尺寸与底色的空白画布 PNG DataURL，用于「新建画布」直接起稿。 */
export const createBlankCanvasDataUrl = (width: number, height: number, background: 'white' | 'gray' | 'transparent' = 'white'): string => {
  const snapped = snapImageEditDimensions(width, height);
  const canvas = createCanvas(snapped.width, snapped.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建空白画布');
  if (background === 'white') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, snapped.width, snapped.height);
  } else if (background === 'gray') {
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, 0, snapped.width, snapped.height);
  }
  return canvasToDataUrl(canvas);
};

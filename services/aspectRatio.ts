/**
 * 画幅比例预设与基于 Opus 免费基准点的尺寸缩放计算服务。
 */

export interface AspectRatioPreset {
  id: string;
  label: string;
  ratio: string;
  widthRatio: number;
  heightRatio: number;
  description: string;
  category: 'portrait' | 'landscape' | 'square';
  /** 1.0x 基准档位下的默认像素尺寸（均为 64 的倍数且 <= 1,048,576） */
  baseWidth: number;
  baseHeight: number;
}

export const OPUS_FREE_PIXEL_LIMIT = 1048576; // 1024 * 1024
export const NOVELAI_MAX_DIMENSION = 2048;
export const NOVELAI_MAX_PIXELS = 1536 * 2048; // 3,145,728
export const RESOLUTION_STEP = 64;
export const GENERATION_MIN_DIMENSION = 64;
export const GENERATION_MAX_DIMENSION = NOVELAI_MAX_DIMENSION;

export const BUILTIN_ASPECT_RATIOS: AspectRatioPreset[] = [
  // 方形
  {
    id: '1:1',
    label: '1:1 方形',
    ratio: '1:1',
    widthRatio: 1,
    heightRatio: 1,
    description: '头像 / 社交配图 / 贴纸',
    category: 'square',
    baseWidth: 1024,
    baseHeight: 1024,
  },
  // 竖屏
  {
    id: '2:3',
    label: '2:3 经典写真',
    ratio: '2:3',
    widthRatio: 2,
    heightRatio: 3,
    description: 'NovelAI 官方人像写真',
    category: 'portrait',
    baseWidth: 832,
    baseHeight: 1216,
  },
  {
    id: '3:4',
    label: '3:4 标准竖屏',
    ratio: '3:4',
    widthRatio: 3,
    heightRatio: 4,
    description: '常见竖插画 / 立绘',
    category: 'portrait',
    baseWidth: 896,
    baseHeight: 1152,
  },
  {
    id: '9:16',
    label: '9:16 手机壁纸',
    ratio: '9:16',
    widthRatio: 9,
    heightRatio: 16,
    description: '全面屏手机壁纸 / 故事',
    category: 'portrait',
    baseWidth: 768,
    baseHeight: 1344,
  },
  {
    id: '1:2',
    label: '1:2 超长立绘',
    ratio: '1:2',
    widthRatio: 1,
    heightRatio: 2,
    description: '全身立绘 / 长条卡片',
    category: 'portrait',
    baseWidth: 704,
    baseHeight: 1408,
  },
  {
    id: '9:21',
    label: '9:21 极长竖屏',
    ratio: '9:21',
    widthRatio: 9,
    heightRatio: 21,
    description: '超长折叠屏壁纸',
    category: 'portrait',
    baseWidth: 640,
    baseHeight: 1536,
  },
  // 横屏
  {
    id: '3:2',
    label: '3:2 经典横屏',
    ratio: '3:2',
    widthRatio: 3,
    heightRatio: 2,
    description: 'NovelAI 官方横向插画',
    category: 'landscape',
    baseWidth: 1216,
    baseHeight: 832,
  },
  {
    id: '4:3',
    label: '4:3 标准横屏',
    ratio: '4:3',
    widthRatio: 4,
    heightRatio: 3,
    description: '传统电脑壁纸 / CG 场景',
    category: 'landscape',
    baseWidth: 1152,
    baseHeight: 896,
  },
  {
    id: '16:9',
    label: '16:9 电脑宽屏',
    ratio: '16:9',
    widthRatio: 16,
    heightRatio: 9,
    description: '桌面宽屏壁纸 / 1080P',
    category: 'landscape',
    baseWidth: 1344,
    baseHeight: 768,
  },
  {
    id: '2:1',
    label: '2:1 横幅长图',
    ratio: '2:1',
    widthRatio: 2,
    heightRatio: 1,
    description: '横幅 Banner / 宽景图',
    category: 'landscape',
    baseWidth: 1408,
    baseHeight: 704,
  },
  {
    id: '21:9',
    label: '21:9 电影画幅',
    ratio: '21:9',
    widthRatio: 21,
    heightRatio: 9,
    description: '宽银幕大场景 / 电影长卷',
    category: 'landscape',
    baseWidth: 1536,
    baseHeight: 640,
  },
];

export const normalizeTo64Step = (value: number) => {
  const finite = Number.isFinite(value) ? value : RESOLUTION_STEP;
  return Math.min(GENERATION_MAX_DIMENSION, Math.max(GENERATION_MIN_DIMENSION, Math.round(finite / RESOLUTION_STEP) * RESOLUTION_STEP));
};

export const getMaxDimensionsForRatio = (preset: AspectRatioPreset): { width: number; height: number; maxScale: number } => {
  let rawWidth = preset.baseWidth;
  let rawHeight = preset.baseHeight;

  if (preset.baseWidth >= preset.baseHeight) {
    rawWidth = NOVELAI_MAX_DIMENSION;
    rawHeight = Math.round((rawWidth * (preset.baseHeight / preset.baseWidth)) / RESOLUTION_STEP) * RESOLUTION_STEP;
  } else {
    rawHeight = NOVELAI_MAX_DIMENSION;
    rawWidth = Math.round((rawHeight * (preset.baseWidth / preset.baseHeight)) / RESOLUTION_STEP) * RESOLUTION_STEP;
  }

  // 若总像素超出官方 3,145,728 限制，按原比例等比缩小
  if (rawWidth * rawHeight > NOVELAI_MAX_PIXELS) {
    const scaleFactor = Math.sqrt(NOVELAI_MAX_PIXELS / (rawWidth * rawHeight));
    rawWidth = Math.floor((rawWidth * scaleFactor) / RESOLUTION_STEP) * RESOLUTION_STEP;
    rawHeight = Math.floor((rawHeight * scaleFactor) / RESOLUTION_STEP) * RESOLUTION_STEP;

    while (rawWidth * rawHeight > NOVELAI_MAX_PIXELS && (rawWidth > RESOLUTION_STEP && rawHeight > RESOLUTION_STEP)) {
      if (preset.baseWidth >= preset.baseHeight) {
        rawWidth -= RESOLUTION_STEP;
        rawHeight = Math.floor((rawWidth * (preset.baseHeight / preset.baseWidth)) / RESOLUTION_STEP) * RESOLUTION_STEP;
      } else {
        rawHeight -= RESOLUTION_STEP;
        rawWidth = Math.floor((rawHeight * (preset.baseWidth / preset.baseHeight)) / RESOLUTION_STEP) * RESOLUTION_STEP;
      }
    }
  }

  const maxScale = Number((Math.max(rawWidth / preset.baseWidth, rawHeight / preset.baseHeight)).toFixed(2));
  return {
    width: Math.max(GENERATION_MIN_DIMENSION, Math.min(NOVELAI_MAX_DIMENSION, rawWidth)),
    height: Math.max(GENERATION_MIN_DIMENSION, Math.min(NOVELAI_MAX_DIMENSION, rawHeight)),
    maxScale,
  };
};

export const getMaxScaleForRatio = (preset: AspectRatioPreset): number => {
  return getMaxDimensionsForRatio(preset).maxScale;
};

export const calculateDimensionsForRatio = (
  preset: AspectRatioPreset,
  scale: number,
): { width: number; height: number } => {
  const maxInfo = getMaxDimensionsForRatio(preset);
  const effectiveScale = Math.max(1.0, Math.min(maxInfo.maxScale, scale));
  if (Math.abs(effectiveScale - 1.0) < 0.001) {
    return { width: preset.baseWidth, height: preset.baseHeight };
  }
  if (Math.abs(effectiveScale - maxInfo.maxScale) < 0.001) {
    return { width: maxInfo.width, height: maxInfo.height };
  }

  let rawWidth = Math.round((preset.baseWidth * effectiveScale) / RESOLUTION_STEP) * RESOLUTION_STEP;
  let rawHeight = Math.round((preset.baseHeight * effectiveScale) / RESOLUTION_STEP) * RESOLUTION_STEP;

  // 约束单边不超过 NovelAI 官方最大上限 2048
  if (rawWidth > NOVELAI_MAX_DIMENSION) {
    const ratio = preset.baseHeight / preset.baseWidth;
    rawWidth = NOVELAI_MAX_DIMENSION;
    rawHeight = Math.round((rawWidth * ratio) / RESOLUTION_STEP) * RESOLUTION_STEP;
  }
  if (rawHeight > NOVELAI_MAX_DIMENSION) {
    const ratio = preset.baseWidth / preset.baseHeight;
    rawHeight = NOVELAI_MAX_DIMENSION;
    rawWidth = Math.round((rawHeight * ratio) / RESOLUTION_STEP) * RESOLUTION_STEP;
  }

  // 约束总像素不超过 NovelAI 官方上限 1536 * 2048 = 3,145,728
  while (rawWidth * rawHeight > NOVELAI_MAX_PIXELS && (rawWidth > RESOLUTION_STEP || rawHeight > RESOLUTION_STEP)) {
    if (rawWidth >= rawHeight) {
      rawWidth -= RESOLUTION_STEP;
    } else {
      rawHeight -= RESOLUTION_STEP;
    }
  }

  return {
    width: Math.max(GENERATION_MIN_DIMENSION, Math.min(NOVELAI_MAX_DIMENSION, rawWidth)),
    height: Math.max(GENERATION_MIN_DIMENSION, Math.min(NOVELAI_MAX_DIMENSION, rawHeight)),
  };
};

export interface DiscreteScaleStep {
  width: number;
  height: number;
  scale: number;
}

/** 返回该画幅从 1.0x 免费基准到官方封顶的全部有效 64px 离散档位（去重且单调递增），避免滑条虚滑。 */
export const getDiscreteScaleStepsForRatio = (preset: AspectRatioPreset): DiscreteScaleStep[] => {
  const maxInfo = getMaxDimensionsForRatio(preset);
  const seen = new Set<string>();
  const steps: DiscreteScaleStep[] = [];
  const totalTicks = Math.max(0, Math.round((maxInfo.maxScale - 1.0) * 100));
  for (let index = 0; index <= totalTicks; index++) {
    const dims = calculateDimensionsForRatio(preset, 1.0 + index / 100);
    const key = `${dims.width}x${dims.height}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const actualScale = index === 0
      ? 1.0
      : Number(Math.min(maxInfo.maxScale, Math.max(1.0, Math.max(dims.width / preset.baseWidth, dims.height / preset.baseHeight))).toFixed(2));
    steps.push({ width: dims.width, height: dims.height, scale: actualScale });
  }
  const last = steps[steps.length - 1];
  if (!last || last.width !== maxInfo.width || last.height !== maxInfo.height) {
    steps.push({ width: maxInfo.width, height: maxInfo.height, scale: maxInfo.maxScale });
  }
  return steps;
};

export const detectClosestAspectRatio = (width: number, height: number): { preset: AspectRatioPreset; scale: number } => {
  const fallback = BUILTIN_ASPECT_RATIOS.find(p => p.id === '2:3') || BUILTIN_ASPECT_RATIOS[0];
  if (!width || !height) return { preset: fallback, scale: 1.0 };

  for (const preset of BUILTIN_ASPECT_RATIOS) {
    if (preset.baseWidth === width && preset.baseHeight === height) {
      return { preset, scale: 1.0 };
    }
  }

  const currentRatio = width / height;
  let bestPreset = fallback;
  let minRatioDiff = Infinity;

  for (const preset of BUILTIN_ASPECT_RATIOS) {
    const targetRatio = preset.baseWidth / preset.baseHeight;
    const diff = Math.abs(currentRatio - targetRatio);
    if (diff < minRatioDiff) {
      minRatioDiff = diff;
      bestPreset = preset;
    }
  }

  const maxInfo = getMaxDimensionsForRatio(bestPreset);
  const rawScale = Math.max(width / bestPreset.baseWidth, height / bestPreset.baseHeight);
  const scale = Number(Math.max(1.0, Math.min(maxInfo.maxScale, Math.round(rawScale * 20) / 20)).toFixed(2));
  return { preset: bestPreset, scale };
};

/**
 * 将超出免费像素上限的分辨率等比收敛到 Opus 免费基准（均为 64 的倍数且 totalPixels <= freeMaxArea）。
 * 已处于免费范围内时原样返回，避免破坏用户自选的小尺寸或非标准免费分辨率。
 */
export const clampToFreeResolution = (
  width: number,
  height: number,
  freeMaxArea: number = OPUS_FREE_PIXEL_LIMIT,
): { width: number; height: number } => {
  const safeW = Number(width) || 832;
  const safeH = Number(height) || 1216;
  const limit = Number(freeMaxArea) > 0 ? freeMaxArea : OPUS_FREE_PIXEL_LIMIT;
  if (safeW * safeH <= limit) return { width: safeW, height: safeH };

  const detected = detectClosestAspectRatio(safeW, safeH);
  const baseRatio = detected.preset.baseWidth / detected.preset.baseHeight;
  const currentRatio = safeW / safeH;
  if (Math.abs(currentRatio - baseRatio) / baseRatio < 0.06 && detected.preset.baseWidth * detected.preset.baseHeight <= limit) {
    return { width: detected.preset.baseWidth, height: detected.preset.baseHeight };
  }

  const scaleFactor = Math.sqrt(limit / (safeW * safeH));
  let clampedW = Math.max(GENERATION_MIN_DIMENSION, Math.floor((safeW * scaleFactor) / RESOLUTION_STEP) * RESOLUTION_STEP);
  let clampedH = Math.max(GENERATION_MIN_DIMENSION, Math.floor((safeH * scaleFactor) / RESOLUTION_STEP) * RESOLUTION_STEP);
  while (clampedW * clampedH > limit && (clampedW > RESOLUTION_STEP || clampedH > RESOLUTION_STEP)) {
    if (clampedW >= clampedH && clampedW > RESOLUTION_STEP) clampedW -= RESOLUTION_STEP;
    else if (clampedH > RESOLUTION_STEP) clampedH -= RESOLUTION_STEP;
    else break;
  }
  return { width: clampedW, height: clampedH };
};

/** 开启「强制免费」时返回收敛到免费像素上限的参数副本；关闭或原尺寸已免费时原样返回。 */
export const applyForceFreeResolution = <T extends { width?: number; height?: number }>(
  params: T,
  forceFreeResolution: boolean,
  freeMaxArea: number = OPUS_FREE_PIXEL_LIMIT,
): T => {
  if (!forceFreeResolution) return params;
  const w = Number(params.width) || 832;
  const h = Number(params.height) || 1216;
  const clamped = clampToFreeResolution(w, h, freeMaxArea);
  if (clamped.width === w && clamped.height === h) return params;
  return { ...params, width: clamped.width, height: clamped.height };
};

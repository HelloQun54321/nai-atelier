import { parseErrorResponse } from './api';
import { readActiveNaiKey } from './naiKeyStorage';
import { beginExportTarget, saveExportBlob, type ExportReceipt } from './exportLocation';
import { formatLocalExportStamp } from './exportOrganization';
import { canvasToDataUrl, dataUrlToBlob, snapImageEditDimensions } from './imageEdit';
import { DEFAULT_NAI_RUNTIME, getCachedNaiRuntimeConfig } from './naiRuntime';
import { estimateNaiBilling } from '../worker/naiBilling.mjs';

export type NaiAugmentReqType = 'bg-removal' | 'lineart' | 'sketch' | 'declutter' | 'colorize' | 'emotion';

export interface NaiAugmentToolDef {
  id: NaiAugmentReqType;
  label: string;
  supportsDefry?: boolean;
  supportsPrompt?: boolean;
  isEmotion?: boolean;
  alwaysPaid?: boolean;
}

/** 官方 Director Tools 6 大工具元信息。 */
export const NAI_AUGMENT_TOOLS: ReadonlyArray<NaiAugmentToolDef> = [
  { id: 'bg-removal', label: '去除背景', alwaysPaid: true },
  { id: 'lineart', label: '提取线稿' },
  { id: 'sketch', label: '生成草图' },
  { id: 'colorize', label: '智能上色', supportsDefry: true, supportsPrompt: true },
  { id: 'emotion', label: '表情转换', supportsDefry: true, supportsPrompt: true, isEmotion: true },
  { id: 'declutter', label: '清理杂物' },
];

/** 官方 Emotion 合法情绪关键词（请求时按 `<mood>;;<prompt>` 格式拼接）。 */
export const NAI_AUGMENT_EMOTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'neutral', label: '中性（Neutral）' },
  { id: 'happy', label: '开心（Happy）' },
  { id: 'sad', label: '悲伤（Sad）' },
  { id: 'angry', label: '愤怒（Angry）' },
  { id: 'scared', label: '恐惧（Scared）' },
  { id: 'surprised', label: '惊讶（Surprised）' },
  { id: 'tired', label: '疲惫（Tired）' },
  { id: 'excited', label: '兴奋（Excited）' },
  { id: 'nervous', label: '紧张（Nervous）' },
  { id: 'thinking', label: '思考（Thinking）' },
  { id: 'confused', label: '困惑（Confused）' },
  { id: 'shy', label: '害羞（Shy）' },
  { id: 'disgusted', label: '厌恶（Disgusted）' },
  { id: 'smug', label: '得意（Smug）' },
  { id: 'bored', label: '无聊（Bored）' },
  { id: 'laughing', label: '大笑（Laughing）' },
  { id: 'irritated', label: '烦躁（Irritated）' },
  { id: 'aroused', label: '动情（Aroused）' },
  { id: 'embarrassed', label: '窘迫（Embarrassed）' },
  { id: 'worried', label: '担忧（Worried）' },
  { id: 'love', label: '爱意（Love）' },
  { id: 'determined', label: '坚定（Determined）' },
  { id: 'hurt', label: '痛苦（Hurt）' },
  { id: 'playful', label: '俏皮（Playful）' },
];

/** bg-removal 返回 3 张图时的官方语义标签。 */
export const BG_REMOVAL_VARIANT_LABELS = ['抠图透明', '重绘主体', '融合透明'] as const;

export interface NaiAugmentImage {
  name: string;
  mimeType: string;
  dataUrl: string;
}

export interface NaiAugmentResponse {
  reqType: NaiAugmentReqType;
  width: number;
  height: number;
  images: NaiAugmentImage[];
}

export interface NaiAugmentCostEstimate {
  cost: number;
  freeOnOpus: boolean;
  alwaysPaid: boolean;
  label: string;
}

/** 构造官方 Emotion prompt：`<mood>;;<extraPrompt>`。 */
export const formatEmotionAugmentPrompt = (mood: string, extraPrompt = ''): string => {
  const cleanMood = (mood || 'neutral').trim().toLowerCase();
  const cleanExtra = extraPrompt.trim();
  return cleanExtra ? `${cleanMood};;${cleanExtra}` : `${cleanMood};;`;
};

/**
 * 估算导演工具 Anlas 消耗：
 * - 普通工具（lineart / sketch / declutter / colorize / emotion）：标准 28 步同量级，Opus 且 ≤1,048,576 像素免费；
 * - 去除背景（bg-removal）：官方 3× 算力且不走 Opus 免费（约 3× 基准 + 5 Anlas）。
 */
export const estimateAugmentCost = (
  reqType: NaiAugmentReqType,
  width: number,
  height: number,
  options: { opusActive?: boolean; perUseChannel?: boolean } = {},
): NaiAugmentCostEstimate => {
  if (options.perUseChannel) {
    return { cost: 0, freeOnOpus: false, alwaysPaid: false, label: '按渠道计费' };
  }
  const runtime = getCachedNaiRuntimeConfig() || DEFAULT_NAI_RUNTIME;
  const safeW = Math.max(64, Math.round(width || 832));
  const safeH = Math.max(64, Math.round(height || 1216));
  const basePaid = estimateNaiBilling(
    { width: safeW, height: safeH, steps: 28, samples: 1, strength: 1 },
    'nai-diffusion-4-5-full',
    runtime,
    false,
    false,
  ).cost;

  if (reqType === 'bg-removal') {
    const cost = Math.max(5, Math.ceil(basePaid * 3) + 5);
    return { cost, freeOnOpus: false, alwaysPaid: true, label: `约 ${cost} Anlas` };
  }

  const freeOnOpus = Boolean(options.opusActive) && safeW * safeH <= runtime.freeMaxArea;
  if (freeOnOpus) {
    return { cost: 0, freeOnOpus: true, alwaysPaid: false, label: '免费' };
  }
  return { cost: basePaid, freeOnOpus: false, alwaysPaid: false, label: `约 ${basePaid} Anlas` };
};

/** 将任意图片 URL/DataURL 读出并归一化到导演工具合法尺寸（64..4096 且面积 ≤4,194,304）。 */
export const prepareImageForAugment = async (imageUrl: string): Promise<{ dataUrl: string; width: number; height: number }> => {
  const response = await fetch(imageUrl);
  if (!response.ok) throw new Error(`无法读取源图片（${response.status}）`);
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  try {
    const target = snapImageEditDimensions(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建图片处理画布');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, target.width, target.height);
    return { dataUrl: canvasToDataUrl(canvas), width: target.width, height: target.height };
  } finally {
    bitmap.close();
  }
};

/** 调用本地网关 `/api/nai/augment` 执行官方导演工具。 */
export const runNaiAugment = async (params: {
  reqType: NaiAugmentReqType;
  imageDataUrl: string;
  width: number;
  height: number;
  defry?: number;
  prompt?: string;
  apiKey?: string;
}): Promise<NaiAugmentResponse> => {
  const key = (params.apiKey || readActiveNaiKey()).trim();
  if (!key) throw new Error('请先配置 NovelAI API Key');
  const body: Record<string, unknown> = {
    req_type: params.reqType,
    image: params.imageDataUrl,
    width: Math.round(params.width),
    height: Math.round(params.height),
  };
  if (params.reqType === 'colorize' || params.reqType === 'emotion') {
    body.defry = Math.max(0, Math.min(5, Math.round(params.defry ?? 0)));
    if (params.prompt !== undefined) body.prompt = params.prompt;
  }
  const response = await fetch('/api/nai/augment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await parseErrorResponse(response);
  return response.json() as Promise<NaiAugmentResponse>;
};

/** 导出单张导演工具成品到本地下载/导出目录。 */
export const downloadAugmentImage = async (
  dataUrl: string,
  reqType: NaiAugmentReqType,
  variantIndex = 0,
  target = beginExportTarget(),
): Promise<ExportReceipt> => {
  const blob = await dataUrlToBlob(dataUrl);
  const stamp = formatLocalExportStamp();
  const suffix = variantIndex > 0 ? `_${variantIndex + 1}` : '';
  return saveExportBlob(blob, `director_${reqType}_${stamp}${suffix}.png`, target, { category: 'images-postprocess' });
};

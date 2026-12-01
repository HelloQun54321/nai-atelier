import { api } from './api';
import {
  extractAitagPromptBase,
  formatAitagMetadataJson,
  getAitagGenerationFlags,
  getAitagMetadataText as readAitagMetadataText,
  getAitagPositivePromptText as readAitagPositivePromptText,
  pickAitagModelName,
} from './aitagMetadataCore';
import { promptHasArtistTags } from './styleRollSeed';
import { getNaiModelDisplayLabel, resolveNaiMetadataModel } from './naiModels';
import type { PromptChain } from '../types';

const AITAG_IMAGE_BASE_URL = 'https://ai-img.10118899.xyz/';
const AITAG_SOURCE_TYPE = 'nai';

export interface AitagFirstImageMeta {
  /** 原始模型名，前端再映射成注册表标签。 */
  model: string;
  /** 首图正向提示词（基础词 + 角色词），用于画师串与提示词细筛。 */
  promptText: string;
  width: number;
  height: number;
  hasVibe: boolean;
  hasPrecise: boolean;
  hasMetadata: boolean;
}

export interface AitagWorkSummary {
  id: number;
  userId?: number;
  userid?: number;
  user_id?: number;
  author_id?: number;
  userName?: string;
  user_name?: string;
  authorName?: string;
  author_name?: string;
  title?: string;
  caption?: string;
  tags?: string | string[];
  create_date?: string;
  AI_type?: string;
  ai_type?: string;
  remote_cover_url?: string;
  local_cover_url?: string;
  cover_status?: string;
  cover_cached_at?: number;
  remoteFirstImageUrl?: string;
  localFirstImageUrl?: string;
  firstImageStatus?: string;
  firstImageCachedAt?: number;
  first_image?: AitagImage;
  first_image_cached_at?: number;
  /** 列表响应自带的派生结论；列表不再下发完整 ai_json，卡片筛选与展示读这里。 */
  firstImageMeta?: AitagFirstImageMeta | null;
  firstImage?: AitagImage;
  hasCachedDetail?: boolean;
  hasFullyCachedImages?: boolean;
  detailCachedAt?: number;
  isFavorite?: boolean;
  is_favorite?: number | boolean;
  favoriteAt?: number;
  favorite_at?: number;
  total_view?: number;
  total_bookmarks?: number;
  image_count?: number;
  imageCount?: number;
  original_urls?: string | string[];
  originalUrls?: string | string[];
  image_urls?: string | string[];
  imageUrls?: string | string[];
}

export interface AitagImage {
  id: number;
  work_id: number;
  author_id: number;
  image_type: string;
  model?: string;
  type?: string;
  generation_type?: string;
  action?: string;
  file_name: string;
  image_path?: string;
  remote_image_url?: string;
  local_image_url?: string;
  image_cache_status?: string;
  image_cached_at?: number;
  ai_json?: string | Record<string, any>;
  prompt_text?: string;
}

export interface AitagWorkDetail {
  work: AitagWorkSummary & {
    json?: string;
    original_urls?: string | string[];
  };
  images: AitagImage[];
  isPreviewOnly?: boolean;
}

export interface AitagWorkMetadataLookupResult {
  found: boolean;
  source?: 'cache' | 'remote';
  detail: AitagWorkDetail | null;
}

export interface AitagSearchResponse {
  page: number;
  page_size: number;
  total: number;
  items: AitagWorkSummary[];
  /** 服务端按画师等条件二次过滤前的原始条数，用于判断远程是否还有下一页。 */
  rawItemCount?: number;
  source?: 'cache' | 'remote';
  status?: AitagCacheStatus;
  offline?: boolean;
}

/** 首图关键字段与旧对象一致时复用旧引用，渲染路径按对象缓存的派生结果才不会每页作废。 */
const sameAitagImage = (left: AitagImage, right: AitagImage) =>
  left === right || (
    left.id === right.id &&
    left.file_name === right.file_name &&
    left.model === right.model &&
    left.image_type === right.image_type &&
    left.local_image_url === right.local_image_url &&
    left.remote_image_url === right.remote_image_url &&
    left.image_cached_at === right.image_cached_at &&
    left.prompt_text === right.prompt_text &&
    left.ai_json === right.ai_json
  );

const sameAitagWork = (left: AitagWorkSummary, right: AitagWorkSummary) =>
  left.firstImage === right.firstImage &&
  left.localFirstImageUrl === right.localFirstImageUrl &&
  left.firstImageStatus === right.firstImageStatus &&
  left.hasCachedDetail === right.hasCachedDetail &&
  left.hasFullyCachedImages === right.hasFullyCachedImages &&
  left.userId === right.userId &&
  left.userName === right.userName &&
  left.title === right.title &&
  left.caption === right.caption &&
  String(left.tags) === String(right.tags) &&
  left.isFavorite === right.isFavorite &&
  left.image_count === right.image_count;

/** 翻页可能重叠；同一作品就地更新，迟到的列表摘要不能抹掉已补齐的资料。 */
export const mergeAitagWorks = (previous: readonly AitagWorkSummary[], incoming: readonly AitagWorkSummary[]): AitagWorkSummary[] => {
  const works = new Map<number, AitagWorkSummary>();
  for (const work of [...previous, ...incoming]) {
    const id = Number(work.id);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    const old = works.get(id);
    if (!old) { works.set(id, work.id === id ? work : { ...work, id }); continue; }
    const oldImage = old.firstImage || old.first_image;
    const newImage = work.firstImage || work.first_image;
    let firstImage = newImage || oldImage;
    if (oldImage && newImage) {
      const mergedImage = {
        ...oldImage, ...newImage,
        ai_json: newImage.ai_json ?? oldImage.ai_json,
        prompt_text: newImage.prompt_text || oldImage.prompt_text,
        local_image_url: newImage.local_image_url || oldImage.local_image_url,
      };
      firstImage = sameAitagImage(oldImage, mergedImage) ? oldImage : mergedImage;
    }
    const localFirstImageUrl = work.localFirstImageUrl || work.local_cover_url || old.localFirstImageUrl || old.local_cover_url;
    const userId = getAitagWorkAuthorId(work) ?? getAitagWorkAuthorId(old) ?? undefined;
    const userName = getAitagWorkAuthorName(work) || getAitagWorkAuthorName(old) || undefined;
    const next: AitagWorkSummary = {
      ...old, ...work, id,
      ...(userId !== undefined ? { userId } : {}),
      ...(userName !== undefined ? { userName } : {}),
      firstImage,
      localFirstImageUrl, local_cover_url: localFirstImageUrl,
      firstImageStatus: localFirstImageUrl ? 'cached' : work.firstImageStatus || old.firstImageStatus,
      hasCachedDetail: Boolean(old.hasCachedDetail || work.hasCachedDetail),
      hasFullyCachedImages: Boolean(old.hasFullyCachedImages || work.hasFullyCachedImages),
    };
    // 资料完全没变时直接把旧对象放回去：卡片渲染、模型徽章与参考类型都按对象缓存。
    works.set(id, sameAitagWork(old, next) ? old : next);
  }
  return [...works.values()];
};

export interface AitagSearchParams {
  page: number;
  pageSize?: number;
  q?: string;
  prompt?: string;
  /** 指定画师（纯数字按画师 ID 精确匹配，文本按画师昵称匹配，不混入标题/标签）。 */
  author?: string;
  sort?: 'new' | 'monthly';
  timeRange?: string;
}

export interface AitagCacheSearchParams extends AitagSearchParams {
  cacheFilter?: 'all' | 'full' | 'first-image' | 'favorite';
  /** 按作品编号精确取回缓存条目；详情轮询用，避免触发关键词匹配。 */
  ids?: number[];
}

export interface AitagCacheStatus {
  key: string;
  sort: 'new' | 'monthly';
  timeRange: string;
  aiType: 'all' | 'nai' | 'sd' | 'comfyui';
  status: 'idle' | 'running' | 'paused' | 'done' | 'error' | string;
  paused: boolean;
  currentPage: number;
  nextPage: number;
  targetPages: number;
  pageSize: number;
  total: number;
  lastError?: string | null;
  startedAt?: number | null;
  updatedAt?: number | null;
  worksCount: number;
  sortWorksCount: number;
  detailsCount: number;
  firstImagesCount?: number;
  /** @deprecated use firstImagesCount */
  coversCount?: number;
}

export interface AitagMonthsResponse {
  months: string[];
  availableMonths?: string[];
  years?: number[];
}

export interface AitagFirstImageCacheResponse {
  items: AitagWorkSummary[];
  elapsedMs?: number;
  timedOut?: boolean;
  status?: AitagCacheStatus;
}

export const parseMaybeJsonArray = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== 'string' || !value.trim()) return [];

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return value.split(/[,\s]+/).map(part => part.trim()).filter(Boolean);
  }
};

export const getAitagType = (work?: Partial<AitagWorkSummary>) => {
  return String(work?.AI_type || work?.ai_type || '').trim();
};

export const getAitagWorkAuthorId = (work?: Partial<AitagWorkSummary> | null): number | null => {
  const raw: unknown = work?.userId ?? work?.userid ?? work?.user_id ?? work?.author_id ?? work?.firstImage?.author_id ?? work?.first_image?.author_id;
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
};

export const getAitagWorkAuthorName = (work?: Partial<AitagWorkSummary> | null): string => {
  for (const candidate of [work?.userName, work?.user_name, work?.authorName, work?.author_name]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return '';
};

/** 解析指定画师筛选词：纯数字按画师 ID 精确匹配，其余按画师昵称子串（不区分大小写）匹配。 */
export const parseAitagAuthorQuery = (value?: string | null): { raw: string; authorId: number | null; authorName: string } => {
  const raw = String(value || '').trim();
  if (!raw) return { raw: '', authorId: null, authorName: '' };
  if (/^\d+$/.test(raw)) {
    const num = Number(raw);
    if (Number.isSafeInteger(num) && num > 0) return { raw, authorId: num, authorName: '' };
  }
  return { raw, authorId: null, authorName: raw.toLowerCase() };
};

/** 仅按作品的画师字段判定是否命中指定画师，绝不匹配标题、简介或标签。 */
export const matchesAitagAuthorFilter = (work: Partial<AitagWorkSummary> | null | undefined, authorQuery?: string | null): boolean => {
  const parsed = parseAitagAuthorQuery(authorQuery);
  if (!parsed.raw) return true;
  if (!work) return false;
  if (parsed.authorId !== null) return getAitagWorkAuthorId(work) === parsed.authorId;
  const name = getAitagWorkAuthorName(work).toLowerCase();
  return Boolean(name && name.includes(parsed.authorName));
};

export const buildAitagImageUrl = (image?: Partial<AitagImage>) => {
  if (!image) return '';

  if (image.local_image_url) return image.local_image_url;
  if (image.remote_image_url) return image.remote_image_url;

  const imageType = String(image.image_type || '').trim();
  const authorId = String(image.author_id ?? '').trim();
  const fileName = String(image.file_name || '').trim().replace(/\.(png|jpe?g|webp)$/i, '');
  if (imageType && authorId && fileName) {
    return `${AITAG_IMAGE_BASE_URL}${imageType}/${authorId}/${fileName}.webp`;
  }

  const fallbackPath = String(image.image_path || '')
    .replace(/^\/?www\/pixiv_ai_tag\//, '')
    .replace(/^\/?pixiv_ai_tag\//, '')
    .replace(/\.png$/i, '.webp')
    .replace(/^\/+/, '');

  return fallbackPath ? `${AITAG_IMAGE_BASE_URL}${fallbackPath}` : '';
};

export const buildAitagPreviewUrl = (work?: Partial<AitagWorkSummary>) => {
  if (!work?.id) return '';

  if (work.localFirstImageUrl) return work.localFirstImageUrl;
  if (work.local_cover_url) return work.local_cover_url;
  if (work.firstImage) return buildAitagImageUrl(work.firstImage);
  if (work.first_image) return buildAitagImageUrl(work.first_image);
  if (work.remoteFirstImageUrl) return work.remoteFirstImageUrl;
  if (work.remote_cover_url) return work.remote_cover_url;

  const imageType = getAitagType(work);
  const userId = String(work.userId ?? '').trim();
  if (!imageType || !userId) return '';

  return `${AITAG_IMAGE_BASE_URL}${imageType}/${userId}/${work.id}_p0.webp`;
};

export const parseAitagAiJson = (value: unknown): Record<string, any> | null => {
  if (!value) return null;
  if (typeof value === 'object') return value as Record<string, any>;
  if (typeof value !== 'string') return null;

  try {
    return JSON.parse(value) as Record<string, any>;
  } catch {
    return null;
  }
};

const pickString = (...values: unknown[]) => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
};

const parseMaybeJsonObject = (value: unknown): Record<string, any> | null => {
  if (!value) return null;
  if (typeof value === 'object') return value as Record<string, any>;
  if (typeof value !== 'string' || !value.trim()) return null;

  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed as Record<string, any> : null;
  } catch {
    return null;
  }
};

const getAitagCommentObject = (parsed: Record<string, any> | null) => {
  if (!parsed) return null;
  return parseMaybeJsonObject(parsed.Comment ?? parsed.comment);
};

const formatGenerationType = (rawValue: string) => {
  const raw = rawValue.trim();
  const normalized = raw.toLowerCase().replace(/[\s_-]+/g, '');

  if (/inpaint|inpainting|infill|paintmask|局部重绘/.test(normalized)) {
    return '局部重绘 (Inpainting)';
  }

  if (/img2img|image2image|imagetoimage|图生图/.test(normalized)) {
    return '图生图 (Image to Image)';
  }

  if (/txt2img|text2img|texttoimage|generate|generation|文生图/.test(normalized)) {
    return '文生图 (Text to Image)';
  }

  if (/vibe|氛围/.test(normalized)) {
    return '氛围参考 (Vibe Transfer)';
  }

  if (/characterreference|precisereference|charref|角色参考|精准参考/.test(normalized)) {
    return '精准参考 (Precise Reference)';
  }

  return raw;
};

/**
 * aitag 元数据里的模型名常带版本哈希后缀（如 "NovelAI Diffusion V4.5 1229B44F"），
 * 同一模型系列每个作品后缀都不同；去掉独立的十六进制哈希词，让筛选项按系列归并。
 */
const normalizeAitagModelLabel = (raw: string) =>
  raw
    .split(/\s+/)
    .filter(part => part && !/^[0-9A-Fa-f]{6,10}$/i.test(part))
    .join(' ')
    .trim();

/**
 * 卡片渲染路径会反复读同一张首图的元数据；按图片对象缓存派生结果，
 * 避免每次重渲染都对整段 ai_json 重复 JSON.parse 与递归扫描。
 * 列表合并时资料没变的条目会复用旧对象，所以这些缓存能跨页命中。
 */
const aitagModelLabelCache = new WeakMap<AitagImage, string>();
const aitagModelBadgeCache = new WeakMap<AitagImage, string>();
const aitagReferenceUsageCache = new WeakMap<AitagImage, { vibe: boolean; precise: boolean; unknown: boolean }>();
const aitagWorkReferenceUsageCache = new WeakMap<AitagWorkSummary, { vibe: boolean; precise: boolean; unknown: boolean }>();
const aitagWorkModelLabels = new WeakMap<AitagWorkSummary, { label: string; badge: string }>();

export const getAitagModelLabel = (image: AitagImage) => {
  const cached = aitagModelLabelCache.get(image);
  if (cached !== undefined) return cached;
  // 与 Worker 列表派生结论共用同一套取值规则（services/aitagMetadataCore.ts）。
  const label = normalizeAitagModelLabel(pickAitagModelName(image) || String(image.image_type || ''));
  aitagModelLabelCache.set(image, label);
  return label;
};

/**
 * 卡片徽章用的短模型名：先按 NovelAI 的模型名 + 哈希映射成注册表标签（V4.5 Full / V5 Curated 这类），
 * 映射不到再退回去掉「NovelAI Diffusion」前缀的原始名，避免把整串长名塞进卡片角落。
 */
export const getAitagModelBadgeLabel = (image: AitagImage) => {
  const cached = aitagModelBadgeCache.get(image);
  if (cached !== undefined) return cached;
  const raw = pickAitagModelName(image);
  const modelId = raw ? resolveNaiMetadataModel({ model_name: raw }) : undefined;
  let label = '';
  if (modelId) {
    label = getNaiModelDisplayLabel(modelId);
  } else {
    const fallback = getAitagModelLabel(image);
    // getAitagModelLabel 会拿 image_type 兜底（如 "nai"），那不是模型名，卡片上不该出现。
    if (fallback && fallback.toLowerCase() !== String(image.image_type || '').toLowerCase()) {
      label = fallback.replace(/^NovelAI Diffusion\s+/i, '').trim();
    }
  }
  aitagModelBadgeCache.set(image, label);
  return label;
};

export const getAitagGenerationLabels = (image: AitagImage) => {  const parsed = parseAitagAiJson(image.ai_json);
  const comment = getAitagCommentObject(parsed);
  const parameters = parsed?.parameters;
  const rawType = pickString(
    image.generation_type,
    image.type,
    image.action,
    parsed?.generation_type,
    parsed?.generationType,
    parsed?.type,
    parsed?.Type,
    parsed?.action,
    parsed?.Action,
    parsed?.mode,
    parsed?.Mode,
    parsed?.request_type,
    parsed?.requestType,
    parameters?.generation_type,
    parameters?.type,
    parameters?.action,
    comment?.generation_type,
    comment?.generationType,
    comment?.type,
    comment?.Type,
    comment?.action,
    comment?.Action,
    comment?.mode,
    comment?.Mode
  );
  const labels: string[] = [];
  const addLabel = (label: string) => {
    if (label && !labels.includes(label)) labels.push(label);
  };

  if (rawType) {
    addLabel(formatGenerationType(rawType));
  }

  // 判定与 Worker 列表派生结论共用同一实现，详情标签与卡片筛选不会漂移。
  const flags = getAitagGenerationFlags(image);

  if (flags.inpaint) addLabel('局部重绘 (Inpainting)');
  if (flags.img2img) addLabel('图生图 (Image to Image)');
  if (flags.vibe) addLabel('氛围参考 (Vibe Transfer)');
  if (flags.precise) addLabel('精准参考 (Precise Reference)');
  if (labels.length === 0 && flags.hasPrompt) addLabel('文生图 (Text to Image)');

  return labels;
};

export const extractAitagPrompt = (image: AitagImage) => extractAitagPromptBase(image);

/**
 * 判定图片是否携带可用于生图/导入的有效 prompt。
 * 与 extractAitagPrompt 使用同一套提取顺序，直接复用共享实现，避免两处顺序不一致。
 */
export const hasAitagImagePrompt = (image: AitagImage): boolean => {
  if (!image) return false;
  return extractAitagPromptBase(image).trim().length > 0;
};

/** 作品图片的正向提示词全文（基础提示词与角色提示词），用于本地细筛和画师识别。 */
export const getAitagPositivePromptText = (image?: AitagImage | null) => readAitagPositivePromptText(image);

/** 作品已知图片的正向提示词：详情已加载时覆盖全部页，否则只能依据首图。 */
export const getAitagWorkPromptTexts = (work: AitagWorkSummary, detail?: AitagWorkDetail | null) => {
  if (detail && !detail.isPreviewOnly && detail.images.length) {
    return detail.images.map(getAitagPositivePromptText).filter(Boolean);
  }
  // 列表首图已不带完整 ai_json，直接采用后端算好的首图提示词（含角色词）。
  const metaText = work.firstImageMeta?.promptText;
  if (metaText) return [metaText];
  return [work.firstImage || work.first_image].map(getAitagPositivePromptText).filter(Boolean);
};

/** 按首图判断整组，沿用详情的生成类型识别规则，不为筛选读取组内其他图片。 */
export const getAitagWorkReferenceUsage = (work: AitagWorkSummary) => {
  const meta = work.firstImageMeta;
  if (meta) {
    const cachedMeta = aitagWorkReferenceUsageCache.get(work);
    if (cachedMeta) return cachedMeta;
    const usage = {
      vibe: Boolean(meta.hasVibe),
      precise: Boolean(meta.hasPrecise),
      unknown: !meta.hasMetadata,
    };
    aitagWorkReferenceUsageCache.set(work, usage);
    return usage;
  }
  const image = work.firstImage || work.first_image;
  const cached = image ? aitagReferenceUsageCache.get(image) : undefined;
  if (cached) return cached;
  const labels = image ? getAitagGenerationLabels(image) : [];
  const usage = {
    vibe: labels.includes('氛围参考 (Vibe Transfer)'),
    precise: labels.includes('精准参考 (Precise Reference)'),
    unknown: !image || !parseAitagAiJson(image.ai_json) || !getAitagMetadataText(image),
  };
  if (image) aitagReferenceUsageCache.set(image, usage);
  return usage;
};

/** 卡片模型标签与短徽章：优先读列表下发的派生结论，旧数据回退到解析首图元数据。 */
export const getAitagWorkModelLabels = (work: AitagWorkSummary) => {
  const cached = aitagWorkModelLabels.get(work);
  if (cached) return cached;
  const meta = work.firstImageMeta;
  let labels: { label: string; badge: string };
  if (meta?.model) {
    const modelId = resolveNaiMetadataModel({ model_name: meta.model });
    const normalized = normalizeAitagModelLabel(meta.model);
    const imageType = String((work.firstImage || work.first_image)?.image_type || '').toLowerCase();
    labels = {
      label: normalized,
      badge: modelId
        ? getNaiModelDisplayLabel(modelId)
        : normalized && normalized.toLowerCase() !== imageType
          ? normalized.replace(/^NovelAI Diffusion\s+/i, '').trim()
          : '',
    };
  } else {
    const image = work.firstImage || work.first_image;
    labels = image
      ? { label: getAitagModelLabel(image), badge: getAitagModelBadgeLabel(image) }
      : { label: '', badge: '' };
  }
  aitagWorkModelLabels.set(work, labels);
  return labels;
};

const artistDetectionCache = new WeakMap<ReadonlySet<string>, Map<string, boolean>>();
const prefixedArtistDetectionCache = new Map<string, boolean>();
/** 画师识别按提示词与词库缓存结果，滚动重渲染时不重复解析整段提示词。 */
export const aitagPromptHasArtistTags = (text: string, knownArtists?: ReadonlySet<string> | null) => {
  let cache = prefixedArtistDetectionCache;
  if (knownArtists) {
    cache = artistDetectionCache.get(knownArtists) || new Map();
    artistDetectionCache.set(knownArtists, cache);
  }
  const cached = cache.get(text);
  if (cached !== undefined) return cached;
  const result = promptHasArtistTags(text, knownArtists || undefined);
  if (cache.size > 5000) cache.clear();
  cache.set(text, result);
  return result;
};

export interface AitagPromptQuery {
  /** 交给服务端检索的单个条件（最长的包含条件，保留原文）。 */
  remote: string;
  /** 服务端未覆盖、需在已加载条目上本地判定的包含条件（已归一化）。 */
  localInclude: string[];
  /** 排除条件（已归一化），只在本地判定。 */
  exclude: string[];
}

const normalizeAitagPromptTerm = (value: string) => value.toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * 提示词检索语法：逗号（含中文逗号）分隔多个条件，需同时包含；以「-」开头表示排除。
 * 最长的包含条件交给服务端缩小范围，其余条件只在已加载条目的正向提示词上细筛；
 * 只有一个包含条件时保持原有服务端检索语义，不在本地重复判定。
 */
export const parseAitagPromptQuery = (value: string): AitagPromptQuery => {
  const include: Array<{ raw: string; term: string }> = [];
  const exclude: string[] = [];
  for (const part of String(value || '').split(/[,，\n]/)) {
    const raw = part.trim();
    if (!raw) continue;
    if (raw.startsWith('-')) {
      const term = normalizeAitagPromptTerm(raw.slice(1));
      if (term && !exclude.includes(term)) exclude.push(term);
      continue;
    }
    const term = normalizeAitagPromptTerm(raw);
    if (term && !include.some(item => item.term === term)) include.push({ raw, term });
  }
  const remote = include.reduce<{ raw: string; term: string } | null>((longest, item) => (!longest || item.term.length > longest.term.length ? item : longest), null);
  return {
    remote: remote?.raw || '',
    localInclude: include.filter(item => item !== remote).map(item => item.term),
    exclude,
  };
};

export const hasAitagLocalPromptTerms = (query: AitagPromptQuery) => query.localInclude.length > 0 || query.exclude.length > 0;

/** 本地细筛：全部包含条件命中且没有排除条件命中；无提示词的作品无法满足包含条件。 */
export const matchesAitagPromptQuery = (texts: string[], query: AitagPromptQuery) => {
  if (!hasAitagLocalPromptTerms(query)) return true;
  const haystack = normalizeAitagPromptTerm(texts.join('\n'));
  return query.localInclude.every(term => haystack.includes(term)) && !query.exclude.some(term => haystack.includes(term));
};

const AITAG_CHAIN_DESCRIPTION_PREFIX = 'Imported from aitag #';
/** 「保存到风格串」写入的来源说明，同时作为识别已保存作品的依据。 */
export const buildAitagChainDescription = (workId: number | string) => `${AITAG_CHAIN_DESCRIPTION_PREFIX}${workId}`;

/** 从风格串列表中找出已由 AITag 作品保存的作品编号。 */
export const getAitagSavedChainWorkIds = (chains: ReadonlyArray<Pick<PromptChain, 'type' | 'description'>> = []) => {
  const ids = new Set<number>();
  for (const chain of chains) {
    if (chain.type !== 'style') continue;
    const match = String(chain.description || '').match(/Imported from aitag #(\d+)/);
    if (match) ids.add(Number(match[1]));
  }
  return ids;
};

export const formatAitagJson = (image: AitagImage) => formatAitagMetadataJson(image);

export const getAitagMetadataText = (image: AitagImage) => readAitagMetadataText(image);

/** 从 AITag 图片元数据提取 Pixiv 页码（0 基，如 `12345_p0` -> 0、`12345_p2.webp` -> 2）。 */
export const extractAitagImagePageIndex = (image?: Partial<AitagImage> | null): number | null => {
  if (!image) return null;
  for (const raw of [image.file_name, image.image_path, image.remote_image_url, image.local_image_url]) {
    const text = String(raw || '').trim();
    if (!text) continue;
    const match = text.match(/(?:^|[_/-])p(\d+)(?:\D|$)/i);
    if (match) {
      const index = Number(match[1]);
      if (Number.isSafeInteger(index) && index >= 0) return index;
    }
  }
  return null;
};

/**
 * 按 Pixiv 当前页码（0 基）匹配 AITag 作品中的对应图片：
 * - 优先按 `p{index}` 精确对应；
 * - 若套图含明确 `p{n}` 编号但缺少当前页，则返回 null，避免把其他页提示词张冠李戴；
 * - 仅当整组均无 `p{n}` 编号时按文件名自然序下标兜底。
 */
export const matchAitagImageForPage = (images: readonly AitagImage[] | null | undefined, pageIndex: number): AitagImage | null => {
  if (!Array.isArray(images) || images.length === 0 || !Number.isInteger(pageIndex) || pageIndex < 0) {
    return null;
  }
  const sorted = [...images].sort((a, b) =>
    String(a.file_name || '').localeCompare(String(b.file_name || ''), undefined, { numeric: true })
  );
  let hasExplicitPageNumber = false;
  for (const image of sorted) {
    const extracted = extractAitagImagePageIndex(image);
    if (extracted !== null) {
      hasExplicitPageNumber = true;
      if (extracted === pageIndex) return image;
    }
  }
  if (hasExplicitPageNumber) return null;
  return sorted[pageIndex] ?? null;
};

export const aitagService = {
  search: (params: AitagSearchParams): Promise<AitagSearchResponse> => {
    const query = new URLSearchParams({
      page: String(params.page),
      page_size: String(params.pageSize || 60),
      sort: params.sort || 'new',
      time_range: params.timeRange || 'all',
      aiType: AITAG_SOURCE_TYPE,
    });

    if (params.q?.trim()) query.set('q', params.q.trim());
    if (params.prompt?.trim()) query.set('prompt', params.prompt.trim());
    if (params.author?.trim()) query.set('author', params.author.trim());
    return api.get(`/aitag/search?${query.toString()}`);
  },

  searchCache: (params: AitagCacheSearchParams): Promise<AitagSearchResponse> => {
    const query = new URLSearchParams({
      page: String(params.page),
      page_size: String(params.pageSize || 60),
      sort: params.sort || 'new',
      time_range: params.timeRange || 'all',
      aiType: AITAG_SOURCE_TYPE,
    });

    if (params.q?.trim()) query.set('q', params.q.trim());
    if (params.prompt?.trim()) query.set('prompt', params.prompt.trim());
    if (params.author?.trim()) query.set('author', params.author.trim());
    if (params.cacheFilter) query.set('cacheFilter', params.cacheFilter);
    if (params.ids?.length) query.set('ids', params.ids.join(','));

    return api.get(`/aitag/cache/search?${query.toString()}`);
  },

  getCacheStatus: (params: { sort?: 'new' | 'monthly'; timeRange?: string } = {}): Promise<AitagCacheStatus> => {
    const query = new URLSearchParams({
      sort: params.sort || 'new',
      time_range: params.timeRange || 'all',
      aiType: AITAG_SOURCE_TYPE,
    });
    return api.get(`/aitag/cache/status?${query.toString()}`);
  },

  waitForFirstImageCache: (params: {
    ids: number[];
    metadataIds?: number[];
    sort?: 'new' | 'monthly';
    timeRange?: string;
    timeoutMs?: number;
    intervalMs?: number;
    signal?: AbortSignal;
  }): Promise<AitagFirstImageCacheResponse> => {
    const query = new URLSearchParams({
      ids: params.ids.join(','),
      sort: params.sort || 'new',
      time_range: params.timeRange || 'all',
      aiType: AITAG_SOURCE_TYPE,
      timeout_ms: String(params.timeoutMs ?? 4500),
      interval_ms: String(params.intervalMs ?? 700),
    });
    if (params.metadataIds?.length) query.set('metadata_ids', params.metadataIds.join(','));
    return fetch(`/api/aitag/cache/first-images?${query.toString()}`, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: params.signal,
    }).then(async response => {
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `AITag 首图缓存检查失败 (${response.status})`);
      return payload as AitagFirstImageCacheResponse;
    });
  },

  setFavorite: (
    id: number | string,
    favorite: boolean,
    params: { sort?: 'new' | 'monthly'; timeRange?: string } = {}
  ): Promise<{ item: AitagWorkSummary; isFavorite: boolean }> => {
    return api.post(`/aitag/work/${id}/favorite`, {
      favorite,
      sort: params.sort || 'new',
      time_range: params.timeRange || 'all',
    });
  },

  getMonths: (): Promise<AitagMonthsResponse> => {
    return api.get('/aitag/months');
  },

  getWork: (id: number | string): Promise<AitagWorkDetail> => {
    return api.get(`/aitag/work/${id}`);
  },

  /** 纯元数据只读查询（供 Pixiv 详情按需拉取，不触发后台套图下载；未收录时返回 found: false）。 */
  getWorkMetadata: async (id: number | string, options: { signal?: AbortSignal } = {}): Promise<AitagWorkMetadataLookupResult> => {
    const encodedId = encodeURIComponent(String(id).trim());
    const payload = await api.get(`/aitag/work/${encodedId}?metadata_only=1`, {
      cache: 'no-store',
      signal: options.signal,
    });
    if (payload && typeof payload === 'object' && typeof payload.found === 'boolean') {
      return {
        found: payload.found,
        source: payload.source,
        detail: payload.found && payload.detail ? payload.detail as AitagWorkDetail : null,
      };
    }
    if (payload && typeof payload === 'object' && Array.isArray(payload.images)) {
      return {
        found: payload.images.length > 0,
        detail: payload.images.length > 0 ? payload as AitagWorkDetail : null,
      };
    }
    return { found: false, detail: null };
  },
};

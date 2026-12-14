import { IMPORTED_IMAGE_MAX_BYTES } from './imageLimits.mjs';
import { getLanguage } from './i18n';
import { MediaVariant, buildMediaUrl } from './mobileImageCache';

export type PixivFeedMode =
  | 'recommended'
  | 'following'
  | 'bookmarks'
  | 'ranking'
  | 'search'
  | 'day'
  | 'week'
  | 'month'
  | 'user'
  | 'detail'
  | 'related'
  | 'trending';

export type PixivRankingSubMode =
  | 'day'
  | 'day_ai'
  | 'week_original'
  | 'week_rookie'
  | 'week'
  | 'month'
  | 'day_male'
  | 'day_female'
  | 'day_r18'
  | 'day_r18_ai';

export interface PixivUserInfo {
  id: string;
  name: string;
  account: string;
}

export interface PixivIllust {
  id: string;
  title: string;
  type: string;
  caption: string;
  restrict: number;
  xRestrict: number;
  /** Pixiv 官方 AI 标识（2 表示 AI 生成，1 表示非 AI，0/缺失为未标注）。 */
  aiType?: number;
  isBookmarked?: boolean;
  tags: string[];
  pageCount: number;
  width: number;
  height: number;
  totalBookmarks: number;
  totalViews: number;
  createDate: string;
  user: PixivUserInfo;
  urls: {
    thumb: string;
    medium: string;
    large: string;
    original: string;
  };
  metaPages: string[];
}

export interface PixivConnectionStatus {
  connected: boolean;
  hasRefreshToken?: boolean;
  refreshCount?: number;
  server?: string;
  modes?: PixivFeedMode[];
  accessTokenExpiresAt?: number;
  updatedAt?: number;
}

export interface PixivFeedParams {
  word?: string;
  search_target?: string;
  sort?: string;
  duration?: string;
  date?: string;
  user_id?: string;
  type?: string;
  offset?: number | string;
  lang?: string;
  ranking_mode?: string;
  restrict?: string;
  tag?: string;
  illust_id?: string;
}

export interface PixivFeedResult<T = PixivIllust> {
  mode: PixivFeedMode;
  items: T[];
  nextUrl: string | null;
  nextCursor: string | null;
  fetchedAt: number;
}

export type PixivLoginState = 'starting' | 'awaiting-user' | 'exchanging' | 'connected' | 'failed' | 'canceled' | 'timed-out';

export interface PixivLoginStatus {
  id: string;
  state: PixivLoginState;
  message: string;
  expiresAt: number;
  connected?: boolean;
  automaticCallback?: boolean;
}

export interface PixivLoginError extends Error {
  code?: string;
}

const API_BASE = '/api/pixiv';

const requestJson = async (path: string, init?: RequestInit) => {
  const headers: Record<string, string> = {};
  if (init?.body) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (response.status === 401) {
    const payload = await response.clone().json().catch(() => null);
    if (payload?.code === 'LAN_ACCESS_REQUIRED' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nai-lan-access-required'));
    }
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    let message = text;
    let code = '';
    try {
      const payload = JSON.parse(text || '{}');
      if (payload?.error) message = payload.error;
      if (payload?.code) code = payload.code;
    } catch {
      // 保留原始文本作为错误信息
    }
    const error = new Error(message || 'Pixiv 请求失败') as PixivLoginError;
    if (code) error.code = code;
    throw error;
  }
  return response.json();
};

export const pixivService = {
  status: async (): Promise<PixivConnectionStatus> => requestJson('/status'),

  connect: async (refreshToken: string): Promise<{ connected: boolean }> =>
    requestJson('/connect', { method: 'POST', body: JSON.stringify({ refreshToken }) }),

  disconnect: async (): Promise<{ connected: boolean }> =>
    requestJson('/connect', { method: 'DELETE' }),

  startPixivLogin: async (): Promise<PixivLoginStatus> =>
    requestJson('/login/start', { method: 'POST', headers: { 'X-Atelier-Language': getLanguage() } }),

  getPixivLoginStatus: async (id: string): Promise<PixivLoginStatus> =>
    requestJson(`/login/status?id=${encodeURIComponent(id)}`),

  completePixivLogin: async (id: string, callbackUrl: string): Promise<PixivLoginStatus> =>
    requestJson('/login/complete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, callbackUrl }),
    }),

  cancelPixivLogin: async (id: string): Promise<PixivLoginStatus> =>
    requestJson(`/login?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),

  feed: async <T = PixivIllust>(mode: PixivFeedMode, options: { cursor?: string; params?: PixivFeedParams } = {}): Promise<PixivFeedResult<T>> => {
    const query = new URLSearchParams({ mode });
    if (options.cursor) query.set('cursor', options.cursor);
    if (options.params) {
      for (const [key, value] of Object.entries(options.params)) {
        if (value !== undefined && value !== null && String(value) !== '') query.set(key, String(value));
      }
    }
    return requestJson(`/feed?${query.toString()}`);
  },

  addBookmark: async (illustId: string, restrict: 'public' | 'private' = 'public'): Promise<{ success?: boolean }> =>
    requestJson('/bookmark', { method: 'POST', body: JSON.stringify({ illust_id: illustId, restrict }) }),

  deleteBookmark: async (illustId: string): Promise<{ success?: boolean }> =>
    requestJson(`/bookmark?illust_id=${encodeURIComponent(illustId)}`, { method: 'DELETE' }),

  getRelated: async (illustId: string): Promise<PixivIllust[]> => {
    const result = await pixivService.feed('related', { params: { illust_id: illustId } });
    return result.items || [];
  },

};

export const pixivArtworkUrl = (illust: PixivIllust): string => `https://www.pixiv.net/artworks/${illust.id}`;

const PIXIV_AI_EXACT_TAGS = new Set([
  'ai',
  'aiart',
  'aigenerated',
  'aiillust',
  'aiillustration',
  'novelai',
  'novelaidiffusion',
  'nai',
  'naidiffusion',
  'stablediffusion',
  'comfyui',
  'midjourney',
  'nijijourney',
  'ai生成',
  'ai生成作品',
  'ai绘画',
  'ai繪畫',
  'ai绘图',
  'ai繪圖',
  'ai插画',
  'ai插畫',
  'aiイラスト',
  'ai術師',
  'ai画像',
  'ai生成イラスト',
]);

const PIXIV_AI_TAG_PATTERNS = [
  /^ai[-_\s]?(?:generated|art|illust(?:ration)?|生成|绘画|繪畫|绘图|繪圖|插画|插畫|イラスト|術師|画像)/i,
  /^novel[-_\s]?ai(?:[-_\s]?v?\d+(?:\.\d+)?|[-_\s]?diffusion|生成|$)/i,
  /^nai(?:[-_\s]?v?\d+(?:\.\d+)?|[-_\s]?diffusion)$/i,
  /^(?:stable[-_\s]?diffusion|comfyui|midjourney|nijijourney)(?:[-_\s]?v?\d+(?:\.\d+)?)?$/i,
];

/** 识别 Pixiv 作品是否为 AI 生成：优先官方 aiType === 2，其次常见 AI 标签兜底（避免误伤 maid/nail 等普通词）。 */
export const isPixivAiIllust = (illust?: Pick<PixivIllust, 'aiType' | 'tags'> | null): boolean => {
  if (!illust) return false;
  if (illust.aiType === 2) return true;
  if (!Array.isArray(illust.tags) || illust.tags.length === 0) return false;
  return illust.tags.some(rawTag => {
    const trimmed = String(rawTag || '').trim();
    if (!trimmed) return false;
    const compact = trimmed.toLowerCase().replace(/[\s_-]+/g, '');
    if (PIXIV_AI_EXACT_TAGS.has(compact)) return true;
    return PIXIV_AI_TAG_PATTERNS.some(pattern => pattern.test(trimmed));
  });
};

export const pixivPageCount = (illust: PixivIllust): number => Math.max(1, illust.metaPages.length || illust.pageCount || 1);

/** 旧足迹可能已保存媒体代理地址；先展开本机包装，避免重复代理导致 502。 */
const unwrapPixivMediaSource = (value: string): string => {
  let source = value;
  for (let depth = 0; depth < 8 && source.startsWith('/api/media?'); depth++) {
    const inner = new URLSearchParams(source.slice(source.indexOf('?') + 1)).get('source');
    if (!inner || inner === source) break;
    source = inner;
  }
  return source;
};

/** 多页作品第 pageIndex 页的原图 URL；单页作品回退到 original/large/medium。 */
export const getPixivCurrentPageUrl = (illust: PixivIllust, pageIndex = 0): string => {
  const pages = illust.metaPages.length ? illust.metaPages : [illust.urls.original, illust.urls.large, illust.urls.medium].filter(Boolean);
  const index = Math.min(Math.max(0, pageIndex), pages.length - 1);
  return unwrapPixivMediaSource(pages[index] || illust.urls.original || '');
};

/** 详情/卡片的渐进预览源：优先 Pixiv large，其次 medium，最后回退当前页原图（由网关缩放）。 */
export const getPixivPreviewUrl = (illust: PixivIllust, pageIndex = 0): string => {
  if (pageIndex === 0) return unwrapPixivMediaSource(illust.urls.large || illust.urls.medium || getPixivCurrentPageUrl(illust, 0));
  return getPixivCurrentPageUrl(illust, pageIndex) || illust.urls.large || illust.urls.medium || '';
};

/** 通过本机 /api/media 代理构建展示用媒体 URL（i.pximg.net 必须由网关携带官方 Referer 抓取）。 */
export const buildPixivMediaUrl = (illust: PixivIllust, pageIndex = 0, variant: MediaVariant = 'original'): string =>
  buildMediaUrl(getPixivCurrentPageUrl(illust, pageIndex), variant);

/** 通过本机 /api/media 构建预览媒体 URL：large/medium 清晰源经网关缩放，适合详情先出图。 */
export const buildPixivPreviewMediaUrl = (illust: PixivIllust, pageIndex = 0, variant: MediaVariant = 'thumb-960'): string =>
  buildMediaUrl(getPixivPreviewUrl(illust, pageIndex), variant);

const PIXIV_IMAGE_HOST = 'i.pximg.net';
const MAX_PIXIV_IMAGE_BYTES = IMPORTED_IMAGE_MAX_BYTES;
const PIXIV_IMAGE_TIMEOUT_MS = 100_000;

/**
 * 与 danbooruCoverImport 同款链路：经本机 /api/media 读取原图，返回可直接上传的 File，
 * 用于收藏库持久保存（浏览器直连 i.pximg.net 会因缺少官方 Referer 返回 403）。
 * 返回 File 而非 data URL：交由 /api/upload 转存为 R2 资产 URL，
 * 避免多 MB 的 base64 原图随灵感缓存常驻内存。
 */
export const importPixivImageAsFile = async (source: string): Promise<File> => {
  let url: URL;
  try {
    url = new URL(source);
  } catch {
    throw new Error('Pixiv 图片地址无效');
  }
  if (url.protocol !== 'https:' || (url.port && url.port !== '443') || url.hostname.toLowerCase() !== PIXIV_IMAGE_HOST || url.username || url.password) {
    throw new Error('图片不是受信任的 Pixiv 来源');
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), PIXIV_IMAGE_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(buildMediaUrl(source, 'original'), { signal: controller.signal });
  } catch {
    throw new Error('无法通过本机图片服务读取这张 Pixiv 图片（网络错误或请求超时）');
  } finally {
    window.clearTimeout(timer);
  }
  if (!response.ok) {
    if (response.status === 413) throw new Error(`图片超过 ${MAX_PIXIV_IMAGE_BYTES / 1024 / 1024}MB`);
    throw new Error(`无法通过本机图片服务读取这张 Pixiv 图片（HTTP ${response.status}）`);
  }
  const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(contentType)) {
    throw new Error('图片响应格式不是 PNG、JPEG、WebP 或 GIF');
  }
  const blob = await response.blob();
  if (!blob.size) throw new Error('图片内容为空');
  if (blob.size > MAX_PIXIV_IMAGE_BYTES) throw new Error(`图片超过 ${MAX_PIXIV_IMAGE_BYTES / 1024 / 1024}MB`);

  const extension = contentType === 'image/png' ? 'png' : contentType === 'image/jpeg' ? 'jpg' : contentType === 'image/webp' ? 'webp' : 'gif';
  return new File([blob], `pixiv-${Date.now()}.${extension}`, { type: contentType });
};

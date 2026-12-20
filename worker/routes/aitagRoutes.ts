// AITag scraping + reverse-proxy routes.
// Moved verbatim from worker/index.ts during the domain split; behavior unchanged.
import { json, error, addColumnIfMissing, clampInt, sleep, type D1Database, type Env, type RouteContext } from './types';
import { buildAitagFirstImageMeta as buildAitagFirstImageMetaCore } from '../../services/aitagMetadataCore';

/** 比较 If-None-Match 请求头（支持弱标签 W/、多值列表与 *）是否命中当前 ETag。 */
export function matchesIfNoneMatch(headerValue: string | null | undefined, etag: string): boolean {
  if (!headerValue || !etag) return false;
  const normalize = (value: string) => value.trim().replace(/^W\//i, '');
  const target = normalize(etag);
  return headerValue.split(',').some(part => {
    const token = normalize(part);
    return token === '*' || token === target;
  });
}

function buildAitagFavoritesEtag(rowCount: number, minId: number, maxId: number, maxFav: number, maxUpd: number, maxFi: number, maxDet: number) {
  return rowCount === 0
    ? 'W/"aitag-fav-0"'
    : `W/"aitag-fav-${rowCount}-${minId}-${maxId}-${maxFav}-${maxUpd}-${maxFi}-${maxDet}"`;
}

const AITAG_BASE_URL = 'https://aitag.win';
const AITAG_IMAGE_BASE_URL = 'https://ai-img.10118899.xyz/';
const AITAG_MIN_PAGE_SIZE = 60;
const AITAG_MAX_PAGE_SIZE = 60;
const AITAG_CACHE_DEFAULT_TARGET_PAGES = 500;
const AITAG_CACHE_BATCH_PAGES = 2;
const AITAG_CACHE_DELAY_MIN_MS = 800;
const AITAG_CACHE_DELAY_MAX_MS = 1200;
// D1 单列字符串上限为 1 MB（SQLITE_TOOBIG），留出余量：超限详情改存 R2，D1 仅留轻量索引。
const AITAG_D1_JSON_MAX_BYTES = 900_000;
const AITAG_DETAIL_R2_PREFIX = 'aitag-details/';
const aitagTextEncoder = new TextEncoder();
const AITAG_CONFIG_VERSION = '260528a';
const AITAG_STATUS_TTL_MS = 2000;
const aitagStatusCache = new WeakMap<D1Database, Map<string, { at: number; value: any }>>();

function buildAitagSearchUrl(sourceUrl: URL) {
  const sort = sourceUrl.searchParams.get('sort') === 'monthly' ? 'monthly' : 'new';
  const timeRange = normalizeAitagTimeRange(sourceUrl.searchParams.get('time_range'), sort);
  const target = sort === 'monthly' && timeRange !== 'current'
    ? new URL('/api/rank/monthly/fixed', AITAG_BASE_URL)
    : new URL(sort === 'monthly' ? '/api/rank/monthly/real' : '/api/ai_works_search', AITAG_BASE_URL);
  target.searchParams.set('page', String(clampInt(sourceUrl.searchParams.get('page'), 1, 1, 10000)));
  target.searchParams.set('page_size', String(clampInt(sourceUrl.searchParams.get('page_size'), AITAG_MIN_PAGE_SIZE, AITAG_MIN_PAGE_SIZE, AITAG_MAX_PAGE_SIZE)));

  if (sort === 'monthly') {
    if (timeRange !== 'current') {
      target.searchParams.set('month', timeRange === 'older' ? 'older' : timeRange.replace(/^m/, ''));
    }
  } else {
    target.searchParams.set('sort', sort);
    target.searchParams.set('time_range', timeRange.slice(0, 32));
  }

  const q = (sourceUrl.searchParams.get('q') || '').trim();
  const prompt = (sourceUrl.searchParams.get('prompt') || '').trim();
  if (q) target.searchParams.set('q', q.slice(0, 2000));
  if (prompt) target.searchParams.set('prompt', prompt.slice(0, 2000));

  return target;
}

function mergeAitagQueryWithAiType(q: string, aiType: AitagAiTypeFilter) {
  const parts = [q.trim(), getAitagRemoteQueryForAiType(aiType)].filter(Boolean);
  return parts.join(' ').trim();
}

function parseAitagAuthorParam(value?: string | null) {
  const raw = String(value || '').trim().slice(0, 200);
  if (!raw) return { raw: '', authorId: null as number | null, authorName: '' };
  if (/^\d+$/.test(raw)) {
    const num = Number(raw);
    if (Number.isSafeInteger(num) && num > 0) return { raw, authorId: num, authorName: '' };
  }
  return { raw, authorId: null as number | null, authorName: raw.toLowerCase() };
}

function getAitagRowAuthorId(work: any): number | null {
  const raw = work?.userId ?? work?.userid ?? work?.user_id ?? work?.author_id ?? work?.firstImage?.author_id ?? work?.first_image?.author_id;
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function getAitagRowAuthorName(work: any): string {
  for (const candidate of [work?.userName, work?.user_name, work?.authorName, work?.author_name]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return '';
}

function matchesAitagAuthor(work: any, authorFilter: { raw: string; authorId: number | null; authorName: string }): boolean {
  if (!authorFilter.raw) return true;
  if (!work) return false;
  if (authorFilter.authorId !== null) return getAitagRowAuthorId(work) === authorFilter.authorId;
  const name = getAitagRowAuthorName(work).toLowerCase();
  return Boolean(name && name.includes(authorFilter.authorName));
}

function formatAuthorTermForRemoteQuery(authorFilter: { raw: string; authorId: number | null; authorName: string }) {
  if (!authorFilter.raw) return '';
  if (authorFilter.authorId !== null) return String(authorFilter.authorId);
  const cleaned = authorFilter.raw.replace(/"/g, '').trim();
  if (!cleaned) return '';
  return /\s/.test(cleaned) ? `"${cleaned}"` : cleaned;
}

function buildAitagWorkUrl(path: string) {
  const match = path.match(/^\/api\/aitag\/work\/(\d+)$/);
  if (!match) return null;
  return new URL(`/api/work/${match[1]}`, AITAG_BASE_URL);
}

type AitagAiTypeFilter = 'all' | 'nai' | 'sd' | 'comfyui';
type AitagCacheFilter = 'all' | 'full' | 'first-image' | 'favorite';
const AITAG_SOURCE_AI_TYPE: AitagAiTypeFilter = 'nai';

async function fetchAitagJson(targetUrl: URL, env?: Env): Promise<any> {
  const localFetch = buildLocalAitagFetch(targetUrl.toString(), env);
  const response = await fetch(localFetch.url, {
    headers: {
      'Accept': 'application/json, text/plain, */*',
      'Referer': `${AITAG_BASE_URL}/`,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
      ...localFetch.headers,
    },
  });

  const text = await response.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    if (response.ok) throw new Error('aitag returned invalid JSON');
  }
  // 官网将无匹配的搜索列表返回为 404；仅接受完整空列表，其他错误仍正常上报。
  const emptySearch = response.status === 404
    && /^\/api\/(?:ai_works_search|rank\/monthly\/(?:real|fixed))$/.test(targetUrl.pathname)
    && Number.isInteger(data?.page) && data.page > 0
    && Number.isInteger(data?.page_size) && data.page_size > 0
    && data.total === 0 && Array.isArray(data.items) && data.items.length === 0 && !data.error;
  if (!response.ok && !emptySearch) {
    throw new Error(`aitag HTTP ${response.status}: ${text.slice(0, 240)}`);
  }
  return data;
}

/** 纯元数据只读拉取：仅请求单次作品 JSON，404 视为未收录，不触发任何本地缓存或套图下载。 */
async function fetchAitagWorkMetadataOnly(targetUrl: URL, env?: Env): Promise<{ found: true; detail: any } | { found: false; detail: null }> {
  const localFetch = buildLocalAitagFetch(targetUrl.toString(), env);
  const response = await fetch(localFetch.url, {
    headers: {
      'Accept': 'application/json, text/plain, */*',
      'Referer': `${AITAG_BASE_URL}/`,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
      ...localFetch.headers,
    },
  });

  if (response.status === 404) {
    await response.body?.cancel().catch(() => {});
    return { found: false, detail: null };
  }

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`aitag HTTP ${response.status}: ${text.slice(0, 240)}`);
  }
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('aitag returned invalid JSON');
  }
  if (!data || typeof data !== 'object') {
    throw new Error('aitag returned invalid JSON');
  }
  return { found: true, detail: data };
}

function buildLocalAitagFetch(targetUrl: string, env?: Env) {
  if (!env?.AITAG_LOCAL_PROXY_URL) return { url: targetUrl, headers: {} as Record<string, string> };
  const proxyUrl = new URL(env.AITAG_LOCAL_PROXY_URL);
  proxyUrl.searchParams.set('url', targetUrl);
  return {
    url: proxyUrl.toString(),
    headers: env.LAN_ACCESS_SECRET ? { 'X-Nai-Internal-Secret': env.LAN_ACCESS_SECRET } : {},
  };
}

/** 图片缓存与封面保存共用图床防盗链头及本机代理，内部凭据只发给本机代理。 */
export function buildAitagImageFetch(targetUrl: string, env?: Env) {
  const localFetch = buildLocalAitagFetch(targetUrl, env);
  return {
    url: localFetch.url,
    headers: {
      'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
      'Referer': `${AITAG_BASE_URL}/`,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
      ...localFetch.headers,
    },
  };
}

/** 旧详情仍带外链时，按现有图片缓存键查找；首图缓存只适用于 P0。 */
export function getAitagImageCacheKeys(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== 'ai-img.10118899.xyz' || url.username || url.password || (url.port && url.port !== '443')) return [];
  const match = url.pathname.match(/^\/[^/]+\/\d+\/(\d+)_p(\d+)\.webp$/i);
  if (!match) return [];
  const [, workId, index] = match;
  return [`aitag-images/${workId}/${workId}_p${index}.webp`, ...(Number(index) === 0 ? [`aitag-covers/${workId}.webp`] : [])];
}

/** 本地文件缺失时只读解析原图，不修改旧缓存记录或私人资产。 */
export async function recoverAitagAsset(key: string, env: Env): Promise<Response | null> {
  const match = key.match(/^aitag-(?:covers\/(\d+)\.webp|images\/(\d+)\/([\w.-]+)\.webp)$/);
  if (!match || !env.DB) return null;
  const workId = Number(match[1] || match[2]);
  const row = await env.DB.prepare(`SELECT w.first_image_json, d.detail_json FROM aitag_works w
    LEFT JOIN aitag_work_details d ON d.work_id = w.id WHERE w.id = ? LIMIT 1`).bind(workId)
    .first<{ first_image_json?: string; detail_json?: string }>().catch((cause: unknown) => {
      if (/no such table: aitag_(works|work_details)\b/i.test(String(cause))) return null;
      throw cause;
    });
  if (!row) return null;
  let detail: any, first: any;
  try { detail = JSON.parse(row.detail_json || 'null'); } catch { /* 旧详情损坏时仍可读取首图。 */ }
  try { first = JSON.parse(row.first_image_json || 'null'); } catch { /* 使用完整详情。 */ }
  const images = getAitagDetailImages(detail);
  const image = match[1] ? first || pickFirstAitagImage(detail) : [...images, first].find(image => image && (
    image.local_image_url === `/api/assets/${key}` || String(image.file_name || image.fileName || '').replace(/\.(png|jpe?g|webp)$/i, '') === match[3]
  ));
  if (!image) return null;
  const remote = buildAitagImageUrlFromImage({ ...image, local_image_url: undefined });
  try { if (!getAitagImageCacheKeys(remote).length) return null; } catch { return null; }
  const source = buildAitagImageFetch(remote, env);
  const response = await fetch(source.url, { headers: source.headers, signal: AbortSignal.timeout(15000) });
  const contentType = response.headers.get('Content-Type') || '';
  if (!response.ok || !/^image\/(?:webp|png|jpeg)(?:;|$)/i.test(contentType)) {
    await response.body?.cancel();
    return null;
  }
  return new Response(response.body, { headers: {
    'Content-Type': contentType,
    'Cache-Control': 'private, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  } });
}

function normalizeAitagSearchPayload(payload: any, fallbackPage: number, fallbackPageSize: number) {
  const items = Array.isArray(payload?.items)
    ? payload.items
    : Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.results)
        ? payload.results
        : Array.isArray(payload)
          ? payload
          : [];

  return {
    page: Number(payload?.page || fallbackPage || 1),
    page_size: Number(payload?.page_size || payload?.pageSize || fallbackPageSize || AITAG_MAX_PAGE_SIZE),
    total: Number(payload?.total || payload?.total_count || payload?.count || items.length || 0),
    items,
  };
}

function safeJsonStringify(value: any, fallback = '') {
  try {
    return JSON.stringify(value);
  } catch {
    return fallback;
  }
}

function normalizeAitagSort(value: string | null) {
  return value === 'monthly' ? 'monthly' : 'new';
}

function normalizeAitagTimeRange(value: string | null, sort = 'new') {
  const raw = String(value || '').trim().slice(0, 32).toLowerCase();
  if (sort === 'monthly') {
    if (raw === 'older') return 'older';
    if (/^m\d{4}-\d{2}$/.test(raw)) return raw;
    if (/^\d{4}-\d{2}$/.test(raw)) return `m${raw}`;
    return 'current';
  }

  return raw || 'all';
}

function getAitagSourceSort(sort: string, timeRange = 'all') {
  const normalizedSort = normalizeAitagSort(sort);
  if (normalizedSort !== 'monthly') return 'new';

  const normalizedTimeRange = normalizeAitagTimeRange(timeRange, 'monthly');
  if (normalizedTimeRange === 'current') return 'monthly';
  if (normalizedTimeRange === 'older') return 'monthly:older';
  return `monthly:${normalizedTimeRange.replace(/^m/, '')}`;
}

function normalizeAitagSourceSort(value: string | null) {
  const raw = String(value || '').trim().slice(0, 64).toLowerCase();
  if (raw === 'new' || raw === 'monthly') return raw;
  if (/^monthly:(older|\d{4}-\d{2})$/.test(raw)) return raw;
  return normalizeAitagSort(raw);
}

async function fetchAitagConfig(env?: Env) {
  const configUrl = new URL('/api/config', AITAG_BASE_URL);
  configUrl.searchParams.set('v', AITAG_CONFIG_VERSION);
  return fetchAitagJson(configUrl, env);
}

function normalizeAitagAiTypeFilter(_value: string | null): AitagAiTypeFilter {
  return AITAG_SOURCE_AI_TYPE;
}

function normalizeAitagCacheFilter(value: string | null): AitagCacheFilter {
  if (value === 'full' || value === 'first-image' || value === 'favorite') return value;
  return 'all';
}

function getAitagStateKey(sort: string, timeRange: string, aiType: AitagAiTypeFilter = 'all') {
  const base = `${sort}:${timeRange || 'all'}`;
  return aiType === 'all' ? base : `${base}:${aiType}`;
}

function getAitagWorkAiType(work: any) {
  return String(work?.AI_type || work?.ai_type || work?.image_type || '').trim();
}

function buildAitagPreviewUrlFromWork(work: any) {
  const imageType = getAitagWorkAiType(work);
  const userId = String(work?.userId ?? work?.user_id ?? work?.author_id ?? '').trim();
  const workId = String(work?.id ?? '').trim();
  if (!imageType || !userId || !workId) return '';
  return `${AITAG_IMAGE_BASE_URL}${imageType}/${userId}/${workId}_p0.webp`;
}

function getAitagRemoteQueryForAiType(aiType: AitagAiTypeFilter) {
  if (aiType === 'nai') return '-SD -COMFYUI';
  if (aiType === 'sd') return '-NAI -COMFYUI';
  if (aiType === 'comfyui') return '-NAI -SD';
  return '';
}

function appendAitagAiTypeFilter(where: string[], values: any[], aiType: AitagAiTypeFilter) {
  if (aiType === 'nai') {
    where.push("(LOWER(COALESCE(w.ai_type, '')) = 'nai' OR LOWER(COALESCE(w.ai_type, '')) = 'nai_x')");
  } else if (aiType !== 'all') {
    where.push("LOWER(COALESCE(w.ai_type, '')) = ?");
    values.push(aiType);
  }
}

function serializeAitagTags(tags: any) {
  if (tags === undefined || tags === null) return null;
  if (typeof tags === 'string') return tags;
  return safeJsonStringify(tags, '');
}

function parseAitagArrayField(value: any): any[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return [];

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getAitagWorkImageCount(work: any, detailInfo?: { imageCount?: number } | null) {
  const directCount = Number(
    work?.image_count ??
    work?.imageCount ??
    work?.images_count ??
    work?.page_count ??
    work?.pageCount ??
    0
  );
  if (directCount > 0) return directCount;

  const detailCount = Number(detailInfo?.imageCount || 0);
  if (detailCount > 0) return detailCount;

  const detailImagesCount = getAitagDetailImages(work).length;
  if (detailImagesCount > 0) return detailImagesCount;

  const originalUrlsCount = parseAitagArrayField(work?.original_urls ?? work?.originalUrls).length;
  if (originalUrlsCount > 0) return originalUrlsCount;

  const imageUrlsCount = parseAitagArrayField(work?.image_urls ?? work?.imageUrls).length;
  if (imageUrlsCount > 0) return imageUrlsCount;

  return 0;
}

function sanitizeAitagAssetPart(value: any, fallback: string) {
  const text = String(value ?? fallback)
    .trim()
    .replace(/\.(png|jpe?g|webp)$/i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 96);
  return text || fallback;
}

function normalizeAitagImage(image: any, work?: any, index = 0) {
  const workId = Number(image?.work_id ?? image?.workId ?? work?.id ?? work?.work_id);
  const authorId = Number(image?.author_id ?? image?.authorId ?? work?.userId ?? work?.user_id ?? work?.author_id);
  const imageType = String(image?.image_type || image?.imageType || image?.AI_type || image?.ai_type || getAitagWorkAiType(work) || '').trim();
  const fileName = String(
    image?.file_name ||
    image?.fileName ||
    image?.filename ||
    image?.name ||
    (Number.isFinite(workId) ? `${workId}_p${index}` : `p${index}`)
  ).trim().replace(/\.(png|jpe?g|webp)$/i, '');

  return {
    ...image,
    id: image?.id ?? (Number.isFinite(workId) ? Number(`${workId}${index}`) : index),
    work_id: Number.isFinite(workId) ? workId : image?.work_id,
    author_id: Number.isFinite(authorId) ? authorId : image?.author_id,
    image_type: imageType || image?.image_type,
    file_name: fileName,
  };
}

function getAitagDetailImages(detail: any) {
  if (Array.isArray(detail?.images)) return detail.images;
  if (Array.isArray(detail?.work?.images)) return detail.work.images;
  if (Array.isArray(detail?.data?.images)) return detail.data.images;
  if (Array.isArray(detail?.result?.images)) return detail.result.images;
  return [];
}

function sortAitagImages(images: any[]) {
  return [...images].sort((a, b) =>
    String(a?.file_name || a?.fileName || '').localeCompare(String(b?.file_name || b?.fileName || ''), undefined, { numeric: true })
  );
}

function pickFirstAitagImage(detailOrWork: any) {
  const images = getAitagDetailImages(detailOrWork);
  if (images.length > 0) return sortAitagImages(images)[0];
  if (detailOrWork?.firstImage) return detailOrWork.firstImage;
  if (detailOrWork?.first_image) return detailOrWork.first_image;
  if (Array.isArray(detailOrWork?.image_list) && detailOrWork.image_list.length > 0) return detailOrWork.image_list[0];
  return null;
}

function buildAitagImageUrlFromImage(image: any) {
  if (!image) return '';
  if (image.local_image_url) return image.local_image_url;
  if (image.remote_image_url) return image.remote_image_url;

  const imageType = String(image.image_type || image.imageType || '').trim();
  const authorId = String(image.author_id ?? image.authorId ?? '').trim();
  const fileName = String(image.file_name || image.fileName || '').trim().replace(/\.(png|jpe?g|webp)$/i, '');
  if (imageType && authorId && fileName) {
    return `${AITAG_IMAGE_BASE_URL}${imageType}/${authorId}/${fileName}.webp`;
  }

  const fallbackPath = String(image.image_path || image.imagePath || '')
    .replace(/^\/?www\/pixiv_ai_tag\//, '')
    .replace(/^\/?pixiv_ai_tag\//, '')
    .replace(/\.png$/i, '.webp')
    .replace(/^\/+/, '');

  return fallbackPath ? `${AITAG_IMAGE_BASE_URL}${fallbackPath}` : '';
}

async function fetchAitagImageToBucket(env: Env, image: any, options: { workId: number; index?: number; purpose?: 'cover' | 'detail' }) {
  const normalized = normalizeAitagImage(image, { id: options.workId }, options.index || 0);
  if (normalized.local_image_url) return normalized;

  const remoteUrl = buildAitagImageUrlFromImage(normalized);
  if (!remoteUrl || !env.BUCKET) {
    return { ...normalized, remote_image_url: remoteUrl || normalized.remote_image_url || null };
  }

  try {
    const localFetch = buildAitagImageFetch(remoteUrl, env);
    const response = await fetch(localFetch.url, {
      headers: localFetch.headers,
      signal: AbortSignal.timeout(45_000),
    });
    // 本地网关对坏图（url 级冷却）或失联图床（host 级熔断）返回带 x-nai-circuit 头的 503：
    // 静默跳过，避免与上游普通 503 混淆，也不刷屏或拖慢后续任务。
    const circuitScope = response.status === 503 ? (response.headers.get('x-nai-circuit') || '').toLowerCase() : '';
    if (circuitScope === 'url' || circuitScope === 'host') {
      await response.body?.cancel().catch(() => {});
      return {
        ...normalized,
        remote_image_url: remoteUrl,
        image_cache_status: circuitScope === 'url' ? 'url_skipped' : 'circuit_open',
        image_cached_at: Date.now(),
      };
    }
    if (!response.ok) throw new Error(`image HTTP ${response.status}`);

    const contentType = response.headers.get('Content-Type') || 'image/webp';
    const baseName = sanitizeAitagAssetPart(normalized.file_name || normalized.id, `p${options.index || 0}`);
    const key = options.purpose === 'cover'
      ? `aitag-covers/${options.workId}.webp`
      : `aitag-images/${options.workId}/${baseName}.webp`;
    const arrayBuffer = await response.arrayBuffer();
    await env.BUCKET.put(key, arrayBuffer, { httpMetadata: { contentType } });

    return {
      ...normalized,
      remote_image_url: remoteUrl,
      local_image_url: `/api/assets/${key}`,
      image_cache_status: 'cached',
      image_cached_at: Date.now(),
    };
  } catch (e: any) {
    console.error(`Failed to cache aitag image ${options.workId}/${normalized.file_name || options.index}:`, e?.message || e);
    return {
      ...normalized,
      remote_image_url: remoteUrl,
      image_cache_status: 'error',
      image_cached_at: Date.now(),
    };
  }
}

export async function ensureAitagCacheSchema(db: D1Database) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS aitag_works (
      id INTEGER NOT NULL,
      source_sort TEXT NOT NULL DEFAULT 'new',
      source_page INTEGER DEFAULT 0,
      source_index INTEGER DEFAULT 0,
      user_id INTEGER,
      title TEXT,
      caption TEXT,
      tags TEXT,
      create_date TEXT,
      ai_type TEXT,
      total_view INTEGER DEFAULT 0,
      total_bookmarks INTEGER DEFAULT 0,
      image_count INTEGER DEFAULT 0,
      remote_cover_url TEXT,
      local_cover_url TEXT,
      cover_status TEXT DEFAULT 'missing',
      cover_cached_at INTEGER,
      first_image_json TEXT,
      first_image_cached_at INTEGER,
      is_favorite INTEGER DEFAULT 0,
      favorite_at INTEGER,
      raw_json TEXT,
      cached_at INTEGER,
      updated_at INTEGER,
      PRIMARY KEY (id, source_sort)
    )
  `).run();

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS aitag_work_details (
      work_id INTEGER PRIMARY KEY,
      detail_json TEXT NOT NULL,
      cached_at INTEGER,
      updated_at INTEGER
    )
  `).run();

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS aitag_index_state (
      key TEXT PRIMARY KEY,
      source_sort TEXT NOT NULL DEFAULT 'new',
      time_range TEXT NOT NULL DEFAULT 'all',
      current_page INTEGER DEFAULT 0,
      next_page INTEGER DEFAULT 1,
      target_pages INTEGER DEFAULT 500,
      page_size INTEGER DEFAULT 60,
      status TEXT DEFAULT 'idle',
      paused INTEGER DEFAULT 0,
      last_error TEXT,
      total INTEGER DEFAULT 0,
      started_at INTEGER,
      updated_at INTEGER
    )
  `).run();

  await addColumnIfMissing(db, "ALTER TABLE aitag_works ADD COLUMN remote_cover_url TEXT");
  await addColumnIfMissing(db, "ALTER TABLE aitag_works ADD COLUMN local_cover_url TEXT");
  await addColumnIfMissing(db, "ALTER TABLE aitag_works ADD COLUMN cover_status TEXT DEFAULT 'missing'");
  await addColumnIfMissing(db, "ALTER TABLE aitag_works ADD COLUMN cover_cached_at INTEGER");
  await addColumnIfMissing(db, "ALTER TABLE aitag_works ADD COLUMN first_image_json TEXT");
  await addColumnIfMissing(db, "ALTER TABLE aitag_works ADD COLUMN first_image_cached_at INTEGER");
  await addColumnIfMissing(db, "ALTER TABLE aitag_works ADD COLUMN is_favorite INTEGER DEFAULT 0");
  await addColumnIfMissing(db, "ALTER TABLE aitag_works ADD COLUMN favorite_at INTEGER");
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_aitag_works_sort_page ON aitag_works(source_sort, source_page, source_index)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_aitag_works_ai_type ON aitag_works(ai_type)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_aitag_works_cover_status ON aitag_works(cover_status)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_aitag_works_cached_at ON aitag_works(cached_at)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_aitag_works_favorite ON aitag_works(source_sort, is_favorite, favorite_at)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_aitag_works_fav_only ON aitag_works(favorite_at DESC) WHERE is_favorite = 1').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_aitag_works_user_id ON aitag_works(user_id)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_aitag_details_cached_at ON aitag_work_details(cached_at)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_aitag_details_updated_at ON aitag_work_details(updated_at)').run();
}

async function cacheAitagWorks(
  db: D1Database,
  payload: any,
  options: { sort: string; page: number; pageSize: number; timeRange?: string }
) {
  const normalized = normalizeAitagSearchPayload(payload, options.page, options.pageSize);
  const sourceSort = getAitagSourceSort(options.sort, options.timeRange);
  const now = Date.now();
  const statements = normalized.items
    .filter((work: any) => Number.isFinite(Number(work?.id)))
    .map((work: any, index: number) => {
      const id = Number(work.id);
      const userId = work.userId ?? work.userid ?? work.user_id ?? work.author_id ?? null;
      const remoteFirstImageUrl = buildAitagPreviewUrlFromWork(work) || null;
      return db.prepare(`
        INSERT INTO aitag_works (
          id, source_sort, source_page, source_index, user_id, title, caption, tags,
          create_date, ai_type, total_view, total_bookmarks, image_count, remote_cover_url,
          cover_status, raw_json, cached_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id, source_sort) DO UPDATE SET
          source_page = excluded.source_page,
          source_index = excluded.source_index,
          user_id = excluded.user_id,
          title = excluded.title,
          caption = excluded.caption,
          tags = excluded.tags,
          create_date = excluded.create_date,
          ai_type = excluded.ai_type,
          total_view = excluded.total_view,
          total_bookmarks = excluded.total_bookmarks,
          image_count = excluded.image_count,
          remote_cover_url = excluded.remote_cover_url,
          cover_status = CASE
            WHEN aitag_works.local_cover_url IS NULL OR aitag_works.local_cover_url = '' THEN COALESCE(aitag_works.cover_status, excluded.cover_status)
            ELSE aitag_works.cover_status
          END,
          raw_json = excluded.raw_json,
          updated_at = excluded.updated_at
      `).bind(
        id,
        sourceSort,
        Number(normalized.page || options.page),
        index,
        userId === null || userId === undefined ? null : Number(userId),
        work.title ?? null,
        work.caption ?? work.description ?? null,
        serializeAitagTags(work.tags),
        work.create_date ?? work.created_at ?? null,
        getAitagWorkAiType(work) || null,
        Number(work.total_view ?? work.totalView ?? 0),
        Number(work.total_bookmarks ?? work.totalBookmarks ?? 0),
        getAitagWorkImageCount(work),
        remoteFirstImageUrl,
        'missing',
        safeJsonStringify(work, '{}'),
        now,
        now
      );
    });

  if (statements.length > 0) {
    await db.batch(statements);
  }

  return normalized;
}

async function getCachedAitagWorksByIds(db: D1Database, ids: number[], sort: string) {
  const numericIds = ids.map(Number).filter(Number.isFinite);
  if (numericIds.length === 0) return [];
  const sourceSort = normalizeAitagSourceSort(sort);

  const placeholders = numericIds.map(() => '?').join(',');
  const rows = await db.prepare(`
    SELECT w.*,
      CASE WHEN cached_detail.work_id IS NULL THEN 0 ELSE 1 END as has_cached_detail,
      CASE
        WHEN cached_detail.work_id IS NOT NULL
          AND json_array_length(json_extract(cached_detail.detail_json, '$.images')) > 0
          AND NOT EXISTS (
            SELECT 1
            FROM json_each(json_extract(cached_detail.detail_json, '$.images')) image
            WHERE COALESCE(json_extract(image.value, '$.local_image_url'), '') = ''
          )
        THEN 1 ELSE 0
      END as has_fully_cached_images,
      cached_detail.cached_at as detail_cached_at,
      json_array_length(json_extract(cached_detail.detail_json, '$.images')) as detail_image_count
    FROM aitag_works w
    LEFT JOIN aitag_work_details cached_detail ON cached_detail.work_id = w.id
    WHERE w.source_sort = ? AND w.id IN (${placeholders})
  `).bind(sourceSort, ...numericIds).all();
  const byId = new Map((rows.results || []).map((row: any) => [Number(row.id), mapAitagWorkRow(row)]));
  return numericIds.map(id => byId.get(id)).filter(Boolean);
}

async function waitForAitagFirstImageUpdates(
  db: D1Database,
  options: { ids: number[]; metadataIds?: number[]; sort: string; timeoutMs: number; intervalMs: number }
) {
  const numericIds = Array.from(new Set(options.ids.map(Number).filter(Number.isFinite))).slice(0, AITAG_MAX_PAGE_SIZE);
  const startedAt = Date.now();

  while (numericIds.length > 0) {
    const items = await getCachedAitagWorksByIds(db, numericIds, options.sort);
    const changedItems = items.filter((item: any) => {
      const status = String(item.firstImageStatus || item.cover_status || '').toLowerCase();
      return Boolean(item.localFirstImageUrl || item.local_cover_url) || status === 'error'
        || Boolean(options.metadataIds?.includes(Number(item.id)) && (item.firstImage || item.first_image));
    });

    if (changedItems.length > 0 || Date.now() - startedAt >= options.timeoutMs) {
      return {
        items: changedItems,
        elapsedMs: Date.now() - startedAt,
        timedOut: changedItems.length === 0,
      };
    }

    await sleep(options.intervalMs);
  }

  return {
    items: [],
    elapsedMs: Date.now() - startedAt,
    timedOut: false,
  };
}

const firstImageJobs = new WeakMap<D1Database, { metadata: Map<string, Promise<boolean | null>>; images: Map<string, Promise<void>>; imageTail: Promise<void>; batches: Set<{ works: any[]; sort: string }> }>();
function imageJobs(db: D1Database) {
  let jobs = firstImageJobs.get(db);
  if (!jobs) { jobs = { metadata: new Map(), images: new Map(), imageTail: Promise.resolve(), batches: new Set() }; firstImageJobs.set(db, jobs); }
  return jobs;
}
async function cacheAitagFirstImage(env: Env, db: D1Database, work: any, imageBatch: { failures: number }): Promise<boolean | null> {
  const workId = Number(work?.id);
  if (!Number.isFinite(workId)) return true;
  const sourceSort = normalizeAitagSourceSort(work?.source_sort || null);

  const existing = await db.prepare(`
    SELECT local_cover_url, remote_cover_url, first_image_json FROM aitag_works
    WHERE id = ? AND source_sort = ?
  `).bind(workId, sourceSort).first<{local_cover_url?: string; remote_cover_url?: string; first_image_json?: string}>();
  if (existing?.local_cover_url && existing?.first_image_json) return null;

  try {
    const cachedDetail = await getCachedAitagDetail(env, db, workId);
    let existingImage;
    try { existingImage = existing?.first_image_json ? JSON.parse(existing.first_image_json) : null; } catch { /* 旧缓存损坏时重新取得真实资料。 */ }
    const requestedMetadata = !existingImage && !cachedDetail;
    const detail = existingImage ? { work, images: [existingImage] }
      : cachedDetail || await fetchAitagJson(new URL(`/api/work/${workId}`, AITAG_BASE_URL), env);
    const firstImage = pickFirstAitagImage(detail);
    if (!firstImage) throw new Error('first image metadata missing');

    const workMeta = detail?.work || work;
    const normalizedFirstImage = normalizeAitagImage(firstImage, workMeta, 0);
    const metadataNow = Date.now();
    await db.prepare(`UPDATE aitag_works SET first_image_json = ?, first_image_cached_at = ?, cover_status = 'metadata', updated_at = ?
      WHERE id = ? AND source_sort = ? AND (local_cover_url IS NULL OR local_cover_url = '')`)
      .bind(serializeFirstImageForD1(normalizedFirstImage), metadataNow, metadataNow, workId, sourceSort).run();
    const jobs = imageJobs(db), key = `${sourceSort}:${workId}`;
    if (!jobs.images.has(key)) {
      // 原图保存单独串行，慢图不阻塞下一作品的元数据，也不产生无限并发。
      const imageTask = jobs.imageTail.then(async () => {
        if (imageBatch.failures >= 2) return;
        const latest = await db.prepare('SELECT local_cover_url, first_image_json FROM aitag_works WHERE id = ? AND source_sort = ?')
          .bind(workId, sourceSort).first<{ local_cover_url?: string; first_image_json?: string }>();
        if (latest?.local_cover_url && latest.first_image_json) {
          try { if (JSON.parse(latest.first_image_json)) return; } catch { /* 损坏的旧资料仍需补齐。 */ }
        }
        const cachedFirstImage = await fetchAitagImageToBucket(env, normalizedFirstImage, {
          workId,
          index: 0,
          purpose: 'cover',
        });
        const remoteFirstImageUrl = cachedFirstImage.remote_image_url || existing?.remote_cover_url || buildAitagImageUrlFromImage(normalizedFirstImage) || buildAitagPreviewUrlFromWork(work);
        const localFirstImageUrl = cachedFirstImage.local_image_url || existing?.local_cover_url || null;
        const firstImageStatus = localFirstImageUrl
          ? 'cached'
          : (cachedFirstImage.image_cache_status === 'circuit_open' || cachedFirstImage.image_cache_status === 'url_skipped'
            ? 'metadata'
            : (cachedFirstImage.image_cache_status || 'metadata'));
        const now = Date.now();

        await db.prepare(`
          UPDATE aitag_works
          SET
            local_cover_url = COALESCE(NULLIF(?, ''), local_cover_url),
            remote_cover_url = COALESCE(NULLIF(?, ''), remote_cover_url),
            cover_status = ?,
            cover_cached_at = ?,
            first_image_json = ?,
            first_image_cached_at = ?,
            updated_at = ?
          WHERE id = ? AND source_sort = ? AND (? <> '' OR local_cover_url IS NULL OR local_cover_url = '')
        `).bind(
          localFirstImageUrl || null,
          remoteFirstImageUrl || null,
          firstImageStatus,
          now,
          serializeFirstImageForD1(cachedFirstImage),
          now,
          now,
          workId,
          sourceSort,
          localFirstImageUrl || ''
        ).run();
        if (cachedFirstImage.image_cache_status === 'circuit_open') {
          imageBatch.failures = 2;
        } else if (cachedFirstImage.image_cache_status === 'url_skipped') {
          // 单张坏图已在冷却期内自动跳过，不累进整批失败计数，保证后续好图正常缓存。
        } else {
          imageBatch.failures = cachedFirstImage.image_cache_status === 'error' ? imageBatch.failures + 1 : 0;
        }
        await sleep(550);
      });
      jobs.images.set(key, imageTask);
      jobs.imageTail = imageTask.catch(cause => console.error('Aitag first image save failed', cause));
      void imageTask.finally(() => jobs.images.delete(key)).catch(() => {});
    }
    return requestedMetadata ? true : null;
  } catch (e: any) {
    const now = Date.now();
    await db.prepare(`
      UPDATE aitag_works
      SET cover_status = ?, updated_at = ?
      WHERE id = ? AND source_sort = ? AND (local_cover_url IS NULL OR local_cover_url = '')
    `).bind('error', now, workId, sourceSort).run();
    console.error(`Failed to cache aitag first image ${workId}:`, e?.message || e);
    return false;
  }
}

async function cacheAitagFirstImagesForWorks(env: Env, db: D1Database, works: any[], sort: string) {
  if (!Array.isArray(works)) return;
  let consecutiveFailures = 0;
  const jobs = imageJobs(db);
  const imageBatch = { failures: 0 };
  const batch = { works: [...works], sort };
  jobs.batches.add(batch);
  try {
    while (batch.works.length) {
      const work = batch.works.shift();
      const key = `${sort}:${work.id}`;
      if (jobs.metadata.has(key)) { await jobs.metadata.get(key); continue; }
      if (jobs.images.has(key)) continue;
      const task = cacheAitagFirstImage(env, db, { ...work, source_sort: sort }, imageBatch);
      jobs.metadata.set(key, task);
      const success = await task.finally(() => jobs.metadata.delete(key));
      if (success === null) continue;
      if (!success) {
        consecutiveFailures++;
        // 连续失败说明 aitag.win 正在挑战/限流，本轮熔断避免轰炸并刷屏错误日志；
        // 未处理的作品保持原状态，下次加载会继续重试。
        if (consecutiveFailures >= 2) {
          console.warn(`[aitag] 首图缓存连续失败 ${consecutiveFailures} 次，本轮暂停（${works.length} 个待处理）`);
          break;
        }
      } else {
        consecutiveFailures = 0;
      }
      await sleep(550);
    }
  } finally {
    jobs.batches.delete(batch);
  }
  await Promise.allSettled([...jobs.images.values()]);
}

async function cacheAitagDetail(env: Env, db: D1Database, detail: any) {
  const workId = Number(detail?.work?.id || detail?.id || detail?.images?.[0]?.work_id);
  if (!Number.isFinite(workId)) return detail;

  const workMeta = detail?.work || detail;
  const images = sortAitagImages(getAitagDetailImages(detail))
    .map((image, index) => normalizeAitagImage(image, workMeta, index));
  const cachedImages: any[] = [];
  for (let index = 0; index < images.length; index++) {
    const cachedImage = await fetchAitagImageToBucket(env, images[index], {
      workId,
      index,
      purpose: index === 0 ? 'cover' : 'detail',
    });
    cachedImages.push(cachedImage);
    if (index < images.length - 1) await sleep(80);
  }

  const firstImage = cachedImages[0] || null;
  const localFirstImageUrl = firstImage?.local_image_url || null;
  const remoteFirstImageUrl = firstImage?.remote_image_url || buildAitagPreviewUrlFromWork(workMeta) || null;
  const cachedDetail = {
    ...detail,
    work: {
      ...(detail?.work || {}),
      local_cover_url: localFirstImageUrl || detail?.work?.local_cover_url,
      remote_cover_url: remoteFirstImageUrl || detail?.work?.remote_cover_url,
      localFirstImageUrl: localFirstImageUrl || detail?.work?.localFirstImageUrl || detail?.work?.local_cover_url,
      remoteFirstImageUrl: remoteFirstImageUrl || detail?.work?.remoteFirstImageUrl || detail?.work?.remote_cover_url,
      firstImageStatus: firstImage?.image_cache_status || detail?.work?.firstImageStatus || detail?.work?.cover_status,
      firstImageCachedAt: firstImage?.image_cached_at || detail?.work?.firstImageCachedAt || detail?.work?.first_image_cached_at || detail?.work?.cover_cached_at,
      first_image: firstImage || detail?.work?.first_image,
      firstImage: firstImage || detail?.work?.firstImage || detail?.work?.first_image,
    },
    images: cachedImages.length > 0 ? cachedImages : getAitagDetailImages(detail),
  };
  const cachedDetailInfo = getAitagDetailCacheInfo(cachedDetail);
  cachedDetail.work = {
    ...cachedDetail.work,
    hasCachedDetail: true,
    hasFullyCachedImages: cachedDetailInfo.hasFullyCachedImages,
  };

  const now = Date.now();
  await saveCachedAitagDetail(env, db, workId, cachedDetail, now);

  if (firstImage) {
    await db.prepare(`
      UPDATE aitag_works
      SET
        local_cover_url = COALESCE(NULLIF(?, ''), local_cover_url),
        remote_cover_url = COALESCE(NULLIF(?, ''), remote_cover_url),
        cover_status = ?,
        cover_cached_at = ?,
        first_image_json = ?,
        first_image_cached_at = ?,
        updated_at = ?
      WHERE id = ?
    `).bind(
      localFirstImageUrl || null,
      remoteFirstImageUrl || null,
      localFirstImageUrl ? 'cached' : (firstImage.image_cache_status || 'metadata'),
      now,
      serializeFirstImageForD1(firstImage),
      now,
      now,
      workId
    ).run();
  }

  return cachedDetail;
}

async function cacheAitagDetailFirstImageOnly(env: Env, db: D1Database, detail: any) {
  const workId = Number(detail?.work?.id || detail?.id || detail?.images?.[0]?.work_id);
  if (!Number.isFinite(workId)) return detail;

  const workMeta = detail?.work || detail;
  const images = sortAitagImages(getAitagDetailImages(detail))
    .map((image, index) => normalizeAitagImage(image, workMeta, index));
  const firstImage = images[0]
    ? await fetchAitagImageToBucket(env, images[0], { workId, index: 0, purpose: 'cover' })
    : null;
  const normalizedImages = images.map((image, index) => index === 0 && firstImage ? firstImage : {
    ...image,
    remote_image_url: buildAitagImageUrlFromImage(image) || image.remote_image_url,
  });
  const localFirstImageUrl = firstImage?.local_image_url || detail?.work?.localFirstImageUrl || detail?.work?.local_cover_url || null;
  const remoteFirstImageUrl = firstImage?.remote_image_url || buildAitagPreviewUrlFromWork(workMeta) || detail?.work?.remoteFirstImageUrl || detail?.work?.remote_cover_url || null;
  const cachedDetail = {
    ...detail,
    work: {
      ...(detail?.work || {}),
      local_cover_url: localFirstImageUrl || detail?.work?.local_cover_url,
      remote_cover_url: remoteFirstImageUrl || detail?.work?.remote_cover_url,
      localFirstImageUrl: localFirstImageUrl || detail?.work?.localFirstImageUrl || detail?.work?.local_cover_url,
      remoteFirstImageUrl: remoteFirstImageUrl || detail?.work?.remoteFirstImageUrl || detail?.work?.remote_cover_url,
      firstImageStatus: firstImage?.image_cache_status || detail?.work?.firstImageStatus || detail?.work?.cover_status,
      firstImageCachedAt: firstImage?.image_cached_at || detail?.work?.firstImageCachedAt || detail?.work?.first_image_cached_at || detail?.work?.cover_cached_at,
      first_image: firstImage || detail?.work?.first_image,
      firstImage: firstImage || detail?.work?.firstImage || detail?.work?.first_image,
      hasCachedDetail: true,
      hasFullyCachedImages: false,
    },
    images: normalizedImages,
  };

  const now = Date.now();
  await saveCachedAitagDetail(env, db, workId, cachedDetail, now);

  if (firstImage) {
    await db.prepare(`
      UPDATE aitag_works
      SET
        local_cover_url = COALESCE(NULLIF(?, ''), local_cover_url),
        remote_cover_url = COALESCE(NULLIF(?, ''), remote_cover_url),
        cover_status = ?,
        cover_cached_at = ?,
        first_image_json = ?,
        first_image_cached_at = ?,
        updated_at = ?
      WHERE id = ?
    `).bind(
      localFirstImageUrl || null,
      remoteFirstImageUrl || null,
      localFirstImageUrl ? 'cached' : (firstImage.image_cache_status || 'metadata'),
      now,
      serializeFirstImageForD1(firstImage),
      now,
      now,
      workId
    ).run();
  }

  return cachedDetail;
}

function utf8ByteLength(value: string) {
  return aitagTextEncoder.encode(value).byteLength;
}

function isSqliteTooBigError(cause: unknown) {
  return /SQLITE_TOOBIG|string or blob too big/i.test(String(cause ?? ''));
}

function minimalAitagImageSummary(image: any, fallbackWorkId?: number) {
  return {
    id: image?.id,
    work_id: image?.work_id ?? fallbackWorkId,
    author_id: image?.author_id,
    image_type: image?.image_type,
    file_name: image?.file_name,
    local_image_url: image?.local_image_url,
    remote_image_url: image?.remote_image_url,
    image_cache_status: image?.image_cache_status,
    image_cached_at: image?.image_cached_at,
  };
}

function serializeFirstImageForD1(image: any) {
  const full = safeJsonStringify(image, '{}');
  if (utf8ByteLength(full) <= AITAG_D1_JSON_MAX_BYTES) return full;
  const stripped = safeJsonStringify(stripAitagFirstImageAiJson(image), '{}');
  if (utf8ByteLength(stripped) <= AITAG_D1_JSON_MAX_BYTES) return stripped;
  return safeJsonStringify(minimalAitagImageSummary(image), '{}');
}

function buildCompactAitagDetailStub(workId: number, detail: any, r2Key?: string) {
  const images = getAitagDetailImages(detail);
  const compact = {
    ...(r2Key ? { _detailR2Key: r2Key } : {}),
    work: {
      ...(detail?.work || {}),
      first_image: stripAitagFirstImageAiJson(detail?.work?.first_image),
      firstImage: stripAitagFirstImageAiJson(detail?.work?.firstImage),
    },
    images: images.map((image: any) => stripAitagFirstImageAiJson(image)),
  };
  const compactJson = safeJsonStringify(compact, '{}');
  if (utf8ByteLength(compactJson) <= AITAG_D1_JSON_MAX_BYTES) return compactJson;

  return safeJsonStringify({
    ...(r2Key ? { _detailR2Key: r2Key } : {}),
    work: {
      id: workId,
      hasCachedDetail: true,
      hasFullyCachedImages: Boolean(detail?.work?.hasFullyCachedImages),
    },
    images: images.map((image: any) => minimalAitagImageSummary(image, workId)),
  }, '{}');
}

async function saveCachedAitagDetail(env: Env, db: D1Database, workId: number, cachedDetail: any, now: number) {
  const fullJson = safeJsonStringify(cachedDetail, '{}');
  const r2Key = `${AITAG_DETAIL_R2_PREFIX}${workId}.json`;
  const upsert = (detailJson: string) => db.prepare(`
    INSERT INTO aitag_work_details (work_id, detail_json, cached_at, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(work_id) DO UPDATE SET
      detail_json = excluded.detail_json,
      updated_at = excluded.updated_at
  `).bind(workId, detailJson, now, now).run();

  const writeOffloaded = async () => {
    let storedInR2 = false;
    if (env?.BUCKET?.put) {
      try {
        const bytes = aitagTextEncoder.encode(fullJson);
        await env.BUCKET.put(r2Key, bytes.buffer, { httpMetadata: { contentType: 'application/json; charset=utf-8' } });
        storedInR2 = true;
      } catch (e: any) {
        console.warn(`Failed to store oversized aitag detail ${workId} in R2:`, e?.message || e);
      }
    }
    const stubJson = buildCompactAitagDetailStub(workId, cachedDetail, storedInR2 ? r2Key : undefined);
    try {
      await upsert(stubJson);
    } catch (e: any) {
      if (isSqliteTooBigError(e)) {
        console.warn(`Skipping D1 detail cache for oversized aitag work ${workId}:`, e?.message || e);
        return;
      }
      throw e;
    }
  };

  if (utf8ByteLength(fullJson) > AITAG_D1_JSON_MAX_BYTES) {
    await writeOffloaded();
    return;
  }

  try {
    await upsert(fullJson);
  } catch (e: any) {
    if (isSqliteTooBigError(e)) {
      await writeOffloaded();
      return;
    }
    throw e;
  }
}

async function hydrateAitagDetailFromR2(env: Env | undefined, detail: any) {
  const r2Key = detail && typeof detail === 'object' ? detail._detailR2Key : null;
  if (typeof r2Key !== 'string' || !r2Key.startsWith(AITAG_DETAIL_R2_PREFIX)) return detail;
  if (!env?.BUCKET?.get) return null;
  try {
    const object = await env.BUCKET.get(r2Key) as (Awaited<ReturnType<NonNullable<Env['BUCKET']>['get']>> & { text?: () => Promise<string> }) | null;
    if (!object) return null;
    const rawText = typeof object.text === 'function' ? await object.text() : await new Response(object.body).text();
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

async function getCachedAitagDetail(env: Env | undefined, db: D1Database, workId: number) {
  const row = await db.prepare('SELECT detail_json FROM aitag_work_details WHERE work_id = ?')
    .bind(workId)
    .first<{detail_json: string}>();
  if (!row?.detail_json) return null;

  try {
    const parsed = JSON.parse(row.detail_json);
    const detail = await hydrateAitagDetailFromR2(env, parsed);
    if (!detail) return null;
    const cacheInfo = getAitagDetailCacheInfo(detail);
    return {
      ...detail,
      work: {
        ...(detail?.work || {}),
        hasCachedDetail: true,
        hasFullyCachedImages: cacheInfo.hasFullyCachedImages,
      },
    };
  } catch {
    return null;
  }
}

function getAitagDetailCacheInfo(detail: any) {
  const images = getAitagDetailImages(detail);
  const imageCount = images.length;
  const localImageCount = images.filter((image: any) => Boolean(image?.local_image_url)).length;
  const failedImageCount = images.filter((image: any) => String(image?.image_cache_status || '').toLowerCase() === 'error').length;
  return {
    imageCount,
    localImageCount,
    failedImageCount,
    hasFullyCachedImages: imageCount > 0 && localImageCount === imageCount,
  };
}

/** 首图只保留展示与缓存状态需要的字段，完整参数走详情接口。 */
function stripAitagFirstImageAiJson(firstImage: any) {
  if (!firstImage || typeof firstImage !== 'object') return firstImage;
  const { ai_json: _aiJson, ...rest } = firstImage;
  return rest;
}

function mapAitagWorkRow(row: any) {
  return mapAitagWorkRowWithDetail(row);
}

/** 供已解析 detail_json 的调用方复用结果，避免对大 JSON 重复解析两次。 */
function mapAitagWorkRowWithDetail(row: any, preParsedDetail?: any) {
  let parsed: any = null;
  let firstImage: any = null;
  let detail: any = preParsedDetail === undefined ? null : preParsedDetail;
  try {
    parsed = row.raw_json ? JSON.parse(row.raw_json) : null;
  } catch {}
  try {
    firstImage = row.first_image_json ? JSON.parse(row.first_image_json) : null;
  } catch {}
  if (preParsedDetail === undefined && row.detail_json) {
    try {
      detail = JSON.parse(row.detail_json);
    } catch {}
  }
  // 列表类查询只回传图片张数（整份详情平均 144 KB），收藏等仍带 detail_json 的旧路径照常解析。
  const detailImageCount = detail ? getAitagDetailImages(detail).length : Number(row.detail_image_count ?? 0);
  const detailCacheInfo = detail
    ? getAitagDetailCacheInfo(detail)
    : row.detail_image_count === undefined || row.detail_image_count === null
      ? null
      : { imageCount: detailImageCount, hasFullyCachedImages: Boolean(row.has_fully_cached_images) };
  const rawFirstImage = firstImage || parsed?.firstImage || parsed?.first_image || null;
  const firstImageMeta = rawFirstImage ? buildAitagFirstImageMetaCore(rawFirstImage) : null;

  const mappedUserId = row.user_id === null || row.user_id === undefined
    ? (parsed?.userId ?? parsed?.userid ?? parsed?.user_id)
    : Number(row.user_id);
  const mappedUserName = getAitagRowAuthorName(parsed) || undefined;

  return {
    ...(parsed || {}),
    id: Number(row.id),
    userId: mappedUserId === null || mappedUserId === undefined ? undefined : Number(mappedUserId),
    ...(mappedUserName ? { userName: mappedUserName } : {}),
    title: row.title ?? parsed?.title,
    caption: row.caption ?? parsed?.caption,
    tags: row.tags ?? parsed?.tags,
    create_date: row.create_date ?? parsed?.create_date,
    AI_type: row.ai_type ?? parsed?.AI_type,
    ai_type: row.ai_type ?? parsed?.ai_type,
    remote_cover_url: row.remote_cover_url ?? parsed?.remote_cover_url,
    local_cover_url: row.local_cover_url ?? parsed?.local_cover_url,
    cover_status: row.cover_status ?? parsed?.cover_status,
    cover_cached_at: row.cover_cached_at ?? parsed?.cover_cached_at,
    remoteFirstImageUrl: row.remote_cover_url ?? parsed?.remoteFirstImageUrl ?? parsed?.remote_cover_url,
    localFirstImageUrl: row.local_cover_url ?? parsed?.localFirstImageUrl ?? parsed?.local_cover_url,
    firstImageStatus: row.cover_status ?? parsed?.firstImageStatus ?? parsed?.cover_status,
    firstImageCachedAt: row.first_image_cached_at ?? row.cover_cached_at ?? parsed?.firstImageCachedAt ?? parsed?.first_image_cached_at ?? parsed?.cover_cached_at,
    // 首图只输出一个字段，且不再带整份 ai_json：卡片要用的模型、提示词与参考结论另给 firstImageMeta。
    firstImage: rawFirstImage ? stripAitagFirstImageAiJson(rawFirstImage) : null,
    firstImageMeta,
    first_image_cached_at: row.first_image_cached_at ?? parsed?.first_image_cached_at,
    hasCachedDetail: Boolean(row.has_cached_detail || parsed?.hasCachedDetail),
    hasFullyCachedImages: Boolean(row.has_fully_cached_images || detailCacheInfo?.hasFullyCachedImages || parsed?.hasFullyCachedImages),
    detailCachedAt: row.detail_cached_at ?? parsed?.detailCachedAt,
    isFavorite: Boolean(row.is_favorite ?? parsed?.isFavorite ?? parsed?.is_favorite),
    is_favorite: Boolean(row.is_favorite ?? parsed?.is_favorite ?? parsed?.isFavorite) ? 1 : 0,
    favoriteAt: row.favorite_at ?? parsed?.favoriteAt ?? parsed?.favorite_at,
    favorite_at: row.favorite_at ?? parsed?.favorite_at ?? parsed?.favoriteAt,
    total_view: Number(row.total_view ?? parsed?.total_view ?? 0),
    total_bookmarks: Number(row.total_bookmarks ?? parsed?.total_bookmarks ?? 0),
    image_count: getAitagWorkImageCount({
      ...(parsed || {}),
      image_count: row.image_count ?? parsed?.image_count,
      imageCount: parsed?.imageCount,
      original_urls: parsed?.original_urls,
      originalUrls: parsed?.originalUrls,
      image_urls: parsed?.image_urls,
      imageUrls: parsed?.imageUrls,
    }, detailCacheInfo),
  };
}

/** 首图只匹配提示词字段，避免模型、负面词和图片地址误命中。 */
function firstImagePromptMatchSql() {
  const image = "CASE WHEN json_valid(w.first_image_json) THEN w.first_image_json ELSE '{}' END";
  const rawAi = `json_extract((${image}), '$.ai_json')`;
  const ai = `CASE WHEN json_valid(${rawAi}) THEN ${rawAi} ELSE '{}' END`;
  const rawComment = `COALESCE(json_extract((${ai}), '$.Comment'), json_extract((${ai}), '$.comment'))`;
  const comment = `CASE WHEN json_valid(${rawComment}) THEN ${rawComment} ELSE '{}' END`;
  const matchTree = (source: string) => `EXISTS (
    SELECT 1 FROM json_tree((${source})) prompt_part
    WHERE prompt_part.type = 'text' AND (
      REPLACE(prompt_part.fullkey, '"', '') IN ('$.prompt', '$.Description', '$.v4_prompt.caption.base_caption') OR
      REPLACE(prompt_part.fullkey, '"', '') LIKE '$.v4_prompt.caption.char_captions[%].char_caption'
    ) AND LOWER(prompt_part.value) LIKE ?
  )`;
  // 先用整行首图文本做便宜的前置筛选，命中后才展开 json_tree 精筛：
  // 未命中行的标题、参数、图片地址里本来也没有这个提示词，不必逐节点展开。
  return `(LOWER(COALESCE(json_extract((${image}), '$.prompt_text'), '')) LIKE ?
    OR (LOWER(COALESCE(${image}, '')) LIKE ? AND (${matchTree(ai)} OR ${matchTree(comment)})))`;
}

async function searchAitagCache(
  db: D1Database,
  options: { page: number; pageSize: number; sort: string; aiType: AitagAiTypeFilter; cacheFilter?: AitagCacheFilter; q?: string; prompt?: string; author?: string; userId: string }
) {
  const sourceSort = normalizeAitagSourceSort(options.sort);
  const where = ['w.source_sort = ?'];
  const values: any[] = [sourceSort];

  appendAitagAiTypeFilter(where, values, options.aiType);

  if (options.cacheFilter === 'full') {
    where.push(`
      EXISTS (
        SELECT 1 FROM aitag_work_details cache_filter_detail
        WHERE cache_filter_detail.work_id = w.id
          AND json_array_length(json_extract(cache_filter_detail.detail_json, '$.images')) > 0
          AND NOT EXISTS (
            SELECT 1
            FROM json_each(json_extract(cache_filter_detail.detail_json, '$.images')) image
            WHERE COALESCE(json_extract(image.value, '$.local_image_url'), '') = ''
          )
      )
    `);
  } else if (options.cacheFilter === 'first-image') {
    where.push("(w.local_cover_url IS NOT NULL AND w.local_cover_url != '')");
    where.push(`
      NOT EXISTS (
        SELECT 1 FROM aitag_work_details cache_filter_detail
        WHERE cache_filter_detail.work_id = w.id
          AND json_array_length(json_extract(cache_filter_detail.detail_json, '$.images')) > 0
          AND NOT EXISTS (
            SELECT 1
            FROM json_each(json_extract(cache_filter_detail.detail_json, '$.images')) image
            WHERE COALESCE(json_extract(image.value, '$.local_image_url'), '') = ''
          )
      )
    `);
  } else if (options.cacheFilter === 'favorite') {
    where.push(`(COALESCE(w.is_favorite, 0) = 1 OR EXISTS (
      SELECT 1 FROM inspirations favorite
      WHERE favorite.user_id = ? AND favorite.source_type = 'aitag'
        AND favorite.source_id = CAST(w.id AS TEXT) AND COALESCE(favorite.archived, 0) = 0
    ))`);
    values.push(options.userId);
  }

  const q = (options.q || '').trim().toLowerCase();
  if (q) {
    const like = `%${q}%`;
    // 关键词只查作品自身字段与首图元数据：详情 JSON 平均 144 KB/行，逐行 LIKE 会拖住整个本地
    // 服务（详情面板每 3 秒的按编号刷新也走这里）。提示词检索仍单独覆盖整组详情。
    where.push(`(
      CAST(w.id AS TEXT) LIKE ? OR
      CAST(COALESCE(w.user_id, '') AS TEXT) LIKE ? OR
      LOWER(COALESCE(w.title, '')) LIKE ? OR
      LOWER(COALESCE(w.caption, '')) LIKE ? OR
      LOWER(COALESCE(w.tags, '')) LIKE ? OR
      LOWER(COALESCE(w.create_date, '')) LIKE ? OR
      LOWER(COALESCE(w.ai_type, '')) LIKE ? OR
      LOWER(COALESCE(w.raw_json, '')) LIKE ? OR
      LOWER(COALESCE(w.first_image_json, '')) LIKE ?
    )`);
    values.push(like, like, like, like, like, like, like, like, like);
  }

  const prompt = (options.prompt || '').trim().toLowerCase();
  if (prompt) {
    const like = `%${prompt}%`;
    where.push(`(
      LOWER(COALESCE(w.raw_json, '')) LIKE ? OR
      ${firstImagePromptMatchSql()} OR
      EXISTS (
        SELECT 1 FROM aitag_work_details d
        WHERE d.work_id = w.id AND LOWER(COALESCE(d.detail_json, '')) LIKE ?
      )
    )`);
    values.push(like, like, like, like, like, like);
  }

  const authorFilter = parseAitagAuthorParam(options.author);
  if (authorFilter.authorId !== null) {
    where.push('w.user_id = ?');
    values.push(authorFilter.authorId);
  } else if (authorFilter.authorName) {
    const rawObj = "CASE WHEN json_valid(w.raw_json) THEN w.raw_json ELSE '{}' END";
    where.push(`LOWER(COALESCE(
      json_extract((${rawObj}), '$.userName'),
      json_extract((${rawObj}), '$.user_name'),
      json_extract((${rawObj}), '$.authorName'),
      json_extract((${rawObj}), '$.author_name'),
      ''
    )) LIKE ?`);
    values.push(`%${authorFilter.authorName}%`);
  }

  const whereSql = where.join(' AND ');
  const exactViewedPage = !q && !prompt && !authorFilter.raw && (!options.cacheFilter || options.cacheFilter === 'all');
  const orderSql = options.cacheFilter === 'favorite'
    ? 'ORDER BY COALESCE(w.favorite_at, 0) DESC, w.source_page ASC, w.source_index ASC, w.id DESC'
    : 'ORDER BY w.source_page ASC, w.source_index ASC, w.id DESC';
  const rows = exactViewedPage
    ? await db.prepare(`
      SELECT w.*,
        CASE WHEN cached_detail.work_id IS NULL THEN 0 ELSE 1 END as has_cached_detail,
        CASE
          WHEN cached_detail.work_id IS NOT NULL
            AND json_array_length(json_extract(cached_detail.detail_json, '$.images')) > 0
            AND NOT EXISTS (
              SELECT 1
              FROM json_each(json_extract(cached_detail.detail_json, '$.images')) image
              WHERE COALESCE(json_extract(image.value, '$.local_image_url'), '') = ''
            )
          THEN 1 ELSE 0
        END as has_fully_cached_images,
        cached_detail.cached_at as detail_cached_at,
        json_array_length(json_extract(cached_detail.detail_json, '$.images')) as detail_image_count
      FROM aitag_works w
      LEFT JOIN aitag_work_details cached_detail ON cached_detail.work_id = w.id
      WHERE ${whereSql} AND w.source_page = ?
      ORDER BY w.source_index ASC, w.id DESC
      LIMIT ?
    `).bind(...values, options.page, options.pageSize).all()
    : await db.prepare(`
      SELECT w.*,
        CASE WHEN cached_detail.work_id IS NULL THEN 0 ELSE 1 END as has_cached_detail,
        CASE
          WHEN cached_detail.work_id IS NOT NULL
            AND json_array_length(json_extract(cached_detail.detail_json, '$.images')) > 0
            AND NOT EXISTS (
              SELECT 1
              FROM json_each(json_extract(cached_detail.detail_json, '$.images')) image
              WHERE COALESCE(json_extract(image.value, '$.local_image_url'), '') = ''
            )
          THEN 1 ELSE 0
        END as has_fully_cached_images,
        cached_detail.cached_at as detail_cached_at,
        json_array_length(json_extract(cached_detail.detail_json, '$.images')) as detail_image_count
      FROM aitag_works w
      LEFT JOIN aitag_work_details cached_detail ON cached_detail.work_id = w.id
      WHERE ${whereSql}
      ${orderSql}
      LIMIT ? OFFSET ?
    `).bind(...values, options.pageSize, Math.max(0, (options.page - 1) * options.pageSize)).all();
  let total: number;
  if (exactViewedPage) {
    const maxPageRow = await db.prepare(`SELECT MAX(w.source_page) as maxPage FROM aitag_works w WHERE ${whereSql}`)
      .bind(...values)
      .first<{maxPage: number}>();
    const maxCachedPage = Number(maxPageRow?.maxPage || 0);
    total = Math.max(maxCachedPage, options.page) * options.pageSize;
  } else {
    total = Number((await db.prepare(`SELECT COUNT(*) as total FROM aitag_works w WHERE ${whereSql}`)
      .bind(...values)
      .first<{total: number}>())?.total || 0);
  }

  return {
    page: options.page,
    page_size: options.pageSize,
    total,
    items: (rows.results || []).map(mapAitagWorkRow),
  };
}

async function getAitagIndexState(db: D1Database, sort: string, timeRange = 'all', aiType: AitagAiTypeFilter = 'all') {
  const key = getAitagStateKey(sort, timeRange, aiType);
  return await db.prepare('SELECT * FROM aitag_index_state WHERE key = ?')
    .bind(key)
    .first<any>();
}

async function getAitagCacheStatus(db: D1Database, sort: string, timeRange = 'all', aiType: AitagAiTypeFilter = 'all', options: { fresh?: boolean } = {}) {
  const normalizedSort = normalizeAitagSort(sort);
  const normalizedTimeRange = normalizeAitagTimeRange(timeRange, normalizedSort);
  const sourceSort = getAitagSourceSort(normalizedSort, normalizedTimeRange);
  const key = getAitagStateKey(normalizedSort, normalizedTimeRange, aiType);
  const cacheKey = `${sourceSort}|${key}`;
  let statusStore = aitagStatusCache.get(db);
  if (!statusStore) {
    statusStore = new Map();
    aitagStatusCache.set(db, statusStore);
  }
  if (statusStore.size > 64) statusStore.clear();
  const cachedStatus = statusStore.get(cacheKey);
  // 状态由翻页、详情轮询和首图检查反复读取，但计数变化很慢；短缓存避免每个请求都跑全表 COUNT。
  if (!options.fresh && cachedStatus && Date.now() - cachedStatus.at < AITAG_STATUS_TTL_MS) return cachedStatus.value;
  const state = await getAitagIndexState(db, normalizedSort, normalizedTimeRange, aiType);
  const worksCount = await db.prepare('SELECT COUNT(DISTINCT id) as count FROM aitag_works')
    .first<{count: number}>();
  const sortWhere = ['w.source_sort = ?'];
  const sortValues: any[] = [sourceSort];
  appendAitagAiTypeFilter(sortWhere, sortValues, aiType);
  const sortWorksCount = await db.prepare(`SELECT COUNT(*) as count FROM aitag_works w WHERE ${sortWhere.join(' AND ')}`)
    .bind(...sortValues)
    .first<{count: number}>();
  const detailsCount = await db.prepare('SELECT COUNT(*) as count FROM aitag_work_details')
    .first<{count: number}>();
  const firstImagesWhere = [...sortWhere, "w.local_cover_url IS NOT NULL", "w.local_cover_url != ''"];
  const firstImagesCount = await db.prepare(`SELECT COUNT(*) as count FROM aitag_works w WHERE ${firstImagesWhere.join(' AND ')}`)
    .bind(...sortValues)
    .first<{count: number}>();

  const status = {
    key,
    sort: normalizedSort,
    timeRange: normalizedTimeRange,
    aiType,
    status: state?.status || 'idle',
    paused: Boolean(state?.paused),
    currentPage: Number(state?.current_page || 0),
    nextPage: Number(state?.next_page || 1),
    targetPages: Number(state?.target_pages || AITAG_CACHE_DEFAULT_TARGET_PAGES),
    pageSize: Number(state?.page_size || AITAG_MAX_PAGE_SIZE),
    total: Number(state?.total || 0),
    lastError: state?.last_error || null,
    startedAt: state?.started_at || null,
    updatedAt: state?.updated_at || null,
    worksCount: Number(worksCount?.count || 0),
    sortWorksCount: Number(sortWorksCount?.count || 0),
    detailsCount: Number(detailsCount?.count || 0),
    firstImagesCount: Number(firstImagesCount?.count || 0),
    coversCount: Number(firstImagesCount?.count || 0),
  };
  statusStore.set(cacheKey, { at: Date.now(), value: status });
  return status;
}

async function upsertAitagIndexState(
  db: D1Database,
  options: { sort: string; timeRange: string; aiType: AitagAiTypeFilter; targetPages: number; status: string; paused: boolean }
) {
  const key = getAitagStateKey(options.sort, options.timeRange, options.aiType);
  const existing = await getAitagIndexState(db, options.sort, options.timeRange, options.aiType);
  const now = Date.now();
  const nextPage = Math.max(1, Number(existing?.next_page || 1));
  const currentPage = Math.max(0, Number(existing?.current_page || 0));
  await db.prepare(`
    INSERT INTO aitag_index_state (
      key, source_sort, time_range, current_page, next_page, target_pages,
      page_size, status, paused, last_error, total, started_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      target_pages = excluded.target_pages,
      status = excluded.status,
      paused = excluded.paused,
      last_error = NULL,
      started_at = COALESCE(aitag_index_state.started_at, excluded.started_at),
      updated_at = excluded.updated_at
  `).bind(
    key,
    options.sort,
    options.timeRange,
    currentPage,
    nextPage,
    options.targetPages,
    AITAG_MAX_PAGE_SIZE,
    options.status,
    options.paused ? 1 : 0,
    null,
    Number(existing?.total || 0),
    existing?.started_at || now,
    now
  ).run();
}

async function runAitagIndexBatch(
  env: Env,
  db: D1Database,
  options: { sort: string; timeRange: string; aiType?: AitagAiTypeFilter; maxPages?: number }
) {
  const sort = normalizeAitagSort(options.sort);
  const timeRange = options.timeRange || 'all';
  const aiType = options.aiType || 'all';
  const key = getAitagStateKey(sort, timeRange, aiType);
  const maxPages = Math.max(1, Math.min(5, options.maxPages || AITAG_CACHE_BATCH_PAGES));

  for (let i = 0; i < maxPages; i++) {
    const state = await getAitagIndexState(db, sort, timeRange, aiType);
    if (!state || state.paused || state.status !== 'running') break;

    const nextPage = Math.max(1, Number(state.next_page || 1));
    const targetPages = Math.max(1, Number(state.target_pages || AITAG_CACHE_DEFAULT_TARGET_PAGES));
    if (nextPage > targetPages) {
      await db.prepare(`
        UPDATE aitag_index_state
        SET status = ?, paused = 0, updated_at = ?, last_error = NULL
        WHERE key = ?
      `).bind('done', Date.now(), key).run();
      break;
    }

    try {
      const sourceUrl = new URL('http://local/api/aitag/search');
      sourceUrl.searchParams.set('page', String(nextPage));
      sourceUrl.searchParams.set('page_size', String(AITAG_MAX_PAGE_SIZE));
      sourceUrl.searchParams.set('sort', sort);
      sourceUrl.searchParams.set('time_range', timeRange);
      const aiTypeQuery = getAitagRemoteQueryForAiType(aiType);
      if (aiTypeQuery) sourceUrl.searchParams.set('q', aiTypeQuery);
      const data = await fetchAitagJson(buildAitagSearchUrl(sourceUrl), env);
      const normalized = await cacheAitagWorks(db, data, { sort, page: nextPage, pageSize: AITAG_MAX_PAGE_SIZE, timeRange });
      const remotePage = Number(normalized.page || nextPage);
      const remoteTotal = Number(normalized.total || state.total || 0);
      const lastRemotePage = remoteTotal ? Math.ceil(remoteTotal / AITAG_MAX_PAGE_SIZE) : targetPages;
      const reachedEnd = remotePage >= targetPages || remotePage >= lastRemotePage || normalized.items.length === 0;
      const nextStatus = reachedEnd ? 'done' : 'running';

      await db.prepare(`
        UPDATE aitag_index_state
        SET current_page = ?, next_page = ?, total = ?, status = ?, paused = 0, last_error = NULL, updated_at = ?
        WHERE key = ?
      `).bind(
        remotePage,
        remotePage + 1,
        remoteTotal,
        nextStatus,
        Date.now(),
        key
      ).run();

      if (nextStatus !== 'running') break;
      if (i < maxPages - 1) {
        const delay = AITAG_CACHE_DELAY_MIN_MS + Math.floor(Math.random() * (AITAG_CACHE_DELAY_MAX_MS - AITAG_CACHE_DELAY_MIN_MS + 1));
        await sleep(delay);
      }
    } catch (e: any) {
      await db.prepare(`
        UPDATE aitag_index_state
        SET status = ?, last_error = ?, updated_at = ?
        WHERE key = ?
      `).bind('error', String(e?.message || e).slice(0, 500), Date.now(), key).run();
      break;
    }
  }

  return getAitagCacheStatus(db, sort, timeRange, aiType, { fresh: true });
}

// All /api/aitag/* routes, in the original dispatch order.
export async function handleAitagRoute(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url, path, method, db, initDB, ctx: workerCtx } = ctx;

  if (path === '/api/aitag/cache/status' && method === 'GET') {
    try { await ensureAitagCacheSchema(db); } catch (e) { await initDB(); }
    const sort = normalizeAitagSort(url.searchParams.get('sort'));
    const timeRange = normalizeAitagTimeRange(url.searchParams.get('time_range'), sort);
    const aiType = normalizeAitagAiTypeFilter(url.searchParams.get('aiType'));
    return json(await getAitagCacheStatus(db, sort, timeRange, aiType));
  }

  if (path === '/api/aitag/months' && method === 'GET') {
    try {
      const config = await fetchAitagConfig(env);
      const months = Array.isArray(config?.available_months)
        ? config.available_months
            .map((month: any) => String(month || '').trim())
            .filter((month: string) => /^\d{4}-\d{2}$/.test(month))
        : [];
      return json({
        months,
        availableMonths: months,
        years: Array.isArray(config?.available_years) ? config.available_years : [],
      }, 200, { 'Cache-Control': 'no-store' });
    } catch (e: any) {
      return error(e?.message || 'Failed to fetch aitag months', 502);
    }
  }

  if (path === '/api/aitag/cache/first-images' && method === 'GET') {
    try { await ensureAitagCacheSchema(db); } catch (e) { await initDB(); }
    const sort = normalizeAitagSort(url.searchParams.get('sort'));
    const timeRange = normalizeAitagTimeRange(url.searchParams.get('time_range'), sort);
    const sourceSort = getAitagSourceSort(sort, timeRange);
    const ids = (url.searchParams.get('ids') || '')
      .split(',')
      .map(id => Number(id.trim()))
      .filter(Number.isFinite)
      .slice(0, AITAG_MAX_PAGE_SIZE);
    const timeoutMs = clampInt(url.searchParams.get('timeout_ms'), 4500, 0, 15000);
    const intervalMs = clampInt(url.searchParams.get('interval_ms'), 700, 250, 2500);
    const metadataIds = (url.searchParams.get('metadata_ids') || '').split(',').filter(Boolean).map(Number).filter(id => ids.includes(id));
    const priorityIds = new Set(metadataIds);
    // 只调整现有批次的待处理顺序，不另开请求或影响原图保存。
    for (const batch of imageJobs(db).batches) {
      if (batch.sort === sourceSort && priorityIds.size) batch.works.sort((a, b) => Number(priorityIds.has(Number(b.id))) - Number(priorityIds.has(Number(a.id))));
    }
    const result = await waitForAitagFirstImageUpdates(db, {
      ids,
      metadataIds,
      sort: sourceSort,
      timeoutMs,
      intervalMs,
    });
    return json({
      ...result,
      status: await getAitagCacheStatus(db, sort, timeRange, normalizeAitagAiTypeFilter(url.searchParams.get('aiType'))),
      source: 'cache',
    }, 200, { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/aitag/cache/search' && method === 'GET') {
    try { await ensureAitagCacheSchema(db); } catch (e) { await initDB(); }
    const sort = normalizeAitagSort(url.searchParams.get('sort'));
    const timeRange = normalizeAitagTimeRange(url.searchParams.get('time_range'), sort);
    const sourceSort = getAitagSourceSort(sort, timeRange);
    const page = clampInt(url.searchParams.get('page'), 1, 1, 100000);
    const pageSize = clampInt(url.searchParams.get('page_size'), AITAG_MAX_PAGE_SIZE, 1, AITAG_MAX_PAGE_SIZE);
    const aiType = normalizeAitagAiTypeFilter(url.searchParams.get('aiType'));
    const cacheFilter = normalizeAitagCacheFilter(url.searchParams.get('cacheFilter'));
    const ids = (url.searchParams.get('ids') || '')
      .split(',')
      .map(value => Number(value.trim()))
      .filter(id => Number.isSafeInteger(id) && id > 0)
      .slice(0, AITAG_MAX_PAGE_SIZE);
    if (ids.length > 0) {
      // 按作品编号精确查：详情面板轮询只关心这几条，不必再走关键词的全表匹配。
      const items = await getCachedAitagWorksByIds(db, ids, sourceSort);
      return json({
        page: 1,
        page_size: ids.length,
        total: items.length,
        items,
        status: await getAitagCacheStatus(db, sort, timeRange, normalizeAitagAiTypeFilter(url.searchParams.get('statusAiType') || url.searchParams.get('aiType'))),
        source: 'cache',
      });
    }
    const searchResult = await searchAitagCache(db, {
      page,
      pageSize,
      sort: sourceSort,
      aiType,
      cacheFilter,
      userId: ctx.currentUser.id,
      q: url.searchParams.get('q') || '',
      prompt: url.searchParams.get('prompt') || '',
      author: url.searchParams.get('author') || '',
    });
    return json({
      ...searchResult,
      status: await getAitagCacheStatus(db, sort, timeRange, normalizeAitagAiTypeFilter(url.searchParams.get('statusAiType') || url.searchParams.get('aiType'))),
      source: 'cache',
    });
  }

  if (path === '/api/aitag/favorites' && method === 'GET') {
    const isMissingAitagTable = (cause: unknown) => /no such table: aitag_(works|work_details)\b/i.test(String(cause));
    const ifNoneMatch = request.headers.get('If-None-Match');
    if (ifNoneMatch) {
      const meta = await db.prepare(`SELECT
          COUNT(*) AS row_count,
          COALESCE(MIN(w.id), 0) AS min_id,
          COALESCE(MAX(w.id), 0) AS max_id,
          COALESCE(MAX(COALESCE(w.favorite_at, 0)), 0) AS max_fav,
          COALESCE(MAX(COALESCE(w.updated_at, 0)), 0) AS max_upd,
          COALESCE(MAX(COALESCE(w.first_image_cached_at, 0)), 0) AS max_fi,
          COALESCE((SELECT MAX(updated_at) FROM aitag_work_details), 0) AS max_det
        FROM aitag_works w
        WHERE w.is_favorite = 1`).first<any>().catch((cause: unknown) => {
          if (isMissingAitagTable(cause)) return { row_count: 0, min_id: 0, max_id: 0, max_fav: 0, max_upd: 0, max_fi: 0, max_det: 0 };
          throw cause;
        });
      if (meta) {
        const metaEtag = buildAitagFavoritesEtag(
          Number(meta.row_count || 0),
          Number(meta.min_id || 0),
          Number(meta.max_id || 0),
          Number(meta.max_fav || 0),
          Number(meta.max_upd || 0),
          Number(meta.max_fi || 0),
          Number(meta.max_det || 0),
        );
        if (matchesIfNoneMatch(ifNoneMatch, metaEtag)) {
          return new Response(null, { status: 304, headers: { ETag: metaEtag, 'Cache-Control': 'no-store' } });
        }
      }
    }
    const rows = await db.prepare(`SELECT w.*, d.detail_json,
        COALESCE((SELECT MAX(updated_at) FROM aitag_work_details), 0) AS max_detail_updated_at
      FROM aitag_works w
      LEFT JOIN aitag_work_details d ON d.work_id = w.id
      WHERE w.is_favorite = 1 ORDER BY w.favorite_at DESC`).all<any>().catch((cause: unknown) => {
        // 尚未使用 AITag 的旧库没有缓存表，读取收藏不应触发建表检查。
        if (isMissingAitagTable(cause)) return { results: [] };
        throw cause;
      });
    const seen = new Set<number>();
    const details: any[] = [];
    let minId = Infinity;
    let maxId = -Infinity;
    let maxFav = 0;
    let maxUpd = 0;
    let maxFi = 0;
    let maxDet = 0;
    for (const row of rows.results) {
      const numericId = Number(row.id);
      if (Number.isFinite(numericId)) {
        if (numericId < minId) minId = numericId;
        if (numericId > maxId) maxId = numericId;
      }
      const favAt = Number(row.favorite_at || 0);
      if (favAt > maxFav) maxFav = favAt;
      const updAt = Number(row.updated_at || 0);
      if (updAt > maxUpd) maxUpd = updAt;
      const fiAt = Number(row.first_image_cached_at || 0);
      if (fiAt > maxFi) maxFi = fiAt;
      const detAt = Number(row.max_detail_updated_at || 0);
      if (detAt > maxDet) maxDet = detAt;
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      // 仅对去重后的作品解析一次 detail_json，避免在 mapAitagWorkRow 内外重复解析大 JSON。
      let detail: any = null;
      if (row.detail_json) {
        try { detail = JSON.parse(row.detail_json); } catch { /* 使用已缓存首图。 */ }
      }
      const work = mapAitagWorkRowWithDetail(row, detail);
      if (detail?._detailR2Key) {
        const hydrated = await hydrateAitagDetailFromR2(env, detail);
        if (hydrated) detail = hydrated;
      }
      const images = getAitagDetailImages(detail);
      const first = work.firstImage || work.first_image;
      details.push({ work, images: images.length ? images : first ? [first] : [] });
    }
    const rowCount = rows.results.length;
    const etag = buildAitagFavoritesEtag(
      rowCount,
      rowCount && Number.isFinite(minId) ? minId : 0,
      rowCount && Number.isFinite(maxId) ? maxId : 0,
      maxFav,
      maxUpd,
      maxFi,
      rowCount ? maxDet : 0,
    );
    return json(details, 200, { 'Cache-Control': 'no-store', ETag: etag });
  }

  const favoriteMatch = path.match(/^\/api\/aitag\/work\/(\d+)\/favorite$/);
  if (favoriteMatch && method === 'POST') {
    try { await ensureAitagCacheSchema(db); } catch (e) { await initDB(); }
    const workId = Number(favoriteMatch[1]);
    const body = await request.json().catch(() => ({})) as any;
    const sort = normalizeAitagSort(body.sort || url.searchParams.get('sort'));
    const timeRange = normalizeAitagTimeRange(body.timeRange || body.time_range || url.searchParams.get('time_range'), sort);
    const sourceSort = getAitagSourceSort(sort, timeRange);
    const isFavorite = Boolean(body.favorite);
    const now = Date.now();

    await db.prepare(`
      UPDATE aitag_works
      SET is_favorite = ?, favorite_at = ?, updated_at = ?
      WHERE id = ?
    `).bind(isFavorite ? 1 : 0, isFavorite ? now : null, now, workId).run();

    let item = (await getCachedAitagWorksByIds(db, [workId], sourceSort))[0];
    if (!item) {
      const row = await db.prepare('SELECT * FROM aitag_works WHERE id = ? LIMIT 1').bind(workId).first<any>();
      if (row) item = mapAitagWorkRow(row);
    }
    if (!item) return error('Aitag work not found in local cache', 404);


    return json({ item, isFavorite });
  }

  if (path === '/api/aitag/cache/index' && method === 'POST') {
    try { await ensureAitagCacheSchema(db); } catch (e) { await initDB(); }
    const body = await request.json().catch(() => ({})) as any;
    const sort = normalizeAitagSort(body.sort || url.searchParams.get('sort'));
    const timeRange = String(body.timeRange || body.time_range || 'all').slice(0, 32);
    const aiType = normalizeAitagAiTypeFilter(body.aiType || body.ai_type || url.searchParams.get('aiType'));
    const targetPages = Math.max(1, Math.min(10000, Number.parseInt(String(body.targetPages || body.target_pages || AITAG_CACHE_DEFAULT_TARGET_PAGES), 10) || AITAG_CACHE_DEFAULT_TARGET_PAGES));
    await upsertAitagIndexState(db, {
      sort,
      timeRange,
      aiType,
      targetPages,
      status: 'running',
      paused: false,
    });
    const status = await runAitagIndexBatch(env, db, { sort, timeRange, aiType, maxPages: AITAG_CACHE_BATCH_PAGES });
    return json(status);
  }

  if (path === '/api/aitag/cache/pause' && method === 'POST') {
    try { await ensureAitagCacheSchema(db); } catch (e) { await initDB(); }
    const body = await request.json().catch(() => ({})) as any;
    const sort = normalizeAitagSort(body.sort || url.searchParams.get('sort'));
    const timeRange = String(body.timeRange || body.time_range || 'all').slice(0, 32);
    const aiType = normalizeAitagAiTypeFilter(body.aiType || body.ai_type || url.searchParams.get('aiType'));
    const key = getAitagStateKey(sort, timeRange, aiType);
    await db.prepare(`
      INSERT INTO aitag_index_state (key, source_sort, time_range, status, paused, target_pages, page_size, updated_at)
      VALUES (?, ?, ?, ?, 1, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET status = excluded.status, paused = 1, updated_at = excluded.updated_at
    `).bind(key, sort, timeRange, 'paused', AITAG_CACHE_DEFAULT_TARGET_PAGES, AITAG_MAX_PAGE_SIZE, Date.now()).run();
    return json(await getAitagCacheStatus(db, sort, timeRange, aiType, { fresh: true }));
  }

  if (path === '/api/aitag/cache/resume' && method === 'POST') {
    try { await ensureAitagCacheSchema(db); } catch (e) { await initDB(); }
    const body = await request.json().catch(() => ({})) as any;
    const sort = normalizeAitagSort(body.sort || url.searchParams.get('sort'));
    const timeRange = String(body.timeRange || body.time_range || 'all').slice(0, 32);
    const aiType = normalizeAitagAiTypeFilter(body.aiType || body.ai_type || url.searchParams.get('aiType'));
    const existing = await getAitagIndexState(db, sort, timeRange, aiType);
    await upsertAitagIndexState(db, {
      sort,
      timeRange,
      aiType,
      targetPages: Number(body.targetPages || body.target_pages || existing?.target_pages || AITAG_CACHE_DEFAULT_TARGET_PAGES),
      status: 'running',
      paused: false,
    });
    return json(await runAitagIndexBatch(env, db, { sort, timeRange, aiType, maxPages: AITAG_CACHE_BATCH_PAGES }));
  }

  if (path === '/api/aitag/search' && method === 'GET') {
    try {
      try { await ensureAitagCacheSchema(db); } catch (e) { await initDB(); }
      const sort = normalizeAitagSort(url.searchParams.get('sort'));
      const timeRange = normalizeAitagTimeRange(url.searchParams.get('time_range'), sort);
      const sourceSort = getAitagSourceSort(sort, timeRange);
      const aiType = normalizeAitagAiTypeFilter(url.searchParams.get('aiType'));
      const page = clampInt(url.searchParams.get('page'), 1, 1, 10000);
      const pageSize = clampInt(url.searchParams.get('page_size'), AITAG_MIN_PAGE_SIZE, AITAG_MIN_PAGE_SIZE, AITAG_MAX_PAGE_SIZE);
      const sourceUrl = new URL(url.toString());
      const authorFilter = parseAitagAuthorParam(sourceUrl.searchParams.get('author'));
      const rawQ = (sourceUrl.searchParams.get('q') || '').trim();
      const authorTerm = formatAuthorTermForRemoteQuery(authorFilter);
      const combinedQ = [rawQ, authorTerm].filter(Boolean).join(' ').trim();
      const mergedQuery = mergeAitagQueryWithAiType(combinedQ, aiType);
      if (mergedQuery) sourceUrl.searchParams.set('q', mergedQuery);
      else sourceUrl.searchParams.delete('q');
      const data = await fetchAitagJson(buildAitagSearchUrl(sourceUrl), env);
      const normalized = await cacheAitagWorks(db, data, {
        sort,
        page,
        pageSize,
        timeRange,
      });
      const cachedItems = await getCachedAitagWorksByIds(db, normalized.items.map((item: any) => Number(item.id)), sourceSort);
      const resolvedItems = cachedItems.length === normalized.items.length ? cachedItems : normalized.items;
      const filteredItems = authorFilter.raw
        ? resolvedItems.filter((item: any) => matchesAitagAuthor(item, authorFilter))
        : resolvedItems;
      const responsePayload = {
        ...normalized,
        items: filteredItems,
        rawItemCount: normalized.items.length,
      };
      const firstImageSource = authorFilter.raw
        ? normalized.items.filter((item: any) => matchesAitagAuthor(item, authorFilter))
        : normalized.items;
      const firstImageTask = cacheAitagFirstImagesForWorks(env, db, firstImageSource, sourceSort)
        .catch(e => console.error('Aitag first image cache task failed', e));
      if (workerCtx?.waitUntil) workerCtx?.waitUntil(firstImageTask);
      return json({
        ...responsePayload,
        status: await getAitagCacheStatus(db, sort, timeRange, aiType),
        source: 'remote',
      }, 200, { 'Cache-Control': 'no-store' });
    } catch (e: any) {
      throw e;
    }
  }

  if (path.startsWith('/api/aitag/work/') && method === 'GET') {
    const target = buildAitagWorkUrl(path);
    if (!target) return error('Invalid aitag work id', 400);
    const workId = Number(path.split('/').pop());
    const metadataOnly = url.searchParams.get('metadata_only') === '1' || url.searchParams.get('metadata_only') === 'true';

    if (metadataOnly) {
      try {
        let cached: any = null;
        try {
          cached = await getCachedAitagDetail(env, db, workId);
        } catch (cause: unknown) {
          // 尚未使用 AITag 的旧库没有缓存表时直接视为本地未命中，只读路径不建表也不写库。
          if (!/no such table: aitag_work_details\b/i.test(String(cause))) throw cause;
        }
        if (cached) {
          return json({ found: true, source: 'cache', detail: cached }, 200, { 'Cache-Control': 'no-store' });
        }

        const fetched = await fetchAitagWorkMetadataOnly(target, env);
        if (!fetched.found || !fetched.detail) {
          return json({ found: false, source: 'remote', detail: null }, 200, { 'Cache-Control': 'no-store' });
        }
        const workMeta = fetched.detail?.work || fetched.detail;
        const images = sortAitagImages(getAitagDetailImages(fetched.detail))
          .map((image: any, index: number) => normalizeAitagImage(image, workMeta, index));
        if (images.length === 0) {
          return json({ found: false, source: 'remote', detail: null }, 200, { 'Cache-Control': 'no-store' });
        }
        return json({
          found: true,
          source: 'remote',
          detail: {
            ...fetched.detail,
            work: fetched.detail?.work || { id: workId },
            images,
          },
        }, 200, { 'Cache-Control': 'no-store' });
      } catch (e: any) {
        return error(e?.message || 'Failed to fetch aitag metadata', 502);
      }
    }

    try {
      try { await ensureAitagCacheSchema(db); } catch (e) { await initDB(); }
      const cached = await getCachedAitagDetail(env, db, workId);
      if (cached) {
        const cacheInfo = getAitagDetailCacheInfo(cached);
        if (!cacheInfo.hasFullyCachedImages) {
          const upgradeTask = cacheAitagDetail(env, db, cached);
          if (workerCtx?.waitUntil) workerCtx?.waitUntil(upgradeTask);
          else upgradeTask.catch(console.error);
        }
        return json(cached, 200, { 'Cache-Control': 'no-store' });
      }

      const detail = await fetchAitagJson(target, env);
      const cachedDetail = await cacheAitagDetailFirstImageOnly(env, db, detail);
      const backgroundCacheTask = cacheAitagDetail(env, db, cachedDetail);
      if (workerCtx?.waitUntil) workerCtx?.waitUntil(backgroundCacheTask);
      else backgroundCacheTask.catch(console.error);
      return json(cachedDetail, 200, { 'Cache-Control': 'no-store' });
    } catch (e: any) {
      throw e;
    }
  }

  return null;
}

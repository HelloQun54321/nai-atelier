import { comicBookKeyPrefix } from '../../services/comic/comicBookshelf';
import { error, json, MAX_MANAGED_IMAGE_BYTES, parseStoredJson, type Env, type RouteContext } from './types';

export type ComicCustomAssetKind = 'bubble' | 'frame' | 'image';

export interface ComicCustomAssetPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ComicCustomAssetRecord {
  id: string;
  kind: ComicCustomAssetKind;
  name: string;
  url: string;
  r2Key: string;
  mimeType: string;
  width?: number;
  height?: number;
  sizeBytes: number;
  textPadding?: ComicCustomAssetPadding;
  /** 可选：英文生图特征词（供 V5 生图编译器识别） */
  aiPromptTags?: string;
  /** 可选：给分镜 AI 看的中文/英文用途说明 */
  aiDescription?: string;
  /** 可选：检索与分类标签 */
  tags?: string[];
  /** 可选：前向兼容的扩展元数据 */
  meta?: Record<string, unknown>;
  createdAt: number;
  updatedAt?: number;
}

/** 别名：方便跨模块按 ComicAssetRecord 引用 */
export type ComicAssetRecord = ComicCustomAssetRecord;

export interface ComicAssetOrphanQueueItem {
  r2Key: string;
  url: string;
  queuedAt: number;
}

export const COMIC_ASSET_MAX_COUNT = 300;
const SAFE_ASSET_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

export const comicAssetsSettingsKey = (userId: string) => `comic_assets_v1:${userId}`;
export const comicAssetsOrphanQueueKey = (userId: string) => `comic_assets_orphan_queue_v1:${userId}`;

const MAX_AI_TEXT_LENGTH = 400;
const MAX_ASSET_TAGS = 20;
const MAX_ASSET_TAG_LENGTH = 40;
const MAX_ASSET_META_CHARS = 8000;

/** 清理 AI 文本字段（aiPromptTags / aiDescription），超长截断，空值返回 undefined。 */
export const sanitizeAssetAiText = (raw: unknown, maxLen = MAX_AI_TEXT_LENGTH): string | undefined => {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
  return cleaned || undefined;
};

/** 清理素材标签数组（支持 JSON 数组或逗号/换行分隔字符串），去重且限制数量与长度。 */
export const sanitizeAssetTags = (raw: unknown): string[] | undefined => {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        list = Array.isArray(parsed) ? parsed : trimmed.split(/[,，\n]+/);
      } catch {
        list = trimmed.split(/[,，\n]+/);
      }
    } else {
      list = trimmed.split(/[,，\n]+/);
    }
  } else {
    return undefined;
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string' && typeof item !== 'number') continue;
    const tag = String(item).replace(/\s+/g, ' ').trim().slice(0, MAX_ASSET_TAG_LENGTH);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= MAX_ASSET_TAGS) break;
  }
  return out.length > 0 ? out : undefined;
};

/** 清理扩展元数据对象（仅接受普通对象且限制序列化体积）。 */
export const sanitizeAssetMeta = (raw: unknown): Record<string, unknown> | undefined => {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return undefined;
  try {
    const serialized = JSON.stringify(obj);
    if (!serialized || serialized.length > MAX_ASSET_META_CHARS) return undefined;
    return JSON.parse(serialized) as Record<string, unknown>;
  } catch {
    return undefined;
  }
};

const clampPaddingValue = (value: unknown, fallback = 0.14): number => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(0.02, Math.min(0.42, n)) * 1000) / 1000;
};

export const normalizeAssetPadding = (raw: unknown): ComicCustomAssetPadding | undefined => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  return {
    top: clampPaddingValue(obj.top),
    right: clampPaddingValue(obj.right),
    bottom: clampPaddingValue(obj.bottom),
    left: clampPaddingValue(obj.left),
  };
};

const stripDangerousSvgContent = (svgSource: string): string => {
  let cleaned = svgSource
    .replace(/^\uFEFF/, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*\/>/gi, '')
    .replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<foreignObject\b[^>]*\/>/gi, '')
    .replace(/<(iframe|object|embed|applet)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|applet)\b[^>]*\/>/gi, '');

  // 移除所有 on* 事件属性与危险 URI（javascript: / vbscript: / data:text/html）
  cleaned = cleaned
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(href|xlink:href|src)\s*=\s*(["'])\s*(?:javascript:|vbscript:|data:text\/html)[\s\S]*?\2/gi, '$1=$2#$2');

  return cleaned.trim();
};

export const detectAndSanitizeComicAsset = (
  bytes: Uint8Array,
  filename = '',
  contentTypeHeader = '',
): { bytes: Uint8Array; mimeType: string; ext: string } => {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) {
    throw Object.assign(new Error('图片内容为空或格式无效'), { status: 400 });
  }
  if (bytes.byteLength > MAX_MANAGED_IMAGE_BYTES) {
    throw Object.assign(
      new Error(`图片体积超过 ${Math.round(MAX_MANAGED_IMAGE_BYTES / 1024 / 1024)} MB 上限`),
      { status: 413 },
    );
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A（完整保留 Alpha 透明通道）
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return { bytes, mimeType: 'image/png', ext: 'png' };
  }

  // WebP: RIFF....WEBP（支持无损与透明通道）
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { bytes, mimeType: 'image/webp', ext: 'webp' };
  }

  // GIF: GIF87a / GIF89a（保留透明底与动图）
  if (
    bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38
    && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61
  ) {
    return { bytes, mimeType: 'image/gif', ext: 'gif' };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { bytes, mimeType: 'image/jpeg', ext: 'jpg' };
  }

  // SVG: 文本包含 <svg 根标签（同时兼容带 <?xml 头的导出文件）
  const looksLikeSvg = /\.svg$/i.test(filename)
    || contentTypeHeader.toLowerCase().includes('svg')
    || bytes[0] === 0x3c;
  if (looksLikeSvg) {
    const rawText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const trimmed = rawText.replace(/^\uFEFF/, '').trimStart();
    if (/^(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(trimmed)) {
      const sanitized = stripDangerousSvgContent(rawText);
      if (!/<svg[\s>][\s\S]*<\/svg>/i.test(sanitized) && !/<svg[^>]*\/>/i.test(sanitized)) {
        throw Object.assign(new Error('SVG 文件结构不完整'), { status: 400 });
      }
      return {
        bytes: new TextEncoder().encode(sanitized),
        mimeType: 'image/svg+xml',
        ext: 'svg',
      };
    }
  }

  throw Object.assign(new Error('仅支持 PNG / WebP / GIF / JPG / SVG 图片'), { status: 400 });
};

const readStoredAssets = async (context: RouteContext): Promise<ComicCustomAssetRecord[]> => {
  const key = comicAssetsSettingsKey(context.currentUser.id);
  const row = await context.db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
  const parsed = parseStoredJson(row?.value, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((item): item is ComicCustomAssetRecord => (
    Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.url === 'string')
  ));
};

const writeStoredAssets = async (context: RouteContext, assets: ComicCustomAssetRecord[]): Promise<void> => {
  const key = comicAssetsSettingsKey(context.currentUser.id);
  await context.db
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(key, JSON.stringify(assets))
    .run();
};

const decodeHeaderText = (raw: string | null, fallback = ''): string => {
  if (!raw) return fallback;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
};

const parseOptionalDimension = (raw: string | null): number | undefined => {
  if (!raw) return undefined;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n > 0 && n <= 16384 ? n : undefined;
};

/** 清理素材名称：去掉扩展名、空白折叠、限制 48 字。 */
const sanitizeAssetName = (rawName: string, fallback: string): string => {
  const clean = rawName
    .replace(/\.(png|webp|gif|jpe?g|svg)$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  return clean || fallback;
};

/**
 * 检查素材 URL 是否仍被用户已保存的漫画书架页面引用。
 * 若仍在被引用，删除素材库目录项时保留 R2 实体，避免旧作品打不开图片。
 */
const isAssetReferencedByComicBooks = async (context: RouteContext, assetUrl: string): Promise<boolean> => {
  const prefix = comicBookKeyPrefix(context.currentUser.id);
  const rows = await context.db
    .prepare('SELECT value FROM settings WHERE key >= ? AND key < ?')
    .bind(prefix, `${prefix}\uffff`)
    .all<{ value: string }>();
  for (const row of rows.results || []) {
    if (typeof row.value === 'string' && row.value.includes(assetUrl)) {
      return true;
    }
  }
  return false;
};

const readOrphanQueue = async (
  db: NonNullable<Env['DB']>,
  userId: string,
): Promise<ComicAssetOrphanQueueItem[]> => {
  const key = comicAssetsOrphanQueueKey(userId);
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
  const parsed = parseStoredJson(row?.value, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((item): item is ComicAssetOrphanQueueItem => (
    Boolean(item && typeof item === 'object' && typeof item.r2Key === 'string' && typeof item.url === 'string')
  ));
};

const writeOrphanQueue = async (
  db: NonNullable<Env['DB']>,
  userId: string,
  items: ComicAssetOrphanQueueItem[],
): Promise<void> => {
  const key = comicAssetsOrphanQueueKey(userId);
  if (items.length === 0) {
    await db.prepare('DELETE FROM settings WHERE key = ?').bind(key).run();
    return;
  }
  await db
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(key, JSON.stringify(items))
    .run();
};

const enqueueOrphanComicAsset = async (
  db: NonNullable<Env['DB']>,
  userId: string,
  entry: { r2Key: string; url: string },
): Promise<void> => {
  const queue = await readOrphanQueue(db, userId);
  if (queue.some(item => item.r2Key === entry.r2Key)) return;
  queue.push({ r2Key: entry.r2Key, url: entry.url, queuedAt: Date.now() });
  await writeOrphanQueue(db, userId, queue);
};

/**
 * 安全回收已从素材库删除且不再被任何漫画作品引用的 R2 孤儿文件。
 * 队列为空时立即返回（零额外扫描开销），删除 R2 失败的条目保留在队列内等待下次重试。
 */
export async function sweepOrphanComicAssets(
  env: Env,
  userId: string,
): Promise<{ deletedCount: number; remainingCount: number }> {
  if (!env.DB || !env.BUCKET || !userId) {
    return { deletedCount: 0, remainingCount: 0 };
  }
  const queue = await readOrphanQueue(env.DB, userId);
  if (queue.length === 0) {
    return { deletedCount: 0, remainingCount: 0 };
  }

  const prefix = comicBookKeyPrefix(userId);
  const bookRows = await env.DB
    .prepare('SELECT value FROM settings WHERE key >= ? AND key < ?')
    .bind(prefix, `${prefix}\uffff`)
    .all<{ value: string }>();
  const bookValues = (bookRows.results || [])
    .map(row => (typeof row.value === 'string' ? row.value : ''))
    .filter(Boolean);

  // 同时核对当前素材库列表，避免极端并发下误删仍登记的条目
  const assetsRow = await env.DB
    .prepare('SELECT value FROM settings WHERE key = ?')
    .bind(comicAssetsSettingsKey(userId))
    .first<{ value: string }>();
  const activeAssetsJson = typeof assetsRow?.value === 'string' ? assetsRow.value : '';

  const remaining: ComicAssetOrphanQueueItem[] = [];
  let deletedCount = 0;

  for (const item of queue) {
    const stillReferencedInBooks = bookValues.some(val => val.includes(item.url));
    const stillInAssetList = activeAssetsJson.includes(item.url);
    if (stillReferencedInBooks || stillInAssetList) {
      remaining.push(item);
      continue;
    }
    try {
      await env.BUCKET.delete(item.r2Key);
      deletedCount += 1;
    } catch {
      remaining.push(item);
    }
  }

  if (remaining.length !== queue.length) {
    await writeOrphanQueue(env.DB, userId, remaining);
  }
  return { deletedCount, remainingCount: remaining.length };
}

/**
 * 漫画自定义素材库（自定义气泡底图、透明底贴纸/网点/叠加图片）D1 + R2 路由。
 */
export async function handleComicAssetRoute(context: RouteContext): Promise<Response | null> {
  const { path, method, request, url, env, currentUser } = context;
  const isCollection = path === '/api/comic-assets';
  const isGc = path === '/api/comic-assets/gc';
  const itemMatch = path.match(/^\/api\/comic-assets\/([^/]+)$/);
  if (!isCollection && !isGc && !itemMatch) return null;
  if (currentUser.role === 'guest') return error('访客无法管理漫画素材库', 403);

  if (isGc) {
    if (method !== 'POST') return error('Method not allowed', 405);
    const result = await sweepOrphanComicAssets(env, currentUser.id);
    return json({ ok: true, ...result });
  }

  if (isCollection) {
    if (method === 'GET') {
      const kindFilter = url.searchParams.get('kind');
      const assets = await readStoredAssets(context);
      const filtered = kindFilter === 'bubble' || kindFilter === 'frame' || kindFilter === 'image'
        ? assets.filter(item => item.kind === kindFilter)
        : assets;
      return json({ assets: filtered });
    }

    if (method === 'POST') {
      if (!env.BUCKET) return error('R2 存储尚未配置', 503);

      const rawKind = request.headers.get('X-Asset-Kind') || 'image';
      if (rawKind !== 'bubble' && rawKind !== 'frame' && rawKind !== 'image') {
        return error('素材分类必须是 bubble、frame 或 image', 400);
      }
      const kind: ComicCustomAssetKind = rawKind;

      const filename = decodeHeaderText(request.headers.get('X-Asset-Filename'), 'asset.png');
      const customName = decodeHeaderText(request.headers.get('X-Asset-Name'), '');
      const width = parseOptionalDimension(request.headers.get('X-Asset-Width'));
      const height = parseOptionalDimension(request.headers.get('X-Asset-Height'));
      const aiPromptTags = sanitizeAssetAiText(decodeHeaderText(request.headers.get('X-Asset-Ai-Prompt-Tags'), ''));
      const aiDescription = sanitizeAssetAiText(decodeHeaderText(request.headers.get('X-Asset-Ai-Description'), ''));
      const tags = sanitizeAssetTags(decodeHeaderText(request.headers.get('X-Asset-Tags'), ''));
      const meta = sanitizeAssetMeta(decodeHeaderText(request.headers.get('X-Asset-Meta'), ''));

      const rawBuffer = new Uint8Array(await request.arrayBuffer());
      let verified: { bytes: Uint8Array; mimeType: string; ext: string };
      try {
        verified = detectAndSanitizeComicAsset(
          rawBuffer,
          filename,
          request.headers.get('Content-Type') || '',
        );
      } catch (cause) {
        const msg = cause instanceof Error ? cause.message : '无效的图片文件';
        const status = (cause as { status?: number })?.status || 400;
        return error(msg, status);
      }

      const existing = await readStoredAssets(context);
      if (existing.length >= COMIC_ASSET_MAX_COUNT) {
        return error(`自定义素材库已达 ${COMIC_ASSET_MAX_COUNT} 条上限，请先清理闲置素材`, 400);
      }

      const id = `ca_${Date.now().toString(36)}_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
      const r2Key = `comic-assets/${currentUser.id}/${id}.${verified.ext}`;
      const assetUrl = `/api/assets/${r2Key}`;
      const name = sanitizeAssetName(
        customName || filename,
        kind === 'bubble' ? '自定义气泡' : kind === 'frame' ? '自定义漫画框' : '自定义图片',
      );
      const now = Date.now();

      await env.BUCKET.put(r2Key, verified.bytes.buffer as ArrayBuffer, {
        httpMetadata: { contentType: verified.mimeType },
      });

      const record: ComicCustomAssetRecord = {
        id,
        kind,
        name,
        url: assetUrl,
        r2Key,
        mimeType: verified.mimeType,
        ...(width ? { width } : {}),
        ...(height ? { height } : {}),
        sizeBytes: verified.bytes.byteLength,
        ...(aiPromptTags ? { aiPromptTags } : {}),
        ...(aiDescription ? { aiDescription } : {}),
        ...(tags ? { tags } : {}),
        ...(meta ? { meta } : {}),
        createdAt: now,
        updatedAt: now,
      };
      const next = [record, ...existing];
      await writeStoredAssets(context, next);
      return json({ asset: record, assets: next });
    }

    return error('Method not allowed', 405);
  }

  const assetId = decodeURIComponent(itemMatch![1]);
  if (!SAFE_ASSET_ID_RE.test(assetId)) {
    return error('素材 ID 无效', 400);
  }

  if (method === 'PATCH') {
    const rawBody = await request.text();
    let payload: {
      name?: unknown;
      textPadding?: unknown;
      aiPromptTags?: unknown;
      aiDescription?: unknown;
      tags?: unknown;
      meta?: unknown;
    };
    try {
      payload = JSON.parse(rawBody || '{}');
    } catch {
      return error('请求体必须是有效的 JSON', 400);
    }

    const existing = await readStoredAssets(context);
    const target = existing.find(item => item.id === assetId);
    if (!target) return error('未找到对应的素材', 404);

    let nextName = target.name;
    if (payload.name !== undefined) {
      const cleaned = String(payload.name || '').replace(/\s+/g, ' ').trim().slice(0, 48);
      if (!cleaned) return error('素材名称不能为空', 400);
      nextName = cleaned;
    }

    const updatedRecord: ComicCustomAssetRecord = {
      ...target,
      name: nextName,
      updatedAt: Date.now(),
    };

    if (payload.textPadding !== undefined) {
      const nextPadding = normalizeAssetPadding(payload.textPadding);
      if (nextPadding) updatedRecord.textPadding = nextPadding;
      else delete updatedRecord.textPadding;
    }
    if (payload.aiPromptTags !== undefined) {
      const nextPromptTags = sanitizeAssetAiText(payload.aiPromptTags);
      if (nextPromptTags) updatedRecord.aiPromptTags = nextPromptTags;
      else delete updatedRecord.aiPromptTags;
    }
    if (payload.aiDescription !== undefined) {
      const nextDescription = sanitizeAssetAiText(payload.aiDescription);
      if (nextDescription) updatedRecord.aiDescription = nextDescription;
      else delete updatedRecord.aiDescription;
    }
    if (payload.tags !== undefined) {
      const nextTags = sanitizeAssetTags(payload.tags);
      if (nextTags) updatedRecord.tags = nextTags;
      else delete updatedRecord.tags;
    }
    if (payload.meta !== undefined) {
      const nextMeta = sanitizeAssetMeta(payload.meta);
      if (nextMeta) updatedRecord.meta = nextMeta;
      else delete updatedRecord.meta;
    }

    const nextList = existing.map(item => (item.id === assetId ? updatedRecord : item));
    await writeStoredAssets(context, nextList);
    return json({ asset: updatedRecord, assets: nextList });
  }

  if (method === 'DELETE') {
    const existing = await readStoredAssets(context);
    const target = existing.find(item => item.id === assetId);
    if (!target) return error('未找到对应的素材', 404);

    const nextList = existing.filter(item => item.id !== assetId);
    await writeStoredAssets(context, nextList);

    let keptReferencedFile = false;
    if (env.BUCKET && target.r2Key) {
      const referenced = await isAssetReferencedByComicBooks(context, target.url);
      if (referenced) {
        keptReferencedFile = true;
        await enqueueOrphanComicAsset(context.db, currentUser.id, {
          r2Key: target.r2Key,
          url: target.url,
        }).catch(() => {});
      } else {
        await env.BUCKET.delete(target.r2Key).catch(() => {});
      }
    }

    // 顺带尝试清理此前已不再被引用的孤儿队列（失败不影响删除响应）
    await sweepOrphanComicAssets(env, currentUser.id).catch(() => {});

    return json({ deleted: assetId, keptReferencedFile, assets: nextList });
  }

  return error('Method not allowed', 405);
}

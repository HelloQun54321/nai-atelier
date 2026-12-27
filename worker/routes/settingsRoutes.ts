import { IMPORTED_IMAGE_MAX_BYTES } from '../../services/imageLimits.mjs';
import { ensureHistoryRecycleSchema } from './historyRecycleSchema';
import { readPromptPurposes } from '../../services/promptPurposes.mjs';
// LAN access, anlas budget, admin endpoints, NAI proxy (generate/upload),
// chains and artists CRUD.
// Moved verbatim from worker/index.ts during the domain split; behavior unchanged.
import { LAN_ACCESS_COOKIE, CODEX_MEDIA_HOSTS } from '../sharedWhitelist.mjs';
import { MEDIA_VARIANTS, validateMediaSource } from '../mediaValidation';
import { normalizeChainTags } from '../../services/chainTags';
import { coverSourceId } from '../../services/chainCover';
import { DEFAULT_IMAGE_TAGGER_MODEL, findImageTaggerModel } from '../../services/imageTaggerModels.mjs';
import { buildAitagImageFetch, getAitagImageCacheKeys, matchesIfNoneMatch } from './aitagRoutes';
import { deletePromptLibraryLinksByChain, deletePromptLibraryLinksByChains, queuePromptLibraryLinkBackfill, recomputePromptLibraryLinksForChain } from './promptLibraryLinkRoutes';
import { ensureLocalHistorySchema } from './historyRoutes';
import { syncArtistChainUsage, syncArtistChainUsageForDeleted } from './artistChainUsage';
import { loadArtistUsageDictionary } from './artistUsageIndex';
import { json, error, parseStoredJson, MAX_MANAGED_IMAGE_BYTES, type D1Database, type Env, type R2ObjectBody, type RouteContext } from './types';

const LAN_SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const lanAccessAttempts = new Map<string, { failures: number; blockedUntil: number }>();
const chainsIndexesEnsured = new WeakSet<object>();

/** 为已存在的 chains 表幂等补齐列表排序索引，同一数据库实例仅执行一次。 */
async function ensureChainsIndexes(db: D1Database) {
  if (chainsIndexesEnsured.has(db)) return;
  await db.batch([
    db.prepare('CREATE INDEX IF NOT EXISTS idx_chains_updated ON chains(updated_at DESC)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_chains_guest_updated ON chains(guest_hidden, updated_at DESC)'),
  ]);
  chainsIndexesEnsured.add(db);
}

export const isLoopbackHostname = (hostname: string) => {
  const normalized = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1';
};

export const encodeBase64Url = (bytes: Uint8Array) => {
  let binary = '';
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '');
};

export const signLanAccessValue = async (value: string, secret: string) => {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return encodeBase64Url(new Uint8Array(signature));
};

const createLanAccessToken = async (secret: string) => {
  const expiresAt = Date.now() + LAN_SESSION_MAX_AGE_SECONDS * 1000;
  const nonce = crypto.randomUUID();
  const value = `${expiresAt}.${nonce}`;
  return `${value}.${await signLanAccessValue(value, secret)}`;
};

export const hasValidLanAccess = async (request: Request, secret: string) => {
  if (!secret) return false;
  const token = parseCookies(request)[LAN_ACCESS_COOKIE];
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expiresAt, nonce, signature] = parts;
  if (!/^\d+$/.test(expiresAt) || Number(expiresAt) <= Date.now() || !nonce || !signature) return false;
  const expected = await signLanAccessValue(`${expiresAt}.${nonce}`, secret);
  if (expected.length !== signature.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index++) difference |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
  return difference === 0;
};

const getLanAttemptKey = (request: Request) =>
  // CF-Connecting-IP 由 Cloudflare 边缘写入、客户端不可伪造，部署在 CF 上时优先采用；
  // X-Nai-Client-IP 在本地形态下由 media gateway 用 socket 地址覆写（同样可信），
  // 但在 CF 形态下客户端可伪造，故排在 CF-Connecting-IP 之后。
  // 不要把任意客户端提供的 X-Forwarded-For 当作限流主键。
  request.headers.get('CF-Connecting-IP') ||
  request.headers.get('X-Nai-Client-IP') ||
  request.headers.get('X-Forwarded-For')?.split(',').at(-1)?.trim() ||
  request.headers.get('User-Agent') ||
  'lan-device';

export const lanAccessRequired = () => json({ error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' }, 401);

// LAN gate routes run BEFORE the DB is available (original dispatch order).
export async function handleLanRoute(request: Request, env: Env, url: URL): Promise<Response | null> {
  const path = url.pathname;
  const method = request.method;
  const isLocalComputer = isLoopbackHostname(url.hostname);

  if (path === '/api/lan/status' && method === 'GET') {
    return json({ required: !isLocalComputer, authorized: isLocalComputer || await hasValidLanAccess(request, env.LAN_ACCESS_SECRET || '') });
  }

  if (path === '/api/lan/unlock' && method === 'POST') {
    if (isLocalComputer) return json({ success: true, authorized: true });
    const configuredPin = String(env.LAN_ACCESS_PIN || '');
    const secret = String(env.LAN_ACCESS_SECRET || '');
    if (!/^\d{4}$/.test(configuredPin) || secret.length < 16) {
      return error('局域网访问密码尚未正确配置，请重新启动电脑端服务', 503);
    }

    const attemptKey = getLanAttemptKey(request);
    const attempt = lanAccessAttempts.get(attemptKey) || { failures: 0, blockedUntil: 0 };
    if (attempt.blockedUntil > Date.now()) {
      return json({ error: '尝试次数过多，请一分钟后再试', code: 'LAN_ACCESS_BLOCKED', retryAfter: Math.ceil((attempt.blockedUntil - Date.now()) / 1000) }, 429);
    }

    const payload = await request.json().catch(() => ({})) as { pin?: string };
    if (!/^\d{4}$/.test(payload.pin || '') || payload.pin !== configuredPin) {
      const failures = attempt.failures + 1;
      const blockedUntil = failures >= 5 ? Date.now() + 60_000 : 0;
      // 失败计数跨锁定周期累计（仅成功解锁时清零）：否则每轮锁定到期后归零，
      // 4 位 PIN 可被约 7200 次/天的持续爆破逐日击穿
      lanAccessAttempts.set(attemptKey, { failures, blockedUntil });
      return json({
        error: blockedUntil ? '连续输错5次，请一分钟后再试' : '密码不正确',
        code: blockedUntil ? 'LAN_ACCESS_BLOCKED' : 'LAN_ACCESS_DENIED',
        attemptsRemaining: blockedUntil ? 0 : 5 - failures,
      }, blockedUntil ? 429 : 401);
    }

    lanAccessAttempts.delete(attemptKey);
    const token = await createLanAccessToken(secret);
    return json({ success: true, authorized: true }, 200, {
      'Set-Cookie': `${LAN_ACCESS_COOKIE}=${token}; Max-Age=${LAN_SESSION_MAX_AGE_SECONDS}; Path=/; HttpOnly; SameSite=Strict`,
    });
  }

  if (path === '/api/lan/lock' && method === 'POST') {
    return json({ success: true }, 200, {
      'Set-Cookie': `${LAN_ACCESS_COOKIE}=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict`,
    });
  }

  return null;
}

const localOwnerCache = new WeakMap<D1Database, { id: string; username: string; role: 'admin' }>();

export function clearLocalOwnerCache(db: D1Database) {
  localOwnerCache.delete(db);
}

export async function getLocalOwner(db: D1Database) {
  const cached = localOwnerCache.get(db);
  if (cached) return cached;
  const savedOwner = await db.prepare("SELECT value FROM settings WHERE key = 'personal_owner_id_v2'")
    .first<{value: string}>();
  let owner = savedOwner?.value
    ? await db.prepare('SELECT id, username, role FROM users WHERE id = ?')
        .bind(savedOwner.value).first<any>()
    : null;

  if (!owner) {
    try {
      owner = await db.prepare(`
        SELECT id, username, role
        FROM users u WHERE role != 'guest'
        ORDER BY
          (SELECT COUNT(*) FROM local_generation_history h WHERE h.user_id = u.id) DESC,
          (SELECT COUNT(*) FROM chains c WHERE c.user_id = u.id) DESC,
          (SELECT COUNT(*) FROM inspirations i WHERE i.user_id = u.id) DESC,
          CASE WHEN role = 'admin' THEN 0 ELSE 1 END,
          created_at ASC
        LIMIT 1
      `).first<any>();
    } catch {
      owner = await db.prepare(`
        SELECT id, username, role
        FROM users WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1
      `).first<any>();
    }
  }
  if (!owner) {
    const id = 'local-owner';
    await db.prepare(`
      INSERT OR IGNORE INTO users (id, username, password, role, created_at)
      VALUES (?, 'local', '', 'admin', ?)
    `).bind(id, Date.now()).run();
    owner = await db.prepare('SELECT id, username, role FROM users WHERE id = ?')
      .bind(id).first<any>();
  }
  if (savedOwner?.value !== owner!.id) {
    await db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('personal_owner_id_v2', ?)")
      .bind(owner!.id).run();
  }
  const resolved = { ...owner!, role: 'admin' as const };
  localOwnerCache.set(db, resolved);
  return resolved;
}

export async function removeLegacyLoggingStorage(db: D1Database) {
  const marker = await db.prepare("SELECT value FROM settings WHERE key = 'personal_logging_removed_v1'")
    .first<{value: string}>();
  if (marker?.value === '1') return;
  await db.prepare('DROP TABLE IF EXISTS access_logs').run();
  await db.prepare('DROP TABLE IF EXISTS daily_stats').run();
  await db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('personal_logging_removed_v1', '1')").run();
}

export async function removeLegacyArtistLibrary(env: Env, db: D1Database) {
  const marker = await db.prepare("SELECT value FROM settings WHERE key = 'artist_catalog_local_v2'")
    .first<{value: string}>();
  if (marker?.value === '1') return;
  // This migration used to erase every artist and its R2 assets.  A missing
  // marker is also possible after restoring an older backup, so it must never
  // be interpreted as permission to destroy user data.
  void env;
  await db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('artist_catalog_local_v2', '1')").run();
}

// Helper: Parse Cookies
export function parseCookies(request: Request) {
  const cookieHeader = request.headers.get('Cookie');
  const cookies: Record<string, string> = {};
  if (cookieHeader) {
    cookieHeader.split(';').forEach(cookie => {
      const [name, value] = cookie.split('=').map(c => c.trim());
      cookies[name] = value;
    });
  }
  return cookies;
}

// Helper: 判断是否为缺失列错误（SQLite/D1 不同版本的报错格式）
function isMissingColumnError(e: any): boolean {
  if (!e || !e.message) return false;
  const msg = e.message;
  // SQLite 可能报 'no column named xxx' 或 'no such column: xxx'
  return msg.includes('no column named') || msg.includes('no such column');
}

export type R2DeleteOutcome = 'deleted' | 'retained' | 'failed';

const parseManagedAssetUrl = (url: string): { key: string; urls: string[]; needsEscapeBypass: boolean } | null => {
    if (!url || !url.startsWith('/api/assets/')) return null;
    let key: string;
    try {
        key = decodeURIComponent(url.slice('/api/assets/'.length));
    } catch {
        key = url.slice('/api/assets/'.length);
    }
    const urls = [...new Set([
        url,
        `/api/assets/${key}`,
        `/api/assets/${encodeURIComponent(key)}`,
        `/api/assets/${key.split('/').map(encodeURIComponent).join('/')}`,
    ])];
    return { key, urls, needsEscapeBypass: key.includes('"') || key.includes('\\') };
};

// Helper: Delete File from R2
export async function deleteR2File(env: Env, url: string, db: D1Database): Promise<R2DeleteOutcome | undefined> {
    if (!env.BUCKET || !url) return;
    await ensureHistoryRecycleSchema(db);
    // Check if it is a local API asset URL
    const parsed = parseManagedAssetUrl(url);
    if (parsed) {
        const { key, urls: assetUrls, needsEscapeBypass } = parsed;
        const bypass = needsEscapeBypass ? 1 : 0;
        // 先提交条目变更，再核对全库引用；收藏与其他风格串可共用同一张封面。
        // 所有 JSON 展开前均加基于 RFC 8259 的子串预过滤（兼容 \/ 与 \uXXXX 转义），无引用行不触发 json_each/json_tree。
        const reference = await db.prepare(`WITH asset_urls AS (SELECT value FROM json_each(?)) SELECT
          EXISTS(SELECT 1 FROM chains WHERE preview_image IN (SELECT value FROM asset_urls)) OR
          EXISTS(SELECT 1 FROM chains c
            WHERE c.params IS NOT NULL
              AND (instr(c.params, '_promptLibrary') > 0 OR instr(c.params, '\\u') > 0)
              AND (? = 1 OR instr(c.params, '\\/') > 0 OR instr(c.params, '\\u') > 0 OR EXISTS(SELECT 1 FROM asset_urls u WHERE instr(c.params, u.value) > 0))
              AND EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(c.params) THEN c.params ELSE '{}' END, '$._promptLibrary.references') r
                WHERE json_extract(CASE WHEN json_valid(r.value) THEN r.value ELSE '{}' END, '$.url') IN (SELECT value FROM asset_urls))) OR
          EXISTS(SELECT 1 FROM inspirations WHERE image_url IN (SELECT value FROM asset_urls)) OR
          EXISTS(SELECT 1 FROM inspirations WHERE image_key = ?) OR
          EXISTS(SELECT 1 FROM local_generation_history WHERE image_key = ?) OR
          EXISTS(SELECT 1 FROM local_generation_recycle_bin WHERE image_key = ?) OR
          EXISTS(SELECT 1 FROM local_generation_recycle_bin b WHERE b.params IS NOT NULL AND trim(b.params) <> '' AND NOT json_valid(b.params)) OR
          EXISTS(SELECT 1 FROM local_generation_recycle_bin b
            WHERE b.params IS NOT NULL
              AND (? = 1 OR instr(b.params, '\\/') > 0 OR instr(b.params, '\\u') > 0 OR EXISTS(SELECT 1 FROM asset_urls u WHERE instr(b.params, u.value) > 0))
              AND EXISTS(SELECT 1 FROM json_tree(CASE WHEN json_valid(b.params) THEN b.params ELSE '{}' END) n
                WHERE n.type = 'text' AND EXISTS(SELECT 1 FROM asset_urls u WHERE n.atom = u.value OR
                  (substr(n.atom,1,length(u.value)) = u.value AND substr(n.atom,length(u.value)+1,1) IN ('?','#'))))) OR
          EXISTS(SELECT 1 FROM artists WHERE image_url IN (SELECT value FROM asset_urls) OR preview_url IN (SELECT value FROM asset_urls)) OR
          EXISTS(SELECT 1 FROM artists a
            WHERE a.benchmarks IS NOT NULL
              AND (? = 1 OR instr(a.benchmarks, '\\/') > 0 OR instr(a.benchmarks, '\\u') > 0 OR EXISTS(SELECT 1 FROM asset_urls u WHERE instr(a.benchmarks, u.value) > 0))
              AND EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(a.benchmarks) THEN a.benchmarks ELSE '[]' END) r
                WHERE r.value IN (SELECT value FROM asset_urls))) OR
          EXISTS(SELECT 1 FROM settings s
            WHERE s.key >= 'artist_sample_v1:' AND s.key < 'artist_sample_v1;'
              AND s.value IS NOT NULL
              AND (? = 1 OR instr(s.value, '\\/') > 0 OR instr(s.value, '\\u') > 0 OR EXISTS(SELECT 1 FROM asset_urls u WHERE instr(s.value, u.value) > 0))
              AND json_extract(CASE WHEN json_valid(s.value) THEN s.value ELSE '{}' END, '$.imageUrl') IN (SELECT value FROM asset_urls)) AS referenced`)
          .bind(JSON.stringify(assetUrls), bypass, key, key, key, bypass, bypass, bypass)
          .first<{ referenced: number }>();
        if (!reference || reference.referenced) return 'retained';
        try {
            await env.BUCKET.delete(key);
            console.log(`Deleted old file: ${key}`);
        } catch (e) {
            console.error(`Failed to delete file ${key}`, e);
            throw e;
        }
        return 'deleted';
    }
}

/** 批量核对并清理无引用的 R2 资产：把 N 次引用核对合并为分块单次查询，保持与单删一致的防误删与损坏 JSON 保护。 */
export async function deleteR2Files(
    env: Env,
    urls: Iterable<string>,
    db: D1Database,
    options?: { tolerateDeleteErrors?: boolean },
): Promise<Map<string, R2DeleteOutcome>> {
    const outcomes = new Map<string, R2DeleteOutcome>();
    if (!env.BUCKET) return outcomes;
    const byKey = new Map<string, { key: string; urls: Set<string>; needsEscapeBypass: boolean }>();
    for (const url of urls) {
        const parsed = parseManagedAssetUrl(url);
        if (!parsed) continue;
        const existing = byKey.get(parsed.key);
        if (existing) {
            for (const variant of parsed.urls) existing.urls.add(variant);
            existing.needsEscapeBypass = existing.needsEscapeBypass || parsed.needsEscapeBypass;
        } else {
            byKey.set(parsed.key, { key: parsed.key, urls: new Set(parsed.urls), needsEscapeBypass: parsed.needsEscapeBypass });
        }
    }
    const entries = [...byKey.values()];
    if (!entries.length) return outcomes;
    if (entries.length === 1) {
        const [only] = entries;
        const firstUrl = [...only.urls][0];
        try {
            const outcome = await deleteR2File(env, firstUrl, db);
            if (outcome) outcomes.set(only.key, outcome);
        } catch (e) {
            if (!options?.tolerateDeleteErrors) throw e;
            outcomes.set(only.key, 'failed');
        }
        return outcomes;
    }

    await ensureHistoryRecycleSchema(db);
    const invalidBin = await db.prepare(
        "SELECT EXISTS(SELECT 1 FROM local_generation_recycle_bin b WHERE b.params IS NOT NULL AND trim(b.params) <> '' AND NOT json_valid(b.params)) AS invalid",
    ).first<{ invalid: number }>();
    if (!invalidBin || invalidBin.invalid) {
        for (const entry of entries) outcomes.set(entry.key, 'retained');
        return outcomes;
    }

    for (let index = 0; index < entries.length; index += 50) {
        const chunk = entries.slice(index, index + 50);
        const pairsJson = JSON.stringify(chunk.flatMap(entry => [...entry.urls].map(url => [entry.key, url])));
        const keysJson = JSON.stringify(chunk.map(entry => entry.key));
        const bypass = chunk.some(entry => entry.needsEscapeBypass) ? 1 : 0;
        const withPairs = `WITH asset_pairs AS MATERIALIZED (
            SELECT json_extract(value, '$[0]') AS key, json_extract(value, '$[1]') AS url FROM json_each(?)
          )`;
        const withKeys = `WITH asset_keys AS MATERIALIZED (
            SELECT value AS key FROM json_each(?)
          )`;
        // Cloudflare D1 限制单条复合 SELECT 的 UNION ALL 分支数，改为零 UNION ALL 的分来源小查询。
        const results = await Promise.all([
            db.prepare(`${withPairs} SELECT DISTINCT p.key FROM chains c JOIN asset_pairs p ON c.preview_image = p.url`)
              .bind(pairsJson).all<{ key: string }>(),
            db.prepare(`${withPairs} SELECT DISTINCT p.key FROM (
                SELECT c.params FROM chains c
                WHERE c.params IS NOT NULL
                  AND (instr(c.params, '_promptLibrary') > 0 OR instr(c.params, '\\u') > 0)
                  AND (? = 1 OR instr(c.params, '/api/assets/') > 0 OR instr(c.params, '\\/') > 0 OR instr(c.params, '\\u') > 0)
              ) c,
              json_each(CASE WHEN json_valid(c.params) THEN c.params ELSE '{}' END, '$._promptLibrary.references') r
              JOIN asset_pairs p ON json_extract(CASE WHEN json_valid(r.value) THEN r.value ELSE '{}' END, '$.url') = p.url`)
              .bind(pairsJson, bypass).all<{ key: string }>(),
            db.prepare(`${withPairs} SELECT DISTINCT p.key FROM inspirations i JOIN asset_pairs p ON i.image_url = p.url`)
              .bind(pairsJson).all<{ key: string }>(),
            db.prepare(`${withKeys} SELECT DISTINCT k.key FROM inspirations i JOIN asset_keys k ON i.image_key = k.key`)
              .bind(keysJson).all<{ key: string }>(),
            db.prepare(`${withKeys} SELECT DISTINCT k.key FROM local_generation_history h JOIN asset_keys k ON h.image_key = k.key`)
              .bind(keysJson).all<{ key: string }>(),
            db.prepare(`${withKeys} SELECT DISTINCT k.key FROM local_generation_recycle_bin b JOIN asset_keys k ON b.image_key = k.key`)
              .bind(keysJson).all<{ key: string }>(),
            db.prepare(`${withPairs} SELECT DISTINCT p.key FROM (
                SELECT b.params FROM local_generation_recycle_bin b
                WHERE b.params IS NOT NULL
                  AND (? = 1 OR instr(b.params, '\\/') > 0 OR instr(b.params, '\\u') > 0
                    OR (instr(b.params, '/api/assets/') > 0 AND EXISTS(SELECT 1 FROM asset_pairs ap WHERE instr(b.params, ap.url) > 0)))
              ) b,
              json_tree(CASE WHEN json_valid(b.params) THEN b.params ELSE '{}' END) n
              JOIN asset_pairs p ON n.type = 'text' AND (n.atom = p.url OR (substr(n.atom,1,length(p.url)) = p.url AND substr(n.atom,length(p.url)+1,1) IN ('?','#')))`)
              .bind(pairsJson, bypass).all<{ key: string }>(),
            db.prepare(`${withPairs} SELECT DISTINCT p.key FROM artists a JOIN asset_pairs p ON a.image_url = p.url OR a.preview_url = p.url`)
              .bind(pairsJson).all<{ key: string }>(),
            db.prepare(`${withPairs} SELECT DISTINCT p.key FROM (
                SELECT a.benchmarks FROM artists a
                WHERE a.benchmarks IS NOT NULL
                  AND (? = 1 OR instr(a.benchmarks, '/api/assets/') > 0 OR instr(a.benchmarks, '\\/') > 0 OR instr(a.benchmarks, '\\u') > 0)
              ) a,
              json_each(CASE WHEN json_valid(a.benchmarks) THEN a.benchmarks ELSE '[]' END) r
              JOIN asset_pairs p ON r.value = p.url`)
              .bind(pairsJson, bypass).all<{ key: string }>(),
            db.prepare(`${withPairs} SELECT DISTINCT p.key FROM settings s
              JOIN asset_pairs p ON json_extract(CASE WHEN json_valid(s.value) THEN s.value ELSE '{}' END, '$.imageUrl') = p.url
              WHERE s.key >= 'artist_sample_v1:' AND s.key < 'artist_sample_v1;'
                AND s.value IS NOT NULL
                AND (? = 1 OR instr(s.value, '/api/assets/') > 0 OR instr(s.value, '\\/') > 0 OR instr(s.value, '\\u') > 0)`)
              .bind(pairsJson, bypass).all<{ key: string }>(),
        ]);
        const referencedKeys = new Set<string>();
        for (const found of results) {
            for (const row of found.results || []) referencedKeys.add(row.key);
        }
        for (const entry of chunk) {
            if (referencedKeys.has(entry.key)) {
                outcomes.set(entry.key, 'retained');
                continue;
            }
            try {
                await env.BUCKET.delete(entry.key);
                console.log(`Deleted old file: ${entry.key}`);
                outcomes.set(entry.key, 'deleted');
            } catch (e) {
                console.error(`Failed to delete file ${entry.key}`, e);
                if (!options?.tolerateDeleteErrors) throw e;
                outcomes.set(entry.key, 'failed');
            }
        }
    }
    return outcomes;
}

const isPrivateOrLocalImageHost = (hostname: string) => {
    const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (host === 'localhost' || host.endsWith('.localhost') || host === 'metadata.google.internal') return true;
    if (host === '::1' || host === '::' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) return true;
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!ipv4) return false;
    const octets = ipv4.slice(1).map(Number);
    if (octets.some(value => value > 255)) return true;
    const [a, b] = octets;
    return a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168);
};

const validateExternalImageUrl = (value: string) => {
    let url: URL;
    try { url = new URL(value); } catch { throw new Error('外链图片地址无效'); }
    if (url.protocol !== 'https:' || url.username || url.password || isPrivateOrLocalImageHost(url.hostname)) {
        throw new Error('外链图片必须是可公开访问的 HTTPS 图片地址');
    }
    return url;
};

const readLimitedImageBody = async (response: Response) => {
    const advertisedLength = Number(response.headers.get('content-length') || 0);
    if (advertisedLength > MAX_MANAGED_IMAGE_BYTES) throw new Error(`图片不能超过 ${Math.floor(MAX_MANAGED_IMAGE_BYTES / 1024 / 1024)}MB`);
    const reader = response.body?.getReader();
    if (!reader) return new Uint8Array();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > MAX_MANAGED_IMAGE_BYTES) {
                await reader.cancel();
                throw new Error(`图片不能超过 ${Math.floor(MAX_MANAGED_IMAGE_BYTES / 1024 / 1024)}MB`);
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }
    const output = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.byteLength; }
    return output;
};

const MANAGED_IMAGE_EXTENSIONS: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
};

/** 上游偶发把真图标成 octet-stream；按文件头识别受管 PNG／JPEG／WebP。 */
export const sniffManagedImageType = (bytes: Uint8Array): { extension: string; contentType: string } | null => {
    if (bytes.length < 12) return null;
    const head = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
    if (head(0, 4) === 'RIFF' && head(8, 12) === 'WEBP') return { extension: 'webp', contentType: 'image/webp' };
    if (bytes[0] === 0x89 && head(1, 4) === 'PNG') return { extension: 'png', contentType: 'image/png' };
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { extension: 'jpg', contentType: 'image/jpeg' };
    return null;
};

const resolveManagedImageType = (declared: string, bytes: Uint8Array) => {
    const contentType = declared.split(';')[0].trim().toLowerCase();
    const extension = MANAGED_IMAGE_EXTENSIONS[contentType];
    if (extension) return { extension, contentType };
    return sniffManagedImageType(bytes);
};

const copyChainCover = async (env: Env, source: R2ObjectBody, id: string, imageType = '') => {
    const headers = new Headers();
    source.writeHttpMetadata(headers);
    if (imageType) headers.set('content-type', imageType);
    const declared = (headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const bytes = await readLimitedImageBody(new Response(source.body, { headers }));
    const resolved = resolveManagedImageType(declared, bytes);
    if (!resolved) throw new Error('封面不是支持的 PNG、JPEG 或 WebP 图片');
    const target = `covers/${id}_${Date.now()}.${resolved.extension}`;
    await env.BUCKET!.put(target, bytes.buffer as ArrayBuffer, { httpMetadata: { contentType: resolved.contentType } });
    return `/api/assets/${target}`;
};

// 复用已有 JSON 存储，读写时分离本机封面来源，避免进入变量、生成参数和分享包。
function chainVariables(values: unknown) {
    const { _coverHistoryId, ...variableValues } = (values && typeof values === 'object' ? values : {}) as Record<string, string>;
    return { variableValues, coverHistoryId: _coverHistoryId };
}

function readChainVariables(row: { variable_values: string; user_id: string; type: string; preview_image: string }, userId: string) {
    const { variableValues, coverHistoryId } = chainVariables(parseStoredJson(row.variable_values, {}));
    const ownStyle = (row.type || 'style') === 'style' && row.preview_image && row.user_id === userId;
    return { variableValues, coverHistoryId: ownStyle ? coverSourceId(row.preview_image, coverHistoryId) : undefined };
}

async function resolveCoverHistoryId(db: D1Database, userId: string, type: string, input: { previewImage?: string; coverHistoryId?: string }) {
    if (type !== 'style' || typeof input.previewImage !== 'string' || !input.previewImage) return;
    // 历史地址本身会在复制封面时校验归属。上传副本则单独核对原图。
    const id = coverSourceId(input.previewImage, input.coverHistoryId);
    if (!id || input.previewImage.startsWith('/api/local-history/')) return id;
    if (!input.previewImage.startsWith('/api/assets/')) return;
    const row = await db.prepare('SELECT id FROM local_generation_history WHERE id = ? AND user_id = ?').bind(id, userId).first();
    return row ? id : undefined;
}

/** 新串拥有独立封面；已缓存图片只在本机复制，避免以后换封面时删除来源资产。 */
const createChainCover = async (env: Env, db: D1Database, value: unknown, id: string, user: { id: string; role: string }) => {
    if (!value) return null;
    if (typeof value !== 'string') throw new Error('封面地址无效');
    if (value.startsWith('data:')) return processImageUpload(env, value, 'covers', id, user);
    if (value.startsWith('https://')) {
        // 详情可能早于后台缓存完成，仍保留远程地址；先查已经落盘的同一张图。
        for (const key of getAitagImageCacheKeys(value)) {
            const cached = await env.BUCKET?.get(key);
            if (cached) return copyChainCover(env, cached, id);
        }
        return fetchAndUploadImage(env, value, 'covers', id, user);
    }
    if (!env.BUCKET) throw new Error('R2 Bucket not configured');
    let key = '';
    let imageType = '';
    if (value.startsWith('/api/assets/')) key = decodeURIComponent(value.slice('/api/assets/'.length));
    else {
        const match = value.match(/^\/api\/(inspirations|local-history)\/([^/]+)\/image$/);
        if (!match) throw new Error('封面必须是本地资产或 HTTPS 图片');
        const table = match[1] === 'inspirations' ? 'inspirations' : 'local_generation_history';
        const row = await db.prepare(`SELECT image_key, image_type FROM ${table} WHERE id = ? AND user_id = ?`)
            .bind(decodeURIComponent(match[2]), user.id).first<{ image_key: string; image_type: string }>();
        key = row?.image_key || '';
        imageType = row?.image_type || '';
    }
    if (!key || /[\\?#\u0000]/.test(key) || key.split('/').some(part => !part || part === '.' || part === '..')) {
        throw new Error('本地封面地址无效');
    }
    const source = await env.BUCKET.get(key);
    if (!source) throw new Error('本地封面图片不存在');
    return copyChainCover(env, source, id, imageType);
};

const promptLibraryReferenceUrls = (params: any): string[] => Array.isArray(params?._promptLibrary?.references)
    ? params._promptLibrary.references.map((reference: any) => reference?.url).filter((url: unknown): url is string => typeof url === 'string') : [];

/** 将历史条目地址转为原件资产引用；删除历史后参考图继续可用，同一原件不重复复制。 */
const preparePromptLibraryParams = async (params: any, db: D1Database, userId: string) => {
    if (params?._promptLibraryPurposes !== undefined) params = { ...params, _promptLibraryPurposes: readPromptPurposes(params._promptLibraryPurposes) };
    if (!Array.isArray(params?._promptLibrary?.references)) return params;
    const references = [];
    for (const reference of params._promptLibrary.references) {
        if (!reference || typeof reference.url !== 'string') throw new Error('提示词库参考图地址无效');
        let url = reference.url;
        const history = url.match(/^\/api\/local-history\/([^/]+)\/image$/);
        if (history) {
            const row = await db.prepare('SELECT image_key FROM local_generation_history WHERE id = ? AND user_id = ?')
                .bind(decodeURIComponent(history[1]), userId).first<{ image_key: string }>();
            if (!row?.image_key) throw new Error('提示词库参考图已不存在');
            url = `/api/assets/${encodeURIComponent(row.image_key)}`;
        }
        if (!url.startsWith('/api/assets/')) throw new Error('提示词库参考图必须是本地图片');
        references.push({ id: String(reference.id || ''), url, prompt: String(reference.prompt || '') });
    }
    return { ...params, _promptLibrary: { ...params._promptLibrary, references } };
};

// Helper: Process Base64 Image and Upload to R2 with Quota Check
export async function processImageUpload(
    env: Env,
    imageData: string,
    folder: string,
    id: string,
    user?: { id: string, role: string }
): Promise<string> {
    if (imageData.startsWith('http') || imageData.startsWith('/api/')) return imageData;

    if (!env.BUCKET) {
        throw new Error("R2 Bucket not configured");
    }

    const matches = imageData.match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/i);
    if (!matches || matches.length !== 3) {
        throw new Error("Invalid image data format");
    }

    const ext = matches[1].toLowerCase() === 'jpg' ? 'jpeg' : matches[1].toLowerCase();
    const base64Data = matches[2];
    const filename = `${folder}/${id}_${Date.now()}.${ext}`;

    const binaryString = atob(base64Data);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    
        const fileSize = bytes.length;
    if (fileSize > MAX_MANAGED_IMAGE_BYTES) {
        throw new Error(`图片不能超过 ${Math.floor(MAX_MANAGED_IMAGE_BYTES / 1024 / 1024)}MB`);
    }

    await env.BUCKET.put(filename, bytes.buffer, {
        httpMetadata: { contentType: `image/${ext}` }
    });

    return `/api/assets/${filename}`;
}

// Helper: Fetch External Image URL and Upload to R2
export async function fetchAndUploadImage(
    env: Env,
    imageUrl: string,
    folder: string,
    id: string,
    user?: { id: string, role: string }
): Promise<string> {
    if (!imageUrl.startsWith('http')) return imageUrl;
    
    if (!env.BUCKET) {
        throw new Error("R2 Bucket not configured");
    }

    try {
        let target = validateExternalImageUrl(imageUrl);
        let response: Response | null = null;
        for (let redirects = 0; redirects <= 3; redirects++) {
            const isAitag = ['ai-img.10118899.xyz', 'aitag.win'].includes(target.hostname.toLowerCase());
            const transport = isAitag ? buildAitagImageFetch(target.toString(), env) : { url: target.toString(), headers: {} };
            response = await fetch(transport.url, { headers: transport.headers, redirect: 'manual', signal: AbortSignal.timeout(20_000) });
            if (![301, 302, 303, 307, 308].includes(response.status)) break;
            const location = response.headers.get('location');
            if (!location) throw new Error('外链图片重定向地址无效');
            target = validateExternalImageUrl(new URL(location, target).toString());
            response = null;
        }
        if (!response) throw new Error('外链图片重定向次数过多');
        if (!response.ok) throw new Error(`Failed to fetch image: ${response.status} ${response.statusText}`);

        const declared = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
        const bytes = await readLimitedImageBody(response);
        const resolved = resolveManagedImageType(declared, bytes);
        if (!resolved) throw new Error('外链响应不是支持的 PNG、JPEG 或 WebP 图片');

        // Generate filename（id 来自请求体，净化为单段安全字符，防止拼接出任意前缀的 R2 key）
        const safeId = String(id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'asset';
        const filename = `${folder}/${safeId}_${Date.now()}.${resolved.extension}`;

        await env.BUCKET.put(filename, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, {
            httpMetadata: { contentType: resolved.contentType }
        });

        return `/api/assets/${filename}`;
    } catch (error: any) {
        throw new Error(`Failed to fetch and store external image: ${error.message}`);
    }
}

// All settings-domain routes that run AFTER currentUser is resolved.
export async function handleSettingsRoute(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url, path, method, db, currentUser, initDB } = ctx;

  // 模型偏好使用既有 settings 表，只允许本机网关内部读写。
  if (path === '/api/internal/image-tagger/preferences') {
    if (request.headers.get('x-nai-tagger-control') !== 'true' || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.headers.get('x-nai-client-ip') || '')) return error('仅允许本机服务管理反推模型', 403);
    const key = 'image_tagger_model_v1';
    if (method === 'GET') {
      const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
      return json({ model: findImageTaggerModel(row?.value)?.id || DEFAULT_IMAGE_TAGGER_MODEL });
    }
    if (method === 'PUT') {
      const body = await request.json().catch(() => null) as { model?: unknown } | null;
      if (typeof body?.model !== 'string' || !findImageTaggerModel(body.model)) return error('不支持的反推模型', 400);
      await db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, body.model).run();
      return json({ model: body.model });
    }
    return error('Method not allowed', 405);
  }

  // --- Local Anlas budget tracker + per-account personal usage ---
  if (path === '/api/anlas-budget' || path === '/api/nai-accounting') {
    const legacyKey = 'anlas_budget_remaining_v1';
    // 新版本每把 Key 使用独立 settings 行，扣减可以继续走 SQL 原子更新，
    // 避免多个设备同时生成时 JSON 读改写互相覆盖。
    const scopedKey = 'anlas_budget_remaining_v2';
    const migrationKey = 'anlas_budget_migrated_v2';
    const personalKey = 'anlas_personal_usage_v1';
    const defaultBudget = 1666;
    const validKeyHash = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{16,128}$/.test(value);
    await db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').bind(legacyKey, String(defaultBudget)).run();
    await db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').bind(scopedKey, '{}').run();
    await db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').bind(migrationKey, '0').run();

    type PersonalUsageMap = Record<string, { anlasSpent: number; opusImages: number; updatedAt: number }>;
    type BudgetMap = Record<string, number>;
    const readPersonalMap = async (): Promise<PersonalUsageMap> => {
      const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(personalKey).first<{value: string}>();
      try {
        const parsed = JSON.parse(row?.value || '{}');
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        const map: PersonalUsageMap = {};
        for (const [hash, entry] of Object.entries(parsed as Record<string, any>)) {
          if (!/^[0-9a-f]{16,128}$/.test(hash) || !entry || typeof entry !== 'object') continue;
          map[hash] = {
            anlasSpent: Math.max(0, Math.floor(Number(entry.anlasSpent) || 0)),
            opusImages: Math.max(0, Math.floor(Number(entry.opusImages) || 0)),
            updatedAt: Number(entry.updatedAt) || Date.now(),
          };
        }
        return map;
      } catch {
        return {};
      }
    };
    const writePersonalMap = async (map: PersonalUsageMap) => {
      await db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .bind(personalKey, JSON.stringify(map)).run();
    };
    const readBudgetMap = async (): Promise<BudgetMap> => {
      const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(scopedKey).first<{value: string}>();
      try {
        const parsed = JSON.parse(row?.value || '{}');
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        const map: BudgetMap = {};
        for (const [hash, value] of Object.entries(parsed as Record<string, unknown>)) {
          if (validKeyHash(hash) && Number.isFinite(Number(value))) map[hash] = Math.max(0, Math.min(1_000_000_000, Math.floor(Number(value))));
        }
        return map;
      } catch {
        return {};
      }
    };
    const scopedBudgetKey = (keyHash: string) => `${scopedKey}:${keyHash}`;
    const readLegacyRemaining = async () => {
      const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(legacyKey).first<{value: string}>();
      return Math.max(0, Math.min(1_000_000_000, Number.parseInt(row?.value || String(defaultBudget), 10) || 0));
    };
    const ensureScopedRemaining = async (keyHash: string) => {
      const settingKey = scopedBudgetKey(keyHash);
      const existing = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(settingKey).first<{value: string}>();
      if (existing) return Math.max(0, Math.min(1_000_000_000, Number.parseInt(existing.value, 10) || 0));
      const map = await readBudgetMap();
      const migration = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(migrationKey).first<{value: string}>();
      const initial = Object.prototype.hasOwnProperty.call(map, keyHash)
        ? map[keyHash]
        : migration?.value === '1' ? defaultBudget : await readLegacyRemaining();
      await db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').bind(settingKey, String(initial)).run();
      if (migration?.value !== '1') {
        await db.prepare('UPDATE settings SET value = ? WHERE key = ? AND value = ?').bind('1', migrationKey, '0').run();
      }
      const created = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(settingKey).first<{value: string}>();
      return Math.max(0, Math.min(1_000_000_000, Number.parseInt(created?.value || String(defaultBudget), 10) || 0));
    };
    const readRemaining = async (keyHash: string) => keyHash ? ensureScopedRemaining(keyHash) : readLegacyRemaining();
    const writeRemaining = async (keyHash: string, remaining: number) => {
      if (!keyHash) {
        await db.prepare('UPDATE settings SET value = ? WHERE key = ?').bind(String(remaining), legacyKey).run();
        return;
      }
      await db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .bind(scopedBudgetKey(keyHash), String(remaining)).run();
    };
    const readPersonalForKey = async (keyHash: string) => {
      if (!validKeyHash(keyHash)) return {};
      const map = await readPersonalMap();
      return map[keyHash] ? { [keyHash]: map[keyHash] } : {};
    };

    if (path === '/api/nai-accounting') {
      if (method !== 'POST') return error('Method not allowed', 405);
      const input = await request.json().catch(() => null) as any;
      const known = input?.cost !== undefined;
      if (!input || typeof input.receiptId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(input.receiptId)
        || typeof input.keyHash !== 'string' || !/^[0-9a-f]{64}$/.test(input.keyHash)
        || !['generation', 'encoding'].includes(input.action) || typeof input.model !== 'string' || !input.model || input.model.length > 160
        || !Number.isSafeInteger(input.images) || input.images < 0 || input.images > 1_000_000
        || (input.action === 'generation' ? input.images < 1 : input.images !== 0 || !known)
        || (known && (!Number.isSafeInteger(input.cost) || input.cost < 0 || input.cost > 1_000_000
          || !Number.isSafeInteger(input.opusImages) || input.opusImages < 0 || input.opusImages > input.images))
        || (!known && input.opusImages !== undefined)) return error('Invalid accounting receipt', 400);
      await ensureLocalHistorySchema(db);
      const eventId = `nai:${currentUser.id}:${input.keyHash}:${input.receiptId}`;
      const meta = JSON.stringify({ model: input.model, billingKnown: known, opusImages: known ? input.opusImages : null });
      const charge = known && (input.cost > 0 || input.opusImages > 0);
      const now = Date.now();
      const statements = [];
      const unrecorded = 'NOT EXISTS (SELECT 1 FROM local_usage_events WHERE id = ?)';
      if (charge) {
        await ensureScopedRemaining(input.keyHash);
        statements.push(db.prepare(`UPDATE settings SET value = CAST(MAX(0, CAST(value AS INTEGER) - ?) AS TEXT)
          WHERE key = ? AND ${unrecorded}`).bind(input.cost, scopedBudgetKey(input.keyHash), eventId));
        statements.push(db.prepare(`INSERT INTO settings (key, value) SELECT ?, '{}' WHERE ${unrecorded}
          ON CONFLICT(key) DO NOTHING`).bind(personalKey, eventId));
        const document = "CASE WHEN json_valid(value) THEN CASE WHEN json_type(value) = 'object' THEN value ELSE '{}' END ELSE '{}' END";
        const entry = `$."${input.keyHash}"`;
        statements.push(db.prepare(`UPDATE settings SET value = json_set(${document}, ?, json_object(
          'anlasSpent', MAX(0, CAST(COALESCE(json_extract(${document}, ?), 0) AS INTEGER)) + ?,
          'opusImages', MAX(0, CAST(COALESCE(json_extract(${document}, ?), 0) AS INTEGER)) + ?, 'updatedAt', ?))
          WHERE key = ? AND ${unrecorded}`).bind(
          entry, `${entry}.anlasSpent`, input.cost,
          `${entry}.opusImages`, input.opusImages, now, personalKey, eventId));
      }
      // 凭据最后写入，同一 D1 事务内所有增量受它保护；回执丢失后重交不会重复扣减。
      statements.push(db.prepare(`INSERT INTO local_usage_events
        (id, user_id, category, action, target, amount, value, meta, created_at)
        SELECT ?, ?, 'nai', ?, ?, ?, ?, ?, ? WHERE ${unrecorded}`).bind(
        eventId, currentUser.id, input.action, input.keyHash, input.images, known ? input.cost : null, meta, now, eventId));
      await db.batch(statements);
      const receipt = await db.prepare('SELECT action, amount, value, meta FROM local_usage_events WHERE id = ?')
        .bind(eventId).first<{ action: string; amount: number; value: number | null; meta: string }>();
      if (!receipt || receipt.action !== input.action || receipt.amount !== input.images || receipt.value !== (known ? input.cost : null) || receipt.meta !== meta) {
        return error('Accounting receipt conflict', 409);
      }
      return json({ receiptId: input.receiptId, budget: charge
        ? { remaining: await readRemaining(input.keyHash), personal: await readPersonalForKey(input.keyHash), updatedAt: now } : null });
    }

    const body = method === 'GET' ? {} : await request.json() as any;
    const keyHashValue = body.keyHash || url.searchParams.get('keyHash') || '';
    const keyHash = validKeyHash(keyHashValue) ? keyHashValue : '';
    if (method === 'GET') {
      return json({ remaining: await readRemaining(keyHash), personal: await readPersonalForKey(keyHash) });
    }
    if (method === 'PUT') {
      const remaining = Math.max(0, Math.min(1_000_000_000, Math.floor(Number(body.remaining))));
      if (!Number.isFinite(remaining)) return error('点数必须是有效整数', 400);
      await writeRemaining(keyHash, remaining);
      return json({ remaining, personal: await readPersonalForKey(keyHash), updatedAt: Date.now() });
    }
    if (method === 'POST') {
      const amount = Math.max(0, Math.min(1_000_000, Math.floor(Number(body.amount))));
      if (!Number.isFinite(amount)) return error('扣除点数必须是有效整数', 400);
      if (keyHash) {
        await ensureScopedRemaining(keyHash);
        await db.prepare(`UPDATE settings
          SET value = CAST(MAX(0, CAST(value AS INTEGER) - ?) AS TEXT)
          WHERE key = ?`).bind(amount, scopedBudgetKey(keyHash)).run();
      } else {
        await db.prepare(`UPDATE settings
          SET value = CAST(MAX(0, CAST(value AS INTEGER) - ?) AS TEXT)
          WHERE key = ?`).bind(amount, legacyKey).run();
      }
      // 个人用量按密钥哈希分账号累计（用于设置页的“我个人用了多少”统计）。
      if (keyHash) {
        const map = await readPersonalMap();
        const previous = map[keyHash] || { anlasSpent: 0, opusImages: 0, updatedAt: 0 };
        map[keyHash] = {
          anlasSpent: previous.anlasSpent + Math.max(0, Math.floor(Number(body.anlasDelta) || 0)),
          opusImages: previous.opusImages + Math.max(0, Math.floor(Number(body.opusImagesDelta) || 0)),
          updatedAt: Date.now(),
        };
        await writePersonalMap(map);
      }
      return json({ remaining: await readRemaining(keyHash), spent: amount, personal: await readPersonalForKey(keyHash), updatedAt: Date.now() });
    }
    if (method === 'DELETE') {
      if (keyHash) {
        const map = await readPersonalMap();
        delete map[keyHash];
        await writePersonalMap(map);
      }
      return json({ remaining: await readRemaining(keyHash), personal: await readPersonalForKey(keyHash) });
    }
    return error('Method not allowed', 405);
  }

  // --- NAI Proxy ---
  if (path === '/api/generate' || path === '/api/generate-stream' || path === '/api/generation-task' || path === '/api/generation-job') {
    if (!request.headers.get('Authorization')) return error('Missing API Key', 401);
    // 本地 Worker 入口也必须回到工坊网关；独立 Worker 不能绕过集中任务锁。
    if (!env.AITAG_LOCAL_PROXY_URL) return json({ error: '请通过工坊后端生成，当前入口未配置统一生成服务', code: 'generation_backend_required' }, 503);
    if (request.headers.get('X-Nai-Generation-Forwarded') === '1') return json({ error: '生成服务尚未就绪，请重启工坊后端', code: 'generation_backend_required' }, 503);
    const forwarded = new Request(new URL(path + url.search, env.AITAG_LOCAL_PROXY_URL), request);
    forwarded.headers.set('X-Nai-Generation-Forwarded', '1');
    return fetch(forwarded);
  }

  // --- File Upload ---
  if (path === '/api/upload' && method === 'POST') {
      if (!env.BUCKET) return error('R2 Bucket not configured', 503);
      if (currentUser.role === 'guest') {
        return error('Guests cannot upload files', 403);
      }
      const formData = await request.formData();
      const file = formData.get('file');
      if (!file || !(file instanceof File)) return error('Invalid file', 400);
      // folder/ext 净化为单段安全字符：两者都来自客户端，直接拼接可写出任意前缀的 R2 key
      const folder = String(formData.get('folder') || 'misc').replace(/[^a-zA-Z0-9_-]/g, '') || 'misc';
      // 扩展名仅接受图片类型；Content-Type 由白名单推导而非采信客户端声明，防止借上传通道存储 HTML/脚本
      const extensionByType: Record<string, string> = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', webp: 'webp' };
      const rawExt = String(file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
      const ext = extensionByType[rawExt];
      if (!ext) return error('仅支持上传 PNG、JPEG 或 WebP 图片', 400);
      if (file.size > IMPORTED_IMAGE_MAX_BYTES) {
        return error(`图片不能超过 ${Math.floor(IMPORTED_IMAGE_MAX_BYTES / 1024 / 1024)}MB`, 413);
      }
      const filename = `${folder}/${currentUser.id}_${Date.now()}_${crypto.randomUUID()}.${ext}`;
      await env.BUCKET.put(filename, file.stream(), { httpMetadata: { contentType: `image/${ext}` } });
      return json({ url: `/api/assets/${filename}`, size: file.size });
  }

  // --- CRUD Routes ---

  const DEFAULT_CHAIN_PARAMS = {
    width: 832,
    height: 1216,
    steps: 28,
    scale: 5,
    sampler: 'k_euler_ancestral',
    qualityToggle: true,
    ucPreset: 4,
    characters: [],
  };

  const parseChainParams = (raw: string | null | undefined) => {
    const parsed = parseStoredJson(raw, {});
    return { ...DEFAULT_CHAIN_PARAMS, ...parsed };
  };

  // Chains
  if (path === '/api/chains' && method === 'GET') {
    // 游客不返回 guest_hidden=1 的记录
    const isGuestUser = currentUser.role === 'guest';
    const scope = isGuestUser ? 'guest' : 'all';
    const ETAG_MOD = 1_000_000_007;
    const buildChainsEtag = (count: number, maxUpdatedAt: number, sumUpdatedAtMod: number) =>
      `W/"chains-${scope}-${count}-${maxUpdatedAt}-${sumUpdatedAtMod}"`;
    await ensureChainsIndexes(db);
    const ifNoneMatch = request.headers.get('If-None-Match');
    if (ifNoneMatch) {
      const metaSql = isGuestUser
        ? `SELECT COUNT(*) AS cnt, COALESCE(MAX(COALESCE(updated_at, 0)), 0) AS max_u, COALESCE(SUM(COALESCE(updated_at, 0) % ${ETAG_MOD}), 0) AS sum_u FROM chains WHERE guest_hidden = 0`
        : `SELECT COUNT(*) AS cnt, COALESCE(MAX(COALESCE(updated_at, 0)), 0) AS max_u, COALESCE(SUM(COALESCE(updated_at, 0) % ${ETAG_MOD}), 0) AS sum_u FROM chains`;
      let meta: { cnt?: number; max_u?: number; sum_u?: number } | null;
      try {
        meta = await db.prepare(metaSql).first<{ cnt: number; max_u: number; sum_u: number }>();
      } catch (e: any) {
        if (isMissingColumnError(e)) {
          await initDB();
          meta = await db.prepare(metaSql).first<{ cnt: number; max_u: number; sum_u: number }>();
        } else {
          throw e;
        }
      }
      if (meta) {
        const metaEtag = buildChainsEtag(Number(meta.cnt || 0), Number(meta.max_u || 0), Number(meta.sum_u || 0));
        if (matchesIfNoneMatch(ifNoneMatch, metaEtag)) {
          return new Response(null, { status: 304, headers: { ETag: metaEtag, 'Cache-Control': 'no-store' } });
        }
      }
    }
    let chainsResult;
    try {
      if (isGuestUser) {
        chainsResult = await db.prepare('SELECT * FROM chains WHERE guest_hidden = 0 ORDER BY updated_at DESC').all();
      } else {
        chainsResult = await db.prepare('SELECT * FROM chains ORDER BY updated_at DESC').all();
      }
    } catch (e: any) {
      if (isMissingColumnError(e)) {
        await initDB();
        if (isGuestUser) {
          chainsResult = await db.prepare('SELECT * FROM chains WHERE guest_hidden = 0 ORDER BY updated_at DESC').all();
        } else {
          chainsResult = await db.prepare('SELECT * FROM chains ORDER BY updated_at DESC').all();
        }
      } else {
        throw e;
      }
    }
    let maxUpdatedAt = 0;
    let sumUpdatedAtMod = 0;
    const data = chainsResult.results.map((c: any) => {
      const updatedTs = Math.trunc(Number(c.updated_at || 0));
      if (updatedTs > maxUpdatedAt) maxUpdatedAt = updatedTs;
      sumUpdatedAtMod += updatedTs % ETAG_MOD;
      return {
        id: c.id, userId: c.user_id, username: c.username, type: c.type || 'style', name: c.name, description: c.description,
        tags: normalizeChainTags(parseStoredJson(c.tags, [])), previewImage: c.preview_image,
        basePrompt: c.base_prompt,
        negativePrompt: c.negative_prompt, modules: parseStoredJson(c.modules, []), params: parseChainParams(c.params),
        ...readChainVariables(c, currentUser.id), guestHidden: c.guest_hidden === 1, createdAt: c.created_at, updatedAt: c.updated_at
      };
    });
    const etag = buildChainsEtag(chainsResult.results.length, maxUpdatedAt, sumUpdatedAtMod);
    return json(data, 200, { ETag: etag, 'Cache-Control': 'no-store' });
  }
  if (path === '/api/chains' && method === 'POST') {
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const body = await request.json() as any;
    const creationId = body.creationId;
    if (creationId !== undefined && (typeof creationId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(creationId))) return error('创建身份无效', 400);
    const hash = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), byte => byte.toString(16).padStart(2, '0')).join('');
    const id = creationId === undefined ? (/^(?:agent|naia)-[a-f0-9]{64}$/.test(String(body.id || '')) ? String(body.id) : crypto.randomUUID())
      : `extraction-${await hash(`${currentUser.id}\0${creationId.toLowerCase()}`)}`;
    if (/^(?:agent|naia)-/.test(id)) {
      const existing = await db.prepare('SELECT id, user_id FROM chains WHERE id = ?').bind(id).first<any>();
      if (existing) return existing.user_id === currentUser.id ? json({ id, replayed: true }) : error('操作 ID 冲突', 409);
    }
    const type = body.type || 'style'; // Default to style
    const guestHidden = body.guestHidden ? 1 : 0;
    const tags = JSON.stringify(normalizeChainTags(Array.isArray(body.tags)
      ? body.tags.map((tag: unknown) => typeof tag === 'string' ? tag.trim().substring(0, 50) : '') : []));
    const receiptKey = `chain_creation_v1:${id}`;
    // 指纹只描述本次创建输入，不随后续人工编辑变化；对象键序不影响重试身份。
    const canonical = (value: any): any => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
    const fingerprint = creationId === undefined ? '' : await hash(JSON.stringify(canonical({
      type, name: String(body.name || ''), description: String(body.description || ''), tags: JSON.parse(tags),
      previewImage: body.previewImage || null, basePrompt: body.basePrompt || '', negativePrompt: body.negativePrompt || '',
      modules: body.modules || [], params: { ...DEFAULT_CHAIN_PARAMS, ...(body.params && typeof body.params === 'object' ? body.params : {}) },
      variableValues: body.variableValues || {}, guestHidden, ...(body.coverHistoryId ? { coverHistoryId: body.coverHistoryId } : {}),
    })));
    const replay = async () => {
      const chain = await db.prepare('SELECT c.*, s.value AS creation_fingerprint FROM settings s LEFT JOIN chains c ON c.id = ? WHERE s.key = ?').bind(id, receiptKey).first<any>();
      if (!chain) return null;
      if (chain.creation_fingerprint !== fingerprint || !chain.id || chain.user_id !== currentUser.id) return error('创建身份已用于不同内容或条目已不可用', 409);
      return json({ id, replayed: true, chain: {
        id: chain.id, userId: chain.user_id, username: chain.username, type: chain.type || 'style', name: chain.name, description: chain.description,
        tags: normalizeChainTags(parseStoredJson(chain.tags, [])), previewImage: chain.preview_image,
        basePrompt: chain.base_prompt, negativePrompt: chain.negative_prompt, modules: parseStoredJson(chain.modules, []),
        params: parseStoredJson(chain.params, {}), ...readChainVariables(chain, currentUser.id),
        guestHidden: chain.guest_hidden === 1, createdAt: chain.created_at, updatedAt: chain.updated_at,
      } });
    };
    const syncCreatedChain = async () => {
      try { await queuePromptLibraryLinkBackfill(db, currentUser.id, id, type); }
      catch (cause) { console.error('提示词库回填标记更新失败，条目已保存', cause); }
      try { await syncArtistChainUsage(db, id, await loadArtistUsageDictionary(env)); }
      catch (cause) { console.error('画师收录统计更新失败，条目已保存', cause); }
    };
    if (creationId !== undefined) { const existing = await replay(); if (existing) { if (existing.status === 200) await syncCreatedChain(); return existing; } }
    let paramsToStore: string;
    let previewImage: string | null;
    const { variableValues } = chainVariables(body.variableValues);
    let coverHistoryId: string | undefined;
    try {
      coverHistoryId = await resolveCoverHistoryId(db, currentUser.id, type, body);
      paramsToStore = JSON.stringify(await preparePromptLibraryParams({ ...DEFAULT_CHAIN_PARAMS, ...(body.params && typeof body.params === 'object' ? body.params : {}) }, db, currentUser.id));
      previewImage = await createChainCover(env, db, body.previewImage, creationId === undefined ? id : `${id}-${fingerprint}`, currentUser);
    } catch (e: any) { return error(e.message || '保存封面失败', 422); }
    const now = Date.now();
    const insert = () => {
      const statement = db.prepare(`INSERT ${creationId === undefined ? '' : 'OR IGNORE '}INTO chains (id, user_id, username, type, name, description, tags, preview_image, base_prompt, negative_prompt, modules, params, variable_values, guest_hidden, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, currentUser.id, currentUser.username, type, String(body.name || ''), String(body.description || ''), tags, previewImage, body.basePrompt || '', body.negativePrompt || '', body.modules ? JSON.stringify(body.modules) : '[]', paramsToStore, JSON.stringify({ ...variableValues, _coverHistoryId: coverHistoryId }), guestHidden, now, now);
      // D1 与独立 Android 共用事务批次：只有实际插入链的请求能留下它的创建指纹。
      return creationId === undefined ? statement.run() : db.batch([statement,
        db.prepare('INSERT OR IGNORE INTO settings (key, value) SELECT ?, ? WHERE changes() = 1').bind(receiptKey, fingerprint)]);
    };
    try {
      await insert();
    } catch (e: any) {
      if (isMissingColumnError(e)) {
        await initDB();
        await insert();
      } else {
        throw e;
      }
    }
    if (creationId !== undefined) {
      const saved = await replay();
      if (!saved || saved.status !== 200) return saved || error('创建回执无法确认，请保留候选后重试', 503);
      await syncCreatedChain();
      return saved;
    }
    await syncCreatedChain();
    // 保留旧调用方的 id，同时返回实际落库内容；打开新条目无需重新读取整库。
    return json({ id, chain: {
      id, userId: currentUser.id, username: currentUser.username, type,
      name: String(body.name || ''), description: String(body.description || ''),
      tags: JSON.parse(tags), previewImage, basePrompt: body.basePrompt || '', negativePrompt: body.negativePrompt || '',
      modules: body.modules || [], params: JSON.parse(paramsToStore), variableValues, coverHistoryId,
      guestHidden: Boolean(guestHidden), createdAt: now, updatedAt: now,
    } });
  }
  const chainIdMatch = path.match(/^\/api\/chains\/([^\/]+)$/);
  if (chainIdMatch && method === 'GET') {
    const id = decodeURIComponent(chainIdMatch[1]);
    const chain = await db.prepare('SELECT * FROM chains WHERE id = ?').bind(id).first<any>();
    if (!chain) return error('Not Found', 404);
    if (currentUser.role === 'guest' && chain.guest_hidden === 1) return error('Not Found', 404);
    return json({
      id: chain.id,
      userId: chain.user_id,
      username: chain.username,
      type: chain.type || 'style',
      name: chain.name,
      description: chain.description,
      tags: normalizeChainTags(parseStoredJson(chain.tags, [])),
      previewImage: chain.preview_image,
      basePrompt: chain.base_prompt || '',
      negativePrompt: chain.negative_prompt || '',
      modules: parseStoredJson(chain.modules, []),
      params: parseChainParams(chain.params),
      ...readChainVariables(chain, currentUser.id),
      guestHidden: chain.guest_hidden === 1,
      createdAt: chain.created_at,
      updatedAt: chain.updated_at,
    });
  }
  if (chainIdMatch && method === 'PUT') {
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const id = chainIdMatch[1];
    const updates = await request.json() as any;
    const conditional = Object.prototype.hasOwnProperty.call(updates, 'expectedUpdatedAt');
    if (conditional && updates.expectedUpdatedAt !== null && (!Number.isSafeInteger(updates.expectedUpdatedAt) || updates.expectedUpdatedAt < 0)) return error('expectedUpdatedAt 必须为非负安全整数或 null', 400);
    const chain = await db.prepare('SELECT user_id, preview_image, name, type, params, updated_at, variable_values FROM chains WHERE id = ?').bind(id).first<{user_id: string, preview_image: string, name: string, type: string, params: string, updated_at: number | null, variable_values: string}>();
    if (!chain) return error('Not Found', 404);
    if (chain.user_id && chain.user_id !== currentUser.id && currentUser.role !== 'admin') return error('Permission Denied', 403);
    if (conditional && chain.updated_at !== updates.expectedUpdatedAt) return error('条目已更新，请重新读取后核对修改', 409);
    
    const isStyle = (chain.type || 'style') === 'style';
    const replaceCover = isStyle && updates.previewImage !== undefined
      && (updates.previewImage !== chain.preview_image || updates.coverHistoryId !== undefined);
    let coverHistoryId = readChainVariables(chain, currentUser.id).coverHistoryId;
    try {
      if (replaceCover) {
        coverHistoryId = chain.user_id === currentUser.id
          ? await resolveCoverHistoryId(db, currentUser.id, chain.type || 'style', updates) : undefined;
      }
      if (updates.params !== undefined) {
        updates.params = await preparePromptLibraryParams(updates.params, db, currentUser.id);
        const sources = parseChainParams(chain.params)._styleBundleSources;
        // 替换生成配置也保留原分享声明，避免普通编辑无意抹掉出处。
        if (Array.isArray(sources) && sources.length) {
          const incoming = Array.isArray(updates.params?._styleBundleSources) ? updates.params._styleBundleSources : [];
          updates.params = { ...updates.params, _styleBundleSources: [...new Map([...sources, ...incoming].map(source => [JSON.stringify(source), source])).values()] };
        }
      }
      if (typeof updates.previewImage === 'string' && /^\/api\/(local-history|inspirations)\//.test(updates.previewImage)) {
        updates.previewImage = await createChainCover(env, db, updates.previewImage, id, currentUser);
      }
    } catch (e: any) { return error(e.message || '保存提示词库图片失败', 422); }

    // Handle Chain Cover Cleanup
    if (updates.previewImage && updates.previewImage.startsWith('data:')) {
         try { 
              const newUrl = await processImageUpload(env, updates.previewImage, 'covers', id, currentUser);
              updates.previewImage = newUrl;
         } catch (e: any) { return error(e.message, 413); }
    } else if (updates.previewImage && updates.previewImage.startsWith('http')) {
         try {
              const previewSource = new URL(updates.previewImage);
              if (previewSource.protocol !== 'https:' || previewSource.hostname.toLowerCase() !== 'cdn.donmai.us') {
                return error('角色 Tag 外部封面仅允许 Danbooru 图片地址', 422);
              }
              updates.previewImage = await fetchAndUploadImage(env, updates.previewImage, 'covers', id, currentUser);
         } catch (e: any) { return error(e.message, 422); }
    }

    const fields: string[] = []; const values: (string | number | null)[] = [];
    if (updates.name !== undefined) { fields.push('name = ?'); values.push(updates.name); }
    if (updates.description !== undefined) { fields.push('description = ?'); values.push(updates.description); }
    if (updates.previewImage !== undefined) { fields.push('preview_image = ?'); values.push(updates.previewImage); }
    if (updates.basePrompt !== undefined) { fields.push('base_prompt = ?'); values.push(updates.basePrompt); }
    if (updates.negativePrompt !== undefined) { fields.push('negative_prompt = ?'); values.push(updates.negativePrompt); }
    if (updates.modules !== undefined) { fields.push('modules = ?'); values.push(JSON.stringify(updates.modules)); }
    if (updates.params !== undefined) { fields.push('params = ?'); values.push(JSON.stringify(updates.params)); }
    if (replaceCover || updates.variableValues !== undefined) {
      // 上传期间另一窗口可能已改词。只写本次提交的部分，未提交的字段以写入时的值为准。
      const stored = "CASE WHEN json_valid(variable_values) THEN variable_values ELSE '{}' END";
      const variables = updates.variableValues === undefined ? stored : '?';
      const source = replaceCover ? '?' : `json_extract(${stored}, '$._coverHistoryId')`;
      fields.push(isStyle ? `variable_values = json_patch(${variables}, json_object('_coverHistoryId', ${source}))` : 'variable_values = ?');
      if (updates.variableValues !== undefined) values.push(JSON.stringify(chainVariables(updates.variableValues).variableValues));
      if (replaceCover) values.push(coverHistoryId ?? null);
    }
    if (updates.tags !== undefined) { fields.push('tags = ?'); values.push(JSON.stringify(normalizeChainTags(updates.tags))); }
    if (updates.guestHidden !== undefined) { fields.push('guest_hidden = ?'); values.push(updates.guestHidden ? 1 : 0); }
    let savedUpdatedAt = chain.updated_at;
    if (fields.length > 0) {
      fields.push('updated_at = MAX(COALESCE(updated_at, 0) + 1, ?)');
      const writeTime = Date.now();
      values.push(writeTime);
      values.push(id);
      if (conditional) values.push(updates.expectedUpdatedAt);
      const save = () => db.prepare(`UPDATE chains SET ${fields.join(', ')} WHERE id = ?${conditional ? ' AND updated_at IS ?' : ''}`).bind(...values).run();
      let result;
      try {
        result = await save();
      } catch (e: any) {
        if (isMissingColumnError(e)) {
          await initDB();
          result = await save();
        } else {
          throw e;
        }
      }
      if (conditional && Number(result.meta.changes) !== 1) return error('条目已更新，请重新读取后核对修改', 409);
      savedUpdatedAt = conditional ? Math.max(Number(chain.updated_at || 0) + 1, writeTime)
        : (await db.prepare('SELECT updated_at FROM chains WHERE id = ?').bind(id).first<{ updated_at: number }>())?.updated_at ?? null;
    }
    try { await syncArtistChainUsage(db, id, await loadArtistUsageDictionary(env)); }
    catch (cause) { console.error('画师收录统计更新失败，条目已保存', cause); }
    // Delete only after the new reference has committed.  This covers
    // replacement, clearing a cover, and future non-base64 cover sources.
    if (updates.previewImage !== undefined && chain.preview_image && chain.preview_image !== updates.previewImage) {
      await deleteR2File(env, chain.preview_image, db);
    }
    if (updates.params !== undefined) {
      const retained = new Set(promptLibraryReferenceUrls(updates.params));
      for (const url of promptLibraryReferenceUrls(parseStoredJson(chain.params, {}))) {
        if (!retained.has(url)) await deleteR2File(env, url, db);
      }
    }
    // 正文或名称变化会改变命中归属：重算原归属（关联失败不回滚已保存的条目）。
    if (updates.basePrompt !== undefined || updates.name !== undefined) {
      try {
        if (updates.basePrompt !== undefined) await queuePromptLibraryLinkBackfill(db, currentUser.id, id, chain.type);
        await recomputePromptLibraryLinksForChain(db, id);
      }
      catch (cause) { console.error('提示词库归属重算失败，条目已保存', cause); }
    }
    return json({
      success: true,
      updatedAt: savedUpdatedAt,
      ...(updates.previewImage !== undefined ? { previewImage: updates.previewImage } : {}),
      ...(updates.previewImage !== undefined && isStyle ? { coverHistoryId: coverHistoryId ?? null } : {}),
      ...(updates.params !== undefined ? { params: updates.params } : {}),
      ...(updates.tags !== undefined ? { tags: normalizeChainTags(updates.tags) } : {}),
    });
  }
  if (path === '/api/chains/bulk-delete' && method === 'POST') {
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const body = await request.json() as any;
    const ids = Array.from(new Set((Array.isArray(body?.ids) ? body.ids : []).slice(0, 500).map((id: unknown) => String(id || '')).filter(Boolean))) as string[];
    if (!ids.length) return json({ success: true, deletedIds: [], deniedIds: [], deletedCount: 0, imageCleanupFailedCount: 0 });
    const rows: Array<{ id: string; user_id: string | null; preview_image: string | null; params: string | null }> = [];
    for (let index = 0; index < ids.length; index += 90) {
      const chunk = ids.slice(index, index + 90);
      const found = await db.prepare(`SELECT id, user_id, preview_image, params FROM chains WHERE id IN (${chunk.map(() => '?').join(',')})`)
        .bind(...chunk).all<{ id: string; user_id: string | null; preview_image: string | null; params: string | null }>();
      rows.push(...(found.results || []));
    }
    const deniedIds: string[] = [];
    const valid: typeof rows = [];
    for (const row of rows) {
      if (row.user_id && row.user_id !== currentUser.id && currentUser.role !== 'admin') deniedIds.push(row.id);
      else valid.push(row);
    }
    const validIds = valid.map(row => row.id);
    if (validIds.length) {
      const deleteStatements = [];
      for (let index = 0; index < validIds.length; index += 90) {
        const chunk = validIds.slice(index, index + 90);
        deleteStatements.push(db.prepare(`DELETE FROM chains WHERE id IN (${chunk.map(() => '?').join(',')})`).bind(...chunk));
      }
      await db.batch(deleteStatements);
      try { await syncArtistChainUsageForDeleted(db, validIds); }
      catch (cause) { console.error('画师收录统计批量更新失败，条目已删除', cause); }
      try { await deletePromptLibraryLinksByChains(db, validIds); }
      catch (cause) { console.error('提示词库关联批量清理失败，条目已删除', cause); }
    }
    const candidateUrls: string[] = [];
    for (const row of valid) {
      if (row.preview_image) candidateUrls.push(row.preview_image);
      for (const url of promptLibraryReferenceUrls(parseStoredJson(row.params, {}))) candidateUrls.push(url);
    }
    let imageCleanupFailedCount = 0;
    if (candidateUrls.length) {
      try {
        const outcomes = await deleteR2Files(env, candidateUrls, db, { tolerateDeleteErrors: true });
        for (const outcome of outcomes.values()) {
          if (outcome === 'failed') imageCleanupFailedCount++;
        }
      } catch (cause) {
        console.error('批量删除条目后的图片引用核对失败，条目已删除', cause);
        imageCleanupFailedCount = candidateUrls.length;
      }
    }
    const deniedSet = new Set(deniedIds);
    // 已不存在的条目（幂等）和本次成功删除的条目均不再保留在调用方列表；无权限项归入 deniedIds。
    const deletedIds = ids.filter(id => !deniedSet.has(id));
    return json({ success: true, deletedIds, deniedIds, deletedCount: validIds.length, imageCleanupFailedCount });
  }
  if (chainIdMatch && method === 'DELETE') {
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const id = chainIdMatch[1];
    const chain = await db.prepare('SELECT user_id, preview_image, name, type, params FROM chains WHERE id = ?').bind(id).first<{user_id: string, preview_image: string, name: string, type: string, params: string}>();
    if (chain) {
        if (chain.user_id && chain.user_id !== currentUser.id && currentUser.role !== 'admin') return error('Permission Denied', 403);
        await db.prepare('DELETE FROM chains WHERE id = ?').bind(id).run();
        try { await syncArtistChainUsage(db, id); }
        catch (cause) { console.error('画师收录统计更新失败，条目已删除', cause); }
        // 条目删除后不再有归属：清掉指向它的关联（表缺失时自愈创建，不阻塞删除）。
        try { await deletePromptLibraryLinksByChain(db, id); }
        catch (cause) { console.error('提示词库关联清理失败，条目已删除', cause); }
        const urls = [
          ...(chain.preview_image ? [chain.preview_image] : []),
          ...promptLibraryReferenceUrls(parseStoredJson(chain.params, {})),
        ];
        if (urls.length === 1) await deleteR2File(env, urls[0], db);
        else if (urls.length > 1) await deleteR2Files(env, urls, db);
    }
    return json({ success: true });
  }

  // Artists (Updated with Deletion Logic)
  if (path === '/api/artists' && method === 'GET') {
     const res = await db.prepare('SELECT * FROM artists ORDER BY name ASC').all();
     return json(res.results.map((a: any) => ({ id: a.id, name: a.name, imageUrl: a.image_url, previewUrl: a.preview_url, benchmarks: parseStoredJson(a.benchmarks, []) })));
  }
  if (path === '/api/artists' && method === 'POST') {
    const body = await request.json() as any;
    const id = body.id || crypto.randomUUID();
    
    // Fetch existing artist to compare for deletions
    const existing = await db.prepare('SELECT name, benchmarks, preview_url, image_url FROM artists WHERE id = ?').bind(id).first<{name: string, benchmarks: string, preview_url: string, image_url: string}>();
    // benchmarks 列可能损坏（旧版本写入/备份恢复），用容错解析回退空数组，保证该画师仍可编辑保存
    const oldBenchmarks = existing ? parseStoredJson(existing.benchmarks, []) : [];

    // Process image URL - handle both Base64 and external URL
    let imageUrl = body.imageUrl;
    if (imageUrl && imageUrl.startsWith('data:')) {
        imageUrl = await processImageUpload(env, imageUrl, 'artists', id, currentUser);
    } else if (imageUrl && imageUrl.startsWith('http')) {
        // Fetch external image URL and store in R2
        imageUrl = await fetchAndUploadImage(env, imageUrl, 'artists', id, currentUser);
    }

    // Process benchmarks - handle both Base64 and external URLs
    const benchmarks = body.benchmarks || [];
    if (Array.isArray(benchmarks)) {
        for (let i = 0; i < benchmarks.length; i++) {
            const item = typeof benchmarks[i] === 'string' ? benchmarks[i] as string : '';
            if (item.startsWith('data:')) {
                // Upload new file
                const newUrl = await processImageUpload(env, item, `artists/benchmarks_${i}`, id);
                benchmarks[i] = newUrl;

            } else if (item.startsWith('http')) {
                // Fetch external image URL and store in R2
                const newUrl = await fetchAndUploadImage(env, item, `artists/benchmarks_${i}`, id, currentUser);
                benchmarks[i] = newUrl;

            }
        }
    }
    
    // Handle undefined values - convert to null or default
    const previewUrl = body.previewUrl ?? null;
    const benchmarksJson = JSON.stringify(benchmarks || []);
    const sanitizedName = body.name ? body.name.trim() : '';
    
    await db.prepare(`INSERT INTO artists (id, name, image_url, benchmarks, preview_url) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, image_url = excluded.image_url, benchmarks = excluded.benchmarks, preview_url = excluded.preview_url`).bind(id, sanitizedName, imageUrl, benchmarksJson, previewUrl).run();
    // A database update must become durable before any old asset is
    // removed.  This also cleans up benchmarks that were removed from the
    // edited list instead of leaving them orphaned forever.
    const retainedAssets = new Set([imageUrl, previewUrl, ...benchmarks].filter((url): url is string => typeof url === 'string' && url.length > 0));
    const previousAssets = [existing?.image_url, existing?.preview_url, ...oldBenchmarks]
      .filter((url): url is string => typeof url === 'string' && url.length > 0 && !retainedAssets.has(url));
    if (previousAssets.length) await deleteR2Files(env, previousAssets, db);
    return json({ success: true, benchmarks });
  }
  if (path.startsWith('/api/artists/') && method === 'DELETE') {
    const id = path.split('/').pop();
    const artist = await db.prepare('SELECT name, benchmarks, preview_url, image_url FROM artists WHERE id = ?').bind(id).first<{name: string, benchmarks: string, preview_url: string, image_url: string}>();
    await db.prepare('DELETE FROM artists WHERE id = ?').bind(id).run();
    if (artist) {
        // Delete all associated files in one batched reference check
        const urls: string[] = [];
        if (artist.image_url) urls.push(artist.image_url);
        if (artist.preview_url) urls.push(artist.preview_url);
        if (artist.benchmarks) {
            // benchmarks 列损坏时回退为空数组，保证画师条目本身仍能删除
            const bms = parseStoredJson(artist.benchmarks, []);
            for (const url of Array.isArray(bms) ? bms : []) {
                if (typeof url === 'string' && url) urls.push(url);
            }
        }
        if (urls.length) await deleteR2Files(env, urls, db);
    }
    return json({ success: true });
  }

  return null;
}

// --- Media proxy (originally in worker/index.ts; kept with LAN/media domain) ---
export const handleMediaRequest = async (request: Request, env: Env, url: URL) => {
  if (request.method !== 'GET') return error('Method not allowed', 405);
  const variant = url.searchParams.get('variant') || '';
  if (!MEDIA_VARIANTS.has(variant)) return error('Invalid image variant', 400);
  let validated: { source: string; internal: boolean };
  try {
    validated = validateMediaSource(url.searchParams.get('source'));
  } catch (mediaError: any) {
    return error(mediaError?.message || 'Invalid image source', 400);
  }

  const assetMatch = validated.source.match(/^\/api\/assets\/(.+?)(?:\?.*)?$/);
  if (assetMatch && env.BUCKET) {
    let key = '';
    try { key = decodeURIComponent(assetMatch[1]); } catch { return error('Invalid asset key', 400); }
    const object = await env.BUCKET.get(key);
    if (!object) return error('File not found', 404);
    // If-None-Match 可能带 W/ 前缀或多值列表，只做全等会让缓存整包 200
    const ifNoneMatch = (request.headers.get('If-None-Match') || '').split(',').map(tag => tag.trim().replace(/^W\//, ''));
    if (ifNoneMatch.includes(object.httpEtag.replace(/^W\//, ''))) {
      return new Response(null, { status: 304, headers: {
        ETag: object.httpEtag,
        'Cache-Control': 'private, max-age=31536000, immutable',
      }});
    }
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('ETag', object.httpEtag);
    headers.set('Cache-Control', 'private, max-age=31536000, immutable');
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(object.body, { headers });
  }

  const target = validated.internal ? new URL(validated.source, url.origin).toString() : validated.source;
  if (!validated.internal && CODEX_MEDIA_HOSTS.includes(new URL(target).hostname)) {
    const response = await fetch(target, { redirect: 'manual', headers: { Accept: 'image/*' }, signal: AbortSignal.any([request.signal, AbortSignal.timeout(45_000)]) });
    const declared = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!response.ok) {
      await response.body?.cancel();
      return error('法典图片读取失败', response.status >= 400 ? response.status : 502);
    }
    const bytes = await readLimitedImageBody(response);
    const contentType = declared.startsWith('image/') ? declared : (sniffManagedImageType(bytes)?.contentType || '');
    if (!contentType) return error('法典图片读取失败', 502);
    return new Response(bytes, { headers: { 'Content-Type': contentType, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' } });
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: target,
      'Cache-Control': variant === 'original' ? 'private, max-age=3600' : 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
};

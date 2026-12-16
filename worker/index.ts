import { MEDIA_VARIANTS, validateMediaSource } from './mediaValidation';
import { LAN_ACCESS_COOKIE } from './sharedWhitelist.mjs';
import { fetchCodexData } from './codexRemote.mjs';
import { LOCAL_RELEASE_ATOM_PATH, RELEASE_ATOM } from '../services/appReleases.mjs';
import {
  json, error, addColumnIfMissing, INIT_SQL, type D1Database, type Env, type WorkerContext, type RouteContext,
} from './routes/types';
import { handleDanbooruRoute } from './routes/danbooruRoutes';
import { handleAitagRoute, ensureAitagCacheSchema, recoverAitagAsset } from './routes/aitagRoutes';
import { handleHistoryRoute, handleAgentRoute } from './routes/historyRoutes';
import { handleStBridgeRoute } from './routes/stBridgeRoutes';
import { handleVibeRoute } from './routes/vibeRoutes';
import { handleNaiKeyVaultRoute } from './routes/naiKeyVaultRoutes';
import { handleStyleCollectorRoute } from './routes/styleCollectorRoutes';
import { handleArtistSampleRoute } from './routes/artistSampleRoutes';
import { handlePromptLibraryCoverRoute } from './routes/promptLibraryCoverRoutes';
import { handleStyleRollRoute } from './routes/styleRollRoutes';
import { handleComicBookshelfRoute } from './routes/comicBookshelfRoutes';
import { handleComicAssetRoute } from './routes/comicAssetRoutes';
import { handlePromptLibraryLinkRoute } from './routes/promptLibraryLinkRoutes';
import { handleAppearancePresetRoute } from './routes/appearancePresetRoutes';
import { handleChainFolderRoute } from './routes/chainFolderRoutes';
import { handleReferenceFolderRoute } from './routes/referenceFolderRoutes';
import { handleCatalogGroupRoute } from './routes/catalogGroupRoutes';
import { handlePromptLibraryDirectoryRoute } from './routes/promptLibraryDirectoryRoutes';
import { handlePromptLibraryCategoryTreeRoute } from './routes/promptLibraryCategoryTreeRoutes';
import {
  handleLanRoute, handleSettingsRoute, handleMediaRequest,
  isLoopbackHostname, hasValidLanAccess, lanAccessRequired,
  getLocalOwner, clearLocalOwnerCache, removeLegacyLoggingStorage, removeLegacyArtistLibrary,
} from './routes/settingsRoutes';

// 按 D1 实例缓存已通过启动表结构与旧清理标记校验的状态，避免每次 /api/* 请求重复执行 4 条前置查询。
const initializedDbs = new WeakSet<D1Database>();

// Redirect for /api/media (LAN sessions are checked before this point).
export default {
  async fetch(request: Request, env: Env, ctx?: WorkerContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    const isLocalComputer = isLoopbackHostname(url.hostname);
    const isLanAuthorized = isLocalComputer || await hasValidLanAccess(request, env.LAN_ACCESS_SECRET || '');

    const lanResult = await handleLanRoute(request, env, url);
    if (lanResult) return lanResult;

    if (!isLanAuthorized && path.startsWith('/api/')) {
      return lanAccessRequired();
    }

    if (path === LOCAL_RELEASE_ATOM_PATH) {
      if (method !== 'GET') return error('Method not allowed', 405);
      try {
        const upstream = await fetch(RELEASE_ATOM, {
          headers: { Accept: 'application/atom+xml, application/xml;q=0.9, */*;q=0.1' },
          signal: request.signal,
        });
        if (!upstream.ok) return error(`无法读取发行订阅（HTTP ${upstream.status}）`, upstream.status === 429 ? 429 : 502);
        return new Response(await upstream.text(), {
          status: 200,
          headers: {
            'Content-Type': 'application/atom+xml; charset=utf-8',
            'Cache-Control': 'private, max-age=300',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      } catch {
        return error('无法连接 GitHub 发行订阅，请稍后重试', 502);
      }
    }

    if (path === '/api/codex/data') {
      if (method !== 'GET') return error('法典仅支持读取', 405);
      return fetchCodexData(url.searchParams.get('url') || '', fetch, request.signal);
    }

    if (path === '/api/media') {
      try {
        return await handleMediaRequest(request, env, url);
      } catch (e) {
        console.error('media proxy failed', e);
        return error('Failed to load media', 500);
      }
    }

    // --- R2 Asset Proxy Route (LAN sessions are checked above) ---
    if (path.startsWith('/api/assets/') && method === 'GET') {
        if (!env.BUCKET) return error('Bucket not configured', 503);
        try {
          const rawKey = path.replace('/api/assets/', '');
          const key = decodeURIComponent(rawKey);
          const object = await env.BUCKET.get(key);
          if (!object) return await recoverAitagAsset(key, env) || error('File not found', 404);
          const headers = new Headers();
          object.writeHttpMetadata(headers);
          headers.set('etag', object.httpEtag);
          headers.set('Cache-Control', 'private, max-age=31536000, immutable');
          // 对象内容不可信时禁止浏览器嗅探 MIME，防止借资产存储 HTML/脚本形成同源 XSS
          headers.set('X-Content-Type-Options', 'nosniff');
          if (headers.get('content-type')?.toLowerCase().includes('svg') || key.toLowerCase().endsWith('.svg')) {
            headers.set('Content-Security-Policy', "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox");
          }
          const origin = request.headers.get('Origin');
          if (path.startsWith('/api/assets/covers/') && origin && /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin)) {
            headers.set('Access-Control-Allow-Origin', origin);
            headers.set('Vary', 'Origin');
          }
          return new Response(object.body, { headers });
        } catch (e) {
          console.error('asset proxy failed', e);
          return error('Failed to load asset', 500);
        }
    }

    if (!path.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    // 同源 SPA 不会发起预检；不返回任何 CORS 头，使跨源预检必然失败（防 drive-by 读写本机 API）。
    // 但对画师封面资源允许回环源跨域访问，以便 SillyTavern 等本地客户端正常下载配图。
    if (method === 'OPTIONS') {
      const origin = request.headers.get('Origin');
      if (origin && path.startsWith('/api/assets/covers/') && /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin)) {
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': origin,
            'Access-Control-Allow-Methods': 'GET, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
            'Vary': 'Origin',
          },
        });
      }
      return new Response(null, { status: 204 });
    }

    if (!env.DB) {
       return error('Database not configured.', 503);
    }
    const db = env.DB!;

    // Auto Init DB
    const initDB = async () => {
      const statements = INIT_SQL.split(';').map(s => s.trim()).filter(s => s.length > 0);
      for (const sql of statements) {
          await db.prepare(sql).run();
      }
      await addColumnIfMissing(db, "ALTER TABLE chains ADD COLUMN user_id TEXT");
      await addColumnIfMissing(db, "ALTER TABLE chains ADD COLUMN username TEXT");
      await addColumnIfMissing(db, "ALTER TABLE inspirations ADD COLUMN user_id TEXT");
      await addColumnIfMissing(db, "ALTER TABLE inspirations ADD COLUMN username TEXT");
      await addColumnIfMissing(db, "ALTER TABLE inspirations ADD COLUMN negative_prompt TEXT DEFAULT ''");
      await addColumnIfMissing(db, "ALTER TABLE inspirations ADD COLUMN params TEXT");
      await addColumnIfMissing(db, "ALTER TABLE chains ADD COLUMN variable_values TEXT DEFAULT '{}'");
      await addColumnIfMissing(db, "ALTER TABLE artists ADD COLUMN preview_url TEXT");
      await addColumnIfMissing(db, "ALTER TABLE artists ADD COLUMN benchmarks TEXT DEFAULT '[]'");
      await addColumnIfMissing(db, "ALTER TABLE chains ADD COLUMN type TEXT DEFAULT 'style'");
      await addColumnIfMissing(db, "ALTER TABLE chains ADD COLUMN guest_hidden INTEGER NOT NULL DEFAULT 0");
      await ensureAitagCacheSchema(db);
    };

    try {
      if (path === '/api/init') {
        initializedDbs.delete(db);
        clearLocalOwnerCache(db);
        await initDB();
        return json({ success: true });
      }

      if (env.PERSONAL_MODE_ENABLED !== 'true') {
        return error('This personal build only supports local operation', 403);
      }

      if (!initializedDbs.has(db)) {
        try {
          await db.prepare('SELECT 1 FROM users LIMIT 1').first();
          await db.prepare('SELECT 1 FROM settings LIMIT 1').first();
        } catch {
          await initDB();
        }

        await removeLegacyLoggingStorage(db);
        await removeLegacyArtistLibrary(env, db);
        initializedDbs.add(db);
      }

      // Personal mode: no login, guest, logout, password, or account management.
      if (path.startsWith('/api/auth/')) {
        if (path === '/api/auth/me' && method === 'GET') {
          const owner = await getLocalOwner(db);
          return json({
            id: owner.id,
            username: '本机用户',
            role: 'admin',
          });
        }
        return error('Account authentication is disabled in personal mode', 410);
      }

      const agentResult = await handleAgentRoute({
        request, env, url, path, method, db,
        currentUser: null as any,
        initDB,
        ctx,
      });
      if (agentResult) return agentResult;

      // --- Authenticated Logic ---
      const currentUser = await getLocalOwner(db);

      if (
        path.startsWith('/api/users') ||
        path.startsWith('/api/admin/stats') ||
        path.startsWith('/api/admin/guest-setting') ||
        path.startsWith('/api/admin/logs') ||
        path.startsWith('/api/admin/clear-logs') ||
        path === '/api/client-logs'
      ) {
        return error('Account management is disabled in personal mode', 410);
      }

      const routeContext: RouteContext = {
        request, env, url, path, method, db,
        currentUser,
        initDB,
        ctx,
      };

      const collectorResult = await handleStyleCollectorRoute(routeContext);
      if (collectorResult) return collectorResult;
      const appearanceResult = await handleAppearancePresetRoute(routeContext);
      if (appearanceResult) return appearanceResult;
      const chainFolderResult = await handleChainFolderRoute(routeContext);
      if (chainFolderResult) return chainFolderResult;
      const referenceFolderResult = await handleReferenceFolderRoute(routeContext);
      if (referenceFolderResult) return referenceFolderResult;
      const catalogGroupResult = await handleCatalogGroupRoute(routeContext);
      if (catalogGroupResult) return catalogGroupResult;
      const promptLibraryDirectoryResult = await handlePromptLibraryDirectoryRoute(routeContext);
      if (promptLibraryDirectoryResult) return promptLibraryDirectoryResult;
      const promptLibraryCategoryTreeResult = await handlePromptLibraryCategoryTreeRoute(routeContext);
      if (promptLibraryCategoryTreeResult) return promptLibraryCategoryTreeResult;
      const settingsResult = await handleSettingsRoute(routeContext);
      if (settingsResult) return settingsResult;

      const artistSampleResult = await handleArtistSampleRoute(routeContext);
      if (artistSampleResult) return artistSampleResult;
      const promptLibraryCoverResult = await handlePromptLibraryCoverRoute(routeContext);
      if (promptLibraryCoverResult) return promptLibraryCoverResult;

      const styleRollResult = await handleStyleRollRoute(routeContext);
      if (styleRollResult) return styleRollResult;

      const comicBookshelfResult = await handleComicBookshelfRoute(routeContext);
      if (comicBookshelfResult) return comicBookshelfResult;

      const comicAssetResult = await handleComicAssetRoute(routeContext);
      if (comicAssetResult) return comicAssetResult;

      const keyVaultResult = await handleNaiKeyVaultRoute(routeContext);
      if (keyVaultResult) return keyVaultResult;

      const vibeResult = await handleVibeRoute(routeContext);
      if (vibeResult) return vibeResult;

      const stBridgeResult = await handleStBridgeRoute(routeContext);
      if (stBridgeResult) return stBridgeResult;

      const promptLibraryLinkResult = await handlePromptLibraryLinkRoute(routeContext);
      if (promptLibraryLinkResult) return promptLibraryLinkResult;

      const historyResult = await handleHistoryRoute(routeContext);
      if (historyResult) return historyResult;

      const danbooruResult = await handleDanbooruRoute(routeContext);
      if (danbooruResult) return danbooruResult;

      const aitagResult = await handleAitagRoute(routeContext);
      if (aitagResult) return aitagResult;

      if (path.startsWith('/api/')) return error('Not Found', 404);
      return env.ASSETS.fetch(request);

    } catch (e: any) {
      // 原始异常（D1/R2 报错可能含内部细节）只进服务端日志，客户端统一收简短文案；
      // 带业务语义的校验错误在各路由内就地捕获并返回对应状态码，不会走到这里。
      console.error('worker request failed:', path, method, e);
      return error('请求处理失败，请查看本地服务日志', 500);
    }
  }
};

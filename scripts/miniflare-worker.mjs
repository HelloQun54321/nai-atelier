import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import Module from 'node:module';
import { extname, join, resolve } from 'node:path';
import { Agent, Headers, Response, fetch as undiciFetch } from 'undici';

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

let loopbackPatched = false;

/**
 * 与 scripts/wrangler-local-transport.cjs 保持一致：
 * Miniflare 内部 Node 回环服务存在 5 秒 keepAlive 回收边界，只针对 #handleLoopback 归零。
 */
function ensureLoopbackKeepAlivePatch() {
  if (loopbackPatched) return;
  loopbackPatched = true;
  const originalCreateServer = http.createServer;
  http.createServer = function (...args) {
    const server = originalCreateServer.apply(this, args);
    if (args.some(arg => typeof arg === 'function' && arg.name === '#handleLoopback')) {
      server.keepAliveTimeout = 0;
    }
    return server;
  };
  // 必须同步内置 ESM 导出，否则以 ESM 方式导入 node:http 的 Miniflare 读不到该补丁。
  Module.syncBuiltinESMExports();
}

/**
 * 从 wrangler.toml 解析直驱 Miniflare 所需的运行时配置与 D1/R2 绑定。
 * 严格以 wrangler.toml 为唯一事实源，确保命中与 wrangler pages dev 完全相同的本地 SQLite 与 R2 目录。
 */
export function parseWranglerTomlBindings(tomlText) {
  const result = {
    compatibilityDate: '2024-04-01',
    compatibilityFlags: [],
    d1Databases: {},
    r2Buckets: {},
  };
  let section = '';
  let currentBlock = null;
  const flushBlock = () => {
    if (!currentBlock) return;
    if (section === 'd1_databases' && currentBlock.binding && currentBlock.database_id) {
      result.d1Databases[currentBlock.binding] = currentBlock.database_id;
    } else if (section === 'r2_buckets' && currentBlock.binding && currentBlock.bucket_name) {
      result.r2Buckets[currentBlock.binding] = currentBlock.bucket_name;
    }
    currentBlock = null;
  };

  for (const rawLine of String(tomlText || '').split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const arrayHeader = line.match(/^\[\[([a-zA-Z0-9_.-]+)\]\]$/);
    if (arrayHeader) {
      flushBlock();
      section = arrayHeader[1];
      currentBlock = {};
      continue;
    }
    const tableHeader = line.match(/^\[([a-zA-Z0-9_.-]+)\]$/);
    if (tableHeader) {
      flushBlock();
      section = tableHeader[1];
      continue;
    }
    const kv = line.match(/^([a-zA-Z0-9_-]+)\s*=\s*(.+)$/);
    if (!kv) continue;
    const [, key, rawVal] = kv;
    const strMatch = rawVal.match(/^"([^"]*)"$/) || rawVal.match(/^'([^']*)'$/);
    if (currentBlock) {
      if (strMatch) currentBlock[key] = strMatch[1];
      continue;
    }
    if (!section) {
      if (key === 'compatibility_date' && strMatch) {
        result.compatibilityDate = strMatch[1];
      } else if (key === 'compatibility_flags' && rawVal.startsWith('[') && rawVal.endsWith(']')) {
        result.compatibilityFlags = [...rawVal.matchAll(/["']([^"']+)["']/g)].map(m => m[1]);
      }
    }
  }
  flushBlock();
  return result;
}

/** 创建与 wrangler-local-transport.cjs 一致的直连出站代理，避免 workerd 连接池复用异常，并兜底网络错误防止击穿 Miniflare。 */
export function createLocalOutboundService(fetchImpl = undiciFetch) {
  const dispatcher = new Agent({ pipelining: 0 });
  const forward = async request => {
    try {
      const response = await fetchImpl(request.url, {
        method: request.method,
        headers: request.headers,
        body: request.body,
        duplex: 'half',
        signal: request.signal,
        redirect: 'manual',
        dispatcher,
      });
      if (!response.headers.has('content-encoding')) return response;
      const headers = new Headers(response.headers);
      headers.delete('content-encoding');
      headers.delete('content-length');
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    } catch (error) {
      const isTimeout = error?.name === 'TimeoutError'
        || error?.name === 'AbortError'
        || error?.code === 'ETIMEDOUT'
        || error?.cause?.code === 'ETIMEDOUT'
        || error?.cause?.code === 'UND_ERR_CONNECT_TIMEOUT'
        || error?.cause?.code === 'UND_ERR_HEADERS_TIMEOUT';
      const status = isTimeout ? 504 : 502;
      return new Response(JSON.stringify({ error: `Outbound fetch failed: ${error?.cause?.message || error?.message || 'unknown error'}` }), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }
  };
  return { forward, close: () => dispatcher.close().catch(() => {}) };
}

/** 为穿透到 worker 的非 API 请求提供 Pages 风格的 env.ASSETS 静态文件回退。 */
function createStaticAssetsFetcher(distDir) {
  const root = resolve(distDir);
  return async request => {
    let pathname = '/';
    try {
      pathname = decodeURIComponent(new URL(request.url).pathname);
    } catch {
      return new Response('Bad Request', { status: 400 });
    }
    if (pathname.includes('..') || pathname.includes('\0')) {
      return new Response('Forbidden', { status: 403 });
    }
    const rel = pathname.replace(/^\/+/, '') || 'index.html';
    const tryPaths = [join(root, rel)];
    if (!extname(rel)) tryPaths.push(join(root, 'index.html'));
    for (const candidate of tryPaths) {
      if (!candidate.startsWith(root)) continue;
      try {
        const content = await readFile(candidate);
        const type = STATIC_MIME[extname(candidate).toLowerCase()] || 'application/octet-stream';
        return new Response(content, { status: 200, headers: { 'Content-Type': type } });
      } catch {
        // 继续尝试下一个候选
      }
    }
    return new Response('Not Found', { status: 404 });
  };
}

/**
 * 同进程直驱 Miniflare 运行 dist/_worker.js，绕过 Wrangler CLI 启动与二次 esbuild 打包。
 * 返回 { url, port, dispose }；若当前环境缺少独立 miniflare 或配置不完整则抛出错误供上层回退 wrangler。
 */
export async function startDirectMiniflareWorker({
  appRoot,
  distDir,
  persistTo = './local-data',
  port = 3001,
  bindings = {},
}) {
  const tomlPath = resolve(appRoot, 'wrangler.toml');
  const scriptPath = resolve(distDir, '_worker.js');
  if (!existsSync(tomlPath)) throw new Error(`未找到 wrangler.toml：${tomlPath}`);
  if (!existsSync(scriptPath)) throw new Error(`未找到编译产物：${scriptPath}`);

  const parsed = parseWranglerTomlBindings(readFileSync(tomlPath, 'utf8'));
  if (!Object.keys(parsed.d1Databases).length || !Object.keys(parsed.r2Buckets).length) {
    throw new Error('wrangler.toml 缺少 D1 或 R2 绑定定义');
  }

  ensureLoopbackKeepAlivePatch();
  const miniflareMod = await import('miniflare');
  const { Miniflare, convertV4MiniflareOptions, Log, LogLevel } = miniflareMod;
  if (typeof Miniflare !== 'function' || typeof convertV4MiniflareOptions !== 'function') {
    throw new Error('当前 miniflare 版本不支持直驱转换接口');
  }

  const outbound = createLocalOutboundService();
  const assetsFetcher = createStaticAssetsFetcher(distDir);
  const resourcePersistencePath = resolve(persistTo, 'v3');
  const mfOptions = convertV4MiniflareOptions({
    host: '127.0.0.1',
    port,
    log: new Log(LogLevel.ERROR),
    resourcePersistencePath,
    compatibilityDate: parsed.compatibilityDate,
    compatibilityFlags: parsed.compatibilityFlags,
    modules: true,
    modulesRoot: resolve(distDir),
    scriptPath,
    d1Databases: parsed.d1Databases,
    r2Buckets: parsed.r2Buckets,
    bindings,
    outboundService: outbound.forward,
    serviceBindings: { ASSETS: assetsFetcher },
  });

  const mf = new Miniflare(mfOptions);
  try {
    const url = await mf.ready;
    return {
      url,
      port: Number(url.port) || port,
      dispose: async () => {
        await outbound.close();
        await mf.dispose();
      },
    };
  } catch (error) {
    await outbound.close();
    try { await mf.dispose(); } catch { /* 清理失败忽略 */ }
    throw error;
  }
}

/* eslint-disable @typescript-eslint/no-require-imports -- 该文件由 Node --require 预加载，必须保持 CommonJS。 */
const http = require('node:http');
const Module = require('node:module');
const { Agent, fetch, Headers, Response } = require('undici');

// workerd 会移除 Connection 请求头；改用本机 Node 通道明确禁用连接池复用。
const dispatcher = new Agent({ pipelining: 0 });
const forward = async request => {
  const response = await fetch(request.url, {
    method: request.method, headers: request.headers, body: request.body,
    duplex: 'half', signal: request.signal, redirect: 'manual', dispatcher,
  });
  if (!response.headers.has('content-encoding')) return response;
  // fetch 已解压正文；清除旧头，避免 Miniflare 再压缩后让原生 HTTP 调用方读到压缩字节。
  const headers = new Headers(response.headers);
  headers.delete('content-encoding'); headers.delete('content-length');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};
// Wrangler 内置的 InspectorProxyWorker 在未连接 Chrome DevTools 时会把每次 fetch（含 D1 与图片
// 的 base64 响应体）无上限写入 runtimeMessageBuffer 与 .wrangler-logs，长时运行约十余小时即撑爆
// workerd ~1.4 GB 堆内存。平时运行无需 DevTools，默认替换为静默空壳；需要调试时设 NAI_WRANGLER_INSPECTOR=1。
const SILENT_INSPECTOR_WORKER = [
  'export default {',
  '  fetch(req, env) {',
  '    const id = env.DURABLE_OBJECT.idFromName("");',
  '    return env.DURABLE_OBJECT.get(id).fetch(req);',
  '  }',
  '};',
  'export class InspectorProxyWorker {',
  '  constructor(_state, env) { this.env = env; }',
  '  fetch(req) {',
  '    if (req.headers.get("Authorization") === this.env.PROXY_CONTROLLER_AUTH_SECRET && req.headers.get("Upgrade") === "websocket") {',
  '      const pair = new WebSocketPair();',
  '      pair[1].accept();',
  '      return new Response(null, { status: 101, webSocket: pair[0] });',
  '    }',
  '    return new Response(null, { status: 404 });',
  '  }',
  '}',
].join('\n');

const configureProxy = options => ({ ...options, workers: options.workers?.map(worker => {
  // Miniflare v4 扁平结构
  if (worker.name === 'ProxyWorker') return { ...worker, outboundService: forward };
  if (
    worker.name === 'InspectorProxyWorker'
    && process.env.NAI_WRANGLER_INSPECTOR !== '1'
    && Array.isArray(worker.modules)
    && worker.modules.length > 0
  ) {
    const first = worker.modules[0];
    return { ...worker, modules: [{ type: 'ESModule', path: first.path, contents: SILENT_INSPECTOR_WORKER }] };
  }
  // Miniflare v5 { config, dev } 结构
  if (worker.config?.name === 'ProxyWorker') {
    return { ...worker, dev: { ...(worker.dev || {}), outboundService: { type: 'fetcher', handler: forward } } };
  }
  if (
    worker.config?.name === 'InspectorProxyWorker'
    && process.env.NAI_WRANGLER_INSPECTOR !== '1'
    && worker.config.manifest?.mainModule
  ) {
    const mainModule = worker.config.manifest.mainModule;
    return {
      ...worker,
      config: {
        ...worker.config,
        manifest: {
          ...worker.config.manifest,
          modules: {
            ...(worker.config.manifest.modules || {}),
            [mainModule]: { type: 'esm', contents: SILENT_INSPECTOR_WORKER },
          },
        },
      },
    };
  }
  return worker;
}) });

// 旧 Miniflare 的 Node 回环服务也有 5 秒回收边界；只调整它，不改变业务网关。
const createServer = http.createServer;
http.createServer = function (...args) {
  const server = createServer.apply(this, args);
  if (args.some(arg => typeof arg === 'function' && arg.name === '#handleLoopback')) server.keepAliveTimeout = 0;
  return server;
};
Module.syncBuiltinESMExports();

// shortcut: 沿用 Wrangler 的 CommonJS 加载入口和 ProxyWorker 名称；升级依赖时需复验连接回归。
const load = Module._load, wrapped = new WeakMap();
Module._load = function (name, parent, ...args) {
  const exported = load.call(this, name, parent, ...args);
  if (name !== 'miniflare' || !parent?.filename?.replaceAll('\\', '/').includes('/wrangler/')) return exported;
  if (!wrapped.has(exported)) {
    class LocalMiniflare extends exported.Miniflare {
      constructor(options) { super(configureProxy(options)); }
      setOptions(options) { return super.setOptions(configureProxy(options)); }
    }
    wrapped.set(exported, { ...exported, Miniflare: LocalMiniflare });
  }
  return wrapped.get(exported);
};
module.exports = { configureProxy };

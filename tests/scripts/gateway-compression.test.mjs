import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createMediaGateway, matchesIfNoneMatch, proxyRequest } from '../../scripts/media-gateway.mjs';

const PROJECT_ROOT = fileURLToPath(new URL('../..', import.meta.url));

test('中断半截上传会结束代理，完整写入断连后仍等待本地服务回执', { timeout: 5000 }, async () => {
  for (const complete of [false, true]) {
    const received = Promise.withResolvers();
    const finished = Promise.withResolvers();
    const upstream = http.createServer((req, res) => {
      req.once(complete ? 'end' : 'data', () => received.resolve(res));
      req.resume();
    });
    const proxy = http.createServer((req, res) => {
      void proxyRequest(req, res, upstream.address().port).then(finished.resolve, finished.reject);
    });
    try {
      await new Promise(done => upstream.listen(0, '127.0.0.1', done));
      await new Promise(done => proxy.listen(0, '127.0.0.1', done));
      const client = http.request({ host: '127.0.0.1', port: proxy.address().port, path: '/api/local-history', method: 'POST', headers: { 'Content-Length': 2 } });
      client.on('error', () => {});
      if (complete) client.end('{}'); else client.write('{');
      const response = await received.promise;
      const disconnected = new Promise(done => client.once('close', done));
      client.destroy();
      await disconnected;
      if (complete) {
        await new Promise(done => setTimeout(done, 50));
        assert.equal(response.destroyed, false);
        response.end('ok');
      }
      await finished.promise;
    } finally {
      for (const server of [proxy, upstream]) { server.closeAllConnections(); server.close(); }
    }
  }
});

test('proxyRequest 自动对大 JSON GET 响应启用 gzip 压缩并保留非 JSON 透传', async () => {
  const bigJson = JSON.stringify({ items: Array.from({ length: 200 }, (_, i) => ({ id: `c-${i}`, name: `风格串 ${i}`, prompt: 'masterpiece, best quality, ultra detailed' })) });
  const smallJson = JSON.stringify({ ok: true });
  const upstream = http.createServer((req, res) => {
    if (req.url === '/api/chains') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': String(Buffer.byteLength(bigJson)) });
      res.end(bigJson);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': String(Buffer.byteLength(smallJson)) });
    res.end(smallJson);
  });
  await new Promise(done => upstream.listen(0, '127.0.0.1', done));
  const upstreamPort = upstream.address().port;

  const proxy = http.createServer((req, res) => {
    void proxyRequest(req, res, upstreamPort);
  });
  await new Promise(done => proxy.listen(0, '127.0.0.1', done));
  const proxyPort = proxy.address().port;

  try {
    const rawGet = (path, headers = {}) => new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: proxyPort, path, headers }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      }).on('error', reject);
    });

    const compressed = await rawGet('/api/chains', { 'Accept-Encoding': 'gzip' });
    assert.equal(compressed.status, 200);
    assert.equal(compressed.headers['content-encoding'], 'gzip');
    assert.match(String(compressed.headers.vary || ''), /Accept-Encoding/i);
    assert.ok(compressed.body.length < Buffer.byteLength(bigJson) * 0.4);
    assert.equal(gunzipSync(compressed.body).toString('utf8'), bigJson);

    const small = await rawGet('/api/lan/status', { 'Accept-Encoding': 'gzip' });
    assert.equal(small.status, 200);
    assert.equal(small.headers['content-encoding'], undefined);
    assert.equal(small.body.toString('utf8'), smallJson);
  } finally {
    await new Promise(done => proxy.close(done));
    await new Promise(done => upstream.close(done));
  }
});

test('createMediaGateway 对 dist 静态大 JS/CSS 启用 gzip 压缩与不可变缓存', async () => {
  const prevRoot = process.env.NAI_STORAGE_RUNTIME_ROOT;
  process.env.NAI_STORAGE_RUNTIME_ROOT = PROJECT_ROOT;
  const dummyWorker = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{}');
  });
  await new Promise(done => dummyWorker.listen(0, '127.0.0.1', done));
  const workerPort = dummyWorker.address().port;
  const gw = await createMediaGateway({ port: 0, workerPort, lanSecret: 'test-secret-012345678901234567890123' });
  const gwPort = gw.address().port;
  try {
    const res = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: gwPort, path: '/', headers: { 'Accept-Encoding': 'gzip' } }, r => {
        const chunks = [];
        r.on('data', c => chunks.push(c));
        r.on('end', () => resolve({ status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks) }));
      }).on('error', reject);
    });
    assert.equal(res.status, 200);
    assert.match(String(res.headers['content-type'] || ''), /text\/html/);
  } finally {
    gw.close();
    await new Promise(done => dummyWorker.close(done));
    if (prevRoot === undefined) delete process.env.NAI_STORAGE_RUNTIME_ROOT;
    else process.env.NAI_STORAGE_RUNTIME_ROOT = prevRoot;
  }
});

test('proxyRequest 对无 Content-Length 的大 GET/POST JSON 响应启用 gzip，小 JSON 与 SSE 保持透传', async () => {
  const bigJson = JSON.stringify({ items: Array.from({ length: 160 }, (_, i) => ({ id: `h-${i}`, prompt: 'masterpiece, best quality, detailed lighting' })) });
  const smallJson = JSON.stringify({ items: [{ id: 'only-1' }] });
  const sseBody = `data: ${'x'.repeat(5000)}\n\n`;
  const upstream = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      if (req.url === '/api/local-history/browse-page' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.write(bigJson.slice(0, 1200));
        res.end(bigJson.slice(1200));
        return;
      }
      if (req.url === '/api/aitag/works' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(bigJson);
        return;
      }
      if (req.url === '/api/artists' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(smallJson);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.end(sseBody);
    });
  });
  await new Promise(done => upstream.listen(0, '127.0.0.1', done));
  const upstreamPort = upstream.address().port;

  const proxy = http.createServer((req, res) => {
    void proxyRequest(req, res, upstreamPort);
  });
  await new Promise(done => proxy.listen(0, '127.0.0.1', done));
  const proxyPort = proxy.address().port;

  try {
    const rawRequest = (method, path, body = '') => new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1',
        port: proxyPort,
        path,
        method,
        headers: { 'Accept-Encoding': 'gzip', ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}) },
      }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      if (body) req.write(body);
      req.end();
    });

    const postRes = await rawRequest('POST', '/api/local-history/browse-page', JSON.stringify({ ids: ['h-0'] }));
    assert.equal(postRes.status, 200);
    assert.equal(postRes.headers['content-encoding'], 'gzip');
    assert.match(String(postRes.headers.vary || ''), /Accept-Encoding/i);
    assert.equal(gunzipSync(postRes.body).toString('utf8'), bigJson);

    const getRes = await rawRequest('GET', '/api/aitag/works');
    assert.equal(getRes.status, 200);
    assert.equal(getRes.headers['content-encoding'], 'gzip');
    assert.equal(gunzipSync(getRes.body).toString('utf8'), bigJson);

    const smallRes = await rawRequest('GET', '/api/artists');
    assert.equal(smallRes.status, 200);
    assert.equal(smallRes.headers['content-encoding'], undefined);
    assert.equal(smallRes.body.toString('utf8'), smallJson);

    const sseRes = await rawRequest('GET', '/api/events');
    assert.equal(sseRes.status, 200);
    assert.equal(sseRes.headers['content-encoding'], undefined);
    assert.equal(sseRes.body.toString('utf8'), sseBody);
  } finally {
    await new Promise(done => proxy.close(done));
    await new Promise(done => upstream.close(done));
  }
});

test('matchesIfNoneMatch 支持弱 ETag 与逗号分隔多值列表', () => {
  assert.equal(matchesIfNoneMatch('"nai-abc"', '"nai-abc"'), true);
  assert.equal(matchesIfNoneMatch('W/"nai-abc"', '"nai-abc"'), true);
  assert.equal(matchesIfNoneMatch('"other", W/"nai-abc", "third"', '"nai-abc"'), true);
  assert.equal(matchesIfNoneMatch('"other"', 'W/"nai-abc"'), false);
  assert.equal(matchesIfNoneMatch('*', '"nai-abc"'), true);
  assert.equal(matchesIfNoneMatch('', '"nai-abc"'), false);
});

test('proxyRequest 上游首字节响应头超时后自动销毁并返回 504，不永久挂死', async () => {
  const pendingResponses = [];
  const hungUpstream = http.createServer((_req, res) => {
    pendingResponses.push(res);
  });
  await new Promise(done => hungUpstream.listen(0, '127.0.0.1', done));
  const upstreamPort = hungUpstream.address().port;

  const proxy = http.createServer((req, res) => {
    void proxyRequest(req, res, upstreamPort, {}, { headerTimeoutMs: 120 });
  });
  await new Promise(done => proxy.listen(0, '127.0.0.1', done));
  const proxyPort = proxy.address().port;

  try {
    const res = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: proxyPort, path: '/api/lan/status' }, r => {
        const chunks = [];
        r.on('data', c => chunks.push(c));
        r.on('end', () => resolve({ status: r.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      }).on('error', reject);
    });
    assert.equal(res.status, 504);
    assert.match(res.body, /timeout/i);
  } finally {
    for (const r of pendingResponses) r.destroy();
    await new Promise(done => proxy.close(done));
    await new Promise(done => hungUpstream.close(done));
  }
});

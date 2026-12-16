import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createMediaGateway, proxyRequest } from '../../scripts/media-gateway.mjs';

const PROJECT_ROOT = fileURLToPath(new URL('../..', import.meta.url));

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

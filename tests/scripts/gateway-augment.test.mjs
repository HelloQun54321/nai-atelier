import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import JSZip from 'jszip';
import { handleNaiAugmentRequest } from '../../scripts/media-gateway.mjs';

const makeServer = (requestRemote, gatewayUrl = '') => {
  const server = http.createServer((req, res) => {
    void handleNaiAugmentRequest(req, res, '', 0, requestRemote, gatewayUrl);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({
    server,
    port: server.address().port,
  })));
};

const postJson = (port, body, headers = {}) => new Promise((resolve, reject) => {
  const payload = JSON.stringify(body);
  const req = http.request({
    host: '127.0.0.1',
    port,
    path: '/api/nai/augment',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
      'Authorization': 'Bearer test-key',
      ...headers,
    },
  }, res => {
    const chunks = [];
    res.on('data', chunk => chunks.push(chunk));
    res.on('end', () => resolve({
      status: res.statusCode,
      json: JSON.parse(Buffer.concat(chunks).toString('utf8')),
    }));
  });
  req.on('error', reject);
  req.write(payload);
  req.end();
});

test('handleNaiAugmentRequest 校验非法工具类型、越界尺寸与空源图', async () => {
  const { server, port } = await makeServer(async () => {
    throw new Error('不应发起上游请求');
  });
  try {
    const badType = await postJson(port, { req_type: 'unknown', width: 832, height: 1216, image: 'AAAA' });
    assert.equal(badType.status, 400);

    const badSize = await postJson(port, { req_type: 'lineart', width: 5000, height: 5000, image: 'AAAA' });
    assert.equal(badSize.status, 400);

    const missingImg = await postJson(port, { req_type: 'sketch', width: 832, height: 1216 });
    assert.equal(missingImg.status, 400);
  } finally {
    await new Promise(done => server.close(done));
  }
});

test('handleNaiAugmentRequest 完整解包 bg-removal 三张图并按名称排序', async () => {
  const zip = new JSZip();
  zip.file('image_2.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 2]));
  zip.file('image_0.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0]));
  zip.file('image_1.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]));
  const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });

  let capturedUrl = '';
  let capturedBody = null;
  const { server, port } = await makeServer(async (url, init) => {
    capturedUrl = String(url);
    capturedBody = JSON.parse(String(init.body));
    return new Response(zipBuffer, { status: 200 });
  });
  try {
    const res = await postJson(port, {
      req_type: 'bg-removal',
      width: 832,
      height: 1216,
      image: 'data:image/png;base64,iVBORw0KGgo=',
      defry: 3,
      prompt: 'ignored',
    });
    assert.equal(res.status, 200);
    assert.equal(capturedUrl, 'https://image.novelai.net/ai/augment-image');
    assert.equal(capturedBody.image, 'iVBORw0KGgo=');
    assert.equal(capturedBody.defry, undefined);
    assert.equal(capturedBody.prompt, undefined);
    assert.deepEqual(res.json.images.map(item => item.name), ['image_0.png', 'image_1.png', 'image_2.png']);
    assert.ok(res.json.images.every(item => item.dataUrl.startsWith('data:image/png;base64,')));
  } finally {
    await new Promise(done => server.close(done));
  }
});

test('handleNaiAugmentRequest 正确钳制 emotion 的 defry 与转发 prompt，并支持成员网关地址', async () => {
  const fakePng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);
  let capturedUrl = '';
  let capturedBody = null;
  const { server, port } = await makeServer(async (url, init) => {
    capturedUrl = String(url);
    capturedBody = JSON.parse(String(init.body));
    return new Response(fakePng, { status: 200 });
  }, 'https://relay.example.com');
  try {
    const res = await postJson(port, {
      req_type: 'emotion',
      width: 1024,
      height: 1024,
      image: 'AAAA',
      defry: 99,
      prompt: 'happy;;blush',
    });
    assert.equal(res.status, 200);
    assert.equal(capturedUrl, 'https://relay.example.com/ai/augment-image');
    assert.equal(capturedBody.defry, 5);
    assert.equal(capturedBody.prompt, 'happy;;blush');
    assert.equal(res.json.images.length, 1);
  } finally {
    await new Promise(done => server.close(done));
  }
});

test('handleNaiAugmentRequest 自定义网关未开放接口时返回可读提示，JSON 报错解包不露原始花括号', async () => {
  const { server: s404, port: p404 } = await makeServer(async () => (
    new Response(JSON.stringify({ error: 'not found.' }), { status: 404, headers: { 'Content-Type': 'application/json' } })
  ), 'https://relay.example.com');
  const { server: s500, port: p500 } = await makeServer(async () => (
    new Response(JSON.stringify({ error: 'upstream busy' }), { status: 503, headers: { 'Content-Type': 'application/json' } })
  ), 'https://relay.example.com');
  try {
    const missing = await postJson(p404, { req_type: 'emotion', width: 832, height: 1216, image: 'AAAA' });
    assert.equal(missing.status, 404);
    assert.match(missing.json.error, /当前自定义网关暂不支持导演工具.*\/ai\/augment-image/);

    const unwrapped = await postJson(p500, { req_type: 'emotion', width: 832, height: 1216, image: 'AAAA' });
    assert.equal(unwrapped.status, 503);
    assert.equal(unwrapped.json.error, 'upstream busy');
  } finally {
    await new Promise(done => s404.close(done));
    await new Promise(done => s500.close(done));
  }
});

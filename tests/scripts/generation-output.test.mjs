import '../support/node-environment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import sharp from 'sharp';
import JSZip from 'jszip';
import { composeGenerationOutput, generationImageBytes, readGenerationResponse } from '../../scripts/generation-output.mjs';
import { createDesktopGenerationJobs, handleGenerationJobRequest } from '../../scripts/generation-gateway.mjs';
import { GenerationTasks } from '../../worker/generationTasks.mjs';
import { GenerationJobs } from '../../worker/generationJobs.mjs';

const png = async (width, height, rgba) => sharp({ create: { width, height, channels: 4, background: { r: rgba[0], g: rgba[1], b: rgba[2], alpha: rgba[3] / 255 } } }).png().toBuffer();
const uri = bytes => 'data:image/png;base64,' + bytes.toString('base64');

test('单格回贴只使用未改动的原页作底图，缺失底页时在发起生成前拒绝请求', async () => {
  const source = await png(96, 96, [30, 70, 115, 255]);
  const panelTrimComposition = {
    mode: 'single-panel-patch', gutterColor: '#fff',
    panels: [{ id: 'p', borderWidth: 2, points: [[0.1, 0.1], [0.5, 0.1], [0.5, 0.9], [0.1, 0.9]] }],
  };
  const jobs = createDesktopGenerationJobs({ tasks: new GenerationTasks({ intervalSeconds: 0 }), estimate: async () => 0 });
  const descriptor = {
    payload: { model: 'synthetic', action: 'infill', parameters: { n_samples: 1 } },
    history: { prompt: 'synthetic', params: {}, edit: { operation: 'inpaint' } },
    composition: { panelTrimComposition }, approvedCost: 0,
  };
  assert.throws(() => jobs.start('key', 'synthetic-comic-guard-0001', 1, undefined, descriptor, {}), /图片原料/);
  const base = await png(96, 96, [245, 240, 222, 255]);
  for (const basePageImage of [base.toString('base64'), uri(base)]) {
    const result = await composeGenerationOutput(source, { panelTrimComposition: { ...panelTrimComposition, basePageImage } });
    assert.equal(result.mime, 'image/png');
    const data = await sharp(result.bytes).raw().toBuffer();
    const at = x => [...data.subarray(4 * (96 * 48 + x), 4 * (96 * 48 + x + 1))];
    assert.deepEqual(at(28), [30, 70, 115, 255]);
    assert.deepEqual(at(72), [245, 240, 222, 255]);
  }
});

test('首个完整 final 立即交付保存，流尾继续消费且迟到预览不能覆盖成图', async () => {
  const image = await png(8, 8, [10, 20, 30, 255]);
  let controller, delivered, resolved = false;
  const previews = [], stream = new ReadableStream({ start(value) { controller = value; } });
  const reading = readGenerationResponse(new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } }), preview => previews.push(preview), output => { delivered = output; }).then(output => { resolved = true; return output; });
  const send = (event, data) => controller.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  send('final', { image: image.toString('base64'), seed: 17 });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(delivered.bytes, image); assert.equal(resolved, false);
  send('intermediate', { image: 'AQID', step_ix: 1 }); send('final', { image: 'AQID', seed: 18 });
  send('nai_usage', { accountingFailed: true, accountingError: 'synthetic accounting', estimatedSpent: 3 });
  send('nai_queue_cleanup_error', { message: 'synthetic cleanup' }); controller.close();
  const result = await reading;
  assert.equal(previews.length, 1); assert.equal(result.seed, 17); assert.deepEqual(result.bytes, image);
  assert.equal(result.estimatedCost, 3); assert.equal(result.accountingError, 'synthetic accounting'); assert.equal(result.cleanupError, 'synthetic cleanup');
});

for (const stream of [false, true]) for (const saveFails of [false, true]) test(`电脑预览=${stream} 实际保存先于流尾，保存失败=${saveFails}仍收取记账与退出回执`, async t => {
  const image = await png(8, 8, [10, 20, 30, 255]);
  let controller, saves = 0, savedMetadata;
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async (url, options) => {
    if (String(url).endsWith(stream ? '/api/generate-stream' : '/api/generate')) {
      assert.equal(options.headers['X-Nai-Generation-Response'], 'events');
      return new Response(new ReadableStream({ start(value) { controller = value; } }), { headers: { 'Content-Type': 'text/event-stream', 'X-Nai-Anlas-Estimated-Spent': '4' } });
    }
    assert.ok(String(url).endsWith('/api/local-history')); saves++;
    savedMetadata = JSON.parse(options.body.get('metadata'));
    return Response.json(saveFails ? { error: 'synthetic save failure' } : { item: { ...savedMetadata, imageUrl: '/synthetic.png' } }, { status: saveFails ? 500 : 200 });
  };
  const jobs = createDesktopGenerationJobs({ tasks: new GenerationTasks({ intervalSeconds: 0 }), gatewayUrl: () => 'http://synthetic', workerPort: 9999, estimate: async () => 2, readCleanup: () => undefined });
  const descriptor = { payload: { model: 'synthetic', action: 'infill', parameters: { n_samples: 1 } }, history: { prompt: 'synthetic', params: {}, edit: { operation: 'inpaint' } }, approvedCost: 4, stream };
  jobs.start('key', 'synthetic-parallel-save-0001', 1, undefined, descriptor, {});
  const job = jobs.get('key', 'synthetic-parallel-save-0001');
  await new Promise(resolve => setTimeout(resolve, 0));
  const send = (event, data) => controller.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  send('final', { image: image.toString('base64'), seed: 31 });
  for (let i = 0; i < 100 && !saves; i++) await new Promise(resolve => setTimeout(resolve, 1));
  assert.equal(saves, 1); assert.equal(job.state, 'saving'); assert.equal(savedMetadata.params.seed, 31); assert.equal(savedMetadata.edit.estimatedCost, 4);
  send('nai_usage', { accountingFailed: true, accountingError: 'synthetic accounting', estimatedSpent: 4 });
  send('nai_queue_cleanup_error', { message: 'synthetic cleanup' }); controller.close(); await job.running;
  const snapshot = jobs.snapshot(job);
  assert.equal(snapshot.state, saveFails ? 'failed' : 'succeeded'); assert.equal(saves, 1);
  assert.equal(snapshot.accountingError, 'synthetic accounting'); assert.equal(snapshot.cleanupError, 'synthetic cleanup');
  if (saveFails) assert.equal(snapshot.preview.image, uri(image));
});

test('电脑 final 后正常 EOF 缺记账回执仍保存一次，成功快照附未确认提示', async t => {
  const image = await png(8, 8, [10, 20, 30, 255]);
  let generations = 0, saves = 0, savedId;
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async (url, options) => {
    if (String(url).endsWith('/api/generate')) {
      generations++;
      return new Response(`event: final\ndata: ${JSON.stringify({ image: image.toString('base64'), seed: 31 })}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } });
    }
    assert.ok(String(url).endsWith('/api/local-history')); saves++;
    const metadata = JSON.parse(options.body.get('metadata')); savedId = metadata.id;
    assert.equal(metadata.params.seed, 31);
    return Response.json({ item: { ...metadata, imageUrl: '/synthetic.png' } });
  };
  const jobs = createDesktopGenerationJobs({ tasks: new GenerationTasks({ intervalSeconds: 0 }), gatewayUrl: () => 'http://synthetic', workerPort: 9999, estimate: async () => 0, readCleanup: () => undefined });
  const descriptor = { payload: { model: 'synthetic', action: 'generate', parameters: { n_samples: 1 } }, history: { prompt: 'synthetic', params: {} }, approvedCost: 0 };
  const token = 'synthetic-missing-receipt-0001';
  jobs.start('key', token, 1, undefined, descriptor, {});
  const job = jobs.get('key', token); await job.running;
  const snapshot = jobs.snapshot(job);
  assert.equal(snapshot.state, 'succeeded'); assert.equal(snapshot.completedCount, 1);
  assert.ok(savedId); assert.deepEqual(snapshot.historyIds, [savedId]);
  assert.equal(snapshot.accountingFailed, true); assert.match(snapshot.accountingError, /未收到本地记账回执.*状态未确认/);
  assert.equal(generations, 1); assert.equal(saves, 1);
});

test('第六张返回502网页时停止任务并保留前五张，回执不暴露HTML，不自动重试', async () => {
  let requests = 0;
  const html = '<!DOCTYPE html><html><title>novelai.net | 502: Bad gateway</title><body>synthetic-ray-id</body></html>';
  const jobs = new GenerationJobs({ tasks: new GenerationTasks({ intervalSeconds: 0 }), validate: () => {}, estimate: async () => 0, readCleanup: () => undefined,
    generate: async () => { if (++requests === 6) return readGenerationResponse(new Response(html, { status: 502 })); return { seed: requests }; },
    save: async (_job, output, metadata) => ({ ...metadata, id: `saved-${output.seed}`, imageUrl: `/synthetic/${output.seed}.png` }),
  });
  const descriptor = { payload: { model: 'synthetic', action: 'generate', parameters: { n_samples: 1 } }, history: { prompt: 'synthetic', params: {} }, approvedCost: 0 };
  jobs.start('synthetic-key', 'synthetic-http-error-token', 6, undefined, descriptor, {});
  const job = jobs.get('synthetic-key', 'synthetic-http-error-token'); await job.running;
  const snapshot = jobs.snapshot(job);
  assert.equal(snapshot.state, 'failed'); assert.equal(snapshot.completedCount, 5); assert.equal(snapshot.requestedCount, 6);
  assert.deepEqual(snapshot.historyIds, ['saved-1', 'saved-2', 'saved-3', 'saved-4', 'saved-5']);
  assert.equal(snapshot.error, '服务暂时不可用 (HTTP 502)，请稍后重试'); assert.equal(requests, 6);
  assert.doesNotMatch(snapshot.error, /DOCTYPE|synthetic-ray-id|<html/);
});

test('JSON中的HTML及SSE错误帧共用简明错误说明，保留业务错误码', async () => {
  const html = '<html><body>synthetic upstream error</body></html>';
  await assert.rejects(readGenerationResponse(new Response(JSON.stringify({ error: html, code: 'UPSTREAM_DOWN' }), { status: 503 })), { message: '服务暂时不可用 (HTTP 503)，请稍后重试', code: 'UPSTREAM_DOWN', status: 503 });
  await assert.rejects(readGenerationResponse(new Response(`event: error\ndata: ${JSON.stringify({ message: html })}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } })), { message: '服务返回了错误页面，请稍后重试', code: 'generation_failed' });
});

for (const stream of [false, true]) test(`电脑预览 ${stream}：上游尚在排队时任务已带公共任务标识与状态`, async t => {
  const records = new Map(); let finish;
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async (url, options) => {
    assert.ok(String(url).endsWith(stream ? '/api/generate-stream' : '/api/generate'));
    const taskId = options.headers['X-Nai-Queue-Task-Id'];
    records.set(taskId, { taskId, phase: 'waiting', position: 2, queueSize: 4, cancelable: true, keyHash: 'private', controller: new AbortController() });
    return new Promise(resolve => { finish = () => resolve(new Response('{"error":"synthetic failure"}', { status: 503 })); });
  };
  const jobs = createDesktopGenerationJobs({ tasks: new GenerationTasks({ intervalSeconds: 0 }), gatewayUrl: () => 'http://synthetic', workerPort: 9999,
    estimate: async () => 0, readCleanup: () => undefined, readQueue: job => records.get(job.lastQueueTaskId),
  });
  const token = 'synthetic-queue-token-0001';
  jobs.start('key', token, 1, undefined, { payload: { model: 'synthetic', action: 'generate', parameters: { n_samples: 1 } }, history: { prompt: 'synthetic', params: {} }, approvedCost: 0, stream }, { authorization: 'Bearer synthetic' });
  await new Promise(resolve => setTimeout(resolve, 0));
  const job = jobs.get('key', token), queue = jobs.snapshot(job).cloudQueue;
  assert.equal(queue.taskId, job.lastQueueTaskId);
  assert.equal(queue.position, 2); assert.equal(queue.queueSize, 4);
  assert.equal(queue.keyHash, undefined); assert.equal(queue.controller, undefined);
  finish(); await job.running;
  assert.equal(job.state, 'failed'); assert.equal(records.size, 1);
});

test('电脑 GET 传递预览版本，未带版本的旧客户端保留完整快照', async () => {
  const seen = [], job = { state: 'generating' };
  const jobs = { get: () => job, snapshot: (value, version) => { assert.equal(value, job); seen.push(version); return {}; } };
  const options = { allowed: () => true, keyHash: () => 'synthetic', sendJson: (_res, status) => assert.equal(status, 200) };
  for (const suffix of ['&previewVersion=7', '']) await handleGenerationJobRequest({ method: 'GET', url: '/api/generation-job?token=synthetic' + suffix, headers: {} }, {}, jobs, options);
  assert.deepEqual(seen, ['7', null]);
});

test('电脑真实预览解析与 HTTP 推送逐步交付，同块八步不覆盖，终态仍保存一次', async () => {
  let begin;
  const frames = Array.from({ length: 8 }, (_, step) => `event: intermediate\ndata: ${JSON.stringify({ image: 'iVBORw0KGgo=', step_ix: step })}\n\n`).join('') + 'event: final\ndata: {"image":"iVBORw0KGgo="}\n\n';
  let saves = 0;
  const jobs = new GenerationJobs({ tasks: new GenerationTasks({ intervalSeconds: 0 }), validate: () => {}, estimate: async () => 0, readCleanup: () => undefined,
    generate: async (_job, _payload, preview) => {
      await new Promise(resolve => { begin = resolve; });
      return readGenerationResponse(new Response(frames, { headers: { 'Content-Type': 'text/event-stream' } }), preview);
    },
    save: async (_job, _output, metadata) => { saves++; return { ...metadata, imageUrl: '/synthetic/saved.png' }; },
  });
  const token = 'synthetic-preview-token-0001';
  jobs.start('key', token, 1, undefined, { payload: { model: 'synthetic', action: 'generate', parameters: { n_samples: 1 } }, history: { prompt: 'synthetic', params: {} }, approvedCost: 0, stream: true }, {});
  const chunks = [], res = new EventEmitter();
  res.writeHead = (status, headers) => { assert.equal(status, 200); assert.match(headers['content-type'], /text\/event-stream/); };
  res.write = value => { chunks.push(new TextDecoder().decode(value)); return true; };
  res.end = () => {};
  const request = handleGenerationJobRequest({ method: 'GET', url: `/api/generation-job?token=${token}&events=1`, headers: {} }, res, jobs, { allowed: () => true, keyHash: () => 'key', sendJson: () => assert.fail('不能退为 JSON') });
  await new Promise(resolve => setTimeout(resolve, 0)); begin();
  await request;
  const events = chunks.map(chunk => JSON.parse(chunk.split('data: ')[1]));
  assert.deepEqual(events.filter(event => event.preview?.step).map(event => event.preview.step), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(events.at(-1).state, 'succeeded'); assert.equal(saves, 1);
  assert.equal(res.listenerCount('close'), 0);
});

for (const failure of ['composition', 'storage', 'receipt']) test(`电脑真实 ZIP 保存链路：${failure} 失败保留产物且不补发生图`, async t => {
  const generated = await png(8, 8, [220, 140, 60, 255]);
  const base = await png(16, 16, [20, 40, 60, 255]);
  const mask = await png(8, 8, [255, 255, 255, 255]);
  const composition = { originalImage: uri(base), compositeMask: uri(mask), focusedGeometry: { crop: { x: failure === 'composition' ? 30 : 4, y: 4, width: 8, height: 8 } } };
  const zip = new JSZip(); zip.file('image.png', generated); const zipped = await zip.generateAsync({ type: 'nodebuffer' });
  let generations = 0, saves = 0;
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async url => {
    if (String(url).endsWith('/api/generate')) { generations++; return new Response(zipped); }
    assert.ok(String(url).endsWith('/api/local-history')); saves++;
    return new Response(JSON.stringify(failure === 'storage' ? { error: 'synthetic save error' } : { item: { id: 'missing-image' } }), { status: failure === 'storage' ? 500 : 200 });
  };
  const jobs = createDesktopGenerationJobs({ tasks: new GenerationTasks({ intervalSeconds: 0 }), gatewayUrl: () => 'http://synthetic', workerPort: 9999, estimate: async () => 0, readCleanup: () => undefined });
  const token = 'synthetic-generation-token-0001';
  jobs.start('key', token, 2, undefined, { payload: { model: 'synthetic', action: 'infill', parameters: { n_samples: 1 } }, history: { prompt: 'synthetic', params: {} }, composition, approvedCost: 0 }, { authorization: 'Bearer synthetic', cookie: '', host: 'localhost', ip: '127.0.0.1' });
  const job = jobs.get('key', token); await job.running;
  const snapshot = jobs.snapshot(job);
  assert.equal(snapshot.state, 'failed'); assert.equal(snapshot.code, 'history_save_failed');
  assert.equal(snapshot.completedCount, 0); assert.equal(generations, 1); assert.equal(saves, failure === 'composition' ? 0 : 1);
  const recovered = generationImageBytes(snapshot.preview.image);
  assert.equal((await sharp(recovered.bytes).metadata()).width, failure === 'composition' ? 8 : 16);
  if (failure === 'composition') assert.deepEqual(recovered.bytes, generated);
});

test('聚焦回贴保留选区外像素，只在整图真实选区混合羽化像素', async () => {
  const base = await png(16, 16, [20, 40, 60, 255]);
  const generated = await png(8, 8, [220, 140, 60, 255]);
  const mask = await png(8, 8, [255, 255, 255, 128]);
  const result = await composeGenerationOutput(generated, { originalImage: uri(base), compositeMask: uri(mask), focusedGeometry: { crop: { x: 4, y: 4, width: 8, height: 8 } } });
  const image = await sharp(result.bytes).raw().toBuffer({ resolveWithObject: true });
  assert.equal(image.info.width, 16); assert.equal(image.info.height, 16);
  const pixel = (x, y) => [...image.data.subarray((y * 16 + x) * 4, (y * 16 + x) * 4 + 4)];
  assert.deepEqual(pixel(0, 0), [20, 40, 60, 255]);
  assert.deepEqual(pixel(3, 8), [20, 40, 60, 255]);
  assert.deepEqual(pixel(8, 8), [120, 90, 60, 255]);
  assert.deepEqual(pixel(12, 8), [20, 40, 60, 255]);
});

test('扩图新区域的全量蒙版不混回白色底图，透明回贴保持输出 alpha', async () => {
  const base = await png(8, 8, [255, 255, 255, 255]);
  const generated = await png(8, 8, [10, 70, 130, 128]);
  const mask = await png(8, 8, [255, 255, 255, 255]);
  const result = await composeGenerationOutput(generated, { originalImage: uri(base), compositeMask: uri(mask) });
  const actual = await sharp(result.bytes).raw().toBuffer();
  assert.deepEqual([...actual.subarray(0, 4)], [10, 70, 130, 128]);
});

test('ZIP 最终图片、真实 seed 与记账失败独立收回，不把附属 JSON 损坏当作再次生成理由', async () => {
  const image = await png(8, 8, [10, 20, 30, 255]);
  const zip = new JSZip(); zip.file('image.png', image); zip.file('metadata.json', JSON.stringify({ parameters: { seed: 123 } }));
  const decoded = await readGenerationResponse(new Response(await zip.generateAsync({ type: 'nodebuffer' }), { headers: { 'X-Nai-Anlas-Accounting-Failed': '1', 'X-Nai-Anlas-Accounting-Error': encodeURIComponent('用量记录写入失败（HTTP 500）') } }));
  assert.equal(decoded.seed, 123); assert.equal(decoded.accountingFailed, true); assert.deepEqual(decoded.bytes, image);
  assert.equal(decoded.accountingError, '用量记录写入失败（HTTP 500）');
});

test('浏览器平台不支持 nodebuffer 时仍能解包并交付可读取的 PNG', async t => {
  const nodebuffer = JSZip.support.nodebuffer;
  t.after(() => { JSZip.support.nodebuffer = nodebuffer; });
  JSZip.support.nodebuffer = false;
  const zip = new JSZip();
  zip.file('image.png', await png(8, 8, [40, 80, 120, 255]));
  const decoded = await readGenerationResponse(new Response(await zip.generateAsync({ type: 'uint8array' })));
  const image = await sharp(decoded.bytes).raw().toBuffer({ resolveWithObject: true });
  assert.equal(image.info.width, 8);
  assert.deepEqual([...image.data.subarray(0, 4)], [40, 80, 120, 255]);
});

test('SSE final 后中断仍交付成图，只有 intermediate 时不能伪报成功', async () => {
  const image = await png(8, 8, [10, 20, 30, 255]);
  const final = `event: final\ndata: ${JSON.stringify({ image: image.toString('base64'), seed: 321 })}\n\n`;
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(final)); setTimeout(() => controller.error(new Error('synthetic-late-disconnect')), 0); } });
  const result = await readGenerationResponse(new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } }));
  assert.deepEqual(result.bytes, image); assert.equal(result.seed, 321); assert.equal(result.accountingFailed, true);
  await assert.rejects(readGenerationResponse(new Response(`event: intermediate\ndata: ${JSON.stringify({ image: image.toString('base64') })}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } })), { code: 'generation_output_invalid' });
});

test('SSE 已有记账成功回执后断流不误报，明确记账失败仍保留原因', async () => {
  const image = await png(8, 8, [10, 20, 30, 255]);
  const final = `event: final\ndata: ${JSON.stringify({ image: image.toString('base64') })}\n\n`;
  for (const known of [true, false]) {
    const usage = `event: nai_usage\ndata: ${JSON.stringify({ refreshPersonal: true, accountingFailed: false, ...(known ? { estimatedSpent: 0 } : {}) })}\n\n`;
    const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(final + usage)); setTimeout(() => controller.error(new Error('synthetic-late-disconnect')), 0); } });
    const result = await readGenerationResponse(new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } }));
    assert.deepEqual(result.bytes, image); assert.equal(result.accountingFailed, false);
    assert.equal(result.estimatedCost, known ? 0 : undefined);
  }
  const result = await readGenerationResponse(new Response(final + 'event: nai_usage\ndata: {"estimatedSpent":0}\n\nevent: nai_usage_error\ndata: {"message":"本地预算更新失败（HTTP 500）"}\n\n', { headers: { 'Content-Type': 'text/event-stream' } }));
  assert.equal(result.accountingFailed, true); assert.equal(result.accountingError, '本地预算更新失败（HTTP 500）');
  const failedReceipt = 'event: nai_usage\ndata: {"estimatedSpent":0,"accountingFailed":true,"accountingError":"用量记录写入失败（HTTP 503）"}\n\n';
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(final + failedReceipt)); setTimeout(() => controller.error(new Error('synthetic-late-disconnect')), 0); } });
  const failed = await readGenerationResponse(new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } }));
  assert.equal(failed.accountingFailed, true); assert.equal(failed.accountingError, '用量记录写入失败（HTTP 503）');
});

for (const receipt of [undefined, {}, { estimatedSpent: 0 }, { accountingFailed: 'false' }]) test(`SSE 正常结束但无有效记账回执 ${JSON.stringify(receipt)}：保留成图并提示状态未确认`, async () => {
  const image = await png(8, 8, [10, 20, 30, 255]);
  const final = `event: final\ndata: ${JSON.stringify({ image: image.toString('base64'), seed: 321 })}\n\n`;
  const usage = receipt === undefined ? '' : `event: nai_usage\ndata: ${JSON.stringify(receipt)}\n\n`;
  let delivered = 0;
  const result = await readGenerationResponse(new Response(final + usage, { headers: { 'Content-Type': 'text/event-stream' } }), undefined, () => { delivered++; });
  assert.deepEqual(result.bytes, image); assert.equal(result.seed, 321); assert.equal(delivered, 1);
  assert.equal(result.accountingFailed, true);
  assert.match(result.accountingError, /未收到本地记账回执.*状态未确认/);
  assert.equal(result.cleanupError, undefined);
});

for (const failed of [false, true]) test(`SSE 正常结束保留明确记账回执，失败=${failed} 不被后续不完整回执覆盖`, async () => {
  const image = await png(8, 8, [10, 20, 30, 255]);
  const frames = `event: final\ndata: ${JSON.stringify({ image: image.toString('base64') })}\n\nevent: nai_usage\ndata: ${JSON.stringify({ accountingFailed: failed, ...(failed ? { accountingError: '合成明确失败' } : {}) })}\n\nevent: nai_usage\ndata: {}\n\n`;
  const result = await readGenerationResponse(new Response(frames, { headers: { 'Content-Type': 'text/event-stream' } }));
  assert.deepEqual(result.bytes, image); assert.equal(result.accountingFailed, failed);
  assert.equal(result.accountingError, failed ? '合成明确失败' : undefined);
});

test('SSE 忽略未使用事件的非 JSON 内容，不将收尾消息误报为记账失败', async () => {
  const image = await png(8, 8, [10, 20, 30, 255]);
  const frames = `event: final\ndata: ${JSON.stringify({ image: image.toString('base64') })}\n\nevent: nai_usage\ndata: {"estimatedSpent":0,"accountingFailed":false}\n\ndata: [DONE]\n\n`;
  const result = await readGenerationResponse(new Response(frames, { headers: { 'Content-Type': 'text/event-stream' } }));
  assert.deepEqual(result.bytes, image); assert.equal(result.accountingFailed, false);
});

test('后台回贴拒绝越界选区和任意外部原料地址', async () => {
  const image = await png(8, 8, [10, 20, 30, 255]);
  assert.throws(() => generationImageBytes('https://example.invalid/image.png'), { code: 'generation_output_invalid' });
  await assert.rejects(composeGenerationOutput(image, { originalImage: uri(image), compositeMask: uri(image), focusedGeometry: { crop: { x: 7, y: 0, width: 2, height: 8 } } }), { code: 'generation_output_invalid' });
});

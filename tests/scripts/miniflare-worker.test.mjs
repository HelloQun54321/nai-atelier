import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createLocalOutboundService, parseWranglerTomlBindings, startDirectMiniflareWorker } from '../../scripts/miniflare-worker.mjs';

const PROJECT_ROOT = fileURLToPath(new URL('../..', import.meta.url));

test('parseWranglerTomlBindings accurately reads wrangler.toml D1/R2 bindings and compat flags', () => {
  const toml = readFileSync(join(PROJECT_ROOT, 'wrangler.toml'), 'utf8');
  const parsed = parseWranglerTomlBindings(toml);
  assert.equal(parsed.compatibilityDate, '2024-04-01');
  assert.ok(parsed.compatibilityFlags.includes('nodejs_compat'));
  assert.equal(parsed.d1Databases.DB, '04b0c4f6-8b3b-4e1d-a880-2dfe4f7d75f7');
  assert.equal(parsed.r2Buckets.BUCKET, 'nai-assets');
});

test('startDirectMiniflareWorker boots dist/_worker.js with matching v3 persistence layout', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'nai-mf-unit-'));
  let handle = null;
  try {
    handle = await startDirectMiniflareWorker({
      appRoot: PROJECT_ROOT,
      distDir: join(PROJECT_ROOT, 'dist'),
      persistTo: tmp,
      port: 0,
      bindings: {
        LOCAL_HISTORY_ENABLED: 'true',
        PERSONAL_MODE_ENABLED: 'true',
        LAN_ACCESS_PIN: '0000',
        LAN_ACCESS_SECRET: 'unit-test-secret-01234567890123456789',
      },
    });
    const statusRes = await fetch(`${handle.url.origin}/api/lan/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(typeof statusJson.authorized, 'boolean');

    // 验证 ASSETS 兜底能返回 dist/index.html
    const htmlRes = await fetch(`${handle.url.origin}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-type') || '', /text\/html/);

    // 验证 persistTo/v3/d1 目录已建立（不污染真实 local-data）
    const d1Dir = join(tmp, 'v3', 'd1', 'miniflare-D1DatabaseObject');
    const files = readdirSync(d1Dir);
    assert.ok(files.some(name => name.endsWith('.sqlite')));
  } finally {
    if (handle) await handle.dispose();
    try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* Windows 文件锁延迟忽略 */ }
  }
});

test('createLocalOutboundService 兜底出站网络与超时异常，不抛穿击垮 Miniflare', async () => {
  const timeoutSvc = createLocalOutboundService(async () => {
    throw Object.assign(new Error('upstream timeout'), { name: 'TimeoutError' });
  });
  const netSvc = createLocalOutboundService(async () => {
    throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
  });
  try {
    const r1 = await timeoutSvc.forward(new Request('http://127.0.0.1:3000/__internal/aitag-fetch'));
    assert.equal(r1.status, 504);
    const r2 = await netSvc.forward(new Request('http://127.0.0.1:3000/__internal/aitag-fetch'));
    assert.equal(r2.status, 502);
  } finally {
    await timeoutSvc.close();
    await netSvc.close();
  }
});

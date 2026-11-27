import '../support/node-environment.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createMediaGateway } from '../../scripts/media-gateway.mjs';

test('collector appearance updates stay lightweight without opening the collector or enlarging other command limits', async () => {
  const server = await createMediaGateway({ port: 0, workerPort: 39999 });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const headers = { Origin: origin, 'Content-Type': 'application/json', 'X-Nai-Local-Control': 'true' };
  try {
    const base = { themeMode: 'light', isDark: false, accentColor: '#007aff', motion: 'off', surfaces: 'translucent' };
    const response = await fetch(origin + '/api/style-collector/appearance', { method: 'POST', headers, body: JSON.stringify(base) });
    assert.equal(response.status, 200);
    const state = await response.json();
    assert.equal(state.enabled, false, 'appearance changes must not open the collector');
    assert.equal(state.appearance.surfaces, 'translucent');
    assert.equal(state.appearance.backgrounds, undefined);
    await assert.rejects(fetch(origin + '/api/style-collector/mode', { method: 'POST', headers, body: JSON.stringify({ id: 'x'.repeat(5000) }) }), error => error.cause?.code === 'UND_ERR_SOCKET');
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

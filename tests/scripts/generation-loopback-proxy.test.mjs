import '../support/node-environment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import {
  ProxyAgent, getGlobalDispatcher, setGlobalDispatcher
} from 'undici';
import sharp from 'sharp';
import { createDesktopGenerationJobs } from '../../scripts/generation-gateway.mjs';
import { GenerationTasks } from '../../worker/generationTasks.mjs';

test('全局代理不影响回环生图和 multipart 历史保存', {
  timeout: 15000
}, async () => {
  const image = await sharp({
    create: {
      width: 8, height: 8, channels: 3, background: '#123456'
    }
  }).png().toBuffer();

  let proxyHits = 0, saves = 0;
  const paths = [];

  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);

      if (req.url === '/api/generate' ||
          req.url === '/api/generate-stream') {
        paths.push(req.url);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream'
        });
        res.end(
          'event: final\ndata: ' +
          JSON.stringify({ image: image.toString('base64') }) +
          '\n\nevent: nai_usage\ndata: {"accountingFailed":false}\n\n'
        );
      } else if (req.url === '/api/local-history') {
        assert.match(
          req.headers['content-type'], /^multipart\/form-data/
        );
        const form = await new Request(
          'http://127.0.0.1/api/local-history', {
            method: 'POST',
            headers: {
              'Content-Type': req.headers['content-type']
            },
            body: Buffer.concat(chunks)
          }
        ).formData();

        assert.equal(
          JSON.parse(form.get('metadata')).prompt, 'synthetic'
        );
        assert.deepEqual(
          Buffer.from(await form.get('image').arrayBuffer()), image
        );

        saves++;
        res.writeHead(200, {
          'Content-Type': 'application/json'
        });
        res.end(JSON.stringify({
          item: {
            id: 'synthetic-id', imageUrl: '/synthetic.png'
          }
        }));
      } else {
        proxyHits++;
        res.writeHead(401);
        res.end();
      }
    } catch (error) {
      res.writeHead(500, {
        'Content-Type': 'application/json'
      });
      res.end(JSON.stringify({ error: error.message }));
    }
  });

  server.on('connect', (_req, socket) => {
    proxyHits++;
    socket.end(
      'HTTP/1.1 401 Unauthorized\r\n' +
      'Content-Length: 0\r\nConnection: close\r\n\r\n'
    );
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const port = server.address().port;
  const original = getGlobalDispatcher();
  const proxy = new ProxyAgent('http://127.0.0.1:' + port);

  try {
    for (const useProxy of [false, true]) {
      setGlobalDispatcher(useProxy ? proxy : original);

      for (const stream of [false, true]) {
        const jobs = createDesktopGenerationJobs({
          tasks: new GenerationTasks({ intervalSeconds: 0 }),
          gatewayUrl: () => 'http://127.0.0.1:' + port,
          workerPort: port,
          estimate: async () => 0,
          readCleanup: () => undefined
        });

        const key = 'synthetic-key';
        const token = 'synthetic-loopback-proxy-001';

        jobs.start(key, token, 1, undefined, {
          payload: {
            action: 'generate',
            model: 'synthetic',
            parameters: { n_samples: 1 }
          },
          history: { prompt: 'synthetic', params: {} },
          approvedCost: 0,
          stream
        }, {
          authorization: 'Bearer synthetic',
          cookie: '',
          host: '127.0.0.1:' + port,
          ip: '127.0.0.1'
        });

        const job = jobs.get(key, token);
        await job.running;
        assert.equal(job.state, 'succeeded', job.error);
      }
    }

    assert.deepEqual(paths, [
      '/api/generate', '/api/generate-stream',
      '/api/generate', '/api/generate-stream'
    ]);
    assert.equal(saves, 4);
    assert.equal(proxyHits, 0);
  } finally {
    setGlobalDispatcher(original);
    await proxy.destroy();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

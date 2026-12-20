import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { runInNewContext } from 'node:vm';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { extractAndroidShared } from '../../scripts/android-shared.mjs';
import { createWorkspace, projectRoot, removeWorkspace } from '../support/workspace.mjs';

const execFileAsync = promisify(execFile);

const source = extractAndroidShared(join(projectRoot, 'scripts/update-tag-dictionary.mjs'), ['downloadTranslationDatabase'], '', {
  MANIFEST_FILE: "const MANIFEST_FILE = 'synthetic-manifest';"
}).replace(/export \{ downloadTranslationDatabase \};/, '');
const primary = 'https://primary.invalid/tag.sqlite', fallback = 'https://fallback.invalid/tag.sqlite';
const manifest = {
  version: 8, count: 123, artistPages: [], artistNamePages: [], characterPages: [], characterNamePages: [],
  characterSearchShards: [], characterSearchRecords: 'characters.json',
  sourceValidators: { [primary]: { etag: 'primary-etag' }, [fallback]: { lastModified: 'synthetic-date' } }
};

function fixture(fetchImpl, env = {}, current = manifest) {
  const calls = [], writes = [], agents = [], delays = [], logs = [];
  const context = {
    process: { env: { NAI_TAG_DATABASE_URL: primary, ...env } }, URL, AbortSignal, Uint8Array, Error,
    console: { log: value => logs.push(value), warn: value => logs.push(value) },
    readFile: async () => JSON.stringify(current),
    writeFile: async (file, bytes) => writes.push({ file, bytes }),
    setTimeout: (done, ms) => { delays.push(ms); done(); },
    ProxyAgent: class {
      constructor(uri) { this.uri = uri; this.closed = false; agents.push(this); }
      async close() { this.closed = true; }
    },
    fetch: async (url, options) => { calls.push({ url, options }); return fetchImpl(url, options); }
  };
  return { download: runInNewContext(source + '\ndownloadTranslationDatabase', context), calls, writes, agents, delays, logs };
}

test('下载使用启动器解析后的代理，成功保存字节和来源校验值并释放连接', async () => {
  const proxy = 'http://127.0.0.1:7897';
  const f = fixture((_url, options) => {
    assert.equal(options.dispatcher.uri, proxy);
    return new Response('synthetic-sqlite', { headers: { etag: 'new-etag', 'last-modified': 'new-date' } });
  }, { NAI_TAG_PROXY_URL: proxy, HTTPS_PROXY: 'http://ignored.invalid:1' });
  const result = await f.download('synthetic.sqlite');
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].options.headers['If-None-Match'], 'primary-etag');
  assert.equal(new TextDecoder().decode(f.writes[0].bytes), 'synthetic-sqlite');
  assert.equal(result.downloadUrl, primary);
  assert.equal(result.validators[primary].etag, 'new-etag');
  assert.equal(result.validators[fallback].lastModified, 'synthetic-date');
  assert.equal(f.agents[0].closed, true);
});

test('命令行入口沿用代理环境变量；无代理时保持直接下载', async () => {
  for (const env of [{ HTTPS_PROXY: 'http://127.0.0.1:7890' }, {}]) {
    const f = fixture(() => new Response(null, { status: 304 }), env);
    assert.equal(await f.download('synthetic.sqlite'), null);
    assert.equal(f.calls[0].options.dispatcher?.uri, env.HTTPS_PROXY);
    assert.equal(f.writes.length, 0);
    assert.ok(f.logs.includes('TAG_UPDATE_RESULT=unchanged'));
    if (f.agents.length) assert.equal(f.agents[0].closed, true);
  }
});

test('未配置备用源时不访问失效的 jsDelivr；403 不做无效重试且不写词库', async () => {
  const f = fixture(() => new Response('Denied', { status: 403, statusText: 'Forbidden', headers: { 'content-type': 'text/plain' } }));
  await assert.rejects(f.download('synthetic.sqlite'), /主线路（primary.invalid）：下载服务器返回 403 Forbidden：Denied/);
  assert.deepEqual(f.calls.map(call => call.url), [primary]);
  assert.equal(f.delays.length, 0);
  assert.equal(f.writes.length, 0);
});

test('主线路中断后重试并切换配置的备用源，两条失败原因完整保留', async () => {
  const f = fixture(url => {
    if (url === primary) throw Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNRESET' } });
    return new Response('File size exceeded the configured limit of 20 MB.', { status: 403, statusText: 'Forbidden', headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }, { NAI_TAG_DATABASE_FALLBACK_URL: fallback, NAI_TAG_PROXY_URL: 'http://127.0.0.1:7897' });
  await assert.rejects(f.download('synthetic.sqlite'), error => {
    assert.match(error.message, /主线路（primary.invalid）：连接被远端中断（ECONNRESET）/);
    assert.match(error.message, /\n备用线路（fallback.invalid）：下载服务器返回 403 Forbidden：文件超过下载源的大小限制（20 MB）/);
    return true;
  });
  assert.deepEqual(f.calls.map(call => call.url), [primary, primary, primary, fallback]);
  assert.deepEqual(f.delays, [1500, 3000]);
  assert.equal(f.writes.length, 0);
  assert.equal(f.agents[0].closed, true);
});

test('主线路失败后备用源 304 保留现有词库，并使用备用源自己的校验值', async () => {
  const f = fixture(url => new Response(null, { status: url === primary ? 404 : 304 }), { NAI_TAG_DATABASE_FALLBACK_URL: fallback });
  assert.equal(await f.download('synthetic.sqlite'), null);
  assert.deepEqual(f.calls.map(call => call.url), [primary, fallback]);
  assert.equal(f.calls[1].options.headers['If-Modified-Since'], 'synthetic-date');
  assert.equal(f.calls[1].options.headers['If-None-Match'], undefined);
  assert.equal(f.writes.length, 0);
});

test('首次安装没有可复用清单时下载完整文件，不带旧缓存校验头', async () => {
  const f = fixture(() => new Response('new-dictionary'), {}, {});
  await f.download('synthetic.sqlite');
  assert.equal(f.calls[0].options.headers['If-None-Match'], undefined);
  assert.equal(f.calls[0].options.headers['If-Modified-Since'], undefined);
  assert.equal(f.writes.length, 1);
});

test('旧版 v7 清单不走 304 跳过，强制重新下载并生成 v8 词库', async () => {
  const f = fixture(() => new Response('new-v8-dictionary'), {}, { ...manifest, version: 7 });
  await f.download('synthetic.sqlite');
  assert.equal(f.calls[0].options.headers['If-None-Match'], undefined);
  assert.equal(f.calls[0].options.headers['If-Modified-Since'], undefined);
  assert.equal(f.writes.length, 1);
});

test('生成 v8 词库：保留无中文译名的画师与角色，跳过无译名普通词，并清洗中文下划线与括号空白', async () => {
  const workspace = createWorkspace('tag-dict-v8-');
  const dbPath = join(workspace, 'tag.sqlite');
  const outDir = join(workspace, 'tag-data');
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(`
      CREATE TABLE tags (
        name TEXT,
        category INTEGER,
        cn_name TEXT,
        post_count INTEGER
      );
    `);
    const insert = db.prepare('INSERT INTO tags (name, category, cn_name, post_count) VALUES (?, ?, ?, ?)');
    // 无中文译名：画师与角色必须保留
    insert.run('untranslated_artist', 1, null, 120);
    insert.run('blank_artist', 1, '   ', 80);
    insert.run('duchess_(elden_ring)', 4, null, 200);
    insert.run('new_char_empty_cn', 4, '', 50);
    // 无中文译名：普通/作品/元数据必须跳过
    insert.run('untranslated_general', 0, null, 5000);
    insert.run('underscore_only_general', 0, '___', 4000);
    insert.run('untranslated_copyright', 3, '', 3000);
    insert.run('untranslated_meta', 5, '   ', 2000);
    // 含原始下划线与括号空白的脏中文译名：应被清洗
    insert.run('mash_kyrielight', 4, '玛修·基列莱特（Fate/Grand_Order）', 21339);
    insert.run('elysia_(herrscher_of_human:_ego)_(honkai_impact)', 4, '爱莉希雅（herrscher_of_human:_ego）（崩坏3）', 4950);
    insert.run('hinoshita_kaho', 4, '日野下花帆（Love_Live!_莲之空女学院学园偶像俱乐部）', 9308);
    insert.run('viviana_(ex-voto)_(arknights)', 4, '薇薇安娜_多布罗斯拉瓦（ ex-voto）（明日方舟）', 13);
    insert.run('rust_(.flow)', 4, '锈（_.flow）', 21);
    insert.run('blue_eyes', 0, '蓝_眼睛', 9000);
    db.close();

    await execFileAsync(process.execPath, ['--no-warnings', join(projectRoot, 'scripts/update-tag-dictionary.mjs')], {
      env: {
        ...process.env,
        NAI_TAG_LOCAL_SOURCE: dbPath,
        NAI_TAG_DATA_DIR: outDir,
      },
    });

    const generatedManifest = JSON.parse(await readFile(join(outDir, 'manifest.json'), 'utf8'));
    assert.equal(generatedManifest.version, 8);
    assert.equal(generatedManifest.categoryCounts.artist, 2);
    assert.equal(generatedManifest.categoryCounts.character, 7);
    assert.equal(generatedManifest.categoryCounts.general, 1);
    assert.equal(generatedManifest.categoryCounts.copyright, 0);
    assert.equal(generatedManifest.categoryCounts.meta, 0);

    const charRecords = JSON.parse(await readFile(join(outDir, generatedManifest.characterSearchRecords), 'utf8'));
    const charByName = new Map(charRecords.map(([name, chinese, postCount]) => [name, { chinese, postCount }]));
    assert.deepEqual(charByName.get('duchess (elden ring)'), { chinese: '', postCount: 200 });
    assert.deepEqual(charByName.get('new char empty cn'), { chinese: '', postCount: 50 });
    assert.equal(charByName.get('mash kyrielight')?.chinese, '玛修·基列莱特（Fate/Grand Order）');
    assert.equal(charByName.get('elysia (herrscher of human: ego) (honkai impact)')?.chinese, '爱莉希雅（herrscher of human: ego）（崩坏3）');
    assert.equal(charByName.get('hinoshita kaho')?.chinese, '日野下花帆（Love Live! 莲之空女学院学园偶像俱乐部）');
    assert.equal(charByName.get('viviana (ex-voto) (arknights)')?.chinese, '薇薇安娜 多布罗斯拉瓦（ex-voto）（明日方舟）');
    assert.equal(charByName.get('rust (.flow)')?.chinese, '锈（.flow）');

    const artistNames = generatedManifest.popularArtists.map(entry => [entry[0], entry[1]]);
    assert.deepEqual(artistNames, [
      ['untranslated artist', ''],
      ['blank artist', ''],
    ]);

    // 空中文译名不应被写入任何 zh-shards 分片
    const zhShardFiles = await readdir(join(outDir, 'zh-shards'));
    const allZhEntries = [];
    for (const file of zhShardFiles) {
      allZhEntries.push(...JSON.parse(await readFile(join(outDir, 'zh-shards', file), 'utf8')));
    }
    assert.ok(allZhEntries.every(entry => entry[1] !== ''));
    assert.equal(allZhEntries.find(entry => entry[0] === 'blue eyes')?.[1], '蓝 眼睛');
  } finally {
    try { db.close(); } catch { /* already closed */ }
    removeWorkspace(workspace);
  }
});

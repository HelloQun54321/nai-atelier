import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractWranglerStorageKeys } from '../../scripts/check-staged.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => readFileSync(path.join(root, rel), 'utf8');

test('版本号在 package.json、package-lock.json、README.md 与酒馆扩展清单四处完全同步', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const readme = read('README.md');
  const bridge = JSON.parse(read('sillytavern-extension/npm-bridge/manifest.json'));
  const version = pkg.version;

  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(lock.version, version);
  assert.equal(lock.packages?.['']?.version, version);
  assert.ok(readme.includes(`version-${version}-`), `README.md 版本徽章与 package.json (${version}) 不一致`);
  assert.equal(bridge.version, version);
  assert.equal(bridge.js, `index.js?v=${version}`);
  assert.equal(bridge.css, `style.css?v=${version}`);
});

test('wrangler.toml 本地 D1/R2 存储定位键完整未损坏', () => {
  const keys = extractWranglerStorageKeys(read('wrangler.toml'));
  assert.ok(keys.includes('binding=DB'));
  assert.ok(keys.includes('database_name=nai-db'));
  assert.ok(keys.includes('database_id=04b0c4f6-8b3b-4e1d-a880-2dfe4f7d75f7'));
  assert.ok(keys.includes('binding=BUCKET'));
  assert.ok(keys.includes('bucket_name=nai-assets'));
});

test('正式测试全部集中在 tests/ 目录，源码目录无散落测试文件', () => {
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, windowsHide: true })
    .toString('utf8')
    .split('\0')
    .filter(Boolean);
  const misplaced = tracked.filter(file => /(?:^|\/)[^/]+\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(file) && !file.startsWith('tests/'));
  assert.deepEqual(misplaced, []);
});

test('docs/THEME_AI_PROMPT.md 与 services/themeDetails.ts 数值字段清单保持同步且不再引导按明暗覆盖 accentColor', () => {
  const themeDetailsSource = read('services/themeDetails.ts');
  const promptDoc = read('docs/THEME_AI_PROMPT.md');
  const blockMatch = themeDetailsSource.match(/export const THEME_DETAIL_NUMBERS = \{([\s\S]*?)\} as const;/);
  assert.ok(blockMatch, '未找到 THEME_DETAIL_NUMBERS 定义');
  const numericFields = [...blockMatch[1].matchAll(/^\s*([a-zA-Z0-9_]+)\s*:/gm)].map(match => match[1]);
  assert.ok(numericFields.length >= 20);
  for (const field of numericFields) {
    assert.ok(promptDoc.includes(field), `docs/THEME_AI_PROMPT.md 缺少 themeDetails.ts 数值字段：${field}`);
  }
  assert.doesNotMatch(promptDoc, /可逐字段覆盖上述数字参数及 accentColor/);
});

test('内置创作助手固定系统前缀已去重并受字节上限保护', () => {
  const agentScript = read('scripts/prompt-agent.mjs');
  const projectAgent = read('PROJECT_AGENT.md');
  const baseMatch = agentScript.match(/const baseSystemPrompt = `([\s\S]*?)`;/);
  assert.ok(baseMatch, '未找到 baseSystemPrompt');
  const baseText = baseMatch[1];
  // 防止出现重复编号（例如历史遗留的两条 "10."）
  const numbers = [...baseText.matchAll(/^(\d+(?:\.\d+)?)\.\s/gm)].map(m => m[1]);
  assert.equal(new Set(numbers).size, numbers.length, `baseSystemPrompt 存在重复规则编号：${numbers.join(', ')}`);
  // 控制常驻系统指令体量，避免重复注入浪费用户每轮 Token
  const totalBytes = Buffer.byteLength(baseText, 'utf8') + Buffer.byteLength(projectAgent, 'utf8');
  assert.ok(totalBytes <= 10500, `baseSystemPrompt + PROJECT_AGENT.md 体量 (${totalBytes} B) 超出 10500 B 上限`);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { projectRoot, workspace } from '../support/node-environment.mjs';

const preferences = join(workspace, 'local-data', 'storage-preferences.json');
const initialize = () => promisify(execFile)(process.execPath, [join(projectRoot, 'scripts/docker-init.mjs')], { cwd: workspace });
const readPreferences = async () => JSON.parse(await readFile(preferences, 'utf8'));

test('Docker 首次启动统一词库目录，重复启动保留原有偏好与自定义缓存位置', async () => {
  await initialize();
  assert.deepEqual(await readPreferences(), { resourceLayout: 'unified' });
  for (const saved of [{ exportMode: 'download' }, { resourceLayout: 'legacy' }, { cacheDir: '/custom-cache' }]) {
    await writeFile(preferences, JSON.stringify(saved));
    await initialize();
    await initialize();
    assert.deepEqual(await readPreferences(), saved.exportMode ? { ...saved, resourceLayout: 'unified' } : saved);
  }
});

test('Docker 遇到格式错误的存储配置时停止，保留原文件', async () => {
  await writeFile(preferences, '[]');
  await assert.rejects(initialize(), /存储配置格式无效/);
  assert.deepEqual(await readPreferences(), []);
});

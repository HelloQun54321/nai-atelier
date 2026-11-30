import { workspace } from '../support/node-environment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  formatBackupTimestamp,
  parseBackupNameDate,
  collectFilesRecursive,
  scanDirStats,
  listBackups,
  LocalBackupService,
  saveBackupConfig,
  getBackupConfig,
  isSkippedBackupFile,
  isSqliteMainFile,
} from '../../scripts/local-backup.mjs';

test('formatBackupTimestamp 格式化时间戳', () => {
  const date = new Date(2026, 7, 27, 21, 30, 45); // 2026-08-27 21:30:45
  const formatted = formatBackupTimestamp(date);
  assert.equal(formatted, '20260827-213045');
});

test('parseBackupNameDate 支持多种历史命名格式', () => {
  const iso1 = parseBackupNameDate('20260827-211945');
  const d1 = new Date(iso1);
  assert.equal(d1.getFullYear(), 2026);
  assert.equal(d1.getMonth(), 7); // 8月
  assert.equal(d1.getDate(), 27);
  assert.equal(d1.getHours(), 21);
  assert.equal(d1.getMinutes(), 19);

  const iso2 = parseBackupNameDate('2026-07-14-015703');
  const d2 = new Date(iso2);
  assert.equal(d2.getFullYear(), 2026);
  assert.equal(d2.getMonth(), 6); // 7月
  assert.equal(d2.getDate(), 14);

  const iso3 = parseBackupNameDate('2026-08-20-attribution-cleanup');
  const d3 = new Date(iso3);
  assert.equal(d3.getFullYear(), 2026);
  assert.equal(d3.getMonth(), 7); // 8月
  assert.equal(d3.getDate(), 20);
});

test('collectFilesRecursive 与 scanDirStats 递归扫描统计', async () => {
  const tempDir = await mkdtemp(join(tmpdir(), 'nai-backup-test-'));
  try {
    await mkdir(join(tempDir, 'sub'), { recursive: true });
    await writeFile(join(tempDir, 'file1.txt'), 'hello');
    await writeFile(join(tempDir, 'sub', 'file2.txt'), 'world!!!');

    const files = await collectFilesRecursive(tempDir);
    assert.equal(files.length, 2);

    const stats = await scanDirStats(tempDir);
    assert.equal(stats.fileCount, 2);
    assert.equal(stats.totalBytes, 5 + 8);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('listBackups 扫描历史备份并按时间倒序排列', async () => {
  const tempDir = await mkdtemp(join(tmpdir(), 'nai-backup-list-test-'));
  try {
    const b1 = join(tempDir, '20260627-041244');
    const b2 = join(tempDir, '20260827-211945');
    const bZip = join(tempDir, 'NaiPromptManager-full-20260731-051444.zip');

    await mkdir(join(b1, 'local-data'), { recursive: true });
    await writeFile(join(b1, 'local-data', 'test.db'), 'data1');

    await mkdir(join(b2, 'local-data'), { recursive: true });
    await writeFile(join(b2, 'local-data', 'test.db'), 'data2');
    await writeFile(join(b2, 'backup-metadata.json'), JSON.stringify({
      createdAt: '2026-08-27T21:19:45.000Z',
      fileCount: 1,
      totalBytes: 5,
      label: '手动测试',
      appVersion: '0.1.0',
    }));

    await writeFile(bZip, 'zip-content');

    const list = await listBackups(tempDir);
    assert.equal(list.length, 3);
    assert.equal(list[0].name, '20260827-211945');
    assert.equal(list[0].hasLocalData, true);
    assert.equal(list[0].label, '手动测试');
    assert.equal(list[1].name, 'NaiPromptManager-full-20260731-051444.zip');
    assert.equal(list[1].type, 'zip');
    assert.equal(list[2].name, '20260627-041244');
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('LocalBackupService 执行备份并生成完整副本与元数据', async () => {
  const sourceTemp = await mkdtemp(join(tmpdir(), 'nai-backup-src-'));
  const targetTemp = await mkdtemp(join(tmpdir(), 'nai-backup-dst-'));
  try {
    // 准备模拟 sourceDir
    await mkdir(join(sourceTemp, 'v3', 'd1'), { recursive: true });
    await writeFile(join(sourceTemp, 'v3', 'd1', 'nai.sqlite'), 'sqlite-test-data');
    await writeFile(join(sourceTemp, 'cloud-queue.json'), '{"enabled":true}');

    const service = new LocalBackupService({ sourceDir: sourceTemp });
    assert.equal(service.status.running, false);

    const result = await service.startBackup({
      targetDir: targetTemp,
      label: '单元测试',
      appVersion: '1.0.0',
    });

    assert.equal(result.status, 'started');
    assert.equal(service.status.running, true);

    // 尝试在运行中再次启动，应抛出 409
    await assert.rejects(
      async () => service.startBackup({ targetDir: targetTemp }),
      { status: 409 }
    );

    // 等待备份完成
    while (service.status.running) {
      await new Promise(r => setTimeout(r, 20));
    }

    assert.equal(service.status.phase, 'completed');
    assert.equal(service.status.error, null);
    assert.equal(service.status.progress.copiedFiles, 2);

    // 验证目标目录结构
    const backupFolder = service.status.currentBackup.path;
    const copiedSqlite = await readFile(join(backupFolder, 'local-data', 'v3', 'd1', 'nai.sqlite'), 'utf8');
    assert.equal(copiedSqlite, 'sqlite-test-data');

    const metadata = JSON.parse(await readFile(join(backupFolder, 'backup-metadata.json'), 'utf8'));
    assert.equal(metadata.label, '单元测试');
    assert.equal(metadata.appVersion, '1.0.0');
    assert.equal(metadata.fileCount, 2);
  } finally {
    await rm(sourceTemp, { recursive: true, force: true });
    await rm(targetTemp, { recursive: true, force: true });
  }
});

test('LocalBackupService.deleteBackup 正常删除备份存档并进行边界防护', async () => {
  const targetTemp = await mkdtemp(join(tmpdir(), 'nai-backup-delete-test-'));
  const configTemp = join(targetTemp, 'backup-config.json');
  // 默认配置也属于合成工作区，用它验证自定义配置不会误写默认配置。
  const defaultConfig = join(workspace, 'local-data', 'backup-config.json');
  const defaultContents = JSON.stringify({ targetDir: join(workspace, 'other-target') });
  try {
    await writeFile(defaultConfig, defaultContents);
    const backup1 = join(targetTemp, '20260901-114734');
    await mkdir(join(backup1, 'local-data'), { recursive: true });
    await writeFile(join(backup1, 'backup-metadata.json'), '{}');

    // 写入临时配置指向 targetTemp，传入独立 configTemp 绝不触碰真实配置文件
    await saveBackupConfig({ targetDir: targetTemp }, configTemp);
    const loadedTempConfig = await getBackupConfig(configTemp);
    assert.equal(loadedTempConfig.targetDir, targetTemp);

    const service = new LocalBackupService({ configFile: configTemp });
    assert.equal(await service.getTargetDir(), targetTemp);

    // 1. 非法名称防护
    await assert.rejects(async () => service.deleteBackup('../evil'), { status: 400 });
    await assert.rejects(async () => service.deleteBackup('..'), { status: 400 });
    await assert.rejects(async () => service.deleteBackup(''), { status: 400 });

    // 2. 不存在的存档
    await assert.rejects(async () => service.deleteBackup('non-existent-backup'), { status: 404 });

    // 3. 正常删除
    const result = await service.deleteBackup('20260901-114734');
    assert.equal(result.success, true);
    assert.equal(result.name, '20260901-114734');

    // 验证目录已被物理删除
    const list = await listBackups(targetTemp);
    assert.equal(list.length, 0);

    // 4. 运行中禁止删除
    service.status.running = true;
    await assert.rejects(async () => service.deleteBackup('any-name'), { status: 400 });
    service.status.running = false;
    assert.equal(await readFile(defaultConfig, 'utf8'), defaultContents);
  } finally {
    await rm(targetTemp, { recursive: true, force: true });
  }
});

test('LocalBackupService 扫描缓存命中并在后台复制失败时记录错误状态', async () => {
  const sourceTemp = await mkdtemp(join(tmpdir(), 'nai-backup-cache-src-'));
  const targetTemp = await mkdtemp(join(tmpdir(), 'nai-backup-cache-dst-'));
  try {
    await mkdir(join(sourceTemp, 'nested', 'deep'), { recursive: true });
    await writeFile(join(sourceTemp, 'nested', 'deep', 'a.txt'), 'abc');

    const service = new LocalBackupService({ sourceDir: sourceTemp, targetDir: targetTemp, sourceStatsCacheTtlMs: 60_000 });
    const first = await service.getStatus();
    assert.equal(first.sourceStats.fileCount, 1);
    assert.equal(first.sourceStats.totalBytes, 3);

    // TTL 内再次读取命中缓存，不重复全盘 stat
    await writeFile(join(sourceTemp, 'b.txt'), '12345');
    const cached = await service.getStatus();
    assert.equal(cached.sourceStats.fileCount, 1);

    // 传入一个已存在的普通文件作为 targetDir，触发后台 mkdir 失败
    const blockingFile = join(targetTemp, 'not-a-dir');
    await writeFile(blockingFile, 'block');
    await service.startBackup({ targetDir: blockingFile });
    while (service.status.running) {
      await new Promise(r => setTimeout(r, 20));
    }

    assert.equal(service.status.phase, 'error');
    assert.equal(service.status.running, false);
    assert.ok(service.status.error);
    assert.ok(service.status.finishedAt);
  } finally {
    await rm(sourceTemp, { recursive: true, force: true });
    await rm(targetTemp, { recursive: true, force: true });
  }
});

test('LocalBackupService 热备份跳过 sqlite-shm 与 .tmp，并与 sqlite 主库配对复制实时 -wal', async () => {
  const sourceTemp = await mkdtemp(join(tmpdir(), 'nai-backup-wal-src-'));
  const targetTemp = await mkdtemp(join(tmpdir(), 'nai-backup-wal-dst-'));
  try {
    assert.equal(isSkippedBackupFile('v3/d1/main.sqlite-shm'), true);
    assert.equal(isSkippedBackupFile('v3/d1/main.sqlite-wal'), true);
    assert.equal(isSkippedBackupFile('v3/d1/main.sqlite-journal'), true);
    assert.equal(isSkippedBackupFile('storage-preferences.json.123.tmp'), true);
    assert.equal(isSkippedBackupFile('v3/d1/main.sqlite'), false);
    assert.equal(isSqliteMainFile('v3/d1/main.sqlite'), true);
    assert.equal(isSqliteMainFile('cloud-queue.json'), false);

    const d1Dir = join(sourceTemp, 'v3', 'd1');
    await mkdir(d1Dir, { recursive: true });
    await writeFile(join(d1Dir, 'main.sqlite'), 'sqlite-main');
    await writeFile(join(d1Dir, 'main.sqlite-shm'), 'ephemeral-shm');
    await writeFile(join(d1Dir, 'main.sqlite-wal'), 'wal-delta');
    await writeFile(join(sourceTemp, 'storage.json.abc.tmp'), 'temp-write');
    await writeFile(join(sourceTemp, 'config.json'), '{"ok":true}');

    const service = new LocalBackupService({ sourceDir: sourceTemp });
    await service.startBackup({ targetDir: targetTemp, appVersion: '1.262.3' });
    while (service.status.running) {
      await new Promise(r => setTimeout(r, 20));
    }

    assert.equal(service.status.phase, 'completed');
    assert.equal(service.status.error, null);

    const backupDataDir = join(service.status.currentBackup.path, 'local-data');
    assert.equal(await readFile(join(backupDataDir, 'v3', 'd1', 'main.sqlite'), 'utf8'), 'sqlite-main');
    assert.equal(await readFile(join(backupDataDir, 'v3', 'd1', 'main.sqlite-wal'), 'utf8'), 'wal-delta');
    assert.equal(await readFile(join(backupDataDir, 'config.json'), 'utf8'), '{"ok":true}');

    // -shm 与 .tmp 不应被复制
    await assert.rejects(() => readFile(join(backupDataDir, 'v3', 'd1', 'main.sqlite-shm')), { code: 'ENOENT' });
    await assert.rejects(() => readFile(join(backupDataDir, 'storage.json.abc.tmp')), { code: 'ENOENT' });

    const metadata = JSON.parse(await readFile(join(service.status.currentBackup.path, 'backup-metadata.json'), 'utf8'));
    assert.equal(metadata.fileCount, 3);
  } finally {
    await rm(sourceTemp, { recursive: true, force: true });
    await rm(targetTemp, { recursive: true, force: true });
  }
});

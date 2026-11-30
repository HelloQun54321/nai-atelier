import { spawn, execFile as nodeExecFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { platform } from 'node:os';
import { basename, dirname, isAbsolute, join, normalize, relative, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFile = promisify(nodeExecFile);
const IS_WINDOWS = platform() === 'win32';
const SQLITE_MAIN_RE = /\.(?:sqlite|sqlite3|db)$/i;
const SQLITE_TRANSIENT_RE = /\.(?:sqlite|sqlite3|db)-(?:shm|wal|journal)$/i;
const TEMP_FILE_RE = /\.tmp$/i;
const RETRYABLE_COPY_CODES = new Set(['EBUSY', 'EPERM', 'EACCES']);

/** 判断是否为热备份阶段不应独立复制的 SQLite 临时伴生文件或原子写入暂存文件 */
export function isSkippedBackupFile(relativePath) {
  const name = basename(relativePath);
  return SQLITE_TRANSIENT_RE.test(name) || TEMP_FILE_RE.test(name);
}

/** 判断是否为 SQLite 主库文件（备份时需与其最新 -wal / -journal 紧邻配对复制） */
export function isSqliteMainFile(relativePath) {
  return SQLITE_MAIN_RE.test(basename(relativePath));
}

async function copyFileWithRetry(src, dest, maxAttempts = 4) {
  for (let attempt = 1; ; attempt++) {
    try {
      await copyFile(src, dest);
      return;
    } catch (error) {
      if (!RETRYABLE_COPY_CODES.has(error?.code) || attempt >= maxAttempts) throw error;
      await new Promise(resolve => setTimeout(resolve, 100 * attempt));
    }
  }
}

/** 默认备份路径 */
export const DEFAULT_BACKUP_DIR = process.env.NAI_PACKAGED === '1' && process.env.NAI_BACKUP_DEFAULT_DIR ? resolve(process.env.NAI_BACKUP_DEFAULT_DIR) : IS_WINDOWS ? 'D:\\NaiPromptManager-Backups' : resolve(process.cwd(), '..', 'NaiPromptManager-Backups');
export const DEFAULT_BACKUP_CONFIG_FILE = join(process.cwd(), 'local-data', 'backup-config.json');
export const BACKUP_CONFIG_FILE = DEFAULT_BACKUP_CONFIG_FILE;

/**
 * 格式化时间戳为 YYYYMMDD-HHmmss
 * @param {Date} date
 */
export function formatBackupTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `${y}${m}${d}-${hh}${mm}${ss}`;
}

/**
 * 解析目录名或文件名中的时间
 * @param {string} name
 * @param {Date} fallbackDate
 */
export function parseBackupNameDate(name, fallbackDate = new Date()) {
  // 匹配 20260827-211945 或 NaiPromptManager-full-20260731-051444.zip
  const m1 = name.match(/(?:^|[^\d])(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/);
  if (m1) {
    const [, y, m, d, hh, mm, ss] = m1;
    const date = new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  // 匹配 2026-06-27-041244
  const m2 = name.match(/(?:^|[^\d])(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})/);
  if (m2) {
    const [, y, m, d, hh, mm, ss] = m2;
    const date = new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  // 匹配 2026-08-20
  const m3 = name.match(/(?:^|[^\d])(\d{4})-(\d{2})-(\d{2})/);
  if (m3) {
    const [, y, m, d] = m3;
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return fallbackDate.toISOString();
}

/**
 * 读取备份配置
 * @param {string} [configFile]
 */
export async function getBackupConfig(configFile = DEFAULT_BACKUP_CONFIG_FILE) {
  try {
    const content = await readFile(configFile, 'utf8');
    const parsed = JSON.parse(content);
    if (parsed && typeof parsed.targetDir === 'string' && parsed.targetDir.trim()) {
      return {
        targetDir: normalize(parsed.targetDir.trim()),
      };
    }
  } catch {
    // 默认值
  }
  return {
    targetDir: DEFAULT_BACKUP_DIR,
  };
}

/**
 * 保存备份配置
 * @param {{ targetDir: string }} config
 * @param {string} [configFile]
 */
export async function saveBackupConfig(config, configFile = DEFAULT_BACKUP_CONFIG_FILE) {
  const targetDir = String(config?.targetDir || '').trim();
  if (!targetDir) throw new Error('备份目标目录不能为空');
  if (!isAbsolute(targetDir)) throw new Error('备份目标目录必须为绝对路径');

  const normalized = normalize(targetDir);
  const localDataDir = normalize(join(process.cwd(), 'local-data'));
  if (normalized === localDataDir || normalized.startsWith(localDataDir + '\\') || normalized.startsWith(localDataDir + '/')) {
    throw new Error('备份目标目录不能设置在 local-data 保护区内部');
  }

  await mkdir(dirname(configFile), { recursive: true });
  await writeFile(configFile, JSON.stringify({ targetDir: normalized }, null, 2), 'utf8');
  return { targetDir: normalized };
}

/**
 * 递归收集目录下的所有文件信息（使用显式栈迭代，避免超大目录展开参数触发调用栈溢出）
 * @param {string} dir
 * @param {string} baseDir
 * @returns {Promise<Array<{ absolutePath: string, relativePath: string, size: number }>>}
 */
export async function collectFilesRecursive(dir, baseDir = dir) {
  const results = [];
  if (!existsSync(dir)) return results;

  const dirs = [dir];
  while (dirs.length > 0) {
    const currentDir = dirs.pop();
    const entries = await readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name);
      if (entry.isDirectory()) {
        dirs.push(fullPath);
      } else if (entry.isFile()) {
        try {
          const fileStat = await stat(fullPath);
          results.push({
            absolutePath: fullPath,
            relativePath: relative(baseDir, fullPath),
            size: fileStat.size,
          });
        } catch {
          // 忽略无法读取的文件
        }
      }
    }
  }
  return results;
}

/**
 * 快速扫描目录大小和文件数
 * @param {string} dir
 * @returns {Promise<{ fileCount: number, totalBytes: number }>}
 */
export async function scanDirStats(dir) {
  let fileCount = 0;
  let totalBytes = 0;
  if (!existsSync(dir)) return { fileCount, totalBytes };

  const dirs = [dir];
  while (dirs.length > 0) {
    const currentDir = dirs.pop();
    try {
      const entries = await readdir(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = join(currentDir, entry.name);
        if (entry.isDirectory()) {
          dirs.push(fullPath);
        } else if (entry.isFile()) {
          try {
            const fileStat = await stat(fullPath);
            fileCount += 1;
            totalBytes += fileStat.size;
          } catch {}
        }
      }
    } catch {}
  }

  return { fileCount, totalBytes };
}

/**
 * 扫描历史备份列表
 * @param {string} targetDir
 * @returns {Promise<Array<object>>}
 */
export async function listBackups(targetDir) {
  if (!targetDir || !existsSync(targetDir)) return [];

  const items = [];
  try {
    const entries = await readdir(targetDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(targetDir, entry.name);
      try {
        const fileStat = await stat(fullPath);
        if (entry.isDirectory()) {
          const metadataPath = join(fullPath, 'backup-metadata.json');
          const hasMetadata = existsSync(metadataPath);
          let metadata = null;
          if (hasMetadata) {
            try {
              metadata = JSON.parse(await readFile(metadataPath, 'utf8'));
            } catch {}
          }

          const hasLocalData = existsSync(join(fullPath, 'local-data'));
          let fileCount = metadata?.fileCount || 0;
          let totalBytes = metadata?.totalBytes || 0;

          // 若无元数据且是 local-data 备份，做轻量统计（或已记录）
          if (!metadata) {
            const stats = await scanDirStats(fullPath);
            fileCount = stats.fileCount;
            totalBytes = stats.totalBytes;
          }

          items.push({
            name: entry.name,
            path: fullPath,
            type: 'directory',
            hasLocalData,
            createdAt: metadata?.createdAt || parseBackupNameDate(entry.name, fileStat.birthtime || fileStat.mtime),
            mtime: fileStat.mtime.toISOString(),
            fileCount,
            totalBytes,
            label: metadata?.label || '',
            appVersion: metadata?.appVersion || '',
          });
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.zip')) {
          items.push({
            name: entry.name,
            path: fullPath,
            type: 'zip',
            hasLocalData: true,
            createdAt: parseBackupNameDate(entry.name, fileStat.birthtime || fileStat.mtime),
            mtime: fileStat.mtime.toISOString(),
            fileCount: 0,
            totalBytes: fileStat.size,
            label: '',
            appVersion: '',
          });
        }
      } catch {
        // 忽略单项读取失败
      }
    }
  } catch {
    return [];
  }

  // 按创建时间倒序排列
  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return items;
}

/**
 * 唤起系统资源管理器打开指定路径
 * @param {string} targetPath
 */
export async function openInExplorer(targetPath) {
  if (!targetPath || !existsSync(targetPath)) {
    throw new Error('目标路径不存在');
  }
  // 系统默认处理器会直接运行可执行文件或脚本，这里只允许打开现有目录。
  if (!isAbsolute(targetPath) || !(await stat(targetPath)).isDirectory()) {
    throw new Error('只能打开现有目录');
  }

  const normalized = normalize(targetPath);
  if (IS_WINDOWS) {
    // Windows 下使用 explorer
    spawn('explorer.exe', [normalized], { detached: true, stdio: 'ignore' }).unref();
    return { success: true, platform: 'win32', path: normalized };
  }
  if (platform() === 'darwin') {
    spawn('open', [normalized], { detached: true, stdio: 'ignore' }).unref();
    return { success: true, platform: 'darwin', path: normalized };
  }
  spawn('xdg-open', [normalized], { detached: true, stdio: 'ignore' }).unref();
  return { success: true, platform: 'linux', path: normalized };
}

/**
 * 本地数据备份管理器单例
 */
export class LocalBackupService {
  constructor({
    sourceDir = join(process.cwd(), 'local-data'),
    configFile = DEFAULT_BACKUP_CONFIG_FILE,
    targetDir = null,
    sourceStatsCacheTtlMs = 30_000,
  } = {}) {
    this.sourceDir = normalize(sourceDir);
    this.configFile = configFile;
    this.customTargetDir = targetDir ? normalize(targetDir) : null;
    this.sourceStatsCacheTtlMs = sourceStatsCacheTtlMs;
    this._cachedSourceStats = null;
    this._cachedSourceStatsAt = 0;
    this._sourceStatsPromise = null;
    this.status = {
      running: false,
      phase: 'idle', // 'idle' | 'scanning' | 'copying' | 'completed' | 'error'
      startedAt: null,
      finishedAt: null,
      error: null,
      progress: {
        copiedFiles: 0,
        totalFiles: 0,
        copiedBytes: 0,
        totalBytes: 0,
        currentItem: '',
        percent: 0,
      },
      currentBackup: null,
      lastBackup: null,
    };
  }

  /**
   * 带短 TTL 缓存与并发合并的源目录统计，避免前端轮询反复全盘 stat
   * @private
   */
  async _getSourceStats() {
    if (!existsSync(this.sourceDir)) return { fileCount: 0, totalBytes: 0 };
    const now = Date.now();
    if (this._cachedSourceStats && now - this._cachedSourceStatsAt < this.sourceStatsCacheTtlMs) {
      return this._cachedSourceStats;
    }
    if (!this._sourceStatsPromise) {
      this._sourceStatsPromise = scanDirStats(this.sourceDir)
        .then(stats => {
          this._cachedSourceStats = stats;
          this._cachedSourceStatsAt = Date.now();
          return stats;
        })
        .finally(() => {
          this._sourceStatsPromise = null;
        });
    }
    return this._sourceStatsPromise;
  }

  /**
   * 解析目标备份目录
   */
  async getTargetDir() {
    if (this.customTargetDir) return this.customTargetDir;
    const config = await getBackupConfig(this.configFile);
    return config.targetDir;
  }

  /**
   * 获取当前备份服务综合状态
   */
  async getStatus() {
    const targetDir = await this.getTargetDir();
    const targetDirExists = existsSync(targetDir);

    let backups = [];
    if (targetDirExists) {
      backups = await listBackups(targetDir);
    }

    // 获取当前 local-data 统计（空闲走短缓存，扫描中沿用上次统计避免闪回 0 B）
    let sourceStats = null;
    if (!this.status.running && existsSync(this.sourceDir)) {
      sourceStats = await this._getSourceStats();
    } else if (this.status.running && this.status.progress.totalFiles === 0 && this._cachedSourceStats) {
      sourceStats = this._cachedSourceStats;
    }

    return {
      ...this.status,
      targetDir,
      targetDirExists,
      sourceDir: this.sourceDir,
      sourceStats: sourceStats || {
        fileCount: this.status.progress.totalFiles,
        totalBytes: this.status.progress.totalBytes,
      },
      backups,
    };
  }

  /**
   * 启动一次数据备份任务
   * @param {object} options
   * @param {string} [options.label] - 备份备注
   * @param {string} [options.targetDir] - 自定义目标目录
   * @param {string} [options.appVersion] - 应用版本号
   */
  async startBackup({ label = '', targetDir = '', appVersion = '' } = {}) {
    if (this.status.running) {
      const error = new Error('已有备份任务正在进行中');
      error.status = 409;
      throw error;
    }

    if (!existsSync(this.sourceDir)) {
      const error = new Error(`源数据目录不存在: ${this.sourceDir}`);
      error.status = 404;
      throw error;
    }

    const defaultTargetDir = await this.getTargetDir();
    const destinationDir = normalize((targetDir || defaultTargetDir).trim());
    if (!isAbsolute(destinationDir)) {
      const error = new Error('备份目标目录必须为绝对路径');
      error.status = 400;
      throw error;
    }

    // 防止目标在 sourceDir 内部
    if (destinationDir === this.sourceDir || destinationDir.startsWith(this.sourceDir + '\\') || destinationDir.startsWith(this.sourceDir + '/')) {
      const error = new Error('备份目标目录不能设置在 local-data 内部');
      error.status = 400;
      throw error;
    }

    const trimmedLabel = String(label || '').trim().replace(/[\\/:*?"<>|]/g, '_').slice(0, 30);
    const timestamp = formatBackupTimestamp();
    const folderName = trimmedLabel ? `${timestamp}-${trimmedLabel}` : timestamp;
    const backupFolderPath = join(destinationDir, folderName);
    const backupLocalDataPath = join(backupFolderPath, 'local-data');

    // 初始化状态
    this.status = {
      running: true,
      phase: 'scanning',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      error: null,
      progress: {
        copiedFiles: 0,
        totalFiles: 0,
        copiedBytes: 0,
        totalBytes: 0,
        currentItem: '正在扫描待备份文件...',
        percent: 0,
      },
      currentBackup: {
        name: folderName,
        path: backupFolderPath,
        label: trimmedLabel,
        createdAt: new Date().toISOString(),
        appVersion,
      },
      lastBackup: this.status.lastBackup,
    };

    // 异步执行，不阻塞当前 HTTP 响应
    this._runBackupTask({ backupFolderPath, backupLocalDataPath, folderName, trimmedLabel, appVersion }).catch(err => {
      console.error('[Backup] 执行异常:', err);
    });

    return {
      status: 'started',
      backup: this.status.currentBackup,
    };
  }

  /**
   * 后台执行备份的核心流程
   * @private
   */
  async _runBackupTask({ backupFolderPath, backupLocalDataPath, folderName, trimmedLabel, appVersion }) {
    try {
      // 1. 扫描源目录中的所有文件（跳过 -shm / -wal / -journal 与 .tmp 临时文件；SQLite 主库排到最后与实时 -wal 配对复制）
      const rawFiles = await collectFilesRecursive(this.sourceDir);
      const regularFiles = [];
      const sqliteFiles = [];
      for (const file of rawFiles) {
        if (isSkippedBackupFile(file.relativePath)) continue;
        if (isSqliteMainFile(file.relativePath)) sqliteFiles.push(file);
        else regularFiles.push(file);
      }
      const files = [...regularFiles, ...sqliteFiles];
      let totalFiles = files.length;
      let totalBytes = files.reduce((acc, cur) => acc + cur.size, 0);

      this.status.progress.totalFiles = totalFiles;
      this.status.progress.totalBytes = totalBytes;
      this._cachedSourceStats = { fileCount: totalFiles, totalBytes };
      this._cachedSourceStatsAt = Date.now();
      this.status.phase = 'copying';

      // 2. 创建目标目录
      await mkdir(backupLocalDataPath, { recursive: true });

      // 3. 递归复制每个文件（对目标目录去重，避免海量同目录文件反复 mkdir）
      const createdDirs = new Set([backupLocalDataPath]);
      let copiedFiles = 0;
      let copiedBytes = 0;
      let skippedFiles = 0;

      for (const file of files) {
        const destFile = join(backupLocalDataPath, file.relativePath);
        const destDir = dirname(destFile);

        if (!createdDirs.has(destDir)) {
          await mkdir(destDir, { recursive: true });
          createdDirs.add(destDir);
        }
        try {
          await copyFileWithRetry(file.absolutePath, destFile);
        } catch (copyError) {
          // 源文件在长时间热备份途中被正常删除时跳过，不回滚已复制的大批量文件；目标端错误仍严格失败
          if (copyError?.code === 'ENOENT' && !existsSync(file.absolutePath) && existsSync(destDir)) {
            skippedFiles += 1;
            totalFiles = Math.max(copiedFiles, totalFiles - 1);
            totalBytes = Math.max(copiedBytes, totalBytes - file.size);
            this.status.progress.totalFiles = totalFiles;
            this.status.progress.totalBytes = totalBytes;
            continue;
          }
          throw copyError;
        }

        copiedFiles += 1;
        copiedBytes += file.size;

        // SQLite 主库复制完毕后立刻配对复制当前存在的 -wal / -journal（不复制纯内存索引 -shm）
        if (isSqliteMainFile(file.relativePath)) {
          for (const suffix of ['-wal', '-journal']) {
            const sidecarSrc = `${file.absolutePath}${suffix}`;
            const sidecarDest = `${destFile}${suffix}`;
            if (!existsSync(sidecarSrc)) continue;
            try {
              await copyFileWithRetry(sidecarSrc, sidecarDest);
              const sidecarStat = await stat(sidecarDest).catch(() => null);
              if (sidecarStat) {
                copiedFiles += 1;
                totalFiles += 1;
                copiedBytes += sidecarStat.size;
                totalBytes += sidecarStat.size;
              }
            } catch (sidecarError) {
              if (sidecarError?.code === 'ENOENT' && !existsSync(sidecarSrc) && existsSync(destDir)) {
                await rm(sidecarDest, { force: true }).catch(() => {});
                continue;
              }
              throw sidecarError;
            }
          }
        }

        this.status.progress.totalFiles = totalFiles;
        this.status.progress.totalBytes = totalBytes;
        this.status.progress.copiedFiles = copiedFiles;
        this.status.progress.copiedBytes = copiedBytes;
        this.status.progress.currentItem = file.relativePath;
        this.status.progress.percent = totalBytes > 0 ? Math.min(100, Math.round((copiedBytes / totalBytes) * 100)) : 100;
      }

      // 4. 写入元数据
      const metadata = {
        createdAt: new Date().toISOString(),
        folderName,
        label: trimmedLabel,
        appVersion,
        fileCount: copiedFiles,
        totalBytes: copiedBytes,
        ...(skippedFiles > 0 ? { skippedFiles } : {}),
        sourceDir: this.sourceDir,
      };
      await writeFile(join(backupFolderPath, 'backup-metadata.json'), JSON.stringify(metadata, null, 2), 'utf8');

      // 5. 完成
      const finishedAt = new Date().toISOString();
      this.status.running = false;
      this.status.phase = 'completed';
      this.status.finishedAt = finishedAt;
      this.status.lastBackup = {
        ...this.status.currentBackup,
        fileCount: copiedFiles,
        totalBytes: copiedBytes,
        finishedAt,
      };
      this.status.progress.percent = 100;
      this.status.progress.currentItem = '备份完成';
    } catch (error) {
      this.status.running = false;
      this.status.phase = 'error';
      this.status.error = error instanceof Error ? error.message : '备份过程中发生未知错误';
      this.status.finishedAt = new Date().toISOString();
      this.status.progress.currentItem = `备份失败: ${this.status.error}`;
      // 出现严重错误时，尝试清理未完成的临时目录
      try {
        if (existsSync(backupFolderPath)) {
          await rm(backupFolderPath, { recursive: true, force: true });
        }
      } catch {}
    }
  }

  /**
   * 删除指定的历史备份存档
   * @param {string} name
   */
  async deleteBackup(name) {
    if (this.status.running) {
      const error = new Error('正在执行备份任务，无法删除历史存档');
      error.status = 400;
      throw error;
    }

    const trimmedName = String(name || '').trim();
    if (!trimmedName || !/^[a-zA-Z0-9_\-. ]+$/.test(trimmedName) || trimmedName === '.' || trimmedName === '..') {
      const error = new Error('无效的备份名称');
      error.status = 400;
      throw error;
    }

    const targetDir = resolve(await this.getTargetDir());
    const backupPath = resolve(targetDir, trimmedName);

    // 严格安全校验：必须是 targetDir 的直接子项，且严禁触碰 local-data 与项目根目录
    if (dirname(backupPath) !== targetDir) {
      const error = new Error('非法路径访问');
      error.status = 403;
      throw error;
    }

    const localDataDir = resolve(this.sourceDir);
    const projectDir = resolve(process.cwd());
    if (
      backupPath === localDataDir || backupPath.startsWith(localDataDir + '\\') || backupPath.startsWith(localDataDir + '/') ||
      backupPath === projectDir
    ) {
      const error = new Error('安全保护：禁止删除项目核心保护区文件');
      error.status = 403;
      throw error;
    }

    if (!existsSync(backupPath)) {
      const error = new Error('备份存档不存在');
      error.status = 404;
      throw error;
    }

    await rm(backupPath, { recursive: true, force: true });
    return { success: true, name: trimmedName };
  }
}

export const localBackupService = new LocalBackupService();

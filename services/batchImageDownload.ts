import type { ImageGenerationData } from './imageClipboardContext';
import { beginExportTarget, openBatchExportSession, openExportDirectory, saveExportBlob, type BatchExportSession } from './exportLocation';
import { combineExportRelativeDir, EXPORT_CATEGORY_DIRS, readCachedExportOrganize, type ExportCategory } from './exportOrganization';
import type { NotifyFn } from '../components/Layout';
import {
  getCleanSharedImages,
  predictSharedImageFilename,
  prepareSharedImageDownload,
  type ImageDownloadFormat,
} from './imageSharing';

/** 单卷 ZIP 软上限（300 MiB），防止大量高清原图在浏览器内存中拼包导致卡顿或触碰 2 GiB 导出上限。 */
export const BATCH_ZIP_PART_LIMIT_BYTES = 300 * 1024 * 1024;
const CHECK_EXISTING_CHUNK_SIZE = 200;

export interface BatchDownloadImageItem {
  id: string;
  imageUrl: string;
  filename: string;
  createdAt?: number;
  generationData?: ImageGenerationData;
}

export interface BatchDownloadProgress {
  completed: number;
  total: number;
  exported: number;
  skipped: number;
  failed: number;
  partCount: number;
  currentName?: string;
}

export interface BatchDownloadOptions {
  /** ZIP 打包前缀，如 NAI-历史导出 / NAI-收藏导出 / NAI-Roll导出 */
  archivePrefix?: string;
  /** 导出内容大类（开启按类型分文件夹时写入对应子目录，如 图片/生成、图片/收藏） */
  category?: ExportCategory;
  /** 按 createdAt 生成 YYYY-MM-DD 子目录（目录导出和 ZIP 内均生效） */
  groupByDate?: boolean;
  /** 目标目录已存在同名文件时跳过（增量导出） */
  skipExisting?: boolean;
  /** 强制弹出一次文件夹选择（用于本机更换本次导出目录） */
  forcePickDirectory?: boolean;
  /** 复用调用方已打开的批量导出会话（由调用方负责关闭，避免重复弹出目录选择器） */
  session?: BatchExportSession;
  /** 仅 1 张图时是否强制走批量流程（如历史导出弹窗中要求建日期目录） */
  forceBatchForSingle?: boolean;
  /** 隐私清洗开关覆盖；默认读取「隐私与分享」当前设置 */
  clean?: boolean;
  /** 下载格式覆盖；默认始终导出图片（不跟随悬浮按钮的 JSON 开关） */
  format?: ImageDownloadFormat;
  /** 测试或自定义单卷体积上限（字节） */
  maxZipPartBytes?: number;
  signal?: AbortSignal;
  onProgress?: (progress: BatchDownloadProgress) => void;
}

export interface BatchDownloadResult {
  mode: 'single' | 'local-dir' | 'browser-dir' | 'zip';
  format: ImageDownloadFormat;
  total: number;
  exported: number;
  skipped: number;
  failed: number;
  cancelled: boolean;
  directory?: string;
  partCount: number;
  failures: Array<{ id: string; filename: string; error: string }>;
}

/** 清理文件名中的非法字符与尾部空格／点，保证跨平台合法。 */
export function sanitizeExportFilename(raw: string, fallback = 'NAI'): string {
  const cleaned = String(raw || '')
    .replace(/[\\/\x00-\x1f<>:"|?*]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..') return fallback;
  return cleaned.length > 140 ? cleaned.slice(0, 140).replace(/[. ]+$/g, '') || fallback : cleaned;
}

/** 依据时间戳生成 YYYY-MM-DD 子目录名；无效时间戳返回空字符串（放根目录）。 */
export function formatExportDateFolder(createdAt?: number): string {
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt) || createdAt <= 0) return '';
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 生成与单张历史下载一致的默认时间戳文件名。 */
export function formatTimestampFilename(createdAt = Date.now(), prefix = 'NAI'): string {
  const date = new Date(createdAt);
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
  return `${prefix}-${stamp}.png`;
}

function stableShortId(id: string): string {
  const compact = String(id || '').replace(/[^a-zA-Z0-9]/g, '');
  if (compact.length >= 6) return compact.slice(0, 8);
  let hash = 2166136261;
  for (let index = 0; index < id.length; index++) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).padStart(6, '0').slice(0, 8);
}

function splitName(filename: string): { stem: string; ext: string } {
  const safe = sanitizeExportFilename(filename, 'NAI.png');
  const match = safe.match(/(\.[^.]+)$/);
  if (!match) return { stem: safe, ext: '' };
  const ext = match[1];
  const stem = safe.slice(0, safe.length - ext.length) || 'NAI';
  return { stem, ext };
}

/**
 * 为整批条目分配稳定的目录内唯一文件名：
 * - 无冲突保持原文件名；
 * - 同目录内出现重名（例如同秒生成两张图）时附加基于条目 id 的稳定短后缀，
 *   既避免同批内互相跳过，又保证下次增量导出仍能稳定匹配已有文件。
 */
export function assignUniqueBatchFilenames(
  items: BatchDownloadImageItem[],
  options: { groupByDate: boolean; clean: boolean; format: ImageDownloadFormat },
): Array<{ item: BatchDownloadImageItem; relativeDir: string; baseFilename: string; predictedFilename: string }> {
  const prepared = items.map(item => {
    const relativeDir = options.groupByDate ? formatExportDateFolder(item.createdAt) : '';
    const baseFilename = sanitizeExportFilename(item.filename, `${stableShortId(item.id)}.png`);
    const predictedFilename = predictSharedImageFilename(baseFilename, options.clean, options.format);
    return { item, relativeDir, baseFilename, predictedFilename };
  });

  const bucketCounts = new Map<string, number>();
  for (const entry of prepared) {
    const key = `${entry.relativeDir}\0${entry.predictedFilename.toLowerCase()}`;
    bucketCounts.set(key, (bucketCounts.get(key) || 0) + 1);
  }

  const used = new Set<string>();
  return prepared.map(entry => {
    const bucketKey = `${entry.relativeDir}\0${entry.predictedFilename.toLowerCase()}`;
    let baseFilename = entry.baseFilename;
    let predictedFilename = entry.predictedFilename;
    if ((bucketCounts.get(bucketKey) || 0) > 1) {
      const suffix = stableShortId(entry.item.id);
      const { stem, ext } = splitName(baseFilename);
      baseFilename = `${stem}-${suffix}${ext}`;
      predictedFilename = predictSharedImageFilename(baseFilename, options.clean, options.format);
    }
    let attempt = 1;
    while (used.has(`${entry.relativeDir}\0${predictedFilename.toLowerCase()}`)) {
      const { stem, ext } = splitName(baseFilename);
      const candidateBase = `${stem}-${attempt}${ext}`;
      const candidatePredicted = predictSharedImageFilename(candidateBase, options.clean, options.format);
      if (!used.has(`${entry.relativeDir}\0${candidatePredicted.toLowerCase()}`)) {
        baseFilename = candidateBase;
        predictedFilename = candidatePredicted;
        break;
      }
      attempt++;
    }
    used.add(`${entry.relativeDir}\0${predictedFilename.toLowerCase()}`);
    return { item: entry.item, relativeDir: entry.relativeDir, baseFilename, predictedFilename };
  });
}

function formatArchiveTimestamp(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function joinExportDirPath(root: string | undefined, relativeDir: string): string | undefined {
  if (!root || !relativeDir) return root;
  const separator = root.includes('\\') ? '\\' : '/';
  const cleanRoot = root.replace(/[\\/]+$/, '');
  const cleanRel = relativeDir.split('/').filter(Boolean).join(separator);
  return cleanRel ? `${cleanRoot}${separator}${cleanRel}` : root;
}

const isAbortError = (error: unknown) =>
  (error instanceof DOMException && error.name === 'AbortError')
  || (error instanceof Error && error.name === 'AbortError');

/**
 * 统一批量导出图片：
 * - 单张默认直接走单张导出（不套 ZIP）；
 * - 电脑本机优先直写导出目录，按需建日期子目录并支持增量跳过；
 * - 手机／局域网／无目录权限浏览器自动使用无压缩 ZIP 打包，超出单卷上限时拆分为多个独立可解压 ZIP。
 */
export async function batchDownloadImages(
  items: BatchDownloadImageItem[],
  options: BatchDownloadOptions = {},
): Promise<BatchDownloadResult> {
  const clean = options.clean ?? getCleanSharedImages();
  // 批量下载与历史导出默认始终导图片，仅遵循元数据清洗，不受「图片悬浮按钮下载生成信息（JSON）」开关牵连。
  const format: ImageDownloadFormat = options.format ?? 'png';
  const groupByDate = Boolean(options.groupByDate);
  const skipExisting = Boolean(options.skipExisting);
  const total = items.length;

  if (!total) {
    return { mode: 'zip', format, total: 0, exported: 0, skipped: 0, failed: 0, cancelled: false, partCount: 0, failures: [] };
  }

  // 在同步点击栈中提前请求浏览器目录权限（若适用），避免异步流程丢失用户手势授权。
  const browserTarget = options.session ? undefined : beginExportTarget();

  if (total === 1 && !options.forceBatchForSingle && !options.forcePickDirectory && !options.session && !groupByDate) {
    const only = items[0];
    const prepared = await prepareSharedImageDownload(only.imageUrl, sanitizeExportFilename(only.filename, 'NAI.png'), clean, only.generationData, format);
    await saveExportBlob(prepared.blob, prepared.filename, browserTarget, options.category ? { category: options.category } : undefined);
    options.onProgress?.({ completed: 1, total: 1, exported: 1, skipped: 0, failed: 0, partCount: 0, currentName: only.filename });
    return { mode: 'single', format, total: 1, exported: 1, skipped: 0, failed: 0, cancelled: false, partCount: 0, failures: [] };
  }

  const ownsSession = !options.session;
  const session = options.session ?? await openBatchExportSession({
    forcePick: options.forcePickDirectory,
    target: browserTarget,
  });

  const organizeByCategory = session.organizeByCategory ?? readCachedExportOrganize();
  const categoryDir = organizeByCategory && options.category ? EXPORT_CATEGORY_DIRS[options.category] : '';
  const planned = assignUniqueBatchFilenames(items, { groupByDate, clean, format });
  const failures: Array<{ id: string; filename: string; error: string }> = [];
  let completed = 0;
  let exported = 0;
  let skipped = 0;
  let failed = 0;
  let partCount = 0;
  let cancelled = false;

  const emitProgress = (currentName?: string) => {
    options.onProgress?.({ completed, total, exported, skipped, failed, partCount, currentName });
  };

  try {
    if ((session.kind === 'local-dir' || session.kind === 'browser-dir') && session.writeFile) {
      const resolveItemDir = (dateDir: string) => combineExportRelativeDir(categoryDir, dateDir);
      // 增量导出预检：存在同名文件直接跳过，免去下载原图字节与清洗开销。
      const preSkipped = new Set<number>();
      if (skipExisting && session.checkExisting) {
        for (let offset = 0; offset < planned.length; offset += CHECK_EXISTING_CHUNK_SIZE) {
          if (options.signal?.aborted) { cancelled = true; break; }
          const slice = planned.slice(offset, offset + CHECK_EXISTING_CHUNK_SIZE);
          const existsFlags = await session.checkExisting(
            slice.map(entry => {
              const targetDir = resolveItemDir(entry.relativeDir);
              return { filename: entry.predictedFilename, relativeDir: targetDir || undefined };
            }),
          );
          existsFlags.forEach((exists, idx) => {
            if (exists) preSkipped.add(offset + idx);
          });
        }
      }

      for (let index = 0; index < planned.length; index++) {
        if (options.signal?.aborted) { cancelled = true; break; }
        const entry = planned[index];
        if (preSkipped.has(index)) {
          skipped++;
          completed++;
          emitProgress(entry.predictedFilename);
          continue;
        }
        try {
          const prepared = await prepareSharedImageDownload(
            entry.item.imageUrl,
            entry.baseFilename,
            clean,
            entry.item.generationData,
            format,
          );
          if (options.signal?.aborted) { cancelled = true; break; }
          const targetDir = resolveItemDir(entry.relativeDir);
          const receipt = await session.writeFile(prepared.blob, prepared.filename, {
            relativeDir: targetDir || undefined,
            skipExisting,
            signal: options.signal,
          });
          if (receipt.skipped) skipped++;
          else if (receipt.saved) exported++;
          else {
            failed++;
            failures.push({ id: entry.item.id, filename: prepared.filename, error: '文件未写入导出目录' });
          }
        } catch (error) {
          if (isAbortError(error) || options.signal?.aborted) {
            cancelled = true;
            break;
          }
          failed++;
          failures.push({
            id: entry.item.id,
            filename: entry.predictedFilename,
            error: error instanceof Error ? error.message : '导出失败',
          });
        }
        completed++;
        emitProgress(entry.predictedFilename);
      }

      return {
        mode: session.kind,
        format,
        total,
        exported,
        skipped,
        failed,
        cancelled,
        directory: session.kind === 'local-dir' && (exported > 0 || skipped > 0)
          ? joinExportDirPath(session.directory, categoryDir)
          : session.directory,
        partCount: 0,
        failures,
      };
    }

    // ZIP 打包模式（无压缩 STORE 存图片，DEFLATE 存 JSON；超出单卷软上限自动拆分独立 ZIP）。
    const { default: JSZip } = await import('jszip');
    const maxPartBytes = Math.max(1024 * 1024, options.maxZipPartBytes ?? BATCH_ZIP_PART_LIMIT_BYTES);
    const archivePrefix = sanitizeExportFilename(options.archivePrefix || 'NAI-图片导出', 'NAI-图片导出');
    const archiveStamp = formatArchiveTimestamp();

    let currentZip = new JSZip();
    let currentPartBytes = 0;
    let currentPartFiles = 0;
    let multiPart = false;
    const usedZipPaths = new Set<string>();

    const flushPart = async (isMoreComing: boolean) => {
      if (currentPartFiles === 0) return;
      if (isMoreComing) multiPart = true;
      const nextPartIndex = partCount + 1;
      const zipFilename = multiPart
        ? `${archivePrefix}-${archiveStamp}-part${nextPartIndex}.zip`
        : `${archivePrefix}-${archiveStamp}.zip`;
      const zipBlob = await currentZip.generateAsync({ type: 'blob', compression: 'STORE' });
      const receipt = await saveExportBlob(zipBlob, zipFilename, browserTarget, options.category ? { category: options.category } : undefined);
      partCount++;
      currentZip = new JSZip();
      currentPartBytes = 0;
      currentPartFiles = 0;
      // 浏览器连续下载多个分卷时留出短暂间隔，降低被拦截概率。
      if (isMoreComing && receipt.browserDownload) {
        await new Promise(resolve => setTimeout(resolve, 350));
      }
    };

    for (let index = 0; index < planned.length; index++) {
      if (options.signal?.aborted) { cancelled = true; break; }
      const entry = planned[index];
      try {
        const prepared = await prepareSharedImageDownload(
          entry.item.imageUrl,
          entry.baseFilename,
          clean,
          entry.item.generationData,
          format,
        );
        if (options.signal?.aborted) { cancelled = true; break; }
        const estimatedSize = prepared.blob.size + 128;
        if (currentPartFiles > 0 && currentPartBytes + estimatedSize > maxPartBytes) {
          await flushPart(true);
        }
        let zipPath = entry.relativeDir ? `${entry.relativeDir}/${prepared.filename}` : prepared.filename;
        if (usedZipPaths.has(zipPath.toLowerCase())) {
          const { stem, ext } = splitName(prepared.filename);
          let seq = 1;
          while (usedZipPaths.has((entry.relativeDir ? `${entry.relativeDir}/${stem}-${seq}${ext}` : `${stem}-${seq}${ext}`).toLowerCase())) seq++;
          zipPath = entry.relativeDir ? `${entry.relativeDir}/${stem}-${seq}${ext}` : `${stem}-${seq}${ext}`;
        }
        usedZipPaths.add(zipPath.toLowerCase());
        currentZip.file(zipPath, prepared.blob, { compression: prepared.isJson ? 'DEFLATE' : 'STORE' });
        currentPartBytes += estimatedSize;
        currentPartFiles++;
        exported++;
      } catch (error) {
        if (isAbortError(error) || options.signal?.aborted) {
          cancelled = true;
          break;
        }
        failed++;
        failures.push({
          id: entry.item.id,
          filename: entry.predictedFilename,
          error: error instanceof Error ? error.message : '打包失败',
        });
      }
      completed++;
      emitProgress(entry.predictedFilename);
    }

    if (currentPartFiles > 0) {
      try {
        await flushPart(false);
      } catch (error) {
        if (isAbortError(error)) {
          cancelled = true;
          exported -= currentPartFiles;
        } else {
          throw error;
        }
      }
    }

    return {
      mode: 'zip',
      format,
      total,
      exported,
      skipped,
      failed,
      cancelled,
      partCount,
      failures,
    };
  } finally {
    if (ownsSession) await session.close();
  }
}

/** 格式化批量导出结果的简短通知文案。 */
export function formatBatchExportSummary(result: BatchDownloadResult): { message: string; type: 'success' | 'error' } {
  if (result.cancelled && result.exported === 0 && result.skipped === 0) {
    return { message: '已取消导出', type: 'success' };
  }
  const isJson = result.format === 'json';
  const noun = isJson ? '份生成信息' : '张图片';
  const unit = isJson ? '份' : '张';
  const parts: string[] = [];
  if (result.mode === 'zip') {
    parts.push(
      result.partCount > 1
        ? `已打包导出 ${result.exported} ${noun}（共 ${result.partCount} 个分卷 ZIP）`
        : `已打包导出 ${result.exported} ${noun}`,
    );
  } else if (result.mode === 'single') {
    parts.push(isJson ? '已开始下载生成信息' : '已开始下载图片');
  } else {
    parts.push(`已导出 ${result.exported} ${noun}到文件夹`);
  }
  if (result.skipped > 0) parts.push(`跳过已存在 ${result.skipped} ${unit}`);
  if (result.failed > 0) parts.push(`失败 ${result.failed} ${unit}`);
  if (result.cancelled) parts.push('其余已停止');
  return {
    message: parts.join(' · '),
    type: result.failed > 0 && result.exported === 0 ? 'error' : 'success',
  };
}

/** 统一播报批量导出结果：本机目录落盘时自动附带 6 秒「打开文件夹」快捷按钮。 */
export function notifyBatchExportResult(result: BatchDownloadResult, notify: NotifyFn): void {
  const summary = formatBatchExportSummary(result);
  const directory = result.mode === 'local-dir' && result.directory && (result.exported > 0 || result.skipped > 0)
    ? result.directory
    : '';
  if (!directory) {
    notify(summary.message, summary.type);
    return;
  }
  notify(summary.message, summary.type, {
    action: {
      label: '打开文件夹',
      onClick: async () => {
        try {
          await openExportDirectory({ directory });
        } catch (cause) {
          notify(cause instanceof Error ? cause.message : '无法打开导出文件夹', 'error');
        }
      },
    },
  });
}

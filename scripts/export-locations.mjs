import { randomUUID } from 'node:crypto';
import { mkdir, open, stat, unlink } from 'node:fs/promises';
import { extname, isAbsolute, join } from 'node:path';
import { getStoragePreferences, updateStoragePreferences } from './storage-locations.mjs';

export const EXPORT_MODES = ['system', 'directory', 'ask'];
export const MAX_EXPORT_BYTES = 2 * 1024 * 1024 * 1024;
export { getDefaultExportDirectory } from './storage-locations.mjs';

const BATCH_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_BATCH_SESSIONS = 32;
const batchSessions = new Map();

function pruneBatchSessions(now = Date.now()) {
  for (const [token, entry] of batchSessions) {
    if (now - entry.updatedAt > BATCH_SESSION_TTL_MS) batchSessions.delete(token);
  }
  while (batchSessions.size > MAX_BATCH_SESSIONS) {
    const oldest = batchSessions.keys().next().value;
    if (!oldest) break;
    batchSessions.delete(oldest);
  }
}

function validateFilename(filename) {
  if (!filename || /[\\/\x00-\x1f<>:"|?*]/.test(filename) || filename === '.' || filename === '..' || /[. ]$/.test(filename)) {
    throw new Error('导出文件名无效');
  }
}

/** 仅允许安全相对子目录（如 2026-11-26），禁止路径穿越与非法字符。 */
export function normalizeExportRelativeDir(relativeDir = '') {
  if (!relativeDir) return '';
  if (typeof relativeDir !== 'string') throw new Error('导出子目录无效');
  const trimmed = relativeDir.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') || trimmed.startsWith('\\') || /^[A-Za-z]:/.test(trimmed)) throw new Error('导出子目录无效');
  const segments = trimmed.split(/[\\/]+/);
  if (segments.length > 4) throw new Error('导出子目录层级过多');
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..' || /[\x00-\x1f<>:"|?*]/.test(segment) || /[. ]$/.test(segment)) {
      throw new Error('导出子目录无效');
    }
  }
  return segments.join('/');
}

async function drainReadable(data) {
  if (data?.[Symbol.asyncIterator]) {
    for await (const _chunk of data) { /* 丢弃已跳过文件的请求体，保持连接干净。 */ }
  }
}

/** 原子占用新文件名；同名作品默认避让保留，skipExisting 时直接跳过已有同名文件。 */
export async function saveExportFile({ data, filename, directory, relativeDir = '', skipExisting = false, signal, expectedLength }) {
  validateFilename(filename);
  if (!isAbsolute(directory || '') || !(await stat(directory)).isDirectory()) throw new Error('导出目录不可用，请重新选择');
  const safeSubdir = normalizeExportRelativeDir(relativeDir);
  const targetDirectory = safeSubdir ? join(directory, ...safeSubdir.split('/')) : directory;
  if (safeSubdir) await mkdir(targetDirectory, { recursive: true });
  const extension = extname(filename), stem = filename.slice(0, filename.length - extension.length);
  const maxAttempts = skipExisting ? 1 : 10000;
  for (let index = 0; index < maxAttempts; index++) {
    const name = index ? `${stem} (${index})${extension}` : filename;
    const path = join(targetDirectory, name);
    let file;
    try { file = await open(path, 'wx'); }
    catch (error) {
      if (error.code === 'EEXIST') {
        if (skipExisting) {
          await drainReadable(data);
          return { saved: false, skipped: true, cancelled: false, path, filename: name };
        }
        continue;
      }
      throw error;
    }
    try {
      signal?.throwIfAborted();
      if (data?.[Symbol.asyncIterator]) {
        let length = 0;
        for await (const chunk of data) {
          signal?.throwIfAborted();
          length += chunk.length;
          if (length > MAX_EXPORT_BYTES || length > expectedLength) throw new Error('导出文件超过传输长度上限');
          await file.writeFile(chunk);
        }
        if (length !== expectedLength) throw new Error('导出文件传输不完整');
      } else await file.writeFile(data);
      signal?.throwIfAborted();
      await file.sync();
      signal?.throwIfAborted();
    }
    catch (error) { await file.close(); await unlink(path); throw error; }
    await file.close();
    return { saved: true, skipped: false, cancelled: false, path, filename: name };
  }
  throw new Error('导出目录中的同名文件过多');
}

export async function checkExportFilesExist({ directory, items }) {
  if (!isAbsolute(directory || '') || !(await stat(directory)).isDirectory()) throw new Error('导出目录不可用，请重新选择');
  if (!Array.isArray(items) || items.length > 500) throw new Error('批量检查条目数量无效');
  const exists = [];
  for (const item of items) {
    validateFilename(item?.filename);
    const safeSubdir = normalizeExportRelativeDir(item?.relativeDir || '');
    const targetPath = safeSubdir
      ? join(directory, ...safeSubdir.split('/'), item.filename)
      : join(directory, item.filename);
    try {
      await stat(targetPath);
      exists.push(true);
    } catch (error) {
      if (error?.code === 'ENOENT') exists.push(false);
      else throw error;
    }
  }
  return exists;
}

export async function exportWithPreferences({ data, filename, relativeDir = '', workspace, pickDirectory, systemDirectory, signal, expectedLength }) {
  const prefs = await getStoragePreferences(workspace);
  const mode = EXPORT_MODES.includes(prefs.exportMode) ? prefs.exportMode : 'system';
  if (mode === 'system' && !systemDirectory) return { saved: false, cancelled: false, browserDownload: true };
  let directory = mode === 'directory' ? prefs.exportDir : systemDirectory;
  if (mode === 'ask') {
    const result = await pickDirectory(prefs.exportDir || '');
    signal?.throwIfAborted();
    if (result.cancelled) return { saved: false, cancelled: true };
    directory = result.path;
  }
  if (!directory) throw new Error('请先选择导出目录');
  signal?.throwIfAborted();
  return saveExportFile({ data, filename, directory, relativeDir, signal, expectedLength });
}

export async function resolveBatchExportDirectory({ workspace, pickDirectory, systemDirectory = '', forcePick = false, signal }) {
  const prefs = await getStoragePreferences(workspace);
  const mode = EXPORT_MODES.includes(prefs.exportMode) ? prefs.exportMode : 'system';
  const canPick = typeof pickDirectory === 'function' && process.platform === 'win32';
  let directory = '';
  if (forcePick || mode === 'ask') {
    if (!canPick) return { fallbackZip: true };
    const result = await pickDirectory(prefs.exportDir || '');
    signal?.throwIfAborted();
    if (result.cancelled) return { cancelled: true };
    directory = result.path;
  } else if (mode === 'directory') {
    directory = prefs.exportDir || '';
  } else if (systemDirectory) {
    directory = systemDirectory;
  } else if (canPick) {
    const result = await pickDirectory(prefs.exportDir || '');
    signal?.throwIfAborted();
    if (result.cancelled) return { cancelled: true };
    directory = result.path;
  } else {
    return { fallbackZip: true };
  }
  if (!directory || !isAbsolute(directory) || !(await stat(directory)).isDirectory()) {
    throw new Error('导出目录不可用，请重新选择');
  }
  signal?.throwIfAborted();
  pruneBatchSessions();
  const token = randomUUID();
  batchSessions.set(token, { directory, updatedAt: Date.now() });
  return { token, directory, organizeByCategory: prefs.exportOrganize !== false };
}

function getBatchSession(token) {
  pruneBatchSessions();
  if (typeof token !== 'string' || !token) throw new Error('批量导出会话已失效，请重新导出');
  const session = batchSessions.get(token);
  if (!session) throw new Error('批量导出会话已失效，请重新导出');
  session.updatedAt = Date.now();
  return session;
}

const state = (prefs, canPickDirectory, systemDirectory = '') => ({ mode: EXPORT_MODES.includes(prefs.exportMode) ? prefs.exportMode : 'system', directory: prefs.exportDir || '', systemDirectory, organizeByCategory: prefs.exportOrganize !== false, canPickDirectory, canAsk: canPickDirectory, platform: systemDirectory ? 'desktop' : 'local' });
/** 仅由网关在本机维护授权后调用，LAN 页面不得写电脑目录。 */
export async function handleExportLocationRequest(req, res, { workspace, canManage, pickDirectory, systemDirectory = '' }) {
  if (new URL(req.url, 'http://localhost').pathname !== '/api/local-maintenance/export-location') return false;
  const reply = (status, body) => { if (res.destroyed) return; res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };
  if (!canManage) { reply(403, { error: '导出目录仅可由本机设置' }); return true; }
  const controller = new AbortController();
  const cancelled = () => controller.abort(new Error('导出设置请求已取消，未保存迟到结果'));
  req.once('aborted', cancelled); res.once?.('close', cancelled);
  let timer;
  try {
    const canPick = typeof pickDirectory === 'function' && (Boolean(systemDirectory) || ['win32', 'darwin'].includes(process.platform));
    if (req.method === 'GET') { reply(200, state(await getStoragePreferences(workspace), canPick, systemDirectory)); return true; }
    if (req.method !== 'POST') { reply(405, { error: '不支持的请求方法' }); return true; }
    if (req.headers?.['x-nai-local-control'] !== 'true') { reply(403, { error: '导出操作缺少本机维护授权' }); return true; }
    if (req.headers?.['content-type'] === 'application/octet-stream') {
      const expectedLength = Number(req.headers['x-nai-export-size']);
      if (!/^\d+$/.test(req.headers['x-nai-export-size'] || '') || !Number.isSafeInteger(expectedLength) || expectedLength > MAX_EXPORT_BYTES) throw new Error('导出文件超过 2 GiB 传输上限或长度无效');
      const filename = decodeURIComponent(req.headers['x-nai-export-filename'] || '');
      const batchToken = typeof req.headers['x-nai-export-batch-token'] === 'string' ? req.headers['x-nai-export-batch-token'] : '';
      timer = setTimeout(() => { controller.abort(new Error('导出文件传输超时，请重试')); req.destroy(); }, 310_000);
      const relativeDir = req.headers['x-nai-export-subdir'] ? decodeURIComponent(String(req.headers['x-nai-export-subdir'])) : '';
      if (batchToken) {
        const session = getBatchSession(batchToken);
        const skipExisting = req.headers['x-nai-export-skip-existing'] === '1';
        reply(200, await saveExportFile({ data: req, filename, directory: session.directory, relativeDir, skipExisting, expectedLength, signal: controller.signal }));
        return true;
      }
      reply(200, await exportWithPreferences({ data: req, filename, relativeDir, workspace, pickDirectory, systemDirectory, expectedLength, signal: controller.signal }));
      return true;
    }
    const chunks = []; let length = 0;
    for await (const chunk of req) { length += chunk.length; if (length > 192 * 1024 * 1024) throw new Error('导出文件超过本机传输上限'); chunks.push(chunk); }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    timer = setTimeout(() => controller.abort(new Error('导出设置请求超时，请重试')), ['pick', 'save', 'prepareBatch'].includes(body.action) ? 310_000 : 15_000);
    let prefs = await getStoragePreferences(workspace);
    controller.signal.throwIfAborted();
    if (body.action === 'pick') {
      if (!canPick) throw new Error('当前平台没有系统目录选择器');
      const result = await pickDirectory(prefs.exportDir || '');
      controller.signal.throwIfAborted();
      if (result.cancelled) { reply(200, { cancelled: true }); return true; }
      prefs = await updateStoragePreferences({ exportMode: 'directory', exportDir: result.path }, workspace, { signal: controller.signal });
    } else if (body.action === 'mode') {
      if (!EXPORT_MODES.includes(body.mode) || body.mode === 'ask' && !canPick) throw new Error('导出模式不可用');
      if (body.mode === 'directory' && !prefs.exportDir) throw new Error('请先选择导出目录');
      prefs = await updateStoragePreferences({ exportMode: body.mode }, workspace, { signal: controller.signal });
    } else if (body.action === 'clear') prefs = await updateStoragePreferences({ exportMode: 'system', exportDir: '' }, workspace, { signal: controller.signal });
    else if (body.action === 'organize') prefs = await updateStoragePreferences({ exportOrganize: Boolean(body.organizeByCategory) }, workspace, { signal: controller.signal });
    else if (body.action === 'save') {
      if (typeof body.data !== 'string' || body.data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(body.data)) throw new Error('导出文件内容无效');
      const relativeDir = typeof body.relativeDir === 'string' ? body.relativeDir : '';
      reply(200, await exportWithPreferences({ data: Buffer.from(body.data, 'base64'), filename: body.filename, relativeDir, workspace, pickDirectory, systemDirectory, signal: controller.signal })); return true;
    } else if (body.action === 'prepareBatch') {
      reply(200, await resolveBatchExportDirectory({ workspace, pickDirectory, systemDirectory, forcePick: Boolean(body.forcePick), signal: controller.signal }));
      return true;
    } else if (body.action === 'checkBatchExists') {
      const session = getBatchSession(body.token);
      const exists = await checkExportFilesExist({ directory: session.directory, items: body.items });
      reply(200, { exists });
      return true;
    } else if (body.action === 'closeBatch') {
      if (typeof body.token === 'string') batchSessions.delete(body.token);
      reply(200, { ok: true });
      return true;
    } else throw new Error('未知导出设置操作');
    reply(200, state(prefs, canPick, systemDirectory));
  } catch (error) { reply(400, { error: error.message }); }
  finally { clearTimeout(timer); req.off('aborted', cancelled); res.off?.('close', cancelled); }
  return true;
}

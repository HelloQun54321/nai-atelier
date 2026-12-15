import { isAndroidApp } from './platform';
import { captureAgentExport } from './agentTransfer';
import { openStorageDirectory } from './storageLocations';
import { createUuid } from './id';
import {
  readCachedExportOrganize,
  resolveExportRelativeDir,
  writeCachedExportOrganize,
  type ExportCategory,
} from './exportOrganization';

export type { ExportCategory } from './exportOrganization';
export type ExportMode = 'system' | 'directory' | 'ask';
export interface ExportSaveOptions {
  category?: ExportCategory;
  relativeDir?: string;
}
export interface ExportLocation {
  mode: ExportMode;
  directory: string;
  organizeByCategory?: boolean;
  canPickDirectory: boolean;
  canAsk: boolean;
  platform: 'desktop' | 'local' | 'browser' | 'android';
  systemDirectory?: string;
}
export interface ExportReceipt { saved: boolean; cancelled: boolean; skipped?: boolean; path?: string; filename?: string; browserDownload?: boolean }
export interface BatchExportFileReceipt { saved: boolean; skipped?: boolean; cancelled?: boolean; path?: string; filename?: string }
export interface BatchExportSession {
  kind: 'local-dir' | 'browser-dir' | 'zip';
  directory?: string;
  organizeByCategory?: boolean;
  checkExisting?: (items: Array<{ filename: string; relativeDir?: string }>) => Promise<boolean[]>;
  writeFile?: (blob: Blob, filename: string, options?: { relativeDir?: string; skipExisting?: boolean; signal?: AbortSignal }) => Promise<BatchExportFileReceipt>;
  close: () => Promise<void>;
}
interface DirectoryHandle {
  name: string;
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(options: { mode: 'readwrite' }): Promise<PermissionState>;
  getDirectoryHandle?(name: string, options?: { create?: boolean }): Promise<DirectoryHandle>;
  getFileHandle(name: string, options?: { create: boolean }): Promise<{ createWritable(): Promise<{ write(blob: Blob): Promise<void>; close(): Promise<void>; abort(): Promise<void> }> }>;
  removeEntry(name: string): Promise<void>;
}
declare global {
  interface Window {
    atelierExports?: { save(options: { data: string; filename: string; relativeDir?: string }): Promise<ExportReceipt> };
  }
}
const API = '/api/local-maintenance/export-location';
const MODE_KEY = 'nai_export_mode';
const DIRECTORY_KEY = 'nai_export_directory';
const picker = () => (window as unknown as { showDirectoryPicker?: (options: { mode: 'readwrite'; id: string }) => Promise<DirectoryHandle> }).showDirectoryPicker;
const isLocal = () => ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname);
const browserMode = (): ExportMode => {
  const mode = localStorage.getItem(MODE_KEY);
  return mode === 'directory' || mode === 'ask' ? mode : 'system';
};
async function directoryStore(value?: DirectoryHandle | null) {
  return new Promise<DirectoryHandle | undefined>((resolve, reject) => {
    const opening = indexedDB.open('nai-export-directory', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('directory');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const transaction = db.transaction('directory', value === undefined ? 'readonly' : 'readwrite');
      const store = transaction.objectStore('directory');
      const request = value === undefined ? store.get('default') : value === null ? store.delete('default') : store.put(value, 'default');
      transaction.oncomplete = () => { db.close(); resolve(value === undefined ? request.result : value || undefined); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
      transaction.onabort = transaction.onerror;
    };
  });
}
async function localRequest(body?: Record<string, unknown>): Promise<ExportLocation & ExportReceipt & { token?: string; directory?: string; organizeByCategory?: boolean; fallbackZip?: boolean; exists?: boolean[] }> {
  const controller = new AbortController();
  const timeout = body?.action === 'pick' || body?.action === 'save' || body?.action === 'prepareBatch' ? 310_000 : 15_000;
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(API, { ...(body ? { method: 'POST', headers: { 'content-type': 'application/json', 'x-nai-local-control': 'true' }, body: JSON.stringify(body) } : { cache: 'no-store' }), signal: controller.signal });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `导出设置读取失败 (${response.status})`);
    if (typeof result.organizeByCategory === 'boolean') writeCachedExportOrganize(result.organizeByCategory);
    return { ...result, platform: window.atelierExports ? 'desktop' : result.platform };
  } catch (error) {
    if (controller.signal.aborted) throw new Error(body?.action === 'pick' || body?.action === 'prepareBatch' ? '文件夹选择等待超时，请重新选择文件夹' : '导出设置请求超时，请重试');
    throw error;
  } finally { clearTimeout(timer); }
}
const browserState = (): ExportLocation => ({ mode: browserMode(), directory: localStorage.getItem(DIRECTORY_KEY) || '', organizeByCategory: readCachedExportOrganize(), canPickDirectory: Boolean(picker()), canAsk: Boolean(picker()), platform: 'browser' });
export async function getExportLocation(): Promise<ExportLocation> {
  if (isAndroidApp()) { const { native } = await import('../mobile/native'); return await native.exportLocation({ action: 'status' }) as unknown as ExportLocation; }
  if (isLocal()) return localRequest();
  return browserState();
}
export async function setExportOrganizeByCategory(enabled: boolean): Promise<ExportLocation> {
  writeCachedExportOrganize(enabled);
  if (isAndroidApp()) return getExportLocation();
  if (isLocal()) return localRequest({ action: 'organize', organizeByCategory: enabled });
  return browserState();
}
const isAbsoluteExportPath = (path: string) => !/[\x00-\x1f]/.test(path) && /^(?:[A-Za-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+(?:[\\/]|$)|\/)/.test(path);

/** 本机桌面或 localhost 落盘到真实绝对路径时，才支持直接「打开文件夹」。 */
export function canOpenExportReceipt(receipt?: ExportReceipt): boolean {
  return Boolean(!isAndroidApp() && isLocal() && receipt?.saved && !receipt.cancelled && !receipt.browserDownload && receipt.path && isAbsoluteExportPath(receipt.path));
}

/** 打开真实写入位置；支持直接传入批量导出目录或单次文件回执，浏览器句柄名称不当作电脑路径。 */
export async function openExportDirectory(receipt?: ExportReceipt | { directory?: string }): Promise<void> {
  if (isAndroidApp() || !isLocal()) throw new Error('当前设备不支持打开导出文件夹');
  let directory = '';
  if (receipt && 'directory' in receipt && receipt.directory && isAbsoluteExportPath(receipt.directory)) {
    directory = receipt.directory;
  } else if (receipt && 'saved' in receipt && receipt.saved && !receipt.cancelled && !receipt.browserDownload && receipt.path && isAbsoluteExportPath(receipt.path)) {
    const index = Math.max(receipt.path.lastIndexOf('/'), receipt.path.lastIndexOf('\\'));
    if (index < receipt.path.length - 1) directory = receipt.path.slice(0, index === 0 ? 1 : /^[A-Za-z]:[\\/]/.test(receipt.path) && index === 2 ? 3 : index);
  }
  const isBrowserDownload = receipt && 'browserDownload' in receipt ? Boolean(receipt.browserDownload) : false;
  if (!directory && !isBrowserDownload) {
    const state = await getExportLocation();
    const path = state.mode === 'directory' ? state.directory : state.mode === 'system' ? state.systemDirectory : '';
    if (path && isAbsoluteExportPath(path)) directory = path;
  }
  if (!directory) throw new Error('当前浏览器无法确定下载目录，请在浏览器下载记录中选择「在文件夹中显示」');
  if (!(await openStorageDirectory(directory)).success) throw new Error('导出文件夹未打开');
}
export async function setExportMode(mode: ExportMode): Promise<ExportLocation> {
  if (isAndroidApp()) { const { native } = await import('../mobile/native'); return await native.exportLocation({ action: 'mode', mode }) as unknown as ExportLocation; }
  if (isLocal()) return localRequest({ action: 'mode', mode });
  if (mode !== 'system' && !picker()) throw new Error('当前浏览器由下载设置决定保存位置');
  if (mode === 'directory' && !localStorage.getItem(DIRECTORY_KEY)) throw new Error('请先选择导出目录');
  localStorage.setItem(MODE_KEY, mode);
  return browserState();
}
export async function pickExportDirectory(): Promise<ExportLocation | null> {
  // 浏览器选择器必须直接发生在用户点击中，不能先等待读取偏好或网络。
  if (!isAndroidApp() && !isLocal()) {
    const choose = picker();
    if (!choose) throw new Error('当前浏览器由下载设置决定保存位置');
    try {
      const handle = await choose.call(window, { mode: 'readwrite', id: 'nai-exports' });
      await directoryStore(handle);
      localStorage.setItem(DIRECTORY_KEY, handle.name);
      localStorage.setItem(MODE_KEY, 'directory');
      return browserState();
    } catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return null; throw error; }
  }
  if (isAndroidApp()) { const { native } = await import('../mobile/native'); const result = await native.exportLocation({ action: 'pick' }); return result.cancelled ? null : result as unknown as ExportLocation; }
  const result = await localRequest({ action: 'pick' });
  return result.cancelled ? null : result;
}
export async function clearExportDirectory(): Promise<ExportLocation> {
  if (isAndroidApp()) { const { native } = await import('../mobile/native'); return await native.exportLocation({ action: 'clear' }) as unknown as ExportLocation; }
  if (isLocal()) return localRequest({ action: 'clear' });
  await directoryStore(null);
  localStorage.removeItem(DIRECTORY_KEY); localStorage.removeItem(MODE_KEY);
  return browserState();
}

/** 提前请求浏览器目录权限，使图片异步清洗不会丢失本次点击授权。 */
export function beginExportTarget(): Promise<DirectoryHandle | undefined> | undefined {
  if (isAndroidApp() || isLocal() || browserMode() === 'system') return;
  const mode = browserMode();
  const choose = picker();
  if (!choose) throw new Error('当前浏览器由下载设置决定保存位置');
  if (mode === 'ask' && choose) {
    const pending = choose.call(window, { mode: 'readwrite', id: 'nai-exports' });
    void pending.catch(() => {});
    return pending;
  }
  if (mode === 'directory') {
    const authorize = (handle: DirectoryHandle | undefined) => {
      if (!handle) throw new Error('导出目录权限已失效，请重新选择目录');
      return handle.requestPermission({ mode: 'readwrite' }).then(permission => {
        if (permission !== 'granted') throw new Error('导出目录写入权限未允许，请重新选择目录');
        return handle;
      });
    };
    const pending = directoryStore().then(authorize);
    void pending.catch(() => {});
    return pending;
  }
}
async function resolveBrowserSubdir(root: DirectoryHandle, relativeDir: string | undefined, create: boolean): Promise<DirectoryHandle | null> {
  const segments = (relativeDir || '').split('/').map(segment => segment.trim()).filter(Boolean);
  let current: DirectoryHandle = root;
  for (const segment of segments) {
    if (!current.getDirectoryHandle) return root;
    try {
      current = await current.getDirectoryHandle(segment, { create });
    } catch (error) {
      if (!create && error instanceof DOMException && error.name === 'NotFoundError') return null;
      throw error;
    }
  }
  return current;
}

async function saveToBrowserDirectory(handle: DirectoryHandle, blob: Blob, filename: string, options?: { relativeDir?: string; skipExisting?: boolean }): Promise<ExportReceipt> {
  const targetHandle = (await resolveBrowserSubdir(handle, options?.relativeDir, true)) || handle;
  const prefix = options?.relativeDir ? `${handle.name}/${options.relativeDir}` : handle.name;
  const extension = filename.match(/\.[^.]+$/)?.[0] || '', stem = filename.slice(0, filename.length - extension.length);
  const maxAttempts = options?.skipExisting ? 1 : 10000;
  for (let index = 0; index < maxAttempts; index++) {
    const name = index ? `${stem} (${index})${extension}` : filename;
    try {
      await targetHandle.getFileHandle(name);
      if (options?.skipExisting) return { saved: false, skipped: true, cancelled: false, filename: name, path: `${prefix}/${name}` };
      continue;
    }
    catch (error) {
      if (error instanceof DOMException && error.name === 'TypeMismatchError') continue;
      if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error;
    }
    const file = await targetHandle.getFileHandle(name, { create: true });
    let writable: Awaited<ReturnType<typeof file.createWritable>> | undefined;
    try { writable = await file.createWritable(); await writable.write(blob); await writable.close(); }
    catch (error) { await writable?.abort().catch(() => {}); await targetHandle.removeEntry(name).catch(() => {}); throw error; }
    return { saved: true, skipped: false, cancelled: false, filename: name, path: `${prefix}/${name}` };
  }
  throw new Error('导出目录中的同名文件过多');
}

/**
 * 打开批量导出会话：
 * - 电脑本机（桌面版／localhost）：整批只确定一次目标文件夹，逐张流式写入普通文件（不限 2 GiB、不爆内存）；
 * - 非本机且启用目录权限的浏览器：直写所选目录；
 * - Android／手机局域网／无目录权限浏览器：返回 kind='zip'，由上层按安全体积自动分卷打包下载。
 */
export async function openBatchExportSession(options: { forcePick?: boolean; target?: ReturnType<typeof beginExportTarget> } = {}): Promise<BatchExportSession> {
  if (!isAndroidApp() && isLocal()) {
    const prepared = await localRequest({ action: 'prepareBatch', forcePick: Boolean(options.forcePick) });
    if (prepared.cancelled) throw new DOMException('已取消保存', 'AbortError');
    if (prepared.fallbackZip || !prepared.token) {
      return { kind: 'zip', close: async () => {} };
    }
    const token = prepared.token;
    const directory = prepared.directory || '';
    const organizeByCategory = typeof prepared.organizeByCategory === 'boolean' ? prepared.organizeByCategory : readCachedExportOrganize();
    return {
      kind: 'local-dir',
      directory,
      organizeByCategory,
      checkExisting: async items => {
        if (!items.length) return [];
        const response = await localRequest({ action: 'checkBatchExists', token, items });
        return Array.isArray(response.exists) ? response.exists : items.map(() => false);
      },
      writeFile: async (blob, filename, writeOptions) => {
        if (blob.size > 2 * 1024 * 1024 * 1024) throw new Error('导出文件超过 2 GiB 上限');
        const controller = new AbortController();
        const onAbort = () => controller.abort();
        writeOptions?.signal?.addEventListener('abort', onAbort, { once: true });
        const timer = setTimeout(() => controller.abort(), 310_000);
        try {
          if (writeOptions?.signal?.aborted) throw new DOMException('已取消导出', 'AbortError');
          const headers: Record<string, string> = {
            'content-type': 'application/octet-stream',
            'x-nai-local-control': 'true',
            'x-nai-export-batch-token': token,
            'x-nai-export-filename': encodeURIComponent(filename),
            'x-nai-export-size': String(blob.size),
          };
          if (writeOptions?.relativeDir) headers['x-nai-export-subdir'] = encodeURIComponent(writeOptions.relativeDir);
          if (writeOptions?.skipExisting) headers['x-nai-export-skip-existing'] = '1';
          const response = await fetch(API, { method: 'POST', headers, body: blob, signal: controller.signal });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || `导出文件保存失败 (${response.status})`);
          return result as BatchExportFileReceipt;
        } catch (error) {
          if (writeOptions?.signal?.aborted) throw new DOMException('已取消导出', 'AbortError');
          if (controller.signal.aborted) throw new Error('导出文件传输超时，请重试');
          throw error;
        } finally {
          clearTimeout(timer);
          writeOptions?.signal?.removeEventListener('abort', onAbort);
        }
      },
      close: async () => {
        await localRequest({ action: 'closeBatch', token }).catch(() => {});
      },
    };
  }
  if (!isAndroidApp() && !isLocal() && (options.forcePick || browserMode() !== 'system')) {
    const choose = picker();
    let handle: DirectoryHandle | undefined;
    if (options.forcePick && choose) {
      handle = await choose.call(window, { mode: 'readwrite', id: 'nai-exports' });
    } else if (options.target) {
      handle = await options.target;
    } else if (browserMode() !== 'system') {
      handle = await directoryStore();
    }
    if (handle && await handle.queryPermission({ mode: 'readwrite' }) === 'granted') {
      return {
        kind: 'browser-dir',
        directory: handle.name,
        organizeByCategory: readCachedExportOrganize(),
        checkExisting: async items => {
          const results: boolean[] = [];
          for (const item of items) {
            const sub = await resolveBrowserSubdir(handle!, item.relativeDir, false);
            if (!sub) { results.push(false); continue; }
            try { await sub.getFileHandle(item.filename); results.push(true); }
            catch { results.push(false); }
          }
          return results;
        },
        writeFile: async (blob, filename, writeOptions) => {
          const write = () => saveToBrowserDirectory(handle!, blob, filename, writeOptions);
          return navigator.locks ? navigator.locks.request('nai-export-directory-write', write) : write();
        },
        close: async () => {},
      };
    }
  }
  return { kind: 'zip', close: async () => {} };
}
const blobBase64 = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1]);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});
export async function saveExportBlob(blob: Blob, filename: string, target = beginExportTarget(), options?: ExportSaveOptions): Promise<ExportReceipt> {
  if (blob.size > 2 * 1024 * 1024 * 1024) throw new Error('导出文件超过 2 GiB 上限');
  if (isAndroidApp()) {
    const { native, writeBlob } = await import('../mobile/native');
    const path = `transfer/${createUuid()}`;
    try {
      await writeBlob(blob, path);
      await native.saveFile({ path, filename, mime: blob.type.split(';')[0] || 'application/octet-stream', removeAfterSave: true });
    } catch (error) {
      if (error instanceof Error && error.message === '已取消保存') throw new DOMException('已取消保存', 'AbortError');
      throw error;
    } finally { await native.file({ action: 'delete', path, cache: true }).catch(() => {}); }
    captureAgentExport(blob, filename);
    return { saved: true, cancelled: false };
  }
  const computeSubdir = (organizeByCategory: boolean) => resolveExportRelativeDir({
    category: options?.category,
    relativeDir: options?.relativeDir,
    filename,
    organizeByCategory,
  });
  let result: ExportReceipt | undefined;
  if (isLocal() && blob.size > 32 * 1024 * 1024) {
    const state = await getExportLocation();
    if (state.mode !== 'system' || state.systemDirectory) {
      const relativeDir = computeSubdir(state.organizeByCategory ?? readCachedExportOrganize());
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 310_000);
      try {
        const headers: Record<string, string> = { 'content-type': 'application/octet-stream', 'x-nai-local-control': 'true', 'x-nai-export-filename': encodeURIComponent(filename), 'x-nai-export-size': String(blob.size) };
        if (relativeDir) headers['x-nai-export-subdir'] = encodeURIComponent(relativeDir);
        const response = await fetch(API, { method: 'POST', headers, body: blob, signal: controller.signal });
        result = await response.json();
        if (!response.ok) throw new Error((result as ExportReceipt & { error?: string }).error || `导出文件保存失败 (${response.status})`);
      } catch (error) { if (controller.signal.aborted) throw new Error('导出文件传输超时，请重试'); throw error; }
      finally { clearTimeout(timer); }
    }
  }
  else if (window.atelierExports) {
    const relativeDir = computeSubdir(readCachedExportOrganize());
    result = await window.atelierExports.save({ data: await blobBase64(blob), filename, ...(relativeDir ? { relativeDir } : {}) });
  }
  else if (isLocal()) {
    const state = await getExportLocation();
    if (state.mode !== 'system') {
      const relativeDir = computeSubdir(state.organizeByCategory ?? readCachedExportOrganize());
      result = await localRequest({ action: 'save', data: await blobBase64(blob), filename, ...(relativeDir ? { relativeDir } : {}) });
    }
  } else if (browserMode() !== 'system') {
    const handle = target ? await target : await directoryStore();
    if (!handle || await handle.queryPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('导出目录权限已失效，请重新选择目录');
    const relativeDir = computeSubdir(readCachedExportOrganize());
    const write = () => saveToBrowserDirectory(handle, blob, filename, relativeDir ? { relativeDir } : undefined);
    result = navigator.locks ? await navigator.locks.request('nai-export-directory-write', write) : await write();
  }
  if (result?.cancelled) throw new DOMException('已取消保存', 'AbortError');
  if (result && !result.browserDownload) {
    if (!result.saved) throw new Error('导出文件未写入');
    captureAgentExport(blob, result.filename || filename);
    return result;
  }
  const url = URL.createObjectURL(blob), anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; document.body.appendChild(anchor);
  try { anchor.click(); } finally { anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  captureAgentExport(blob, filename);
  return { saved: false, cancelled: false, browserDownload: true };
}

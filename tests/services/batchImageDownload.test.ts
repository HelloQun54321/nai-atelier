// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import {
  assignUniqueBatchFilenames,
  batchDownloadImages,
  formatBatchExportSummary,
  formatExportDateFolder,
  notifyBatchExportResult,
  sanitizeExportFilename,
} from '../../services/batchImageDownload';
import { setCleanSharedImages, setImageDownloadFormat } from '../../services/imageSharing';

const makePngBlob = (payload: string) => new Blob([payload], { type: 'image/png' });

const blobToArrayBuffer = (blob: Blob): Promise<ArrayBuffer> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error || new Error('读取 Blob 失败'));
    reader.readAsArrayBuffer(blob);
  });

describe('batchImageDownload', () => {
  beforeEach(() => {
    localStorage.clear();
    setCleanSharedImages(false);
    setImageDownloadFormat('png');
    vi.stubGlobal('location', { hostname: 'phone-on-lan.invalid' });
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('净化非法文件名并为同目录同秒重名条目分配稳定短后缀', () => {
    expect(sanitizeExportFilename('  foo/bar:baz*?.png  ')).toBe('foo_bar_baz_.png');
    expect(formatExportDateFolder(new Date(2026, 10, 26, 9, 30, 0).getTime())).toBe('2026-11-26');

    const ts = new Date(2026, 10, 26, 12, 0, 0).getTime();
    const planned = assignUniqueBatchFilenames(
      [
        { id: 'alpha1234', imageUrl: '/img/1', filename: 'NAI-2026-11-26-12-00-00.png', createdAt: ts },
        { id: 'beta56789', imageUrl: '/img/2', filename: 'NAI-2026-11-26-12-00-00.png', createdAt: ts },
        { id: 'gamma0001', imageUrl: '/img/3', filename: 'NAI-2026-11-26-12-00-01.png', createdAt: ts + 1000 },
      ],
      { groupByDate: true, clean: false, format: 'png' },
    );

    expect(planned.map(entry => entry.relativeDir)).toEqual(['2026-11-26', '2026-11-26', '2026-11-26']);
    expect(planned[0].predictedFilename).toBe('NAI-2026-11-26-12-00-00-alpha123.png');
    expect(planned[1].predictedFilename).toBe('NAI-2026-11-26-12-00-00-beta5678.png');
    expect(planned[2].predictedFilename).toBe('NAI-2026-11-26-12-00-01.png');
  });

  it('非本机浏览器打包为无压缩 ZIP，超单卷上限时自动拆分为多个独立可解压 ZIP', async () => {
    const savedBlobs: Array<{ filename: string; blob: Blob }> = [];
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      if (node instanceof HTMLAnchorElement) {
        const latest = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0] as Blob;
        savedBlobs.push({ filename: node.download, blob: latest });
      }
      return node;
    });

    const chunkA = 'A'.repeat(700 * 1024);
    const chunkB = 'B'.repeat(700 * 1024);
    const chunkC = 'C'.repeat(700 * 1024);
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/img/1') return { ok: true, blob: async () => makePngBlob(chunkA) };
      if (url === '/img/2') return { ok: true, blob: async () => makePngBlob(chunkB) };
      return { ok: true, blob: async () => makePngBlob(chunkC) };
    });
    vi.stubGlobal('fetch', fetchMock);

    const ts = new Date(2026, 10, 26, 12, 0, 0).getTime();
    const result = await batchDownloadImages(
      [
        { id: '1', imageUrl: '/img/1', filename: 'a.png', createdAt: ts },
        { id: '2', imageUrl: '/img/2', filename: 'b.png', createdAt: ts },
        { id: '3', imageUrl: '/img/3', filename: 'c.png', createdAt: ts },
      ],
      {
        archivePrefix: 'NAI-测试导出',
        groupByDate: true,
        maxZipPartBytes: 1024 * 1024, // 1 MiB 触发拆卷
      },
    );

    expect(result.mode).toBe('zip');
    expect(result.exported).toBe(3);
    expect(result.failed).toBe(0);
    expect(result.partCount).toBe(3);
    expect(savedBlobs).toHaveLength(3);
    expect(savedBlobs[0].filename).toMatch(/^NAI-测试导出-\d{8}-\d{6}-part1\.zip$/);
    expect(savedBlobs[1].filename).toMatch(/^NAI-测试导出-\d{8}-\d{6}-part2\.zip$/);
    expect(savedBlobs[2].filename).toMatch(/^NAI-测试导出-\d{8}-\d{6}-part3\.zip$/);

    const part1 = await JSZip.loadAsync(await blobToArrayBuffer(savedBlobs[0].blob));
    expect(Object.keys(part1.files).filter(name => !part1.files[name].dir)).toEqual(['2026-11-26/a.png']);
    expect(await part1.file('2026-11-26/a.png')!.async('string')).toBe(chunkA);
  });

  it('本机目录模式启用跳过已存在时预检跳过免拉图，其余逐张流式写入并汇总结果', async () => {
    vi.stubGlobal('location', { hostname: 'localhost' });
    const written: Array<{ filename: string; subdir: string; skip: string }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/local-maintenance/export-location') {
        const headers = (init?.headers || {}) as Record<string, string>;
        if (headers['content-type'] === 'application/octet-stream') {
          written.push({
            filename: decodeURIComponent(headers['x-nai-export-filename']),
            subdir: headers['x-nai-export-subdir'] ? decodeURIComponent(headers['x-nai-export-subdir']) : '',
            skip: headers['x-nai-export-skip-existing'] || '',
          });
          return { ok: true, json: async () => ({ saved: true, skipped: false, cancelled: false, filename: decodeURIComponent(headers['x-nai-export-filename']) }) };
        }
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.action === 'prepareBatch') {
          return { ok: true, json: async () => ({ token: 'tok-1', directory: 'D:\\Exports' }) };
        }
        if (body.action === 'checkBatchExists') {
          return { ok: true, json: async () => ({ exists: [true, false] }) };
        }
        if (body.action === 'closeBatch') {
          return { ok: true, json: async () => ({ ok: true }) };
        }
      }
      if (url === '/img/2') {
        return { ok: true, blob: async () => makePngBlob('image-2-bytes') };
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const ts = new Date(2026, 10, 26, 8, 0, 0).getTime();
    const result = await batchDownloadImages(
      [
        { id: '1', imageUrl: '/img/1', filename: 'already.png', createdAt: ts },
        { id: '2', imageUrl: '/img/2', filename: 'fresh.png', createdAt: ts },
      ],
      { groupByDate: true, skipExisting: true },
    );

    expect(result).toMatchObject({
      mode: 'local-dir',
      directory: 'D:\\Exports',
      exported: 1,
      skipped: 1,
      failed: 0,
      cancelled: false,
    });
    // 第一张已被 checkBatchExists 跳过，绝不应发 fetch('/img/1')
    expect(fetchMock).not.toHaveBeenCalledWith('/img/1');
    expect(written).toEqual([{ filename: 'fresh.png', subdir: '2026-11-26', skip: '1' }]);
    expect(formatBatchExportSummary(result).message).toBe('已导出 1 张图片到文件夹 · 跳过已存在 1 张');
  });

  it('全局开启悬浮按钮下载 JSON 时，批量下载默认仍导出 PNG 图片，仅显式传 format=json 才导出 JSON', async () => {
    setImageDownloadFormat('json');
    const savedBlobs: Array<{ filename: string; blob: Blob }> = [];
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      if (node instanceof HTMLAnchorElement) {
        const latest = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0] as Blob;
        savedBlobs.push({ filename: node.download, blob: latest });
      }
      return node;
    });

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => makePngBlob('png-bytes') })));

    const defaultResult = await batchDownloadImages(
      [
        { id: '1', imageUrl: '/img/1', filename: 'a.png', generationData: { prompt: '1girl, solo', negativePrompt: 'lowres' } },
        { id: '2', imageUrl: '/img/2', filename: 'b.png', generationData: { prompt: 'scenery', negativePrompt: '' } },
      ],
      { archivePrefix: 'NAI-PNG' },
    );
    expect(defaultResult.format).toBe('png');
    expect(formatBatchExportSummary(defaultResult).message).toBe('已打包导出 2 张图片');
    const pngArchive = await JSZip.loadAsync(await blobToArrayBuffer(savedBlobs[0].blob));
    expect(await pngArchive.file('a.png')!.async('string')).toBe('png-bytes');

    savedBlobs.length = 0;
    const jsonResult = await batchDownloadImages(
      [
        { id: '1', imageUrl: '/img/1', filename: 'a.png', generationData: { prompt: '1girl, solo', negativePrompt: 'lowres' } },
        { id: '2', imageUrl: '/img/2', filename: 'b.png', generationData: { prompt: 'scenery', negativePrompt: '' } },
      ],
      { archivePrefix: 'NAI-JSON', format: 'json' },
    );

    expect(jsonResult.exported).toBe(2);
    expect(jsonResult.format).toBe('json');
    expect(formatBatchExportSummary(jsonResult).message).toBe('已打包导出 2 份生成信息');
    expect(savedBlobs).toHaveLength(1);
    const archive = await JSZip.loadAsync(await blobToArrayBuffer(savedBlobs[0].blob));
    const parsedA = JSON.parse(await archive.file('a.json')!.async('string'));
    expect(parsedA.prompt).toBe('1girl, solo');
    expect(parsedA.negativePrompt).toBe('lowres');
  });

  it('notifyBatchExportResult 仅在本机目录成功落盘时附带打开文件夹操作', async () => {
    vi.stubGlobal('location', { hostname: 'localhost' });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    vi.stubGlobal('fetch', fetchMock);
    const notify = vi.fn();

    notifyBatchExportResult(
      { mode: 'local-dir', format: 'json', total: 2, exported: 2, skipped: 0, failed: 0, cancelled: false, directory: 'D:\\NAI-Pictures', partCount: 0, failures: [] },
      notify,
    );
    expect(notify).toHaveBeenCalledOnce();
    expect(notify.mock.calls[0][0]).toBe('已导出 2 份生成信息到文件夹');
    expect(notify.mock.calls[0][2]?.action?.label).toBe('打开文件夹');
    await notify.mock.calls[0][2].action.onClick();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action: 'openDirectory', path: 'D:\\NAI-Pictures' });

    notify.mockClear();
    notifyBatchExportResult(
      { mode: 'zip', format: 'png', total: 2, exported: 2, skipped: 0, failed: 0, cancelled: false, partCount: 1, failures: [] },
      notify,
    );
    expect(notify).toHaveBeenCalledWith('已打包导出 2 张图片', 'success');
  });

  it('开启按类型归档时批量导出自动落入分类子目录并叠加日期目录', async () => {
    vi.stubGlobal('location', { hostname: 'localhost' });
    const checkedItems: Array<{ filename: string; relativeDir?: string }> = [];
    const written: Array<{ filename: string; subdir: string }> = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/local-maintenance/export-location') {
        const headers = (init?.headers || {}) as Record<string, string>;
        if (headers['content-type'] === 'application/octet-stream') {
          written.push({
            filename: decodeURIComponent(headers['x-nai-export-filename']),
            subdir: headers['x-nai-export-subdir'] ? decodeURIComponent(headers['x-nai-export-subdir']) : '',
          });
          return { ok: true, json: async () => ({ saved: true, skipped: false, cancelled: false, filename: decodeURIComponent(headers['x-nai-export-filename']) }) };
        }
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.action === 'prepareBatch') return { ok: true, json: async () => ({ token: 'tok-cat', directory: 'D:\\Exports', organizeByCategory: true }) };
        if (body.action === 'checkBatchExists') {
          checkedItems.push(...body.items);
          return { ok: true, json: async () => ({ exists: body.items.map(() => false) }) };
        }
        if (body.action === 'closeBatch') return { ok: true, json: async () => ({ ok: true }) };
      }
      return { ok: true, blob: async () => makePngBlob('bytes') };
    }));

    const ts = new Date(2026, 11, 15, 16, 0, 0).getTime();
    const result = await batchDownloadImages(
      [
        { id: '1', imageUrl: '/img/1', filename: 'a.png', createdAt: ts },
        { id: '2', imageUrl: '/img/2', filename: 'b.png', createdAt: ts },
      ],
      { category: 'images-generated', groupByDate: true, skipExisting: true },
    );

    expect(checkedItems).toEqual([
      { filename: 'a.png', relativeDir: '图片/生成/2026-12-15' },
      { filename: 'b.png', relativeDir: '图片/生成/2026-12-15' },
    ]);
    expect(written).toEqual([
      { filename: 'a.png', subdir: '图片/生成/2026-12-15' },
      { filename: 'b.png', subdir: '图片/生成/2026-12-15' },
    ]);
    expect(result.directory).toBe('D:\\Exports\\图片\\生成');
  });
});

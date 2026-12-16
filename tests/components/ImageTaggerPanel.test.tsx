// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImageTaggerAction, ImageTaggerPanel } from '../../components/ImageTaggerPanel';
import { ConfirmDialogProvider } from '../../components/ConfirmDialog';
import { imageTaggerService } from '../../services/imageTaggerService';
import { IMPORT_SESSION_KEY } from '../../services/metadataService';

const taggerModel = { id: 'SmilingWolf/wd-vit-tagger-v3', label: 'WD ViT V3', description: '轻量均衡', threshold: 0.35, characterThreshold: 0.85, downloaded: true, totalBytes: 378536310, receivedBytes: 378536310, stage: 'ready' as const, error: '' };
const taggerStatus = { model: taggerModel.id, downloaded: true, models: [taggerModel], busy: false, downloadingModel: null };

vi.mock('../../services/imageTaggerService', () => ({
  imageTaggerService: {
    getStatus: vi.fn(),
    tagFile: vi.fn(async () => ({
      tags: [{ name: 'blue_hair', category: 'general', confidence: 0.9 }, { name: 'long_hair', category: 'general', confidence: 0.8 }],
      character: [], general: [], rating: null,
    })),
  },
}));
const originalUrl = URL;
beforeEach(() => {
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['synthetic'], { type: 'image/png' }) })));
  vi.stubGlobal('URL', class extends originalUrl {
    static createObjectURL = vi.fn(() => 'blob:synthetic');
    static revokeObjectURL = vi.fn();
  });
  vi.mocked(imageTaggerService.getStatus).mockReset().mockResolvedValue(taggerStatus);
  sessionStorage.clear();
});
const renderPanel = (ui: React.ReactElement) => render(<ConfirmDialogProvider>{ui}</ConfirmDialogProvider>);
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('图片识别入口与当前图片衔接', () => {
  it('选用 EVA02 后使用对应名称和阈值，不再沿用 ViT 默认值', async () => {
    vi.mocked(imageTaggerService.getStatus).mockResolvedValue({ model: 'eva', downloaded: true, models: [{ id: 'eva', label: 'WD EVA02-Large V3', description: '', threshold: 0.53, characterThreshold: 0.85, downloaded: true, stage: 'ready', totalBytes: 1_260_000_000, receivedBytes: 1_260_000_000, error: '' }], busy: false, downloadingModel: null });
    renderPanel(<ImageTaggerPanel open imageUrl="/api/media/eva.png" onClose={vi.fn()} onInsert={vi.fn()} notify={vi.fn()} />);
    await waitFor(() => expect(imageTaggerService.tagFile).toHaveBeenCalledWith(expect.any(File), { threshold: 0.53, characterThreshold: 0.85, model: 'eva' }));
    expect(screen.getAllByText(/WD EVA02-Large V3/).length).toBeGreaterThan(0);
  });

  it('自动识别失败展示真实模型错误，不误报为图片无法读取', async () => {
    const notify = vi.fn(); vi.mocked(imageTaggerService.tagFile).mockRejectedValueOnce(new Error('模型下载失败（HTTP 503）'));
    renderPanel(<ImageTaggerPanel open imageUrl="/api/media/failure.png" onClose={vi.fn()} onInsert={vi.fn()} notify={notify} />);
    await waitFor(() => expect(notify).toHaveBeenCalledWith('模型下载失败（HTTP 503）', 'error'));
  });
  it('实验室默认面板保留原名称和追加语义', () => {
    renderPanel(<ImageTaggerPanel open onClose={vi.fn()} onInsert={vi.fn()} notify={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: '图片反推 Tag' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '追加 0 个 Tag 到全局提示词' })).toBeTruthy();
  });

  it('面板打开时可直接粘贴图片并开始识别', async () => {
    renderPanel(<ImageTaggerPanel open onClose={vi.fn()} onInsert={vi.fn()} notify={vi.fn()} />);
    await waitFor(() => expect((screen.getByRole('button', { name: '点击、拖拽或粘贴图片' }) as HTMLButtonElement).disabled).toBe(false));
    const image = new File(['image'], 'pasted.png', { type: 'image/png' });
    fireEvent.paste(screen.getByRole('dialog', { name: '图片反推 Tag' }), { clipboardData: { files: [image], items: [] } });
    await waitFor(() => expect(imageTaggerService.tagFile).toHaveBeenCalledWith(image, { threshold: 0.35, characterThreshold: 0.85, model: taggerModel.id }));
    expect(screen.getByAltText('待识别图片')).toBeTruthy();
  });

  it('图片识别直接可达，不单独藏进更多，绑定图片并仅追加勾选结果', async () => {
    const onInsert = vi.fn();
    renderPanel(<div className="agent-stage"><ImageTaggerAction text imageUrl="/api/media/test-original.png" onInsert={onInsert} notify={vi.fn()} /></div>);
    expect(screen.queryByRole('button', { name: '更多' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '识别图片 Tag' }));
    expect(screen.queryByRole('dialog', { name: '图片工具' })).toBeNull();
    const panel = screen.getByRole('dialog', { name: '识别图片 Tag' });
    expect(panel.closest('.agent-stage')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: '追加 2 个 Tag 到全局提示词' }).hasAttribute('disabled')).toBe(false));
    expect(fetch).toHaveBeenCalledWith('/api/media/test-original.png', { signal: expect.any(AbortSignal) });
    expect(imageTaggerService.tagFile).toHaveBeenCalledWith(expect.objectContaining({ type: 'image/png' }), { threshold: 0.35, characterThreshold: 0.85, model: taggerModel.id });
    fireEvent.click(screen.getByRole('button', { name: /long hair/ }));
    fireEvent.click(screen.getByRole('button', { name: '追加 1 个 Tag 到全局提示词' }));
    expect(onInsert).toHaveBeenCalledWith('blue hair');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('当前图片识别结果可以继续送入实验室，保持追加而非替换', async () => {
    renderPanel(<ImageTaggerAction text imageUrl="/api/media/current.png" notify={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '识别图片 Tag' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '加进全局正面提示词' }).hasAttribute('disabled')).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: '加进全局正面提示词' }));
    const payload = JSON.parse(sessionStorage.getItem(IMPORT_SESSION_KEY)!);
    expect(payload.mode).toBe('append-prompt');
    expect(payload.prompt).toBe('blue hair, long hair');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('外部图库点名要角色提示词时携带独立目标，不被写进全局正面', async () => {
    renderPanel(<ImageTaggerAction text imageUrl="/api/media/current.png" notify={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '识别图片 Tag' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '加进角色提示词' }).hasAttribute('disabled')).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: '加进角色提示词' }));
    const payload = JSON.parse(sessionStorage.getItem(IMPORT_SESSION_KEY)!);
    expect(payload.mode).toBe('append-character');
    expect(payload.prompt).toBe('blue hair, long hair');
  });

  it('从图片详情打开后位于大图上方，Escape 只关闭识别层', async () => {
    const closeDetail = vi.fn();
    window.addEventListener('keydown', closeDetail);
    try {
      renderPanel(<ImageTaggerAction text imageUrl="/api/media/current.png" notify={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: '识别图片 Tag' }));
      await waitFor(() => expect(screen.getByRole('button', { name: '加进全局正面提示词' }).hasAttribute('disabled')).toBe(false));
      expect(screen.getByRole('dialog', { name: '识别图片 Tag' }).classList.contains('z-[2000]')).toBe(true);
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(closeDetail).not.toHaveBeenCalled();
    } finally { window.removeEventListener('keydown', closeDetail); }
  });
});

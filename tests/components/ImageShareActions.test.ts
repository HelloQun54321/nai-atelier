import { PressRevealSurface } from '../../components/PressRevealSurface';
import { longPress } from '../support/touchEvents';
// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImageShareActions, ImageShareOverlay } from '../../components/ImageShareActions';
import { copySharedImage, downloadSharedImage, setCleanSharedImages } from '../../services/imageSharing';
import { openExportDirectory, type ExportReceipt } from '../../services/exportLocation';
import { toggleCollectionTarget } from '../../services/collectionFavorites';
import { setLanguage, t } from '../../services/i18n';

vi.mock('../../services/imageSharing', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/imageSharing')>(),
  copySharedImage: vi.fn(async () => {}),
  downloadSharedImage: vi.fn(async (): Promise<ExportReceipt> => ({ saved: false, cancelled: false, browserDownload: true })),
}));
vi.mock('../../services/exportLocation', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/exportLocation')>(),
  openExportDirectory: vi.fn(async () => {}),
}));
beforeEach(() => {
  localStorage.clear();
  vi.mocked(copySharedImage).mockReset().mockResolvedValue();
  vi.mocked(downloadSharedImage).mockReset().mockResolvedValue({ saved: false, cancelled: false, browserDownload: true });
  vi.mocked(openExportDirectory).mockReset().mockResolvedValue();
});
afterEach(() => { cleanup(); setLanguage('zh-CN'); vi.unstubAllGlobals(); });

describe('共用图片分享操作', () => {
  it('样张工具可省去第二个收藏入口，仍复制当前图片', async () => {
    render(React.createElement(ImageShareActions, { imageUrl: '/sample.png', filename: 'sample.png', showFavorite: false }));
    expect(screen.queryByRole('button', { name: '收藏' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '复制图片' }));
    await waitFor(() => expect(copySharedImage).toHaveBeenCalledWith('/sample.png', false));
  });
  it('可关闭下载与复制，只保留爱心', () => {
    render(React.createElement(ImageShareActions, { imageUrl: '/sample.png', filename: 'sample.png', showTransfer: false }));
    expect(screen.getByRole('button', { name: '收藏' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '下载图片' })).toBeNull();
    expect(screen.queryByRole('button', { name: '复制图片' })).toBeNull();
  });
  it('图片下载与复制的提示及无障碍名称随界面语言原位切换', () => {
    render(React.createElement(ImageShareActions, { imageUrl: '/synthetic.png', filename: 'synthetic.png', variant: 'card' }));
    for (const language of ['zh-TW', 'en', 'ja', 'ko'] as const) {
      act(() => setLanguage(language));
      for (const label of ['下载图片', '复制图片']) {
        const translated = t(label); expect(translated).not.toBe(label);
        expect(screen.getByRole('button', { name: translated }).title).toBe(translated);
      }
    }
  });
  it('用户取消保存保持安静并恢复操作按钮', async () => {
    vi.mocked(downloadSharedImage).mockRejectedValue(new DOMException('已取消保存', 'AbortError'));
    const notify = vi.fn();
    render(React.createElement(ImageShareActions, { imageUrl: '/original.png', filename: 'NAI.png', notify }));
    const button = screen.getByRole('button', { name: '下载图片' }); fireEvent.click(button);
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    expect(notify).not.toHaveBeenCalled(); expect(screen.queryByRole('alert')).toBeNull();
  });
  it('整组爱心在等待时禁用，复制仍可用；失败保留状态并允许重试', async () => {
    let fail!: (error: Error) => void;
    vi.mocked(toggleCollectionTarget).mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    const group = { imageUrl: '/group.png', sourceType: 'pixiv' as const, sourceId: 'group', getGroup: vi.fn(async () => []) };
    const notify = vi.fn();
    render(React.createElement(ImageShareOverlay, { imageUrl: '/group.png', filename: 'group.png', favorite: group, notify }));
    const heart = screen.getByRole('button', { name: '收藏整个作品组' });
    fireEvent.click(heart); fireEvent.click(heart);
    expect(heart.hasAttribute('disabled')).toBe(true);
    expect(heart.classList.contains('hover-reveal-md')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '复制图片' }));
    await waitFor(() => expect(copySharedImage).toHaveBeenCalledWith('/group.png', false));
    await act(async () => fail(new Error('合成收藏失败')));
    expect(notify).toHaveBeenCalledWith('合成收藏失败', 'error');
    expect(heart.getAttribute('aria-pressed')).toBe('false'); expect(heart.hasAttribute('disabled')).toBe(false);
    fireEvent.click(heart);
    await waitFor(() => expect(notify).toHaveBeenCalledWith('已收藏整个作品组', 'success'));
  });
  it('图库浮层固定右上竖排，长按显露，键盘操作不会触发父卡片', () => {
    const parentKey = vi.fn();
    const view = render(React.createElement(PressRevealSurface, { onKeyDown: parentKey }, React.createElement(ImageShareOverlay, { imageUrl: '/synthetic.png', filename: 'synthetic.png' })));
    const surface = view.container.firstElementChild!;
    const group = screen.getByTitle('下载图片').closest('.image-card-actions')!;
    expect(group.className).toContain('absolute right-2 top-2');
    expect(group.classList.contains('image-card-actions')).toBe(true);
    expect(group.classList.contains('hover-reveal-md')).toBe(false);
    expect(screen.getByTitle('收藏').classList.contains('hover-reveal-md')).toBe(true);
    expect(screen.getByTitle('下载图片').classList.contains('hover-reveal-md')).toBe(true);
    expect(surface.hasAttribute('data-press-revealed')).toBe(false);
    longPress(surface);
    expect(surface.getAttribute('data-press-revealed')).toBe('true');
    fireEvent.keyDown(screen.getByTitle('下载图片'), { key: 'Enter' });
    expect(parentKey).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByTitle('下载图片'), { key: 'Escape' });
    expect(parentKey).toHaveBeenCalledOnce();
  });
  it('复制带入当前图片的生成快照，下载仍只输出图片并跟随清洗设置', async () => {
    const generationData = { prompt: 'source scene', negativePrompt: '', params: { width: 832, height: 1216, steps: 23, scale: 5, sampler: 'k_euler_ancestral',
      characters: [{ id: 'source', prompt: 'blue hair', x: 0.2, y: 0.8 }] } };
    setCleanSharedImages(true);
    render(React.createElement(ImageShareActions, { imageUrl: '/source.png', filename: 'source.png', generationData }));
    fireEvent.click(screen.getByRole('button', { name: '复制图片' }));
    await waitFor(() => expect(copySharedImage).toHaveBeenCalledWith('/source.png', true, generationData));
    await waitFor(() => expect((screen.getByRole('button', { name: '下载图片' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: '下载图片' }));
    await waitFor(() => expect(downloadSharedImage).toHaveBeenCalledWith('/source.png', 'source.png', true, generationData, { category: 'images-generated' }));
  });
  it('设置选 JSON 且有生成信息时，下载按钮改为导出生成信息', async () => {
    const { setImageDownloadFormat } = await import('../../services/imageSharing');
    setImageDownloadFormat('json');
    const generationData = { prompt: 'source scene', negativePrompt: 'lowres', params: { steps: 28 } };
    render(React.createElement(ImageShareActions, { imageUrl: '/source.png', filename: 'source.png', generationData }));
    const download = screen.getByRole('button', { name: '下载生成信息' });
    fireEvent.click(download);
    await waitFor(() => expect(downloadSharedImage).toHaveBeenCalledWith('/source.png', 'source.png', false, generationData, { category: 'images-generated' }));
    setImageDownloadFormat('png');
  });
  it('设置为 JSON 时即使没有页面快照也仍然导出生成信息文件', async () => {
    const { setImageDownloadFormat } = await import('../../services/imageSharing');
    setImageDownloadFormat('json');
    render(React.createElement(ImageShareActions, { imageUrl: '/plain.png', filename: 'plain.png' }));
    fireEvent.click(screen.getByRole('button', { name: '下载生成信息' }));
    await waitFor(() => expect(downloadSharedImage).toHaveBeenCalledWith('/plain.png', 'plain.png', false, undefined, { category: 'images-generated' }));
    setImageDownloadFormat('png');
  });
  it.each(['overlay', 'toolbar', 'compact', 'card'] as const)('%s 收藏始终排在下载与复制之前，复制和下载都跟随设置', async variant => {
    const parentClick = vi.fn();
    const parentPointerDown = vi.fn();
    const notify = vi.fn();
    render(React.createElement('div', { onClick: parentClick, onPointerDown: parentPointerDown }, React.createElement(ImageShareActions, { imageUrl: '/original-image', filename: 'NAI.png', variant, notify })));
    for (const clean of [false, true, false]) {
      act(() => setCleanSharedImages(clean));
      expect(screen.getAllByRole('button').map(button => button.getAttribute('aria-label'))).toEqual(['收藏', '下载图片', '复制图片']);
      fireEvent.pointerDown(screen.getByRole('button', { name: '复制图片' }));
      fireEvent.click(screen.getByRole('button', { name: '复制图片' }));
      await waitFor(() => expect(copySharedImage).toHaveBeenLastCalledWith('/original-image', clean));
      await waitFor(() => expect(notify).toHaveBeenCalledWith('已复制图片', 'success'));
      await waitFor(() => expect((screen.getByRole('button', { name: '下载图片' }) as HTMLButtonElement).disabled).toBe(false));
      fireEvent.click(screen.getByRole('button', { name: '下载图片' }));
      await waitFor(() => expect(downloadSharedImage).toHaveBeenLastCalledWith('/original-image', 'NAI.png', clean, undefined, { category: 'images-generated' }));
      await waitFor(() => expect((screen.getByRole('button', { name: '复制图片' }) as HTMLButtonElement).disabled).toBe(false));
    }
    expect(parentClick).not.toHaveBeenCalled();
    expect(parentPointerDown).not.toHaveBeenCalled();
  });

  it('缩略图忙碌状态仍服从长按显隐，滚动收起后失败通过现有通知反馈', async () => {
    let rejectDownload!: (error: Error) => void;
    vi.mocked(downloadSharedImage).mockImplementation(() => new Promise((_, reject) => { rejectDownload = reject; }));
    const notify = vi.fn();
    const view = render(React.createElement(PressRevealSurface, { role: 'button', 'aria-label': '作品' }, React.createElement(ImageShareActions, { imageUrl: '/original-image', filename: 'NAI.png', variant: 'card', notify, className: 'flex-col' })));
    const card = view.container.querySelector('.press-reveal-surface')!; longPress(card);
    expect(card.getAttribute('data-press-revealed')).toBe('true');
    const cardQueries = within(card as HTMLElement);
    const download = cardQueries.getByRole('button', { name: '下载图片' });
    expect(download.textContent).toBe('');
    expect(cardQueries.getByRole('button', { name: '复制图片' }).textContent).toBe('');
    fireEvent.click(download);
    fireEvent.scroll(card); expect(card.hasAttribute('data-press-revealed')).toBe(false);
    expect(download.parentElement?.classList.contains('!opacity-100')).toBe(false);
    expect((cardQueries.getByRole('button', { name: '复制图片' }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => rejectDownload(new Error('下载失败')));
    expect(notify).toHaveBeenCalledWith('下载失败', 'error');
    expect(screen.getByRole('alert').className).toBe('sr-only');
    expect((download as HTMLButtonElement).disabled).toBe(false);
  });

  it('操作失败可见，清洗失败不调用原图下载，结束后按钮恢复', async () => {
    setCleanSharedImages(true);
    vi.mocked(downloadSharedImage).mockRejectedValue(new Error('清洗失败'));
    render(React.createElement(ImageShareActions, { imageUrl: '/original-image', filename: 'NAI.png' }));
    fireEvent.click(screen.getByRole('button', { name: '下载图片' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', '清洗失败');
    expect(downloadSharedImage).toHaveBeenCalledTimes(1);
    expect(downloadSharedImage).toHaveBeenCalledWith('/original-image', 'NAI.png', true, undefined, { category: 'images-generated' });
    expect((screen.getByRole('button', { name: '复制图片' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('处理期间不重复发起复制或下载', async () => {
    let resolveCopy!: () => void;
    vi.mocked(copySharedImage).mockImplementation(() => new Promise(resolve => { resolveCopy = resolve; }));
    render(React.createElement(ImageShareActions, { imageUrl: '/original-image', filename: 'NAI.png' }));
    const copy = screen.getByRole('button', { name: '复制图片' });
    fireEvent.click(copy); fireEvent.click(copy);
    fireEvent.click(screen.getByRole('button', { name: '下载图片' }));
    expect(copySharedImage).toHaveBeenCalledTimes(1);
    expect(downloadSharedImage).not.toHaveBeenCalled();
    await act(async () => resolveCopy());
    expect((copy as HTMLButtonElement).disabled).toBe(false);
  });

  it('下载成功后按导出回执发出提示，本机落盘附带打开文件夹动作', async () => {
    const notify = vi.fn();
    render(React.createElement(ImageShareActions, { imageUrl: '/original.png', filename: 'NAI.png', notify }));
    fireEvent.click(screen.getByRole('button', { name: '下载图片' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('已开始下载图片', 'success'));

    notify.mockClear();
    const savedReceipt: ExportReceipt = { saved: true, cancelled: false, path: 'D:\\Exports\\NAI.png', filename: 'NAI.png' };
    vi.mocked(downloadSharedImage).mockResolvedValueOnce(savedReceipt);
    fireEvent.click(screen.getByRole('button', { name: '下载图片' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('已保存图片到 D:\\Exports\\NAI.png', 'success', expect.objectContaining({
      action: expect.objectContaining({ label: '打开文件夹' }),
    })));
    const options = notify.mock.calls[0]?.[2];
    await options.action.onClick();
    expect(openExportDirectory).toHaveBeenCalledWith(savedReceipt);
  });

  it('触屏底栏在下载忙碌期间保留操作按钮并同步禁用态与忙碌态', async () => {
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
      matches: query.includes('coarse'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })));
    let resolveDownload!: (receipt: ExportReceipt) => void;
    vi.mocked(downloadSharedImage).mockImplementation(() => new Promise(resolve => { resolveDownload = resolve; }));
    const notify = vi.fn();
    render(React.createElement(PressRevealSurface, { touchActions: 'bar' }, React.createElement(ImageShareOverlay, { imageUrl: '/original.png', filename: 'NAI.png', notify })));
    const menu = screen.getByRole('menu', { name: '作品操作' });
    const barDownload = within(menu).getByRole('menuitem', { name: '下载图片' });
    fireEvent.click(barDownload);
    await waitFor(() => {
      const busyItem = within(menu).getByRole('menuitem', { name: '下载图片' }) as HTMLButtonElement;
      expect(busyItem.disabled).toBe(true);
      expect(busyItem.getAttribute('aria-busy')).toBe('true');
    });
    await act(async () => resolveDownload({ saved: false, cancelled: false, browserDownload: true }));
    await waitFor(() => expect((within(menu).getByRole('menuitem', { name: '下载图片' }) as HTMLButtonElement).disabled).toBe(false));
    expect(notify).toHaveBeenCalledWith('已开始下载图片', 'success');
  });
});

// 收藏服务的持久化与并发在 services 定向测试中验证，这里隔离页面副作用。
vi.mock('../../services/collectionFavorites', async original => ({
  ...await original<typeof import('../../services/collectionFavorites')>(),
  ensureCollection: vi.fn(async () => {}), loadCollection: vi.fn(async () => []),
  subscribeCollection: () => () => {}, collectionRevision: () => 0, collectionTargetActive: () => false,
  toggleCollectionTarget: vi.fn(async () => true), syncHistoryCollectionFavorites: vi.fn(async () => {}),
}));

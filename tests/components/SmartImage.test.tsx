// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLoadedImageCache, findLoadedDisplayUrl, ImageActivityProvider, prefetchImageUrl, SmartImage } from '../../components/SmartImage';
import { abortMobileThumbnailRequests, buildMediaUrl } from '../../services/mobileImageCache';

class VisibilityObserver {
  static instances: VisibilityObserver[] = [];
  targets: Element[] = [];
  disconnect = vi.fn();
  constructor(private callback: IntersectionObserverCallback) { VisibilityObserver.instances.push(this); }
  observe(target: Element) { if (!this.targets.includes(target)) this.targets.push(target); }
  unobserve(target: Element) { this.targets = this.targets.filter(item => item !== target); }
  emit(...states: boolean[]) { this.emitAt(0, ...states); }
  emitAt(index: number, ...states: boolean[]) {
    const target = this.targets[index];
    this.callback(states.map(isIntersecting => ({ target, isIntersecting } as IntersectionObserverEntry)), this as unknown as IntersectionObserver);
  }
}

let width = 480;
const resizeCallbacks = new Set<() => void>();
beforeEach(() => {
  width = 480; resizeCallbacks.clear(); VisibilityObserver.instances = [];
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
  vi.stubGlobal('IntersectionObserver', VisibilityObserver);
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: () => void) { resizeCallbacks.add(callback); }
    observe() {} disconnect() { resizeCallbacks.delete(this.callback); }
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
});
afterEach(() => { cleanup(); clearLoadedImageCache(); abortMobileThumbnailRequests(); delete document.documentElement.dataset.scrolling; vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('共用缩略图加载', () => {
  it('AITag 同图切换本地源时保留旧画面，新图就绪后释放，失败仍显示重试', () => {
    const view = render(<SmartImage eager retainWhileLoading src="/synthetic-remote.png" alt="同一首图" />);
    const original = screen.getByRole('img');
    fireEvent.load(original);
    view.rerender(<SmartImage eager retainWhileLoading src="/synthetic-local.png" alt="同一首图" />);
    expect(view.container.querySelector('img[aria-hidden="true"]')?.getAttribute('src')).toContain('/synthetic-remote.png');
    expect(view.container.querySelector('img[aria-hidden="true"]')).toBe(original);
    expect(screen.queryByText('加载中…')).toBeNull();
    const current = screen.getByRole('img', { name: '同一首图' });
    expect(current.getAttribute('src')).toBe('/synthetic-local.png');
    fireEvent.load(current);
    expect(view.container.querySelector('img[aria-hidden="true"]')).toBeNull();
    view.rerender(<SmartImage eager retainWhileLoading src="/synthetic-missing.png" alt="同一首图" />);
    fireEvent.error(screen.getByRole('img', { name: '同一首图' }));
    expect(screen.getByRole('button', { name: /加载失败/ })).toBeTruthy();
    expect(view.container.querySelector('img[aria-hidden="true"]')).toBeNull();
  });

  it.each(['v45', 'v5'].flatMap(pack => ['default', 'glass'].map(theme => [pack, theme])))('%s 图包在 %s 主题显式预览透传裁后尺寸，取用地址保持原图，切回默认预览不复用旧地址', (pack, theme) => {
    const root = document.documentElement;
    const material = root.dataset.themeMaterial, customPalette = root.dataset.customPalette;
    root.dataset.themeMaterial = theme === 'glass' ? 'glass' : 'solid';
    root.dataset.customPalette = String(theme === 'glass');
    const source = `/api/artist-samples/image?pack=${pack}&tag=synthetic&index=0&revision=${'a'.repeat(24)}`;
    const dimensions = vi.fn();
    const onLoad: React.ReactEventHandler<HTMLImageElement> = event => dimensions(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight);
    const view = render(<SmartImage eager src={source} thumbnailVariant="thumb-960" previewTransform="artist-sample-padding-v2" alt="图包预览" onLoad={onLoad} />);
    const image = screen.getByRole('img');
    expect(image.getAttribute('src')).toBe(buildMediaUrl(source, 'thumb-960', 'artist-sample-padding-v2'));
    Object.defineProperties(image, { naturalWidth: { value: 610 }, naturalHeight: { value: 768 } });
    fireEvent.load(image);
    expect(dimensions).toHaveBeenLastCalledWith(610, 768);
    view.rerender(<SmartImage eager src={source} thumbnailVariant="thumb-960" alt="图包预览" onLoad={onLoad} />);
    expect(screen.getByRole('img').getAttribute('src')).toBe(buildMediaUrl(source, 'thumb-960'));
    expect(screen.getByRole('img')).not.toBe(image);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByRole('img').getAttribute('src')).toBe(source);
    if (material === undefined) delete root.dataset.themeMaterial; else root.dataset.themeMaterial = material;
    if (customPalette === undefined) delete root.dataset.customPalette; else root.dataset.customPalette = customPalette;
  });

  it.each([1, 2])('侧栏缩窄与同档宽度变化不重渲染已加载图片，放大仍按 %s 倍像素升级', dpr => {
    vi.stubGlobal('devicePixelRatio', dpr);
    width = 240;
    const source = '/api/local-history/synthetic/image';
    const onRender = vi.fn();
    render(<React.Profiler id="thumbnail" onRender={onRender}><SmartImage eager src={source} alt="自适应图" /></React.Profiler>);
    const image = screen.getByRole('img');
    fireEvent.load(image);
    expect(image.getAttribute('src')).toBe(buildMediaUrl(source, dpr === 1 ? 'thumb-240' : 'thumb-480'));
    onRender.mockClear();
    for (const nextWidth of [239, 200, 160, 0, 200, 240]) {
      act(() => { width = nextWidth; resizeCallbacks.forEach(callback => callback()); });
      expect(screen.getByRole('img')).toBe(image);
    }
    expect(onRender).not.toHaveBeenCalled();
    act(() => { width = 241; resizeCallbacks.forEach(callback => callback()); });
    expect(screen.getByRole('img').getAttribute('src')).toBe(buildMediaUrl(source, dpr === 1 ? 'thumb-320' : 'thumb-640'));
  });

  it('首次测量后只向浏览器提交目标尺寸的缩略图地址', () => {
    const source = '/api/local-history/synthetic/image';
    const urls = new Set<string>();
    const capture = () => {
      const url = document.querySelector('img')?.getAttribute('src');
      if (url) urls.add(url);
    };
    render(<React.Profiler id="thumbnail" onRender={capture}><SmartImage eager src={source} alt="预览" /></React.Profiler>);
    expect([...urls]).toEqual([buildMediaUrl(source, 'thumb-480')]);
  });

  it('固定缩略档位和直接图片无需监听宽度，切回自适应源才开始测量', () => {
    const source = '/api/local-history/synthetic/image';
    const view = render(<SmartImage eager src={source} thumbnailVariant="thumb-960" alt="固定图" />);
    expect(resizeCallbacks.size).toBe(0);
    expect(screen.getByRole('img').getAttribute('src')).toBe(buildMediaUrl(source, 'thumb-960'));
    view.rerender(<SmartImage eager src="/synthetic.png" alt="直接图" />);
    expect(resizeCallbacks.size).toBe(0);
    expect(screen.getByRole('img').getAttribute('src')).toBe('/synthetic.png');
    view.rerender(<SmartImage eager src={source} alt="自适应图" />);
    expect(resizeCallbacks.size).toBe(1);
    expect(screen.getByRole('img').getAttribute('src')).toBe(buildMediaUrl(source, 'thumb-480'));
  });

  it('同批先离开后进入预取区仍激活历史缩略图，离屏卡片继续等待，且同容器共用单个观察器', () => {
    const source = '/api/local-history/synthetic/image';
    render(<><SmartImage src={source} thumbnailVariant="thumb-960" alt="历史图" /><SmartImage src="/offscreen.png" alt="离屏图" /></>);
    expect(VisibilityObserver.instances).toHaveLength(1);
    expect(screen.queryByRole('img')).toBeNull();
    act(() => VisibilityObserver.instances[0].emitAt(0, false, true));
    const image = screen.getByRole('img', { name: '历史图' });
    expect(image.getAttribute('src')).toBe(buildMediaUrl(source, 'thumb-960'));
    expect(image.getAttribute('loading')).toBe('eager');
    fireEvent.load(image);
    expect(screen.queryByRole('img', { name: '离屏图' })).toBeNull();
  });

  it('会话内已成功解码的缩略图重新挂载时直接可见，不闪现骨架占位', () => {
    const source = '/api/local-history/synthetic-cached/image';
    const first = render(<SmartImage eager thumbnailVariant="thumb-960" src={source} alt="缓存图" />);
    const image = screen.getByRole('img', { name: '缓存图' });
    expect(image.className).toContain('opacity-0');
    Object.defineProperties(image, { naturalWidth: { value: 640 }, naturalHeight: { value: 960 } });
    fireEvent.load(image);
    first.unmount();
    render(<SmartImage eager thumbnailVariant="thumb-960" src={source} alt="缓存图" />);
    expect(screen.getByRole('img', { name: '缓存图' }).className).toContain('opacity-100');
    expect(screen.queryByText('加载中…')).toBeNull();
  });

  it('渐进高清源也处理同批后续进入记录，不影响已显示的低清图', () => {
    render(<SmartImage src="/preview.png" upgradeSrc="/clear.png" alt="渐进图" />);
    act(() => VisibilityObserver.instances[0].emit(true));
    const preview = screen.getByRole('img'); fireEvent.load(preview);
    act(() => VisibilityObserver.instances[1].emit(false, true));
    const upgrade = document.querySelector<HTMLImageElement>('img[aria-hidden="true"]')!;
    expect(upgrade?.getAttribute('src')).toBe('/clear.png');
    fireEvent.error(upgrade);
  });

  it('原图回退仍经过需要 Referer 的网关代理', () => {
    const source = 'https://ai-img.10118899.xyz/nai/1/synthetic.webp';
    render(<SmartImage eager src={source} alt="AITag 图" />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByRole('img').getAttribute('src')).toBe(buildMediaUrl(source, 'original'));
  });

  it('eager 非网关图片失败后点击重试会重新挂载图片', () => {
    render(<SmartImage eager src="/synthetic.png" alt="本地图" />);
    fireEvent.error(screen.getByRole('img'));
    fireEvent.click(screen.getByRole('button', { name: /加载失败/ }));
    const image = screen.getByRole('img');
    expect(image.getAttribute('src')).toBe('/synthetic.png');
    fireEvent.load(image);
  });

  it('普通懒加载卡片重试后重新进入预取区仍能挂载图片', () => {
    render(<SmartImage src="/synthetic.png" alt="重试图" />);
    act(() => VisibilityObserver.instances[0].emit(true));
    fireEvent.error(screen.getByRole('img'));
    fireEvent.click(screen.getByRole('button', { name: /加载失败/ }));
    act(() => VisibilityObserver.instances.at(-1)!.emit(true));
    expect(screen.getByRole('img').getAttribute('src')).toBe('/synthetic.png');
  });

  it('主图失败后重试也重新启动 eager 高清升级源', () => {
    render(<SmartImage eager src="/synthetic.png" upgradeSrc="/synthetic-clear.png" alt="高清重试图" />);
    fireEvent.error(document.querySelector('img[aria-hidden="true"]')!);
    fireEvent.error(screen.getByRole('img'));
    fireEvent.click(screen.getByRole('button', { name: /加载失败/ }));
    const upgrade = document.querySelector<HTMLImageElement>('img[aria-hidden="true"]')!;
    expect(upgrade?.getAttribute('src')).toBe('/synthetic-clear.png');
    fireEvent.load(upgrade);
    expect(screen.queryByText('加载中…')).toBeNull();
  });

  it('手机缩略请求失败后走代理原图，换图时丢弃旧请求的迟到结果', async () => {
    vi.mocked(window.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    const source = 'https://ai-img.10118899.xyz/nai/1/synthetic.webp';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 502 }));
    const view = render(<SmartImage eager src={source} alt="手机图" />);
    await waitFor(() => expect(screen.getByRole('img').getAttribute('src')).toBe(buildMediaUrl(source, 'original')));
    let resolveOld!: (response: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
    view.rerender(<SmartImage eager src="/api/assets/synthetic-old.png" alt="手机图" />);
    view.rerender(<SmartImage eager src="/synthetic-new.png" alt="手机图" />);
    await act(async () => resolveOld({ ok: true, blob: async () => new Blob(['synthetic'], { type: 'image/webp' }) } as Response));
    expect(screen.getByRole('img').getAttribute('src')).toBe('/synthetic-new.png');
    fireEvent.load(screen.getByRole('img'));
    expect(screen.getByRole('img').className).toContain('opacity-100');
  });

  it('已回退原图后放大卡片不会把同一张已加载图片重新隐藏', () => {
    render(<SmartImage eager src="/api/local-history/synthetic/image" alt="回退图" />);
    fireEvent.error(screen.getByRole('img'));
    fireEvent.load(screen.getByRole('img'));
    width = 960;
    act(() => resizeCallbacks.forEach(callback => callback()));
    expect(screen.getByRole('img').className).toContain('opacity-100');
  });

  it('切走保留已加载图片，隐藏期间不激活新图，切回继续处理进入记录', () => {
    const draw = (active: boolean) => <ImageActivityProvider active={active}><SmartImage src="/visible.png" alt="已加载图" /><SmartImage src="/later.png" alt="待加载图" /></ImageActivityProvider>;
    const view = render(draw(true));
    act(() => VisibilityObserver.instances[0].emit(true));
    fireEvent.load(screen.getByRole('img'));
    view.rerender(draw(false));
    expect(screen.getByRole('img').className).toContain('opacity-100');
    expect(screen.queryByRole('img', { name: '待加载图' })).toBeNull();
    view.rerender(draw(true));
    act(() => VisibilityObserver.instances.at(-1)!.emit(false, true));
    expect(screen.getByRole('img', { name: '待加载图' }).getAttribute('src')).toBe('/later.png');
  });

  it('已加载过的图片卸载再重新挂载时首帧直接呈现，不再闪现加载中占位', () => {
    const first = render(<SmartImage src="/cached-card.png" alt="缓存图" />);
    act(() => VisibilityObserver.instances[0].emit(true));
    const img = screen.getByRole('img', { name: '缓存图' });
    Object.defineProperties(img, { naturalWidth: { value: 640 }, naturalHeight: { value: 960 } });
    fireEvent.load(img);
    expect(img.className).toContain('opacity-100');
    first.unmount();

    // 虚拟滚动重新挂载同一张图：不需再等 IntersectionObserver，首帧直接 opacity-100 且无加载中
    render(<SmartImage src="/cached-card.png" alt="缓存图" />);
    const remounted = screen.getByRole('img', { name: '缓存图' });
    expect(remounted.getAttribute('src')).toBe('/cached-card.png');
    expect(remounted.className).toContain('opacity-100');
    expect(screen.queryByText('加载中…')).toBeNull();
  });

  it('高速甩屏期间延迟激活并支持离屏撤回释放连接，已加载卡片离开视口仍保持显示', () => {
    vi.useFakeTimers();
    document.documentElement.dataset.fastScrolling = 'true';
    render(<>
      <SmartImage src="/fling-skip.png" alt="甩过图" />
      <SmartImage src="/fling-stay.png" alt="停稳图" />
    </>);
    const observer = VisibilityObserver.instances[0];
    act(() => observer.emitAt(0, true));
    act(() => observer.emitAt(1, true));
    expect(screen.queryByRole('img', { name: '甩过图' })).toBeNull();
    expect(screen.queryByRole('img', { name: '停稳图' })).toBeNull();

    // 甩过图在延迟窗口内离开视口：永不发起请求。
    act(() => observer.emitAt(0, false));
    act(() => { vi.advanceTimersByTime(100); });
    expect(screen.queryByRole('img', { name: '甩过图' })).toBeNull();
    const stayImage = screen.getByRole('img', { name: '停稳图' });
    expect(stayImage.getAttribute('src')).toBe('/fling-stay.png');

    // 停稳图尚未加载完又离开视口：撤回激活释放 HTTP/1.1 连接。
    act(() => observer.emitAt(1, false));
    expect(screen.queryByRole('img', { name: '停稳图' })).toBeNull();

    // 重新进入并完成解码后，再次离开视口仍保留显示。
    act(() => observer.emitAt(1, true));
    act(() => { vi.advanceTimersByTime(100); });
    const reloaded = screen.getByRole('img', { name: '停稳图' });
    fireEvent.load(reloaded);
    act(() => observer.emitAt(1, false));
    expect(screen.getByRole('img', { name: '停稳图' }).className).toContain('opacity-100');
    delete document.documentElement.dataset.fastScrolling;
  });

  it('普通匀速滚动（非高速甩屏）时 0 延迟立刻预加载，不拖慢自动滚动体验', () => {
    vi.useFakeTimers();
    document.documentElement.dataset.scrolling = 'true';
    delete document.documentElement.dataset.fastScrolling;
    render(<SmartImage src="/steady-auto-scroll.png" alt="匀速图" />);
    const observer = VisibilityObserver.instances[0];
    act(() => observer.emitAt(0, true));
    expect(screen.getByRole('img', { name: '匀速图' }).getAttribute('src')).toBe('/steady-auto-scroll.png');
    delete document.documentElement.dataset.scrolling;
  });

  it('高速甩屏中命中会话缓存的图片仍 0ms 直接呈现，无需等待甩屏延迟', () => {
    const source = '/cached-during-scroll.png';
    const first = render(<SmartImage eager src={source} alt="缓存图" />);
    const img = screen.getByRole('img', { name: '缓存图' });
    Object.defineProperties(img, { naturalWidth: { value: 400 }, naturalHeight: { value: 600 } });
    fireEvent.load(img);
    expect(findLoadedDisplayUrl(source)).toBe(source);
    first.unmount();

    vi.useFakeTimers();
    document.documentElement.dataset.fastScrolling = 'true';
    render(<SmartImage src={source} alt="缓存图" />);
    expect(screen.getByRole('img', { name: '缓存图' }).className).toContain('opacity-100');
    expect(screen.queryByText('加载中…')).toBeNull();
    delete document.documentElement.dataset.fastScrolling;
  });

  it('移动端隐藏保活标签页时释放 ObjectURL，切回后自动恢复', async () => {
    vi.mocked(window.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    const originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    const revokeSpy = vi.fn();
    let seq = 0;
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: vi.fn(() => `blob:synthetic-${++seq}`) });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: revokeSpy });
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => ({
      ok: true,
      blob: async () => new Blob(['synthetic'], { type: 'image/webp' }),
    })));
    try {
      const source = '/api/local-history/mobile-tab/image';
      const view = render(<ImageActivityProvider active><SmartImage eager src={source} alt="手机页图" /></ImageActivityProvider>);
      await waitFor(() => expect(screen.getByRole('img', { name: '手机页图' }).getAttribute('src')).toBe('blob:synthetic-1'));
      view.rerender(<ImageActivityProvider active={false}><SmartImage eager src={source} alt="手机页图" /></ImageActivityProvider>);
      expect(revokeSpy).toHaveBeenCalledWith('blob:synthetic-1');
      expect(screen.queryByRole('img', { name: '手机页图' })).toBeNull();
      view.rerender(<ImageActivityProvider active><SmartImage eager src={source} alt="手机页图" /></ImageActivityProvider>);
      await waitFor(() => expect(screen.getByRole('img', { name: '手机页图' }).getAttribute('src')).toBe('blob:synthetic-2'));
      view.unmount();
    } finally {
      if (originalCreate) Object.defineProperty(URL, 'createObjectURL', originalCreate);
      else delete (URL as Partial<typeof URL>).createObjectURL;
      if (originalRevoke) Object.defineProperty(URL, 'revokeObjectURL', originalRevoke);
      else delete (URL as Partial<typeof URL>).revokeObjectURL;
    }
  });

  it('详情 placeholderSrc 垫底时不闪加载中，主图就绪后无缝切换', () => {
    const view = render(<SmartImage eager src="/full.png" placeholderSrc="/thumb.png" alt="详情图" />);
    const placeholder = view.container.querySelector('img[aria-hidden="true"]');
    expect(placeholder?.getAttribute('src')).toBe('/thumb.png');
    expect(screen.queryByText('加载中…')).toBeNull();
    const main = screen.getByRole('img', { name: '详情图' });
    expect(main.className).toContain('opacity-0');
    fireEvent.load(main);
    expect(view.container.querySelector('img[aria-hidden="true"]')).toBeNull();
    expect(screen.getByRole('img', { name: '详情图' }).className).toContain('opacity-100');
  });

  it('prefetchImageUrl 限制并发数为 2 并支持取消最早的在途预取', () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => {
      if (init?.signal) signals.push(init.signal);
      return new Promise(() => {});
    }));
    prefetchImageUrl('/prefetch-1.png');
    prefetchImageUrl('/prefetch-2.png');
    const cancel3 = prefetchImageUrl('/prefetch-3.png');
    expect(signals).toHaveLength(3);
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
    expect(signals[2].aborted).toBe(false);
    cancel3();
    expect(signals[2].aborted).toBe(true);
  });
});

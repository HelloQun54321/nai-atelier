// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  findScrollRootFast,
  observeIntersection,
  observeResize,
  readMediaQueryMatches,
  subscribeMediaQuery,
  subscribeWindowEvent,
} from '../../services/sharedObservers';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('sharedObservers', () => {
  it('同滚动容器与同 rootMargin 共用单个 IntersectionObserver，最后一个目标卸载才 disconnect', () => {
    const instances: Array<{
      callback: IntersectionObserverCallback;
      observe: ReturnType<typeof vi.fn>;
      unobserve: ReturnType<typeof vi.fn>;
      disconnect: ReturnType<typeof vi.fn>;
    }> = [];
    vi.stubGlobal('IntersectionObserver', class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      constructor(public callback: IntersectionObserverCallback) { instances.push(this); }
    });
    const a = document.createElement('div');
    const b = document.createElement('div');
    const onA = vi.fn();
    const onB = vi.fn();
    const stopA = observeIntersection(a, { rootMargin: '600px 0px' }, onA);
    const stopB = observeIntersection(b, { rootMargin: '600px 0px' }, onB);
    expect(instances).toHaveLength(1);
    expect(instances[0].observe).toHaveBeenCalledTimes(2);
    instances[0].callback([{ target: a, isIntersecting: true } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(onA).toHaveBeenCalledTimes(1);
    expect(onB).not.toHaveBeenCalled();
    stopA();
    expect(instances[0].unobserve).toHaveBeenCalledWith(a);
    expect(instances[0].disconnect).not.toHaveBeenCalled();
    stopB();
    expect(instances[0].disconnect).toHaveBeenCalledTimes(1);
  });

  it('全站共用单个 ResizeObserver，只分发给对应目标且最后注销后释放', () => {
    const instances: Array<{
      callback: ResizeObserverCallback;
      observe: ReturnType<typeof vi.fn>;
      unobserve: ReturnType<typeof vi.fn>;
      disconnect: ReturnType<typeof vi.fn>;
    }> = [];
    vi.stubGlobal('ResizeObserver', class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      constructor(public callback: ResizeObserverCallback) { instances.push(this); }
    });
    const a = document.createElement('div');
    const b = document.createElement('div');
    const onA = vi.fn();
    const onB = vi.fn();
    const stopA = observeResize(a, onA);
    const stopB = observeResize(b, onB);
    expect(instances).toHaveLength(1);
    instances[0].callback([{ target: b, contentRect: { width: 320 } } as unknown as ResizeObserverEntry], {} as ResizeObserver);
    expect(onA).not.toHaveBeenCalled();
    expect(onB).toHaveBeenCalledTimes(1);
    stopA();
    expect(instances[0].disconnect).not.toHaveBeenCalled();
    stopB();
    expect(instances[0].disconnect).toHaveBeenCalledTimes(1);
  });

  it('window 事件与媒体查询按引用计数复用单条底层监听', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const h1 = vi.fn();
    const h2 = vi.fn();
    const u1 = subscribeWindowEvent('nai-shared-test-event', h1);
    const u2 = subscribeWindowEvent('nai-shared-test-event', h2);
    expect(addSpy.mock.calls.filter(([name]) => name === 'nai-shared-test-event')).toHaveLength(1);
    window.dispatchEvent(new Event('nai-shared-test-event'));
    expect(h1).toHaveBeenCalledTimes(1);
    expect(h2).toHaveBeenCalledTimes(1);
    u1();
    expect(removeSpy.mock.calls.filter(([name]) => name === 'nai-shared-test-event')).toHaveLength(0);
    u2();
    expect(removeSpy.mock.calls.filter(([name]) => name === 'nai-shared-test-event')).toHaveLength(1);

    let matches = false;
    const changeListeners = new Set<() => void>();
    const matchMedia = vi.fn(() => ({
      get matches() { return matches; },
      addEventListener: (_: string, fn: () => void) => changeListeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => changeListeners.delete(fn),
    }));
    vi.stubGlobal('matchMedia', matchMedia);
    const m1 = vi.fn();
    const m2 = vi.fn();
    const stopM1 = subscribeMediaQuery('(max-width: 767px)', m1);
    const stopM2 = subscribeMediaQuery('(max-width: 767px)', m2);
    expect(matchMedia).toHaveBeenCalledTimes(1);
    expect(readMediaQueryMatches('(max-width: 767px)')).toBe(false);
    matches = true;
    changeListeners.forEach(fn => fn());
    expect(m1).toHaveBeenCalledTimes(1);
    expect(m2).toHaveBeenCalledTimes(1);
    expect(readMediaQueryMatches('(max-width: 767px)')).toBe(true);
    stopM1();
    expect(changeListeners.size).toBe(1);
    stopM2();
    expect(changeListeners.size).toBe(0);
  });

  it('observe() 内同步触发回调时不会漏掉新注册的处理器', () => {
    vi.stubGlobal('IntersectionObserver', class {
      constructor(private callback: IntersectionObserverCallback) {}
      observe(target: Element) {
        this.callback([{ target, isIntersecting: true } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver);
      }
      unobserve() {}
      disconnect() {}
    });
    const el = document.createElement('div');
    const handler = vi.fn();
    const stop = observeIntersection(el, {}, handler);
    expect(handler).toHaveBeenCalledTimes(1);
    stop();
  });

  it('findScrollRootFast 直接命中 .workspace-scroll-viewport 而不逐级调用 getComputedStyle', () => {
    const viewport = document.createElement('div');
    viewport.className = 'workspace-scroll-viewport';
    const child = document.createElement('div');
    viewport.appendChild(child);
    document.body.appendChild(viewport);
    const styleSpy = vi.spyOn(window, 'getComputedStyle');
    expect(findScrollRootFast(child)).toBe(viewport);
    expect(styleSpy).not.toHaveBeenCalled();
  });
});

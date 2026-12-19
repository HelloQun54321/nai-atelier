// @vitest-environment jsdom
import React, { useRef } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGallerySelectionAnchor } from '../../components/useGallerySelectionAnchor';
import { markMasonryProgrammaticScroll, ShortestColumnMasonry } from '../../components/ShortestColumnMasonry';
import { useKeepAliveScrollRestore } from '../../components/useKeepAliveScrollRestore';
import { ImageActivityContext } from '../../components/SmartImage';

const resizeCallbacks = new Set<() => void>();
const originalScrollTo = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo');
const scrollTo = vi.fn(function (this: HTMLElement, options: ScrollToOptions) { this.scrollTop = options.top ?? this.scrollTop; });
let controls: ReturnType<typeof useGallerySelectionAnchor>;
let viewNumber = 0;
const rect = (top: number, height: number) => ({ top, height, bottom: top + height, left: 0, right: 800, width: 800 } as DOMRect);
interface Geometry { height: number; total: number; tops: Record<string | number, number>; cardHeight: number }
const Harness = ({ selectedId, active = true, geometry, viewKey, ids = [1, 2] }: { selectedId: string | number | null; active?: boolean; geometry: Geometry; viewKey: string; ids?: (string | number)[] }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  controls = useGallerySelectionAnchor(rootRef, contentRef, selectedId, active);
  const saveScroll = useKeepAliveScrollRestore(rootRef, viewKey, { skipRestore: controls.hasAnchor });
  return <div data-testid="root" ref={node => {
    rootRef.current = node;
    if (!node) return;
    Object.defineProperties(node, {
      clientHeight: { configurable: true, get: () => geometry.height },
      scrollHeight: { configurable: true, get: () => geometry.total },
    });
    node.getBoundingClientRect = () => rect(100, geometry.height);
  }} onScroll={() => { controls.onScroll(); saveScroll(); }}>
    <div ref={contentRef}>{ids.map(id => <div key={id} data-gallery-work-id={id} ref={node => {
      if (node) node.getBoundingClientRect = () => rect(100 + geometry.tops[id] - (rootRef.current?.scrollTop ?? 0), geometry.cardHeight);
    }} />)}</div>
  </div>;
};

beforeEach(() => {
  vi.useFakeTimers();
  scrollTo.mockClear();
  document.documentElement.dataset.motion = 'full';
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: scrollTo });
  resizeCallbacks.clear();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 16));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: () => void) { resizeCallbacks.add(callback); }
    observe() {} unobserve() {}
    disconnect() { resizeCallbacks.delete(this.callback); }
  });
});
afterEach(() => {
  cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); delete document.documentElement.dataset.motion;
  if (originalScrollTo) Object.defineProperty(HTMLElement.prototype, 'scrollTo', originalScrollTo);
  else Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
});
const resize = () => act(() => { resizeCallbacks.forEach(callback => callback()); vi.advanceTimersByTime(32); });
const setup = (selectedId: number | null = 1) => {
  const geometry: Geometry = { height: 600, total: 4000, tops: { 1: 1800, 2: 2600 }, cardHeight: 300 };
  const viewKey = `selection-${viewNumber++}`;
  const draw = (id: number | null, active = true) => <ImageActivityContext.Provider value={active}><Harness selectedId={id} active={active} geometry={geometry} viewKey={viewKey} /></ImageActivityContext.Provider>;
  const view = render(draw(selectedId));
  return { ...view, root: view.getByTestId('root'), geometry, draw };
};

describe('作品选择定位', () => {
  it('同一作品的尺寸与位置补偿复用卡片节点，不反复扫描整个列表', () => {
    const { root, geometry } = setup(1);
    const scan = vi.spyOn(root, 'querySelectorAll');
    for (let i = 0; i < 5; i++) { geometry.tops[1] += 20; resize(); }
    expect(scan).not.toHaveBeenCalled();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 1750, behavior: 'instant' });
    scan.mockRestore();
  });
  it('作品在顶栏下方的可见区域居中，不把被玻璃覆盖的区域计入中心', () => {
    const { root, rerender, draw } = setup(null);
    root.style.scrollPaddingTop = '100px';
    root.style.scrollPaddingBottom = '20px';
    rerender(draw(1));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 1610, behavior: 'smooth' });
  });
  it('点击只启动一次平滑滚动，中间帧不改写终点，重排先即时补偿再接续居中', () => {
    const { root, geometry, rerender, draw } = setup(null);
    const scroll = vi.fn((options: ScrollToOptions) => { if (options.behavior !== 'smooth') root.scrollTop = options.top!; });
    Object.defineProperty(root, 'scrollTo', { configurable: true, value: scroll });
    rerender(draw(1));
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 1650, behavior: 'smooth' });
    expect(root.scrollTop).toBe(0);
    root.scrollTop = 800; fireEvent.scroll(root);
    rerender(draw(1)); resize();
    expect(root.scrollTop).toBe(800); expect(scroll).toHaveBeenCalledOnce();
    geometry.tops[1] += 200; resize();
    expect(scroll.mock.calls.slice(-2).map(([options]) => options)).toEqual([
      { top: 1000, behavior: 'instant' }, { top: 1850, behavior: 'smooth' },
    ]);
    expect(scroll).toHaveBeenLastCalledWith({ top: 1850, behavior: 'smooth' });
    expect(root.scrollTop).toBe(1000);
    root.scrollTop = 1850; fireEvent.scroll(root);
    geometry.tops[1] += 100; resize();
    expect(scroll).toHaveBeenLastCalledWith({ top: 1950, behavior: 'instant' });
    expect(root.scrollTop).toBe(1950);
  });

  it.each([-700, 300])('详情重排位移 %spx：绘制前恢复点击位置，再从原屏幕位置平滑居中', shift => {
    const { root, geometry, rerender, draw } = setup(null);
    const offsets: number[] = [];
    const scroll = vi.fn((options: ScrollToOptions) => {
      if (options.behavior === 'smooth') offsets.push(geometry.tops[1] + geometry.cardHeight / 2 - root.scrollTop);
      else root.scrollTop = options.top!;
    });
    Object.defineProperty(root, 'scrollTo', { configurable: true, value: scroll });
    root.scrollTop = 1400;
    controls.prepareSelection(1);
    geometry.tops[1] += shift;
    geometry.cardHeight = 200;
    rerender(draw(1));
    expect(scroll.mock.calls.map(([options]) => options)).toEqual([
      { top: 1350 + shift, behavior: 'instant' }, { top: 1600 + shift, behavior: 'smooth' },
    ]);
    expect(offsets).toEqual([550]);
    rerender(draw(1)); resize();
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(root.style.overflowAnchor).toBe('none');
  });

  it('动画中快速换作品时使用新卡片的点击位置，缩窄位移不混用旧锚点', () => {
    const { root, geometry, rerender, draw } = setup(null);
    const scroll = vi.fn((options: ScrollToOptions) => { if (options.behavior !== 'smooth') root.scrollTop = options.top!; });
    Object.defineProperty(root, 'scrollTo', { configurable: true, value: scroll });
    rerender(draw(1)); root.scrollTop = 2200;
    controls.prepareSelection(2);
    geometry.tops[2] -= 400;
    rerender(draw(2));
    expect(root.scrollTop).toBe(1800);
    expect(scroll).toHaveBeenLastCalledWith({ top: 2050, behavior: 'smooth' });
  });

  it.each(['wheel', 'touchstart', 'pointerdown'])('动画中 %s 停止自动滚动并保留用户调整的位置', input => {
    const { root, geometry, rerender, draw } = setup(null);
    const scroll = vi.fn((options: ScrollToOptions) => { if (options.behavior !== 'smooth') root.scrollTop = options.top!; });
    Object.defineProperty(root, 'scrollTo', { configurable: true, value: scroll });
    rerender(draw(1)); root.scrollTop = 800; fireEvent.scroll(root);
    fireEvent(root, new Event(input, { bubbles: true }));
    expect(scroll).toHaveBeenLastCalledWith({ top: 800, behavior: 'instant' });
    root.scrollTop = 950; fireEvent.scroll(root);
    act(() => vi.advanceTimersByTime(32));
    geometry.tops[1] += 100; resize();
    expect(root.scrollTop).toBe(1050);
  });

  it('动画中搜索重置停止旧动画，后续图片重排不拉动新列表', () => {
    const { root, geometry, rerender, draw } = setup(null);
    const scroll = vi.fn((options: ScrollToOptions) => { if (options.behavior !== 'smooth') root.scrollTop = options.top!; });
    Object.defineProperty(root, 'scrollTo', { configurable: true, value: scroll });
    rerender(draw(1)); root.scrollTop = 800; fireEvent.scroll(root);
    controls.clearAnchor();
    expect(scroll).toHaveBeenLastCalledWith({ top: 800, behavior: 'instant' });
    root.scrollTop = 0; fireEvent.scroll(root); rerender(draw(null));
    geometry.tops[1] += 200; resize();
    expect(root.scrollTop).toBe(0);
  });

  it('动画中切页不向隐藏列表写滚动，返回时直接恢复作品位置', () => {
    const { root, geometry, rerender, draw } = setup(null);
    const scroll = vi.fn((options: ScrollToOptions) => { if (options.behavior !== 'smooth') root.scrollTop = options.top!; });
    Object.defineProperty(root, 'scrollTo', { configurable: true, value: scroll });
    rerender(draw(1)); root.scrollTop = 800; fireEvent.scroll(root);
    geometry.height = 0; rerender(draw(1, false));
    expect(scroll).toHaveBeenCalledOnce();
    root.scrollTop = 0; fireEvent.scroll(root); geometry.tops[1] += 200;
    geometry.height = 600; rerender(draw(1));
    expect(scroll).toHaveBeenLastCalledWith({ top: 1850, behavior: 'instant' });
    expect(root.scrollTop).toBe(1850);
  });

  it('动画途中关闭保留当时位置，换作品仍从当前位置平滑滚动', () => {
    const { root, geometry, rerender, draw } = setup(null);
    const scroll = vi.fn((options: ScrollToOptions) => { if (options.behavior !== 'smooth') root.scrollTop = options.top!; });
    Object.defineProperty(root, 'scrollTo', { configurable: true, value: scroll });
    rerender(draw(1)); root.scrollTop = 800; fireEvent.scroll(root);
    rerender(draw(2));
    expect(scroll).toHaveBeenLastCalledWith({ top: 2450, behavior: 'smooth' });
    root.scrollTop = 1200; fireEvent.scroll(root);
    controls.preserveOnClose(); geometry.tops[2] += 300;
    rerender(draw(null)); resize();
    expect(scroll).toHaveBeenLastCalledWith({ top: 1500, behavior: 'instant' });
    expect(root.scrollTop).toBe(1500);
  });

  it.each([['reduced', false], ['off', false], ['full', true]])('项目动画=%s，系统减少动画=%s 时直接定位', (motion, reduced) => {
    document.documentElement.dataset.motion = motion as string;
    vi.mocked(window.matchMedia).mockReturnValue({ matches: reduced } as MediaQueryList);
    const { rerender, draw } = setup(null);
    rerender(draw(1));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 1650, behavior: 'instant' });
  });

  it('收藏组 JSON 标识与带引号的资源名也能准确定位，不解释为 CSS 选择器', () => {
    const id = '["aitag","sample\\name",null]';
    const geometry: Geometry = { height: 600, total: 4000, tops: { [id]: 1800 }, cardHeight: 300 };
    const view = render(<Harness selectedId={id} geometry={geometry} ids={[id]} viewKey={`string-selection-${viewNumber++}`} />);
    expect(view.getByTestId('root').scrollTop).toBe(1650);
  });

  it('以列表可视高度居中，详情展开后按新卡片位置而非旧 scrollTop 补偿', () => {
    const { root, geometry } = setup();
    expect(root.scrollTop).toBe(1650);
    geometry.tops[1] = 2300;
    geometry.cardHeight = 200;
    resize();
    expect(root.scrollTop).toBe(2100);
  });

  it('直接选择另一张作品，切换平滑滚动的居中目标', () => {
    const { root, rerender, draw } = setup();
    rerender(draw(2));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 2450, behavior: 'smooth' });
    expect(root.scrollTop).toBe(2450);
  });

  it('上方图片异步改变高度，即使总高度不变也补偿选中作品', async () => {
    const { root, geometry } = setup();
    geometry.tops[1] += 220;
    await act(async () => { root.querySelector('[data-gallery-work-id="2"]')!.setAttribute('style', 'height: 350px'); });
    act(() => vi.advanceTimersByTime(32));
    expect(root.scrollTop).toBe(1870);
  });

  it('主动滚动不拉回中央，后续重排保留用户移动后的屏幕高度', () => {
    const { root, geometry, rerender, draw } = setup();
    fireEvent.wheel(root, { deltaY: 200 });
    root.scrollTop = 1850;
    fireEvent.scroll(root);
    act(() => vi.advanceTimersByTime(32));
    rerender(draw(1));
    expect(root.scrollTop).toBe(1850);
    geometry.tops[1] += 120;
    resize();
    expect(root.scrollTop).toBe(1970);
  });

  it('点击新作品时，前一个指针事件不覆盖新作品的居中目标', () => {
    const { root, geometry, rerender, draw } = setup();
    fireEvent.pointerDown(root);
    rerender(draw(2));
    act(() => vi.advanceTimersByTime(32));
    geometry.tops[2] += 100;
    resize();
    expect(root.scrollTop).toBe(2550);
  });

  it('关闭详情后的变宽重排保持旧作品高度，像素恢复定时器不争抢位置', () => {
    const { root, geometry, rerender, draw } = setup();
    fireEvent.scroll(root);
    controls.preserveOnClose();
    geometry.tops[1] = 2200;
    rerender(draw(null));
    resize();
    act(() => vi.advanceTimersByTime(500));
    expect(root.scrollTop).toBe(2050);
    root.scrollTop = 2100;
    fireEvent.scroll(root);
    geometry.tops[1] += 300;
    resize();
    expect(root.scrollTop).toBe(2100);
  });

  it('真实指针点击关闭时，待执行的输入回调不覆盖关闭前的位置', () => {
    const { root, geometry, rerender, draw } = setup();
    fireEvent.pointerDown(root);
    controls.preserveOnClose();
    geometry.tops[1] += 400;
    rerender(draw(null));
    act(() => vi.advanceTimersByTime(32));
    geometry.tops[1] += 100;
    resize();
    expect(root.scrollTop).toBe(2150);
  });

  it('切换页面时忽略隐藏清零，返回重新居中同一作品', () => {
    const { root, geometry, rerender, draw } = setup();
    geometry.height = 0;
    rerender(draw(1, false));
    root.scrollTop = 0;
    fireEvent.scroll(root);
    geometry.height = 600;
    geometry.tops[1] = 2400;
    rerender(draw(1));
    expect(root.scrollTop).toBe(2250);
  });

  it('窄屏详情隐藏列表时不写滚动，关闭详情后定位到原作品', () => {
    const { root, geometry, rerender, draw } = setup(null);
    controls.prepareSelection(1);
    geometry.height = 0;
    rerender(draw(1));
    expect(root.scrollTop).toBe(0);
    expect(scrollTo).not.toHaveBeenCalled();
    controls.preserveOnClose();
    geometry.height = 600;
    rerender(draw(null));
    expect(root.scrollTop).toBe(1650);
  });

  it('首尾作品受滚动边界限制时不产生负数或超出末尾的定位', () => {
    const { root, geometry } = setup();
    geometry.tops[1] = 0;
    resize();
    expect(root.scrollTop).toBe(0);
    geometry.tops[1] = 3800;
    resize();
    expect(root.scrollTop).toBe(3400);
  });

  it('无选中作品时继续使用原有像素恢复，关闭后切页也不丢位置', () => {
    const { root, geometry, rerender, draw } = setup();
    fireEvent.scroll(root);
    controls.preserveOnClose();
    rerender(draw(null));
    fireEvent.scroll(root);
    geometry.height = 0;
    rerender(draw(null, false));
    root.scrollTop = 0;
    fireEvent.scroll(root);
    geometry.height = 600;
    rerender(draw(null));
    expect(root.scrollTop).toBe(1650);
  });

  it('搜索重置清掉锚点，旧作品后续加载不再拉动新结果列表', () => {
    const { root, geometry, rerender, draw } = setup();
    controls.clearAnchor();
    root.scrollTop = 0;
    fireEvent.scroll(root);
    rerender(draw(null));
    geometry.tops[1] += 300;
    resize();
    expect(root.scrollTop).toBe(0);
  });

  it('关闭详情保位期遇到瀑布流程序化投影滚动时不误清关闭锚点', () => {
    const { root, geometry, rerender, draw } = setup();
    controls.preserveOnClose();
    rerender(draw(null));
    // 模拟瀑布流在变宽瞬间同帧投影写入的新 scrollTop 并触发 scroll 事件
    root.scrollTop = 2000;
    markMasonryProgrammaticScroll(root, 2000);
    fireEvent.scroll(root);
    // 随后实测高度微调仍应继续按关闭锚点精准补偿，不跟丢
    geometry.tops[1] = 2400;
    resize();
    expect(root.scrollTop).toBe(2250);
  });

  it('平滑居中动画期间瀑布流先完成宽度投影时，不重复叠加位移跳屏', () => {
    const { root, geometry, rerender, draw } = setup(null);
    root.scrollTop = 2000;
    geometry.tops[1] = 2250;
    controls.prepareSelection(1);
    rerender(draw(1));
    scrollTo.mockClear();

    // 详情打开变窄：卡片坐标整体缩小 800px，瀑布流已先一步把 scrollTop 同比投影 -800px
    geometry.tops[1] = 1450;
    root.scrollTop = 1200;
    markMasonryProgrammaticScroll(root, 1200, -800);
    resize();

    // 绝不出现二次 -800 跳到 400 的 instant 滚动；最终平滑目标应精准指向新居中位置 1300
    const instantCalls = scrollTo.mock.calls.filter(([arg]) => arg?.behavior === 'instant');
    expect(instantCalls.every(([arg]) => (arg?.top ?? 0) >= 1100)).toBe(true);
    expect(root.scrollTop).toBe(1300);
  });

  it('真实组合虚拟瀑布流与选中锚点：开/关详情在绘制前同步完成宽度投影，关闭后卡片中心零漂移', () => {
    let simulatedWidth = 1400;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('chain-masonry') ? simulatedWidth : 0;
    });
    const longItems = Array.from({ length: 160 }, (_, index) => `item-${index}`);
    const Combined = ({ selected }: { selected: string | null }) => {
      const rootRef = useRef<HTMLDivElement>(null);
      const contentRef = useRef<HTMLDivElement>(null);
      controls = useGallerySelectionAnchor(rootRef, contentRef, selected, true);
      return (
        <div
          data-testid="combo-root"
          ref={node => {
            rootRef.current = node;
            if (!node) return;
            Object.defineProperties(node, {
              clientHeight: { configurable: true, get: () => 800 },
              scrollHeight: { configurable: true, get: () => (simulatedWidth === 1400 ? 18000 : 12000) },
            });
          }}
          style={{ overflowY: 'auto' }}
          onScroll={() => controls.onScroll()}
        >
          <div ref={contentRef}>
            <ShortestColumnMasonry
              items={longItems}
              columns={4}
              getItemKey={item => item}
              estimateItemHeight={(_item, colWidth) => colWidth * 1.4 + 2}
              renderItem={item => <article data-gallery-work-id={item} aria-pressed={selected === item}>{item}</article>}
            />
          </div>
        </div>
      );
    };

    const { getByTestId, rerender } = render(<Combined selected={null} />);
    const root = getByTestId('combo-root');
    root.scrollTop = 7200;
    fireEvent.scroll(root);
    act(() => { vi.advanceTimersByTime(32); });

    const mountedCards = Array.from(root.querySelectorAll<HTMLElement>('[data-gallery-work-id]'));
    expect(mountedCards.length).toBeGreaterThan(8);
    const targetCard = mountedCards[Math.floor(mountedCards.length / 2)];
    const targetId = targetCard.dataset.galleryWorkId!;

    // 模拟点击打开详情（容器同步变窄至 940px，且同批次刷新 estimateItemHeight 模拟 AITag setDetails）：
    // 必须等到新宽度 Commit #2 投影完成后才触发一次居中滚动，不能在旧宽度 Commit #1 提前清掉同步标记。
    controls.prepareSelection(targetId);
    scrollTo.mockClear();
    simulatedWidth = 940;
    rerender(<Combined selected={targetId} />);
    expect(root.querySelector<HTMLElement>(`[data-gallery-work-id="${targetId}"]`)).toBe(targetCard);
    expect(root.scrollTop).toBeLessThan(6500);
    expect(root.scrollTop).toBeGreaterThan(3500);
    expect(scrollTo.mock.calls.every(([arg]) => (arg?.top ?? 0) < 6500)).toBe(true);

    // 模拟点击关闭详情（容器同步恢复 1400px）：aria-pressed 消失后仍锚定 targetId，零卸载并同步回升
    controls.preserveOnClose();
    simulatedWidth = 1400;
    rerender(<Combined selected={null} />);
    expect(root.querySelector<HTMLElement>(`[data-gallery-work-id="${targetId}"]`)).toBe(targetCard);
    expect(root.scrollTop).toBeGreaterThan(6400);
  });

  it('打开详情后中键连续自动滚动（无 wheel 事件）时，异步 DOM 变更不把 scrollTop 往回拽', async () => {
    const { root } = setup();
    expect(root.scrollTop).toBe(1650);
    scrollTo.mockClear();

    // 模拟用户中键连续向下自动滚动（只发 scroll 事件，不发 wheel/pointerdown）：
    root.scrollTop = 1920;
    fireEvent.scroll(root);
    // 下一帧自动滚动继续把 scrollTop 推进到 1960，同时卡片属性变更触发 MutationObserver -> schedule -> adjust：
    root.scrollTop = 1960;
    await act(async () => {
      root.querySelector('[data-gallery-work-id="2"]')!.setAttribute('style', 'opacity: 1');
    });
    act(() => vi.advanceTimersByTime(32));
    // 卡片文档坐标未变，adjust 绝不能把 1960 往回拉回 1920！
    expect(root.scrollTop).toBe(1960);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

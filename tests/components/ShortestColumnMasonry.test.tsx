// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { findVirtualMasonryItemMetrics, ShortestColumnMasonry, useMasonryColumnCount } from '../../components/ShortestColumnMasonry';
import { beginSidebarTransition, endSidebarTransition } from '../../services/sidebarTransition';

let resize: (width: number) => void;
let frames: Map<number, FrameRequestCallback>;
const flushFrames = () => act(() => {
  const pending = [...frames.values()];
  frames.clear();
  pending.forEach(callback => callback(0));
});
beforeEach(() => {
  frames = new Map();
  let nextFrame = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { const id = ++nextFrame; frames.set(id, callback); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) {
      resize = width => callback([{ contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver);
    }
    observe() { resize(800); }
    disconnect() {}
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const items = Array.from({ length: 60 }, (_, index) => String(index));
const getItemKey = (item: string) => item;

it('首帧同步量宽后立即分列，不先空出加载更多落点', () => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('chain-masonry') ? 800 : 0;
  });
  const { container } = render(<ShortestColumnMasonry items={items.slice(0, 12)} columns={4} getItemKey={getItemKey} estimateItemHeight={() => 100} renderItem={item => <img alt={item} src={`/synthetic/${item}.png`} />} />);
  expect(container.querySelectorAll('.chain-masonry-column')).toHaveLength(4);
  expect(container.querySelectorAll('img')).toHaveLength(12);
});

it('侧栏连续伸缩时保留图片节点、所属列和滚动位置，不逐帧估高或渲染卡片', () => {
  const estimateItemHeight = vi.fn(() => 100);
  const renderItem = vi.fn((item: string) => <img alt={item} src={`/synthetic/${item}.png`} />);
  const { container } = render(<ShortestColumnMasonry items={items} columns={4} getItemKey={getItemKey} estimateItemHeight={estimateItemHeight} renderItem={renderItem} />);
  const images = Array.from(container.querySelectorAll('img'));
  const parents = images.map(image => image.parentElement);
  container.scrollTop = 350;
  estimateItemHeight.mockClear();
  renderItem.mockClear();
  for (const width of [820, 840, 860, 880, 900, 920, 940, 948, 920, 880, 840, 800, 0, 800]) {
    act(() => resize(width));
    expect(Array.from(container.querySelectorAll('img'))).toEqual(images);
    expect(images.map(image => image.parentElement)).toEqual(parents);
    expect(container.scrollTop).toBe(350);
  }
  expect(renderItem).not.toHaveBeenCalled();
  expect(estimateItemHeight).not.toHaveBeenCalled();
  expect(container.querySelector<HTMLElement>('.chain-masonry')?.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))');
});

it('伸缩后追加用最新列宽与实际列高，旧图片不搬列；列数及筛选重置仍生效', () => {
  const estimateItemHeight = vi.fn((_item: string, width: number) => width);
  const renderItem = (item: string) => <img alt={item} src={`/synthetic/${item}.png`} />;
  const props = { items: ['a', 'b'], columns: 2, getItemKey, estimateItemHeight, renderItem, resetKey: 'all' };
  const { container, rerender } = render(<ShortestColumnMasonry {...props} />);
  const oldImages = Array.from(container.querySelectorAll('img'));
  const columns = Array.from(container.querySelectorAll('.chain-masonry-column'));
  columns.forEach((column, index) => vi.spyOn(column, 'getBoundingClientRect').mockReturnValue({ height: index ? 200 : 700 } as DOMRect));
  act(() => resize(612));
  estimateItemHeight.mockClear();
  rerender(<ShortestColumnMasonry {...props} items={['a', 'b', 'c']} />);
  expect(estimateItemHeight).toHaveBeenCalledExactlyOnceWith('c', 300);
  expect(container.querySelector('img[alt="c"]')?.parentElement).toBe(columns[1]);
  oldImages.forEach((image, index) => expect(image.parentElement).toBe(columns[index]));
  rerender(<ShortestColumnMasonry {...props} items={['a', 'b', 'c']} columns={3} />);
  expect(container.querySelectorAll('.chain-masonry-column')).toHaveLength(3);
  expect(container.querySelector<HTMLElement>('.chain-masonry')?.style.gridTemplateColumns).toBe('repeat(3, minmax(0, 1fr))');
  estimateItemHeight.mockClear();
  rerender(<ShortestColumnMasonry {...props} resetKey="filtered" />);
  expect(estimateItemHeight).toHaveBeenCalledWith('a', 300);
  expect(estimateItemHeight).toHaveBeenCalledWith('b', 300);
  expect(container.querySelectorAll('img')).toHaveLength(2);
});

it('显式关闭稳定分列时仍按新宽度重新估算', () => {
  const estimateItemHeight = vi.fn((_item: string, width: number) => width);
  const props = { items, columns: 4, getItemKey, estimateItemHeight, renderItem: (item: string) => <span>{item}</span> };
  const { rerender } = render(<ShortestColumnMasonry {...props} />);
  act(() => resize(1036));
  rerender(<ShortestColumnMasonry {...props} stableColumns={false} />);
  estimateItemHeight.mockClear();
  act(() => resize(1236));
  expect(estimateItemHeight).toHaveBeenCalledTimes(items.length);
  expect(estimateItemHeight).toHaveBeenCalledWith('0', 300);
});

const installGeometry = () => vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
  const scroll = this.closest<HTMLElement>('[data-scroll]');
  const column = this.classList.contains('chain-masonry-column') ? this : this.parentElement?.classList.contains('chain-masonry-column') ? this.parentElement : null;
  const cards = column ? Array.from(column.children).filter(child => child.hasAttribute('data-height')) as HTMLElement[] : [];
  const heightOf = (card: HTMLElement) => Number(card.dataset.height);
  const scrollTop = scroll?.scrollTop || 0;
  const top = this.hasAttribute('data-scroll') ? 0 : -scrollTop + (column && this !== column ? cards.slice(0, cards.indexOf(this)).reduce((sum, card) => sum + heightOf(card) + 12, 0) : 0);
  const height = this.hasAttribute('data-scroll') ? 250 : column ? this === column ? cards.reduce((sum, card) => sum + heightOf(card) + 12, -12) : heightOf(this) : 1000;
  return { x: 0, y: top, top, bottom: top + height, left: 0, right: 1000, width: 1000, height, toJSON() {} } as DOMRect;
});

it.each([2, 5])('%d列真实比例返回后只整理屏幕下方尾部，补齐短列并保留可见节点和滚动位置', columnCount => {
  installGeometry();
  const cards = Array.from({ length: 40 }, (_, index) => String(index));
  const height = (item: string, loaded: boolean) => loaded && Number(item) % columnCount === 1 ? 100 : 300;
  const view = (loaded: boolean) => <div data-scroll style={{ overflowY: 'auto' }}><ShortestColumnMasonry items={cards} columns={columnCount} getItemKey={getItemKey}
    estimateItemHeight={item => height(item, loaded)} renderItem={item => <article data-height={height(item, loaded)} data-key={item}>{item}</article>} /></div>;
  const { container, rerender } = render(view(false));
  const columns = Array.from(container.querySelectorAll('.chain-masonry-column'));
  const visible = cards.slice(0, columnCount).map(item => container.querySelector(`[data-key="${item}"]`)!);
  const tops = visible.map(card => card.getBoundingClientRect().top);
  const scroll = container.querySelector<HTMLElement>('[data-scroll]')!;
  const before = columns.map(column => column.getBoundingClientRect().height);
  expect(new Set(before).size).toBe(1);
  rerender(view(true));
  const after = columns.map(column => column.getBoundingClientRect().height);
  expect(Math.max(...after) - Math.min(...after)).toBeLessThanOrEqual(312);
  visible.forEach((card, index) => {
    expect(container.querySelector(`[data-key="${index}"]`)).toBe(card);
    expect(card.parentElement).toBe(columns[index]);
    expect(card.getBoundingClientRect().top).toBe(tops[index]);
  });
  expect(scroll.scrollTop).toBe(0);
  expect(container.querySelectorAll('[data-key]')).toHaveLength(40);
});

it('已经浏览后返回上方的卡片继续保留原列，尺寸更新不搬回已读内容', () => {
  installGeometry();
  const cards = Array.from({ length: 40 }, (_, index) => String(index));
  const view = (loaded: boolean) => <div data-scroll style={{ overflowY: 'auto' }}><ShortestColumnMasonry items={cards} columns={5} getItemKey={getItemKey}
    estimateItemHeight={item => loaded && Number(item) % 5 === 1 ? 100 : 300}
    renderItem={item => <article data-height={loaded && Number(item) % 5 === 1 ? 100 : 300} data-key={item}>{item}</article>} /></div>;
  const { container, rerender } = render(view(false));
  const scroll = container.querySelector<HTMLElement>('[data-scroll]')!;
  scroll.scrollTop = 650;
  act(() => scroll.dispatchEvent(new Event('scroll')));
  flushFrames();
  const seen = cards.slice(0, 15).map(item => container.querySelector(`[data-key="${item}"]`)!);
  const parents = seen.map(card => card.parentElement);
  scroll.scrollTop = 0;
  act(() => scroll.dispatchEvent(new Event('scroll')));
  rerender(view(true));
  seen.forEach((card, index) => {
    expect(container.querySelector(`[data-key="${index}"]`)).toBe(card);
    expect(card.parentElement).toBe(parents[index]);
  });
  expect(scroll.scrollTop).toBe(0);
});

it('少量删除（收录后移出未保存筛选）保留其余卡片所属列，不把整页重新分列', () => {
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: ResizeObserverCallback) {}
    observe() { this.callback([{ contentRect: { width: 800 } } as ResizeObserverEntry], this as unknown as ResizeObserver); }
    disconnect() {}
  });
  const props = {
    columns: 2,
    getItemKey,
    estimateItemHeight: () => 100,
    renderItem: (item: string) => <span data-testid={`keep-${item}`}>{item}</span>,
  };
  const { rerender } = render(<ShortestColumnMasonry {...props} items={['a', 'b', 'c', 'd', 'e', 'f']} />);
  const columnIndex = (item: string) => {
    const columns = Array.from(document.querySelectorAll('.chain-masonry-column'));
    return columns.indexOf(screen.getByTestId(`keep-${item}`).parentElement as Element);
  };
  const before = new Map(['a', 'b', 'c', 'd', 'e', 'f'].map(item => [item, columnIndex(item)]));
  rerender(<ShortestColumnMasonry {...props} items={['a', 'b', 'd', 'e', 'f']} />);
  for (const item of ['a', 'b', 'd', 'e', 'f']) {
    expect(columnIndex(item), `${item} 应留在原列`).toBe(before.get(item));
  }
  // 删除比例较大时仍按新集合重新平衡，避免稀疏结果全堆在一列。
  rerender(<ShortestColumnMasonry {...props} items={['a', 'b']} />);
  const columns = Array.from(document.querySelectorAll('.chain-masonry-column'));
  expect(screen.getByTestId('keep-a').parentElement).toBe(columns[0]);
  expect(screen.getByTestId('keep-b').parentElement).toBe(columns[1]);
});

it('删除视口上方卡片后回填滚动位置，列表不整体上移', () => {
  installGeometry();
  const cards = Array.from({ length: 12 }, (_, index) => String(index));
  const view = (values: string[]) => (
    <div data-scroll style={{ overflowY: 'auto' }}>
      <ShortestColumnMasonry items={values} columns={2} getItemKey={getItemKey}
        estimateItemHeight={() => 300} renderItem={item => <article data-height="300" data-key={item}>{item}</article>} />
    </div>
  );
  const { container, rerender } = render(view(cards));
  const scroll = container.querySelector<HTMLElement>('[data-scroll]')!;
  scroll.scrollTop = 650;
  rerender(view(cards.filter(item => item !== '0')));
  // 卡片 0 在首列首位，高 300 + 间距 12，删除后补回这段滚动距离。
  expect(scroll.scrollTop).toBe(650 - 312);
});

it('少量删除时只补偿视口上方的卡片，视口内的移出不改滚动位置', () => {
  installGeometry();
  const cards = Array.from({ length: 12 }, (_, index) => String(index));
  const view = (values: string[]) => (
    <div data-scroll style={{ overflowY: 'auto' }}>
      <ShortestColumnMasonry items={values} columns={2} getItemKey={getItemKey}
        estimateItemHeight={() => 300} renderItem={item => <article data-height="300" data-key={item}>{item}</article>} />
    </div>
  );
  const { container, rerender } = render(view(cards));
  const scroll = container.querySelector<HTMLElement>('[data-scroll]')!;
  scroll.scrollTop = 0;
  rerender(view(cards.filter(item => item !== '6')));
  expect(scroll.scrollTop).toBe(0);
});

it('千张卡片滚动只二分测量列边界，同帧合并且不响应其他容器滚动', () => {
  const measurements = installGeometry();
  const cards = Array.from({ length: 1000 }, (_, index) => String(index));
  const { container, unmount } = render(<>
    <div data-other style={{ overflowY: 'auto' }} />
    <div data-scroll style={{ overflowY: 'auto' }}><ShortestColumnMasonry items={cards} columns={5} getItemKey={getItemKey}
      estimateItemHeight={() => 300} renderItem={item => <article data-height="300" data-key={item}>{item}</article>} /></div>
  </>);
  const scroll = container.querySelector<HTMLElement>('[data-scroll]')!;
  measurements.mockClear();
  act(() => container.querySelector('[data-other]')!.dispatchEvent(new Event('scroll')));
  expect(frames.size).toBe(0);
  expect(measurements).not.toHaveBeenCalled();
  scroll.scrollTop = 30000;
  act(() => { for (let index = 0; index < 8; index++) scroll.dispatchEvent(new Event('scroll')); });
  expect(frames.size).toBe(1);
  expect(measurements).not.toHaveBeenCalled();
  flushFrames();
  const measuredCards = measurements.mock.contexts.filter(element => element instanceof HTMLElement && element.hasAttribute('data-key')).length;
  expect(measuredCards).toBeGreaterThan(0);
  expect(measuredCards).toBeLessThanOrEqual(40);
  act(() => scroll.dispatchEvent(new Event('scroll')));
  expect(frames.size).toBe(1);
  unmount();
  expect(frames.size).toBe(0);
});

it('useMasonryColumnCount 在列数不变的连续缩放中不触发重渲染，侧栏过渡期冻结跨列切换并在结束后落位一次', () => {
  vi.stubGlobal('innerWidth', 1400);
  vi.stubGlobal('innerHeight', 900);
  const renders = vi.fn();
  const Probe = () => {
    const ref = React.useRef<HTMLDivElement>(null);
    const columns = useMasonryColumnCount({ layout: 'masonry', columns: 2, desktopColumns: 5 }, undefined, ref);
    renders(columns);
    return <div ref={ref} data-columns={columns} />;
  };
  const { container, unmount } = render(<Probe />);
  // 初始 ResizeObserver 回调 width=800 -> Math.floor(812 / 212) = 3 列
  expect(container.querySelector('[data-columns]')?.getAttribute('data-columns')).toBe('3');
  renders.mockClear();

  // 在同一 3 列区间内（630~830px）逐像素变化，不应引发任何 React 重渲染
  for (const w of [810, 820, 830, 790, 760, 720, 800]) {
    act(() => resize(w));
  }
  expect(renders).not.toHaveBeenCalled();

  // 侧栏折叠过渡期间跨过 4 列阈值（900px），动画中不中途换列，结束后一次性更新到 4 列
  beginSidebarTransition(5000);
  act(() => resize(860));
  act(() => resize(920));
  expect(renders).not.toHaveBeenCalled();
  expect(container.querySelector('[data-columns]')?.getAttribute('data-columns')).toBe('3');
  act(() => endSidebarTransition());
  expect(renders).toHaveBeenCalledTimes(1);
  expect(renders).toHaveBeenLastCalledWith(4);
  expect(container.querySelector('[data-columns]')?.getAttribute('data-columns')).toBe('4');
  unmount();
});

it('长列表在有效滚动视口中启用虚拟窗口：仅挂载可见与缓冲区卡片，滚动平滑推进并支持离屏坐标查询', () => {
  const many = Array.from({ length: 600 }, (_, index) => `item-${index}`);
  const { container } = render(
    <div data-scroll className="workspace-scroll-viewport" style={{ overflowY: 'auto' }}>
      <ShortestColumnMasonry
        items={many}
        columns={5}
        getItemKey={getItemKey}
        estimateItemHeight={() => 300}
        renderItem={item => <article data-card={item}>{item}</article>}
      />
    </div>,
  );
  const scroll = container.querySelector<HTMLElement>('[data-scroll]')!;
  Object.defineProperty(scroll, 'clientHeight', { configurable: true, get: () => 800 });
  act(() => scroll.dispatchEvent(new Event('scroll')));
  flushFrames();

  const masonry = container.querySelector<HTMLElement>('.chain-masonry')!;
  expect(masonry.getAttribute('data-masonry-virtual')).toBe('true');
  const mountedTop = container.querySelectorAll('[data-card]');
  // 600 张卡在 800px 视口 + 900px 上下缓冲内仅挂载约 30~50 张，而非全量 600 张。
  expect(mountedTop.length).toBeGreaterThan(15);
  expect(mountedTop.length).toBeLessThan(80);
  const firstCol = container.querySelectorAll<HTMLElement>('.chain-masonry-column')[0];
  expect(firstCol.style.paddingTop).toBe('');
  expect(parseInt(firstCol.style.paddingBottom, 10)).toBeGreaterThan(20000);

  // 滚到中部 18000px 后，顶部卡片卸载、paddingTop 撑起精确高度、中部卡片挂载。
  scroll.scrollTop = 18000;
  act(() => scroll.dispatchEvent(new Event('scroll')));
  flushFrames();
  const mountedMid = container.querySelectorAll('[data-card]');
  expect(mountedMid.length).toBeGreaterThan(15);
  expect(mountedMid.length).toBeLessThan(80);
  expect(container.querySelector('[data-card="item-0"]')).toBeNull();
  expect(parseInt(firstCol.style.paddingTop, 10)).toBeGreaterThan(15000);
  expect(parseInt(firstCol.style.paddingBottom, 10)).toBeGreaterThan(10000);

  // 即使 item-0 已被虚拟卸载，仍能通过虚拟坐标查询器拿到精确偏移供锚点跳转使用。
  const metrics = findVirtualMasonryItemMetrics(scroll, 'item-0');
  expect(metrics).toEqual({ top: 0, height: 300 });
});

it('离屏小分组（如生成历史旧日期段）整组卸载卡片并保持精确占位高度，滚回后恢复挂载', () => {
  const smallGroup = Array.from({ length: 15 }, (_, index) => `day-${index}`);
  const { container } = render(
    <div data-scroll className="workspace-scroll-viewport" style={{ overflowY: 'auto' }}>
      <ShortestColumnMasonry
        items={smallGroup}
        columns={5}
        getItemKey={getItemKey}
        estimateItemHeight={() => 300}
        renderItem={item => <article data-card={item}>{item}</article>}
      />
    </div>,
  );
  const scroll = container.querySelector<HTMLElement>('[data-scroll]')!;
  Object.defineProperty(scroll, 'clientHeight', { configurable: true, get: () => 800 });
  // 在顶部时小分组全量挂载。
  act(() => scroll.dispatchEvent(new Event('scroll')));
  flushFrames();
  expect(container.querySelectorAll('[data-card]')).toHaveLength(15);

  // 滚远到 5000px 后该日期段整体离屏，挂载卡数降为 0，但列高 minHeight 完整保留。
  scroll.scrollTop = 5000;
  act(() => scroll.dispatchEvent(new Event('scroll')));
  flushFrames();
  expect(container.querySelectorAll('[data-card]')).toHaveLength(0);
  const firstCol = container.querySelectorAll<HTMLElement>('.chain-masonry-column')[0];
  expect(parseInt(firstCol.style.minHeight, 10)).toBe(300 * 3 + 12 * 2);

  // 滚回顶部后整组重新挂载。
  scroll.scrollTop = 0;
  act(() => scroll.dispatchEvent(new Event('scroll')));
  flushFrames();
  expect(container.querySelectorAll('[data-card]')).toHaveLength(15);
});

it('虚拟长列表开/关右侧详情改变宽度时，同帧投影滚动锚点且不卸载当前卡片', () => {
  let simulatedWidth = 1400;
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('chain-masonry') ? simulatedWidth : 0;
  });
  const observedByTarget = new Map<Element, ResizeObserverCallback>();
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: ResizeObserverCallback) {}
    observe(target: Element) {
      observedByTarget.set(target, this.callback);
      if (target.classList.contains('chain-masonry')) {
        this.callback([{ target, contentRect: { width: simulatedWidth } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
    }
    unobserve(target: Element) { observedByTarget.delete(target); }
    disconnect() {}
  });
  const resizeContainer = (width: number) => {
    simulatedWidth = width;
    for (const [target, cb] of observedByTarget.entries()) {
      if (target.classList.contains('chain-masonry')) {
        cb([{ target, contentRect: { width } } as unknown as ResizeObserverEntry], {} as ResizeObserver);
      }
    }
  };

  const longItems = Array.from({ length: 200 }, (_, index) => `work-${index}`);
  let rootScrollHeight = 20000;
  const { container } = render(
    <div data-scroll className="workspace-scroll-viewport" style={{ overflowY: 'auto' }}>
      <ShortestColumnMasonry
        items={longItems}
        columns={5}
        getItemKey={getItemKey}
        estimateItemHeight={(_item, colWidth) => colWidth * 1.5 + 44}
        renderItem={item => <article data-gallery-work-id={item} data-card={item}>{item}</article>}
      />
    </div>,
  );
  const scroll = container.querySelector<HTMLElement>('[data-scroll]')!;
  Object.defineProperty(scroll, 'clientHeight', { configurable: true, get: () => 800 });
  Object.defineProperty(scroll, 'scrollHeight', { configurable: true, get: () => rootScrollHeight });

  // 初始宽度 1400px，滚动到深处（约列表中部）
  act(() => resizeContainer(1400));
  scroll.scrollTop = 7500;
  act(() => scroll.dispatchEvent(new Event('scroll')));
  flushFrames();

  const beforeCards = Array.from(container.querySelectorAll<HTMLElement>('[data-card]'));
  expect(beforeCards.length).toBeGreaterThan(10);
  expect(beforeCards.length).toBeLessThan(120);
  const midCard = beforeCards[Math.floor(beforeCards.length / 2)];
  const midKey = midCard.dataset.card!;

  // 模拟打开 460px 右侧详情面板（容器从 1400px 骤缩至 940px）：
  // 锚点卡片节点应被保留（零卸载重挂），scrollTop 同步同比缩小。
  rootScrollHeight = 14000;
  act(() => resizeContainer(940));
  flushFrames();
  const afterOpenCard = container.querySelector<HTMLElement>(`[data-card="${midKey}"]`);
  expect(afterOpenCard).toBe(midCard);
  expect(scroll.scrollTop).toBeLessThan(7000);
  expect(scroll.scrollTop).toBeGreaterThan(4000);

  // 模拟关闭右侧详情面板（恢复 1400px）：同一卡片节点依然零卸载，scrollTop 同步回升。
  rootScrollHeight = 20000;
  act(() => resizeContainer(1400));
  flushFrames();
  const afterCloseCard = container.querySelector<HTMLElement>(`[data-card="${midKey}"]`);
  expect(afterCloseCard).toBe(midCard);
  expect(scroll.scrollTop).toBeGreaterThan(6800);

  // 模拟浏览器在打开详情变窄后先 clamp scrollTop 并触发 scroll（早于 ResizeObserver）：
  // 应立即同步新宽度并投影锚点，所有 5 列均有卡片，绝不出现单列残留或卸载当前卡片。
  simulatedWidth = 940;
  rootScrollHeight = 14000;
  scroll.scrollTop = 4200;
  act(() => scroll.dispatchEvent(new Event('scroll')));
  flushFrames();
  expect(container.querySelector<HTMLElement>(`[data-card="${midKey}"]`)).toBe(midCard);
  const columns = Array.from(container.querySelectorAll<HTMLElement>('.chain-masonry-column'));
  expect(columns).toHaveLength(5);
  columns.forEach(col => expect(col.querySelectorAll('[data-card]').length).toBeGreaterThan(0));
});

it('追加卡片或传入引用变化但高度不变的 estimateItemHeight 时，不拆装滚动监听或可见卡片 ResizeObserver', () => {
  const observed = new Map<Element, ResizeObserverCallback>();
  const observeSpy = vi.fn((target: Element) => {
    observed.set(target, () => {});
  });
  const unobserveSpy = vi.fn((target: Element) => {
    observed.delete(target);
  });
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: ResizeObserverCallback) {}
    observe(target: Element) {
      observeSpy(target);
      if (target.classList.contains('chain-masonry')) {
        this.callback([{ target, contentRect: { width: 1000 } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
    }
    unobserve(target: Element) { unobserveSpy(target); }
    disconnect() {}
  });

  const baseItems = Array.from({ length: 80 }, (_, index) => `k-${index}`);
  const addScrollSpy = vi.spyOn(HTMLElement.prototype, 'addEventListener');
  const removeScrollSpy = vi.spyOn(HTMLElement.prototype, 'removeEventListener');
  const { container, rerender } = render(
    <div data-scroll className="workspace-scroll-viewport" style={{ overflowY: 'auto' }}>
      <ShortestColumnMasonry
        items={baseItems}
        columns={4}
        getItemKey={getItemKey}
        estimateItemHeight={() => 300}
        renderItem={item => <article data-card={item}>{item}</article>}
      />
    </div>,
  );
  const scroll = container.querySelector<HTMLElement>('[data-scroll]')!;
  Object.defineProperty(scroll, 'clientHeight', { configurable: true, get: () => 800 });
  act(() => scroll.dispatchEvent(new Event('scroll')));
  flushFrames();

  const initialScrollAdds = addScrollSpy.mock.calls.filter(([type]) => type === 'scroll').length;
  addScrollSpy.mockClear();
  removeScrollSpy.mockClear();
  observeSpy.mockClear();
  unobserveSpy.mockClear();

  // 1) 新建引用但返回完全相同高度的 estimateItemHeight：零监听/观察器拆装
  rerender(
    <div data-scroll className="workspace-scroll-viewport" style={{ overflowY: 'auto' }}>
      <ShortestColumnMasonry
        items={baseItems}
        columns={4}
        getItemKey={getItemKey}
        estimateItemHeight={() => 300}
        renderItem={item => <article data-card={item}>{item}</article>}
      />
    </div>,
  );
  // 2) 尾部追加新条目：不重新注册 scroll listener，也不卸载原有可见卡片 ResizeObserver
  rerender(
    <div data-scroll className="workspace-scroll-viewport" style={{ overflowY: 'auto' }}>
      <ShortestColumnMasonry
        items={[...baseItems, 'k-80', 'k-81']}
        columns={4}
        getItemKey={getItemKey}
        estimateItemHeight={() => 300}
        renderItem={item => <article data-card={item}>{item}</article>}
      />
    </div>,
  );

  expect(initialScrollAdds).toBeGreaterThanOrEqual(1);
  expect(addScrollSpy.mock.calls.filter(([type]) => type === 'scroll')).toHaveLength(0);
  expect(removeScrollSpy.mock.calls.filter(([type]) => type === 'scroll')).toHaveLength(0);
  expect(unobserveSpy).not.toHaveBeenCalled();
});

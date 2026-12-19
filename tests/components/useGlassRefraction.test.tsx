// @vitest-environment jsdom
import React, { useRef } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  clearGlassDisplacementCache,
  createGlassDisplacementMap,
  useGlassRefraction,
  type GlassRefractionEdges,
} from '../../components/useGlassRefraction';
import { beginSidebarTransition, endSidebarTransition } from '../../services/sidebarTransition';

afterEach(() => {
  cleanup();
  clearGlassDisplacementCache();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.themeMaterial;
  delete document.documentElement.dataset.themeRefraction;
  delete document.documentElement.dataset.agentResizing;
  delete document.documentElement.dataset.sidebarTransitioning;
  document.documentElement.removeAttribute('style');
});

const pixel = (map: ReturnType<typeof createGlassDisplacementMap>, x: number, y: number) =>
  Array.from(map.pixels.slice((y * map.width + x) * 4, (y * map.width + x) * 4 + 4));

it('向内采样法线只弯折窄边，中心不位移，四边和圆角方向对称', () => {
  const map = createGlassDisplacementMap(100, 60, 12);
  expect(pixel(map, 50, 30)).toEqual([128, 128, 128, 255]);
  // 正 scale 下向内取样：左边 +X(R>128)、右边 -X(R<128)、上边 +Y(G>128)、下边 -Y(G<128)
  expect(pixel(map, 1, 30)[0]).toBeGreaterThan(175);
  expect(pixel(map, 1, 30)[1]).toBe(128);
  expect(pixel(map, 98, 30)[0]).toBeLessThan(80);
  expect(pixel(map, 50, 1)[1]).toBeGreaterThan(175);
  expect(pixel(map, 50, 58)[1]).toBeLessThan(80);
  const corner = pixel(map, 4, 4);
  const opposite = pixel(map, 95, 55);
  expect(corner[0]).toBeGreaterThan(128);
  expect(corner[1]).toBeGreaterThan(128);
  expect(corner[0] + opposite[0]).toBe(255);
  expect(corner[1] + opposite[1]).toBe(255);
});

it('四角独立圆角与拼接开缝：开缝边无位移，相邻侧边保持垂直向内折光', () => {
  // 模拟标签栏底部与顶栏无缝合体：顶部圆角 16、底部直角且 bottom: false
  const tabbar = createGlassDisplacementMap(
    200,
    40,
    { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 },
    { bottom: false },
  );
  // 底部中段无任何位移
  expect(pixel(tabbar, 100, 39)).toEqual([128, 128, 128, 255]);
  expect(pixel(tabbar, 100, 35)).toEqual([128, 128, 128, 255]);
  // 底部左侧贴边仅有水平向内折光（G=128），无垂直拼缝畸变
  const seamLeft = pixel(tabbar, 1, 39);
  expect(seamLeft[0]).toBeGreaterThan(175);
  expect(seamLeft[1]).toBe(128);
  // 顶部圆角仍正常向内折光
  expect(pixel(tabbar, 100, 1)[1]).toBeGreaterThan(175);
  expect(pixel(tabbar, 4, 4)[0]).toBeGreaterThan(128);
  expect(pixel(tabbar, 4, 4)[1]).toBeGreaterThan(128);

  // 模拟顶栏顶部拼接：top: false
  const toolbar = createGlassDisplacementMap(
    200,
    46,
    { topLeft: 0, topRight: 0, bottomRight: 22, bottomLeft: 22 },
    { top: false },
  );
  expect(pixel(toolbar, 100, 0)).toEqual([128, 128, 128, 255]);
  const topSeamLeft = pixel(toolbar, 1, 0);
  expect(topSeamLeft[0]).toBeGreaterThan(175);
  expect(topSeamLeft[1]).toBe(128);
  expect(pixel(toolbar, 100, 44)[1]).toBeLessThan(80);
});

it('长宽变化不拉宽边缘，胶囊圆角不超过半高，贴图按总面积封顶', () => {
  const narrow = createGlassDisplacementMap(100, 60, 12);
  const wide = createGlassDisplacementMap(400, 60, 12);
  expect(pixel(wide, 1, 30)).toEqual(pixel(narrow, 1, 30));
  expect(pixel(wide, 12, 30)).toEqual([128, 128, 128, 255]);
  expect(createGlassDisplacementMap(80, 40, 999).pixels).toEqual(createGlassDisplacementMap(80, 40, 20).pixels);
  // 宽工具栏 1600×46 面积 73,600 < 262,144，保留 1:1 边缘分辨率
  const wideBar = createGlassDisplacementMap(1600, 46, 22);
  expect([wideBar.width, wideBar.height]).toEqual([1600, 46]);
  // 超大表面 2048×512 面积 1,048,576，按面积开方缩到 1024×256 (262,144)
  const huge = createGlassDisplacementMap(2048, 512, 24);
  expect([huge.width, huge.height, huge.pixels.length]).toEqual([1024, 256, 1024 * 256 * 4]);
});

const Surface: React.FC<{ edges?: GlassRefractionEdges; style?: React.CSSProperties }> = ({ edges, style }) => {
  const ref = useRef<HTMLDivElement>(null);
  useGlassRefraction(ref, edges ? { edges } : undefined);
  return <div ref={ref} style={{ borderRadius: 12, ...style }}>菜单</div>;
};

const setupDomEnv = (width = 240, height = 70) => {
  vi.stubGlobal('CSS', { supports: () => true });
  const disconnect = vi.fn();
  let triggerResize = () => {};
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) {
      triggerResize = () => callback([], this as unknown as ResizeObserver);
    }
    observe() {}
    disconnect = disconnect;
  });
  let currentWidth = width;
  let currentHeight = height;
  const offsetWidthSpy = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => currentWidth);
  const offsetHeightSpy = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => currentHeight);
  const putImageData = vi.fn();
  const toDataURL = vi.fn().mockReturnValue('data:image/png;base64,AA==');
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData,
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(toDataURL);
  return {
    disconnect,
    putImageData,
    toDataURL,
    offsetWidthSpy,
    offsetHeightSpy,
    triggerResize: () => triggerResize(),
    setSize: (w: number, h: number) => {
      currentWidth = w;
      currentHeight = h;
    },
  };
};

it('相同尺寸表面复用全局缓存，忽略无关 style 写入，响应 nai-theme-change 与退出清理', async () => {
  const env = setupDomEnv(240, 70);
  const root = document.documentElement;
  root.dataset.themeMaterial = 'glass';
  root.dataset.themeRefraction = 'true';
  root.style.setProperty('--nai-glass-refraction', '8');

  const view = render(<><Surface /><Surface /></>);
  const filters = () => Array.from(document.querySelectorAll('filter[id^="nai-glass-contour-"]'));
  expect(filters()).toHaveLength(2);
  expect(filters()[0].id).not.toBe(filters()[1].id);
  for (const filter of filters()) {
    expect(filter.getAttribute('filterUnits')).toBe('userSpaceOnUse');
    expect(filter.getAttribute('primitiveUnits')).toBe('userSpaceOnUse');
    expect([filter.getAttribute('width'), filter.getAttribute('height')]).toEqual(['240', '70']);
    expect([filter.querySelector('feImage')?.getAttribute('width'), filter.querySelector('feImage')?.getAttribute('height')]).toEqual(['240', '70']);
  }
  // 两个完全相同几何的表面命中全局共享缓存，仅编码一次 PNG
  expect(env.putImageData).toHaveBeenCalledTimes(1);
  expect(env.toDataURL).toHaveBeenCalledTimes(1);

  // 无关 root.style 变更（如拖动助手面板宽度）不读取布局尺寸、不重算
  env.offsetWidthSpy.mockClear();
  await act(async () => {
    root.style.setProperty('--agent-panel-width', '520px');
    root.style.setProperty('--nai-accent', '#007aff');
  });
  expect(env.offsetWidthSpy).not.toHaveBeenCalled();
  expect(env.putImageData).toHaveBeenCalledTimes(1);

  // 折射强度通过 nai-theme-change 更新，仅改 scale 属性、复用贴图
  await act(async () => {
    root.style.setProperty('--nai-glass-refraction', '12');
    window.dispatchEvent(new CustomEvent('nai-theme-change'));
  });
  expect(filters().map(filter => filter.querySelector('feDisplacementMap')?.getAttribute('scale'))).toEqual(['12', '12']);
  expect(env.putImageData).toHaveBeenCalledTimes(1);

  // 折射设为 0 时及时清理 SVG 与变量
  await act(async () => {
    root.style.setProperty('--nai-glass-refraction', '0');
    window.dispatchEvent(new CustomEvent('nai-theme-change'));
  });
  expect(filters()).toHaveLength(0);
  expect(view.container.querySelector('div')?.style.getPropertyValue('--nai-glass-contour')).toBe('');

  // 恢复折射强度后重建（命中缓存，不重编 PNG）
  await act(async () => {
    root.style.setProperty('--nai-glass-refraction', '8');
    window.dispatchEvent(new CustomEvent('nai-theme-change'));
  });
  expect(filters()).toHaveLength(2);
  expect(env.putImageData).toHaveBeenCalledTimes(1);

  // 退出玻璃材质及时清理
  await act(async () => {
    root.dataset.themeMaterial = 'solid';
  });
  expect(filters()).toHaveLength(0);

  view.unmount();
  expect(env.disconnect).toHaveBeenCalledTimes(2);
});

it('隐藏保活标签页（0 尺寸）不编码 PNG，侧栏/助手拖拽期间暂停重算并在停稳后仅补算一次', async () => {
  const env = setupDomEnv(0, 0);
  const root = document.documentElement;
  root.dataset.themeMaterial = 'glass';
  root.dataset.themeRefraction = 'true';
  root.style.setProperty('--nai-glass-refraction', '8');

  const view = render(<Surface />);
  expect(env.toDataURL).not.toHaveBeenCalled();

  env.setSize(800, 56);
  act(() => env.triggerResize());
  expect(env.putImageData).toHaveBeenCalledTimes(1);

  // 侧栏过渡期暂停
  beginSidebarTransition(5000);
  for (const nextWidth of [820, 845, 870, 900, 924]) {
    env.setSize(nextWidth, 56);
    act(() => env.triggerResize());
  }
  expect(env.putImageData).toHaveBeenCalledTimes(1);
  act(() => endSidebarTransition());
  expect(env.putImageData).toHaveBeenCalledTimes(2);
  expect(document.querySelector('filter[id^="nai-glass-contour-"]')?.getAttribute('width')).toBe('924');

  // 助手拖拽期间同样暂停，结束后仅补算一次
  await act(async () => {
    root.dataset.agentResizing = 'true';
    root.style.setProperty('--agent-panel-width', '500px');
  });
  env.setSize(760, 56);
  act(() => env.triggerResize());
  expect(env.putImageData).toHaveBeenCalledTimes(2);
  await act(async () => {
    delete root.dataset.agentResizing;
  });
  expect(env.putImageData).toHaveBeenCalledTimes(3);
  expect(document.querySelector('filter[id^="nai-glass-contour-"]')?.getAttribute('width')).toBe('760');

  view.unmount();
});

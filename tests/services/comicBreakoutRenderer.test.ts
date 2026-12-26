import { describe, expect, it } from 'vitest';
import { breakoutSourceRect, compositeBreakoutPixels } from '../../services/comic/comicBreakoutRenderer';
import { createSingleFramePanel, rectToPolygon } from '../../services/comic/comicGeometry';
import type { ComicBreakoutLayer } from '../../services/comic/comicTypes';

const panel = {
  ...createSingleFramePanel(0.2, 0.25),
  id: 'home',
  points: rectToPolygon(0.2, 0.25, 0.6, 0.5),
  borderWidth: 2,
};
const layer: ComicBreakoutLayer = {
  id: 'fg', homePanelId: panel.id, imageUrl: '/asset/fg.png', prompt: '',
  x: 0.5, y: 0.5, scale: 1, rotation: 0, rimMode: 'smart', rimWidthPx: 2.5,
};

function buffer(width = 100, height = 100) {
  const data = new Uint8ClampedArray(width * height * 4);
  const index = (x: number, y: number) => (y * width + x) * 4;
  return {
    data,
    set(x: number, y: number, a = 255) { data[index(x, y) + 3] = a; },
    alpha(x: number, y: number) { return data[index(x, y) + 3]; },
    color(x: number, y: number) { return data[index(x, y)]; },
    paint(options: Partial<ComicBreakoutLayer> = {}, host = panel, ratio = 1, x = 0, y = 0) {
      compositeBreakoutPixels(data, { x, y, width, height }, { ...layer, ...options }, host, 100, 100, ratio);
    },
  };
}

describe('透明前景合成', () => {
  it('按 alpha ≥ 32 的包围盒裁掉透明空白，四周保留 8px 且不越界', () => {
    const b = buffer();
    b.set(50, 50, 31);
    expect(breakoutSourceRect(b.data, 100, 100)).toBeUndefined();
    b.set(6, 8, 32);
    b.set(20, 17);
    expect(breakoutSourceRect(b.data, 100, 100)).toEqual({ x: 0, y: 0, width: 29, height: 26 });
    b.set(99, 99, 32);
    expect(breakoutSourceRect(b.data, 100, 100)).toEqual({ x: 0, y: 0, width: 100, height: 100 });
  });

  it('智能白边在格内消失，在框线处连续羽化，格外保留纯白', () => {
    const b = buffer();
    for (let y = 10; y < 65; y++) b.set(50, y);
    b.paint();
    expect(b.color(50, 15)).toBe(0);
    expect(b.color(51, 15)).toBe(255);
    expect([20, 25, 26, 30].map(y => b.alpha(51, y))).toEqual([255, 178, 76, 0]);
    expect(b.alpha(50, 30)).toBe(255);
  });

  it('全局白边只从 alpha ≥ 105 的像素膨胀，淡烟独立保留原色与透明度', () => {
    const b = buffer();
    b.set(35, 45, 104);
    b.set(55, 45, 105);
    b.paint({ rimMode: 'full' });
    expect(b.alpha(35, 45)).toBe(104);
    expect(b.color(35, 45)).toBe(0);
    expect(b.alpha(36, 45)).toBe(0);
    expect(b.alpha(56, 45)).toBe(255);
    expect(b.alpha(57, 47)).toBe(Math.round(255 * (3 - Math.sqrt(8))));
    expect(b.alpha(58, 45)).toBe(0);
  });

  it('欧氏距离场与逐点最近实色像素一致，关闭白边不改变原始透明度', () => {
    const b = buffer(24, 20);
    const sites = [[0, 1], [4, 6], [6, 9], [22, 4], [20, 12], [8, 18], [11, 6], [14, 1]];
    for (const [x, y] of sites) b.set(x, y);
    const original = b.data.slice();
    b.paint({ rimMode: 'none' }, panel, 1, 35, 35);
    expect(b.data).toEqual(original);
    b.paint({ rimMode: 'full', rimWidthPx: 4.3 }, panel, 1, 35, 35);
    for (let y = 0; y < 20; y++) for (let x = 0; x < 24; x++) {
      const d = Math.min(...sites.map(([sx, sy]) => Math.hypot(sx - x, sy - y)));
      expect(b.alpha(x, y)).toBe(Math.round(Math.max(0, Math.min(1, 4.8 - d)) * 255));
    }
  });

  it('默认只准向上破格，禁止侧连同白边内裁到框线内，贴纸边不裁', () => {
    const b = buffer();
    b.set(50, 1);
    b.set(21, 40);
    b.set(18, 50);
    b.set(80, 50);
    b.set(50, 73);
    b.set(50, 85);
    b.paint({ rimMode: 'full' });
    expect([b.alpha(50, 1), b.alpha(21, 40), b.alpha(50, 73)]).toEqual([255, 255, 255]);
    expect([b.alpha(20, 40), b.alpha(18, 50), b.alpha(80, 50), b.alpha(50, 74), b.alpha(50, 85)]).toEqual([0, 0, 0, 0, 0]);
    const bleed = buffer();
    bleed.set(50, 99);
    bleed.paint({ allowBreakoutSides: {} }, { ...panel, points: rectToPolygon(0.2, 0.25, 0.6, 0.75) });
    expect(bleed.alpha(50, 99)).toBe(255);
  });

  it('斜边按法向裁切并抗锯齿，顶点逆序一致，显式放行右侧后保留超出部分', () => {
    const points = [{ x: 0.2, y: 0.25 }, { x: 0.8, y: 0.25 }, { x: 0.6, y: 0.75 }, { x: 0.2, y: 0.75 }];
    const tilted = (vertices: typeof points, right: boolean) => {
      const b = buffer();
      b.data.fill(255);
      b.paint({ allowBreakoutSides: { right }, rimMode: 'none' }, { ...panel, points: vertices });
      return b;
    };
    const b = tilted(points, false);
    expect(b.alpha(67, 50)).toBe(255);
    expect(b.alpha(68, 50)).toBeGreaterThan(0);
    expect(b.alpha(68, 50)).toBeLessThan(255);
    expect(b.alpha(69, 50)).toBe(0);
    expect(tilted([...points].reverse(), false).data).toEqual(b.data);
    expect(tilted(points, true).alpha(87, 50)).toBe(255);
  });

  it('导出倍率同步缩放白边、边框与局部坐标，旋转宿主格后按实际纸面方向放行', () => {
    const b = buffer(40, 40);
    b.set(10, 10);
    b.set(20, 28);
    b.paint({ rimMode: 'full' }, panel, 2, 80, 120);
    expect(b.alpha(15, 10)).toBe(128);
    expect(b.alpha(16, 10)).toBe(0);
    expect(b.alpha(20, 28)).toBe(0);
    const rotated = buffer();
    rotated.set(50, 16);
    rotated.set(23, 50);
    rotated.paint({ rimMode: 'none' }, { ...panel, rotation: 90 });
    expect(rotated.alpha(50, 16)).toBe(255);
    expect(rotated.alpha(23, 50)).toBe(0);
  });

  it('历史 L 形凹格保留两翼，仅裁掉真实缺口，顶部仍可破出', () => {
    const b = buffer();
    b.data.fill(255);
    const points = [[20, 20], [80, 20], [80, 45], [45, 45], [45, 80], [20, 80]]
      .map(([x, y]) => ({ x: x / 100, y: y / 100 }));
    b.paint({ rimMode: 'none' }, { ...panel, points });
    expect([b.alpha(30, 70), b.alpha(70, 30), b.alpha(70, 10)]).toEqual([255, 255, 255]);
    expect([b.alpha(60, 60), b.alpha(30, 90), b.alpha(70, 44)]).toEqual([0, 0, 0]);
  });
});

import { describe, expect, it } from 'vitest';
import { placeBubbleBar, type FloatingBubbleTarget } from '../../components/comic/ComicCanvasFloatingToolbars';

const bubble: FloatingBubbleTarget = {
  id: 'b', x: 0.5, y: 0.5, width: 0.3, height: 0.2, rotation: 0, writingMode: 'vertical', fontSize: 18,
};
const view = { left: 0, top: 0, width: 500, height: 700 };

describe('气泡快捷栏避让', () => {
  it('下尾优先居上，反向后移到底部，保留旋转柄', () => {
    const position = (y: number) => placeBubbleBar({ ...bubble, tail: { x: 0.5, y } }, 500, 700, view, 220, 42);
    expect(position(0.66).top + 42).toBeLessThan(350 - 70 - 24);
    expect(position(0.34).top).toBeGreaterThan(350 + 70);
  });

  it('气泡滚出视口或无处避让尾尖时收起，滚回后恢复', () => {
    const target = { ...bubble, tail: { x: 0.5, y: 0.62 } };
    expect(placeBubbleBar(target, 500, 700, { ...view, top: 450 }, 220, 42).hidden).toBe(true);
    expect(placeBubbleBar(target, 500, 700, { left: 130, top: 410, width: 240, height: 54 }, 220, 42).hidden).toBe(true);
    expect(placeBubbleBar(target, 500, 700, view, 220, 42).hidden).toBe(false);
  });

  it.each([0, 45, 90, 180])('贴顶、滚动和放大后均避开尾尖，旋转 %i°', rotation => {
    const viewport = { left: 275, top: 205, width: 320, height: 420 };
    const target = { ...bubble, rotation, x: 0.44, y: 0.22, tail: { x: 0.49, y: 0.34 } };
    const { left, top } = placeBubbleBar(target, 1000, 1400, viewport, 220, 42);
    expect(left).toBeGreaterThanOrEqual(275);
    expect(left + 220).toBeLessThanOrEqual(595);
    expect(top).toBeGreaterThanOrEqual(205);
    expect(top + 42).toBeLessThanOrEqual(625);
    expect(490 < left - 20 || 490 > left + 240 || 476 < top - 20 || 476 > top + 62).toBe(true);
  });
});

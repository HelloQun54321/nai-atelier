import { describe, expect, it } from 'vitest';
import { comicViewportLayout, stepComicZoom } from '../../components/comic/useComicViewport';

const portrait = { width: 832, height: 1216, paperPresetId: 'manga-portrait' };
const desktop = { width: 1024, height: 709, centerX: 1012, windowWidth: 1707 };

describe('漫画画纸的可见范围', () => {
  it('宽屏竖页分担两栏宽度差，助手挤到另一侧时反向修正', () => {
    for (const centerX of [desktop.centerX, desktop.windowWidth - desktop.centerX]) {
      const { offsetX } = comicViewportLayout(portrait, { ...desktop, centerX }, null);
      const target = (centerX + desktop.windowWidth / 2) / 2;
      expect(Math.abs(centerX + offsetX - target)).toBeLessThanOrEqual(0.5);
    }
  });

  it('工作台加宽时保住两侧留白，宽度不足时仍能看见完整纸边', () => {
    for (const width of [720, 540, 398, 263, 180]) {
      const { zoom, offsetX } = comicViewportLayout(portrait, { ...desktop, width }, null);
      const free = width - Math.round(portrait.width * zoom);
      expect(free).toBeGreaterThanOrEqual(0);
      expect(free / 2 - Math.abs(offsetX)).toBeGreaterThanOrEqual(free / 3);
      expect(Math.round(portrait.height * zoom)).toBeLessThanOrEqual(desktop.height);
    }
  });

  it('手机、横版、方形与跨页沿用画布中线', () => {
    expect(comicViewportLayout(portrait, { ...desktop, windowWidth: 390, centerX: 204 }, null).offsetX).toBe(0);
    for (const paper of [
      { ...portrait, width: 1216, height: 832 },
      { ...portrait, height: 832 },
      { ...portrait, paperPresetId: 'manga-spread' },
    ]) expect(comicViewportLayout(paper, desktop, null).offsetX).toBe(0);
  });

  it('极窄画布能适应到 25% 以下，手动缩放在两端不反向跳动', () => {
    const { zoom } = comicViewportLayout(portrait, { ...desktop, width: 193 }, null);
    expect(zoom).toBeLessThan(0.25);
    expect(stepComicZoom(zoom, -1)).toBe(zoom);
    expect(stepComicZoom(zoom, 1)).toBe(0.33);
    expect(stepComicZoom(0.33, -1)).toBe(0.25);
    expect(stepComicZoom(2.98, 1)).toBe(3);
    expect(stepComicZoom(3, 1)).toBe(3);
  });

  it('手动放大先保持中线，触及边界时逐步让位，超过视口可直接滚动到两端', () => {
    const fit = comicViewportLayout(portrait, desktop, null);
    expect(comicViewportLayout(portrait, desktop, 0.8).offsetX).toBe(fit.offsetX);
    const close = comicViewportLayout(portrait, desktop, 1.2);
    expect(Math.abs(close.offsetX)).toBeLessThan(Math.abs(fit.offsetX));
    expect(Math.abs(close.offsetX) * 2 + Math.round(close.zoom * portrait.width)).toBeLessThanOrEqual(desktop.width);
    const large = comicViewportLayout(portrait, desktop, 2);
    expect(large.zoom).toBe(2);
    expect(Math.abs(large.offsetX)).toBe(0);
  });
});

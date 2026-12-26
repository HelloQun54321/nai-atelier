import { describe, expect, it } from 'vitest';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import {
  clampInsertOffset,
  clampInsertScale,
  computeInsertPageDrawRect,
  createDefaultInsertTransform,
  createInsertedComicPageDraft,
  insertPagesIntoList,
  renderInsertPageToWebpDataUrl,
} from '../../services/comic/comicInsertPage';

describe('comicInsertPage geometry and page insertion', () => {
  it('computes cover and contain draw rects accurately including 90-degree rotation', () => {
    const coverRect = computeInsertPageDrawRect(
      1600,
      800,
      800,
      1200,
      createDefaultInsertTransform('cover', 'white'),
    );
    // 1600x800 填满 800x1200 竖版：高度需缩放至 1200（1.5x），宽度对应 2400
    expect(coverRect.baseScale).toBeCloseTo(1.5, 4);
    expect(coverRect.drawWidth).toBeCloseTo(2400, 2);
    expect(coverRect.drawHeight).toBeCloseTo(1200, 2);
    expect(coverRect.centerX).toBe(400);
    expect(coverRect.centerY).toBe(600);

    const containRect = computeInsertPageDrawRect(
      1600,
      800,
      800,
      1200,
      createDefaultInsertTransform('contain', 'black'),
    );
    // 完整显示：宽度缩放至 800（0.5x），高度对应 400
    expect(containRect.baseScale).toBeCloseTo(0.5, 4);
    expect(containRect.drawWidth).toBeCloseTo(800, 2);
    expect(containRect.drawHeight).toBeCloseTo(400, 2);

    // 顺时针旋转 90° 后，1600x800 变成竖图 800x1600，cover 填满 800x1200 只需 1x
    const rotatedRect = computeInsertPageDrawRect(1600, 800, 800, 1200, {
      ...createDefaultInsertTransform('cover', 'white'),
      rotation: 90,
      scale: 1.5,
      offsetX: 0.25,
      offsetY: -0.1,
    });
    expect(rotatedRect.baseScale).toBeCloseTo(1, 4);
    expect(rotatedRect.effectiveScale).toBeCloseTo(1.5, 4);
    expect(rotatedRect.centerX).toBeCloseTo(600, 2);
    expect(rotatedRect.centerY).toBeCloseTo(480, 2);
  });

  it('clamps scale and offset within safe bounds', () => {
    expect(clampInsertScale(0.01)).toBe(0.25);
    expect(clampInsertScale(99)).toBe(5);
    expect(clampInsertScale(Number.NaN)).toBe(1);
    expect(clampInsertOffset(-10)).toBe(-2.5);
    expect(clampInsertOffset(10)).toBe(2.5);
    expect(clampInsertOffset(Number.NaN)).toBe(0);
  });

  it('creates borderless full-bleed inserted pages inheriting book dimensions and inserts at requested position', () => {
    const p1 = { ...createInitialComicDraft(), id: 'p1', title: '第 1 页', width: 1024, height: 1536 };
    const p2 = { ...createInitialComicDraft(), id: 'p2', title: '第 2 页', width: 1024, height: 1536 };
    p1.colorPreference = 'color';
    const inserted = createInsertedComicPageDraft(p1, {
      title: '扉页彩插',
      imageUrl: '/api/assets/comic-assets/owner/cover.png',
      width: 1024,
      height: 1536,
      background: 'transparent',
    });

    expect(inserted.width).toBe(1024);
    expect(inserted.height).toBe(1536);
    expect(inserted.creationMode).toBe('manual');
    expect(inserted.dialogueMode).toBe('clean-vector');
    expect('colorMode' in inserted).toBe(false);
    expect(inserted.colorPreference).toBe('color');
    expect(inserted.backgroundColor).toBe('#ffffff');
    expect(inserted.panels).toHaveLength(1);
    expect(inserted.panels[0].borderWidth).toBe(0);
    expect(inserted.panels[0].bleed).toBe(true);
    expect(inserted.panels[0].backgroundColor).toBe('transparent');
    expect(inserted.panels[0].image?.url).toBe('/api/assets/comic-assets/owner/cover.png');

    expect(insertPagesIntoList([p1, p2], [inserted], 'start', 'p1').map(p => p.id)).toEqual([inserted.id, 'p1', 'p2']);
    expect(insertPagesIntoList([p1, p2], [inserted], 'after-current', 'p1').map(p => p.id)).toEqual(['p1', inserted.id, 'p2']);
    expect(insertPagesIntoList([p1, p2], [inserted], 'end', 'p1').map(p => p.id)).toEqual(['p1', 'p2', inserted.id]);

    const legacyRef = { ...p1, dialogueMode: 'ai-text' as never };
    const migrated = createInsertedComicPageDraft(legacyRef, {
      title: '旧模式插入页',
      imageUrl: '/x.png',
      width: 1024,
      height: 1536,
    });
    expect(migrated.dialogueMode).toBe('ai-bubble');
  });

  it('exports insert page as compressed WebP dataURL and falls back to PNG when WebP is unsupported', async () => {
    const globalRecord = globalThis as unknown as Record<string, unknown>;
    const originalDocument = globalRecord.document;
    const originalImage = globalRecord.Image;
    let webpSupported = true;
    let lastSize = { width: 0, height: 0 };

    class FakeImage {
      crossOrigin = '';
      naturalWidth = 1600;
      naturalHeight = 800;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }

    const fakeDocument = {
      createElement: (tagName: string) => {
        if (tagName.toLowerCase() !== 'canvas') throw new Error(`Unexpected tag: ${tagName}`);
        const ctx = {
          fillStyle: '',
          imageSmoothingEnabled: true,
          imageSmoothingQuality: 'high',
          clearRect: () => {},
          fillRect: () => {},
          save: () => {},
          restore: () => {},
          translate: () => {},
          rotate: () => {},
          drawImage: () => {},
        };
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => ctx,
          toDataURL: (mime: string) => {
            lastSize = { width: canvas.width, height: canvas.height };
            if (mime === 'image/webp' && webpSupported) return 'data:image/webp;base64,AAA';
            return 'data:image/png;base64,BBB';
          },
        };
        return canvas;
      },
    };

    try {
      globalRecord.document = fakeDocument;
      globalRecord.Image = FakeImage;
      const transform = createDefaultInsertTransform('contain', 'transparent');
      const webp = await renderInsertPageToWebpDataUrl('/x.png', 800, 600, transform);
      expect(webp.mimeType).toBe('image/webp');
      expect(webp.dataUrl).toBe('data:image/webp;base64,AAA');
      expect(webp.width).toBe(800);
      expect(webp.height).toBe(600);
      expect(lastSize).toEqual({ width: 800, height: 600 });

      webpSupported = false;
      const png = await renderInsertPageToWebpDataUrl('/x.png', 800, 600, transform);
      expect(png.mimeType).toBe('image/png');
      expect(png.dataUrl).toBe('data:image/png;base64,BBB');
    } finally {
      if (originalDocument === undefined) delete globalRecord.document;
      else globalRecord.document = originalDocument;
      if (originalImage === undefined) delete globalRecord.Image;
      else globalRecord.Image = originalImage;
    }
  });
});

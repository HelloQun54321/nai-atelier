// @vitest-environment jsdom
import React from 'react';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { ComicPageThumbVisual } from '../../components/comic/ComicPageStrip';
import { ComicTemplatePreview, getBuiltinTemplatePreviewPanels } from '../../components/comic/ComicTemplatePreview';
import { COMIC_LAYOUT_TEMPLATES, rectToPolygon } from '../../services/comic/comicLayoutTemplates';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import type {
  ComicBubbleItem,
  ComicPageDraft,
  ComicStickerItem,
  ComicTextItem,
} from '../../services/comic/comicTypes';

const makeBubble = (id: string, text: string): ComicBubbleItem => ({
  id,
  shape: 'rounded',
  x: 0.5,
  y: 0.5,
  width: 0.32,
  height: 0.18,
  hasTail: false,
  tailX: 0.5,
  tailY: 0.62,
  text,
  writingMode: 'horizontal',
  fontFamily: 'comic-sans',
  fontSize: 22,
  textColor: '#111827',
  fillColor: '#ffffff',
  strokeColor: '#111827',
  strokeWidth: 3,
  rotation: 0,
});

const makeText = (id: string, text: string): ComicTextItem => ({
  id,
  x: 0.5,
  y: 0.16,
  text,
  writingMode: 'horizontal',
  fontFamily: 'impact',
  fontSize: 36,
  color: '#111827',
  strokeColor: '#ffffff',
  rotation: 0,
  bold: true,
});

const makeSticker = (id: string): ComicStickerItem => ({
  id,
  kind: 'heart',
  x: 0.5,
  y: 0.5,
  width: 0.2,
  height: 0.2,
  rotation: 0,
  color: '#e11d48',
  opacity: 1,
});

const makeManualPage = (): ComicPageDraft => {
  const page = createInitialComicDraft('classic-4-121');
  page.panels = page.panels.slice(0, 2);
  return page;
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ComicPageThumbVisual 整页缩略图', () => {
  it('逐格页缩略图渲染气泡台词、独立文字与贴纸，并遵循图层隐藏状态', () => {
    const page = makeManualPage();
    page.bubbles = [makeBubble('bubble-1', '气泡台词')];
    page.texts = [makeText('text-1', '效果标题')];
    page.stickers = [makeSticker('sticker-1')];
    const { container } = render(<ComicPageThumbVisual page={page} />);
    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg!.textContent).toContain('气泡台词');
    expect(svg!.textContent).toContain('效果标题');
    expect(svg!.querySelector('path[fill="#e11d48"]')).toBeTruthy();

    cleanup();

    // 隐藏气泡图层后，缩略图同步不显示该气泡台词，但其余元素保留
    page.layerStack = [
      { id: 'layer-bubble-bubble-1', kind: 'bubble', refId: 'bubble-1', name: '气泡', visible: false, locked: false, opacity: 1, blendMode: 'normal' },
    ];
    const hidden = render(<ComicPageThumbVisual page={page} />);
    const hiddenSvg = hidden.container.querySelector('svg');
    expect(hiddenSvg!.textContent).not.toContain('气泡台词');
    expect(hiddenSvg!.textContent).toContain('效果标题');
  });

  it('AI 出气泡模式下缩略图隐藏历史矢量气泡但保留独立文字，切回后期加气泡模式恢复显示', () => {
    const page = makeManualPage();
    page.bubbles = [makeBubble('bubble-1', '气泡台词')];
    page.texts = [makeText('text-1', '独立文字')];

    page.dialogueMode = 'ai-bubble';
    const ai = render(<ComicPageThumbVisual page={page} />);
    const aiSvg = ai.container.querySelector('svg');
    expect(aiSvg).toBeTruthy();
    expect(aiSvg!.textContent).not.toContain('气泡台词');
    expect(aiSvg!.textContent).toContain('独立文字');
    cleanup();

    page.dialogueMode = 'clean-vector';
    const vector = render(<ComicPageThumbVisual page={page} />);
    const vectorSvg = vector.container.querySelector('svg');
    expect(vectorSvg).toBeTruthy();
    expect(vectorSvg!.textContent).toContain('气泡台词');
    expect(vectorSvg!.textContent).toContain('独立文字');
  });

  it('缩略图出血边不画线，内框按回忆模式换色，叠框按层级覆盖底格', async () => {
    const page = makeManualPage();
    page.width = page.height = 100;
    page.colorMode = 'color';
    page.aiPage.gutterStyle = 'black-flashback';
    const base = { ...page.panels[0], borderWidth: 2, borderColor: '#111827', backgroundColor: '#303030' };
    page.panels = [
      { ...base, id: 'inset', inset: true, zIndex: 3, points: rectToPolygon(0.5, 0.25, 0.5, 0.5), borderColor: '#aa5533' },
      { ...base, id: 'top', zIndex: 1, points: rectToPolygon(0, 0, 1, 0.5) },
      { ...base, id: 'open', zIndex: 2, borderWidth: 0, points: rectToPolygon(0.1, 0.1, 0.3, 0.2) },
    ];
    const { container } = render(<ComicPageThumbVisual page={page} />);
    const svg = container.querySelector('svg')!;
    const { data, info } = await sharp(Buffer.from(svg.outerHTML)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => {
      const start = (y * info.width + x) * info.channels;
      return data.subarray(start, start + 3).toString('hex');
    };
    expect(pixel(20, 0)).toBe('303030');
    expect(pixel(0, 20)).toBe('303030');
    expect(pixel(99, 35)).toBe('303030');
    expect(pixel(10, 20)).toBe('303030');
    expect(pixel(20, 49)).toBe('ffffff');
    expect(pixel(75, 49)).toBe('303030');
    expect(pixel(50, 35)).toBe('aa5533');
  });

  it('自由排版缩略图使用分区虚线，出图后隐藏参考线', () => {
    const page = makeManualPage();
    page.colorMode = 'monochrome';
    page.aiPage.layoutLockMode = 'txt2img';
    page.panels = page.panels.map((panel, index) => ({ ...panel, borderWidth: 0, inset: index === 1 }));
    const { container, rerender } = render(<ComicPageThumbVisual page={page} />);
    expect(container.querySelectorAll('[stroke-dasharray]')).toHaveLength(2);
    expect(container.querySelector('[data-halftone-thumb]')).toBeNull();
    rerender(<ComicPageThumbVisual page={{
      ...page,
      aiPage: { ...page.aiPage, generatedPageImage: { url: '/page.png', width: page.width, height: page.height } },
    }} />);
    expect(container.querySelector('[stroke-dasharray]')).toBeNull();
  });

  it('满出血模板只描内部叠框，常规四格仍保留四个闭合框', () => {
    const preview = (id: string) => (
      <ComicTemplatePreview panels={getBuiltinTemplatePreviewPanels(COMIC_LAYOUT_TEMPLATES.find(t => t.id === id)!)} />
    );
    const { container, rerender } = render(preview('bleed-inset'));
    expect(container.querySelectorAll('path')).toHaveLength(1);
    rerender(preview('classic-4-121'));
    expect(container.querySelectorAll('path')).toHaveLength(4);
  });

  it('成图缩略图只加载可见且有宿主的前景，并在后期文字之前合成', async () => {
    const requested: string[] = [];
    vi.stubGlobal('Image', class {
      naturalWidth = 40;
      naturalHeight = 40;
      onload?: () => void;
      url = '';
      get src() { return this.url; }
      set src(value: string) {
        this.url = value;
        requested.push(value);
        queueMicrotask(() => this.onload?.());
      }
    });
    const write = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, drawImage() {},
      getImageData: (_x: number, _y: number, width: number, height: number) => ({
        data: new Uint8ClampedArray(width * height * 4).fill(255), width, height,
      }),
      putImageData: write,
    } as unknown as CanvasRenderingContext2D);
    const page = makeManualPage();
    page.aiPage.generatedPageImage = { url: '/page.png', width: page.width, height: page.height };
    const layer = {
      id: 'hero', homePanelId: page.panels[0].id, imageUrl: '/hero.png', prompt: 'hero',
      x: 0.5, y: 0.2, scale: 1, rotation: 0, rimMode: 'smart' as const, rimWidthPx: 2.5,
    };
    page.aiPage.breakoutLayers = [
      layer,
      { ...layer, id: 'hidden', visible: false, imageUrl: '/hidden.png' },
      { ...layer, id: 'orphan', homePanelId: 'missing', imageUrl: '/orphan.png' },
    ];
    page.texts = [makeText('title', '台词')];
    const { container } = render(<ComicPageThumbVisual page={page} />);
    await waitFor(() => expect(write).toHaveBeenCalled());
    expect(requested).toEqual(['/hero.png']);
    const canvas = container.querySelector('canvas')!;
    expect(Math.max(canvas.width, canvas.height)).toBeLessThanOrEqual(320);
    expect(container.querySelector('image')!.compareDocumentPosition(canvas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(canvas.compareDocumentPosition(container.querySelector('text')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

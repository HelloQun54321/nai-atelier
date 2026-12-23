// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ComicPageThumbVisual } from '../../components/comic/ComicPageStrip';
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

  it('逐格页按 zIndex 绘制叠框并保留叠框描边', () => {
    const page = makeManualPage();
    const base = page.panels[0];
    page.panels = [
      {
        ...base,
        id: 'panel-inset',
        zIndex: 5,
        inset: true,
        borderWidth: 0,
        points: [
          { x: 0.45, y: 0.2 },
          { x: 0.9, y: 0.2 },
          { x: 0.9, y: 0.5 },
          { x: 0.45, y: 0.5 },
        ],
      },
      {
        ...base,
        id: 'panel-base',
        zIndex: 1,
        inset: false,
        borderWidth: 3,
        borderColor: '#111827',
      },
    ];
    const { container } = render(<ComicPageThumbVisual page={page} />);
    const svg = container.querySelector('svg')!;
    const baseBorder = svg.querySelector('polygon[stroke="#111827"]');
    const insetBorder = svg.querySelector('polygon[stroke="#d97706"]');
    expect(baseBorder).toBeTruthy();
    expect(insetBorder).toBeTruthy();
    // 叠框 zIndex 更高，即使数组排在前也必须在底层分格之后绘制
    expect(baseBorder!.compareDocumentPosition(insetBorder!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('AI 整页生成图后仍叠加气泡台词与文字，而非只返回底图', () => {
    const page = createInitialComicDraft('classic-4-121');
    page.creationMode = 'ai-page';
    page.aiPage = {
      ...page.aiPage,
      generatedPageImage: { url: 'https://example.test/ai-page.png', width: 832, height: 1216 },
      showGuideOverlay: false,
    };
    page.bubbles = [makeBubble('bubble-ai', '整页叠加台词')];
    page.texts = [makeText('text-ai', '整页叠加文字')];
    const { container } = render(<ComicPageThumbVisual page={page} />);
    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg!.querySelector('image')?.getAttribute('href')).toBe('https://example.test/ai-page.png');
    expect(svg!.textContent).toContain('整页叠加台词');
    expect(svg!.textContent).toContain('整页叠加文字');
  });

  it('AI 引导层叠框排在普通引导格之后并带白外边，黑白网点标记保留', () => {
    const page = createInitialComicDraft('classic-4-121');
    page.creationMode = 'ai-page';
    page.colorMode = 'monochrome';
    page.aiPage = {
      ...page.aiPage,
      gutterStyle: 'black-flashback',
      showGuideOverlay: true,
      guidePanels: [
        ...page.aiPage.guidePanels,
        {
          id: 'guide-inset',
          label: '叠框 1',
          summary: '',
          x: 0.5,
          y: 0.3,
          width: 0.3,
          height: 0.25,
          inset: true,
        },
      ],
    };
    const { container } = render(<ComicPageThumbVisual page={page} />);
    const svg = container.querySelector('svg')!;
    expect(svg.querySelector('[data-halftone-thumb="guide"]')).toBeTruthy();
    const insetOutline = svg.querySelector('polygon[stroke="#ffffff"][stroke-width="14"]');
    const insetBorder = svg.querySelector('polygon[stroke="#d97706"]');
    expect(insetOutline).toBeTruthy();
    expect(insetBorder).toBeTruthy();
    const normalBorder = svg.querySelector('polygon[stroke="#e5e7eb"]');
    expect(normalBorder).toBeTruthy();
    expect(normalBorder!.compareDocumentPosition(insetOutline!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

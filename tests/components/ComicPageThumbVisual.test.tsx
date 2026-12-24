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

});

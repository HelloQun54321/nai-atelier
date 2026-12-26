import { describe, expect, it } from 'vitest';
import { matchComicDialogue } from '../../services/comic/comicDialogueMatch';
import { createInitialComicDraft, createSingleFramePanel, rectToPolygon } from '../../services/comic/comicGeometry';
import type { ComicAnchor, ComicPageDraft, ComicPanel } from '../../services/comic/comicTypes';

const anchor = (bubbleText: string, x = 0.5, y = 0.25): ComicAnchor => ({
  id: bubbleText, kind: 'bubble', enabled: true, bubbleText, x, y,
  prompt: '', negativePrompt: '', label: '定位点',
});

const pageWith = (...panels: ComicPanel[]): ComicPageDraft => ({
  ...createInitialComicDraft(), width: 800, height: 1600, dialogueMode: 'ai-bubble', panels,
});

const placement = (cx: number, cy: number) => ({
  cx, cy, x: cx - 0.05, y: cy - 0.05, width: 0.1, height: 0.1,
  fontSize: 16, writingMode: 'horizontal' as const,
});

const empty = { text: '', candidates: [] };

describe('matchComicDialogue', () => {
  it('仅取启用的气泡原文，保留换行，不读取旧定位点、手工气泡和独立文字', () => {
    const panel = createSingleFramePanel(0, 0);
    panel.anchors = [
      { ...anchor('已停用'), enabled: false },
      { ...anchor('角色'), kind: 'character' },
      anchor('越界', 1.2),
      anchor('缺失', Number.NaN),
    ];
    const page = pageWith(panel);
    page.texts.push({
      id: 't', x: 0.5, y: 0.25, text: '独立文字', writingMode: 'horizontal', fontSize: 18,
      color: 'black', strokeColor: 'white', rotation: 0, bold: false,
    });
    page.bubbles.push({
      ...page.texts[0], id: 'b', text: '手工气泡', width: 0.1, height: 0.1, shape: 'oval',
      tailX: 0, tailY: 0, hasTail: false, strokeWidth: 1, textColor: 'black', fillColor: 'white',
    });
    expect(matchComicDialogue(page, placement(0.5, 0.25))).toEqual(empty);
    panel.anchors.push(anchor('你好，\n世界！'));
    expect(matchComicDialogue(page, placement(0.4, 0.3))).toEqual({ text: '你好，\n世界！', candidates: [] });
    page.dialogueMode = 'clean-vector';
    expect(matchComicDialogue(page, placement(0.5, 0.25))).toEqual(empty);
  });

  it('斜格按多边形命中，空隙和无原文的叠框不向底层借词', () => {
    const bottom = createSingleFramePanel(0.1, 0.1);
    bottom.anchors = [anchor('底层', 0.2, 0.2)];
    const top = createSingleFramePanel();
    top.points = [{ x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 }, { x: 0.7, y: 0.7 }];
    top.inset = true;
    top.zIndex = 2;
    const page = pageWith(top, bottom);
    expect(matchComicDialogue(page, placement(0.08, 0.25))).toEqual(empty);
    expect(matchComicDialogue(page, placement(0.6, 0.4))).toEqual(empty);
    top.anchors.push(anchor('叠框', 0.75));
    expect(matchComicDialogue(page, placement(0.6, 0.4)).text).toBe('叠框');
    expect(matchComicDialogue(page, placement(0.4, 0.6)).text).toBe('底层');
    bottom.anchors.push(anchor('被挡住', 0.625, 0.375));
    expect(matchComicDialogue(page, placement(0.4, 0.6)).text).toBe('底层');
  });

  it('沿用非方形页面旋转后的定位点；选框内唯一命中则预填，位置偏移有歧义只给候选', () => {
    const panel = createSingleFramePanel();
    panel.points = rectToPolygon(0.1, 0.4, 0.8, 0.2);
    panel.rotation = 90;
    panel.anchors = [anchor('下', 0.8), anchor('上', 0.2)];
    const page = pageWith(panel);
    expect(matchComicDialogue(page, placement(0.2, 0.5))).toEqual(empty);
    expect(matchComicDialogue(page, placement(0.6, 0.38))).toEqual({ text: '上', candidates: [] });
    expect(matchComicDialogue(page, placement(0.6, 0.48))).toEqual({ text: '', candidates: ['上', '下'] });
    panel.anchors.push(anchor('另一句', 0.26), anchor('另一句', 0.27));
    expect(matchComicDialogue(page, placement(0.6, 0.38))).toEqual({ text: '', candidates: ['上', '另一句'] });
  });

  it('点中有意留空的气泡不会使用同格另一句', () => {
    const panel = createSingleFramePanel(0, 0);
    panel.anchors = [anchor('   ', 0.25), anchor('输入台词…', 0.5), anchor('远处', 0.8)];
    const page = pageWith(panel);
    expect(matchComicDialogue(page, placement(0.25, 0.25))).toEqual(empty);
    expect(matchComicDialogue(page, placement(0.5, 0.25))).toEqual(empty);
  });
});

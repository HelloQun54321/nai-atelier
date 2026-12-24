import { describe, expect, it } from 'vitest';
import {
  convertBubblesToAnchors,
  getPendingAiBubbleConversions,
  resolveBubbleConvertedAnchor,
} from '../../services/comic/comicBubbleMode';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import type {
  ComicAnchor,
  ComicBubbleItem,
  ComicDialogueMode,
  ComicPageDraft,
  ComicPanel,
} from '../../services/comic/comicTypes';

const SAFE = { minX: 0.15, maxX: 0.85, minY: 0.15, maxY: 0.35 };

const createPanel = (
  id: string,
  rect: { x: number; y: number; width: number; height: number },
  overrides: Partial<ComicPanel> = {},
): ComicPanel => ({
  id,
  name: id,
  points: [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ],
  rotation: 0,
  zIndex: 1,
  borderColor: '#111827',
  borderWidth: 3,
  backgroundColor: '#ffffff',
  prompt: '',
  negativePrompt: '',
  anchors: [],
  useCoords: true,
  ...overrides,
});

const createBubble = (
  id: string,
  x: number,
  y: number,
  text = '台词',
  overrides: Partial<ComicBubbleItem> = {},
): ComicBubbleItem => ({
  id,
  shape: 'oval',
  x,
  y,
  width: 0.2,
  height: 0.15,
  hasTail: true,
  tailX: x - 0.05,
  tailY: y + 0.08,
  text,
  writingMode: 'vertical',
  fontSize: 22,
  textColor: '#111111',
  fillColor: '#ffffff',
  strokeColor: '#111111',
  strokeWidth: 2,
  rotation: 0,
  ...overrides,
});

const createBubbleAnchor = (id: string, x: number, y: number): ComicAnchor => ({
  id,
  kind: 'bubble',
  label: '原有气泡',
  prompt: '',
  negativePrompt: '',
  x,
  y,
  enabled: true,
  bubbleText: '原有台词',
});

const createAnchor = (id: string, kind: ComicAnchor['kind'] = 'character'): ComicAnchor => ({
  id,
  kind,
  label: id,
  prompt: '',
  negativePrompt: '',
  x: 0.5,
  y: 0.5,
  enabled: true,
});

const createPage = (options: {
  dialogueMode?: ComicDialogueMode;
  panels?: ComicPanel[];
  bubbles?: ComicBubbleItem[];
  width?: number;
  height?: number;
} = {}): ComicPageDraft => {
  const base = createInitialComicDraft('single-splash');
  return {
    ...base,
    width: options.width ?? 1000,
    height: options.height ?? 1000,
    dialogueMode: options.dialogueMode ?? 'ai-bubble',
    panels: options.panels ?? [createPanel('panel-1', { x: 0.1, y: 0.1, width: 0.8, height: 0.8 })],
    bubbles: options.bubbles ?? [],
  };
};

const expectSafeAnchorPosition = (anchor: ComicAnchor) => {
  expect(anchor.x).toBeGreaterThanOrEqual(SAFE.minX);
  expect(anchor.x).toBeLessThanOrEqual(SAFE.maxX);
  expect(anchor.y).toBeGreaterThanOrEqual(SAFE.minY);
  expect(anchor.y).toBeLessThanOrEqual(SAFE.maxY);
};

describe('AI 出气泡模式的手工气泡转换', () => {
  it('只在 ai-bubble 模式返回未转气泡，已转且 anchor 存在时不再计入', () => {
    const page = createPage({
      dialogueMode: 'clean-vector',
      bubbles: [createBubble('b1', 0.5, 0.3, '待转')],
    });
    expect(getPendingAiBubbleConversions(page)).toEqual([]);

    const aiPage = { ...page, dialogueMode: 'ai-bubble' as const };
    expect(getPendingAiBubbleConversions(aiPage).map(bubble => bubble.id)).toEqual(['b1']);

    const { next } = convertBubblesToAnchors(aiPage);
    expect(getPendingAiBubbleConversions(next)).toEqual([]);
  });

  it('画格内气泡转为 bubble 定位点，继承台词并保留原手工气泡与转换标记', () => {
    const bubble = createBubble('b1', 0.5, 0.25, '你好！');
    const page = createPage({ bubbles: [bubble] });
    const result = convertBubblesToAnchors(page);

    expect(result.convertedBubbleIds).toEqual(['b1']);
    expect(result.skippedBubbleIds).toEqual([]);
    expect(result.next.panels[0].anchors).toHaveLength(1);
    const anchor = result.next.panels[0].anchors[0];
    expect(anchor).toMatchObject({
      kind: 'bubble',
      bubbleText: '你好！',
      bubbleWritingMode: 'vertical',
      enabled: true,
    });
    expectSafeAnchorPosition(anchor);

    const convertedBubble = result.next.bubbles[0];
    expect(convertedBubble).toEqual({ ...bubble, convertedAnchorId: anchor.id });
    expect(resolveBubbleConvertedAnchor(result.next, convertedBubble)).toEqual(anchor);
    expect(page.bubbles[0].convertedAnchorId).toBeUndefined();
  });

  it('创建占位台词转为空泡，普通台词原样继承', () => {
    const page = createPage({
      bubbles: [
        createBubble('placeholder', 0.3, 0.25, '输入台词…'),
        createBubble('normal', 0.7, 0.25, '普通台词'),
      ],
    });
    const { next, convertedBubbleIds } = convertBubblesToAnchors(page);

    expect(convertedBubbleIds).toEqual(['placeholder', 'normal']);
    const [placeholderAnchor, normalAnchor] = next.panels[0].anchors;
    expect(placeholderAnchor.bubbleText).toBe('');
    expect(normalAnchor.bubbleText).toBe('普通台词');
  });

  it('新定位点位置钳制在画格上半区', () => {
    const topLeftPage = createPage({
      panels: [createPanel('p1', { x: 0.1, y: 0.1, width: 0.8, height: 0.8 })],
      bubbles: [createBubble('b1', 0.12, 0.12)],
    });
    const topLeft = convertBubblesToAnchors(topLeftPage).next.panels[0].anchors[0];
    expect(topLeft.x).toBe(SAFE.minX);
    expect(topLeft.y).toBe(SAFE.minY);
    expectSafeAnchorPosition(topLeft);

    const bottomRightPage = createPage({
      panels: [createPanel('p1', { x: 0.1, y: 0.1, width: 0.8, height: 0.8 })],
      bubbles: [createBubble('b1', 0.88, 0.88)],
    });
    const bottomRight = convertBubblesToAnchors(bottomRightPage).next.panels[0].anchors[0];
    expect(bottomRight.x).toBe(SAFE.maxX);
    expect(bottomRight.y).toBe(SAFE.maxY);
    expectSafeAnchorPosition(bottomRight);
  });

  it('旋转画格下仍生成安全区内定位点', () => {
    const page = createPage({
      panels: [
        createPanel('p1', { x: 0.1, y: 0.1, width: 0.8, height: 0.8 }, { rotation: 30 }),
      ],
      bubbles: [createBubble('b1', 0.5, 0.4)],
    });
    const result = convertBubblesToAnchors(page);

    expect(result.convertedBubbleIds).toEqual(['b1']);
    expect(result.skippedBubbleIds).toEqual([]);
    expect(result.next.panels[0].anchors).toHaveLength(1);
    const anchor = result.next.panels[0].anchors[0];
    expect(anchor.kind).toBe('bubble');
    expectSafeAnchorPosition(anchor);
  });

  it('画格外的气泡归到最近的画格', () => {
    const page = createPage({
      panels: [
        createPanel('far', { x: 0.05, y: 0.05, width: 0.3, height: 0.3 }),
        createPanel('near', { x: 0.65, y: 0.65, width: 0.3, height: 0.3 }),
      ],
      bubbles: [createBubble('b1', 0.6, 0.99)],
    });
    const { next, convertedBubbleIds } = convertBubblesToAnchors(page);

    expect(convertedBubbleIds).toEqual(['b1']);
    expect(next.panels[0].anchors).toHaveLength(0);
    expect(next.panels[1].anchors).toHaveLength(1);
    const anchor = next.panels[1].anchors[0];
    expect(anchor.kind).toBe('bubble');
    expectSafeAnchorPosition(anchor);
  });

  it('与已有同位置气泡定位点过近时自动错开', () => {
    const existing = createBubbleAnchor('existing', 0.5, 0.1875);
    const page = createPage({
      panels: [
        createPanel('p1', { x: 0.1, y: 0.1, width: 0.8, height: 0.8 }, { anchors: [existing] }),
      ],
      bubbles: [createBubble('b1', 0.5, 0.25)],
    });
    const { next } = convertBubblesToAnchors(page);

    expect(next.panels[0].anchors).toHaveLength(2);
    const added = next.panels[0].anchors[1];
    expect(added.id).not.toBe(existing.id);
    expectSafeAnchorPosition(added);
    expect(Math.hypot(added.x - existing.x, added.y - existing.y)).toBeGreaterThanOrEqual(0.18);
  });

  it('画格 anchors 达到上限 24 时跳过且不写转换标记', () => {
    const zero = Array.from({ length: 24 }, (_, index) => createAnchor(`anchor-${index}`));
    const page = createPage({
      panels: [
        createPanel('p1', { x: 0.1, y: 0.1, width: 0.8, height: 0.8 }, { anchors: zero }),
      ],
      bubbles: [createBubble('b1', 0.5, 0.3, '待转')],
    });
    const snapshot = structuredClone(page);
    const result = convertBubblesToAnchors(page);

    expect(result.convertedBubbleIds).toEqual([]);
    expect(result.skippedBubbleIds).toEqual(['b1']);
    expect(result.next.panels[0].anchors).toHaveLength(24);
    expect(result.next.bubbles[0].convertedAnchorId).toBeUndefined();
    expect(page).toEqual(snapshot);
  });

  it('传入 bubbleIds 只转换目标气泡', () => {
    const page = createPage({
      bubbles: [
        createBubble('b1', 0.4, 0.25, '第一句'),
        createBubble('b2', 0.6, 0.25, '第二句'),
      ],
    });
    const result = convertBubblesToAnchors(page, ['b2']);

    expect(result.convertedBubbleIds).toEqual(['b2']);
    expect(result.skippedBubbleIds).toEqual([]);
    expect(result.next.panels[0].anchors).toHaveLength(1);
    const b1 = result.next.bubbles.find(bubble => bubble.id === 'b1');
    const b2 = result.next.bubbles.find(bubble => bubble.id === 'b2');
    expect(b1?.convertedAnchorId).toBeUndefined();
    expect(b2?.convertedAnchorId).toBe(result.next.panels[0].anchors[0].id);
  });

  it('已转气泡不会重复转换，即使再次指定其 ID', () => {
    const page = createPage({ bubbles: [createBubble('b1', 0.5, 0.3, '第一句')] });
    const first = convertBubblesToAnchors(page);
    const anchorId = first.next.bubbles[0].convertedAnchorId;
    expect(first.convertedBubbleIds).toEqual(['b1']);

    const second = convertBubblesToAnchors(first.next, ['b1']);
    expect(second.convertedBubbleIds).toEqual([]);
    expect(second.skippedBubbleIds).toEqual([]);
    expect(second.next.panels[0].anchors).toHaveLength(1);
    expect(second.next.bubbles[0].convertedAnchorId).toBe(anchorId);
  });

  it('删除对应定位点后气泡可再次转换成功', () => {
    const page = createPage({ bubbles: [createBubble('b1', 0.5, 0.3, '第一句')] });
    const first = convertBubblesToAnchors(page);
    const oldAnchorId = first.next.panels[0].anchors[0].id;
    const removedPage: ComicPageDraft = {
      ...first.next,
      panels: first.next.panels.map(panel => ({
        ...panel,
        anchors: panel.anchors.filter(anchor => anchor.id !== oldAnchorId),
      })),
    };

    expect(resolveBubbleConvertedAnchor(removedPage, removedPage.bubbles[0])).toBeUndefined();
    expect(getPendingAiBubbleConversions(removedPage).map(bubble => bubble.id)).toEqual(['b1']);

    const again = convertBubblesToAnchors(removedPage);
    expect(again.convertedBubbleIds).toEqual(['b1']);
    expect(again.next.panels[0].anchors).toHaveLength(1);
    const newAnchor = again.next.panels[0].anchors[0];
    expect(newAnchor.id).not.toBe(oldAnchorId);
    expect(newAnchor.bubbleText).toBe('第一句');
    expect(again.next.bubbles[0].convertedAnchorId).toBe(newAnchor.id);
    expect(resolveBubbleConvertedAnchor(again.next, again.next.bubbles[0])).toEqual(newAnchor);
  });

  it('页面没有画格时全部跳过且不写入转换标记', () => {
    const page = createPage({
      panels: [],
      bubbles: [createBubble('b1', 0.5, 0.3, '第一句')],
    });
    const snapshot = structuredClone(page);
    const result = convertBubblesToAnchors(page);

    expect(result.convertedBubbleIds).toEqual([]);
    expect(result.skippedBubbleIds).toEqual(['b1']);
    expect(result.next.bubbles[0].convertedAnchorId).toBeUndefined();
    expect(page).toEqual(snapshot);
  });

  it('转换结果不可变，不修改传入的 page、气泡与画格数组', () => {
    const page = createPage({
      panels: [createPanel('p1', { x: 0.1, y: 0.1, width: 0.8, height: 0.8 })],
      bubbles: [createBubble('b1', 0.5, 0.25, '不改原稿')],
    });
    const snapshot = structuredClone(page);
    const ids = ['b1'];
    const result = convertBubblesToAnchors(page, ids);

    expect(result.next).not.toBe(page);
    expect(result.next.panels).not.toBe(page.panels);
    expect(result.next.panels[0]).not.toBe(page.panels[0]);
    expect(result.next.panels[0].anchors).not.toBe(page.panels[0].anchors);
    expect(result.next.bubbles).not.toBe(page.bubbles);
    expect(result.next.bubbles[0]).not.toBe(page.bubbles[0]);
    expect(page).toEqual(snapshot);
    expect(ids).toEqual(['b1']);
  });
});

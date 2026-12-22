import { describe, expect, it, vi } from 'vitest';
import { applyComicLayout } from '../../services/comic/comicAgentLayout';
import { computeAutoFitFontSize } from '../../services/comic/comicArtwork';
import { resolveBubbleTextBox } from '../../services/comic/comicAssets';
import { createInitialComicDraft, pointInPolygon } from '../../services/comic/comicGeometry';
import { syncComicLayerStack } from '../../services/comic/comicLayers';
import { planComicBubbles } from '../../services/comic/comicBubbleLayout';

function fixture(...texts: string[]) {
  const draft = createInitialComicDraft('single-splash');
  draft.width = 1000;
  draft.height = 1200;
  const items = texts.map(text => ({ kind: 'bubble', x: 0.5, y: 0.4, text, fillColor: '#ffeeaa' }));
  const { next, ids } = applyComicLayout(draft, { pageId: draft.id, items }, 'comic-sans');
  return { page: syncComicLayerStack(next), args: { pageId: draft.id, ids } };
}

type Box = { x: number; y: number; width: number; height: number };
const separate = (a: Box, b: Box) => Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || Math.abs(a.y - b.y) >= (a.height + b.height) / 2;

describe('智能气泡排版', () => {
  it('避让人脸、固定气泡与其他对白，尾尖沿说话者方向但不进入脸部', () => {
    const { page, args } = fixture('我在这里！', '你听见了吗？', '不移动');
    const ids = args.ids.slice(0, 2);
    page.bubbles[2].x = 0.19;
    page.bubbles[2].y = 0.4;
    const face = { x: 0.4, y: 0.26, width: 0.2, height: 0.28 };
    const speaker = { id: ids[0], x: 0.5, y: 0.47 };
    const input = { ...args, ids, avoid: [face], speakers: [speaker] };
    const plan = planComicBubbles(page, input);
    expect(planComicBubbles(page, input)).toEqual(plan);
    expect(plan.avoidCount).toBe(1);
    const { next } = applyComicLayout(page, plan, 'unused');
    const [a, b, fixed] = next.bubbles;
    expect(separate(a, b)).toBe(true);
    for (const bubble of [a, b]) {
      expect(separate(bubble, fixed)).toBe(true);
      expect(separate(bubble, { ...face, x: 0.5, y: 0.4 })).toBe(true);
      expect(bubble.fillColor).toBe('#ffeeaa');
    }
    expect(fixed).toEqual(page.bubbles[2]);
    expect(a.tailX < 0.4 || a.tailX > 0.6 || a.tailY < 0.26 || a.tailY > 0.54).toBe(true);
    expect((a.tailX - a.x) * (speaker.y - a.y)).toBeCloseTo((a.tailY - a.y) * (speaker.x - a.x));
    expect(Math.hypot(a.tailX - speaker.x, a.tailY - speaker.y)).toBeLessThan(Math.hypot(a.x - speaker.x, a.y - speaker.y));
    expect((b.tailX - b.x) / (b.tailY - b.y)).toBeCloseTo(0.08 / 0.12);
    expect(page.bubbles[0].x).toBe(0.5);
  });

  it.each(['horizontal', 'vertical'] as const)('适配 %s 中英文换行与标点，字号与导出一致', writingMode => {
    const { page, args } = fixture('Hello!\n这段话要换行……你还在听吗？');
    const b = page.bubbles[0];
    b.writingMode = writingMode;
    b.fontSize = 42;
    const measureText = vi.fn((line: string) => ({ width: line.length * 42 }));
    const { items: [item] } = planComicBubbles(page, args, { measureText } as unknown as CanvasRenderingContext2D);
    if (writingMode === 'horizontal') expect(measureText).toHaveBeenCalledWith('Hello!');
    const box = resolveBubbleTextBox(b, 0, 0, item.width * page.width / 2, item.height * page.height / 2);
    expect(computeAutoFitFontSize(b.text, item.fontSize, box.width, box.height, writingMode)).toBe(item.fontSize);
    expect(item.fontSize).toBe(42);
  });

  it('双人对话避脸时保持书写方向，不把竖排压成单字短列', () => {
    const { page, args } = fixture('明天还来吗？', '当然！\n老地方见。');
    page.width = 960;
    Object.assign(page.bubbles[0], { x: 0.28, y: 0.42, shape: 'oval', writingMode: 'horizontal', fontSize: 35 });
    Object.assign(page.bubbles[1], { x: 0.73, y: 0.58, shape: 'rounded', fontSize: 34 });
    const { next } = applyComicLayout(page, planComicBubbles(page, {
      ...args,
      avoid: [{ x: 0.105, y: 0.245, width: 0.35, height: 0.35 }, { x: 0.55, y: 0.38, width: 0.35, height: 0.35 }],
      speakers: [{ id: args.ids[0], x: 0.28, y: 0.52 }, { id: args.ids[1], x: 0.73, y: 0.64 }],
    }), 'unused');
    const [horizontal, vertical] = next.bubbles;
    const ratio = (b: Box) => b.width * page.width / (b.height * page.height);
    expect(horizontal.x).toBeLessThan(vertical.x);
    expect(resolveBubbleTextBox(horizontal, 0, 0, horizontal.width * page.width / 2, horizontal.height * page.height / 2).width)
      .toBeGreaterThanOrEqual(horizontal.text.length * horizontal.fontSize);
    expect(ratio(horizontal)).toBeGreaterThan(1);
    expect(ratio(horizontal)).toBeLessThan(3);
    expect(ratio(vertical)).toBeLessThan(1);
    const box = resolveBubbleTextBox(vertical, 0, 0, vertical.width * page.width / 2, vertical.height * page.height / 2);
    expect(box.height).toBeGreaterThanOrEqual(5 * vertical.fontSize * 1.05);
  });

  it('AI 整页保留斜切分格，长台词缩小字号，旁白不长出尾巴', () => {
    const { page, args } = fixture('下雨的时候，记得回来。');
    const b = page.bubbles[0];
    Object.assign(b, { x: 0.35, y: 0.3, fontSize: 110, shape: 'caption', hasTail: false });
    const points = [{ x: 0, y: 0 }, { x: 0.65, y: 0 }, { x: 0.35, y: 0.55 }, { x: 0, y: 0.55 }];
    page.creationMode = 'ai-page';
    page.aiPage.guidePanels = [{ ...page.aiPage.guidePanels[0], points }];
    const { items: [item] } = planComicBubbles(page, args);
    expect(item.fontSize).toBeLessThan(b.fontSize);
    expect(item.fontSize).toBeGreaterThanOrEqual(12);
    expect(item.tailX).toBeUndefined();
    for (const x of [item.x - item.width / 2, item.x + item.width / 2]) {
      for (const y of [item.y - item.height / 2, item.y + item.height / 2]) expect(pointInPolygon({ x, y }, points)).toBe(true);
    }
  });

  it('手动分格内按图片素材比例缩放，不重绘底图或生成尾巴', () => {
    const { page, args } = fixture('好');
    page.panels = createInitialComicDraft('two-horizontal').panels;
    Object.assign(page.bubbles[0], { customImageUrl: '/asset', width: 0.3, height: 0.15, y: 0.46 });
    const { next } = applyComicLayout(page, planComicBubbles(page, args), 'unused');
    const b = next.bubbles[0];
    expect(b.customImageUrl).toBe('/asset');
    expect(b.width / b.height).toBeCloseTo(2);
    expect(b.y + b.height / 2).toBeLessThan(0.5);
    expect(b.fontSize).toBe(22);
  });

  it('隐藏图层、空文本与零尺寸障碍物不把气泡挤出画格', () => {
    const { page, args } = fixture('目标');
    const added = applyComicLayout(page, {
      pageId: page.id,
      items: [
        { kind: 'bubble', x: 0.5, y: 0.4, text: '隐藏遮挡', width: 0.9, height: 0.9 },
        { kind: 'bubble', x: 0.5, y: 0.4, text: '', width: 0.9, height: 0.9 },
        { kind: 'bubble', x: 0.5, y: 0.4, text: '零尺寸', width: 0.5, height: 0.5 },
        { kind: 'text', x: 0.5, y: 0.4, text: '隐藏文字', fontSize: 400 },
      ],
    }, 'font');
    const draft = syncComicLayerStack(added.next);
    const [hiddenBubbleId, , zeroSizeBubbleId, hiddenTextId] = added.ids;
    draft.layerStack!.find(node => node.kind === 'bubble' && node.refId === hiddenBubbleId)!.visible = false;
    draft.layerStack!.find(node => node.kind === 'text' && node.refId === hiddenTextId)!.visible = false;
    Object.assign(draft.bubbles.find(bubble => bubble.id === zeroSizeBubbleId)!, { width: 0, height: 0 });
    const plan = planComicBubbles(draft, args);
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0].id).toBe(args.ids[0]);
    expect(Number.isFinite(plan.items[0].x) && Number.isFinite(plan.items[0].y)).toBe(true);
  });

  it('非法字号回退默认值，排版结果保持有限数值', () => {
    const { page, args } = fixture('你好');
    const bubble = page.bubbles[0];
    for (const bad of [NaN, Infinity, -5, 0]) {
      bubble.fontSize = bad;
      const plan = planComicBubbles(page, args);
      expect(Number.isFinite(plan.items[0].fontSize)).toBe(true);
      expect(plan.items[0].fontSize).toBeGreaterThanOrEqual(12);
      const { next } = applyComicLayout(page, plan, 'unused');
      expect(Number.isFinite(next.bubbles[0].fontSize)).toBe(true);
    }
  });

  it('中止信号会停止排版且不修改草稿', () => {
    const { page, args } = fixture('你好');
    const initial = structuredClone(page.bubbles);
    const controller = new AbortController();
    controller.abort();
    expect(() => planComicBubbles(page, args, undefined, controller.signal)).toThrow();
    expect(page.bubbles).toEqual(initial);
  });

  it('拒绝错误页、无效区域、锁定气泡、透明嵌字及无空间的批次，不改草稿', () => {
    const { page, args } = fixture('第一句', '第二句');
    const initial = structuredClone(page.bubbles);
    expect(() => planComicBubbles(page, { ...args, pageId: 'old' })).toThrow('当前页');
    expect(() => planComicBubbles(page, { ...args, ids: ['missing'] })).toThrow('找不到');
    expect(() => planComicBubbles(page, { ...args, avoid: [{ x: 0.9, y: 0, width: 0.3, height: 0.4 }] })).toThrow('避让框');
    expect(() => planComicBubbles(page, { ...args, speakers: [{ id: 'other', x: 0.1, y: 0.2 }] })).toThrow('说话者');
    expect(() => planComicBubbles(page, { ...args, avoid: [{ x: 0, y: 0, width: 1, height: 1 }] })).toThrow('空间');
    const layer = page.layerStack!.find(n => n.refId === args.ids[1])!;
    layer.locked = true;
    expect(() => planComicBubbles(page, args)).toThrow('锁定');
    expect(page.bubbles).toEqual(initial);
    layer.locked = false;
    Object.assign(page.bubbles[1], { fillColor: 'transparent', strokeWidth: 0 });
    expect(() => planComicBubbles(page, args)).toThrow('透明嵌字');
  });
});

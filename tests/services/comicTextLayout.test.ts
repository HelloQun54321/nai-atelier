import { describe, expect, it } from 'vitest';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import { normalizeComicDraft } from '../../services/comic/comicStorage';
import { resolveComicBubbleTextLayout, resolveComicTextLayout } from '../../services/comic/comicTextLayout';
import type { ComicTextItem } from '../../services/comic/comicTypes';

const text: ComicTextItem = {
  id: 'caption', text: '甲乙丙丁戊己', writingMode: 'horizontal', x: 0.5, y: 0.5,
  color: '#111', strokeColor: '#fff', fontSize: 20, bold: false, rotation: 0,
};
const fitBox = { cx: 0.5, cy: 0.5, width: 0.22, height: 0.3 };
const layout = (patch: Partial<ComicTextItem>) => resolveComicTextLayout({ ...text, fitBox, ...patch }, 300, 200);

describe('独立文字安全区', () => {
  it('自由文字保留原字号、手动空行与整行，不套用安全区', () => {
    const result = layout({ fitBox: undefined, text: '第一行\r\n\r\n' + '字'.repeat(30) });
    expect(result).toMatchObject({ fontSize: 20, overflow: false, lines: ['第一行', '', '字'.repeat(30)] });
    expect(layout({ text: '  \n ' })).toMatchObject({ lines: [], overflow: false });
    expect(layout({ text: '台词' }).lines).toEqual(['台词']);
  });

  it('居中时按安全宽度折行，超长时缩小字号且不改原文', () => {
    expect(layout({})).toMatchObject({ lines: ['甲乙丙', '丁戊己'], fontSize: 20, overflow: false });
    const result = layout({ text: text.text.repeat(2) });
    expect(result.lines.join('')).toBe(text.text.repeat(2));
    expect(result.fontSize).toBeLessThan(20);
    expect(result.width).toBeLessThanOrEqual(66);
    expect(result.height).toBeLessThanOrEqual(60);
    expect(result.overflow).toBe(false);
  });

  it('横排把问号留在句末，开引号移到下一行，手动换行仍优先', () => {
    const high = { ...fitBox, height: 0.6 };
    expect(layout({ fitBox: high, text: '谁偷走了月亮？' }).lines).toEqual(['谁偷走', '了月', '亮？']);
    expect(layout({ fitBox: high, text: '小猫「喵」\n？' }).lines).toEqual(['小猫', '「喵」', '？']);
  });

  it('短句微调字号可免孤字时保留作者分行，独立单字不擅自合并', () => {
    const patch = { fitBox: { ...fitBox, width: 0.5, height: 0.92 }, fontSize: 42 };
    for (const line of ['谁偷走了\n月亮？', '谁偷走了月亮？']) {
      const result = layout({ ...patch, text: line });
      expect(result.lines).toEqual(['谁偷走了', '月亮？']);
      expect(result.fontSize).toBeGreaterThanOrEqual(35);
      expect(result.overflow).toBe(false);
    }
    expect(layout({ ...patch, text: '喵\n喵' })).toMatchObject({ lines: ['喵', '喵'], fontSize: 42 });
  });

  it('竖排连续标点跟随前字，窄泡能继续缩小且不丢字', () => {
    const patch = { ...fitBox, width: 0.5, height: 0.34 };
    const first = layout({ fitBox: patch, writingMode: 'vertical', text: '今天好？！' });
    expect(first.lines).toEqual(['今天', '好？！']);
    const narrow = layout({ fitBox: { ...patch, height: 0.24 }, writingMode: 'vertical', text: '𠮷？！' });
    expect(narrow.lines).toEqual(['𠮷？！']);
    expect(narrow.fontSize).toBeLessThan(20);
    expect(narrow.height).toBeLessThanOrEqual(48);
  });

  it('竖排按高度分列，保留换列和非 BMP 文字，旋转 90° 后交换可用尺寸', () => {
    const tall = { ...fitBox, width: 0.2, height: 0.5 };
    const result = layout({ fitBox: tall, writingMode: 'vertical', text: '甲乙𠮷丁\n戊己' });
    expect(result).toMatchObject({ fontSize: 20, lines: ['甲乙𠮷丁', '戊己'], overflow: false });
    expect(layout({ fitBox: tall, rotation: 90 })).toMatchObject({ fontSize: 20, lines: ['甲乙丙丁', '戊己'], overflow: false });
  });

  it('移动后按最近边重新排字，超出原泡或最小字号仍放不下时报告溢出', () => {
    expect(layout({ x: 0.54 }).width).toBeLessThanOrEqual(42);
    expect(layout({ x: 0.8 })).toMatchObject({ overflow: true, lines: ['甲乙丙', '丁戊己'] });
    const long = text.text.repeat(50);
    const result = layout({ text: long });
    expect(result.overflow).toBe(true);
    expect(result.width).toBeLessThanOrEqual(66);
    expect(result.height).toBeLessThanOrEqual(60);
    expect(result.lines.join('')).toBe(long);
  });

  it('草稿往返保留原区域、移动坐标与其他数据，忽略损坏区域', () => {
    const draft = createInitialComicDraft();
    draft.texts = [{ ...text, fitBox, x: 0.53, text: '' }, { ...text, id: 'old' }];
    expect(normalizeComicDraft(JSON.parse(JSON.stringify(draft))).texts).toEqual(draft.texts);
    for (const bad of [null, {}, { ...fitBox, width: -0.1 }, { ...fitBox, cx: Infinity }, { ...fitBox, cy: 0.99 }]) {
      expect(normalizeComicDraft({ ...draft, texts: [{ ...text, fitBox: bad }] }).texts).toEqual([text]);
    }
  });

  it('矢量气泡沿用原字号算法，空白与真实超长台词的提示状态不同', () => {
    const box = { width: 32, height: 32 };
    const bubble = { ...text, text: '', shape: 'rounded' as const, width: 0.2, height: 0.2, hasTail: false,
      tailX: 0.5, tailY: 0.6, fillColor: '#fff', textColor: '#111', strokeWidth: 2 };
    expect(resolveComicBubbleTextLayout(bubble, box)).toMatchObject({ fontSize: 20, lines: [], overflow: false });
    const speech = resolveComicBubbleTextLayout({ ...bubble, text: '谁偷走了月亮？' }, { width: 68, height: 144 });
    expect(speech.lines.join('')).toBe('谁偷走了月亮？');
    expect(speech.lines).not.toContain('？');
    expect(resolveComicBubbleTextLayout({ ...bubble, text: text.text.repeat(8) }, box).overflow).toBe(true);
  });
});

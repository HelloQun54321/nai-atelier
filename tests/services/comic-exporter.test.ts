import { describe, expect, it } from 'vitest';
import { drawWrappedText } from '../../services/comic/comicExporter';

interface DrawRecord {
  text: string;
  x: number;
  y: number;
  rotated: number;
  baseline: string;
}

const createMockContext = () => {
  const stack: Array<{ tx: number; ty: number; rot: number; baseline: string }> = [];
  let tx = 0;
  let ty = 0;
  let rot = 0;
  let baseline = 'alphabetic';
  const records: DrawRecord[] = [];
  let strokeCalls = 0;

  const ctx = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    textAlign: 'start',
    get textBaseline() { return baseline; },
    set textBaseline(value: string) { baseline = value; },
    save() { stack.push({ tx, ty, rot, baseline }); },
    restore() {
      const prev = stack.pop();
      if (!prev) throw new Error('restore without matching save');
      tx = prev.tx;
      ty = prev.ty;
      rot = prev.rot;
      baseline = prev.baseline;
    },
    translate(x: number, y: number) { tx += x; ty += y; },
    rotate(rad: number) { rot += rad; },
    measureText(text: string) {
      return {
        width: Array.from(text).length * 20,
        actualBoundingBoxAscent: 16,
        actualBoundingBoxDescent: 4,
      };
    },
    fillText(text: string, x: number, y: number) {
      records.push({ text, x: tx + x, y: ty + y, rotated: rot, baseline });
    },
    strokeText() {
      strokeCalls += 1;
    },
  } as unknown as CanvasRenderingContext2D;

  return { ctx, records, getStackDepth: () => stack.length, getStrokeCalls: () => strokeCalls };
};

describe('comicExporter drawWrappedText 排版与对齐', () => {
  it('单列竖排精确居中在 cx，不再向右偏移', () => {
    const { ctx, records, getStackDepth } = createMockContext();
    drawWrappedText(ctx, '你好世界', 150, 200, 120, 400, 24, 'vertical', '#111827');
    expect(records.map(r => r.text)).toEqual(['你', '好', '世', '界']);
    for (const r of records) {
      expect(r.x).toBe(150);
      expect(r.rotated).toBe(0);
    }
    expect(getStackDepth()).toBe(0);
  });

  it('多列竖排自右向左对称居中于 cx', () => {
    const { ctx, records, getStackDepth } = createMockContext();
    drawWrappedText(ctx, '第一列\n第二列', 200, 300, 200, 400, 20, 'vertical', '#111827');
    const colGap = 20 * 1.22;
    const col1 = records.filter(r => ['第', '一', '列'].includes(r.text)).slice(0, 3);
    const col2 = records.slice(3);
    expect(col1[0].x).toBeCloseTo(200 + colGap / 2, 5);
    expect(col2[0].x).toBeCloseTo(200 - colGap / 2, 5);
    expect((col1[0].x + col2[0].x) / 2).toBeCloseTo(200, 5);
    expect(getStackDepth()).toBe(0);
  });

  it('竖排括号/破折号/省略号/拉丁字符顺时针旋转 90 度，顿号句号右上偏置', () => {
    const { ctx, records, getStackDepth } = createMockContext();
    drawWrappedText(ctx, '「A—。、」', 100, 200, 200, 600, 20, 'vertical', '#000', '#fff', true);
    const rotated = records.filter(r => ['「', 'A', '—', '」'].includes(r.text));
    expect(rotated).toHaveLength(4);
    for (const item of rotated) {
      expect(item.x).toBeCloseTo(100, 5);
      expect(item.rotated).toBeCloseTo(Math.PI / 2, 5);
    }
    const punct = records.filter(r => ['。', '、'].includes(r.text));
    expect(punct).toHaveLength(2);
    for (const item of punct) {
      expect(item.x).toBeCloseTo(100 + 20 * 0.28, 5);
      expect(item.rotated).toBe(0);
    }
    expect(getStackDepth()).toBe(0);
  });

  it('横排单行与多行居中于 cx/cy，save/restore 平衡', () => {
    const { ctx, records, getStackDepth, getStrokeCalls } = createMockContext();
    drawWrappedText(ctx, '第一行\n第二行', 300, 400, 200, 300, 20, 'horizontal', '#111', '#fff', false);
    expect(records).toHaveLength(2);
    expect(records[0].x).toBe(300);
    expect(records[1].x).toBe(300);
    expect((records[0].y + records[1].y) / 2).toBeCloseTo(400, 5);
    expect(getStrokeCalls()).toBe(2);
    expect(getStackDepth()).toBe(0);
  });
});

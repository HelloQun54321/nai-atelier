import { computeAutoFitFontSize, resolveComicFont, resolveComicTextWeight } from './comicArtwork';
import type { ComicBubbleItem, ComicTextItem } from './comicTypes';

export interface ComicTextLayout {
  fontSize: number;
  /** 未旋转的实际占用尺寸，单位为页面像素。 */
  width: number;
  height: number;
  /** 横排从上到下，竖排从右到左。 */
  lines: string[];
  overflow: boolean;
}

export const COMIC_TEXT_LINE_STEP = 1.22;
export const COMIC_VERTICAL_CHAR_STEP = 1.05;
const MIN_FONT_SIZE = 10;

// 竖排下需顺时针旋转 90° 的字符（括号、破折号、省略号、连接号与拉丁字母数字）
const VERTICAL_ROTATED_CHAR_RE = /^[「」『』（）()［］[\]【】《》〈〉〔〕｛｝{}—―─…⋯～~–=＝_<>A-Za-z0-9-]$/;
// 日/中文竖排位于字格右上角的顿号与句逗号
const VERTICAL_TOP_RIGHT_PUNCT_RE = /^[、。，．]$/;

/** 竖排按等距字格定位，避免 SVG 自动压缩拉丁字母后与成稿错位。 */
export function comicVerticalGlyphs(columns: string[], fontSize: number) {
  return columns.flatMap((column, index) => {
    const x = ((columns.length - 1) / 2 - index) * fontSize * COMIC_TEXT_LINE_STEP;
    return Array.from(column).map((ch, row, chars) => {
      const y = (row - (chars.length - 1) / 2) * fontSize * COMIC_VERTICAL_CHAR_STEP;
      const shift = VERTICAL_TOP_RIGHT_PUNCT_RE.test(ch) ? fontSize * 0.28 : 0;
      return { ch, x: x + shift, y: y - shift, rotate: VERTICAL_ROTATED_CHAR_RE.test(ch), punct: Boolean(shift) };
    });
  });
}

/** 极小字号的描边随字形一起缩小，避免边线吞没正文。 */
export const comicTextStrokeWidth = (fontSize: number) =>
  fontSize < MIN_FONT_SIZE ? fontSize * 0.2 : Math.max(2, fontSize * 0.14);

// 将开引号和后一个字、句末标点和前一个字一起排。连续特效符号仍可分行。
const NO_LINE_END = /^[“‘「『（【《〈〔［(]$/;
const NO_LINE_START = /^[，。！？、；：…⋯”’」』）】》〉〕］,.!?:;)]$/;

function lineUnits(paragraph: string, widthOf: (ch: string) => number) {
  const units: { text: string; width: number }[] = [];
  let previous = '';
  for (const ch of paragraph) {
    const last = units[units.length - 1];
    if (last && last.text.length < 5 && (NO_LINE_END.test(previous) || NO_LINE_START.test(ch))) {
      last.text += ch;
      last.width += widthOf(ch);
    } else {
      units.push({ text: ch, width: widthOf(ch) });
    }
    previous = ch;
  }
  return units;
}

type Typesetting = Pick<ComicTextItem, 'text' | 'writingMode' | 'fontFamily' | 'fontSize' | 'bold' | 'strokeColor' | 'rotation'>;

export function resolveComicBubbleTextLayout(bubble: ComicBubbleItem, box: { width: number; height: number }) {
  // 保留气泡原有的内边距与字号上限。文字与泡一起旋转，在泡内按未旋转的尺寸排版。
  const fontSize = computeAutoFitFontSize(bubble.text, bubble.fontSize, box.width, box.height, bubble.writingMode);
  return fitComicLines({
    text: bubble.text, writingMode: bubble.writingMode, fontFamily: bubble.fontFamily || 'comic-sans',
    fontSize, bold: false, strokeColor: '', rotation: 0,
  }, box.width, box.height);
}

export function isComicTextFitBox(box: unknown): box is NonNullable<ComicTextItem['fitBox']> {
  if (!box || typeof box !== 'object' || Array.isArray(box)) return false;
  const { cx, cy, width, height } = box as NonNullable<ComicTextItem['fitBox']>;
  // 探测结果的中心与宽高分别保留四位小数，边缘允许相应的舍入误差。
  return [cx, cy, width, height].every(n => Number.isFinite(n) && n >= 0 && n <= 1)
    && width > 0 && height > 0
    && Math.abs(cx - 0.5) + width / 2 <= 0.5001 && Math.abs(cy - 0.5) + height / 2 <= 0.5001;
}

let measurement: CanvasRenderingContext2D | null | undefined;
function characterWidths(item: Typesetting) {
  if (item.writingMode === 'vertical') return () => COMIC_VERTICAL_CHAR_STEP;
  // 按实际字体测一次字宽，试排不同字号时复用。无画布的环境保留漫画原有估算。
  if (typeof CanvasRenderingContext2D !== 'undefined' && typeof document !== 'undefined' && measurement === undefined) {
    measurement = document.createElement('canvas').getContext('2d');
  }
  const ctx = measurement;
  if (ctx) {
    const font = resolveComicFont(item.fontFamily || 'impact');
    ctx.font = `${resolveComicTextWeight(font, item.bold)} 100px ${font.cssFamily}`;
  }
  const widths = new Map<string, number>();
  return (ch: string) => {
    const cached = widths.get(ch);
    if (cached !== undefined) return cached;
    const width = ctx ? ctx.measureText(ch).width / 100 : ch.charCodeAt(0) < 128 ? 0.56 : 1.02;
    widths.set(ch, width);
    return width;
  };
}

/** 安全区固定在原泡上，移动文字后按距离最近的边重新折行。自由文字只认手动换行。 */
export function resolveComicTextLayout(item: ComicTextItem, pageWidth: number, pageHeight: number): ComicTextLayout {
  const box = isComicTextFitBox(item.fitBox) ? item.fitBox : undefined;
  const freeW = box ? (box.width - 2 * Math.abs(item.x - box.cx)) * pageWidth : Infinity;
  const freeH = box ? (box.height - 2 * Math.abs(item.y - box.cy)) * pageHeight : Infinity;
  // 拖出原泡后仍显示完整台词和警告，不能因可用宽度变为零而挤成单字长列。
  const outside = freeW <= 0 || freeH <= 0;
  const availableW = box && outside ? box.width * pageWidth : freeW;
  const availableH = box && outside ? box.height * pageHeight : freeH;
  const result = fitComicLines(item, availableW, availableH);
  return outside && result.lines.length ? { ...result, overflow: true } : result;
}

function fitComicLines(item: Typesetting, availableW: number, availableH: number): ComicTextLayout {
  const requested = Number.isFinite(item.fontSize) && item.fontSize > 0 ? item.fontSize : 22;
  if (typeof item.text !== 'string' || !item.text.trim()) return { fontSize: requested, width: 0, height: 0, lines: [], overflow: false };
  const vertical = item.writingMode === 'vertical';
  const widthOf = characterWidths(item);
  const paragraphs = item.text.split(/\r\n?|\n/).map(line => lineUnits(line, widthOf));
  const rad = (item.rotation || 0) * Math.PI / 180;
  const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
  const span = (sin > cos) !== vertical ? availableH : availableW;
  const cross = (sin > cos) !== vertical ? availableW : availableH;
  // 在旋转后的包围盒中等比内接，90° 时宽高正好对调。
  const usableSpan = Number.isFinite(span) ? span / (Math.max(cos, sin) + Math.min(cos, sin) * Math.max(cross / span, span / cross)) : Infinity;

  function compose(fontSize: number): ComicTextLayout {
    const stroke = item.strokeColor ? comicTextStrokeWidth(fontSize) : 0;
    const step = fontSize * COMIC_TEXT_LINE_STEP;
    const lines: string[] = [];
    let longest = 0;
    const limit = Math.max(0, usableSpan - stroke);
    for (const paragraph of paragraphs) {
      let line = '', length = 0;
      for (const unit of paragraph) {
        const advance = unit.width * fontSize;
        if (line && length + advance > limit + 1e-6) {
          lines.push(line);
          line = '';
          length = 0;
        }
        line += unit.text;
        length += advance;
        longest = Math.max(longest, length);
      }
      lines.push(line);
    }
    const width = (vertical ? lines.length * step : longest) + stroke;
    const height = (vertical ? longest : lines.length * step) + stroke;
    const overflow = width * cos + height * sin > availableW + 1e-6
      || width * sin + height * cos > availableH + 1e-6;
    return { fontSize, width, height, lines, overflow };
  }

  let result = compose(requested);
  if (!result.overflow) {
    // 短句若只剩一个汉字另起一行，尝试略缩字号收回孤字。保留手动换行和长文的可读性。
    if (result.lines.length > paragraphs.length && result.lines.length <= 4
      && result.lines.some(line => /^\p{Script=Han}[，。！？、；：…」』”’）】]*$/u.test(line))) {
      const floor = Math.max(MIN_FONT_SIZE, Math.ceil(requested * 0.82), requested - 8);
      for (let size = Math.ceil(requested) - 1; size >= floor; size--) {
        const shorter = compose(size);
        if (!shorter.overflow && shorter.lines.length < result.lines.length) return shorter;
      }
    }
    return result;
  }
  // 先找可读的最大整数字号。连 10px 都放不下时仍保留全文，警告由编辑层单独显示。
  const minimum = Math.min(MIN_FONT_SIZE, requested);
  result = compose(minimum);
  const unreadable = result.overflow;
  const factor = unreadable ? 10 : 1;
  let low = unreadable ? 1 : minimum;
  let high = Math.ceil(unreadable ? minimum * factor : Math.min(requested, Math.max(availableW, availableH) + 1));
  if (unreadable) result = compose(low / factor);
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    const trial = compose(mid / factor);
    if (trial.overflow) high = mid;
    else {
      result = trial;
      low = mid;
    }
  }
  return { ...result, overflow: unreadable };
}

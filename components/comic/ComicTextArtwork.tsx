import React from 'react';
import { resolveComicFont, resolveComicTextWeight } from '../../services/comic/comicArtwork';
import { COMIC_TEXT_LINE_STEP, comicTextStrokeWidth, comicVerticalGlyphs, type ComicTextLayout } from '../../services/comic/comicTextLayout';
import type { ComicBubbleItem, ComicTextItem } from '../../services/comic/comicTypes';

/** 画布和缩略图共用排好版的行列。中心偏移、旋转和交互由外层负责。 */
export function ComicTextArtwork({ item, layout }: { item: ComicTextItem | ComicBubbleItem; layout: ComicTextLayout }) {
  const { lines, fontSize } = layout;
  if (!lines.length) return null;
  const bubble = 'shape' in item;
  const fontMeta = resolveComicFont(bubble ? item.fontFamily : item.fontFamily || 'impact');
  const stroke = bubble ? undefined : item.strokeColor || undefined;
  const lineStep = fontSize * COMIC_TEXT_LINE_STEP;
  const vertical = item.writingMode === 'vertical';
  return (
    <g
      textAnchor="middle"
      fontFamily={fontMeta.cssFamily}
      fontSize={fontSize}
      fontWeight={resolveComicTextWeight(fontMeta, !bubble && item.bold)}
      fill={bubble ? item.textColor : item.color}
      stroke={stroke}
      strokeWidth={stroke ? comicTextStrokeWidth(fontSize) : 0}
      strokeLinejoin="round"
      paintOrder="stroke"
      style={{ whiteSpace: 'pre' }}
    >
      {vertical ? comicVerticalGlyphs(lines, fontSize).map(({ ch, x, y, rotate }, idx) => (
        <text key={idx} x={x} y={y} dominantBaseline="central" transform={rotate ? `rotate(90 ${x} ${y})` : undefined}>{ch}</text>
      )) : lines.map((line, idx) => (
        <text key={idx} x={0} y={(idx - (lines.length - 1) / 2) * lineStep} dominantBaseline="central">
          {line}
        </text>
      ))}
    </g>
  );
}

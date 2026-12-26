import type { ComicBubbleCleanCanvasResult } from './comicBubbleCleaner';
import { hitTestPanel } from './comicGeometry';
import { mapPanelLocalAnchorToPage } from './comicPageEngine';
import type { ComicPageDraft, ComicPoint } from './comicTypes';

/** 点洗、框洗和空泡嵌字共用。只有实际命中的最上层画格可以提供台词。 */
export const matchComicDialogue = (
  page: ComicPageDraft,
  placement: NonNullable<ComicBubbleCleanCanvasResult['textPlacement']>,
): { text: string; candidates: string[] } => {
  const empty = { text: '', candidates: [] };
  if (page.dialogueMode !== 'ai-bubble') return empty;

  // 与画布绘制顺序一致，相同层级时后画的格在上。
  const panels = [...page.panels].sort((a, b) => a.zIndex - b.zIndex).reverse();
  const panelAt = (point: ComicPoint) =>
    panels.find(panel => hitTestPanel(point, panel, page.width, page.height));
  const panel = panelAt({ x: placement.cx, y: placement.cy });
  if (!panel) return empty;

  const matches = [];
  for (const anchor of panel.anchors) {
    if (!anchor.enabled || anchor.kind !== 'bubble' ||
      !Number.isFinite(anchor.x) || anchor.x < 0 || anchor.x > 1 ||
      !Number.isFinite(anchor.y) || anchor.y < 0 || anchor.y > 1) continue;
    const point = mapPanelLocalAnchorToPage(panel, anchor, page.width, page.height);
    if (panelAt(point) !== panel) continue;
    const dx = Math.abs(point.x - placement.cx);
    const dy = Math.abs(point.y - placement.cy);
    const text = typeof anchor.bubbleText === 'string' ? anchor.bubbleText : '';
    matches.push({
      text: !text.trim() || text.trim() === '输入台词…' ? '' : text,
      inside: dx <= placement.width / 2 && dy <= placement.height / 2,
      distance: Math.hypot(dx * page.width, dy * page.height),
    });
  }

  // 选框内有定位点时以它为准（包括用户刻意留空的气泡）。生成位置有偏移时，
  // 同格内的距离只决定候选顺序，避免凭最近距离把另一句台词写进去。
  const inside = matches.filter(match => match.inside);
  const choices = inside.length ? inside : matches;
  choices.sort((a, b) => a.distance - b.distance);
  const texts = new Set(choices.map(match => match.text));
  if (texts.size === 1) return { text: choices[0].text, candidates: [] };
  texts.delete('');
  return { text: '', candidates: [...texts] };
};

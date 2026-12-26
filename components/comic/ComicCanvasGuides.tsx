import type { ComicActionPreview } from '../../services/comic/comicTypes';
import React, { useId } from 'react';
import { isFullPageBleedEdge } from '../../services/comic/comicBleed.mjs';
import { panelEdges } from '../../services/comic/comicBreakoutRenderer';
import { getPanelWorldPoints } from '../../services/comic/comicGeometry';
import { carvePanelsForActivePolygon } from '../../services/comic/comicSnapping';
import type { ComicBreakoutLayer, ComicPanel, ComicPoint } from '../../services/comic/comicTypes';
import { COMIC_ACCENT_COLOR } from './ComicCanvasArtwork';

type Page = { pageW: number; pageH: number };
const polygon = (points: ComicPoint[], page: Page) =>
  points.map(p => `${p.x * page.pageW},${p.y * page.pageH}`).join(' ');

export function GenerationGuide({ panels, preview, compact, ...page }: Page & {
  compact?: boolean;
  panels: ComicPanel[];
  preview: ComicActionPreview;
}) {
  const maskId = useId();
  if (preview !== 'page' && 'breakoutId' in preview) return null;
  const color = preview !== 'page' && preview.danger ? '#e11d48' : COMIC_ACCENT_COLOR;
  const tint = { fill: color, fillOpacity: compact ? 0.25 : 0.09, stroke: color, strokeWidth: compact ? 3 : 2, vectorEffect: 'non-scaling-stroke' };
  const { pageW, pageH } = page;
  if (preview === 'page') return <rect width={pageW} height={pageH} {...tint} />;
  const target = panels.find(panel => panel.id === preview.panelId);
  if (!target) return null;
  if (preview.danger) return <polygon points={polygon(getPanelWorldPoints(target, pageW, pageH), page)} {...tint} />;
  // 与单格重绘的保护范围一致。主格避开其余格，叠框仅避开更高的叠框。
  const protectedPanels = target.inset
    ? panels.slice(panels.indexOf(target) + 1).filter(panel => panel.inset)
    : panels.filter(panel => panel !== target);
  const shape = (panel: ComicPanel) => polygon(getPanelWorldPoints(panel, pageW, pageH), page);
  return (
    <g>
      <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={pageW} height={pageH}>
        <rect width={pageW} height={pageH} fill="white" />
        {protectedPanels.map(panel => <polygon key={panel.id} points={shape(panel)} fill="black" />)}
      </mask>
      <polygon points={shape(target)} mask={`url(#${maskId})`} {...tint} />
    </g>
  );
}

export function BreakoutGuide({ layer, panel, zoom, ...page }: Page & {
  panel: ComicPanel;
  layer: ComicBreakoutLayer;
  zoom: number;
}) {
  const { points, edges } = panelEdges(panel, layer, page.pageW, page.pageH);
  return (
    <g pointerEvents="none" fill="none" stroke="#f59e0b">
      <polygon points={polygon(points, page)} strokeWidth={1.5} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
      {edges.map(({ ax, ay, dx, dy, nx, ny, open }, i) => open && (
        <g key={i}>
          <line x1={ax} y1={ay} x2={ax + dx} y2={ay + dy} strokeWidth={3} vectorEffect="non-scaling-stroke" />
          <g transform={`translate(${ax + dx / 2} ${ay + dy / 2}) rotate(${Math.atan2(-nx, ny) * 180 / Math.PI}) scale(${1 / zoom})`}>
            <circle r={9} fill="#f59e0b" stroke="white" />
            <path d="M-4 0L0 -4L4 0M0 -4V5" stroke="white" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </g>
      ))}
    </g>
  );
}

export function BleedGuide({ panel, ...page }: Page & { panel: ComicPanel }) {
  const points = getPanelWorldPoints(panel, page.pageW, page.pageH);
  return (
    <g stroke={COMIC_ACCENT_COLOR} strokeWidth={4} strokeLinecap="round">
      {points.map((a, index) => {
        const b = points[(index + 1) % points.length];
        if (!isFullPageBleedEdge(a, b)) return null;
        return <line key={index} x1={a.x * page.pageW} y1={a.y * page.pageH}
          x2={b.x * page.pageW} y2={b.y * page.pageH} vectorEffect="non-scaling-stroke" />;
      })}
    </g>
  );
}

/** 使用与松手提交相同的裁切运算，仅将即将让出的部分着色。 */
export function AvoidanceGuide({ panels, active, ...page }: Page & {
  panels: ComicPanel[];
  active: Pick<ComicPanel, 'points' | 'rotation'> & { id?: string };
  gutterX: number;
  gutterY: number;
}) {
  const carved = carvePanelsForActivePolygon(
    panels.filter(p => p.id !== active.id && !p.locked && !p.inset),
    active.points,
    { ...page, activeRotation: active.rotation },
  );
  if (!carved.size) return null;
  return (
    <g pointerEvents="none" fill="#f59e0b" fillOpacity={0.24} stroke="#d97706" strokeWidth={1.5} strokeDasharray="4 3">
      {panels.map(panel => {
        const pieces = carved.get(panel.id);
        if (!pieces) return null;
        const original = getPanelWorldPoints(panel, page.pageW, page.pageH);
        const path = [original, ...pieces].map(points => `M${polygon(points, page)}Z`).join('');
        return <path key={panel.id} d={path} fillRule="evenodd" vectorEffect="non-scaling-stroke" />;
      })}
    </g>
  );
}

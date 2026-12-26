import React from 'react';
import { panelFramePath } from '../../services/comic/comicBleed.mjs';
import { getPanelBoundingBox } from '../../services/comic/comicGeometry';
import type { ComicLayoutTemplate } from '../../services/comic/comicLayoutTemplates';
import type { ComicPoint } from '../../services/comic/comicTypes';

export interface ComicTemplatePreviewPanel {
  points: ComicPoint[];
  borderWidth: number;
  rotation?: number;
  inset?: boolean;
  bleed?: boolean;
  borderless?: boolean;
}

const previewPanelCache = new Map<string, ComicTemplatePreviewPanel[]>();

/** 缓存内置模板在标准 2:3 竖页下的预览几何，避免每次打开模板弹窗重复计算。 */
export const getBuiltinTemplatePreviewPanels = (
  template: ComicLayoutTemplate,
): ComicTemplatePreviewPanel[] => {
  const cached = previewPanelCache.get(template.id);
  if (cached) return cached;
  const gx = 14 / 832;
  const gy = 14 / 1216;
  const panels = template.buildPanels(gx, gy).map(panel => ({
    points: panel.points,
    borderWidth: panel.borderWidth,
    rotation: panel.rotation,
    ...(panel.inset ? { inset: true } : {}),
    ...(panel.bleed ? { bleed: true } : {}),
    ...(panel.borderWidth === 0 ? { borderless: true } : {}),
  }));
  previewPanelCache.set(template.id, panels);
  return panels;
};

interface ComicTemplatePreviewProps {
  panels: ComicTemplatePreviewPanel[];
  className?: string;
}

const VIEW_W = 60;
const VIEW_H = 84;

/** 渲染分镜布局的微缩 SVG 纸张预览图（常规格、叠框、无框格区分展示）。 */
export const ComicTemplatePreview: React.FC<ComicTemplatePreviewProps> = ({
  panels,
  className = 'h-14 w-auto',
}) => {
  const ordered = [
    ...panels.filter(p => !p.inset),
    ...panels.filter(p => p.inset),
  ];

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      aria-hidden="true"
      className={`${className} shrink-0 drop-shadow-xs`}
    >
      <rect
        x={0.75}
        y={0.75}
        width={VIEW_W - 1.5}
        height={VIEW_H - 1.5}
        rx={3}
        className="fill-white stroke-gray-300 dark:fill-gray-900 dark:stroke-gray-600"
        strokeWidth={1.1}
      />
      {ordered.map((panel, idx) => {
        if (panel.points.length < 3) return null;
        const ptsAttr = panel.points
          .map(pt => `${(pt.x * VIEW_W).toFixed(1)},${(pt.y * VIEW_H).toFixed(1)}`)
          .join(' ');
        const isBorderless = panel.borderWidth === 0 || Boolean(panel.borderless);
        const outline = panelFramePath(panel.points, VIEW_W, VIEW_H, panel.rotation);
        const bounds = panel.rotation ? getPanelBoundingBox(panel.points, VIEW_W, VIEW_H) : undefined;
        return (
          <g key={idx} transform={bounds ? `rotate(${panel.rotation} ${bounds.cx} ${bounds.cy})` : undefined}>
            <polygon
              points={ptsAttr}
              className={panel.inset
                ? 'fill-white dark:fill-gray-800'
                : isBorderless ? 'fill-gray-100/85 dark:fill-gray-700/60' : 'fill-gray-100 dark:fill-gray-700/80'}
            />
            {outline && (
              <path
                d={outline}
                fill="none"
                className={isBorderless
                  ? 'stroke-gray-400'
                  : panel.inset ? 'stroke-gray-900 dark:stroke-white' : 'stroke-gray-800 dark:stroke-gray-200'}
                strokeWidth={isBorderless ? 1.1 : panel.inset ? 1.9 : 1.55}
                strokeDasharray={isBorderless ? '3 2' : undefined}
                strokeLinejoin="miter"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
};

export const toPreviewPanelsFromCustom = (
  panels: Array<ComicTemplatePreviewPanel>,
): ComicTemplatePreviewPanel[] =>
  panels.map(panel => ({
    points: panel.points,
    borderWidth: panel.borderWidth,
    rotation: panel.rotation,
    ...(panel.inset ? { inset: true } : {}),
    ...(panel.bleed ? { bleed: true } : {}),
    ...(panel.borderless || panel.borderWidth === 0 ? { borderless: true } : {}),
  }));

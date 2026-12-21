import React from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { t } from '../../services/i18n';

/** 底部极简缩放悬浮胶囊（与底部工具胶囊同高 44px 并排居中，点击百分比一键适应屏幕）。 */
export const ComicCanvasZoomBar: React.FC<{
  zoom: number;
  className?: string;
  onZoomChange: (nextZoom: number) => void;
  onZoomFit: () => void;
}> = ({
  zoom,
  className = '',
  onZoomChange,
  onZoomFit,
}) => (
  <div className={`appearance-panel inline-flex flex-none items-center gap-0.5 rounded-2xl border border-gray-200 bg-white/95 p-1 shadow-lg dark:border-gray-800 dark:bg-gray-900/95 ${className}`}>
    <button
      type="button"
      aria-label={t('缩小画布')}
      onClick={() => onZoomChange(Math.max(0.25, Number((zoom - 0.1).toFixed(2))))}
      className="flex h-9 w-9 items-center justify-center rounded-xl text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
    >
      <ZoomOut className="h-4 w-4" aria-hidden="true" />
    </button>
    <button
      type="button"
      aria-label={t('适应屏幕')}
      onClick={onZoomFit}
      title={t('点击适应屏幕（Ctrl+滚轮缩放，空格拖拽平移）')}
      className="h-9 min-w-12 rounded-xl px-2 text-center text-xs font-semibold tabular-nums text-gray-700 transition-colors hover:bg-gray-100 hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-gray-200 dark:hover:bg-gray-800 dark:hover:text-indigo-300"
    >
      {Math.round(zoom * 100)}%
    </button>
    <button
      type="button"
      aria-label={t('放大画布')}
      onClick={() => onZoomChange(Math.min(3, Number((zoom + 0.1).toFixed(2))))}
      className="flex h-9 w-9 items-center justify-center rounded-xl text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
    >
      <ZoomIn className="h-4 w-4" aria-hidden="true" />
    </button>
  </div>
);

import React from 'react';
import { Magnet, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { t } from '../../services/i18n';

/** 底部极简缩放与吸附悬浮胶囊（与底部工具条并排居中，也可独立挂载）。 */
export const ComicCanvasZoomBar: React.FC<{
  snapEnabled: boolean;
  zoom: number;
  className?: string;
  onToggleSnap: () => void;
  onZoomChange: (nextZoom: number) => void;
  onZoomFit: () => void;
}> = ({
  snapEnabled,
  zoom,
  className = '',
  onToggleSnap,
  onZoomChange,
  onZoomFit,
}) => (
  <div className={`appearance-panel flex h-9 flex-none items-center gap-0.5 rounded-2xl border border-gray-200 bg-white/95 p-1 shadow-lg dark:border-gray-700 dark:bg-gray-900/95 ${className}`}>
    <button
      type="button"
      aria-label={t('边缘与网格吸附')}
      aria-pressed={snapEnabled}
      title={t('边缘与网格吸附')}
      onClick={onToggleSnap}
      className={`flex h-7 w-7 items-center justify-center gap-1 whitespace-nowrap rounded-xl text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 @[46rem]:w-auto @[46rem]:px-2 ${snapEnabled ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'}`}
    >
      <Magnet className="h-3.5 w-3.5 flex-none" />
      <span className="hidden @[46rem]:inline">{t('吸附')}</span>
    </button>
    <span className="mx-0.5 h-4 w-px bg-gray-200 dark:bg-gray-700" aria-hidden="true" />
    <button
      type="button"
      aria-label={t('缩小画布')}
      onClick={() => onZoomChange(Math.max(0.25, Number((zoom - 0.1).toFixed(2))))}
      className="flex h-7 w-7 items-center justify-center rounded-xl text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
    >
      <ZoomOut className="h-3.5 w-3.5" />
    </button>
    <button
      type="button"
      aria-label={t('适配画布缩放')}
      onClick={onZoomFit}
      title={t('点击适应屏幕（也可用 Ctrl+滚轮缩放，抓手/空格平移）')}
      className="h-7 min-w-11 rounded-xl px-1.5 text-center text-xs font-semibold tabular-nums text-gray-700 transition-colors hover:bg-gray-100 hover:text-indigo-600 dark:text-gray-200 dark:hover:bg-gray-800"
    >
      {Math.round(zoom * 100)}%
    </button>
    <button
      type="button"
      aria-label={t('放大画布')}
      onClick={() => onZoomChange(Math.min(3, Number((zoom + 0.1).toFixed(2))))}
      className="flex h-7 w-7 items-center justify-center rounded-xl text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
    >
      <ZoomIn className="h-3.5 w-3.5" />
    </button>
    <button
      type="button"
      aria-label={t('适应屏幕')}
      title={t('适应屏幕')}
      onClick={onZoomFit}
      className="flex h-7 w-7 items-center justify-center rounded-xl text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
    >
      <Maximize2 className="h-3.5 w-3.5" />
    </button>
  </div>
);

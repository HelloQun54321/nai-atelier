import React from 'react';
import { t } from '../../services/i18n';
import type { ComicBubbleCandidate } from '../../services/comic/comicBubbleDetector';

interface ComicBubbleCandidatePanelProps {
  bubbleCandidates?: ComicBubbleCandidate[] | null;
  onToggleBubbleCandidate: (id: string) => void;
  onEditBubbleCandidateText: (id: string, text: string) => void;
  onBulkSelectBubbleCandidates: (mode: 'all' | 'with-text' | 'none') => void;
  onConfirmBubbleCandidates: () => void;
  onCancelBubbleCandidates: () => void;
}

/** 空白气泡候选校对面板（分镜成图精修与后期页共用）。 */
export const ComicBubbleCandidatePanel: React.FC<ComicBubbleCandidatePanelProps> = ({
  bubbleCandidates,
  onToggleBubbleCandidate,
  onEditBubbleCandidateText,
  onBulkSelectBubbleCandidates,
  onConfirmBubbleCandidates,
  onCancelBubbleCandidates,
}) => {
  if (!bubbleCandidates || bubbleCandidates.length === 0) return null;
  const selectedCount = bubbleCandidates.filter(c => c.selected).length;

  return (
    <div className="space-y-2 rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/20">
      <div className="flex items-center justify-between gap-2 text-meta">
        <span className="font-bold text-emerald-800 dark:text-emerald-200">
          {t('气泡候选校对')} ({selectedCount}/{bubbleCandidates.length})
        </span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => onBulkSelectBubbleCandidates('all')} className="rounded px-1.5 py-0.5 text-micro font-medium text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/40">{t('全选')}</button>
          <button type="button" onClick={() => onBulkSelectBubbleCandidates('with-text')} className="rounded px-1.5 py-0.5 text-micro font-medium text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/40">{t('仅选有词')}</button>
          <button type="button" onClick={() => onBulkSelectBubbleCandidates('none')} className="rounded px-1.5 py-0.5 text-micro font-medium text-gray-500 hover:bg-gray-200/60 dark:text-gray-400">{t('全不选')}</button>
        </div>
      </div>
      <div className="max-h-44 space-y-1.5 overflow-y-auto">
        {bubbleCandidates.map((cand, idx) => (
          <div key={cand.id} className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 py-1 dark:border-gray-800 dark:bg-gray-900">
            <input
              type="checkbox"
              checked={cand.selected}
              onChange={() => onToggleBubbleCandidate(cand.id)}
              className="rounded accent-emerald-600"
            />
            <span className="w-5 flex-none font-mono text-micro font-bold text-emerald-600">#{idx + 1}</span>
            <input
              type="text"
              value={cand.text}
              onChange={e => onEditBubbleCandidateText(cand.id, e.target.value)}
              placeholder={t('输入台词')}
              className="min-w-0 flex-1 bg-transparent text-meta text-gray-800 outline-none dark:text-gray-100"
            />
            <span className="flex-none font-mono text-micro text-gray-400">{Math.round(cand.confidence * 100)}%</span>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          data-appearance="control"
          data-tone="save"
          disabled={selectedCount === 0}
          onClick={onConfirmBubbleCandidates}
          className="h-9 flex-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40"
        >
          {t('确认嵌字 ({0} 处)', [selectedCount])}
        </button>
        <button
          type="button"
          data-appearance="control"
          data-tone="neutral"
          onClick={onCancelBubbleCandidates}
          className="h-9 rounded-xl border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300"
        >
          {t('取消')}
        </button>
      </div>
    </div>
  );
};

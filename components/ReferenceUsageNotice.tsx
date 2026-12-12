import React from 'react';
import { t } from '../services/i18n';
import { InlineSpinner } from './DesignSystem';
import { formatReferenceSources, hasReferenceUsage, type ReferenceUsageReport } from '../services/referenceDraftUsage';

interface Props {
  loading: boolean;
  error: boolean;
  report: ReferenceUsageReport;
  onRetry: () => void;
}

export const ReferenceUsageNotice: React.FC<Props> = ({ loading, error, report, onRetry }) => {
  if (loading) {
    return (
      <div className="rounded-xl border border-gray-200 bg-gray-50/70 px-3 py-2.5 dark:border-gray-800 dark:bg-gray-950/60">
        <InlineSpinner label={t('正在检查引用…')} className="text-xs text-gray-500" />
      </div>
    );
  }
  if (error) {
    return (
      <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
        <span>{t('引用状态检查失败，删除前请确认是否仍在使用')}</span>
        <button type="button" onClick={onRetry} className="mobile-touch rounded-lg px-2 py-1 font-bold underline">
          {t('重试')}
        </button>
      </div>
    );
  }
  if (hasReferenceUsage(report)) {
    return (
      <div role="status" className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs leading-5 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
        {report.sources.length > 0 && (
          <p className="font-semibold">{t('当前仍被引用：{0}', [formatReferenceSources(report.sources)])}</p>
        )}
        {report.unreadableSources.length > 0 && (
          <p className="font-semibold">{t('无法核对引用：{0}', [formatReferenceSources(report.unreadableSources)])}</p>
        )}
        <p className="opacity-85">{t('删除后历史成图保留，上述引用将失效。')}</p>
      </div>
    );
  }
  return (
    <p role="status" className="text-xs text-gray-500 dark:text-gray-400">
      {t('未被引用')}
    </p>
  );
};

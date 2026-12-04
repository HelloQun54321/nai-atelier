import { t, useLanguage } from '../services/i18n';
import React, { useEffect, useState } from 'react';
import { ChevronDown, Lock, LockOpen } from 'lucide-react';
import { LabPageModuleId } from '../services/appearancePreferences';

interface LabModuleSectionProps {
  moduleId: LabPageModuleId;
  label: string;
  defaultCollapsed: boolean;
  className?: string;
  locked?: boolean;
  onToggleLock?: () => void;
  lockLabel?: string;
  children: React.ReactNode;
}

/** 实验室四种模式共用的可折叠、可设置初始展开状态容器。 */
export const LabModuleSection: React.FC<LabModuleSectionProps> = ({ moduleId, label, defaultCollapsed, className = '', locked = false, onToggleLock, lockLabel, children }) => {
  useLanguage();
  const [open, setOpen] = useState(!defaultCollapsed);

  useEffect(() => setOpen(!defaultCollapsed), [defaultCollapsed]);

  const lockAriaLabel = lockLabel || t(locked ? '解锁{0}' : '锁定{0}', [t(label)]);

  // 标题栏不另铺底色／appearance-group：与模块卡同一表面，展开后才像「这一块」而不是上条下卡。
  return <details
    open={open}
    onToggle={event => setOpen(event.currentTarget.open)}
    data-lab-module={moduleId}
    data-lab-locked={locked ? 'true' : undefined}
    className={`lab-module-section appearance-reading-surface appearance-card appearance-group group min-w-0 rounded-xl border bg-white/70 shadow-sm transition-all dark:bg-gray-900/60 overflow-hidden ${locked ? 'border-amber-300/80 dark:border-amber-500/40' : 'border-gray-200 dark:border-gray-800'} ${className}`}
  >
    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 bg-transparent px-4 py-3 text-xs font-bold text-gray-700 transition hover:bg-black/[0.03] hover:text-indigo-600 dark:text-gray-200 dark:hover:bg-white/[0.04] dark:hover:text-indigo-300 [&::-webkit-details-marker]:hidden">
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate">{t(label)}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 text-micro font-medium text-gray-400 dark:text-gray-500">
        {onToggleLock && (
          <button
            type="button"
            aria-label={lockAriaLabel}
            aria-pressed={locked}
            title={locked ? t('已锁定：导入与重置时保留当前内容（点击解锁）') : t('锁定此板块：导入与重置时保留当前内容')}
            onClick={event => {
              event.preventDefault();
              event.stopPropagation();
              onToggleLock();
            }}
            className={`inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-micro font-semibold transition-colors ${locked
              ? 'bg-amber-500/12 text-amber-600 hover:bg-amber-500/20 dark:bg-amber-400/15 dark:text-amber-300 dark:hover:bg-amber-400/25'
              : 'text-gray-400 hover:bg-black/[0.05] hover:text-gray-700 dark:text-gray-500 dark:hover:bg-white/[0.08] dark:hover:text-gray-200'}`}
          >
            {locked ? <Lock className="h-3.5 w-3.5" aria-hidden="true" /> : <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />}
          </button>
        )}
        <span className="flex items-center gap-1">
          {open ? t("收起") : t("展开")}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </span>
    </summary>
    <div className="lab-module-section__body space-y-4 px-4 pb-4 pt-0">{children}</div>
  </details>;
};


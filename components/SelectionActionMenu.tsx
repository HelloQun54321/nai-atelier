import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ListChecks, LoaderCircle, X } from 'lucide-react';
import { t, useLanguage } from '../services/i18n';
import { ToolbarButton } from './DesignSystem';
import { AnchoredToolbarPopover } from './ToolbarPopover';
import { MobileBottomSheet } from './MobileUI';
import { ImagePreviewPortal } from './ImagePreviewPortal';

export interface SelectionMenuQuickItem {
  label: string;
  ariaLabel?: string;
  icon?: React.ReactNode;
  count?: number;
  disabled?: boolean;
  onClick: () => void;
}

export interface SelectionMenuAction {
  label: string;
  ariaLabel?: string;
  title?: string;
  icon: React.ReactNode;
  badge?: string | number;
  tone?: 'neutral' | 'danger';
  disabled?: boolean;
  /** 点击后是否保持菜单打开；默认 false 自动关闭菜单。 */
  keepOpen?: boolean;
  onClick: () => void;
}

export interface SelectionActionMenuProps {
  selectedCount: number;
  countLabel: string;
  menuTitle?: string;
  progressLabel?: string;
  busy?: boolean;
  selectAllLabel?: string;
  selectAllAriaLabel?: string;
  onSelectAll: () => void;
  invertLabel?: string;
  invertAriaLabel?: string;
  onInvert: () => void;
  clearLabel?: string;
  clearAriaLabel?: string;
  onClear: () => void;
  quickSelects?: SelectionMenuQuickItem[];
  actions: SelectionMenuAction[];
  onExit: () => void;
  /** 外部复用锚点（供二级浮层如「设置收藏夹」「编辑标签」对齐同一位置弹出）。 */
  anchorRef?: React.RefObject<HTMLDivElement | null>;
}

const SELECTION_TOOL_BTN_CLASS =
  'mobile-touch inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-gray-200/90 bg-gray-50/70 px-2 text-xs font-semibold text-gray-700 transition hover:border-gray-300 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700/80 dark:bg-gray-800/70 dark:text-gray-200 dark:hover:border-gray-600 dark:hover:bg-gray-800';

const SELECTION_MENU_ITEM_CLASS =
  'mobile-touch flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800/80 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0';

const SELECTION_MENU_DANGER_CLASS =
  'mobile-touch flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950/35 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0';

/**
 * 全站共用的顶栏弹出式多选菜单：
 * 进入多选不替换原顶栏（搜索、筛选、目录均保留且不遮挡画廊），
 * 仅将多选入口切为紧凑的「已选 N ▾ | ×」，点击弹出与「筛选」同款的玻璃小菜单（手机端底部面板）。
 */
export const SelectionActionMenu: React.FC<SelectionActionMenuProps> = ({
  selectedCount,
  countLabel,
  menuTitle,
  progressLabel,
  busy = false,
  selectAllLabel = '全选',
  selectAllAriaLabel = '全选筛选结果',
  onSelectAll,
  invertLabel = '反选',
  invertAriaLabel = '反选筛选结果',
  onInvert,
  clearLabel = '清空',
  clearAriaLabel = '清空选择',
  onClear,
  quickSelects,
  actions,
  onExit,
  anchorRef: externalAnchorRef,
}) => {
  useLanguage();
  const internalAnchorRef = useRef<HTMLDivElement>(null);
  const anchorRef = externalAnchorRef ?? internalAnchorRef;
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(() => (typeof window === 'undefined' ? false : window.innerWidth < 768));

  useEffect(() => {
    const update = () => setMobile(window.innerWidth < 768);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const normalActions = actions.filter(action => action.tone !== 'danger');
  const dangerActions = actions.filter(action => action.tone === 'danger');
  const resolvedTitle = menuTitle || countLabel;

  const menuContent = (
    <div className="space-y-2.5">
      <div className="space-y-1.5">
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t('选择范围')}>
          <button
            type="button"
            aria-label={t(selectAllAriaLabel)}
            title={t(selectAllAriaLabel)}
            disabled={busy}
            onClick={onSelectAll}
            className={SELECTION_TOOL_BTN_CLASS}
          >
            {t(selectAllLabel)}
          </button>
          <button
            type="button"
            aria-label={t(invertAriaLabel)}
            title={t(invertAriaLabel)}
            disabled={busy}
            onClick={onInvert}
            className={SELECTION_TOOL_BTN_CLASS}
          >
            {t(invertLabel)}
          </button>
          <button
            type="button"
            aria-label={t(clearAriaLabel)}
            title={t(clearAriaLabel)}
            disabled={busy || selectedCount === 0}
            onClick={onClear}
            className={SELECTION_TOOL_BTN_CLASS}
          >
            {t(clearLabel)}
          </button>
        </div>
        {quickSelects && quickSelects.length > 0 && (
          <div className={`grid gap-1.5 ${quickSelects.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {quickSelects.map(item => (
              <button
                key={item.label}
                type="button"
                aria-label={t(item.ariaLabel || item.label)}
                title={t(item.ariaLabel || item.label)}
                disabled={busy || item.disabled}
                onClick={item.onClick}
                className={`${SELECTION_TOOL_BTN_CLASS} [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0`}
              >
                {item.icon}
                <span className="truncate">{t(item.label)}</span>
                {typeof item.count === 'number' && (
                  <span className="text-[11px] opacity-65 tabular-nums">{item.count}</span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {normalActions.length > 0 && (
        <div className="space-y-0.5 border-t border-gray-200/80 pt-2 dark:border-gray-800">
          {normalActions.map(action => (
            <button
              key={action.ariaLabel || action.label}
              type="button"
              aria-label={t(action.ariaLabel || action.label)}
              title={t(action.title || action.ariaLabel || action.label)}
              disabled={action.disabled}
              onClick={() => {
                if (!action.keepOpen) setOpen(false);
                action.onClick();
              }}
              className={SELECTION_MENU_ITEM_CLASS}
            >
              {action.icon}
              <span className="min-w-0 flex-1 truncate">{t(action.label)}</span>
              {action.badge !== undefined && action.badge !== '' && (
                <span className="shrink-0 text-xs text-gray-400 tabular-nums">{action.badge}</span>
              )}
            </button>
          ))}
        </div>
      )}

      {dangerActions.length > 0 && (
        <div className="space-y-0.5 border-t border-gray-200/80 pt-2 dark:border-gray-800">
          {dangerActions.map(action => (
            <button
              key={action.ariaLabel || action.label}
              type="button"
              aria-label={t(action.ariaLabel || action.label)}
              title={t(action.title || action.ariaLabel || action.label)}
              disabled={action.disabled}
              onClick={() => {
                if (!action.keepOpen) setOpen(false);
                action.onClick();
              }}
              className={SELECTION_MENU_DANGER_CLASS}
            >
              {action.icon}
              <span className="min-w-0 flex-1 truncate">{t(action.label)}</span>
              {action.badge !== undefined && action.badge !== '' && (
                <span className="shrink-0 text-xs opacity-75 tabular-nums">{action.badge}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div ref={anchorRef} role="group" aria-label={t('多选操作')} className="relative inline-flex flex-none items-center gap-1">
      <ToolbarButton
        active
        aria-label={progressLabel ? `${t('批量操作')} ${progressLabel}` : `${t('批量操作')} · ${countLabel}`}
        title={progressLabel ? `${t('正在处理')} ${progressLabel}` : `${countLabel} · ${t('点击展开批量操作')}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(value => !value)}
        className="mobile-touch !px-2.5"
      >
        {progressLabel ? <LoaderCircle className="animate-spin" /> : <ListChecks />}
        {progressLabel ? (
          <span className="tabular-nums">{progressLabel}</span>
        ) : (
          <>
            <span className="tabular-nums md:hidden">{selectedCount}</span>
            <span className="hidden tabular-nums md:inline">{countLabel}</span>
          </>
        )}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </ToolbarButton>
      <ToolbarButton
        aria-label={t('退出多选')}
        title={t('退出多选')}
        disabled={busy}
        onClick={() => {
          setOpen(false);
          onExit();
        }}
        className="mobile-touch !w-10 !px-0"
      >
        <X />
      </ToolbarButton>
      {open && !mobile && (
        <AnchoredToolbarPopover anchorRef={anchorRef} title={resolvedTitle} width={256} onClose={() => setOpen(false)}>
          {menuContent}
        </AnchoredToolbarPopover>
      )}
      {open && mobile && (
        <ImagePreviewPortal>
          <MobileBottomSheet open title={resolvedTitle} onClose={() => setOpen(false)}>
            {menuContent}
          </MobileBottomSheet>
        </ImagePreviewPortal>
      )}
    </div>
  );
};

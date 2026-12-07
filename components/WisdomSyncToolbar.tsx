import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Link2, LoaderCircle, RotateCcw, Trash2, X } from 'lucide-react';
import { t, useLanguage, getLanguage } from '../services/i18n';
import { SegmentedControl, ToolbarButton } from './DesignSystem';
import { AnchoredToolbarPopover } from './ToolbarPopover';
import { MobileBottomSheet } from './MobileUI';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import type { StSyncTarget, WisdomSyncSelection, WisdomSyncView } from '../services/stChatu8Sync';

const SYNC_TOOL_BTN_CLASS =
  'mobile-touch inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-gray-200/80 bg-gray-100/70 px-2 text-xs font-semibold text-gray-700 transition hover:border-gray-300 hover:bg-gray-200/70 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700/80 dark:bg-gray-800/70 dark:text-gray-200 dark:hover:border-gray-600 dark:hover:bg-gray-800';

/**
 * 顶栏弹出式酒馆同步菜单（与 SelectionActionMenu 同构）：
 * 复用主顶栏不额外增加第二顶栏，挑选／待同步／记录三视图均支持多选批量操作，不触发意外跳转。
 */
export function WisdomSyncToolbar({
  sync,
  filteredIds,
  availableTargets,
  onSwitchTarget,
}: {
  sync: WisdomSyncSelection;
  filteredIds: string[];
  availableTargets?: StSyncTarget[];
  onSwitchTarget?: (target: StSyncTarget) => void;
}) {
  useLanguage();
  const anchorRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(() => (typeof window === 'undefined' ? false : window.innerWidth < 768));

  useEffect(() => {
    const update = () => setMobile(window.innerWidth < 768);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const isBaiBai = sync.target === 'st-baibai';
  const targetName = t(isBaiBai ? '柏宝绘' : '智绘姬');
  const title = t(isBaiBai ? '柏宝绘同步' : '智绘姬同步');
  const verified = sync.lastSnapshotAt
    ? new Date(sync.lastSnapshotAt).toLocaleString(getLanguage(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';
  const selectableSet = sync.selectable ?? sync.available;
  const canSelectFiltered = filteredIds.some(id => selectableSet.has(id) && !sync.selected.has(id));
  const hasSelectableInFiltered = filteredIds.some(id => selectableSet.has(id));
  const showTargetSwitcher = Boolean(availableTargets && availableTargets.length > 1 && onSwitchTarget);

  const selectedRetryIds = sync.view === 'pending'
    ? [...sync.selected].filter(id => Boolean(sync.entries.get(id)?.error))
    : [];

  const hasError = Boolean(sync.error);
  const hasAccent = sync.selected.size > 0 || sync.view !== 'pick';
  const viewSummary =
    sync.selected.size > 0
      ? t('已选 {0}', [sync.selected.size])
      : sync.view === 'pick'
        ? t('挑选')
        : sync.view === 'pending'
          ? t('待同步 {0}', [sync.pending.length])
          : t('记录 {0}', [sync.records.length]);
  const triggerAriaLabel = `${title} · ${viewSummary}`;

  const viewOptions: { value: WisdomSyncView; label: string; badge?: number }[] = [
    { value: 'pick', label: '挑选' },
    { value: 'pending', label: '待同步', badge: sync.pending.length },
    { value: 'records', label: '记录', badge: sync.records.length },
  ];

  const recordFilterOptions: { value: 'all' | 'synced' | 'removed'; label: string }[] = [
    { value: 'all', label: '全部' },
    { value: 'synced', label: '已同步' },
    { value: 'removed', label: '已移除' },
  ];

  const renderSelectionControls = (hint?: string) => (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 px-0.5 text-gray-500 dark:text-gray-400">
        <span>
          {t('已选 ')}
          <b className="font-bold tabular-nums text-indigo-600 dark:text-indigo-300">{sync.selected.size}</b>
          {t(' 条')}
        </span>
        {hint && <span className="text-micro text-gray-400 dark:text-gray-500">{hint}</span>}
      </div>
      <div className="grid grid-cols-3 gap-1" role="group" aria-label={t('选择范围')}>
        <button
          type="button"
          aria-label={t('全选筛选结果')}
          title={t('全选筛选结果')}
          disabled={sync.busy || !canSelectFiltered}
          onClick={() => sync.setFiltered(filteredIds, true)}
          className={SYNC_TOOL_BTN_CLASS}
        >
          {t('全选')}
        </button>
        <button
          type="button"
          aria-label={t('反选筛选结果')}
          title={t('反选筛选结果')}
          disabled={sync.busy || !hasSelectableInFiltered}
          onClick={() => sync.invertFiltered(filteredIds)}
          className={SYNC_TOOL_BTN_CLASS}
        >
          {t('反选')}
        </button>
        <button
          type="button"
          aria-label={t('清空选择')}
          title={t('清空选择')}
          disabled={sync.busy || sync.selected.size === 0}
          onClick={() => sync.clearSelection()}
          className={SYNC_TOOL_BTN_CLASS}
        >
          {t('清空')}
        </button>
      </div>
    </div>
  );

  const menuContent = (
    <div className={mobile ? 'space-y-3' : 'space-y-2.5 p-2'}>
      {showTargetSwitcher && (
        <SegmentedControl
          mode="buttons"
          size="sm"
          ariaLabel={t('切换同步目标')}
          value={sync.target}
          onChange={target => onSwitchTarget!(target)}
          className="w-full [&>button]:flex-1"
          options={availableTargets!.map(target => ({
            value: target,
            label: target === 'st-baibai' ? '柏宝绘' : '智绘姬',
          }))}
        />
      )}

      <SegmentedControl
        mode="tabs"
        size="sm"
        ariaLabel={t(isBaiBai ? '柏宝绘同步视图' : '智绘姬同步视图')}
        value={sync.view}
        onChange={sync.setView}
        className="w-full [&>button]:flex-1"
        options={viewOptions}
      />

      <div role="group" aria-label={t('当前同步视图操作')} className="space-y-2 border-t border-gray-200/80 pt-2.5 text-xs dark:border-gray-800">
        {sync.view === 'pick' ? (
          <>
            {renderSelectionControls(t('仅支持 V4.5 / V5'))}
            <ToolbarButton
              tone="primary"
              disabled={sync.busy || !sync.selected.size}
              onClick={() => void sync.save()}
              className="mobile-touch !h-9 w-full !text-xs"
            >
              {sync.selected.size > 0 ? t('加入待同步（{0}）', [sync.selected.size]) : t('加入待同步')}
            </ToolbarButton>
          </>
        ) : sync.view === 'pending' ? (
          <>
            <p className="leading-relaxed text-gray-500 dark:text-gray-400" title={t('正文与封面保存成功后自动进入同步记录')}>
              {t(isBaiBai ? '在酒馆连接器点击「立即同步」写入，完成后请刷新酒馆页面' : '在智绘姬点击「立即同步」接收')}
            </p>
            {sync.pending.length > 0 && (
              <>
                {renderSelectionControls()}
                {selectedRetryIds.length > 0 && (
                  <ToolbarButton
                    tone="primary"
                    disabled={sync.busy}
                    onClick={() => void sync.actOnEntries('requeue', selectedRetryIds)}
                    className="mobile-touch !h-9 w-full !text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                    <span>{t('重试已选（{0}）', [selectedRetryIds.length])}</span>
                  </ToolbarButton>
                )}
                {sync.selected.size > 0 && (
                  <button
                    type="button"
                    disabled={sync.busy}
                    onClick={() => void sync.removeSelected()}
                    className="mobile-touch flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-200/80 bg-red-50/80 px-2.5 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-100/80 disabled:cursor-not-allowed disabled:opacity-40 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/50"
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{t('移出已选（{0}）', [sync.selected.size])}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={sync.busy}
                  onClick={() => void sync.actOnEntries('remove', sync.pending.map(entry => entry.chainId))}
                  className="mobile-touch flex w-full items-center justify-center gap-1.5 rounded-lg border border-gray-200/80 bg-gray-50 px-2.5 py-2 text-xs font-semibold text-gray-600 transition hover:border-red-200 hover:bg-red-50/70 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700/80 dark:bg-gray-800/60 dark:text-gray-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/30 dark:hover:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{t('全部移出待同步')}</span>
                </button>
              </>
            )}
          </>
        ) : (
          <>
            <div className="space-y-1.5">
              <span className="block px-0.5 text-micro font-semibold text-gray-500 dark:text-gray-400">{t('记录状态')}</span>
              <SegmentedControl
                mode="buttons"
                size="sm"
                ariaLabel={t('记录状态')}
                value={sync.recordFilter}
                onChange={sync.setRecordFilter}
                className="w-full [&>button]:flex-1"
                options={recordFilterOptions}
              />
            </div>
            {sync.records.length > 0 && (
              <>
                {renderSelectionControls()}
                <ToolbarButton
                  tone="primary"
                  disabled={sync.busy || !sync.selected.size}
                  onClick={() => void sync.requeueSelected()}
                  className="mobile-touch !h-9 w-full !text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                  <span>{sync.selected.size > 0 ? t('重新加入已选（{0}）', [sync.selected.size]) : t('重新加入已选')}</span>
                </ToolbarButton>
              </>
            )}
            <p className="px-0.5 text-micro text-gray-400 dark:text-gray-500">
              {verified ? t('最近完整核对 {0}', [verified]) : t('等待连接器首次完整核对')}
            </p>
          </>
        )}
      </div>

      {sync.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-2.5 py-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-400">
          {t('{0} · 暂时保留上次同步记录。', [t(sync.error)])}
        </p>
      )}
    </div>
  );

  return (
    <div
      ref={anchorRef}
      role="group"
      aria-label={t(isBaiBai ? '柏宝绘同步操作' : '智绘姬同步操作')}
      data-sync-active={hasAccent ? 'true' : 'false'}
      className={`relative inline-flex h-10 min-w-[92px] flex-none items-stretch overflow-hidden rounded-[var(--workspace-control-radius,0.75rem)] border transition-colors ${
        hasError
          ? 'border-red-600 bg-red-600 text-white shadow-sm shadow-red-500/15 dark:border-red-500/70 dark:bg-red-600'
          : hasAccent
            ? 'border-indigo-700 bg-indigo-700 text-white shadow-sm shadow-indigo-500/15 dark:border-indigo-500/60 dark:bg-indigo-600'
            : 'border-indigo-300/80 bg-indigo-50/90 text-indigo-700 dark:border-indigo-700/70 dark:bg-indigo-950/50 dark:text-indigo-300'
      }`}
    >
      <button
        type="button"
        aria-label={triggerAriaLabel}
        title={`${triggerAriaLabel} · ${t('点击展开同步面板')}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(value => !value)}
        className={`inline-flex h-full flex-1 items-center justify-center gap-1.5 pl-2.5 pr-1.5 text-xs font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 [&_svg]:shrink-0 ${
          hasError || hasAccent
            ? 'hover:bg-white/15 active:bg-white/20'
            : 'hover:bg-indigo-500/10 active:bg-indigo-500/15 dark:hover:bg-indigo-400/15'
        }`}
      >
        {sync.busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
        <span className="max-w-36 truncate tabular-nums">
          <span className="hidden sm:inline">{targetName} · </span>
          {viewSummary}
        </span>
        <ChevronDown className={`h-3 w-3 opacity-80 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <span
        aria-hidden="true"
        className={`my-2 w-px shrink-0 ${hasError || hasAccent ? 'bg-white/25' : 'bg-indigo-400/30 dark:bg-indigo-500/35'}`}
      />
      <button
        type="button"
        aria-label={t('退出同步')}
        title={t('退出同步，取消尚未加入的勾选')}
        onClick={() => {
          setOpen(false);
          sync.cancel();
        }}
        className={`inline-flex h-full w-7 max-md:w-9 items-center justify-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 ${
          hasError || hasAccent
            ? 'hover:bg-white/15 active:bg-white/20'
            : 'hover:bg-indigo-500/10 active:bg-indigo-500/15 dark:hover:bg-indigo-400/15'
        }`}
      >
        <X className="h-3.5 w-3.5" />
      </button>
      {open && !mobile && (
        <AnchoredToolbarPopover anchorRef={anchorRef} title={title} width={284} compact onClose={() => setOpen(false)}>
          {menuContent}
        </AnchoredToolbarPopover>
      )}
      {open && mobile && (
        <ImagePreviewPortal>
          <MobileBottomSheet open title={title} onClose={() => setOpen(false)}>
            {menuContent}
          </MobileBottomSheet>
        </ImagePreviewPortal>
      )}
    </div>
  );
}

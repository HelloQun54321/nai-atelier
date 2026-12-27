import type { GenerationOptionsAction } from './GenerationOptions';
import { t, useLanguage } from '../services/i18n';
import React, { useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, X, MoreVertical, Settings } from 'lucide-react';
import { useAppUpdateNotice } from '../services/appUpdateNotifier';
import { useModalA11y } from './useModalA11y';
import { ImageActivityContext } from './SmartImage';

/** 全屏工作区使用自己的底栏，入口仍由 Layout 绑定当前草稿或漫画会话。 */
export const MobileAssistantContext = React.createContext<React.ReactNode>(null);

/** 接替当前面板的操作由面板本身在退栈时执行，避免按钮卸载导致跳转丢失。 */
const SheetActionContext = React.createContext<((action: () => void, requiresUserGesture?: boolean) => void) | null>(null);

export const useSheetAction = () => useContext(SheetActionContext);

export const MobileSheetActionButton = ({ onAction, requiresUserGesture, ...props }: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {
  onAction: () => void;
  requiresUserGesture?: boolean;
}) => {
  const closeThen = useSheetAction();
  return <button type="button" {...props} onClick={() => closeThen ? closeThen(onAction, requiresUserGesture) : onAction()} />;
};

export const MobileUpdateDot = ({ position = 'right-1 top-1' }: { position?: string }) => {
  const { hasUnreadUpdate } = useAppUpdateNotice();
  return hasUnreadUpdate ? <span aria-hidden="true" className={`pointer-events-none absolute ${position} h-2 w-2 rounded-full bg-indigo-500 ring-2 ring-white dark:ring-gray-900 md:hidden`} /> : null;
};

export const MobileSettingsAction = ({ separated = true }: { separated?: boolean }) => {
  useLanguage();
  const { hasUnreadUpdate, latestVersion } = useAppUpdateNotice();
  return <div className={separated ? 'mt-2 border-t border-gray-200 pt-2 dark:border-gray-800' : undefined}>
    <MobileSheetActionButton onAction={() => window.dispatchEvent(new CustomEvent('nai-open-global-settings', { detail: { section: 'home' } }))}
      aria-label={hasUnreadUpdate ? t('全局设置（发现新版本 v{0}）', [latestVersion]) : undefined}
      className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800">
      <Settings aria-hidden="true" className="h-[18px] w-5" />
      {t('全局设置')}
      {hasUnreadUpdate && <span className="ml-auto h-2 w-2 rounded-full bg-indigo-500" aria-hidden="true" />}
    </MobileSheetActionButton>
  </div>;
};

export const MobileIconButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  tone?: 'neutral' | 'primary';
  active?: boolean;
}> = ({ label, tone = 'neutral', active = false, className = '', children, ...props }) => (
  <button
    data-appearance="control"
    data-control-kind="icon"
    data-tone={tone}
    data-active={active || undefined}
    type="button"
    aria-label={t(label)}
    title={t(label)}
    className={`mobile-touch inline-flex h-11 w-11 flex-none items-center justify-center rounded-xl transition-colors [&>svg]:h-[18px] [&>svg]:w-[18px] [&>svg]:shrink-0 ${className}`}
    {...props}
  >
    {children}
  </button>
);

export type ToolbarOverflowItem = {
  generationOptions?: GenerationOptionsAction;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  /** 危险操作在菜单里标红，不与常规项同色。 */
  tone?: 'danger';
  hint?: string;
};

/**
 * 手机页面顶栏的「更多」。全局设置始终在页内操作之后，不混入卡片和目录的菜单。
 */
export const MobileOverflowMenu: React.FC<{
  items?: (ToolbarOverflowItem & { requiresUserGesture?: boolean })[];
  disabled?: boolean;
}> = ({ items = [], disabled }) => {
  useLanguage();
  const label = t('更多操作');
  const [open, setOpen] = useState(false);
  const entries = items.filter(Boolean);
  useEffect(() => {
    if (!open) return;
    const onResize = () => { if (window.innerWidth >= 768) setOpen(false); };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open]);
  return (
    <>
      <button
        data-appearance="control"
        data-control-kind="icon"
        data-tone="neutral"
        data-active={open || undefined}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="mobile-touch relative inline-flex h-10 w-[44px] flex-none items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300 md:hidden"
      >
        <MoreVertical className="h-5 w-5" />
        <MobileUpdateDot />
      </button>
      {/* 顶栏带玻璃滤镜会创建定位包含块，弹层必须挂到 body，否则会被困在 56px 高的顶栏里。 */}
      {typeof document === 'undefined' ? null : createPortal(
        <MobileBottomSheet open={open} title={label} onClose={() => setOpen(false)}>
          <div className="space-y-1">
            {entries.map(item => (
              <MobileSheetActionButton
                key={item.label}
                disabled={item.disabled}
                onAction={item.onClick}
                requiresUserGesture={item.requiresUserGesture}
                className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition-colors disabled:opacity-40 ${item.tone === 'danger' ? 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'}`}
              >
                {item.icon && <span className="flex h-5 w-5 flex-none items-center justify-center [&>svg]:h-[18px] [&>svg]:w-[18px]">{item.icon}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{t(item.label)}</span>
                  {item.hint && <span className="mt-0.5 block truncate text-xs font-normal text-gray-500 dark:text-gray-400">{t(item.hint)}</span>}
                </span>
              </MobileSheetActionButton>
            ))}
          </div>
          <MobileSettingsAction separated={entries.length > 0} />
        </MobileBottomSheet>,
        document.body,
      )}
    </>
  );
};

export const useMobileHistoryLayer = (open: boolean, onClose: () => void | boolean, prefix: string) => {
  const active = useContext(ImageActivityContext);
  const reactId = useId();
  const markerRef = useRef(`${prefix}-${reactId}`);
  const registrationRef = useRef(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [historyReady, setHistoryReady] = useState(false);
  // 首次挂载稳定后再入栈，避免 StrictMode 试清理的异步返回关闭新窗口。
  useEffect(() => setHistoryReady(true), []);

  useEffect(() => {
    // 手机与平板窗口注册返回关闭，历史／灵感等模态同样适用；后台视图不参与返回。
    if (!historyReady || !open || !active || typeof window === 'undefined') return;
    // 窄窗打开父层后放宽窗口，子层仍沿用该返回栈，避免一次返回连带关闭父层。
    if (!window.matchMedia?.('(max-width: 1279px)').matches && !window.history.state?.__naiMobileLayers?.length) return;
    const marker = markerRef.current;
    const registration = ++registrationRef.current;
    if (!window.history.state?.__naiMobileLayers?.includes(marker)) {
      window.history.pushState({ ...(window.history.state || {}), __naiMobileLayer: marker,
        __naiMobileLayers: [...(window.history.state?.__naiMobileLayers || []), marker] }, '');
    }
    const layerState = window.history.state;
    // 返回到子层的上一层时，仍在历史中的父层继续保留；不能一次返回全关。
    const handlePopState = (event: PopStateEvent) => {
      if (!event.state?.__naiMobileLayers?.includes(marker) && onCloseRef.current() === false) {
        // 在途保存拒绝关闭时补回当前层，下一次返回仍只作用于此窗口。
        window.history.pushState(layerState, '');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      // StrictMode／保留子树重连会立刻重新 setup，不把试清理当作真实关闭。
      queueMicrotask(() => {
        if (registrationRef.current !== registration) return;
        const state = window.history.state;
        if (state?.__naiMobileLayer === marker) { window.history.back(); return; }
        // 两个弹层同一次点击里一起关闭时，先关的已经把栈顶带走；等它的 pop 完成后再退自己，
        // 否则会留下一条无人负责的 __naiMobileLayer，返回键要多按一次。
        if (state?.__naiMobileLayers?.includes(marker)) {
          window.addEventListener('popstate', () => {
            if (window.history.state?.__naiMobileLayer === marker) window.history.back();
          }, { once: true });
        }
      });
    };
  }, [historyReady, open, active]);

  return React.useCallback(() => {
    const marker = markerRef.current;
    if (typeof window !== 'undefined' && window.history.state?.__naiMobileLayer === marker) {
      window.history.back();
    } else {
      onCloseRef.current();
    }
  }, []);
};

export const MobileBottomSheet: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** 标题与关闭之间的操作区（如新建），避免正文里单独占一行。 */
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  zIndex?: number;
  /** 根据实际指针打开的作品操作条也适用于宽屏触控；其他面板仍仅在手机布局显示。 */
  allowWide?: boolean;
}> = ({ open, title, onClose, children, headerActions, footer, zIndex, allowWide = false }) => {
  useLanguage();
  const pendingAction = useRef<(() => void) | null>(null);
  const requestClose = useMobileHistoryLayer(open, () => {
    const action = pendingAction.current;
    pendingAction.current = null;
    onClose();
    action?.();
  }, 'sheet');
  useEffect(() => { if (!open) pendingAction.current = null; }, [open]);
  const closeThen = (action: () => void, requiresUserGesture = false) => {
    if (pendingAction.current) return;
    // 目录选择器等操作需要在本次点击内发起，等待返回事件会丢失浏览器授权。
    pendingAction.current = requiresUserGesture ? () => undefined : action;
    requestClose();
    if (requiresUserGesture) action();
  };
  const dragStart = useRef<number | null>(null);
  // P2-17：底部弹层焦点管理（移入 / Tab 圈禁 / 关闭后归还）。
  const dialogRef = useModalA11y<HTMLElement>(open);
  if (!open) return null;

  return (
    <div className={`mobile-layer${allowWide ? '' : ' md:hidden'}`} style={{ zIndex }} onPointerDown={event => {
      if (event.target === event.currentTarget) requestClose();
    }}>
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="mobile-sheet appearance-panel"
        onPointerDown={event => { dragStart.current = event.clientY; }}
        onPointerUp={event => {
          if (dragStart.current !== null && event.clientY - dragStart.current > 90) requestClose();
          dragStart.current = null;
        }}
      >
        <div className="mx-auto mt-2 h-1.5 w-12 rounded-full bg-gray-300 dark:bg-gray-600" />
        <header className="flex items-center gap-2 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
          <h2 className="min-w-0 flex-1 truncate font-bold text-gray-900 dark:text-white">{title}</h2>
          {headerActions ? <div className="flex shrink-0 items-center gap-1">{headerActions}</div> : null}
          <MobileIconButton label={t("关闭")} onClick={requestClose} className="bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"><X className="h-5 w-5" /></MobileIconButton>
        </header>
        <SheetActionContext.Provider value={closeThen}>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
          {footer && <footer className="appearance-surface mobile-safe-bottom border-t border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">{footer}</footer>}
        </SheetActionContext.Provider>
      </section>
    </div>
  );
};

export const MobileDetailView: React.FC<{
  open: boolean;
  title: string;
  subtitle?: React.ReactNode;
  onClose: () => void;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  /** 将本详情整体接入安全模式的点击揭示逻辑（标题 + 内嵌作品图一起随 work 组显示）。 */
  sensitiveTitle?: boolean;
}> = ({ open, title, subtitle, onClose, actions, footer, children, sensitiveTitle = false }) => {
  useLanguage();
  const requestClose = useMobileHistoryLayer(open, onClose, 'detail');
  // P2-17：全屏详情层焦点管理（移入 / Tab 圈禁 / 关闭后归还）。
  const dialogRef = useModalA11y<HTMLElement>(open);
  if (!open) return null;

  return (
    <section
      ref={dialogRef}
      className="mobile-detail appearance-surface md:hidden"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-safe-mode-work={sensitiveTitle ? 'true' : undefined}
    >
      <header className="mobile-detail-header">
        <MobileIconButton label={t("返回")} onClick={requestClose} className="text-gray-600 dark:text-gray-300">
          <ArrowLeft className="h-6 w-6" />
        </MobileIconButton>
        <div className="min-w-0 flex-1">
          <h2 data-safe-mode-title={sensitiveTitle ? 'true' : undefined} className="truncate text-base font-bold text-gray-900 dark:text-white">{title}</h2>
          {subtitle && <div data-safe-mode-title={sensitiveTitle ? 'true' : undefined} className="truncate text-xs text-gray-500 dark:text-gray-400">{subtitle}</div>}
        </div>
        {actions && <div className="flex flex-none items-center gap-1">{actions}</div>}
      </header>
      <div className={`min-h-0 flex-1 overflow-y-auto ${footer ? 'pb-24' : ''}`}>{children}</div>
      {footer && <footer className="mobile-detail-footer">{footer}</footer>}
    </section>
  );
};

import { t, useLanguage } from '../services/i18n';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useModalA11y, isTopmostModal } from './useModalA11y';
import { useMobileHistoryLayer } from './MobileUI';
import { confirmationIdentity, readDailyConfirmation, rememberDailyConfirmation, type ConfirmationChoice } from '../services/dailyConfirmation';

export interface ConfirmDialogOptions {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: 'primary' | 'danger';
    /** 只提示、不询问：隐藏取消按钮，用于把页面上的错误横条改成一次性弹窗。 */
    hideCancel?: boolean;
    /** 弹窗里的附加动作（重新加载、重试之类）；点完执行并关闭。 */
    actionLabel?: string;
    onAction?: () => void | Promise<void>;
    /** 稳定的操作类型；实质授权范围变化通过 scope 隔离，不能使用翻译文案。 */
    rememberKey?: string;
    rememberScope?: unknown;
    /** 保存成功才确认离开；失败取消本次跳转，让原页继续处理错误。 */
    onSave?: () => Promise<boolean>;
}

interface ConfirmDialogContextValue {
    confirmAction: (options: ConfirmDialogOptions) => Promise<boolean>;
}

const ConfirmDialogContext = createContext<ConfirmDialogContextValue | null>(null);

export const ConfirmDialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useLanguage();
    const [options, setOptions] = useState<ConfirmDialogOptions | null>(null);
    const resolverRef = useRef<((confirmed: boolean) => void) | null>(null);
    const savingRef = useRef(false);
    const [isSaving, setIsSaving] = useState(false);
    const [remember, setRemember] = useState(false);
    const identityRef = useRef<string | null>(null);
    // 打开确认框前的焦点元素：确认框卸载后归还焦点，保证键盘用户留在触发点附近。
    const openerRef = useRef<HTMLElement | null>(null);
    // P2-17：焦点管理（取消键已有 autoFocus，此 hook 负责 Tab 圈禁与归还）。
    const dialogRef = useModalA11y<HTMLDivElement>(Boolean(options));

    const closeDialog = useCallback((confirmed: boolean, choice?: ConfirmationChoice) => {
        if (savingRef.current) return;
        if (confirmed && choice && remember) rememberDailyConfirmation(identityRef.current, choice);
        const resolve = resolverRef.current;
        resolverRef.current = null;
        setOptions(null);
        // 归还焦点给触发确认框的元素（若仍挂载且可聚焦）。
        const opener = openerRef.current;
        openerRef.current = null;
        if (opener && opener.isConnected && !(opener instanceof HTMLButtonElement && opener.disabled)) {
            opener.focus({ preventScroll: true });
        }
        resolve?.(confirmed);
    }, [remember]);

    useMobileHistoryLayer(Boolean(options), () => {
        if (savingRef.current) return false;
        closeDialog(false);
    }, 'confirm');

    const confirmAction = useCallback(async (nextOptions: ConfirmDialogOptions) => {
        if (savingRef.current) return false;
        resolverRef.current?.(false);
        resolverRef.current = null;
        setOptions(null);
        const identity = nextOptions.rememberKey ? confirmationIdentity(nextOptions.rememberKey, nextOptions.rememberScope) : null;
        const choice = readDailyConfirmation(identity);
        if (choice === 'confirm') return true;
        if (choice === 'save' && nextOptions.onSave) {
            savingRef.current = true;
            try { return await nextOptions.onSave(); }
            catch (error) { console.error('离开前保存失败:', error); return false; }
            finally { savingRef.current = false; }
        }
        identityRef.current = identity;
        setRemember(false);
        // 记录打开确认框时的焦点元素：多数入口是按钮，对话框关闭后把焦点归还给它。
        const active = document.activeElement;
        openerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
        setOptions(nextOptions);
        return new Promise<boolean>(resolve => {
            resolverRef.current = resolve;
        });
    }, []);

    const saveAndClose = async () => {
        if (!options?.onSave || savingRef.current) return;
        savingRef.current = true;
        setIsSaving(true);
        let saved = false;
        try {
            saved = await options.onSave();
        } catch (error) {
            console.error('离开前保存失败:', error);
        } finally {
            savingRef.current = false;
            setIsSaving(false);
            closeDialog(saved, 'save');
        }
    };

    useEffect(() => {
        if (!options) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && isTopmostModal(dialogRef.current)) closeDialog(false);
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [closeDialog, options]);

    useEffect(() => () => resolverRef.current?.(false), []);

    const isDanger = options?.tone === 'danger' && !options?.onSave;

    return (
        <ConfirmDialogContext.Provider value={{ confirmAction }}>
            {children}
            {options && (
                <div
                    className="ui-backdrop-enter fixed inset-0 z-[2400] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm md:items-center md:p-4"
                    onClick={() => closeDialog(false)}
                >
                    <div
                        ref={dialogRef}
                        role="alertdialog"
                        aria-modal="true"
                        aria-labelledby="confirm-dialog-title"
                        aria-describedby="confirm-dialog-description"
                        aria-busy={isSaving}
                        className={`appearance-panel ui-sheet-enter mobile-safe-bottom w-full ${options.onSave ? 'max-w-lg' : 'max-w-md'} rounded-t-3xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-800 dark:bg-gray-900 md:rounded-2xl md:p-6`}
                        onClick={event => event.stopPropagation()}
                    >
                        <div className="flex items-start gap-4">
                            <div className={`flex h-11 w-11 flex-none items-center justify-center rounded-full ${isDanger
                                ? 'bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400'
                                : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
                                }`}>
                                {isDanger ? (
                                    <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v3.75m0 3.75h.007v.008H12V16.5z" />
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.3 3.7 2.6 17a2 2 0 0 0 1.73 3h15.34a2 2 0 0 0 1.73-3L13.7 3.7a2 2 0 0 0-3.4 0z" />
                                    </svg>
                                ) : (
                                    <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.25 9a3.75 3.75 0 1 1 6.55 2.5c-.9.95-1.8 1.45-1.8 2.75M12 18h.01" />
                                        <circle cx="12" cy="12" r="9" strokeWidth={2} />
                                    </svg>
                                )}
                            </div>
                            <div className="min-w-0 flex-1">
                                <h2 id="confirm-dialog-title" className="text-lg font-bold text-gray-900 dark:text-white">{t(options.title)}</h2>
                                <p id="confirm-dialog-description" className="mt-2 max-h-[50vh] overflow-y-auto whitespace-pre-line break-words text-sm leading-6 text-gray-600 dark:text-gray-300">
                                    {t(options.message)}
                                </p>
                            </div>
                        </div>
                        {options.rememberKey && <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                            <input type="checkbox" checked={remember} disabled={isSaving} onChange={event => setRemember(event.target.checked)} className="h-4 w-4 accent-indigo-600" />
                            {t('今日内不再显示')}
                        </label>}
                        <div className={`${options.rememberKey ? 'mt-2' : 'mt-6'} grid gap-3 md:flex md:justify-end ${options.hideCancel ? (options.actionLabel ? 'grid-cols-2' : 'grid-cols-1') : options.onSave ? 'grid-cols-1 md:flex-wrap' : 'grid-cols-2'}`}>
                            {!options.hideCancel && <button
                                type="button"
                                autoFocus
                                disabled={isSaving}

                                onClick={() => closeDialog(false)}
                                className={`appearance-group mobile-touch rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-750 dark:focus:ring-offset-gray-900 ${options.onSave ? 'order-3 min-h-11 md:order-2' : ''}`}
                            >
                                {t(options.cancelLabel) || t("取消")}
                            </button>}
                            {options.actionLabel && <button
                                type="button"
                                disabled={isSaving}

                                onClick={async () => { try { await options.onAction?.(); } finally { closeDialog(true, 'confirm'); } }}
                                className="mobile-touch rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white shadow-lg shadow-indigo-600/20 transition-colors hover:bg-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-50 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90 dark:hover:from-indigo-500 dark:hover:to-violet-600 dark:focus:ring-offset-gray-850"
                            >{t(options.actionLabel)}</button>}
                            <button
                                type="button"
                                disabled={isSaving}

                                onClick={() => closeDialog(true, 'confirm')}
                                className={`mobile-touch rounded-xl px-4 py-2 text-sm font-bold transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 dark:focus:ring-offset-gray-850 ${options.onSave
                                    ? 'order-2 min-h-11 bg-red-600 text-white shadow-lg shadow-red-600/20 hover:bg-red-500 focus:ring-red-500 md:order-1 md:mr-auto'
                                    : isDanger
                                    ? 'bg-red-600 text-white shadow-lg shadow-red-600/20 hover:bg-red-500 focus:ring-red-500'
                                    : 'bg-indigo-700 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90 dark:hover:from-indigo-500 dark:hover:to-violet-600 text-white shadow-lg shadow-indigo-600/20 hover:bg-indigo-600 focus:ring-indigo-500'
                                    }`}
                            >
                                {t(options.confirmLabel) || t("确认")}
                            </button>
                            {options.onSave && <button
                                type="button"
                                disabled={isSaving}
                                aria-busy={isSaving}

                                onClick={() => { void saveAndClose(); }}
                                className="mobile-touch order-1 min-h-11 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white shadow-lg shadow-emerald-600/20 transition-colors hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 disabled:opacity-50 dark:focus:ring-offset-gray-900 md:order-3"
                            >{isSaving ? t('保存中…') : t('保存并离开')}</button>}
                        </div>
                    </div>
                </div>
            )}
        </ConfirmDialogContext.Provider>
    );
};

export const useConfirmDialog = () => {
    const context = useContext(ConfirmDialogContext);
    if (!context) throw new Error('useConfirmDialog must be used inside ConfirmDialogProvider');
    return context.confirmAction;
};

/** 在可能未包裹 Provider 的局部测试场景中安全读取确认弹窗。 */
export const useOptionalConfirmDialog = () => {
    return useContext(ConfirmDialogContext)?.confirmAction ?? null;
};

/** 只提示、不询问：把页面上的错误横条改成一次性弹窗，点「知道了」即可关闭。 */
export const useAlertDialog = () => {
    const context = useContext(ConfirmDialogContext);
    return useCallback((message: string, options: { title?: string; tone?: 'primary' | 'danger'; action?: { label: string; onClick: () => void | Promise<void> } } = {}) => {
        if (!context) return;
        void context.confirmAction({
            title: options.title || t('操作失败'),
            message,
            confirmLabel: t('知道了'),
            hideCancel: true,
            tone: options.tone || 'danger',
            ...(options.action ? { actionLabel: options.action.label, onAction: options.action.onClick } : {}),
        });
    }, [context]);
};

/** 将条件渲染的横幅提醒改为一次性弹窗：同一消息不重复弹出，清空后可再次提示，重试动作成功后再次失败会重新提示。 */
export const useAlertDialogEffect = (
    message: string | null | undefined,
    options?: { title?: string; tone?: 'primary' | 'danger'; action?: { label: string; onClick: () => void | Promise<void> } },
) => {
    const alertDialog = useAlertDialog();
    const lastMessageRef = useRef('');
    const optionsRef = useRef(options);
    optionsRef.current = options;
    useEffect(() => {
        const next = (message ?? '').trim();
        if (!next) {
            lastMessageRef.current = '';
            return;
        }
        if (lastMessageRef.current === next) return;
        lastMessageRef.current = next;
        const current = optionsRef.current;
        const action = current?.action;
        alertDialog(next, {
            ...(current?.title ? { title: current.title } : {}),
            ...(current?.tone ? { tone: current.tone } : {}),
            ...(action
                ? {
                    action: {
                        label: action.label,
                        onClick: () => {
                            lastMessageRef.current = '';
                            return action.onClick();
                        },
                    },
                }
                : {}),
        });
    }, [alertDialog, message]);
};

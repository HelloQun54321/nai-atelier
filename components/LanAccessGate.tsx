import { t, useLanguage } from '../services/i18n';
import React, { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { abortMobileThumbnailRequests } from '../services/mobileImageCache';
import { InlineSpinner } from './DesignSystem';

interface LanAccessGateProps {
  children: ReactNode;
}

type GateState = 'checking' | 'locked' | 'open' | 'error';

const LAN_STATUS_TIMEOUT_MS = 6_000;
const LAN_STATUS_RETRY_DELAY_MS = 400;
const LAN_STATUS_MAX_ATTEMPTS = 2;
const LAN_UNLOCK_TIMEOUT_MS = 10_000;

const fetchWithTimeout = async (input: string, init: RequestInit, timeoutMs: number, externalSignal?: AbortSignal): Promise<Response> => {
  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) throw new Error('电脑端服务暂时不可用');
    throw error;
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
};

export const LanAccessGate: React.FC<LanAccessGateProps> = ({ children }) => {
  useLanguage();
  const [state, setState] = useState<GateState>('checking');
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const checkAbortRef = useRef<AbortController | null>(null);

  const checkAccess = async () => {
    checkAbortRef.current?.abort();
    const controller = new AbortController();
    checkAbortRef.current = controller;
    let lastError: unknown = null;
    for (let attempt = 0; attempt < LAN_STATUS_MAX_ATTEMPTS; attempt++) {
      if (controller.signal.aborted) return;
      try {
        const response = await fetchWithTimeout('/api/lan/status', { cache: 'no-store' }, LAN_STATUS_TIMEOUT_MS, controller.signal);
        if (controller.signal.aborted) return;
        if (!response.ok) throw new Error('无法确认局域网访问状态');
        const result = await response.json() as { authorized?: boolean };
        if (controller.signal.aborted) return;
        setState(result.authorized ? 'open' : 'locked');
        return;
      } catch (error) {
        if (controller.signal.aborted) return;
        lastError = error;
        if (attempt + 1 < LAN_STATUS_MAX_ATTEMPTS) {
          await new Promise<void>(resolve => {
            const delayTimer = window.setTimeout(resolve, LAN_STATUS_RETRY_DELAY_MS);
            controller.signal.addEventListener('abort', () => { window.clearTimeout(delayTimer); resolve(); }, { once: true });
          });
        }
      }
    }
    if (controller.signal.aborted) return;
    setMessage(lastError instanceof Error && lastError.message ? lastError.message : '电脑端服务暂时不可用');
    setState('error');
  };

  useEffect(() => {
    void checkAccess();
    const requireAccess = () => {
      checkAbortRef.current?.abort();
      abortMobileThumbnailRequests();
      setPin('');
      setMessage('访问已失效，请重新输入密码');
      setState('locked');
    };
    window.addEventListener('nai-lan-access-required', requireAccess);
    return () => {
      checkAbortRef.current?.abort();
      window.removeEventListener('nai-lan-access-required', requireAccess);
    };
  }, []);

  useEffect(() => {
    if (state === 'locked') window.setTimeout(() => inputRef.current?.focus(), 80);
  }, [state]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^\d{4}$/.test(pin) || submitting) {
      setMessage('请输入完整的四位数字密码');
      return;
    }
    setSubmitting(true);
    setMessage('');
    try {
      const response = await fetchWithTimeout('/api/lan/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      }, LAN_UNLOCK_TIMEOUT_MS);
      const result = await response.json().catch(() => ({})) as { error?: string; attemptsRemaining?: number };
      if (!response.ok) {
        const suffix = typeof result.attemptsRemaining === 'number' && result.attemptsRemaining > 0
          ? `，还可尝试 ${result.attemptsRemaining} 次`
          : '';
        throw new Error(`${result.error || '验证失败'}${suffix}`);
      }
      setPin('');
      setState('open');
    } catch (error) {
      setPin('');
      setMessage(error instanceof Error ? error.message : '验证失败');
      window.setTimeout(() => inputRef.current?.focus(), 80);
    } finally {
      setSubmitting(false);
    }
  };

  if (state === 'open') return <>{children}</>;

  if (state === 'checking') {
    return (
      <div className="workspace-canvas flex min-h-[100dvh] items-center justify-center bg-gray-50 text-gray-600 dark:bg-gray-950 dark:text-gray-300">
        <InlineSpinner label={t("正在连接电脑端…")} className="text-sm" />
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="workspace-canvas flex min-h-[100dvh] items-center justify-center bg-gray-50 p-5 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
        <div className="appearance-panel w-full max-w-sm rounded-3xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 p-6 text-center shadow-2xl">
          <div className="text-3xl">⚠️</div>
          <h1 className="mt-3 text-xl font-bold">{t("无法连接电脑端")}</h1>
          <p className="mt-2 text-sm leading-6 text-gray-500 dark:text-gray-400">{t(message)}</p>
          <button onClick={() => { setState('checking'); void checkAccess(); }} className="mt-6 min-h-12 w-full rounded-xl bg-indigo-700 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90 dark:hover:from-indigo-500 dark:hover:to-violet-600 px-4 font-bold text-white hover:bg-indigo-600">{t("重新连接")}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="workspace-canvas flex min-h-[100dvh] items-center justify-center bg-gray-50 p-5 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <form onSubmit={submit} className="appearance-panel w-full max-w-sm rounded-3xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 p-6 shadow-2xl backdrop-blur md:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white text-2xl font-black shadow-lg">N</div>
          <div>
            <h1 className="text-xl font-bold">{t("局域网访问")}</h1>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{t("NAI Atelier · 电脑端数据")}</p>
          </div>
        </div>

        <p className="mt-7 text-sm leading-6 text-gray-600 dark:text-gray-300">{t("密码见电脑启动窗口 · 授权 30 天")}</p>

        <label className="mt-6 block text-xs font-medium text-gray-500 dark:text-gray-400" htmlFor="lan-access-pin">{t("四位数字密码")}</label>
        <input
          ref={inputRef}
          id="lan-access-pin"
          type="password"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={4}
          value={pin}
          onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
          className="mt-2 h-16 w-full rounded-2xl border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-950 px-5 text-center font-mono text-3xl tracking-[0.8em] text-gray-900 dark:text-gray-100 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/20"
          aria-describedby={message ? 'lan-access-message' : undefined}
        />

        <div id="lan-access-message" className={`min-h-8 pt-2 text-center text-sm ${message ? 'text-rose-600 dark:text-rose-400' : 'text-gray-500 dark:text-gray-400'}`}>
          {t(message)}
        </div>

        <button type="submit" disabled={submitting || pin.length !== 4} className="mt-2 min-h-14 w-full rounded-2xl bg-indigo-700 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90 dark:hover:from-indigo-500 dark:hover:to-violet-600 px-5 text-base font-bold text-white shadow-lg shadow-indigo-950/40 transition hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-40">
          {submitting ? t("正在验证…") : t("进入项目")}
        </button>
        <p className="mt-5 text-center text-meta leading-5 text-gray-500 dark:text-gray-400">{t("输错 5 次暂停 1 分钟；勿开放公网。")}</p>
      </form>
    </div>
  );
};

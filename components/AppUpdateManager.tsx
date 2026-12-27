import { t, useLanguage, getLanguage } from '../services/i18n';
import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, RefreshCw, Sparkles } from 'lucide-react';
import { useConfirmDialog } from './ConfirmDialog';
import { InfoPopover } from './InfoPopover';
import { AppUpdateState, desktopUpdateBridge, preserveUpdateDrafts, clearUpdateDrafts } from '../services/appUpdate';
import { RELEASE_PAGE } from '../services/appReleases.mjs';
import {
  CHANNEL_LABELS,
  checkAppUpdate,
  markAppUpdateSeen,
  setAppUpdateAllowPrerelease,
  syncDesktopBridgeUpdateState,
  useAppUpdateNotice,
} from '../services/appUpdateNotifier';
import { SETTINGS_BTN_NEUTRAL, SETTINGS_BTN_PRIMARY, SettingsCardHeader, SettingsDisclosure } from './SettingsUI';

export const AppUpdateManager: React.FC = () => {
  useLanguage();
  const bridge = desktopUpdateBridge();
  const confirm = useConfirmDialog();
  const notice = useAppUpdateNotice();
  const [desktopState, setDesktopState] = useState<AppUpdateState>({
    phase: 'idle',
    currentVersion: __APP_VERSION__,
    version: '',
    progress: 0,
    allowPrerelease: true,
    message: '',
    releaseNotes: '',
  });

  useEffect(() => {
    if (!bridge) return;
    let active = true;
    const update = (next: AppUpdateState) => {
      if (!active) return;
      setDesktopState(next);
      syncDesktopBridgeUpdateState(next);
    };
    const unsubscribe = bridge.onStatus(update);
    void bridge.status().then(update).catch(() => {});
    return () => { active = false; unsubscribe(); };
  }, [bridge]);

  useEffect(() => {
    if (notice.hasUnreadUpdate && notice.latestVersion) {
      markAppUpdateSeen(notice.latestVersion);
    }
  }, [notice.hasUnreadUpdate, notice.latestVersion]);

  const state: AppUpdateState = bridge
    ? desktopState
    : {
      phase: notice.phase,
      currentVersion: __APP_VERSION__,
      version: notice.latestVersion,
      progress: 0,
      allowPrerelease: notice.allowPrerelease,
      message: notice.errorMessage,
      releaseNotes: notice.releaseNotes,
    };

  const busy = ['checking', 'downloading', 'installing'].includes(state.phase);

  const action = async (kind: 'check' | 'download' | 'install') => {
    try {
      if (kind === 'install' && !await confirm({ rememberKey: 'app.install-update', rememberScope: state.version, title: '重启并安装更新？', message: '工坊将暂时退出，手机连接会中断。当前任务需先完成；个人数据保留。', confirmLabel: '重启并安装' })) return;
      if (bridge) {
        if (kind === 'install') preserveUpdateDrafts();
        const next = await bridge[kind]();
        setDesktopState(next);
        syncDesktopBridgeUpdateState(next);
        return;
      }
      await checkAppUpdate({ silent: false, force: true });
    } catch (error) {
      if (kind === 'install') { try { clearUpdateDrafts(); } catch { /* 存储不可用 */ } }
      if (bridge) {
        setDesktopState(previous => ({ ...previous, phase: previous.phase === 'downloaded' ? 'downloaded' : 'error', message: error instanceof Error ? error.message : '更新失败，请稍后重试' }));
      }
    }
  };

  const button = SETTINGS_BTN_PRIMARY;
  const status = state.phase === 'checking'
    ? '正在检查…'
    : state.phase === 'latest'
      ? '当前渠道没有更新版本'
      : state.phase === 'downloading'
        ? `正在下载 ${state.progress}%`
        : state.phase === 'downloaded'
          ? `v${state.version} 已下载`
          : state.phase === 'installing'
            ? '正在退出工坊并安装…'
            : state.version
              ? `可用版本 v${state.version}`
              : '';

  const channelLabel = CHANNEL_LABELS[bridge ? 'exe' : notice.channel];
  const updateGuidance = notice.channel.startsWith('mac-')
    ? 'macOS 版从下载页获取新版本，拖入「应用程序」覆盖旧版即可；个人数据保留。'
    : notice.channel === 'apk'
      ? '请前往下载页获取最新 Android APK 安装包并覆盖安装，本地创作数据保留。'
      : '请在电脑更新工坊：安装版使用应用内入口；源码版退出服务后，双击项目中的「更新 NAI Atelier.bat」。';

  const publishedDateLabel = (() => {
    if (!notice.publishedAt) return '';
    const time = Date.parse(notice.publishedAt);
    return Number.isFinite(time) ? new Date(time).toLocaleDateString(getLanguage()) : '';
  })();

  const hasAvailableUpdate = Boolean(state.version && ['available', 'downloaded'].includes(state.phase));

  return (
    <div className="space-y-3">
      <SettingsCardHeader
        title={t('应用更新')}
        headingLevel={4}
        icon={<RefreshCw />}
        badge={
          <span className="inline-flex items-center gap-1.5">
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-micro font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">v{state.currentVersion}</span>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-micro font-semibold text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">{t(channelLabel)}</span>
            {!bridge && <InfoPopover label={t('更新方式')} content={t(updateGuidance)} />}
          </span>
        }
        action={
          <>
            <button type="button" data-appearance="control" data-tone="primary" className={button} disabled={busy || state.phase === 'downloaded'} onClick={() => void action('check')}><RefreshCw className={`h-3.5 w-3.5 ${state.phase === 'checking' ? 'animate-spin' : ''}`} />{t('检查更新')}</button>
            {bridge && state.version && ['available', 'error'].includes(state.phase) && <button type="button" data-appearance="control" data-tone="primary" className={button} onClick={() => void action('download')}><Download className="h-3.5 w-3.5" />{t('下载更新')}</button>}
            {bridge && state.phase === 'downloaded' && <button type="button" data-appearance="control" data-tone="primary" className={button} onClick={() => void action('install')}>{t('重启并安装')}</button>}
            {!bridge && notice.channel === 'apk' && notice.downloadUrl && hasAvailableUpdate && (
              <a href={notice.downloadUrl} target="_blank" rel="noreferrer" data-appearance="control" data-tone="primary" className={button}><Download className="h-3.5 w-3.5" />{t('下载 APK')}</a>
            )}
            <a href={notice.channel.startsWith('mac-') && hasAvailableUpdate ? `${RELEASE_PAGE}/tag/v${notice.latestVersion}` : RELEASE_PAGE} target="_blank" rel="noreferrer" data-appearance="control" data-tone="neutral" className={SETTINGS_BTN_NEUTRAL}><ExternalLink className="h-3.5 w-3.5" />{t('下载页')}</a>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label title={t('仅检查已发布版本，勾选后包含预发布')} className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap text-xs text-gray-600 dark:text-gray-300">
          <input
            type="checkbox"
            checked={state.allowPrerelease}
            disabled={busy || state.phase === 'downloaded'}
            onChange={async event => {
              const value = event.target.checked;
              try {
                if (bridge) {
                  const next = await bridge.channel(value);
                  setDesktopState(next);
                  syncDesktopBridgeUpdateState(next);
                } else {
                  setAppUpdateAllowPrerelease(value);
                }
              } catch (error) {
                if (bridge) {
                  setDesktopState(previous => ({ ...previous, message: error instanceof Error ? error.message : '设置保存失败' }));
                }
              }
            }}
            className="h-4 w-4 accent-indigo-600"
          />
          {t('接收预发布版本')}
        </label>
        {status && <span role="status" className="text-xs text-gray-500 dark:text-gray-400">{t(status)}</span>}
      </div>

      {state.phase === 'downloading' && <progress aria-label={t('更新下载进度')} value={state.progress} max={100} className="h-2 w-full accent-indigo-600" />}
      {state.message && <p role="alert" className="text-xs text-red-600 dark:text-red-300">{t(state.message)}</p>}

      {hasAvailableUpdate && state.releaseNotes ? (
        <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('发现新版本 v{0}', [state.version])}</span>
            </span>
            {publishedDateLabel && <span className="text-[11px] text-gray-500 dark:text-gray-400">{publishedDateLabel}</span>}
          </div>
          <p className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap text-xs leading-5 text-gray-700 dark:text-gray-200">
            {state.releaseNotes}
          </p>
        </div>
      ) : state.releaseNotes ? (
        <SettingsDisclosure summary={t('更新说明')} className="text-xs text-gray-500 dark:text-gray-400">
          <p className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap leading-5">{state.releaseNotes}</p>
        </SettingsDisclosure>
      ) : null}
    </div>
  );
};

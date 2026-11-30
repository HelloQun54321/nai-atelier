import { useConfirmDialog } from './ConfirmDialog';
import { InlineSpinner } from './DesignSystem';
import {
  SETTINGS_BTN_NEUTRAL,
  SETTINGS_BTN_PRIMARY,
  SETTINGS_INPUT_CLASS,
  SETTINGS_SUBPANEL_CLASS,
  SettingsCardHeader,
} from './SettingsUI';
import { t, useLanguage, getLanguage } from '../services/i18n';
import { getStorageLocationStatus, pickStorageDirectory } from '../services/storageLocations';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  BackupRecord,
  BackupStatus,
  formatBackupDate,
  formatBytes,
  getLocalBackupStatus,
  openLocalBackupFolder,
  saveLocalBackupConfig,
  startLocalBackup,
  deleteLocalBackup,
} from '../services/localBackup';
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Pencil,
  ExternalLink,
  Folder,
  FolderArchive,
  FolderOpen,
  HardDrive,
  Loader2,
  Play,
  Trash2,
  AlertCircle,
} from 'lucide-react';

interface DataBackupManagerProps {
  notify: (message: string, type?: 'success' | 'error') => void;
}

export const DataBackupManager: React.FC<DataBackupManagerProps> = ({ notify }) => {
  useLanguage();
  const confirmAction = useConfirmDialog();
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [backupLabel, setBackupLabel] = useState('');
  const [isEditingTargetDir, setIsEditingTargetDir] = useState(false);
  const [customTargetDir, setCustomTargetDir] = useState('');
  const [canBrowse, setCanBrowse] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [isHistoryExpanded, setIsHistoryExpanded] = useState(false);
  const [deletingName, setDeletingName] = useState<string | null>(null);
  const hasObservedStatusRef = useRef(false);
  const lastNotifiedFinishedAtRef = useRef<string | null>(null);
  const fetchInFlightRef = useRef(false);
  const fetchSeqRef = useRef(0);

  useEffect(() => {
    let active = true;
    void getStorageLocationStatus().then(value => { if (active) setCanBrowse(value.canManage); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const browseTarget = async () => {
    setBrowsing(true);
    try {
      const selected = await pickStorageDirectory('backup');
      if (!selected.cancelled) setCustomTargetDir(selected.path);
    } catch (reason) { notify(reason instanceof Error ? reason.message : '选择文件夹失败', 'error'); }
    finally { setBrowsing(false); }
  };

  const fetchStatus = useCallback(async (fromPoll = false) => {
    if (fromPoll && fetchInFlightRef.current) return;
    const seq = ++fetchSeqRef.current;
    fetchInFlightRef.current = true;
    setLoading(true);
    try {
      const data = await getLocalBackupStatus();
      if (seq !== fetchSeqRef.current) return;
      setStatus(data);
      setError('');
      if (!isEditingTargetDir) {
        setCustomTargetDir(data.targetDir);
      }

      // 首次观测只记录基线，避免每次打开设置页把历史结果误报为刚刚完成；后续仅在 finishedAt 变化时提示一次
      const isInitialObservation = !hasObservedStatusRef.current;
      hasObservedStatusRef.current = true;
      if (isInitialObservation) {
        lastNotifiedFinishedAtRef.current = data.finishedAt || null;
      } else if (data.finishedAt && data.finishedAt !== lastNotifiedFinishedAtRef.current) {
        lastNotifiedFinishedAtRef.current = data.finishedAt;
        if (data.phase === 'completed') {
          const count = data.lastBackup?.fileCount || data.progress.totalFiles;
          const bytes = data.lastBackup?.totalBytes || data.progress.totalBytes;
          notify(`数据备份完成！已备份 ${count} 个文件（${formatBytes(bytes)}）`, 'success');
        } else if (data.phase === 'error') {
          notify(`数据备份失败：${data.error || '未知错误'}`, 'error');
        }
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      const msg = err instanceof Error ? err.message : '无法读取备份状态';
      setError(msg);
    } finally {
      if (seq === fetchSeqRef.current) {
        fetchInFlightRef.current = false;
        setLoading(false);
      }
    }
  }, [isEditingTargetDir, notify]);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  // 运行中时以高频 1 秒轮询进度，空闲时低频 6 秒轮询
  useEffect(() => {
    const isRunning = Boolean(status?.running);
    const interval = isRunning ? 1000 : 6000;
    const timer = window.setInterval(() => {
      void fetchStatus(true);
    }, interval);
    return () => window.clearInterval(timer);
  }, [status?.running, fetchStatus]);

  const handleStartBackup = async () => {
    try {
      setError('');
      const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
      await startLocalBackup({
        label: backupLabel.trim(),
        appVersion,
      });
      notify('备份任务已启动，正在复制 local-data...', 'success');
      setBackupLabel('');
      await fetchStatus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '启动备份失败';
      setError(msg);
      notify(msg, 'error');
    }
  };

  const handleSaveTargetDir = async () => {
    const trimmed = customTargetDir.trim();
    if (!trimmed) {
      notify('目标目录路径不能为空', 'error');
      return;
    }
    try {
      await saveLocalBackupConfig({ targetDir: trimmed });
      setIsEditingTargetDir(false);
      notify('备份目标目录已更新', 'success');
      await fetchStatus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '保存目标目录失败';
      notify(msg, 'error');
    }
  };

  const handleOpenFolder = async (path?: string) => {
    try {
      await openLocalBackupFolder(path);
      notify('已在系统文件管理器中打开备份位置', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '无法打开目录';
      notify(msg, 'error');
    }
  };

  const handleDeleteBackup = async (name: string) => {
    if (!await confirmAction({ rememberKey: 'backup.delete', rememberScope: status?.targetDir, title: '确认永久删除此备份', message: name, confirmLabel: '确认删除', tone: 'danger' })) return;
    setDeletingName(name);
    try {
      await deleteLocalBackup(name);
      notify(`已删除备份存档：${name}`, 'success');
      await fetchStatus();
    } catch (err: any) {
      notify(`删除备份失败：${err?.message || '未知错误'}`);
    } finally {
      setDeletingName(null);
    }
  };

  if (!status) return <div className="relative space-y-3">
    <h4 className="font-semibold text-gray-900 dark:text-white">{t("重要数据备份")}</h4>
    {error && <p role="alert" className="text-xs text-red-600 dark:text-red-300">{t(error)} <button type="button" disabled={loading} data-appearance="control" data-tone="neutral" onClick={() => void fetchStatus()} className="mobile-touch rounded-lg px-3 text-xs font-bold text-indigo-600 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-indigo-300 dark:hover:bg-indigo-950/40">{t("重试")}</button></p>}
    {loading && <InlineSpinner label={t("正在读取…")} className="pointer-events-none absolute right-0 top-0 h-6 text-xs" />}
  </div>;

  const isRunning = Boolean(status.running);
  const progress = status?.progress || { copiedFiles: 0, totalFiles: 0, copiedBytes: 0, totalBytes: 0, currentItem: '', percent: 0 };
  const sourceStats = status?.sourceStats || { fileCount: 0, totalBytes: 0 };
  const backups = status?.backups || [];

  return (
    <div className="space-y-4">
      {/* 头部概述与源数据指标 */}
      <SettingsCardHeader
        title={t("重要数据备份")}
        headingLevel={4}
        icon={<Archive />}
        badge={isRunning ? (
          <span className="flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-meta font-bold text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">
            <Loader2 className="h-3 w-3 animate-spin" />
            {t("正在备份")}
          </span>
        ) : undefined}
        description={t("含密钥，请妥善保管备份。")}
        action={
          <button
            type="button"
            onClick={() => void handleOpenFolder(status?.targetDir)}
            data-appearance="control" data-tone="neutral"
            className={SETTINGS_BTN_NEUTRAL}
            title={t("在系统文件管理器中打开备份总目录")}
          >
            <FolderOpen className="h-3.5 w-3.5 text-indigo-500" />
            {t("打开备份文件夹")}
          </button>
        }
      />

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-xs text-red-600 dark:bg-red-950/30 dark:text-red-300">
          <AlertCircle className="h-4 w-4 flex-none" />
          <span>{t(error)}</span>
          <button type="button" disabled={loading} data-appearance="control" data-tone="neutral" onClick={() => void fetchStatus()} className="mobile-touch flex-none rounded-lg px-3 text-xs font-bold text-indigo-600 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-indigo-300 dark:hover:bg-indigo-950/40">{t("重试")}</button>
        </div>
      )}

      {/* 源数据与目标位置卡片 */}
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {/* 源数据 */}
        <div className="appearance-group min-w-0 rounded-xl border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-700/80 dark:bg-gray-800/40">
          <div className="flex items-center justify-between text-xs font-medium text-gray-500 dark:text-gray-400">
            <span className="flex items-center gap-1.5">
              <HardDrive className="h-3.5 w-3.5 text-indigo-500" />
              {t("当前本地源数据 (local-data)")}</span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-lg font-bold tabular-nums text-gray-800 dark:text-gray-100">
              {formatBytes(sourceStats.totalBytes)}
            </span>
            <span className="text-xs text-gray-500 dark:text-gray-400">{t("· {0} 个文件", [sourceStats.fileCount.toLocaleString(getLanguage())])}</span>
          </div>
          <p className="mt-1 truncate font-mono text-micro text-gray-400 dark:text-gray-500" title={status?.sourceDir}>
            {status?.sourceDir || 'local-data'}
          </p>
        </div>

        {/* 目标目录 */}
        <div className="appearance-group min-w-0 rounded-xl border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-700/80 dark:bg-gray-800/40">
          <div className="flex items-center justify-between text-xs font-medium text-gray-500 dark:text-gray-400">
            <span className="flex items-center gap-1.5">
              <Archive className="h-3.5 w-3.5 text-indigo-500" />
              {t("备份目标目录")}</span>
            {!isEditingTargetDir && (
              <button
                type="button"
                onClick={() => setIsEditingTargetDir(true)}
                data-appearance="control" data-tone="neutral"
                aria-label={t("修改路径")} title={t("修改路径")}
                className="mobile-touch rounded-lg px-2 py-1 text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
              >
                <Pencil className="h-3.5 w-3.5" /></button>
            )}
          </div>

          {isEditingTargetDir ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={customTargetDir}
                onChange={e => setCustomTargetDir(e.target.value)}
                aria-label={t('备份目标目录')}
                className="min-w-0 w-full rounded-lg border border-indigo-400 bg-white px-2 py-2 text-xs font-mono text-gray-800 outline-none dark:border-indigo-500 dark:bg-gray-900 dark:text-gray-100"
                placeholder="D:\NaiPromptManager-Backups"
              />
              {canBrowse && <button type="button" disabled={browsing} data-appearance="control" data-tone="neutral" onClick={() => void browseTarget()} className="mobile-touch inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-2 text-xs text-gray-600 transition disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-300"><FolderOpen className="h-3.5 w-3.5" />{browsing ? t('选择中…') : t('浏览文件夹')}</button>}
              <button
                type="button"
                disabled={browsing}
                onClick={handleSaveTargetDir}
                data-appearance="control" data-tone="save"
                className="mobile-touch min-h-9 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t("保存")}</button>
              <button
                type="button"
                disabled={browsing}
                onClick={() => {
                  setIsEditingTargetDir(false);
                  setCustomTargetDir(status?.targetDir || '');
                }}
                data-appearance="control" data-tone="neutral"
                className="mobile-touch min-h-9 rounded-lg border border-gray-200 px-3 text-xs text-gray-500 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-400"
              >
                {t("取消")}</button>
            </div>
          ) : (
            <>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="truncate text-sm font-bold font-mono text-gray-800 dark:text-gray-100" title={status?.targetDir}>
                  {status?.targetDir || 'D:\\NaiPromptManager-Backups'}
                </span>
              </div>
              <p className="mt-1 flex items-center gap-1 text-micro text-gray-400 dark:text-gray-500">
                {status?.targetDirExists ? (
                  <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" />
                    {t("目录已就绪（含 ")}{backups.length} {t(" 个历史备份）")}</span>
                ) : (
                  <span>{t("首次备份时将自动创建该目录")}</span>
                )}
              </p>
            </>
          )}
        </div>
      </div>

      {/* 备份操作控制台 */}
      <div className={`${SETTINGS_SUBPANEL_CLASS} p-3.5`}>
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={backupLabel}
              onChange={e => setBackupLabel(e.target.value)}
              disabled={isRunning}
              maxLength={30}
              placeholder={t("可选备注名（例如：升级前备份 / 阶段归档）")}
              className={SETTINGS_INPUT_CLASS}
            />
          </div>
          <button
            type="button"
            onClick={handleStartBackup}
            disabled={isRunning}
            data-appearance="control" data-tone="primary"
            className={SETTINGS_BTN_PRIMARY}
          >
            {isRunning ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{t("正在备份中…")}</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>{t("立即完整备份")}</span>
              </>
            )}
          </button>
        </div>

        {/* 动态进度条 */}
        {isRunning && (
          <div className="mt-4 space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 dark:border-indigo-900/50 dark:bg-indigo-950/30">
            <div className="flex items-center justify-between text-xs font-bold text-indigo-700 dark:text-indigo-300">
              <span className="flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {status.phase === 'scanning'
                  ? t("正在扫描待备份文件…")
                  : progress.percent < 100
                    ? t("正在复制文件 ({0}%)", [progress.percent])
                    : t("正在写入元数据与校验...")}
              </span>
              <span className="tabular-nums">{t("{0} / {1} 文件{2}{3} / {4}", [progress.copiedFiles.toLocaleString(getLanguage()), progress.totalFiles.toLocaleString(getLanguage()), ' · ', formatBytes(progress.copiedBytes), formatBytes(progress.totalBytes)])}</span>
            </div>

            {/* 进度条轨道 */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-indigo-200/60 dark:bg-indigo-900/60">
              <div
                className="h-full rounded-full bg-indigo-700 transition-all duration-300 ease-out dark:bg-indigo-400"
                style={{ width: `${progress.percent}%` }}
              />
            </div>

            {progress.currentItem && (
              <p className="truncate font-mono text-micro text-gray-500 dark:text-gray-400" title={progress.currentItem}>{t("正在处理: {0}", [progress.currentItem])}</p>
            )}
          </div>
        )}

        {/* 最近一次后台备份失败提示 */}
        {!isRunning && status.phase === 'error' && status.error && (
          <div role="alert" className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs text-red-600 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            <AlertCircle className="h-4 w-4 flex-none" />
            <span className="min-w-0 break-all">{t("数据备份失败：{0}", [status.error])}</span>
          </div>
        )}
      </div>

      {/* 历史备份列表 */}
      <div className="appearance-group rounded-xl border border-gray-200 bg-gray-50/60 dark:border-gray-700 dark:bg-gray-800/40">
        <button
          type="button"
          onClick={() => setIsHistoryExpanded(expanded => !expanded)}
          className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-gray-100/60 dark:hover:bg-gray-800/80"
        >
          <div className="flex items-center gap-2">
            <FolderArchive className="h-4 w-4 text-indigo-500" />
            <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
              {t("历史备份存档")}</span>
            <span className="rounded-full bg-gray-200/80 px-2 py-0.5 text-micro font-bold text-gray-600 dark:bg-gray-700 dark:text-gray-300">{t("{0} 个", [backups.length])}</span>
          </div>
          <div className="flex items-center gap-1 text-xs text-gray-400">
            <span>{isHistoryExpanded ? t("收起列表") : t("展开查看")}</span>
            {isHistoryExpanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </div>
        </button>

        {isHistoryExpanded && (
          <div className="border-t border-gray-200 p-3 dark:border-gray-700">
            {backups.length === 0 ? (
              <div className="py-6 text-center text-xs text-gray-400 dark:text-gray-500">
                {t("暂无备份")}</div>
            ) : (
              <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                {backups.map(backup => {
                  const isZip = backup.type === 'zip';
                  return (
                    <div
                      key={backup.name}
                      className="appearance-group flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-2.5 text-xs transition hover:border-indigo-300 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-indigo-700"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-300">
                          {isZip ? <Archive className="h-4 w-4" /> : <Folder className="h-4 w-4" />}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-bold font-mono text-gray-800 dark:text-gray-100" title={backup.name}>
                              {backup.name}
                            </span>
                            {backup.label && (
                              <span className="flex-none rounded bg-indigo-50 px-1.5 py-0.5 text-micro font-medium text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">
                                {t(backup.label)}
                              </span>
                            )}
                            {isZip && (
                              <span className="flex-none rounded bg-amber-50 px-1.5 py-0.5 text-micro font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                {t("ZIP 压缩包")}</span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-meta text-gray-400">
                            <span>{formatBackupDate(backup.createdAt)}</span>
                            <span>·</span>
                            <span>{formatBytes(backup.totalBytes)}</span>
                            {backup.fileCount > 0 && (
                              <>
                                <span>·</span>
                                <span>{t("{0} 文件", [backup.fileCount.toLocaleString(getLanguage())])}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-none items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleOpenFolder(backup.path)}
                              data-appearance="control" data-tone="neutral"
                              className="appearance-group mobile-touch flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 text-meta font-medium text-gray-600 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:border-indigo-600 dark:hover:text-indigo-300"
                              title={t("在文件资源管理器中打开此备份")}
                            >
                              <ExternalLink className="h-3 w-3" />
                              {t("定位")}</button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteBackup(backup.name)}
                              disabled={Boolean(deletingName) || isRunning}
                              data-appearance="control" data-tone="danger"
                              className="mobile-touch flex items-center gap-1 rounded-lg border border-transparent px-2.5 py-1 text-meta font-medium text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/30"
                              title={t("删除此备份存档（释放 {0}）", [formatBytes(backup.totalBytes)])}
                            >
                              {deletingName === backup.name ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                              {t("删除")}</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

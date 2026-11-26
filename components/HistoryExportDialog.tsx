import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, FolderOpen, LoaderCircle, Square } from 'lucide-react';
import { t, useLanguage } from '../services/i18n';
import { localHistory } from '../services/localHistory';
import type { HistoryBrowseQuery } from '../services/historyBrowse';
import {
  getExportLocation,
  openBatchExportSession,
  openExportDirectory,
  type BatchExportSession,
  type ExportLocation,
} from '../services/exportLocation';
import {
  useCleanSharedImages,
  useImageDownloadFormat,
} from '../services/imageSharing';
import {
  batchDownloadImages,
  formatBatchExportSummary,
  formatTimestampFilename,
  notifyBatchExportResult,
  type BatchDownloadProgress,
  type BatchDownloadResult,
} from '../services/batchImageDownload';
import type { NotifyFn } from './Layout';
import { CloseButton, ToolbarButton } from './DesignSystem';
import { FilterToggleButton, TOOLBAR_LABEL_CLASS } from './ToolbarPopover';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { useMobileHistoryLayer } from './MobileUI';
import { isTopmostModal, useModalA11y } from './useModalA11y';

interface Props {
  open: boolean;
  onClose: () => void;
  currentQuery: HistoryBrowseQuery;
  filteredCount: number;
  filteredOrderIds?: string[];
  notify: NotifyFn;
}

const hasActiveBrowseFilter = (query: HistoryBrowseQuery) => Boolean(
  query.favoriteOnly
  || query.from !== undefined
  || query.to !== undefined
  || query.model
  || query.operation
  || query.source
  || query.search?.trim(),
);

const OptionCheckButton: React.FC<{
  checked: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ checked, disabled, onClick, children }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    disabled={disabled}
    onClick={onClick}
    className={`mobile-touch flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
      checked
        ? 'border-indigo-500/45 bg-indigo-50/70 text-gray-900 dark:border-indigo-400/40 dark:bg-indigo-500/12 dark:text-gray-100'
        : 'border-gray-200 bg-transparent text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-400 dark:hover:bg-gray-800/60'
    }`}
  >
    <span
      aria-hidden="true"
      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition ${
        checked
          ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-400 dark:bg-indigo-500'
          : 'border-gray-300 bg-transparent dark:border-gray-600'
      }`}
    >
      {checked && <Check className="h-3 w-3 stroke-[3]" />}
    </span>
    <span className="min-w-0 truncate">{children}</span>
  </button>
);

export const HistoryExportDialog: React.FC<Props> = props => {
  if (!props.open) return null;
  return (
    <ImagePreviewPortal>
      <HistoryExportDialogContent {...props} />
    </ImagePreviewPortal>
  );
};

const HistoryExportDialogContent: React.FC<Props> = ({
  onClose,
  currentQuery,
  filteredCount,
  filteredOrderIds,
  notify,
}) => {
  useLanguage();
  const cleanShared = useCleanSharedImages();
  const downloadFormat = useImageDownloadFormat();
  const isFiltered = hasActiveBrowseFilter(currentQuery);

  const [scope, setScope] = useState<'filtered' | 'all'>(isFiltered ? 'filtered' : 'all');
  const [allCount, setAllCount] = useState<number | null>(isFiltered ? null : filteredCount);
  const [groupByDate, setGroupByDate] = useState(true);
  const [skipExisting, setSkipExisting] = useState(true);
  const [locationState, setLocationState] = useState<ExportLocation | null>(null);
  const [customSession, setCustomSession] = useState<BatchExportSession | null>(null);
  const [pickingDir, setPickingDir] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'loading' | 'exporting' | 'done'>('idle');
  const [loadingCount, setLoadingCount] = useState<{ loaded: number; total: number } | null>(null);
  const [progress, setProgress] = useState<BatchDownloadProgress | null>(null);
  const [result, setResult] = useState<BatchDownloadResult | null>(null);
  const [error, setError] = useState('');
  const [openingDir, setOpeningDir] = useState(false);

  const busy = phase === 'loading' || phase === 'exporting';
  const busyRef = useRef(false);
  busyRef.current = busy;
  const customSessionRef = useRef<BatchExportSession | null>(null);
  customSessionRef.current = customSession;
  const abortRef = useRef<AbortController | null>(null);
  const dialogRef = useModalA11y<HTMLDivElement>(true);
  const requestClose = useMobileHistoryLayer(true, () => {
    if (busyRef.current) return false;
    onClose();
  }, 'history-export');

  useEffect(() => () => {
    void customSessionRef.current?.close();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.defaultPrevented && event.key === 'Escape' && isTopmostModal(dialogRef.current)) {
        event.preventDefault();
        if (!busyRef.current) requestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialogRef, requestClose]);

  useEffect(() => {
    let active = true;
    void getExportLocation().then(state => { if (active) setLocationState(state); }).catch(() => {});
    if (isFiltered) {
      void localHistory.getCount().then(count => { if (active) setAllCount(count); }).catch(() => {});
    }
    return () => { active = false; };
  }, [isFiltered]);

  const supportsDirectoryExport = Boolean(
    customSession && customSession.kind !== 'zip'
    || (locationState && (
      locationState.platform === 'desktop'
      || locationState.platform === 'local'
      || (locationState.platform === 'browser' && locationState.mode !== 'system')
    )),
  );

  const canPickCustomDir = Boolean(locationState?.canPickDirectory && locationState.platform !== 'android');

  /** 当前有效展示与打开的目标路径：优先使用本次在弹窗里临时选定或刚写入的目录，保持上下一致。 */
  const openableDirectory = useMemo(() => {
    if (customSession?.kind === 'local-dir' && customSession.directory) return customSession.directory;
    if (result?.mode === 'local-dir' && result.directory) return result.directory;
    if (!locationState || (locationState.platform !== 'desktop' && locationState.platform !== 'local')) return '';
    if (locationState.mode === 'directory' && locationState.directory) return locationState.directory;
    if (locationState.mode === 'system' && locationState.systemDirectory) return locationState.systemDirectory;
    return '';
  }, [customSession, locationState, result]);

  const targetCount = scope === 'filtered' ? filteredCount : (allCount ?? filteredCount);

  const formatSummary = useMemo(() => {
    if (downloadFormat === 'json') return t('生成信息 JSON');
    if (cleanShared) return t('分享版 PNG（已开启元数据清洗）');
    return t('原始 PNG');
  }, [cleanShared, downloadFormat]);

  const locationSummary = useMemo(() => {
    if (customSession?.directory) return customSession.directory;
    if (result?.mode === 'local-dir' && result.directory) return result.directory;
    if (!locationState) return t('读取导出位置…');
    if (locationState.platform === 'android') return t('打包为 ZIP 下载');
    if (locationState.platform === 'browser') {
      if (locationState.mode === 'directory' && locationState.directory) return t('目录：{0}', [locationState.directory]);
      if (locationState.mode === 'ask') return t('开始导出时选择文件夹');
      return t('打包为 ZIP 下载');
    }
    if (locationState.mode === 'directory' && locationState.directory) return locationState.directory;
    if (locationState.mode === 'ask') return t('开始导出时选择文件夹');
    if (locationState.systemDirectory) return locationState.systemDirectory;
    return locationState.canPickDirectory ? t('开始导出时选择文件夹') : t('打包为 ZIP 下载');
  }, [customSession, locationState, result]);

  const handleChangeDirectory = async () => {
    if (busyRef.current || pickingDir) return;
    setPickingDir(true);
    setError('');
    try {
      const next = await openBatchExportSession({ forcePick: true });
      if (next.kind === 'zip') return;
      const previous = customSessionRef.current;
      setCustomSession(next);
      setResult(null);
      if (phase === 'done') setPhase('idle');
      if (previous) void previous.close();
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setError(cause instanceof Error ? cause.message : t('选择文件夹失败'));
    } finally {
      setPickingDir(false);
    }
  };

  const startExport = async () => {
    if (busyRef.current || pickingDir) return;
    setError('');
    setResult(null);
    setProgress(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase('loading');
    setLoadingCount(null);

    try {
      let orderIds: string[];
      if (scope === 'filtered' && filteredOrderIds?.length) {
        orderIds = [...filteredOrderIds];
      } else {
        const query: HistoryBrowseQuery = scope === 'filtered' ? currentQuery : { sort: 'newest' };
        const order = await localHistory.getBrowseOrder(query);
        if (controller.signal.aborted) {
          setPhase('idle');
          return;
        }
        orderIds = order.ids;
      }

      if (!orderIds.length) {
        setError(t('没有可导出的历史图片'));
        setPhase('idle');
        return;
      }

      const records = [];
      const chunkSize = 100;
      for (let offset = 0; offset < orderIds.length; offset += chunkSize) {
        if (controller.signal.aborted) {
          setPhase('idle');
          return;
        }
        const batch = await localHistory.getItemsByIds(orderIds.slice(offset, offset + chunkSize));
        records.push(...batch);
        setLoadingCount({ loaded: Math.min(orderIds.length, offset + chunkSize), total: orderIds.length });
      }

      if (!records.length) {
        setError(t('没有可导出的历史图片'));
        setPhase('idle');
        return;
      }

      setPhase('exporting');
      const items = records.map(item => ({
        id: item.id,
        imageUrl: item.imageUrl,
        filename: formatTimestampFilename(item.createdAt),
        createdAt: item.createdAt,
        generationData: {
          prompt: item.prompt,
          negativePrompt: item.negativePrompt,
          params: item.params,
        },
      }));

      const exportResult = await batchDownloadImages(items, {
        archivePrefix: 'NAI-历史导出',
        groupByDate,
        skipExisting: supportsDirectoryExport && skipExisting,
        session: customSessionRef.current ?? undefined,
        forceBatchForSingle: true,
        clean: cleanShared,
        format: downloadFormat,
        signal: controller.signal,
        onProgress: next => setProgress(next),
      });

      setResult(exportResult);
      setPhase('done');
      notifyBatchExportResult(exportResult, notify);
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') {
        setPhase('idle');
        return;
      }
      const message = cause instanceof Error ? cause.message : t('导出失败，请重试');
      setError(message);
      setPhase('idle');
    } finally {
      abortRef.current = null;
      setLoadingCount(null);
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleOpenDirectory = async () => {
    if (!openableDirectory || openingDir) return;
    setOpeningDir(true);
    try {
      await openExportDirectory({ directory: openableDirectory });
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : t('无法打开导出文件夹'), 'error');
    } finally {
      setOpeningDir(false);
    }
  };

  const percent = progress && progress.total > 0
    ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
    : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('导出历史图片')}
      className="fixed inset-0 z-[1250] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={event => { if (event.target === event.currentTarget && !busy) requestClose(); }}
    >
      <div
        ref={dialogRef}
        className="appearance-panel flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900"
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3.5 dark:border-gray-800">
          <h3 className="flex items-center gap-2 text-base font-bold text-gray-900 dark:text-white">
            <Download className="h-4 w-4 text-indigo-500" />
            {t('导出历史图片')}
          </h3>
          {!busy && <CloseButton label={t('关闭')} onClick={requestClose} />}
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-4 text-sm">
          <div className="space-y-1.5">
            <div className={TOOLBAR_LABEL_CLASS}>{t('导出范围')}</div>
            {isFiltered ? (
              <div className="grid grid-cols-2 gap-2">
                <FilterToggleButton
                  active={scope === 'filtered'}
                  disabled={busy}
                  onClick={() => setScope('filtered')}
                >
                  {t('当前筛选 ({0})', [filteredCount])}
                </FilterToggleButton>
                <FilterToggleButton
                  active={scope === 'all'}
                  disabled={busy}
                  onClick={() => setScope('all')}
                >
                  {allCount === null ? t('全部历史') : t('全部历史 ({0})', [allCount])}
                </FilterToggleButton>
              </div>
            ) : (
              <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-medium text-gray-700 dark:border-gray-800 dark:bg-gray-950/60 dark:text-gray-200">
                {t('全部历史（共 {0} 张）', [filteredCount])}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className={TOOLBAR_LABEL_CLASS}>{t('导出选项')}</div>
            <div className={supportsDirectoryExport ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1 gap-2'}>
              <OptionCheckButton
                checked={groupByDate}
                disabled={busy}
                onClick={() => setGroupByDate(value => !value)}
              >
                {t('按日期分文件夹')}
              </OptionCheckButton>
              {supportsDirectoryExport && (
                <OptionCheckButton
                  checked={skipExisting}
                  disabled={busy}
                  onClick={() => setSkipExisting(value => !value)}
                >
                  {t('跳过已存在文件')}
                </OptionCheckButton>
              )}
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/80 px-3.5 py-2.5 text-xs text-gray-600 dark:border-gray-800 dark:bg-gray-950/50 dark:text-gray-300">
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-gray-400">{t('导出位置')}</span>
              <div className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 truncate font-medium text-gray-800 dark:text-gray-100" title={locationSummary}>
                  {locationSummary}
                </span>
                {canPickCustomDir && (
                  <button
                    type="button"
                    disabled={busy || pickingDir}
                    onClick={() => void handleChangeDirectory()}
                    className="shrink-0 rounded-md border border-gray-300/80 px-2 py-0.5 text-[11px] font-medium text-gray-700 transition hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:border-indigo-400/70 dark:hover:text-indigo-300"
                  >
                    {pickingDir ? t('选择中…') : t('更改…')}
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-gray-400">{t('文件格式')}</span>
              <span className="font-medium text-gray-800 dark:text-gray-100">{formatSummary}</span>
            </div>
          </div>

          {phase === 'loading' && (
            <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-200">
              <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" />
              <span>
                {loadingCount
                  ? t('正在读取历史列表 {0}/{1}…', [loadingCount.loaded, loadingCount.total])
                  : t('正在准备导出列表…')}
              </span>
            </div>
          )}

          {phase === 'exporting' && progress && (
            <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-3 text-xs dark:border-indigo-900/60 dark:bg-indigo-950/30">
              <div className="flex items-center justify-between gap-2 font-medium text-indigo-800 dark:text-indigo-200">
                <span className="tabular-nums">{t('正在导出 {0}/{1}', [progress.completed, progress.total])}</span>
                <span className="tabular-nums">{percent}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-indigo-200/70 dark:bg-indigo-900/70">
                <div className="h-full rounded-full bg-indigo-600 transition-all duration-150 dark:bg-indigo-400" style={{ width: `${percent}%` }} />
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-gray-600 dark:text-gray-300 tabular-nums">
                <span>{t('已写入 {0}', [progress.exported])}</span>
                {progress.skipped > 0 && <span>{t('跳过 {0}', [progress.skipped])}</span>}
                {progress.failed > 0 && <span className="text-red-600 dark:text-red-400">{t('失败 {0}', [progress.failed])}</span>}
                {progress.partCount > 0 && <span>{t('已生成 {0} 卷', [progress.partCount])}</span>}
              </div>
            </div>
          )}

          {phase === 'done' && result && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
              {formatBatchExportSummary(result).message}
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-gray-200 px-5 py-3.5 dark:border-gray-800">
          <div>
            {openableDirectory && (
              <ToolbarButton disabled={openingDir} onClick={() => void handleOpenDirectory()} title={openableDirectory}>
                <FolderOpen className="h-4 w-4" />
                {t('打开文件夹')}
              </ToolbarButton>
            )}
          </div>
          <div>
            {busy ? (
              <ToolbarButton tone="danger" onClick={handleStop}>
                <Square className="h-3.5 w-3.5" />
                {t('停止导出')}
              </ToolbarButton>
            ) : (
              <ToolbarButton tone="primary" disabled={targetCount === 0 || pickingDir} onClick={() => void startExport()}>
                <Download className="h-4 w-4" />
                {t('开始导出')}
              </ToolbarButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ChevronDown, Clock, Image as ImageIcon, Images, KeyRound, ListEnd, ListStart, LoaderCircle, Minus, Pause, Play, Plus, Shuffle, Timer, X } from 'lucide-react';
import { AnchoredToolbarPopover, TOOLBAR_MENU_CLASS } from './ToolbarPopover';
import { ToolbarButton } from './DesignSystem';
import { CloudQueueButton, useCloudQueueEnabled, useCloudQueueStatus } from './CloudQueueStatus';
import { isRealCloudQueueWaiting, resolveGenerationStatus } from '../services/generationStatus';
import { formatGenerationDuration } from '../services/generationDuration';
import { MobileBottomSheet } from './MobileUI';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { t, useLanguage } from '../services/i18n';
import type { GenerationSeriesProgress } from '../services/generationSeries';
import type { GenerationPlacement, GenerationQueueSnapshot } from '../services/generationTask';
import type { GenerationJobStage, GenerationJobState } from '../services/generationJob';
import { DEFAULT_GENERATION_INTERVAL_SECONDS, DEFAULT_GENERATION_INTERVAL_JITTER_PERCENT, MAX_GENERATION_INTERVAL_SECONDS, validateGenerationInterval, validateGenerationIntervalJitter } from '../worker/generationTasks.mjs';

// 三栏底栏的主按钮还要容纳密钥备注。只缩短显示文案，读屏与标题保留完整原因。
const compactDockLabel = (label: string) => {
  switch (label) {
    case '请先涂画重绘区域': return t('请先涂抹区域');
    case '请先处理底图尺寸': return t('请先调整尺寸');
    case '请先应用画布扩展': return t('请先应用扩展');
    case '应用画布扩展中…': return t('扩展中…');
    default: return t(label);
  }
};

export interface GenerationKeyOption {
  id: string;
  name: string;
  busy?: boolean;
  perUse?: boolean;
  remainingPercent?: number | null;
}

export interface GenerationCountControlProps {
  count: number; onCountChange: (count: number) => void;
  series: GenerationSeriesProgress | null; onStop: () => void;
  disabled?: boolean; onGenerate?: () => void; costLabel?: string; unavailableLabel?: string;
  busy?: boolean; generationState?: GenerationJobState; generationStage?: GenerationJobStage; queueState?: GenerationQueueSnapshot | null;
  generationProgress?: { step: number; total: number } | null; showQueueStatus?: boolean;
  onTogglePause?: () => void; pausePending?: boolean;
  onQueue?: (placement: GenerationPlacement) => void;
  queued?: { id: string; progress: GenerationSeriesProgress; onCancel: () => void }[];
  queueDisabled?: boolean;
  continuousGenerationEnabled?: boolean;
  intervalSeconds?: number; onIntervalChange?: (seconds: number) => void; intervalPending?: boolean;
  /** 0 = 固定间隔；>0 时每次在该百分比内随机浮动。 */
  intervalJitterPercent?: number; onIntervalJitterChange?: (percent: number) => void;
  /** 本页手动指定生成密钥（仅多 Key 时展示）。 */
  keyOptions?: GenerationKeyOption[];
  selectedKeyId?: string;
  onSelectKeyId?: (id: string) => void;
  autoKeyLabel?: string;
  keySelectorDisabled?: boolean;
  /** 手机实验室底栏：主按钮只留短文案；费用与暂停收进「生成选项」。 */
  layout?: 'default' | 'dock';
}

export const GenerationCountControl: React.FC<GenerationCountControlProps> = ({ count, onCountChange, series, onStop, disabled, onGenerate, costLabel, unavailableLabel, busy, generationState, generationStage, generationProgress, showQueueStatus = true, queueState, onTogglePause, pausePending, onQueue, queued = [], queueDisabled, continuousGenerationEnabled = true, intervalSeconds = DEFAULT_GENERATION_INTERVAL_SECONDS, onIntervalChange, intervalPending, intervalJitterPercent = DEFAULT_GENERATION_INTERVAL_JITTER_PERCENT, onIntervalJitterChange, keyOptions, selectedKeyId = '', onSelectKeyId, autoKeyLabel, keySelectorDisabled = false, layout = 'default' }) => {
  useLanguage();
  const queueStatus = useCloudQueueStatus();
  const cloudQueueEnabled = useCloudQueueEnabled();
  const countId = React.useId();
  const intervalId = React.useId();
  const jitterId = React.useId();
  const keySelectId = React.useId();
  const [value, setValue] = useState(String(count));
  const [intervalValue, setIntervalValue] = useState(intervalSeconds.toFixed(1));
  const [open, setOpen] = useState(false);
  const mobileWidth = layout === 'dock' ? 1024 : 768;
  const [mobile, setMobile] = useState(() => window.innerWidth < mobileWidth);
  const anchorRef = useRef<HTMLDivElement>(null);
  const intervalInputRef = useRef<HTMLInputElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (!open || !mobile) return;
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } };
    window.addEventListener('keydown', key, true); return () => window.removeEventListener('keydown', key, true);
  }, [open, mobile, close]);
  useEffect(() => { setValue(String(count)); }, [count]);
  useEffect(() => { if (!intervalPending) setIntervalValue(intervalSeconds.toFixed(1)); }, [intervalSeconds, intervalPending]);
  useEffect(() => {
    const resize = () => { const next = window.innerWidth < mobileWidth; if (next !== mobile) { setMobile(next); setOpen(false); } };
    window.addEventListener('resize', resize); return () => window.removeEventListener('resize', resize);
  }, [mobile, mobileWidth]);
  const waiting = queued.filter(task => task.progress.current < task.progress.total);
  const saving = generationState === 'saving';
  const occupied = Boolean(busy || saving || generationState === 'preparing' || generationState === 'generating' || (queueState && queueState.total > queueState.completed)
    || (series && series.current < series.total) || waiting.length > 0);
  const paused = Boolean(queueState?.paused);
  // 仅真实「公共队列」等待时抑制执行动效与计时；中转／拼车成员网关（proxy: true）无法区分排队与画图，按正常生成展示。
  const cloudQueueWaiting = isRealCloudQueueWaiting(queueStatus);
  // 已保存后的短间隔延续动效；排队、暂停与费用待确认不能冒充正在执行。
  const executing = Boolean((generationState === 'preparing' || generationState === 'generating' || generationState === 'saving'
    || (generationState === 'waiting' && !series?.position && series && series.current > 0 && series.current < series.total))
    && (!paused || queueState?.pausing)
    && !cloudQueueWaiting);
  const blocked = onQueue ? Boolean(queueDisabled) : Boolean(disabled);
  const completed = queueState?.completed ?? Math.max(0, series?.current || 0);
  const total = queueState?.total ?? ((series?.total || 0) + waiting.reduce((sum, task) => sum + task.progress.total, 0));
  // 生成进行中主按钮专注呈现真实阶段并防误触，中途追加排队走右侧选项面板。
  const primaryBlocked = Boolean(disabled) || occupied || paused;
  const primaryUnavailableLabel = unavailableLabel || (paused && !occupied ? t("队列已暂停") : undefined);
  const primaryUnavailable = Boolean(primaryBlocked && primaryUnavailableLabel);
  // 空闲与已全部完成时隐藏左侧进度／暂停控件；关闭连续生成时的单张也不显示无意义的暂停钮。
  const hasActiveQueue = occupied || paused || waiting.length > 0 || Boolean(series && series.current < series.total);
  const showProgress = hasActiveQueue && (
    continuousGenerationEnabled || paused || waiting.length > 0
    || total - completed > 1 || Boolean(series && series.total - series.current > 1)
  );
  const dock = layout === 'dock';
  const dockCount = continuousGenerationEnabled ? count : 1;
  const hasKeySelector = Boolean(onSelectKeyId && keyOptions && keyOptions.length >= 2);
  const selectedKeyOption = selectedKeyId && keyOptions ? keyOptions.find(item => item.id === selectedKeyId) : undefined;
  // 底栏始终保留选项入口：费用全文与暂停／进度都在面板里，不挤主按钮；有多把 Key 时同样常驻入口。
  const hasMenuContent = continuousGenerationEnabled || waiting.length > 0 || dock || hasKeySelector;
  const showCloudQueue = showQueueStatus && cloudQueueEnabled && Boolean(queueStatus && (queueStatus.phase !== 'completed' || queueStatus.cleanupError));
  useEffect(() => { if (!hasMenuContent) setOpen(false); }, [hasMenuContent]);
  const isGeneratingLive = Boolean(
    occupied && !paused && !queueState?.pausing && !series?.stopping && !saving
    && !cloudQueueWaiting
    && (generationState === 'generating' || (!generationState && busy)),
  );
  const [liveElapsedMs, setLiveElapsedMs] = useState(0);
  const liveTimerResetKey = `${completed}:${series?.current ?? 0}`;
  useEffect(() => {
    if (!isGeneratingLive) {
      setLiveElapsedMs(0);
      return;
    }
    const startedAt = Date.now();
    setLiveElapsedMs(0);
    const timer = window.setInterval(() => {
      setLiveElapsedMs(Date.now() - startedAt);
    }, 100);
    return () => window.clearInterval(timer);
  }, [isGeneratingLive, liveTimerResetKey]);
  const liveElapsedLabel = !dock && isGeneratingLive && liveElapsedMs >= 100 ? formatGenerationDuration(liveElapsedMs) : '';
  const intervalInputNumber = Number(intervalValue);
  const intervalInputValid = intervalValue.trim() !== '' && Number.isFinite(intervalInputNumber)
    && intervalInputNumber >= 0 && intervalInputNumber <= MAX_GENERATION_INTERVAL_SECONDS
    && Math.round(intervalInputNumber * 10) / 10 === intervalInputNumber;
  const intervalStepTenths = intervalInputValid ? Math.round(intervalInputNumber * 10) : Math.round(intervalSeconds * 10);
  const adjustInterval = (direction: -1 | 1) => {
    if (intervalPending) return;
    const inputText = intervalInputRef.current?.value ?? intervalValue;
    let currentTenths = Math.round(intervalSeconds * 10);
    if (inputText.trim()) {
      try { currentTenths = Math.round(validateGenerationInterval(Number(inputText)) * 10); } catch { currentTenths = Math.round(intervalSeconds * 10); }
    }
    const nextTenths = Math.max(0, Math.min(MAX_GENERATION_INTERVAL_SECONDS * 10, currentTenths + direction));
    const next = nextTenths / 10;
    setIntervalValue(next.toFixed(1));
    if (next !== intervalSeconds) onIntervalChange?.(next);
  };
  const showPrimaryCount = !dock && continuousGenerationEnabled && !primaryUnavailable && !occupied && count > 1;
  const showPrimaryCost = !dock && !primaryUnavailable && !occupied && Boolean(costLabel);
  const primaryStatus = resolveGenerationStatus({
    occupied,
    generationState,
    generationStage,
    generationProgress,
    series,
    queueState,
    cloudQueue: queueStatus,
    paused,
    unavailableLabel: primaryUnavailable ? primaryUnavailableLabel : undefined,
  });
  const primaryLabel = dock && primaryUnavailable ? compactDockLabel(primaryStatus.label) : primaryStatus.label;
  const primaryIcon = !dock ? (
    primaryStatus.icon === 'spin' ? <LoaderCircle aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin" />
      : primaryStatus.icon === 'pause' ? <Pause aria-hidden="true" className="h-4 w-4 shrink-0" />
      : primaryStatus.icon === 'clock' ? <Clock aria-hidden="true" className="h-4 w-4 shrink-0" />
      : primaryStatus.icon === 'timer' ? <Timer aria-hidden="true" className="h-4 w-4 shrink-0" />
      : primaryStatus.icon === 'alert' ? <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
      : <ImageIcon aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2.2} />
  ) : null;
  const dockProgressActive = occupied || paused || waiting.length > 0 || Boolean(series && series.current < series.total);
  const dockProgressLabel = dock && dockProgressActive ? `${completed}/${total}` : null;
  const dockShowPause = dock && showProgress;
  const pauseDisabled = pausePending || series?.stopping || queueState?.pausing || (!occupied && !paused);
  const pauseLabel = t(queueState?.pausing ? "暂停中…" : paused ? "继续生成" : "暂停生成");
  const pauseTitle = t(queueState?.pausing ? "当前图片保存后暂停" : paused ? "继续生成" : "暂停生成");
  const primaryTitle = [
    dock && primaryUnavailable ? t(primaryStatus.label) : primaryLabel,
    !primaryUnavailable && !occupied && costLabel ? costLabel : null,
    selectedKeyOption ? t("使用密钥：{0}", [selectedKeyOption.name]) : null,
  ].filter(Boolean).join(' · ');
  const panel = <>
    {dock && !primaryUnavailable && costLabel && <p role="status" className="rounded-lg px-2 py-2 text-center text-sm text-gray-600 dark:text-gray-300">{t("预计费用：{0}", [costLabel])}</p>}
    {dockShowPause && <button type="button" disabled={pauseDisabled} onClick={() => { (onTogglePause || onStop)?.(); }}
      aria-label={dockProgressLabel ? `${pauseLabel} ${dockProgressLabel}` : pauseLabel} title={pauseTitle}
      className={TOOLBAR_MENU_CLASS + ' min-h-10 justify-center disabled:cursor-not-allowed disabled:opacity-40'}>
      {paused && !queueState?.pausing ? <Play aria-hidden="true" className="text-gray-400 dark:text-gray-500" /> : <Pause aria-hidden="true" className="text-gray-400 dark:text-gray-500" />}
      <span>{pauseLabel}</span>
      {dockProgressLabel && <span className="tabular-nums opacity-70">{dockProgressLabel}</span>}
    </button>}
    {hasKeySelector && <div className="flex min-h-10 items-center justify-center gap-2 rounded-lg px-2 py-1 text-sm text-gray-700 dark:text-gray-200">
      <KeyRound aria-hidden="true" className="h-4 w-4 flex-none text-gray-400 dark:text-gray-500" />
      <label htmlFor={keySelectId} className="w-14 shrink-0">{t("使用密钥")}</label>
      <div className="relative w-40 shrink-0">
        <select
          id={keySelectId}
          aria-label={t("使用密钥")}
          title={selectedKeyOption ? selectedKeyOption.name : (autoKeyLabel || t("默认密钥"))}
          value={selectedKeyOption ? selectedKeyOption.id : ''}
          disabled={keySelectorDisabled}
          onChange={event => onSelectKeyId?.(event.target.value)}
          className="mobile-touch h-8 w-full appearance-none truncate rounded-lg border border-gray-200 bg-gray-50 pl-2.5 pr-8 text-sm font-semibold outline-none focus-visible:border-indigo-500 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-950"
        >
          <option value="">{autoKeyLabel || t("默认密钥")}</option>
          {keyOptions!.map(item => {
            const suffix = item.busy
              ? ` · ${t("生成中")}`
              : item.perUse
                ? ` · ${t("按次")}`
                : item.remainingPercent !== null && item.remainingPercent !== undefined
                  ? ` · ${Math.round(item.remainingPercent)}%`
                  : '';
            return <option key={item.id} value={item.id}>{item.name}{suffix}</option>;
          })}
        </select>
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
      </div>
    </div>}
    {continuousGenerationEnabled && <div className="flex min-h-10 items-center justify-center gap-2 rounded-lg px-2 py-1 text-sm text-gray-700 dark:text-gray-200">
      <Images aria-hidden="true" className="h-4 w-4 flex-none text-gray-400 dark:text-gray-500" />
      <label htmlFor={countId} className="w-14 shrink-0">{t("生成张数")}</label>
      <div className="appearance-group flex w-40 shrink-0 items-center overflow-hidden rounded-lg border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-950">
        <button type="button" aria-label={t("减少生成张数")} disabled={blocked || count <= 1} onClick={() => onCountChange(count - 1)} className="mobile-touch flex h-8 w-8 items-center justify-center text-gray-500 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-gray-800"><Minus className="h-3.5 w-3.5" /></button>
        <input id={countId} type="number" min={1} step={1} inputMode="numeric" aria-label={t("生成张数")} value={value} disabled={blocked}
          onChange={event => { setValue(event.target.value); const next = Number(event.target.value); if (Number.isSafeInteger(next) && next > 0) onCountChange(next); }}
          onBlur={() => setValue(String(count))}
          className="h-8 min-w-0 flex-1 border-x border-gray-200 bg-transparent text-center text-sm font-semibold tabular-nums outline-none [-moz-appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 disabled:opacity-50 dark:border-gray-700" />
        <button type="button" aria-label={t("增加生成张数")} disabled={blocked || count >= Number.MAX_SAFE_INTEGER} onClick={() => onCountChange(count + 1)} className="mobile-touch flex h-8 w-8 items-center justify-center text-gray-500 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-gray-800"><Plus className="h-3.5 w-3.5" /></button>
      </div>
    </div>}
    {continuousGenerationEnabled && onIntervalChange && <div className="flex min-h-10 items-center justify-center gap-2 rounded-lg px-2 py-1 text-sm text-gray-700 dark:text-gray-200" title={t("每张图片保存后等待；0 秒不额外等待")}>
      <Timer aria-hidden="true" className="h-4 w-4 flex-none text-gray-400 dark:text-gray-500" />
      <label htmlFor={intervalId} className="w-14 shrink-0">{t("生成间隔")}</label>
      <div className="appearance-group flex w-40 shrink-0 items-center overflow-hidden rounded-lg border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-950">
        <button type="button" aria-label={t("减少生成间隔")} data-generation-interval-step disabled={intervalPending || intervalStepTenths <= 0}
          onMouseDown={event => event.preventDefault()} onClick={() => adjustInterval(-1)}
          className="mobile-touch flex h-8 w-8 flex-none items-center justify-center text-gray-500 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-gray-800"><Minus aria-hidden="true" className="h-3.5 w-3.5" /></button>
        <input ref={intervalInputRef} id={intervalId} type="number" min={0} max={MAX_GENERATION_INTERVAL_SECONDS} step={0.1} inputMode="decimal" value={intervalValue} disabled={intervalPending}
          onChange={event => setIntervalValue(event.target.value)}
          onBlur={event => {
            if (event.relatedTarget instanceof HTMLElement && event.relatedTarget.closest('[data-generation-interval-step]')) return;
            if (!intervalValue.trim()) { setIntervalValue(intervalSeconds.toFixed(1)); return; }
            try {
              const next = validateGenerationInterval(Number(intervalValue));
              setIntervalValue(next.toFixed(1));
              if (next !== intervalSeconds) onIntervalChange(next);
            } catch { setIntervalValue(intervalSeconds.toFixed(1)); }
          }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }}
          className="h-8 min-w-0 flex-1 bg-transparent text-center text-sm font-semibold tabular-nums outline-none [-moz-appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 disabled:opacity-50" />
        <span className="shrink-0 px-1 text-xs text-gray-400">{t("秒")}</span>
        <button type="button" aria-label={t("增加生成间隔")} data-generation-interval-step disabled={intervalPending || intervalStepTenths >= MAX_GENERATION_INTERVAL_SECONDS * 10}
          onMouseDown={event => event.preventDefault()} onClick={() => adjustInterval(1)}
          className="mobile-touch flex h-8 w-8 flex-none items-center justify-center text-gray-500 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-gray-800"><Plus aria-hidden="true" className="h-3.5 w-3.5" /></button>
      </div>
    </div>}
    {continuousGenerationEnabled && onIntervalJitterChange && <div className="flex min-h-10 items-center justify-center gap-2 rounded-lg px-2 py-1 text-sm text-gray-700 dark:text-gray-200" title={t("可选模式：开启后每次生成在间隔基础上随机浮动，避免固定节奏被判定为脚本刷图；关闭时按固定间隔等待。")}>
      <Shuffle aria-hidden="true" className="h-4 w-4 flex-none text-gray-400 dark:text-gray-500" />
      <label htmlFor={jitterId} className="w-14 shrink-0">{t("随机浮动")}</label>
      <div className="relative w-40 shrink-0">
        <select
          id={jitterId}
          aria-label={t("间隔随机浮动幅度")}
          value={intervalJitterPercent}
          disabled={intervalPending}
          onChange={event => {
            const next = validateGenerationIntervalJitter(Number(event.target.value));
            if (next !== intervalJitterPercent) onIntervalJitterChange(next);
          }}
          className="mobile-touch h-8 w-full appearance-none truncate rounded-lg border border-gray-200 bg-gray-50 pl-2.5 pr-8 text-sm font-semibold outline-none focus-visible:border-indigo-500 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-950"
        >
          <option value={0}>{t("关闭（固定间隔）")}</option>
          {[10, 20, 30, 50].map(percent => <option key={percent} value={percent}>{t("±{0}%", [percent])}</option>)}
        </select>
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
      </div>
    </div>}
    {continuousGenerationEnabled && onQueue && <div className="mt-1 space-y-0.5 border-t border-gray-200 pt-1 dark:border-gray-800">
      <button type="button" disabled={blocked} onClick={() => { close(); onQueue('end'); }} className={TOOLBAR_MENU_CLASS + ' min-h-10 justify-center disabled:cursor-not-allowed disabled:opacity-40'}><ListEnd aria-hidden="true" className="text-gray-400 dark:text-gray-500" />{t("加入队列")}</button>
      <button type="button" disabled={blocked} onClick={() => { close(); onQueue('next'); }} className={TOOLBAR_MENU_CLASS + ' min-h-10 justify-center disabled:cursor-not-allowed disabled:opacity-40'}><ListStart aria-hidden="true" className="text-gray-400 dark:text-gray-500" />{t("排到下一位")}</button>
    </div>}
    {waiting.length > 0 && <div className="mt-1 max-h-48 space-y-0.5 overflow-y-auto border-t border-gray-200 pt-1 dark:border-gray-800">
      {waiting.map(task => <div key={task.id} className="flex min-h-10 items-center justify-between gap-2 pl-9 pr-1 text-xs text-gray-500 dark:text-gray-400">
        <span>{t("{0} 张 · 等待第 {1} 位", [task.progress.total - task.progress.current, task.progress.position ?? '…'])}</span>
        <button type="button" aria-label={t("取消待生成任务")} disabled={task.progress.stopping} onClick={task.onCancel} className="mobile-touch rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950"><X className="h-3.5 w-3.5" /></button>
      </div>)}
    </div>}
  </>;
  const hasRightWing = !dock && (hasMenuContent || showQueueStatus);
  return <div className={dock ? 'generation-count-control contents' : 'generation-count-control relative inline-flex w-full max-w-full min-w-0 items-stretch gap-2 lg:w-80 ' + (showProgress && (showCloudQueue || hasMenuContent) ? 'lg:max-w-[calc(100%-14rem)]' : showProgress || showCloudQueue || hasMenuContent ? 'lg:max-w-[calc(100%-8rem)]' : '')}>
    {showProgress && !dock && <ToolbarButton onClick={onTogglePause || onStop} disabled={pauseDisabled}
      aria-label={pauseLabel} title={pauseTitle}
      className="appearance-reading-surface mobile-touch !h-auto min-h-10 !gap-1.5 !px-3 !text-xs tabular-nums rounded-full lg:rounded-xl lg:absolute lg:inset-y-0 lg:right-full lg:mr-2.5">
      {continuousGenerationEnabled && <span>{`${completed}/${total}`}</span>}{paused && !queueState?.pausing ? <Play aria-hidden="true" className="h-3.5 w-3.5" /> : <Pause aria-hidden="true" className="h-3.5 w-3.5" />}
    </ToolbarButton>}
    <div ref={anchorRef} role="group" className={'generation-action-button generation-action-button--workbench flex min-w-0 flex-1 items-stretch overflow-hidden rounded-full text-sm font-semibold lg:rounded-xl ' + (dock ? 'generation-action-button--dock !h-11 !min-h-11 !max-h-11 !min-w-0 ' : '') + (showCloudQueue && !dock ? 'max-lg:!min-w-0 ' : '') + (executing ? 'generation-action-button--loading' : '')}>
      <button type="button" aria-disabled={primaryBlocked}
      {...(dock ? { 'aria-label': primaryTitle, title: primaryTitle } : {})}
      onClick={() => { if (!primaryBlocked) { close(); onGenerate?.(); } }}
      onKeyDown={event => { if (hasMenuContent && event.altKey && event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); } }}
      className={'mobile-touch relative z-[1] flex min-w-0 flex-1 items-stretch rounded-full outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 lg:rounded-xl ' + (dock ? '!h-11 ' : '') + (executing ? 'generation-action-button--loading !bg-none !bg-transparent !shadow-none !filter-none' : '')}>
      <span className={'relative flex min-w-0 flex-1 items-center justify-center ' + (selectedKeyOption ? (dock ? 'h-11 flex-col overflow-hidden px-2 py-0.5 ' : 'min-h-[3.25rem] flex-col gap-0.5 px-4 py-1.5 ') : (dock ? 'h-11 flex-nowrap gap-x-1.5 overflow-hidden px-2 text-sm ' : 'flex-wrap gap-x-1.5 gap-y-0.5 px-4 py-2 ')) + (showCloudQueue && !dock ? 'max-lg:!px-2 ' : '') + (primaryBlocked && !occupied ? 'opacity-50' : '')}>
        {selectedKeyOption ? <>
          <span className={'flex max-w-full items-center justify-center gap-x-1.5 leading-tight ' + (dock ? 'flex-nowrap text-[13px]' : 'flex-wrap gap-y-0.5')}>
            {primaryIcon}
            <span className={dock ? 'truncate' : undefined}>{primaryLabel}</span>
            {liveElapsedLabel && <span className="whitespace-nowrap text-xs font-medium tabular-nums opacity-90">{liveElapsedLabel}</span>}
            {showPrimaryCount && <span className="whitespace-nowrap text-xs font-medium opacity-80">{t("{0} 张", [count])}</span>}
            {showPrimaryCost && costLabel && <span className="generation-action-button__cost whitespace-nowrap">{costLabel}</span>}
          </span>
          <span className={'flex max-w-full items-center justify-center gap-1 font-medium leading-snug opacity-80 ' + (dock ? 'text-[10px]' : 'text-[11px]')}>
            <KeyRound aria-hidden="true" className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">{selectedKeyOption.name}</span>
          </span>
        </> : <>
          {primaryIcon}
          <span className={dock ? 'text-balance leading-tight' : undefined}>{primaryLabel}</span>
          {liveElapsedLabel && <span className="whitespace-nowrap text-xs font-medium tabular-nums opacity-90">{liveElapsedLabel}</span>}
          {showPrimaryCount && <span className="whitespace-nowrap text-xs font-medium opacity-80">{t("{0} 张", [count])}</span>}
          {showPrimaryCost && costLabel && <span className="generation-action-button__cost whitespace-nowrap">{costLabel}</span>}
        </>}
      </span>
    </button>
    </div>
    {dock && hasMenuContent && <ToolbarButton
      aria-label={t("生成选项")}
      aria-description={t("{0} 张", [dockCount])}
      title={selectedKeyOption ? t("生成选项 · 使用密钥：{0}", [selectedKeyOption.name]) : t("生成选项")}
      aria-haspopup="dialog"
      aria-expanded={open}
      className="appearance-reading-surface mobile-touch !h-11 !gap-0.5 !px-0.5 tabular-nums md:!gap-1 md:!px-1"
      onClick={() => setOpen(value => !value)}
    >
      {dockCount < 1000 && <Images aria-hidden="true" className="max-md:hidden" />}
      <span className={'truncate' + (dockCount >= 1000 ? ' max-md:text-xs' : '')} title={t("{0} 张", [dockCount])}>×{dockCount}</span>
      <ChevronDown aria-hidden="true" className={'!h-3.5 !w-3.5 transition-transform' + (dockCount >= 10 ? ' max-md:hidden' : '') + (open ? ' rotate-180' : '')} />
    </ToolbarButton>}
    {hasRightWing && <div className="generation-count-control__right-wing flex shrink-0 items-stretch gap-2 lg:absolute lg:inset-y-0 lg:left-full lg:ml-2.5">
      {hasMenuContent && <ToolbarButton
        aria-label={t("生成选项")}
        title={selectedKeyOption ? t("生成选项 · 使用密钥：{0}", [selectedKeyOption.name]) : t("生成选项")}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="appearance-reading-surface mobile-touch !h-auto min-h-10 !w-11 !px-0 justify-center rounded-full lg:rounded-xl shrink-0"
        onClick={() => setOpen(value => !value)}
      >
        <ChevronDown aria-hidden="true" className={'h-4 w-4 transition-transform ' + (open ? ' rotate-180' : '')} />
      </ToolbarButton>}
      {showQueueStatus && <CloudQueueButton generationProgress={generationProgress} />}
    </div>}
    {open && hasMenuContent && (mobile || dock ? <ImagePreviewPortal><MobileBottomSheet open allowWide={dock} title={t("生成选项")} onClose={close}>{panel}</MobileBottomSheet></ImagePreviewPortal> : <AnchoredToolbarPopover anchorRef={anchorRef} title={t("生成选项")} above compact initialFocus="container" width={280} onClose={close}>{panel}</AnchoredToolbarPopover>)}
  </div>;
};

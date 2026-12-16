import { t, useLanguage, getLanguage } from '../services/i18n';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { formatSubscriptionExpiryDate, isNovelaiSubscriptionInactive, NOVELAI_USAGE_REFRESH_EVENT, subscriptionExpiryStatus, usageRefillStatus, usageRemainingImages, usageRemainingPercent, usageRingPercent, useNovelaiUsage } from '../services/naiUsage';
import { useNaiKeyPool } from '../services/naiKeyPool';
import { useNaiRuntime, isNaiRuntimeSyncUnhealthy, describeNaiRuntimeSyncProblem } from '../services/naiRuntime';
import { observeResize } from '../services/sharedObservers';

interface OpusUsageBarProps {
  collapsed: boolean;
  /** 触屏完整视图直接显示异常与同步时间；常规刷新复用原位动画，不另起加载文字行。 */
  showDetails?: boolean;
  /** 资源面板集中显示一次账户同步时间，设置内保留行内时间。 */
  showSyncTime?: boolean;
}

const OPUS_RING_CIRCUMFERENCE = 2 * Math.PI * 16;
const OPUS_SIDEBAR_HEIGHT = 58;
const OPUS_RIBBON_CY = OPUS_SIDEBAR_HEIGHT / 2;
const OPUS_COLLAPSED_RADIUS = 16.5;
const OPUS_MORPH_DURATION_MS = 220;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const fmtCoord = (value: number) => Number(value.toFixed(2));

/**
 * 卷尺式收卷/拉出路径（零旋转，水平尾段全程绝对水平）：
 * - `t = 0`（展开态）：纯水平细进度条（左到右与 px-3 文本边缘对齐）；
 * - `0 < t < 1`：右端水平往左回抽，沿左端圆轴顶部切线顺时针绕卷（`0° -> 360°`），绝不倾斜转棍；
 * - `t = 1`（折叠态）：完整 360° 居中圆环（12 点钟起点顺时针填充），配合 pathLength=100 保证进度比例不断裂。
 */
export const buildOpusRibbonPath = (width: number, t: number) => {
  const safeWidth = Math.max(44, Number.isFinite(width) ? width : 170);
  const clampedT = Math.max(0, Math.min(1, t));
  const r = OPUS_COLLAPSED_RADIUS;
  const padX = Math.min(13.5, safeWidth * 0.22);
  // 左端卷轴中心锚定在折叠态居中位（约 23.5px），t 增大时平滑落到 safeWidth / 2，保证圆弧左侧永不裁边。
  const spoolAnchorX = Math.min(safeWidth / 2, r + 7);
  const cxEase = 1 - Math.pow(1 - clampedT, 4);
  const cx = clampedT >= 0.9995 ? safeWidth / 2 : lerp(padX, spoolAnchorX, cxEase);
  // 圆心随收卷略微上抬：t=0 时顶部切线正好落在 y=29 水平条位置，t=1 时圆心稳落 y=29 正中。
  const cy = OPUS_RIBBON_CY + r * (1 - clampedT);
  const topX = cx;
  const topY = cy - r;
  const maxTail = Math.max(0, safeWidth - padX - topX);
  const tailLen = maxTail * (1 - clampedT);
  const strokeWidth = fmtCoord(lerp(3.2, 2.2, clampedT));

  let d: string;
  if (clampedT <= 0.0005) {
    d = `M ${fmtCoord(topX)} ${fmtCoord(topY)} L ${fmtCoord(topX + tailLen)} ${fmtCoord(topY)}`;
  } else if (clampedT >= 0.9995) {
    const fx = fmtCoord(cx);
    const fyTop = fmtCoord(cy - r);
    const fyBot = fmtCoord(cy + r);
    const fr = fmtCoord(r);
    d = `M ${fx} ${fyTop} A ${fr} ${fr} 0 1 1 ${fx} ${fyBot} A ${fr} ${fr} 0 1 1 ${fx} ${fyTop}`;
  } else {
    const theta = Math.PI * 2 * clampedT;
    const startAngle = -Math.PI / 2 - theta;
    const sx = cx + r * Math.cos(startAngle);
    const sy = cy + r * Math.sin(startAngle);
    const fr = fmtCoord(r);
    const parts = [`M ${fmtCoord(sx)} ${fmtCoord(sy)}`];
    if (theta > Math.PI) {
      const midAngle = -Math.PI / 2 - theta / 2;
      const mx = cx + r * Math.cos(midAngle);
      const my = cy + r * Math.sin(midAngle);
      parts.push(`A ${fr} ${fr} 0 0 1 ${fmtCoord(mx)} ${fmtCoord(my)}`);
    }
    parts.push(`A ${fr} ${fr} 0 0 1 ${fmtCoord(topX)} ${fmtCoord(topY)}`);
    if (tailLen > 0.25) {
      parts.push(`L ${fmtCoord(topX + tailLen)} ${fmtCoord(topY)}`);
    }
    d = parts.join(' ');
  }

  return {
    d,
    strokeWidth,
    cx: fmtCoord(cx),
    cy: fmtCoord(cy),
    width: safeWidth,
    height: OPUS_SIDEBAR_HEIGHT,
  };
};

const shouldSkipRibbonMotion = (): boolean => {
  if (typeof window === 'undefined') return true;
  const motion = document.documentElement.dataset.motion;
  if (motion === 'off' || motion === 'reduced') return true;
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
};

export const formatRelativeDuration = (seconds: number): string => {
  if (seconds < 60) return t('不到 1 分钟');
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return t('{0}分钟', [totalMinutes]);
  if (totalMinutes < 24 * 60) {
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return minutes > 0 ? t('{0}小时{1}分', [hours, minutes]) : t('{0}小时', [hours]);
  }
  const totalHours = Math.round(seconds / 3600);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours > 0 ? t('{0}天{1}小时', [days, hours]) : t('{0}天', [days]);
};

/**
 * NovelAI Opus 免费生成额度（V5 起生效），展示在侧栏 Anlas 预算下方。
 * 活跃非 Opus 订阅不显示用量条；过期订阅改为展示 Paid Anlas 状态。
 */
export const OpusUsageBar: React.FC<OpusUsageBarProps> = ({ collapsed, showDetails = false, showSyncTime = true }) => {
  useLanguage();
  const { info, usage, loading, error, fetchedAt, refresh } = useNovelaiUsage();
  const keyPool = useNaiKeyPool();
  const poolActive = keyPool.config.enabled && keyPool.members.length > 0;
  const gateway = info?.source === 'gateway';
  const quotaLabel = !info ? '生成额度' : 'Opus 额度';
  const runtime = useNaiRuntime();
  const refreshAll = () => {
    void refresh();
    if (poolActive) void keyPool.refresh();
    // 与 Anlas 行同源刷新；同 Key 的多个视图由共享驱动合并查询。
    window.dispatchEvent(new CustomEvent(NOVELAI_USAGE_REFRESH_EVENT));
  };
  const buttonRef = useRef<HTMLButtonElement>(null);
  const morphProgressRef = useRef(collapsed ? 1 : 0);
  const [morphProgress, setMorphProgress] = useState(() => (collapsed ? 1 : 0));
  const [sidebarWidth, setSidebarWidth] = useState(() => (collapsed ? 46 : 170));

  // 订阅过期不等于 Key 失效；隐藏残留的免费额度，明确 Paid Anlas 付费路径。
  const expired = isNovelaiSubscriptionInactive(info);
  const hasSidebarRibbon = !showDetails && !expired && Boolean(usage || loading || error);

  useLayoutEffect(() => {
    if (!hasSidebarRibbon) return;
    const element = buttonRef.current;
    if (!element) return;
    const measure = () => {
      const nextWidth = element.clientWidth;
      if (nextWidth > 0) setSidebarWidth(previous => (Math.abs(previous - nextWidth) < 0.5 ? previous : nextWidth));
    };
    measure();
    return observeResize(element, measure);
  }, [hasSidebarRibbon]);

  useEffect(() => {
    if (!hasSidebarRibbon) {
      const target = collapsed ? 1 : 0;
      morphProgressRef.current = target;
      setMorphProgress(target);
      return;
    }
    const target = collapsed ? 1 : 0;
    const startValue = morphProgressRef.current;
    if (Math.abs(target - startValue) < 0.001) {
      morphProgressRef.current = target;
      setMorphProgress(target);
      return;
    }
    if (shouldSkipRibbonMotion() || typeof requestAnimationFrame !== 'function') {
      morphProgressRef.current = target;
      setMorphProgress(target);
      const nextWidth = buttonRef.current?.clientWidth;
      if (nextWidth && nextWidth > 0) setSidebarWidth(nextWidth);
      return;
    }
    let rafId = 0;
    const startTime = performance.now();
    const tick = (now: number) => {
      const linear = Math.min(1, (now - startTime) / OPUS_MORPH_DURATION_MS);
      const next = lerp(startValue, target, easeOutCubic(linear));
      morphProgressRef.current = next;
      setMorphProgress(next);
      const liveWidth = buttonRef.current?.clientWidth;
      if (liveWidth && liveWidth > 0) setSidebarWidth(liveWidth);
      if (linear < 1) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => { if (rafId) cancelAnimationFrame(rafId); };
  }, [collapsed, hasSidebarRibbon]);

  const expiry = subscriptionExpiryStatus(info);
  const expiringSoon = expiry.kind === 'expiring_soon';
  const expiryDateText = expiry.expiresAtMs !== null ? formatSubscriptionExpiryDate(expiry.expiresAtMs, getLanguage()) : '';
  const expiryRemainingText = expiry.remainingMs !== null && expiry.remainingMs > 0
    ? formatRelativeDuration(Math.ceil(expiry.remainingMs / 1000))
    : '';
  const expiryWarningText = expiringSoon ? t('订阅将在 {0} 后到期（{1}）', [expiryRemainingText, expiryDateText]) : '';
  if (expired) {
    const paid = info?.trainingStepsLeft?.purchasedTrainingSteps;
    const balanceLabel = paid === undefined ? t(gateway ? '网关余额未知' : 'Paid Anlas 余额未知') : t(gateway ? '网关付费余额：{0} 点' : 'Paid Anlas：{0} 点', [paid.toLocaleString(getLanguage())]);
    const expiredLabel = gateway ? '网关权益不可用' : '订阅已过期';
    const runtimeNote = isNaiRuntimeSyncUnhealthy(runtime) ? describeNaiRuntimeSyncProblem(runtime) : '';
    return <button type="button" role="status" aria-label={gateway ? t(expiredLabel) : t("订阅已过期 · {0}", [balanceLabel])} aria-busy={loading}
      onClick={refreshAll} title={gateway ? `${t(expiredLabel)} · ${balanceLabel} · ${t('成员分配额度与实际扣费以网关为准；点击刷新')}` : t("订阅已过期，Opus 免费权益不可用。{0}。可确认付费生成，权限与扣费以官方响应为准；余额不会覆盖本地预算。{1}{2}", [balanceLabel, error ? t('状态刷新失败：{0}', [t(error)]) : '', runtimeNote ? t('费用规则沿用上次快照：{0}', [t(runtimeNote)]) : ''])}
      className={`min-h-14 w-full cursor-pointer select-none text-left outline-none transition hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 dark:hover:bg-gray-800 ${error ? 'text-red-500 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'} ${showDetails && !collapsed ? 'appearance-group rounded-xl border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800/70' : `flex items-center border-b border-gray-200 dark:border-gray-800 ${collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'}`}`}>
      {showDetails && !collapsed ? <>
        <span className="flex items-center justify-between gap-2 text-xs font-medium"><span>{t(expiredLabel)}</span><RefreshCw aria-hidden="true" className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /></span>
        <span className="mt-3 grid grid-cols-2 gap-3 text-xs"><span className="min-w-0">{t("免费权益不可用")}</span><span className="min-w-0 break-words border-l border-gray-200 pl-3 tabular-nums dark:border-gray-700">{t(balanceLabel)}</span></span>
        {expiryDateText && <span className="mt-2 block text-micro tabular-nums text-amber-600 dark:text-amber-400">{t("已于 {0} 到期", [expiryDateText])}</span>}
        {runtimeNote && <span className="mt-2 block text-micro text-gray-500 dark:text-gray-400">{t("费用规则沿用上次快照")}</span>}
        {error && <span className="mt-2 block break-words text-micro">{t("状态刷新失败：{0}，点按重试", [t(error)])}</span>}
        {showSyncTime && fetchedAt > 0 && <span className="mt-2 block text-micro text-gray-500 dark:text-gray-400">{t("最近同步 {0}", [new Date(fetchedAt).toLocaleTimeString(getLanguage(), { hour12: false })])}</span>}
      </> : <>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center text-mini font-bold">{t(gateway ? '网关' : '付费')}</span>
      {!collapsed && <span className="min-w-0 flex-1"><span className="block text-xs font-medium">{t(expiredLabel)}</span><span className="mt-0.5 block text-micro">{error ? t("状态刷新失败，点击重试") : t("免费权益不可用")}</span></span>}
      </>}
    </button>;
  }
  // 请求明确成功但没有 usage 时不展示 Opus 条；加载/失败保留状态行。
  if (!usage && !loading && !error) return null;
  const percent = usage ? usageRemainingPercent(usage) : 0;
  const displayPercent = gateway ? percent.toFixed(1) : percent;
  const hasCapacity = gateway && typeof usage?.capacity === 'number' && Number.isFinite(usage.capacity) && usage.capacity > 0;
  const displayCapacity = hasCapacity ? usage!.capacity!.toFixed(1) : '';
  // 活动加成可能让真实额度超过 100%；成员网关有个人分配上限时按该上限为满圈，数字和张数保留真实值。
  const ringPercent = usage ? usageRingPercent(usage) : 0;
  const images = usage ? usageRemainingImages(usage, runtime.imagesPerPercent) : 0;
  const refill = usage ? usageRefillStatus(usage, gateway) : null;
  const refillDuration = refill?.kind === 'recharging' && refill.secondsToFull !== null ? formatRelativeDuration(refill.secondsToFull) : '';
  const refillEtaAt = refill?.kind === 'recharging' && refill.secondsToFull !== null
    ? new Date((fetchedAt > 0 ? fetchedAt : Date.now()) + refill.secondsToFull * 1000).toLocaleString(getLanguage(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    : '';
  const refillRateText = refill?.refillPerDay !== null && refill?.refillPerDay !== undefined
    ? t('每日恢复 +{0}%（约 {1} 张）', [refill.refillPerDay.toFixed(1), Math.round(refill.refillPerDay * runtime.imagesPerPercent)])
    : '';
  const refillCompactSuffix = refill?.kind === 'recharging'
    ? t('{0}后满', [refillDuration])
    : refill?.kind === 'limited'
      ? t('恢复受限')
      : '';
  const refillDetailLine = !refill ? ''
    : refill.kind === 'recharging'
      ? `${t('预计 {0} 后回满（{1}）', [refillDuration, refillEtaAt])}${refillRateText ? ` · ${refillRateText}` : ''}`
      : refill.kind === 'limited'
        ? t('当前恢复受限，暂无法预计回满时间')
        : refill.kind === 'paused_above_full'
          ? t('超过 100% 时暂停自动恢复')
          : refill.kind === 'unknown' && refillRateText
            ? refillRateText
            : '';
  const refillTooltipLine = refillDetailLine
    || (refill?.kind === 'full' ? `${t('当前已满')}${refillRateText ? ` · ${refillRateText}` : ''}` : '');
  const negative = usage?.isNegative === true;
  const low = !negative && ringPercent <= 20;
  // 同步状态只收进悬浮提示和详情卡，不在常驻侧栏打断用户。
  const health = runtime.health;
  const syncPending = health?.reason === 'pending';
  const runtimeSyncFallback = isNaiRuntimeSyncUnhealthy(runtime);
  // 额度查询错误用红叉；规则同步失败只代表估算沿用上次快照，不能覆盖已知额度。
  const syncBroken = Boolean(error);
  const ringClass = syncBroken
    ? 'text-red-500 dark:text-red-400'
    : negative
      ? 'text-red-500 dark:text-red-400'
      : low
        ? 'text-amber-500 dark:text-amber-400'
        : 'text-emerald-500 dark:text-emerald-400';
  const valueClass = syncBroken || negative
    ? 'text-red-700 dark:text-red-400'
    : low ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400';
  const syncSummary = t(error
    ? t(!info ? '额度同步失败：{0}' : 'Opus 额度同步失败：{0}', [t(error)])
    : syncPending
    ? '官方常量同步进行中，稍后自动重试'
    : runtimeSyncFallback
    ? `费用规则沿用上次快照（${describeNaiRuntimeSyncProblem(runtime)}），不影响正常生图`
    : health?.missed?.length
      ? `费用规则部分沿用上次快照（未命中 ${health.missed.join('、')}）`
      : `常量同步正常（${runtime.syncedAt ? new Date(runtime.syncedAt).toLocaleString(getLanguage()) : t('等待首次同步')}）`);
  const poolBadgeLabel = keyPool.activeMember
    ? t('池 #{0}', [keyPool.activeMember.poolIndex])
    : t('池 {0}', [keyPool.members.length]);
  const poolTooltipLine = poolActive
    ? t('Key 池（满圈率优先）：{0}', [keyPool.members.map(member => {
      const cap = member.info?.source === 'gateway' && typeof member.info.usage?.capacity === 'number' && member.info.usage.capacity > 0
        ? `/${member.info.usage.capacity.toFixed(1)}%`
        : '';
      const pct = member.remainingPercent !== null
        ? `${member.info?.source === 'gateway' ? member.remainingPercent.toFixed(1) : member.remainingPercent}%${cap}`
        : member.error ? t('同步失败') : t('同步中');
      return `#${member.poolIndex} ${member.entry.name} ${pct}`;
    }).join(' · ')])
    : '';
  const title = !info
    ? `${error ? t('额度未知：{0}', [t(error)]) : t('正在同步…')}\n${syncSummary}`
    : gateway
      ? [
          !usage ? error ? t('额度未知：{0}', [t(error)]) : t('正在同步…')
            : hasCapacity ? t('Opus 额度：{0}% / {1}%（约 {2} 张），按官方规则估算', [displayPercent, displayCapacity, images])
              : t('Opus 额度：{0}%（约 {1} 张），按官方规则估算', [displayPercent, images]),
          ...(expiryWarningText ? [expiryWarningText] : []),
          ...(refillTooltipLine ? [refillTooltipLine] : []),
          ...(poolTooltipLine ? [poolTooltipLine] : []),
          t('成员分配额度与实际扣费以网关为准；点击刷新'),
          syncSummary,
        ].join('\n')
      : [
          `${!usage
            ? t(error ? 'Opus 额度同步失败，点击立即重试' : '正在同步 Opus 额度')
            : negative
              ? t('Opus 额度已用尽：所有生图将消耗 Anlas，额度恢复后自动回到免费生成')
              : t('Opus 额度：剩余 {0}%（约 {1} 张）', [percent, images])} · ${t('仅 V5 等新模型受限，V4.5 及以下不限')}`,
          ...(expiryWarningText ? [expiryWarningText] : []),
          ...(refillTooltipLine ? [refillTooltipLine] : []),
          ...(poolTooltipLine ? [poolTooltipLine] : []),
          t('拼车账号额度全员共享，每分钟自动同步，点击立即刷新'),
          syncSummary,
        ].join('\n');
  const ring = <span className={`relative flex flex-none items-center justify-center rounded-full ${showDetails && !collapsed ? 'h-11 w-11' : 'h-9 w-9'} ${ringClass}`}>
        <svg viewBox="0 0 36 36" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-gray-200 dark:text-gray-700" />
          <circle
            cx="18"
            cy="18"
            r="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={OPUS_RING_CIRCUMFERENCE}
            strokeDashoffset={OPUS_RING_CIRCUMFERENCE * (1 - ringPercent / 100)}
            className={`transition-[stroke-dashoffset,opacity] duration-700 ease-out ${loading ? 'opacity-25' : ''}`}
          />
        </svg>
        {loading && (
          <svg viewBox="0 0 36 36" className="absolute inset-0 h-full w-full animate-spin" aria-label={t(!info ? '正在同步' : '正在刷新 Opus 额度')}>
            <circle
              cx="18"
              cy="18"
              r="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={`${OPUS_RING_CIRCUMFERENCE * 0.22} ${OPUS_RING_CIRCUMFERENCE * 0.78}`}
            />
          </svg>
        )}
        <span className={`relative font-bold tabular-nums ${valueClass} ${syncBroken ? 'text-lg leading-none' : showDetails && !collapsed ? 'text-meta' : percent > 99 ? 'text-mini' : 'text-micro'}`}>
          {syncBroken ? '×' : usage ? `${displayPercent}%` : ''}
        </span>
        {expiringSoon && !syncBroken && (
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white bg-amber-500 text-[9px] font-bold leading-none text-white shadow-xs dark:border-gray-900"
          >!</span>
        )}
      </span>;
  const baseAriaLabel = t(!info ? '生成额度 {0}' : 'Opus 额度 {0}', [syncBroken ? t('同步失败') : !usage ? t('正在同步') : negative ? t('已用尽') : `${displayPercent}%`]);
  const ribbon = !showDetails ? buildOpusRibbonPath(sidebarWidth, morphProgress) : null;
  const percentText = syncBroken ? '×' : usage ? `${displayPercent}%` : '';
  const expandedContentOpacity = Math.max(0, Math.min(1, 1 - morphProgress * 1.9));
  const collapsedContentOpacity = Math.max(0, Math.min(1, (morphProgress - 0.45) / 0.55));
  return (
    <button
      ref={buttonRef}
      type="button"
      role="status"
      onClick={refreshAll}
      title={title}
      aria-busy={loading}
      aria-label={expiryWarningText ? `${baseAriaLabel} · ${expiryWarningText}` : baseAriaLabel}
      className={`group relative w-full cursor-pointer select-none overflow-hidden text-left outline-none transition hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 dark:hover:bg-gray-800 ${showDetails && !collapsed ? 'appearance-group min-h-12 rounded-xl border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800/70' : 'block h-[58px] border-b border-gray-200 dark:border-gray-800'}`}
    >
      {showDetails && !collapsed ? <>
        <span className="flex items-center justify-between gap-2 text-xs font-medium text-gray-600 dark:text-gray-300">
          <span className="flex items-center gap-1.5">
            <span>{t(quotaLabel)}</span>
            {poolActive && <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-tiny font-bold tabular-nums text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{poolBadgeLabel}</span>}
          </span>
          <RefreshCw aria-hidden="true" className={`h-3.5 w-3.5 text-gray-500 dark:text-gray-400 ${loading ? 'animate-spin' : ''}`} />
        </span>
        <span className="mt-3 grid grid-cols-2 items-center gap-3">
          <span className="flex min-w-0 items-center gap-2">{ring}<span className="text-micro text-gray-500 dark:text-gray-400">{t("剩余额度")}</span></span>
          <span className="min-w-0 border-l border-gray-200 pl-3 dark:border-gray-700"><span className="block text-micro text-gray-500 dark:text-gray-400">{t("估算可生成")}</span><span className="mt-1 block break-words text-lg font-semibold leading-6 tabular-nums text-gray-800 dark:text-gray-100">{usage ? t("≈{0} 张", [images]) : '—'}</span></span>
        </span>
        {refillDetailLine && <span className="mt-2 block text-micro tabular-nums text-gray-500 dark:text-gray-400">{refillDetailLine}</span>}
        {poolActive && (
          <span className="mt-2 flex flex-wrap gap-1.5 text-micro tabular-nums text-gray-500 dark:text-gray-400">
            {keyPool.members.map(member => {
              const isCurrent = keyPool.activeMember?.entry.id === member.entry.id;
              const pct = member.remainingPercent !== null
                ? `${member.info?.source === 'gateway' ? member.remainingPercent.toFixed(1) : member.remainingPercent}%`
                : member.error ? t('失败') : '…';
              return (
                <span key={member.entry.id} className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 ${isCurrent ? 'border-emerald-300 bg-emerald-50/80 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'border-gray-200 bg-white/70 dark:border-gray-700 dark:bg-gray-900/50'}`}>
                  <span className="font-bold opacity-75">#{member.poolIndex}</span>
                  <span className="max-w-[7rem] truncate">{member.entry.name}</span>
                  <span className="font-semibold">{pct}</span>
                </span>
              );
            })}
          </span>
        )}
        {(runtimeSyncFallback || syncPending || (showSyncTime && fetchedAt > 0)) && (
          <span className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-micro text-gray-500 dark:text-gray-400">
            {runtimeSyncFallback ? <span>{t("费用规则沿用上次快照")}</span> : syncPending ? <span>{t("计费规则正在同步")}</span> : null}
            {showSyncTime && fetchedAt > 0 && <span>{t("最近同步 {0}", [new Date(fetchedAt).toLocaleTimeString(getLanguage(), { hour12: false })])}</span>}
          </span>
        )}
        {error && <span className="mt-2 block break-words text-micro text-red-500 dark:text-red-400">{usage ? t("上次额度 {0}%（≈{1} 张）：{2}", [displayPercent, images, t(error)]) : t("额度未知：{0}", [t(error)])}</span>}
        {expiryWarningText && <span className="mt-2 block text-micro font-medium tabular-nums text-amber-600 dark:text-amber-400">{expiryWarningText}</span>}
        {negative && <span className="mt-2 block text-micro text-red-500 dark:text-red-400">{t(gateway ? 'Opus 额度已用尽，请核对网关余额与策略' : "额度已用尽，生成将消耗 Anlas")}</span>}
      </> : <>
        {ribbon && (
          <svg
            viewBox={`0 0 ${ribbon.width} ${ribbon.height}`}
            className={`pointer-events-none absolute inset-0 h-full w-full ${ringClass}`}
            aria-hidden="true"
          >
            <g>
              <path
                d={ribbon.d}
                fill="none"
                stroke="currentColor"
                strokeWidth={ribbon.strokeWidth}
                strokeLinecap="round"
                className="text-gray-200 dark:text-gray-700/80"
              />
              <path
                data-opus-progress="true"
                d={ribbon.d}
                fill="none"
                stroke="currentColor"
                strokeWidth={ribbon.strokeWidth}
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray={100}
                strokeDashoffset={100 - ringPercent}
                strokeOpacity={ringPercent <= 0 ? 0 : 1}
                className={`transition-[stroke-dashoffset,opacity] duration-500 ease-out ${loading ? 'opacity-30' : ''}`}
              />
            </g>
            {loading && morphProgress > 0.65 && (
              <g className="origin-center animate-spin" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
                <circle
                  cx={ribbon.cx}
                  cy={ribbon.cy}
                  r={OPUS_COLLAPSED_RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeDasharray={`${OPUS_RING_CIRCUMFERENCE * 0.22} ${OPUS_RING_CIRCUMFERENCE * 0.78}`}
                />
              </g>
            )}
          </svg>
        )}

        {collapsed ? (
          <span
            className={`relative flex h-full w-full items-center justify-center ${ringClass}`}
            style={{ opacity: collapsedContentOpacity }}
          >
            <span className={`font-bold leading-none tracking-tight tabular-nums ${valueClass} ${syncBroken ? 'text-base' : percent > 99 || String(displayPercent).length >= 4 ? 'text-[9.5px]' : 'text-[10.5px]'}`}>
              {percentText}
            </span>
            {expiringSoon && !syncBroken && (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-2 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white bg-amber-500 text-[9px] font-bold leading-none text-white shadow-xs dark:border-gray-900"
              >!</span>
            )}
          </span>
        ) : (
          <span
            className="relative flex h-full w-full flex-col justify-between px-3 py-1.5"
            style={{ opacity: expandedContentOpacity }}
          >
            <span className="flex items-center justify-between gap-1.5 leading-none">
              <span className="flex min-w-0 items-center gap-1 text-xs font-medium text-gray-600 dark:text-gray-300">
                <span className="truncate">{t(quotaLabel)}</span>
                {poolActive && (
                  <span className="flex-none rounded-full bg-emerald-100 px-1.5 py-0.25 text-tiny font-bold tabular-nums text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    {poolBadgeLabel}
                  </span>
                )}
                {expiringSoon && !syncBroken && (
                  <span
                    aria-hidden="true"
                    className="flex h-3.5 w-3.5 flex-none items-center justify-center rounded-full bg-amber-500 text-[9px] font-bold leading-none text-white"
                  >!</span>
                )}
              </span>
              <span className={`flex shrink-0 items-center gap-1 font-bold leading-none tabular-nums ${ringClass} ${syncBroken ? 'text-sm' : 'text-xs'}`}>
                {loading && <RefreshCw aria-label={t(!info ? '正在同步' : '正在刷新 Opus 额度')} className="h-3 w-3 animate-spin opacity-75" />}
                <span className={valueClass}>{percentText}</span>
              </span>
            </span>

            <span className={`flex items-center justify-between gap-1.5 text-[11px] font-normal leading-none tabular-nums ${error ? 'text-red-500 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`}>
              {error ? (
                <span className="truncate">{t("同步失败，点击重试")}</span>
              ) : usage ? (
                <>
                  <span className="shrink-0">{t("≈{0} 张", [images])}</span>
                  {refillCompactSuffix && <span className="min-w-0 truncate opacity-85">{refillCompactSuffix}</span>}
                </>
              ) : (
                <span className="truncate">{t("正在同步…")}</span>
              )}
            </span>
          </span>
        )}
      </>}
    </button>
  );
};

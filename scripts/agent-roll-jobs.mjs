/** 助手只领取当前 Key 的单张回执，所有提交、记账和落盘仍由正式生成队列完成。 */
export function rollBalanceFromSubscription(subscription) {
  const remaining = subscription?.trainingStepsLeft;
  const points = Number.isFinite(remaining?.fixedTrainingStepsLeft) && Number.isFinite(remaining.purchasedTrainingSteps)
    ? remaining.fixedTrainingStepsLeft + remaining.purchasedTrainingSteps : null;
  return { available: Boolean(subscription), points, active: subscription?.active === true, tier: subscription?.tier, opus: subscription?.usage ?? null };
}

export const ROLL_SERIES_STOP_LABELS = {
  user_stop: '已手动停止连续 Roll',
  page_closed: '已与发起页面断开，连续 Roll 已停止',
  max_rounds: '已达到设定的最大轮数',
  opus_percent: '已达到 Opus 额度百分比停止线',
  points: '已达到点数停止线',
  quota_unknown: '无法核实剩余额度，已停止连续 Roll',
  record_full: '当前 Roll 记录已达容量上限',
  record_changed: 'Roll 记录已更新，请重新确认',
  generation_error: '生图出错，已停止连续 Roll',
  aborted: '连续 Roll 已中断',
};

export function ensureRollBalance(balance, limits, cost = 0) {
  const stop = code => { throw Object.assign(new Error(ROLL_SERIES_STOP_LABELS[code]), { code }); };
  if (!balance || balance.available === false) stop('quota_unknown');
  const { opus, points } = balance;
  if (opus?.isNegative || (Number.isFinite(opus?.percent) && opus.percent <= limits.stopAtPercent)) stop('opus_percent');
  if (Number.isFinite(points) && (points <= limits.stopAtPoints || points - cost < limits.stopAtPoints)) stop('points');
  if (!Number.isFinite(opus?.percent) || !Number.isFinite(points)) stop('quota_unknown');
}

/** 不接受模型提供的任务描述或授权上限。调用方持有 Worker 编译的配方与本次确认的单价。 */
export function createAgentRollJobs({ jobs, key, context, setInterval, keepAlive }) {
  const requireKey = () => {
    if (!key || !context.authorization?.startsWith('Bearer ')) throw new Error('请先设置 NovelAI Key');
  };
  async function submit(token, descriptor, approvedCost, signal, checkRollQuota) {
    setInterval();
    jobs.start(key, token, 1, undefined, { ...descriptor, approvedCost }, { ...context, checkRollQuota });
    const job = jobs.get(key, token);
    const cancel = () => jobs.cancel(key, token);
    let increased = false;
    const unsubscribe = jobs.subscribe(job, snapshot => {
      if (snapshot.state === 'awaiting_confirmation') { increased = true; cancel(); }
    });
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    try {
      await job.running;
      const result = jobs.snapshot(job);
      const historyId = result.historyIds[0];
      // 已经成图的任务即使收尾失败也返回真实历史 ID，绝不重发。
      const error = increased ? '费用高于本次确认的单价，已停止，请重新确认'
        : result.accountingFailed || result.accountingError ? result.accountingError || '图片已生成，但记账失败'
          : result.cleanupError || (result.state === 'succeeded' && historyId ? '' : result.error || '没有收到生成历史回执');
      return { historyId, ...(error ? { error, code: increased ? 'generation_confirmation_required' : result.code } : {}) };
    } finally {
      signal?.removeEventListener('abort', cancel);
      unsubscribe();
    }
  }
  return {
    // 报价复用队列的选 Key、实时额度与计费逻辑。仅运行 estimate，不登记任务或调用生图接口。
    async quoteRollGeneration(payload) {
      requireKey();
      let quote;
      const checkRollQuota = (subscription, cost, channel = 'standard') => {
        quote = { channel, cost, balance: rollBalanceFromSubscription(subscription) };
      };
      const cost = await jobs.estimate({ key, descriptor: { payload }, historyIds: [], context: { ...context, checkRollQuota } }, true);
      if (!quote || quote.cost !== cost || !Number.isFinite(cost) || cost < 0 ||
        (quote.channel !== 'per-use' && !quote.balance.available)) throw new Error('无法估算本次 Roll 费用');
      return quote;
    },
    async runRollJob(descriptor, { approvedCost, channel, signal, limits, checkPermission }) {
      signal?.throwIfAborted();
      requireKey();
      if (descriptor?.payload?.action !== 'generate' || !descriptor.history?.sourceChainId?.startsWith('style-roll:') ||
        descriptor.sequence || descriptor.autoApproveCost || !Number.isFinite(approvedCost) || approvedCost < 0 ||
        !['standard', 'pool', 'per-use'].includes(channel)) throw new Error('Roll 生成配置或费用授权无效');
      const checkRollQuota = (subscription, cost, actual = 'standard') => {
        signal?.throwIfAborted();
        checkPermission?.();
        if (actual !== channel) throw Object.assign(new Error('计费渠道已变化，请重新确认'), { code: 'roll_channel_changed' });
        if (limits) ensureRollBalance(rollBalanceFromSubscription(subscription), limits, cost);
      };
      const token = crypto.randomUUID();
      try {
        if (keepAlive) {
          try { await keepAlive(token, true); }
          catch { throw new Error('系统未允许后台生成，请回到前台后再试'); }
        }
        signal?.throwIfAborted();
        return await submit(token, descriptor, approvedCost, signal, checkRollQuota);
      } finally {
        if (keepAlive) try { await keepAlive(token, false); } catch { /* 释放失败由系统回收，保留真实回执。 */ }
      }
    },
  };
}

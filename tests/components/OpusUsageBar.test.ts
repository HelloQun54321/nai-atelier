// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_NAI_RUNTIME, NAI_RUNTIME_REFRESH_EVENT, refreshNaiRuntimeConfig } from '../../services/naiRuntime';
import { naiKeyPoolService } from '../../services/naiKeyPool';
import { setActiveNaiKey } from '../../services/naiKeyStorage';
import { naiKeyVault } from '../../services/naiKeyVault';
import { buildOpusRibbonPath, OpusUsageBar } from '../../components/OpusUsageBar';
import { LANGUAGES, setLanguage, t } from '../../services/i18n';

const responseFor = (payload: unknown) => ({
  ok: true,
  json: async () => payload,
  text: async () => '',
}) as Response;

describe('OpusUsageBar', () => {
  it('首次成员查询失败不显示官方权益；错误正文与来源提示支持五语', async () => {
    sessionStorage.setItem('nai_api_key', 'STA1N-first-error');
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true } })
      : new Response('{"error":"网关余额查询失败","upstreamStatus":403}', { status: 502 })));
    render(React.createElement(OpusUsageBar, { collapsed: false, showDetails: true }));
    await screen.findByRole('status', { name: /生成额度 同步失败/ });
    for (const language of LANGUAGES) {
      act(() => setLanguage(language.code));
      const card = screen.getByRole('status');
      expect(screen.getByText(t('生成额度'))).toBeTruthy();
      expect(card.title).toContain(t('网关余额查询失败'));
      expect(card.title).not.toContain('Opus');
      expect(card.textContent).not.toContain('upstreamStatus');
      if (language.code === 'en') expect(card.textContent).not.toMatch(/[\u3400-\u9fff]/);
    }
  });
  it.each([true, false])('成员额度标记来源，耗尽或停用不承诺官方付费路径 active=%s', async active => {
    sessionStorage.setItem('nai_api_key', `STA1N-quota-${active}`);
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true } })
      : responseFor({ source: 'gateway', tier: 3, active, trainingStepsLeft: { fixedTrainingStepsLeft: 0, purchasedTrainingSteps: 20 },
        ...(active ? { usage: { percent: 0, isNegative: true, timeUntilNextPercent: 0 } } : {}) })));
    render(React.createElement(OpusUsageBar, { collapsed: false, showDetails: true }));
    const card = await screen.findByRole('status', { name: active ? /Opus 额度/ : /网关权益不可用/ });
    expect(card.title).toContain('实际扣费以网关为准');
    expect(card.title).not.toContain('权限与扣费以官方响应为准');
    if (active) expect(screen.getByText('Opus 额度已用尽，请核对网关余额与策略')).toBeTruthy();
    else expect(screen.queryByText('订阅已过期')).toBeNull();
    expect(screen.queryByText('额度已用尽，生成将消耗 Anlas')).toBeNull();
  });
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    setLanguage('zh-CN');
    naiKeyPoolService._resetForTests();
    vi.unstubAllGlobals();
  });
  it.each([
    { label: '侧栏展开', props: { collapsed: false }, percent: 12.7773534897032, visible: '12.8', images: 221 },
    { label: '侧栏折叠', props: { collapsed: true }, percent: 12.7773534897032, visible: '12.8', images: 221 },
    { label: '设置与手机详情', props: { collapsed: false, showDetails: true }, percent: 12.7773534897032, visible: '12.8', images: 221 },
    { label: '整数补零', props: { collapsed: false }, percent: 12, visible: '12.0', images: 208 },
    { label: '零额度', props: { collapsed: false }, percent: 0, visible: '0.0', images: 0 },
    { label: '超过百分之百', props: { collapsed: false }, percent: 196.123456789, visible: '196.1', images: 3393 },
    { label: '估算保留原始精度', props: { collapsed: false, showDetails: true }, percent: 2.5148, visible: '2.5', images: 44 },
  ])('成员额度$label统一显示一位小数，估算不使用显示值', async ({ props, percent, visible, images }) => {
    sessionStorage.setItem('nai_api_key', `STA1N-decimal-${percent}-${props.collapsed}-${Boolean(props.showDetails)}`);
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true } })
      : responseFor({ source: 'gateway', tier: 3, active: true, usage: { percent, isNegative: false, timeUntilNextPercent: 0 } })));
    render(React.createElement(OpusUsageBar, props));
    const card = await screen.findByRole('status', { name: `Opus 额度 ${visible}%` });
    expect(screen.getByText(`${visible}%`)).toBeTruthy();
    expect(card.title).toContain(`Opus 额度：${visible}%（约 ${images} 张）`);
    if (!props.collapsed) expect(screen.getByText(`≈${images} 张`)).toBeTruthy();
  });

  it('成员网关带个人分配上限时按分配上限显示满圈与低额阈值，中心数字与张数仍保留真实值', async () => {
    const cases = [
      { percent: 25, capacity: 25, expectedVisible: '25.0%', expectedOffset: 0, expectedColor: 'text-emerald-500', expectedImages: 433 },
      { percent: 12.5, capacity: 25, expectedVisible: '12.5%', expectedOffset: 50, expectedColor: 'text-emerald-500', expectedImages: 216 },
      { percent: 5, capacity: 25, expectedVisible: '5.0%', expectedOffset: 80, expectedColor: 'text-amber-500', expectedImages: 87 },
    ];
    for (const item of cases) {
      cleanup();
      sessionStorage.setItem('nai_api_key', `STA1N-cap-${item.percent}-${item.capacity}`);
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
        ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true } })
        : responseFor({ source: 'gateway', gatewayManagedWallet: true, tier: 3, active: true, usage: { percent: item.percent, capacity: item.capacity, isNegative: false, timeUntilNextPercent: 0 } })));
      const { container } = render(React.createElement(OpusUsageBar, { collapsed: false }));
      const card = await screen.findByRole('status', { name: `Opus 额度 ${item.expectedVisible}` });
      expect(screen.getByText('Opus 额度')).toBeTruthy();
      expect(screen.getByText(item.expectedVisible)).toBeTruthy();
      expect(screen.getByText(`≈${item.expectedImages} 张`)).toBeTruthy();
      expect(card.title).toContain(`Opus 额度：${item.expectedVisible} / 25.0%（约 ${item.expectedImages} 张）`);
      expect(screen.getByText(item.expectedVisible).parentElement?.className).toContain(item.expectedColor);
      const offset = Number(container.querySelector('[data-opus-progress="true"]')?.getAttribute('stroke-dashoffset'));
      expect(offset).toBeCloseTo(item.expectedOffset, 4);
    }
  });

  it('按渠道在侧栏次行、详情与悬停展示预计回满时间：满额保持简洁，受限与普通中转不误报', async () => {
    // 1) 官方直连未满：侧栏合并显示回满时间，详情与悬停显示完整回满与日恢复速率
    sessionStorage.setItem('nai_api_key', 'pst-refill-official');
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true } })
      : responseFor({ tier: 3, active: true, usage: { percent: 80, isNegative: false, timeUntilNextPercent: 3600 } })));
    const officialView = render(React.createElement(OpusUsageBar, { collapsed: false }));
    const officialCard = await screen.findByRole('status', { name: 'Opus 额度 80%' });
    expect(screen.getByText('≈1384 张')).toBeTruthy();
    expect(screen.getByText('20小时后满')).toBeTruthy();
    expect(officialCard.title).toContain('预计 20小时 后回满');
    expect(officialCard.title).toContain('每日恢复 +24.0%');
    officialView.rerender(React.createElement(OpusUsageBar, { collapsed: false, showDetails: true }));
    expect(screen.getByText(/预计 20小时 后回满/)).toBeTruthy();
    cleanup();

    // 2) 拼车成员网关未满：直接使用网关精确 fullRefillSeconds 与 refillPerDay
    sessionStorage.setItem('nai_api_key', 'STA1N-refill-gateway');
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true } })
      : responseFor({ source: 'gateway', gatewayManagedWallet: true, tier: 3, active: true, usage: { percent: 18.5, capacity: 25, fullRefillSeconds: 100800, refillPerDay: 5.5, isNegative: false, timeUntilNextPercent: 0 } })));
    render(React.createElement(OpusUsageBar, { collapsed: false }));
    const memberCard = await screen.findByRole('status', { name: 'Opus 额度 18.5%' });
    expect(screen.getByText('≈320 张')).toBeTruthy();
    expect(screen.getByText('1天4小时后满')).toBeTruthy();
    expect(memberCard.title).toContain('预计 1天4小时 后回满');
    expect(memberCard.title).toContain('每日恢复 +5.5%');
    cleanup();

    // 3) 拼车成员网关满额：侧栏次行保持干净，不追加多余时间
    sessionStorage.setItem('nai_api_key', 'STA1N-refill-full');
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true } })
      : responseFor({ source: 'gateway', gatewayManagedWallet: true, tier: 3, active: true, usage: { percent: 25, capacity: 25, fullRefillSeconds: 0, refillPerDay: 0, isNegative: false, timeUntilNextPercent: 0 } })));
    render(React.createElement(OpusUsageBar, { collapsed: false }));
    const fullCard = await screen.findByRole('status', { name: 'Opus 额度 25.0%' });
    expect(screen.getByText('≈433 张')).toBeTruthy();
    expect(fullCard.title).toContain('当前已满');
    cleanup();

    // 4) 拼车成员网关恢复受限：显示恢复受限，不伪造回满时间
    sessionStorage.setItem('nai_api_key', 'STA1N-refill-limited');
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true } })
      : responseFor({ source: 'gateway', gatewayManagedWallet: true, tier: 3, active: true, usage: { percent: 12, capacity: 25, refillLimited: true, isNegative: false, timeUntilNextPercent: 6048 } })));
    const limitedView = render(React.createElement(OpusUsageBar, { collapsed: false }));
    await screen.findByRole('status', { name: 'Opus 额度 12.0%' });
    expect(screen.getByText('≈208 张')).toBeTruthy();
    expect(screen.getByText('恢复受限')).toBeTruthy();
    limitedView.rerender(React.createElement(OpusUsageBar, { collapsed: false, showDetails: true }));
    expect(screen.getByText('当前恢复受限，暂无法预计回满时间')).toBeTruthy();
    cleanup();

    // 5) 普通第三方网关（无 /api/me/quota）：未知个人上限时不猜测回满时间
    sessionStorage.setItem('nai_api_key', 'STA1N-refill-generic-gateway');
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true } })
      : responseFor({ source: 'gateway', tier: 3, active: true, usage: { percent: 25, isNegative: false, timeUntilNextPercent: 6048 } })));
    render(React.createElement(OpusUsageBar, { collapsed: false }));
    await screen.findByRole('status', { name: 'Opus 额度 25.0%' });
    expect(screen.getByText('≈433 张')).toBeTruthy();
    expect(screen.queryByText(/后满/)).toBeNull();
  });

  it('开启 Key 池后侧栏与详情按保管箱顺序展示当前轮换序号角标与带序号成员摘要', async () => {
    naiKeyVault.invalidateCache();
    sessionStorage.setItem('nai_api_key', 'STA1N-ui-pool-1');
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const jsonResponse = (payload: unknown) => new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
      if (url.startsWith('/api/novelai-runtime')) return jsonResponse({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true } });
      if (url === '/api/nai-key-vault') {
        return jsonResponse({
          entries: [
            { id: 'u1', name: '车位1', key: 'STA1N-ui-pool-1', gatewayUrl: 'https://g1.example', createdAt: 1 },
            { id: 'u2', name: '车位2', key: 'STA1N-ui-pool-2', gatewayUrl: 'https://g2.example', createdAt: 2 },
          ],
        });
      }
      if (url === '/api/nai-key-vault/pool') {
        if (init?.method === 'PUT') return jsonResponse({ pool: JSON.parse(String(init.body)) });
        // 即使 memberIds 逆序保存，编号仍按保管箱从上到下稳定为 #1 / #2
        return jsonResponse({ pool: { enabled: true, memberIds: ['u2', 'u1'] } });
      }
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      if (auth === 'Bearer STA1N-ui-pool-2') {
        return jsonResponse({ source: 'gateway', gatewayManagedWallet: true, tier: 3, active: true, usage: { percent: 18.5, capacity: 25, isNegative: false, timeUntilNextPercent: 0 } });
      }
      return jsonResponse({ source: 'gateway', gatewayManagedWallet: true, tier: 3, active: true, usage: { percent: 25, capacity: 25, isNegative: false, timeUntilNextPercent: 0 } });
    }));
    await naiKeyPoolService.set({ enabled: true, memberIds: ['u2', 'u1'] });
    const view = render(React.createElement(OpusUsageBar, { collapsed: false }));
    const card = await screen.findByRole('status', { name: 'Opus 额度 25.0%' });
    expect(await screen.findByText('池 #1')).toBeTruthy();
    expect(card.title).toContain('Key 池（满圈率优先）');
    expect(card.title).toContain('#1 车位1');
    expect(card.title).toContain('#2 车位2');

    // 轮换到第 2 把密钥后，侧栏角标实时更新为 池 #2
    act(() => { setActiveNaiKey('STA1N-ui-pool-2'); });
    expect(await screen.findByText('池 #2')).toBeTruthy();

    view.rerender(React.createElement(OpusUsageBar, { collapsed: false, showDetails: true }));
    expect(screen.getByText('池 #2')).toBeTruthy();
    expect(screen.getByText('#1')).toBeTruthy();
    expect(screen.getByText('#2')).toBeTruthy();
    expect(screen.getByText('车位1')).toBeTruthy();
    expect(screen.getByText('车位2')).toBeTruthy();
  });
  it('详情把额度与估算张数放入等宽两列，同步信息另起公共行，显式提示刷新', async () => {
    sessionStorage.setItem('nai_api_key', 'opus-details-synthetic-key');
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true } })
      : responseFor({ tier: 3, active: true, usage: { percent: 100, isNegative: false, timeUntilNextPercent: 0 } })));
    const view = render(React.createElement(OpusUsageBar, { collapsed: false, showDetails: true }));
    const count = await screen.findByText('≈1730 张');
    const quota = screen.getByText('剩余额度');
    const columns = quota.parentElement?.parentElement;
    expect(columns?.className).toContain('grid-cols-2');
    expect(count.parentElement?.parentElement).toBe(columns);
    expect(screen.getByRole('status').querySelector('.lucide-refresh-cw')).toBeTruthy();
    expect(screen.getByText(/最近同步/)).toBeTruthy();
    view.rerender(React.createElement(OpusUsageBar, { collapsed: false, showDetails: true, showSyncTime: false }));
    expect(screen.queryByText(/最近同步/)).toBeNull();
    expect(screen.getByText('100%')).toBeTruthy();
  });
  it.each([false, true])('详情刷新只改变原位动画，不新增文字行或改变内容结构，行内时间=%s', async showSyncTime => {
    sessionStorage.setItem('nai_api_key', `opus-stable-refresh-synthetic-${showSyncTime ? 'inline-time' : 'panel-time'}`);
    let finishRefresh!: (response: Response) => void;
    let attempts = 0;
    const payload = (percent: number) => ({ tier: 3, active: true, usage: { percent, isNegative: false, timeUntilNextPercent: 0 } });
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).startsWith('/api/novelai-runtime')) return responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true } });
      if (++attempts === 1) return responseFor(payload(100));
      return new Promise<Response>(resolve => { finishRefresh = resolve; });
    }));
    await refreshNaiRuntimeConfig();
    render(React.createElement(OpusUsageBar, { collapsed: false, showDetails: true, showSyncTime }));
    const card = await screen.findByRole('status', { name: /100%/ });
    const beforeText = card.textContent;
    const beforeRows = card.querySelectorAll('span').length;
    fireEvent.click(card);
    await waitFor(() => expect(card.getAttribute('aria-busy')).toBe('true'));
    expect(card.textContent).toBe(beforeText);
    expect(card.querySelectorAll('span')).toHaveLength(beforeRows);
    expect(screen.queryByText('正在同步…')).toBeNull();
    expect(card.querySelector('.lucide-refresh-cw')?.classList.contains('animate-spin')).toBe(true);
    expect(screen.getByLabelText('正在刷新 Opus 额度')).toBeTruthy();
    await act(async () => finishRefresh(responseFor(payload(99))));
    await waitFor(() => expect(card.getAttribute('aria-busy')).toBe('false'));
    expect(screen.getByText('99%')).toBeTruthy();
    expect(card.querySelectorAll('span')).toHaveLength(beforeRows);
  });

  it.each([
    { label: '侧栏展开', props: { collapsed: false }, percent: 59, negative: false, visible: '59%', color: 'text-emerald-500' },
    { label: '侧栏折叠', props: { collapsed: true }, percent: 59, negative: false, visible: '59%', color: 'text-emerald-500' },
    { label: '设置与手机详情', props: { collapsed: false, showDetails: true }, percent: 59, negative: false, visible: '59%', color: 'text-emerald-500' },
    { label: '低额度', props: { collapsed: false }, percent: 10, negative: false, visible: '10%', color: 'text-amber-500' },
    { label: '额度耗尽', props: { collapsed: false }, percent: 0, negative: true, visible: '0%', name: '已用尽', color: 'text-red-500' },
  ])('$label 的已知额度不被规则同步失败替换', async ({ props, percent, negative, visible, name, color }) => {
    sessionStorage.setItem('nai_api_key', `opus-runtime-warning-${percent}-${negative}-${Boolean(props.showDetails)}`);
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: false, reason: 'page', error: 'official page exposes no chunks' } })
      : responseFor({ tier: 3, active: true, usage: { percent, isNegative: negative, timeUntilNextPercent: 0 } })));
    await refreshNaiRuntimeConfig();
    render(React.createElement(OpusUsageBar, props));

    const card = await screen.findByRole('status', { name: new RegExp(name || visible) });
    expect(screen.getByText(visible)).toBeTruthy();
    expect(screen.queryByText('×')).toBeNull();
    // 规则同步降级不打断侧栏展示：不亮琥珀圆点，状态收进悬停提示和详情卡。
    expect(screen.queryByRole('img', { name: '计费规则同步异常' })).toBeNull();
    expect(screen.getByText(visible).parentElement?.className).toContain(color);
    expect(screen.getByText(visible).className).toContain(color.replace('-500', '-700'));
    expect(card.title).toContain('official page exposes no chunks');
  });

  it('额度仍在加载时规则同步失败只显示加载状态，不显示红叉或侧栏琥珀点', async () => {
    sessionStorage.setItem('nai_api_key', 'opus-runtime-warning-loading');
    let finishQuota!: (response: Response) => void;
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? Promise.resolve(responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: false, reason: 'page', error: 'official page exposes no chunks' } }))
      : new Promise<Response>(resolve => { finishQuota = resolve; })));
    await refreshNaiRuntimeConfig();
    render(React.createElement(OpusUsageBar, { collapsed: false }));

    expect(await screen.findByLabelText('正在同步')).toBeTruthy();
    expect(screen.queryByRole('img', { name: '计费规则同步异常' })).toBeNull();
    expect(screen.queryByText('×')).toBeNull();
    await act(async () => finishQuota(responseFor({ tier: 3, active: true, usage: { percent: 59, isNegative: false, timeUntilNextPercent: 0 } })));
    expect(await screen.findByText('59%')).toBeTruthy();
  });

  it('规则同步恢复后悬浮提示从沿用快照恢复为正常同步时间', async () => {
    sessionStorage.setItem('nai_api_key', 'opus-runtime-warning-recovery');
    let runtimeHealthy = false;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: runtimeHealthy
        ? { ok: true, extracted: ['all'], missed: [] }
        : { ok: false, reason: 'page', error: 'official page exposes no chunks' } })
      : responseFor({ tier: 3, active: true, usage: { percent: 59, isNegative: false, timeUntilNextPercent: 0 } })));
    await refreshNaiRuntimeConfig();
    render(React.createElement(OpusUsageBar, { collapsed: false }));

    const card = await screen.findByRole('status', { name: /59%/ });
    expect(card.title).toContain('费用规则沿用上次快照');
    runtimeHealthy = true;
    await act(async () => { window.dispatchEvent(new CustomEvent(NAI_RUNTIME_REFRESH_EVENT)); });
    await waitFor(() => expect(card.title).toContain('常量同步正常'));
    expect(screen.getByText('59%')).toBeTruthy();
  });

  it('切 Key 后同步失败保留红色错误行，点击后可重试恢复', async () => {
    sessionStorage.setItem('nai_api_key', 'pst-opus-error-key');
    let subscriptionAttempts = 0;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/novelai-runtime')) {
        return responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true, extracted: [], missed: [] } });
      }
      subscriptionAttempts += 1;
      if (subscriptionAttempts === 1) {
        return new Response('temporary subscription failure', { status: 502 });
      }
      return responseFor({ tier: 4, active: true, usage: { percent: 73, isNegative: false, timeUntilNextPercent: 1500 } });
    }));

    render(React.createElement(OpusUsageBar, { collapsed: false }));
    await waitFor(() => {
      expect(screen.getByRole('status', { name: /同步失败/ })).toBeTruthy();
      expect(screen.getByText('同步失败，点击重试')).toBeTruthy();
      expect(screen.getByText('×').parentElement?.className).toContain('text-red-500');
    });

    fireEvent.click(screen.getByRole('status', { name: /同步失败/ }));
    await waitFor(() => {
      expect(screen.getByRole('status', { name: /73%/ })).toBeTruthy();
      expect(screen.getByText(/≈1263 张/)).toBeTruthy();
    });
  });

  it('活动加成超过 100% 时显示官方真实额度和对应张数', async () => {
    sessionStorage.setItem('nai_api_key', 'pst-opus-bonus-key');
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/novelai-runtime')) {
        return responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true, extracted: [], missed: [] } });
      }
      return responseFor({ tier: 3, active: true, usage: { percent: 196, isNegative: false, timeUntilNextPercent: 0 } });
    }));

    const { container } = render(React.createElement(OpusUsageBar, { collapsed: false }));
    await waitFor(() => {
      expect(screen.getByRole('status', { name: /196%/ })).toBeTruthy();
      expect(screen.getByText('196%')).toBeTruthy();
      expect(screen.getByText('≈3391 张')).toBeTruthy();
    });
    expect(container.querySelector('[data-opus-progress="true"]')?.getAttribute('stroke-dashoffset')).toBe('0');
  });

  it('buildOpusRibbonPath 按卷尺机理在水平直条与闭环圆环之间零旋转连续过渡', () => {
    const line = buildOpusRibbonPath(170, 0);
    const mid = buildOpusRibbonPath(108, 0.5);
    const ring = buildOpusRibbonPath(46, 1);
    expect(line.strokeWidth).toBe(3.2);
    expect(line.d).toMatch(/^M 13\.5 29 L 156\.5 29$/);
    // 收卷中途同时包含顺时针圆弧与保持绝对水平的右尾线段
    expect(mid.d).toMatch(/A 16\.5 16\.5 0 0 1/);
    expect(mid.d).toMatch(/L [\d.]+ [\d.]+$/);
    expect(ring.strokeWidth).toBe(2.2);
    // 折叠闭环起点与终点重合于 12 点钟方向，形成完整圆环
    const startMatch = ring.d.match(/^M ([\d.]+) ([\d.]+)/);
    const endMatch = ring.d.match(/([\d.]+) ([\d.]+)$/);
    expect(startMatch?.[1]).toBe(endMatch?.[1]);
    expect(startMatch?.[2]).toBe(endMatch?.[2]);
  });

  it('订阅过期时显示付费状态，不显示残留 Opus 额度', async () => {
    sessionStorage.setItem('nai_api_key', 'pst-opus-expired-key');
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/novelai-runtime')) {
        return responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true, extracted: [], missed: [] } });
      }
      // 过期后官方仍可能返回 usage，不能把它作为免费权益。
      return responseFor({ tier: 0, active: false, trainingStepsLeft: { fixedTrainingStepsLeft: 0, purchasedTrainingSteps: 420 }, usage: { percent: 79, isNegative: false, timeUntilNextPercent: 7888 } });
    }));

    render(React.createElement(OpusUsageBar, { collapsed: false }));
    await waitFor(() => {
      expect(screen.getByRole('status', { name: /订阅已过期/ })).toBeTruthy();
    });
    // 过期后不显示残留免费额度
    expect(screen.queryByText('×')).toBeNull();
    expect(screen.queryByText('79%')).toBeNull();
    expect(screen.getByRole('status').title).toContain('Paid Anlas：420 点');
    expect(screen.getByText('免费权益不可用')).toBeTruthy();
    // 显示 Paid Anlas，不把订阅过期说成 Key 失效
    expect(screen.getByText('订阅已过期')).toBeTruthy();
    expect(screen.getByRole('status').className).toContain('text-amber-600');
  });

  it('订阅过期且没有余额时明确余额未知', async () => {
    sessionStorage.setItem('nai_api_key', 'pst-opus-expired-nousage-key'); // secret-scan: allow 测试用假密钥，非真实凭据
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/novelai-runtime')) {
        return responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true, extracted: [], missed: [] } });
      }
      // 网关保留订阅过期状态，但余额未知不伪造为 0。
      return responseFor({ tier: 0, active: false });
    }));

    render(React.createElement(OpusUsageBar, { collapsed: false }));
    await waitFor(() => {
      expect(screen.getByRole('status', { name: /订阅已过期/ })).toBeTruthy();
    });
    expect(screen.queryByText('×')).toBeNull();
    expect(screen.getByText('订阅已过期')).toBeTruthy();
    expect(screen.getByRole('status').title).toContain('Paid Anlas 余额未知');
  });

  it('Paid Anlas 为零也显示，折叠状态保留余额提示且点击仍可刷新', async () => {
    sessionStorage.setItem('nai_api_key', 'expired-zero-balance-test-key');
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: true } })
      : responseFor({ tier: 0, active: false, trainingStepsLeft: { fixedTrainingStepsLeft: 0, purchasedTrainingSteps: 0 } }));
    vi.stubGlobal('fetch', fetchMock);
    const view = render(React.createElement(OpusUsageBar, { collapsed: false }));
    expect((await screen.findByRole('status', { name: /Paid Anlas：0 点/ })).title).toContain('Paid Anlas：0 点');
    expect(screen.queryByText('Paid Anlas 余额未知')).toBeNull();
    view.rerender(React.createElement(OpusUsageBar, { collapsed: true }));
    const button = screen.getByRole('status', { name: /Paid Anlas：0 点/ });
    expect(button.title).toContain('可确认付费生成');
    const attempts = fetchMock.mock.calls.length;
    fireEvent.click(button);
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(attempts));
  });

  it('过期订阅展示余额时，规则快照状态低调收进悬浮提示不打断侧栏', async () => {
    sessionStorage.setItem('nai_api_key', 'expired-sync-warning-test-key');
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/novelai-runtime')
      ? responseFor({ ...DEFAULT_NAI_RUNTIME, syncedAt: Date.now(), health: { ok: false, reason: 'extract-failed', missed: ['freeMaxSteps'] } })
      : responseFor({ tier: 0, active: false, trainingStepsLeft: { fixedTrainingStepsLeft: 0, purchasedTrainingSteps: 420 } })));
    await refreshNaiRuntimeConfig();
    render(React.createElement(OpusUsageBar, { collapsed: false }));
    expect((await screen.findByRole('status', { name: /Paid Anlas：420 点/ })).title).toContain('Paid Anlas：420 点');
    expect(screen.queryByText('计费规则同步异常')).toBeNull();
    expect(screen.getByRole('status').title).toContain('费用规则沿用上次快照');
  });
});

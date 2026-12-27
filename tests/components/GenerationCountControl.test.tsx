// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GenerationCountControl } from '../../components/GenerationCountControl';
import { emitCloudQueueStatus, getCloudQueuePreferences, setCloudQueuePreferences } from '../../services/cloudQueue';
const queuePreferences = { enabled: true, serviceUrl: 'https://synthetic.example', greeting: '正在生成中～', showGreeting: true };
beforeEach(async () => {
  sessionStorage.clear(); localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(queuePreferences))));
  await getCloudQueuePreferences();
});
afterEach(() => { cleanup(); emitCloudQueueStatus(null); vi.unstubAllGlobals(); });
const actionSurface = (button: HTMLElement) => button.closest('.generation-action-button') as HTMLElement;
const state = { busy: true, completed: 2, total: 8, paused: false, pausing: false, waiting: [] };
const props = { count: 3, onCountChange: vi.fn(), series: null, onStop: vi.fn(), onQueue: vi.fn(), onGenerate: vi.fn(), costLabel: '90 Anlas' };

it.each([1280, 390])('%s 宽度生成选项位于主按钮右侧外挂翼并带边框底板，禁用生成仍能打开菜单且不提交', width => {
  vi.stubGlobal('innerWidth', width);
  const generate = vi.fn(), queue = vi.fn();
  render(<GenerationCountControl {...props} disabled onGenerate={generate} onQueue={queue} />);
  const main = screen.getByRole('button', { name: /生成.*3 张/ });
  const options = screen.getByRole('button', { name: '生成选项' });
  expect(main.contains(options)).toBe(false);
  expect(actionSurface(main).contains(options)).toBe(false);
  const rightWing = actionSurface(main).nextElementSibling as HTMLElement;
  expect(rightWing.classList.contains('generation-count-control__right-wing')).toBe(true);
  expect(rightWing.contains(options)).toBe(true);
  expect(options.classList.contains('appearance-reading-surface')).toBe(true);
  // 空闲态不再显示左侧禁用的进度／暂停死按钮。
  expect(screen.queryByRole('button', { name: '暂停生成' })).toBeNull();
  expect(options.tabIndex).toBe(0);
  options.focus(); expect(document.activeElement).toBe(options);
  expect(options.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(options);
  expect(options.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByRole('dialog', { name: '生成选项' })).toBeTruthy();
  expect(generate).not.toHaveBeenCalled(); expect(queue).not.toHaveBeenCalled();
});

it.each([false, true])('连续生成 %s 时空闲暂停队列明确说明不可用，菜单仍可追加且不恢复队列', continuousGenerationEnabled => {
  const generate = vi.fn(), queue = vi.fn(), toggle = vi.fn();
  render(<GenerationCountControl {...props} continuousGenerationEnabled={continuousGenerationEnabled} onGenerate={generate} onQueue={queue} onTogglePause={toggle}
    queueState={{ ...state, busy: false, completed: 0, total: 0, paused: true }} />);
  const main = screen.getByRole('button', { name: '队列已暂停' });
  expect(main.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(main); expect(generate).not.toHaveBeenCalled(); expect(toggle).not.toHaveBeenCalled();
  expect(main.textContent).not.toContain('90 Anlas');
  if (continuousGenerationEnabled) {
    fireEvent.click(screen.getByRole('button', { name: '生成选项' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: '生成选项' })).getByRole('button', { name: '加入队列' }));
    expect(queue).toHaveBeenCalledWith('end'); expect(toggle).not.toHaveBeenCalled();
  }
});

it.each([1280, 390])('%s 宽度主按钮居中对齐，活动态左右两翼对称外挂，公共排队状态点开后出现', async width => {
  vi.stubGlobal('innerWidth', width);
  emitCloudQueueStatus({ taskId: 'queue', phase: 'waiting', position: 2, queueSize: 4, cancelable: true });
  render(<GenerationCountControl {...props} busy queueState={state} generationState="generating" />);
  const left = screen.getByRole('button', { name: '暂停生成' });
  const main = screen.getByRole('button', { name: '云端排队 · 第 2 位' });
  const right = screen.getByRole('button', { name: 'Key 排队 2/4' });
  // 左侧精简为数字＋暂停图标，不再重复放与主按钮撞脸的图片图标。
  expect(left.querySelector('.lucide-images')).toBeNull();
  expect(left.textContent).toBe('2/8');
  expect(right.querySelector('.lucide-user-round')).toBeTruthy(); expect(right.textContent).toBe('2/4');
  expect(left.nextElementSibling).toBe(actionSurface(main));
  const options = screen.getByRole('button', { name: '生成选项' });
  const rightWing = actionSurface(main).nextElementSibling as HTMLElement;
  expect(rightWing.contains(options)).toBe(true);
  expect(rightWing.contains(right)).toBe(true);
  expect(left.classList.contains('lg:right-full')).toBe(true);
  expect(rightWing.classList.contains('lg:left-full')).toBe(true);
  expect(actionSurface(main).parentElement?.classList.contains('lg:max-w-[calc(100%-14rem)]')).toBe(true);
  expect(actionSurface(main).classList.contains('max-lg:!min-w-0')).toBe(true);
  expect(main.firstElementChild?.classList.contains('max-lg:!px-2')).toBe(true);
  for (const button of [left, options, right]) expect(button.classList.contains('min-h-10')).toBe(true);
  expect(screen.queryByRole('status')).toBeNull();
  fireEvent.click(right);
  expect(screen.getByRole('dialog', { name: 'Key 排队' })).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('前方 2 个任务');
  expect(screen.getByRole('button', { name: '取消排队' })).toBeTruthy();
  if (width < 768) fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  else fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('右侧只跟随当前 Key 公共排队勾选，关闭连续生成仍可查看，取消勾选立即收起', async () => {
  emitCloudQueueStatus({ taskId: 'queue', phase: 'waiting', position: 0, queueSize: 0 });
  render(<GenerationCountControl {...props} continuousGenerationEnabled={false} busy generationState="generating" />);
  expect(screen.queryByRole('button', { name: '暂停生成' })).toBeNull();
  const right = screen.getByRole('button', { name: 'Key 排队 0/0' });
  fireEvent.click(right);
  expect(screen.getByRole('dialog', { name: 'Key 排队' })).toBeTruthy();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ...queuePreferences, enabled: false }))));
  await act(async () => { await setCloudQueuePreferences({ ...queuePreferences, enabled: false }); });
  expect(screen.queryByRole('button', { name: /Key 排队/ })).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it.each([1280, 390])('%s 宽度恢复主按钮尺寸、图标，切换连续模式和费用显隐不缩小', width => {
  vi.stubGlobal('innerWidth', width);
  const view = render(<GenerationCountControl {...props} continuousGenerationEnabled={false} />);
  const main = screen.getByRole('button', { name: /生成.*90 Anlas/ });
  expect(actionSurface(main).parentElement?.classList.contains('lg:w-80')).toBe(true);
  expect(actionSurface(main).classList.contains('generation-action-button--workbench')).toBe(true);
  expect(actionSurface(main).classList.contains('rounded-full')).toBe(true);
  expect(actionSurface(main).classList.contains('lg:rounded-xl')).toBe(true);
  expect(main.querySelector('.lucide-image')).toBeTruthy();
  expect(main.firstElementChild?.classList.contains('px-4')).toBe(true);
  view.rerender(<GenerationCountControl {...props} continuousGenerationEnabled={false} busy disabled generationState="generating" />);
  expect(screen.getByRole('button', { name: '生成中…' })).toBe(main);
  expect(actionSurface(main).classList.contains('generation-action-button--workbench')).toBe(true);
  expect(actionSurface(main).parentElement?.classList.contains('lg:w-80')).toBe(true);
  view.rerender(<GenerationCountControl {...props} generationState="saving" queueState={state} />);
  expect(screen.getByRole('button', { name: '正在保存…' })).toBe(main);
  expect(actionSurface(main).classList.contains('generation-action-button--workbench')).toBe(true);
});

it('保存期间左侧进度胶囊与底栏菜单保持张数计数，不重复显示保存文案', () => {
  const view = render(<GenerationCountControl {...props} generationState="saving" queueState={state} />);
  expect(screen.getByRole('button', { name: '正在保存…' })).toBeTruthy();
  const pauseBtn = screen.getByRole('button', { name: '暂停生成' });
  expect(pauseBtn.textContent).toBe('2/8');
  view.rerender(<GenerationCountControl {...props} layout="dock" generationState="saving" queueState={state} />);
  fireEvent.click(screen.getByRole('button', { name: '生成选项' }));
  expect(within(screen.getByRole('dialog', { name: '生成选项' })).getByRole('button', { name: '暂停生成 2/8' })).toBeTruthy();
});

it.each([false, true])('连续生成 %s 时主按钮精准展示各生命周期阶段并防误触，真实执行亮起特效', continuousGenerationEnabled => {
  const queue = vi.fn(), generate = vi.fn();
  const common = { ...props, continuousGenerationEnabled, onQueue: queue, onGenerate: generate, busy: true, disabled: true, series: { current: 0, total: 3, stopping: false } };
  const view = render(<GenerationCountControl {...common} generationState="generating" queueState={state} />);
  const main = screen.getByRole('button', { name: '生成中…' });
  expect(actionSurface(main).classList.contains('generation-action-button--loading')).toBe(true);
  expect(main.getAttribute('aria-disabled')).toBe('true');
  expect(main.firstElementChild?.classList.contains('opacity-50')).toBe(false);
  // 生成期间点击主按钮不误触发生成或加入队列（追加排队走右侧选项菜单）。
  fireEvent.click(main);
  expect(queue).not.toHaveBeenCalled();
  expect(generate).not.toHaveBeenCalled();
  for (const [generationState, expectedLabel] of [
    ['preparing', '准备中…'],
    ['generating', '生成中…'],
    ['saving', '正在保存…'],
  ] as const) {
    view.rerender(<GenerationCountControl {...common} generationState={generationState} queueState={state} />);
    expect(screen.getByRole('button', { name: expectedLabel })).toBe(main);
    expect(actionSurface(main).classList.contains('generation-action-button--loading')).toBe(true);
  }
  for (const [generationStage, expectedLabel] of [
    ['checking_pool', '轮询密钥额度…'],
    ['checking_quota', '核实额度中…'],
    ['preparing_references', '处理参考图中…'],
  ] as const) {
    view.rerender(<GenerationCountControl {...common} generationState="preparing" generationStage={generationStage} queueState={state} />);
    expect(screen.getByRole('button', { name: expectedLabel })).toBe(main);
    expect(actionSurface(main).classList.contains('generation-action-button--loading')).toBe(true);
  }
  view.rerender(<GenerationCountControl {...common} generationState="generating" generationProgress={{ step: 14, total: 28 }} queueState={state} />);
  expect(screen.getByRole('button', { name: '采样 14 / 28' })).toBe(main);
  view.rerender(<GenerationCountControl {...common} generationState="saving" queueState={{ ...state, paused: true, pausing: true }} />);
  expect(actionSurface(main).classList.contains('generation-action-button--loading')).toBe(true);
  for (const [generationState, expectedLabel] of [
    ['paused', '已暂停'],
    ['waiting', '等待中…'],
    ['awaiting_confirmation', '等待确认费用'],
  ] as const) {
    view.rerender(<GenerationCountControl {...common} generationState={generationState} queueState={{ ...state, paused: generationState === 'paused' }} />);
    expect(screen.getByRole('button', { name: expectedLabel })).toBe(main);
    expect(actionSurface(main).classList.contains('generation-action-button--loading')).toBe(false);
  }
  view.rerender(<GenerationCountControl {...common} generationState="generating" queueState={{ ...state, paused: true }} />);
  expect(actionSurface(main).classList.contains('generation-action-button--loading')).toBe(false);
  view.rerender(<GenerationCountControl {...common} generationState="generating" queueState={state} />);
  expect(actionSurface(main).classList.contains('generation-action-button--loading')).toBe(true);
});

it('生成中在主按钮实时显示跳动秒表，切换到保存或完成后归零隐藏', () => {
  vi.useFakeTimers();
  try {
    const view = render(<GenerationCountControl {...props} busy generationState="generating" queueState={state} />);
    expect(screen.getByRole('button', { name: '生成中…' })).toBeTruthy();
    act(() => { vi.advanceTimersByTime(1400); });
    expect(screen.getByRole('button', { name: /生成中….*1\.4s/ })).toBeTruthy();
    view.rerender(<GenerationCountControl {...props} busy generationState="generating" generationProgress={{ step: 10, total: 28 }} queueState={state} />);
    expect(screen.getByRole('button', { name: /采样 10 \/ 28.*1\.4s/ })).toBeTruthy();
    view.rerender(<GenerationCountControl {...props} busy generationState="saving" queueState={state} />);
    expect(screen.getByRole('button', { name: '正在保存…' }).textContent).not.toContain('1.4s');
  } finally {
    vi.useRealTimers();
  }
});

it('短间隔显示等待下一张并保留特效，排队或云端等待时停止，菜单仍可排到下一位', () => {
  const queue = vi.fn();
  const common = { ...props, onQueue: queue, busy: true, series: { current: 1, total: 3, stopping: false }, generationState: 'waiting' as const };
  const view = render(<GenerationCountControl {...common} queueState={state} />);
  const main = screen.getByRole('button', { name: '等待下一张…' });
  expect(actionSurface(main).classList.contains('generation-action-button--loading')).toBe(true);
  view.rerender(<GenerationCountControl {...common} series={{ ...common.series, position: 1 }} queueState={state} />);
  expect(screen.getByRole('button', { name: '排队中 · 第 1 位' })).toBe(main);
  expect(actionSurface(main).classList.contains('generation-action-button--loading')).toBe(false);
  view.rerender(<GenerationCountControl {...common} generationState="generating" queueState={state} />);
  act(() => emitCloudQueueStatus({ taskId: 'synthetic-task', phase: 'waiting', position: 1 }));
  expect(screen.getByRole('button', { name: '云端排队 · 第 1 位' })).toBe(main);
  expect(actionSurface(main).classList.contains('generation-action-button--loading')).toBe(false);
  act(() => emitCloudQueueStatus({ taskId: 'synthetic-task', phase: 'generating' }));
  expect(actionSurface(main).classList.contains('generation-action-button--loading')).toBe(true);
  fireEvent.keyDown(main, { key: 'ArrowDown', altKey: true });
  fireEvent.click(within(screen.getByRole('dialog', { name: '生成选项' })).getByRole('button', { name: '排到下一位' }));
  expect(queue).toHaveBeenCalledWith('next');
});

it('拼车网关／中转（proxy: true）等待响应时按正常生成展示，保留扫光特效与实时计时，不误报云端排队', () => {
  vi.useFakeTimers();
  try {
    emitCloudQueueStatus({ taskId: 'gateway-task', phase: 'waiting', proxy: true, position: null, queueSize: null, cancelable: true });
    render(<GenerationCountControl {...props} busy generationState="generating" queueState={state} />);
    const main = screen.getByRole('button', { name: '生成中…' });
    expect(main.textContent).not.toContain('云端排队');
    expect(actionSurface(main).classList.contains('generation-action-button--loading')).toBe(true);
    act(() => { vi.advanceTimersByTime(1400); });
    expect(screen.getByRole('button', { name: /生成中….*1\.4s/ })).toBe(main);
  } finally {
    vi.useRealTimers();
  }
});
it.each([1280, 390])('%s 宽度间隔默认显示 2.0 秒，保留一位小数、失焦保存，可设 0，非法输入恢复且不触发生图', width => {
  vi.stubGlobal('innerWidth', width); const interval = vi.fn(), generate = vi.fn();
  const view = render(<GenerationCountControl {...props} onGenerate={generate} onIntervalChange={interval} queueState={state} />);
  fireEvent.keyDown(screen.getByRole('button', { name: '生成中…' }), { key: 'ArrowDown', altKey: true });
  const input = screen.getByLabelText('生成间隔') as HTMLInputElement;
  expect(input.value).toBe('2.0'); expect(input.inputMode).toBe('decimal');
  fireEvent.change(input, { target: { value: '0.5' } }); expect(interval).not.toHaveBeenCalled(); fireEvent.blur(input);
  expect(interval).toHaveBeenLastCalledWith(0.5); expect(input.value).toBe('0.5');
  view.rerender(<GenerationCountControl {...props} onIntervalChange={interval} intervalSeconds={4} queueState={state} />);
  expect(input.value).toBe('4.0');
  input.focus(); fireEvent.change(input, { target: { value: '4.2' } }); fireEvent.keyDown(input, { key: 'Enter' });
  expect(interval).toHaveBeenLastCalledWith(4.2); expect(input.value).toBe('4.2');
  fireEvent.change(input, { target: { value: '0' } }); fireEvent.blur(input);
  expect(interval).toHaveBeenLastCalledWith(0);
  for (const value of ['', '-1', '0.55', '3601']) { fireEvent.change(input, { target: { value } }); fireEvent.blur(input); expect(input.value).toBe('4.0'); }
  expect(interval).toHaveBeenCalledTimes(3); expect(generate).not.toHaveBeenCalled();
  view.rerender(<GenerationCountControl {...props} onIntervalChange={interval} intervalSeconds={4} intervalPending queueState={state} />);
  expect(input.disabled).toBe(true);
  expect(screen.getByLabelText('减少生成间隔')).toHaveProperty('disabled', true);
  expect(screen.getByLabelText('增加生成间隔')).toHaveProperty('disabled', true);
  fireEvent.click(screen.getByLabelText('减少生成间隔')); fireEvent.click(screen.getByLabelText('增加生成间隔'));
  expect(interval).toHaveBeenCalledTimes(3);
  view.rerender(<GenerationCountControl {...props} onIntervalChange={interval} intervalSeconds={4} queueState={state} />);
  expect(input.value).toBe('4.0'); expect(input.disabled).toBe(false);
});
it.each([1280, 390])('%s 宽度间隔按钮按十分之一秒增减并遵守 0.0～3600.0 边界', width => {
  vi.stubGlobal('innerWidth', width);
  const interval = vi.fn(), generate = vi.fn();
  const view = render(<GenerationCountControl {...props} onGenerate={generate} onIntervalChange={interval} intervalSeconds={0} />);
  fireEvent.keyDown(screen.getByRole('button', { name: /生成.*3 张/ }), { key: 'ArrowDown', altKey: true });
  const input = screen.getByLabelText('生成间隔') as HTMLInputElement;
  const decrease = screen.getByRole('button', { name: '减少生成间隔' });
  const increase = screen.getByRole('button', { name: '增加生成间隔' });
  expect(input.value).toBe('0.0'); expect(decrease).toHaveProperty('disabled', true);
  fireEvent.click(increase); expect(interval).toHaveBeenLastCalledWith(0.1);
  view.rerender(<GenerationCountControl {...props} onGenerate={generate} onIntervalChange={interval} intervalSeconds={0.1} />);
  fireEvent.click(decrease); expect(interval).toHaveBeenLastCalledWith(0);
  view.rerender(<GenerationCountControl {...props} onGenerate={generate} onIntervalChange={interval} intervalSeconds={3599.9} />);
  fireEvent.click(increase); expect(interval).toHaveBeenLastCalledWith(3600);
  view.rerender(<GenerationCountControl {...props} onGenerate={generate} onIntervalChange={interval} intervalSeconds={3600} />);
  expect(input.value).toBe('3600.0'); expect(increase).toHaveProperty('disabled', true);
  fireEvent.click(decrease); expect(interval).toHaveBeenLastCalledWith(3599.9);
  expect(generate).not.toHaveBeenCalled();
});

it('输入间隔后点加减只保存调整后的值一次', () => {
  const interval = vi.fn();
  render(<GenerationCountControl {...props} onIntervalChange={interval} intervalSeconds={2} />);
  fireEvent.keyDown(screen.getByRole('button', { name: /生成.*3 张/ }), { key: 'ArrowDown', altKey: true });
  const input = screen.getByLabelText('生成间隔') as HTMLInputElement;
  const increase = screen.getByRole('button', { name: '增加生成间隔' });
  input.focus(); fireEvent.change(input, { target: { value: '2.5' } });
  fireEvent.blur(input, { relatedTarget: increase });
  fireEvent.click(increase);
  expect(interval.mock.calls).toEqual([[2.6]]);
  expect(input.value).toBe('2.6');
});
it('关闭连续生成时空闲只保留单张生成，重新开启后恢复工作台选项', () => {
  const count = vi.fn(), interval = vi.fn(), queue = vi.fn(), generate = vi.fn();
  const view = render(<GenerationCountControl {...props} count={7} continuousGenerationEnabled={false} onCountChange={count} onIntervalChange={interval} onQueue={queue} onGenerate={generate} />);
  const main = screen.getByRole('button', { name: /生成.*90 Anlas/ });
  expect(screen.queryByText('0/0')).toBeNull();
  expect(screen.queryByText('7 张')).toBeNull();
  expect(screen.queryByLabelText('生成张数')).toBeNull();
  expect(screen.queryByLabelText('生成间隔')).toBeNull();
  expect(screen.queryByTitle('生成选项')).toBeNull();
  fireEvent.keyDown(main, { key: 'ArrowDown', altKey: true });
  expect(screen.queryByRole('dialog', { name: '生成选项' })).toBeNull();
  fireEvent.click(main);
  expect(generate).toHaveBeenCalledOnce(); expect(queue).not.toHaveBeenCalled();

  view.rerender(<GenerationCountControl {...props} count={1} continuousGenerationEnabled onCountChange={count} onIntervalChange={interval} onQueue={queue} onGenerate={generate} />);
  // 默认 1 张省略冗余的「1 张」文案，菜单内仍可调整生成张数与间隔。
  const singleMain = screen.getByRole('button', { name: /生成.*90 Anlas/ });
  expect(singleMain.textContent).not.toContain('1 张');
  fireEvent.keyDown(singleMain, { key: 'ArrowDown', altKey: true });
  expect((screen.getByLabelText('生成张数') as HTMLInputElement).value).toBe('1');
  expect((screen.getByLabelText('生成间隔') as HTMLInputElement).value).toBe('2.0');
  fireEvent.click(within(screen.getByRole('dialog', { name: '生成选项' })).getByRole('button', { name: '增加生成张数' }));
  expect(count).toHaveBeenLastCalledWith(2);
});

it('多把密钥时在生成选项内提供「使用密钥」并在主按钮底部展示密钥名，单把密钥不打扰', () => {
  const onSelectKeyId = vi.fn();
  const options = [
    { id: 'k1', name: '主号', busy: true, remainingPercent: 80 },
    { id: 'k2', name: '副号', busy: false, remainingPercent: 95 },
    { id: 'k3', name: '按次通道', perUse: true },
  ];
  const view = render(<GenerationCountControl {...props} keyOptions={[options[0]]} selectedKeyId="" onSelectKeyId={onSelectKeyId} />);
  fireEvent.click(screen.getByRole('button', { name: '生成选项' }));
  expect(screen.queryByLabelText('使用密钥')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '生成选项' }));

  view.rerender(<GenerationCountControl {...props} keyOptions={options} selectedKeyId="" autoKeyLabel="自动（Key 池）" onSelectKeyId={onSelectKeyId} />);
  const triggerDefault = screen.getByRole('button', { name: '生成选项' });
  expect(triggerDefault.textContent).toBe('');
  fireEvent.click(triggerDefault);
  const select = screen.getByLabelText('使用密钥') as HTMLSelectElement;
  expect(document.activeElement).not.toBe(select);
  expect(select.value).toBe('');
  expect(select.textContent).toContain('自动（Key 池）');
  expect(select.textContent).toContain('主号 · 生成中');
  expect(select.textContent).toContain('副号 · 95%');
  expect(select.textContent).toContain('按次通道 · 按次');
  fireEvent.change(select, { target: { value: 'k2' } });
  expect(onSelectKeyId).toHaveBeenCalledWith('k2');

  view.rerender(<GenerationCountControl {...props} keyOptions={options} selectedKeyId="k2" autoKeyLabel="自动（Key 池）" onSelectKeyId={onSelectKeyId} />);
  const primary = screen.getByRole('button', { name: /生成.*副号/ });
  expect(primary.textContent).toContain('副号');
  const triggerLocked = screen.getByRole('button', { name: '生成选项' });
  expect(triggerLocked.textContent).toBe('');
  expect(triggerLocked.getAttribute('title')).toBe('生成选项 · 使用密钥：副号');

  // 手机底栏主按钮仍保留指定的密钥名。
  view.rerender(<GenerationCountControl {...props} layout="dock" keyOptions={options} selectedKeyId="k2" autoKeyLabel="自动（Key 池）" onSelectKeyId={onSelectKeyId} />);
  const dockPrimary = screen.getByRole('button', { name: /生成.*使用密钥：副号/ });
  expect(dockPrimary.textContent).toContain('副号');
});

it('关闭连续生成时保留真实忙碌、暂停与系列管理，但不把空队伍当成正在生成', () => {
  const toggle = vi.fn(), queue = vi.fn(), generate = vi.fn();
  const view = render(<GenerationCountControl {...props} continuousGenerationEnabled={false} onTogglePause={toggle} onQueue={queue} onGenerate={generate} queueState={state} />);
  const busyButton = screen.getByRole('button', { name: '生成中…' });
  expect(busyButton.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(busyButton); expect(generate).not.toHaveBeenCalled(); expect(queue).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '暂停生成' })); expect(toggle).toHaveBeenCalledOnce();
  view.rerender(<GenerationCountControl {...props} continuousGenerationEnabled={false} busy onTogglePause={toggle} onQueue={queue} onGenerate={generate} queueState={{ ...state, busy: false, completed: 2, total: 2 }} />);
  expect(screen.getByRole('button', { name: '生成中…' }).getAttribute('aria-disabled')).toBe('true');

  view.rerender(<GenerationCountControl {...props} continuousGenerationEnabled={false} onTogglePause={toggle} onQueue={queue} onGenerate={generate} queueState={{ ...state, busy: true, completed: 2, total: 2, paused: true }} />);
  const pausedButton = screen.getByRole('button', { name: '队列已暂停' });
  expect(pausedButton.getAttribute('aria-disabled')).toBe('true');
  expect(screen.queryByText('0/0')).toBeNull();
  fireEvent.click(pausedButton); expect(generate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '继续生成' })); expect(toggle).toHaveBeenCalledTimes(2);

  view.rerender(<GenerationCountControl {...props} continuousGenerationEnabled={false} onTogglePause={toggle} onQueue={queue} onGenerate={generate} series={{ current: 1, total: 3, stopping: false }} />);
  expect(screen.getByRole('button', { name: '生成中…' }).getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: '暂停生成' })); expect(toggle).toHaveBeenCalledTimes(3);
  view.rerender(<GenerationCountControl {...props} continuousGenerationEnabled={false} busy onTogglePause={toggle} series={{ current: 2, total: 3, stopping: false }} />);
  expect(screen.queryByRole('button', { name: '暂停生成' })).toBeNull();

  view.rerender(<GenerationCountControl {...props} continuousGenerationEnabled={false} onTogglePause={toggle} onQueue={queue} onGenerate={generate} queueDisabled unavailableLabel="请先选择底图" queueState={state} />);
  expect(screen.getByRole('button', { name: '请先选择底图' })).toBeTruthy();
});

it('关闭连续生成后普通单张全程只显示生成主按钮，完成后可再次生成', () => {
  const generate = vi.fn(), queue = vi.fn(), pause = vi.fn();
  const control = { ...props, count: 1, continuousGenerationEnabled: false, onGenerate: generate, onQueue: queue, onTogglePause: pause };
  const view = render(<GenerationCountControl {...control} busy series={{ current: 0, total: 1, stopping: false }}
    queueState={{ busy: true, completed: 0, total: 1, paused: false, pausing: false, waiting: [] }} />);
  expect(screen.queryByText('0/1')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '生成中…' }));
  expect(generate).not.toHaveBeenCalled();
  expect(queue).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: '暂停生成' })).toBeNull();
  expect(screen.queryByRole('button', { name: '继续生成' })).toBeNull();
  view.rerender(<GenerationCountControl {...control} series={{ current: 1, total: 1, stopping: false }}
    queueState={{ busy: false, completed: 1, total: 1, paused: false, pausing: false, waiting: [] }} />);
  expect(screen.queryByText('1/1')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /生成.*90 Anlas/ }));
  expect(generate).toHaveBeenCalledOnce();
  expect(queue).not.toHaveBeenCalled();
});

it('已完成快照与残留完成系列不转成队列动作，空闲普通生成仍遵守 disabled', () => {
  const queue = vi.fn(), generate = vi.fn();
  const view = render(<GenerationCountControl {...props} onQueue={queue} onGenerate={generate} disabled queueState={{ ...state, busy: true, completed: 2, total: 2 }} />);
  const main = screen.getByRole('button', { name: /生成.*3 张/ });
  expect(main.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(main); expect(queue).not.toHaveBeenCalled(); expect(generate).not.toHaveBeenCalled();

  view.rerender(<GenerationCountControl {...props} onQueue={queue} onGenerate={generate} queueState={{ ...state, busy: true, completed: 2, total: 2 }} />);
  fireEvent.click(screen.getByRole('button', { name: /生成.*3 张/ }));
  expect(generate).toHaveBeenCalledOnce(); expect(queue).not.toHaveBeenCalled();

  view.rerender(<GenerationCountControl {...props} onQueue={queue} onGenerate={generate} series={{ current: 3, total: 3, stopping: false }} />);
  fireEvent.click(screen.getByRole('button', { name: /生成.*3 张/ }));
  expect(generate).toHaveBeenCalledTimes(2); expect(queue).not.toHaveBeenCalled();

  view.rerender(<GenerationCountControl {...props} continuousGenerationEnabled={false} onQueue={queue} onGenerate={generate} queueState={{ ...state, busy: true, completed: 2, total: 2 }} />);
  expect(screen.getByRole('button', { name: /生成.*90 Anlas/ })).toBeTruthy();
  expect(screen.queryByText('0/0')).toBeNull(); expect(screen.queryByText('3 张')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /生成.*90 Anlas/ }));
  expect(generate).toHaveBeenCalledTimes(3); expect(queue).not.toHaveBeenCalled();

  view.rerender(<GenerationCountControl {...props} continuousGenerationEnabled={false} onQueue={queue} onGenerate={generate} series={{ current: 3, total: 3, stopping: false }} />);
  fireEvent.click(screen.getByRole('button', { name: /生成.*90 Anlas/ }));
  expect(generate).toHaveBeenCalledTimes(4); expect(queue).not.toHaveBeenCalled();
});

it('关闭连续生成后仅剩的旧等待项仍可取消，菜单没有追加且空后自动收起', () => {
  const cancel = vi.fn(), queue = vi.fn(), generate = vi.fn();
  const waiting = [{ id: 'old', progress: { current: 0, total: 2, stopping: false, position: 1 }, onCancel: cancel }];
  const view = render(<GenerationCountControl {...props} continuousGenerationEnabled={false} onQueue={queue} onGenerate={generate} onIntervalChange={vi.fn()} queued={waiting} />);
  const main = screen.getByRole('button', { name: '生成中…' });
  fireEvent.keyDown(main, { key: 'ArrowDown', altKey: true });
  const panel = within(screen.getByRole('dialog', { name: '生成选项' }));
  expect(panel.getByText('2 张 · 等待第 1 位')).toBeTruthy();
  expect(panel.queryByLabelText('生成张数')).toBeNull();
  expect(panel.queryByLabelText('生成间隔')).toBeNull();
  expect(panel.queryByRole('button', { name: '加入队列' })).toBeNull();
  expect(panel.queryByRole('button', { name: '排到下一位' })).toBeNull();
  fireEvent.click(panel.getByRole('button', { name: '取消待生成任务' }));
  expect(cancel).toHaveBeenCalledOnce(); expect(queue).not.toHaveBeenCalled(); expect(generate).not.toHaveBeenCalled();

  view.rerender(<GenerationCountControl {...props} continuousGenerationEnabled={false} onQueue={queue} onGenerate={generate} onIntervalChange={vi.fn()} />);
  expect(screen.queryByRole('dialog', { name: '生成选项' })).toBeNull();
  expect(screen.queryByTitle('生成选项')).toBeNull();
  fireEvent.keyDown(main, { key: 'ArrowDown', altKey: true });
  expect(screen.queryByRole('dialog', { name: '生成选项' })).toBeNull();
});
it('生成中显示整队进度与实时状态，追加队列走右侧选项面板', () => {
  const queue = vi.fn(); const view = render(<GenerationCountControl {...props} onQueue={queue} queueState={state} />);
  expect(screen.getByText('2/8')).toBeTruthy();
  const main = screen.getByRole('button', { name: '生成中…' });
  fireEvent.click(main); expect(queue).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '生成选项' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: '生成选项' })).getByRole('button', { name: '加入队列' }));
  expect(queue).toHaveBeenCalledWith('end');
  view.rerender(<GenerationCountControl {...props} queueState={{ ...state, total: 11, completed: 3 }} />);
  expect(screen.getByText('3/11')).toBeTruthy(); expect(screen.queryByLabelText('生成张数')).toBeNull();
});
it('整队快照暂不可读时按后台已保存张数回退，全部完成后隐藏左侧进度钮', () => {
  const view = render(<GenerationCountControl {...props} series={{ current: 2, total: 3, stopping: false }} />);
  expect(screen.getByText('2/3')).toBeTruthy();
  view.rerender(<GenerationCountControl {...props} series={{ current: 3, total: 3, stopping: false }} />);
  expect(screen.queryByText('3/3')).toBeNull();
  expect(screen.queryByRole('button', { name: '暂停生成' })).toBeNull();
});
it('暂停中不可重复点击，保存后变继续，队列暂停仍能通过选项添加', () => {
  const toggle = vi.fn(), queue = vi.fn();
  const view = render(<GenerationCountControl {...props} onQueue={queue} onTogglePause={toggle} queueState={state} />);
  fireEvent.click(screen.getByRole('button', { name: '暂停生成' })); expect(toggle).toHaveBeenCalledOnce();
  view.rerender(<GenerationCountControl {...props} onTogglePause={toggle} queueState={{ ...state, paused: true, pausing: true }} />);
  expect(screen.getAllByRole('button', { name: '暂停中…' }).some(btn => (btn as HTMLButtonElement).disabled)).toBe(true);
  view.rerender(<GenerationCountControl {...props} onQueue={queue} onTogglePause={toggle} queueState={{ ...state, completed: 3, paused: true }} />);
  expect(screen.getByRole('button', { name: '已暂停' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '继续生成' })); expect(toggle).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole('button', { name: '生成选项' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: '生成选项' })).getByRole('button', { name: '加入队列' }));
  expect(queue).toHaveBeenCalledOnce();
});
it.each([1280, 390])('%s 宽度菜单收纳张数、插队和取消，Esc 归还焦点', width => {
  vi.stubGlobal('innerWidth', width); const queue = vi.fn(), count = vi.fn(), cancel = vi.fn();
  render(<GenerationCountControl {...props} onQueue={queue} onCountChange={count} queueState={state} queued={[{ id: 'test', progress: { current: 0, total: 3, stopping: false, position: 1 }, onCancel: cancel }]} />);
  const button = screen.getByRole('button', { name: '生成中…' }); button.focus(); fireEvent.keyDown(button, { key: 'ArrowDown', altKey: true });
  const panel = screen.getByRole('dialog', { name: '生成选项' });
  fireEvent.change(within(panel).getByLabelText('生成张数'), { target: { value: '4' } }); expect(count).toHaveBeenCalledWith(4);
  fireEvent.click(within(panel).getByRole('button', { name: '取消待生成任务' })); expect(cancel).toHaveBeenCalledOnce();
  fireEvent.click(within(panel).getByRole('button', { name: '排到下一位' })); expect(queue).toHaveBeenCalledWith('next');
  fireEvent.keyDown(button, { key: 'ArrowDown', altKey: true }); fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull(); expect(document.activeElement).toBe(button);
});
it('画布未就绪主按钮不发送，菜单仍可查看；空闲恢复生成且不显示禁用暂停钮', () => {
  const generate = vi.fn(), queue = vi.fn(); const view = render(<GenerationCountControl {...props} onGenerate={generate} onQueue={queue} disabled queueDisabled unavailableLabel="请先选择底图" />);
  const unavailable = screen.getByRole('button', { name: '请先选择底图' });
  fireEvent.click(unavailable); expect(generate).not.toHaveBeenCalled(); expect(queue).not.toHaveBeenCalled();
  fireEvent.keyDown(unavailable, { key: 'ArrowDown', altKey: true });
  expect(screen.getByRole('dialog', { name: '生成选项' })).toBeTruthy();
  view.rerender(<GenerationCountControl {...props} onGenerate={generate} queueState={{ ...state, busy: false, total: 0, completed: 0 }} />);
  expect(screen.queryByRole('button', { name: '暂停生成' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /生成.*3 张.*90 Anlas/ })); expect(generate).toHaveBeenCalledOnce();
});

it('底栏缺少蒙版时保留完整读屏原因，点击短提示不提交任务', () => {
  const generate = vi.fn(), queue = vi.fn();
  render(<GenerationCountControl {...props} layout="dock" disabled queueDisabled unavailableLabel="请先涂画重绘区域" onGenerate={generate} onQueue={queue} />);
  const button = screen.getByRole('button', { name: '请先涂画重绘区域' });
  expect(button.textContent).toBe('请先涂抹区域');
  expect(button.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(button);
  expect(generate).not.toHaveBeenCalled();
  expect(queue).not.toHaveBeenCalled();
});

it('底栏生成选项显示本次实际张数，关闭连生退回单张，点选项不生图', () => {
  const generate = vi.fn();
  const view = render(<GenerationCountControl {...props} layout="dock" onGenerate={generate} />);
  const options = () => screen.getByRole('button', { name: '生成选项' });
  expect(options().textContent).toBe('×3');
  view.rerender(<GenerationCountControl {...props} layout="dock" count={12} onGenerate={generate} />);
  expect(options().textContent).toBe('×12');
  view.rerender(<GenerationCountControl {...props} layout="dock" count={12} onGenerate={generate} continuousGenerationEnabled={false} />);
  expect(options().textContent).toBe('×1');
  fireEvent.click(options());
  const sheet = within(screen.getByRole('dialog', { name: '生成选项' }));
  expect(sheet.queryByLabelText('生成张数')).toBeNull();
  expect(generate).not.toHaveBeenCalled();
});

it('底栏主按钮只留短文案，费用与活动暂停收进生成选项', () => {
  const generate = vi.fn(), toggle = vi.fn();
  const view = render(<GenerationCountControl {...props} layout="dock" onGenerate={generate} onTogglePause={toggle} costLabel="消耗 Opus" />);
  const primary = screen.getByRole('button', { name: '生成 · 消耗 Opus' });
  expect(primary.textContent).toBe('生成');
  expect(screen.queryByRole('button', { name: /暂停生成/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '生成选项' }));
  const sheet = within(screen.getByRole('dialog', { name: '生成选项' }));
  expect(sheet.getByRole('status').textContent).toContain('消耗 Opus');
  expect(sheet.queryByRole('button', { name: '暂停生成' })).toBeNull();
  fireEvent.click(sheet.getByRole('button', { name: '关闭' }));
  view.rerender(<GenerationCountControl {...props} layout="dock" onGenerate={generate} onTogglePause={toggle} busy generationState="generating" series={{ current: 0, total: 1, stopping: false }} costLabel="消耗 Opus" />);
  fireEvent.click(screen.getByRole('button', { name: '生成选项' }));
  const busySheet = within(screen.getByRole('dialog', { name: '生成选项' }));
  expect(busySheet.getByRole('status').textContent).toContain('消耗 Opus');
  fireEvent.click(busySheet.getByRole('button', { name: '暂停生成 0/1' }));
  expect(toggle).toHaveBeenCalledOnce();
});

it('菜单内的紧凑张数控件支持加减、直接输入和下限，调整不会触发生图', () => {
  const count = vi.fn(), generate = vi.fn();
  const view = render(<GenerationCountControl {...props} count={1} onCountChange={count} onGenerate={generate} />);
  const main = screen.getByRole('button', { name: /生成.*90 Anlas/ });
  expect(main.textContent).not.toContain('1 张');
  fireEvent.keyDown(main, { key: 'ArrowDown', altKey: true });
  expect(screen.getByRole('button', { name: '减少生成张数' })).toHaveProperty('disabled', true);
  fireEvent.click(screen.getByRole('button', { name: '增加生成张数' })); expect(count).toHaveBeenLastCalledWith(2);
  view.rerender(<GenerationCountControl {...props} count={2} onCountChange={count} onGenerate={generate} />);
  fireEvent.click(screen.getByRole('button', { name: '减少生成张数' })); expect(count).toHaveBeenLastCalledWith(1);
  fireEvent.change(screen.getByLabelText('生成张数'), { target: { value: '0' } });
  expect(count).toHaveBeenCalledTimes(2);
  fireEvent.blur(screen.getByLabelText('生成张数')); expect((screen.getByLabelText('生成张数') as HTMLInputElement).value).toBe('2');
  expect(generate).not.toHaveBeenCalled();
});

it.each([false, true])('空闲与忙碌（%s）时菜单始终保留加入队列和下一位，操作位置准确', busy => {
  const queue = vi.fn(); render(<GenerationCountControl {...props} onQueue={queue} queueState={{ ...state, busy, total: busy ? 8 : 0 }} />);
  const open = () => fireEvent.keyDown(screen.getByRole('button', { name: busy ? '生成中…' : /生成.*3 张/ }), { key: 'ArrowDown', altKey: true });
  open(); fireEvent.click(within(screen.getByRole('dialog', { name: '生成选项' })).getByRole('button', { name: '加入队列' }));
  expect(queue).toHaveBeenLastCalledWith('end');
  open(); fireEvent.click(within(screen.getByRole('dialog', { name: '生成选项' })).getByRole('button', { name: '排到下一位' }));
  expect(queue).toHaveBeenLastCalledWith('next'); expect(screen.queryByRole('dialog')).toBeNull();
});

it('桌面调整宽度时菜单保持展开，切到手机断点才关闭', () => {
  vi.stubGlobal('innerWidth', 1280); render(<GenerationCountControl {...props} />);
  fireEvent.keyDown(screen.getByRole('button', { name: /生成.*3 张/ }), { key: 'ArrowDown', altKey: true });
  expect(screen.getByRole('dialog', { name: '生成选项' })).toBeTruthy();
  vi.stubGlobal('innerWidth', 1360); fireEvent(window, new Event('resize'));
  expect(screen.getByRole('dialog', { name: '生成选项' })).toBeTruthy();
  vi.stubGlobal('innerWidth', 390); fireEvent(window, new Event('resize'));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('桌面菜单锚定整个生成按钮的中心，不以右侧箭头为中心', () => {
  vi.stubGlobal('innerWidth', 1280); vi.stubGlobal('innerHeight', 800);
  render(<GenerationCountControl {...props} />);
  const button = screen.getByRole('button', { name: /生成.*3 张/ });
  vi.spyOn(actionSurface(button), 'getBoundingClientRect').mockReturnValue({ x: 600, y: 700, left: 600, top: 700, right: 800, bottom: 744, width: 200, height: 44, toJSON: () => ({}) });
  fireEvent.keyDown(button, { key: 'ArrowDown', altKey: true });
  expect(screen.getByRole('dialog', { name: '生成选项' }).style.left).toBe('700px');
});

it.each([1280, 390])('%s 保存末期计数已完成仍显示保存且不能再次生成', width => {
  vi.stubGlobal('innerWidth', width);
  const generate = vi.fn();
  render(<GenerationCountControl {...props} continuousGenerationEnabled={false} onGenerate={generate} generationState="saving" series={{ current: 1, total: 1, stopping: false }} queueState={{ ...state, completed: 1, total: 1 }} />);
  const button = screen.getByRole('button', { name: '正在保存…' });
  expect(button.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(button);
  expect(generate).not.toHaveBeenCalled();
});

it('间隔随机浮动是可选项：默认关闭，选择幅度后回传并保留原秒数', () => {
  const interval = vi.fn(), jitter = vi.fn();
  const view = render(<GenerationCountControl {...props} onIntervalChange={interval} onIntervalJitterChange={jitter} intervalSeconds={4} intervalJitterPercent={0} queueState={state} />);
  fireEvent.keyDown(screen.getByRole('button', { name: '生成中…' }), { key: 'ArrowDown', altKey: true });
  const select = screen.getByLabelText('间隔随机浮动幅度') as HTMLSelectElement;
  expect(select.value).toBe('0');
  expect(screen.getByText('关闭（固定间隔）')).toBeTruthy();
  fireEvent.change(select, { target: { value: '30' } });
  expect(jitter).toHaveBeenCalledWith(30);
  expect(interval).not.toHaveBeenCalled();
  view.rerender(<GenerationCountControl {...props} onIntervalChange={interval} onIntervalJitterChange={jitter} intervalSeconds={4} intervalJitterPercent={30} queueState={state} />);
  expect(select.value).toBe('30');
});

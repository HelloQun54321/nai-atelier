// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { MAX_TEXT_CHARS } from '../../services/agentAttachments';
import { promptAgentCoordinator, agentDraftFingerprint } from '../../services/promptAgentCoordinator';
import { promptAgentService } from '../../services/promptAgent';
import type { PromptAgentDraft } from '../../types';
import { getAgentPageClientId, registerAgentCommand, setAgentActiveView } from '../../services/agentCommands';

it('统一任务持有，重复运行拒绝，结束归还任务', async () => {
  let release!: () => void;
  const mock = vi.spyOn(promptAgentService, 'run').mockImplementation(() => new Promise<undefined>(resolve => { release = () => resolve(undefined); }));
  const input = { sessionId: 's', message: 'test', draft: {} as PromptAgentDraft, context: {} };
  const task = promptAgentCoordinator.run(input, () => {});
  expect(promptAgentCoordinator.running('s')).toBe(true);
  await expect(promptAgentCoordinator.run(input, () => {})).rejects.toThrow('已有任务');
  release(); await task;
  expect(promptAgentCoordinator.running('s')).toBe(false);
  mock.mockRestore();
});

it('客户端命令由任务持有层执行，重复事件只执行一次，并用可信会话覆盖伪造参数', async () => {
  setAgentActiveView('history');
  let release!: () => void;
  const callback = vi.fn();
  const cmdExec = vi.fn(async (args: Record<string, unknown>) => ({ seenSession: args.agentSessionId, ok: true }));
  const unregister = registerAgentCommand({ name: 'test_live_cmd', label: '测试命令', description: '', parameters: {}, execute: cmdExec });
  const control = vi.spyOn(promptAgentService, 'pageControl').mockImplementation(async (_session, action) => {
    if (action === 'ui_claim') return { execute: true, claimId: 'claim-1' };
    if (action === 'ui_result') release();
    return { ok: true };
  });
  const run = vi.spyOn(promptAgentService, 'run').mockImplementation(async (_input, onEvent) => {
    await new Promise<void>(resolve => {
      release = resolve;
      const req = { type: 'ui_request' as const, requestId: 'req-cmd-1', operation: { action: 'command' as const, command: 'test_live_cmd', args: { agentSessionId: 'forged' } } };
      onEvent(req);
      onEvent(req);
    });
  });
  try {
    await promptAgentCoordinator.run({ sessionId: 'actual-session', message: '运行命令', draft: {} as PromptAgentDraft, context: {} }, callback);
    expect(cmdExec).toHaveBeenCalledTimes(1);
    expect(cmdExec.mock.calls[0][0].agentSessionId).toBe('actual-session');
    expect(control.mock.calls.filter(([, action]) => action === 'ui_result')).toHaveLength(1);
    expect(control).toHaveBeenCalledWith('actual-session', 'ui_result', expect.objectContaining({ claimId: 'claim-1', result: expect.objectContaining({ ok: true, command: 'test_live_cmd', title: '生成历史' }) }));
    expect(callback).not.toHaveBeenCalled();
  } finally {
    unregister();
    run.mockRestore();
    control.mockRestore();
  }
});

it('输入与图片按会话隔离，文字可以跨组件恢复', () => {
  promptAgentCoordinator.saveComposer('a', 'draft a', [{ kind: 'image', bytes: 5, data: 'image', mimeType: 'image/png', name: 'a.png' }]);
  promptAgentCoordinator.saveComposer('b', 'draft b', []);
  expect(promptAgentCoordinator.loadComposer('a').text).toBe('draft a');
  expect(promptAgentCoordinator.loadComposer('b').attachments).toEqual([]);
  expect(agentDraftFingerprint({ prompt: 'a' })).not.toBe(agentDraftFingerprint({ prompt: 'b' }));
});

it('长草稿持久化上限与 MAX_TEXT_CHARS 对齐，不截断长剧本', () => {
  const overLimit = '剧'.repeat(MAX_TEXT_CHARS + 50);
  promptAgentCoordinator.saveComposer('long-script', overLimit, []);
  const stored = sessionStorage.getItem('nai-agent-composer-long-script') || '';
  expect(stored.length).toBe(MAX_TEXT_CHARS);
  sessionStorage.removeItem('nai-agent-composer-long-script');
});

it('浏览器禁用草稿存储仍能继续输入，不抛异常阻断界面', () => {
  const mock = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('quota'); });
  expect(() => promptAgentCoordinator.saveComposer('quota', 'pending text', [])).not.toThrow();
  expect(promptAgentCoordinator.loadComposer('quota').text).toBe('pending text');
  mock.mockRestore();
});

it('重连补送已完成回执，丢失回执的命令只报未重复执行', async () => {
  const cmdExec = vi.fn(() => ({ ran: true }));
  const unregister = registerAgentCommand({ name: 'noop_cmd', label: 'noop', description: '', parameters: {}, execute: cmdExec });
  const clientId = getAgentPageClientId();
  const cachedResult = { ok: true, command: 'noop_cmd', result: { ran: true } };
  const mock = vi.spyOn(promptAgentService, 'pageControl').mockImplementation(async (_s, action) => action === 'ui_claim' ? { execute: false, claimId: 'claimed' } : { ok: true });
  sessionStorage.setItem('nai-agent-page-receipt-recovered-result', JSON.stringify({ claimId: 'claimed', result: cachedResult }));
  const request = { operation: { action: 'command' as const, command: 'noop_cmd' }, clientId, expiresAt: Date.now() + 1000 };
  try {
    promptAgentCoordinator.resumePageRequests('recover', { status: 'running', clientDraft: {} as PromptAgentDraft, pendingUI: [{ ...request, requestId: 'recovered-result' }, { ...request, requestId: 'recovered-unknown' }] }, () => ({} as PromptAgentDraft));
    await vi.waitFor(() => expect(mock.mock.calls.filter(([, action]) => action === 'ui_result')).toHaveLength(2));
    expect(mock).toHaveBeenCalledWith('recover', 'ui_result', expect.objectContaining({ requestId: 'recovered-result', result: cachedResult }));
    expect(mock).toHaveBeenCalledWith('recover', 'ui_result', expect.objectContaining({ requestId: 'recovered-unknown', error: expect.stringContaining('未重复执行') }));
    expect(cmdExec).not.toHaveBeenCalled();
  } finally {
    unregister();
    promptAgentCoordinator.resumePageRequests('recover', { status: 'completed' }, () => ({} as PromptAgentDraft));
    mock.mockRestore();
  }
});

it('轮询恢复未执行命令一次，其他标签页和过期请求不执行', async () => {
  const cmdExec = vi.fn(() => ({ done: true }));
  const unregister = registerAgentCommand({ name: 'resume_cmd', label: 'resume', description: '', parameters: {}, execute: cmdExec });
  const clientId = getAgentPageClientId();
  const mock = vi.spyOn(promptAgentService, 'pageControl').mockImplementation(async (_s, action) => action === 'ui_claim' ? { execute: true, claimId: 'claim-new' } : { ok: true });
  const request = { requestId: 'recovered-new', operation: { action: 'command' as const, command: 'resume_cmd' }, clientId, expiresAt: Date.now() + 2000 };
  const task = { status: 'waiting_user_input', clientDraft: {} as PromptAgentDraft, pendingUI: [request, { ...request, requestId: 'wrong-client', clientId: 'someone-else' }, { ...request, requestId: 'expired', expiresAt: 1 }] };
  try {
    promptAgentCoordinator.resumePageRequests('recover-new', task, () => ({} as PromptAgentDraft));
    promptAgentCoordinator.resumePageRequests('recover-new', task, () => ({} as PromptAgentDraft));
    await vi.waitFor(() => expect(mock.mock.calls.filter(([, action]) => action === 'ui_result')).toHaveLength(1));
    expect(cmdExec).toHaveBeenCalledTimes(1);
    expect(mock.mock.calls.filter(([, action]) => action === 'ui_claim')).toHaveLength(1);
  } finally {
    unregister();
    promptAgentCoordinator.resumePageRequests('recover-new', { status: 'completed' }, () => ({} as PromptAgentDraft));
    mock.mockRestore();
  }
});

it('视图与草稿变更通过轻量事件驱动同步，不扫描 DOM', async () => {
  setAgentActiveView('playground');
  let draft = { params: { steps: 20 }, target: { chainId: 'playground', mode: 'text-to-image', fingerprint: 'before', name: '实验室' } } as PromptAgentDraft;
  let release!: () => void;
  const mock = vi.spyOn(promptAgentService, 'pageControl').mockResolvedValue({ ok: true });
  const run = vi.spyOn(promptAgentService, 'run').mockImplementation(() => new Promise(resolve => { release = () => resolve(undefined); }));
  const pending = promptAgentCoordinator.run({ sessionId: 'live-sync', message: '协作', draft, context: {} }, () => {}, () => draft);
  try {
    draft = { ...draft, params: { ...draft.params, steps: 23 }, target: { ...draft.target!, fingerprint: 'after' } };
    setAgentActiveView('history');
    await vi.waitFor(() => expect(mock).toHaveBeenCalledWith('live-sync', 'ui_context', expect.objectContaining({
      page: expect.objectContaining({ view: 'history', title: '生成历史' }),
      labSync: expect.objectContaining({ changes: [{ path: ['params', 'steps'], before: 20, after: 23 }] }),
    })));
    expect(run.mock.calls[0][0].context.clientSettings?.pageClientId).toBe(getAgentPageClientId());
  } finally {
    release();
    await pending;
    mock.mockRestore();
    run.mockRestore();
  }
});

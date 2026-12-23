import { isAgentTaskRunning, promptAgentService, type AgentPageRequest, type PromptAgentEvent, type PromptAgentMode, type PromptAgentTask, type PromptAgentSession } from './promptAgent';
import type { PromptAgentDraft } from '../types';
import { diffAgentClientDraft } from './agentLabSync.mjs';
import {
  executeAgentClientOperation,
  executeAgentCommand,
  getAgentActiveView,
  getAgentCommands,
  getAgentPageClientId,
  getAgentViewLabel,
  hasAgentCommand,
  subscribeAgentView,
} from './agentCommands';
import { subscribeAgentHost } from './agentHostRegistry';
import { getComicAgentSnapshot, subscribeComicAgentSnapshot } from './comicAgentContext';
import { MAX_TEXT_CHARS, type AgentAttachment } from './agentAttachments';

type RunInput = Parameters<typeof promptAgentService.run>[0];
const active = new Map<string, Promise<void>>();
const composers = new Map<string, { text: string; attachments: AgentAttachment[] }>();
let selectedSession: PromptAgentSession | undefined;
let initialSession: Promise<PromptAgentSession> | undefined;
type PageClient = { clientId: string; baseline: PromptAgentDraft; getDraft: () => PromptAgentDraft; stop: () => void; queue: Promise<void> };
const clients = new Map<string, PageClient>();
const executing = new Map<string, AbortController>();
const handled = new Set<string>();

const currentViewSummary = () => {
  const view = getAgentActiveView();
  const comic = view === 'comic' ? getComicAgentSnapshot() || undefined : undefined;
  return { view, title: getAgentViewLabel(view), capturedAt: Date.now(), ...(comic ? { comic } : {}) };
};

const stopClient = (sessionId: string) => {
  clients.get(sessionId)?.stop();
  clients.delete(sessionId);
};

const syncClientState = async (sessionId: string) => {
  const client = clients.get(sessionId);
  if (!client) return;
  const current = client.getDraft();
  const changes = diffAgentClientDraft(client.baseline, current);
  const sameTarget = current.target && client.baseline.target && current.target.chainId === client.baseline.target.chainId && current.target.mode === client.baseline.target.mode;
  const isComic = getAgentActiveView() === 'comic';
  await promptAgentService.pageControl(sessionId, 'ui_context', {
    clientId: client.clientId,
    page: currentViewSummary(),
    ...(isComic ? {}
      : !sameTarget && current.target && client.baseline.target
        ? { labRetarget: { targetBefore: client.baseline.target, draft: current } }
        : sameTarget && (changes.length || current.target?.fingerprint !== client.baseline.target?.fingerprint)
          ? { labSync: { targetBefore: client.baseline.target, targetAfter: current.target, changes } }
          : {}),
  });
  if (current.target) client.baseline = structuredClone(current);
};

const enqueue = (sessionId: string, work: () => Promise<void>) => {
  const client = clients.get(sessionId);
  if (!client) return work();
  const task = client.queue.catch(() => {}).then(work);
  client.queue = task;
  return task;
};

const attachClient = (sessionId: string, baseline: PromptAgentDraft, getDraft: () => PromptAgentDraft) => {
  if (clients.has(sessionId)) {
    clients.get(sessionId)!.getDraft = getDraft;
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const scheduleSync = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      void enqueue(sessionId, () => syncClientState(sessionId)).catch(() => { /* 服务结束或暂时断线时由任务轮询重新附着。 */ });
    }, 120);
  };
  const stopHost = subscribeAgentHost(scheduleSync);
  const stopView = subscribeAgentView(scheduleSync);
  const stopComic = subscribeComicAgentSnapshot(scheduleSync);
  const client: PageClient = {
    clientId: getAgentPageClientId(),
    baseline: structuredClone(baseline),
    getDraft,
    queue: Promise.resolve(),
    stop: () => {
      if (timer) clearTimeout(timer);
      stopHost();
      stopView();
      stopComic();
    },
  };
  clients.set(sessionId, client);
};

type Receipt = { claimId: string; result?: Record<string, unknown>; error?: string };
const ledgerKey = (requestId: string) => `nai-agent-page-receipt-${requestId}`;
const readReceipt = (requestId: string): Receipt | null => {
  try { return JSON.parse(sessionStorage.getItem(ledgerKey(requestId)) || 'null'); } catch { return null; }
};
const saveReceipt = (requestId: string, receipt: Receipt) => {
  try {
    sessionStorage.setItem(ledgerKey(requestId), JSON.stringify(receipt));
    const keys = Object.keys(sessionStorage).filter(key => key.startsWith('nai-agent-page-receipt-'));
    for (const key of keys.slice(0, Math.max(0, keys.length - 8))) sessionStorage.removeItem(key);
  } catch { /* 服务端认领仍保证不重复执行。 */ }
};

const handleClientRequest = async (sessionId: string, request: AgentPageRequest) => {
  if (handled.has(request.requestId) || executing.has(request.requestId) || request.clientId && request.clientId !== getAgentPageClientId() || request.expiresAt && request.expiresAt <= Date.now()) return;
  const controller = new AbortController();
  executing.set(request.requestId, controller);
  const timer = request.expiresAt ? setTimeout(() => controller.abort(), Math.max(0, request.expiresAt - Date.now())) : undefined;
  try {
    await enqueue(sessionId, async () => {
      controller.signal.throwIfAborted();
      const claimed = await promptAgentService.pageControl(sessionId, 'ui_claim', { requestId: request.requestId, clientId: getAgentPageClientId() });
      if (!claimed.claimId) throw new Error('客户端请求未取得执行回执');
      let receipt = readReceipt(request.requestId);
      if (receipt?.claimId !== claimed.claimId) receipt = null;
      if (!claimed.execute && !receipt?.result && !receipt?.error) receipt = { claimId: claimed.claimId, error: '上次客户端命令回执未送达，未重复执行' };
      if (!receipt?.result && !receipt?.error) {
        receipt = { claimId: claimed.claimId };
        saveReceipt(request.requestId, receipt);
        try {
          await syncClientState(sessionId);
          controller.signal.throwIfAborted();
          const commands = getAgentCommands();
          const hasRawState = hasAgentCommand('get_prompt_version_state');
          const cmdName = request.operation.action === 'command' ? request.operation.command : '';
          const mutates = request.operation.action === 'command' && !commands.find(item => item.name === cmdName)?.readOnly;
          const readRaw = async () => (await executeAgentCommand('get_prompt_version_state', {}, true, controller.signal) as { draft: PromptAgentDraft }).draft;
          let checkpoint: { versionId: string } | undefined;
          let rawBefore: PromptAgentDraft | undefined;
          if (hasRawState && mutates && cmdName !== 'restore_prompt_version' && cmdName === 'configure_lab_controls') {
            rawBefore = await readRaw();
            checkpoint = await promptAgentService.savePromptVersion(sessionId, { draft: rawBefore, source: 'page', reason: 'before_page_edit', changeId: request.requestId });
          }
          const operation = { ...request.operation, agentSessionId: sessionId };
          receipt.result = await executeAgentClientOperation(operation, controller.signal);
          if (checkpoint && rawBefore) {
            try {
              const after = await readRaw();
              if (after.target?.chainId === rawBefore.target?.chainId && after.target?.mode === rawBefore.target?.mode) {
                await promptAgentService.finishPromptVersion(sessionId, checkpoint.versionId, after);
              }
            } catch { /* 版本收尾失败不覆盖已完成结果 */ }
          }
          await syncClientState(sessionId);
        } catch (error) {
          receipt.error = error instanceof Error ? error.message : '客户端命令执行失败';
        }
        saveReceipt(request.requestId, receipt);
      }
      controller.signal.throwIfAborted();
      await promptAgentService.pageControl(sessionId, 'ui_result', { requestId: request.requestId, clientId: getAgentPageClientId(), ...receipt });
      handled.add(request.requestId);
      if (handled.size > 300) handled.delete(handled.values().next().value!);
      try { sessionStorage.removeItem(ledgerKey(request.requestId)); } catch { /* ignore */ }
    });
  } finally {
    clearTimeout(timer);
    executing.delete(request.requestId);
  }
};

/** 标签页内统一持有任务，编辑器卸载不会关闭请求；电脑服务负责跨设备恢复。 */
export const promptAgentCoordinator = {
  selectedSessionId: () => selectedSession?.id || '',
  selectSession(session?: PromptAgentSession) { selectedSession = session; },
  async ensureSession(items: PromptAgentSession[], initialAgentMode?: PromptAgentMode) {
    if (!selectedSession) {
      initialSession ||= promptAgentService.createSession(initialAgentMode ? { agentMode: initialAgentMode } : {}).then(created => {
        selectedSession ||= created;
        return created;
      }).finally(() => { initialSession = undefined; });
      await initialSession;
    }
    const current = selectedSession!;
    const latest = items.find(item => item.id === current.id);
    if (latest) selectedSession = latest;
    return latest ? items : [current, ...items];
  },
  running: (sessionId: string) => active.has(sessionId),
  run(input: RunInput, onEvent: (event: PromptAgentEvent) => void, getDraft: () => PromptAgentDraft = () => input.draft) {
    if (active.has(input.sessionId)) return Promise.reject(new Error('这个会话已有任务在执行'));
    attachClient(input.sessionId, input.draft, getDraft);
    const agentMode: PromptAgentMode = input.agentMode
      || (selectedSession?.id === input.sessionId ? selectedSession.agentMode : undefined)
      || 'default';
    const nextInput = {
      ...input,
      agentMode,
      context: {
        ...input.context,
        clientSettings: {
          ...input.context.clientSettings,
          agentMode,
          pageClientId: getAgentPageClientId(),
          currentPage: currentViewSummary(),
        },
      },
    };
    const task = promptAgentService.run(nextInput, event => {
      if (event.type === 'ui_request') {
        void handleClientRequest(input.sessionId, event).catch(() => { /* 等待中的请求由重连轮询恢复 */ });
      } else if (event.type === 'ui_cancel') {
        executing.get(event.requestId)?.abort();
      } else onEvent(event);
    }).finally(() => { active.delete(input.sessionId); stopClient(input.sessionId); });
    active.set(input.sessionId, task);
    return task;
  },
  resumePageRequests(sessionId: string, task: PromptAgentTask, getDraft: () => PromptAgentDraft) {
    if (!isAgentTaskRunning(task.status)) { if (!active.has(sessionId)) stopClient(sessionId); return; }
    if (task.clientDraft) attachClient(sessionId, task.clientDraft, getDraft);
    for (const request of task.pendingUI || []) void handleClientRequest(sessionId, request).catch(() => {});
  },
  saveComposer(sessionId: string, text: string, attachments: AgentAttachment[]) {
    if (!sessionId) return;
    composers.set(sessionId, { text, attachments: attachments.slice(0, 10) });
    while (composers.size > 8) composers.delete(composers.keys().next().value!);
    try { sessionStorage.setItem(`nai-agent-composer-${sessionId}`, text.slice(0, MAX_TEXT_CHARS)); } catch { /* ignore */ }
  },
  loadComposer(sessionId: string) {
    const saved = composers.get(sessionId);
    if (saved) return saved;
    let text = '';
    try { text = sessionStorage.getItem(`nai-agent-composer-${sessionId}`) || ''; } catch { /* ignore */ }
    return { text, attachments: [] };
  },
};

export const agentDraftFingerprint = (value: unknown) => {
  let hash = 2166136261;
  for (const character of JSON.stringify(value)) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(16);
};

export const agentDraftFields = ['basePrompt', 'subjectPrompt', 'negativePrompt', 'modules', 'params'] as const;
export const agentDraftChangedFields = (current: PromptAgentDraft, proposed: PromptAgentDraft) => agentDraftFields.filter(field => JSON.stringify(current[field]) !== JSON.stringify(proposed[field]));
export const mergeAgentDraftFields = (current: PromptAgentDraft, proposed: PromptAgentDraft, fields: ReadonlyArray<typeof agentDraftFields[number]>): PromptAgentDraft => ({ ...current, ...Object.fromEntries(fields.map(field => [field, proposed[field]])) });

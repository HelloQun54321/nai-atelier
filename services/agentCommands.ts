import { useEffect, useRef } from 'react';
import { createUuid } from './id';

/**
 * 纯逻辑客户端命令注册表（Live State Bridge）：
 * 仅承载内存草稿、像素/漫画画布和纯视图辅助命令，不扫描 DOM 或依赖可见性样式。
 */
export interface AgentCommand {
  name: string;
  label: string;
  description: string;
  parameters: Record<string, unknown>;
  readOnly?: boolean;
  /** 可选保留，兼容旧调用方签名，不再用于 DOM 样式扫描。 */
  scope?: () => HTMLElement | null;
  execute: (args: Record<string, unknown>, signal?: AbortSignal) => unknown | Promise<unknown>;
}

export interface AgentClientOperation {
  action: 'command' | 'navigate';
  command?: string;
  args?: Record<string, unknown>;
  view?: string;
  permissionMode?: 'read_only' | 'standard' | 'full';
  agentSessionId?: string;
}

const SUPPORTED_VIEWS: Record<string, string> = {
  list: '风格串',
  characters: '角色库',
  'content-library': '提示词库',
  prompts: '提示词库',
  'content-roll': '提示词库 · 随机搭配',
  'content-roll-library': '提示词库 · 组合库',
  library: '画师库',
  aitag: 'AITag',
  danbooru: 'Danbooru',
  pixiv: 'Pixiv',
  codex: '所长法典',
  inspiration: '收藏库',
  history: '生成历史',
  footprint: '创作足迹',
  playground: '生图实验室',
  comic: '漫画工坊',
  roll: 'Roll 串',
  edit: '风格串编辑器',
};

const bootId = Math.random().toString(36).slice(2, 10);
const commands = new Map<symbol, AgentCommand>();
const viewListeners = new Set<() => void>();
let currentView = 'playground';

export const getAgentViewLabel = (view: string) => SUPPORTED_VIEWS[view] || view || '工坊';

export const setAgentActiveView = (view: string) => {
  if (!view || view === currentView) return;
  currentView = view;
  for (const listener of viewListeners) listener();
};

export const getAgentActiveView = () => currentView;

export const subscribeAgentView = (listener: () => void) => {
  viewListeners.add(listener);
  return () => { viewListeners.delete(listener); };
};

export const getAgentPageClientId = () => {
  try {
    let id = sessionStorage.getItem('nai-agent-page-client');
    if (!id) {
      id = createUuid();
      sessionStorage.setItem('nai-agent-page-client', id);
    }
    return id;
  } catch {
    return bootId;
  }
};

export const registerAgentCommand = (command: AgentCommand) => {
  const id = Symbol(command.name);
  commands.set(id, command);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('nai-agent-capabilities-changed'));
  return () => {
    commands.delete(id);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('nai-agent-capabilities-changed'));
  };
};

export const getAgentCommands = () =>
  [...commands.values()].map(({ name, label, description, parameters, readOnly }) => ({
    name,
    label,
    description,
    parameters,
    readOnly: Boolean(readOnly),
  }));

export const hasAgentCommand = (name: string) => [...commands.values()].some(item => item.name === name);

export const executeAgentCommand = async (
  name: string,
  args: Record<string, unknown>,
  readOnly: boolean,
  signal?: AbortSignal,
) => {
  // 同名命令优先执行最近注册的实例（例如前景编辑器覆盖后台默认项）。
  const list = [...commands.values()];
  const command = [...list].reverse().find(item => item.name === name);
  if (!command) throw new Error(`当前客户端未挂载「${name}」命令`);
  if (readOnly && !command.readOnly) throw new Error('当前为只读权限，不能修改客户端状态');
  signal?.throwIfAborted();
  return command.execute(args, signal);
};

export const executeAgentClientOperation = async (
  operation: AgentClientOperation,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> => {
  signal?.throwIfAborted();
  if (operation.action === 'navigate') {
    const view = String(operation.view || '');
    if (!view || !SUPPORTED_VIEWS[view] || view === 'edit') throw new Error('请选择支持的项目页面');
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        if (error) reject(error);
        else resolve();
      };
      const abort = () => finish(new Error('页面切换已停止'));
      const timer = setTimeout(() => finish(new Error('页面切换未收到回执')), 8000);
      signal?.addEventListener('abort', abort, { once: true });
      window.dispatchEvent(new CustomEvent('nai-agent-page-navigate', { detail: { view, resolve: () => finish(), reject: finish } }));
    });
    setAgentActiveView(view);
    return { ok: true, view, title: getAgentViewLabel(view) };
  }
  if (operation.action === 'command') {
    const name = String(operation.command || '');
    if (!name) throw new Error('缺少客户端命令名');
    const result = await executeAgentCommand(
      name,
      {
        ...(operation.args || {}),
        agentPermissionMode: operation.permissionMode || 'standard',
        agentSessionId: operation.agentSessionId,
      },
      operation.permissionMode === 'read_only',
      signal,
    );
    return { ok: true, command: name, view: currentView, title: getAgentViewLabel(currentView), result };
  }
  throw new Error('不支持的客户端桥接操作');
};

export const useAgentCommand = (command: AgentCommand) => {
  const latest = useRef(command);
  latest.current = command;
  useEffect(() => registerAgentCommand({
    ...latest.current,
    execute: (args, signal) => latest.current.execute(args, signal),
  }), [command.name]);
};

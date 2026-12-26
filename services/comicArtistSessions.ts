import { promptAgentService, type PromptAgentMode, type PromptAgentSession } from './promptAgent';
import { promptAgentCoordinator } from './promptAgentCoordinator';

const storageKey = 'nai-agent-comic-sessions';

// 只记作品与会话的对应关系。历史、输入草稿和运行状态仍由原有助手维护。
const readLinks = (): Map<string, string> => {
  try { return new Map(JSON.parse(localStorage.getItem(storageKey) || '[]')); }
  catch { return new Map(); }
};

export const rememberComicSession = (bookId: string, session: PromptAgentSession) => {
  if (!bookId || session.agentMode !== 'cartoonist') return;
  const links = readLinks();
  if (links.get(bookId) === session.id) return;
  for (const [key, id] of links) if (id === session.id) links.delete(key);
  links.set(bookId, session.id);
  try { localStorage.setItem(storageKey, JSON.stringify([...links])); } catch { /* 浏览器禁止写入时仍可继续对话。 */ }
};

export const findComicSession = (bookId: string, sessions: PromptAgentSession[], occupiedId?: string) => {
  const linked = readLinks().get(bookId);
  const comics = sessions.filter(item => item.agentMode === 'cartoonist');
  return comics.find(item => item.id === linked) || comics.find(item => {
    // 没有消息也可能已有手写草稿或正在等第一条回复，不能借给其他作品。
    if (item.id === occupiedId || item.messageCount !== 0 || item.running || item.taskStatus || promptAgentCoordinator.running(item.id)) return false;
    const draft = promptAgentCoordinator.loadComposer(item.id);
    return !draft.text && !draft.attachments.length;
  });
};

// 工坊延迟挂载和快速换作品可能连续触发切换，同一次创建只交给最后仍在前台的页面。
const opening = new Map<PromptAgentMode, Promise<PromptAgentSession>>();
export const openWorkspaceSession = (agentMode: PromptAgentMode) => {
  const existing = opening.get(agentMode);
  if (existing) return existing;
  const request = promptAgentService.createSession({ agentMode }).finally(() => opening.delete(agentMode));
  opening.set(agentMode, request);
  return request;
};

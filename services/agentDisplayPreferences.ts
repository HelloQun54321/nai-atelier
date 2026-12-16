export interface AgentDisplayPreferences { thinkingExpanded: boolean; toolsExpanded: boolean; autoShowGenerated: boolean }
const KEY = 'nai_agent_display';
const normalize = (value: Partial<AgentDisplayPreferences> | null): AgentDisplayPreferences => ({
  thinkingExpanded: value?.thinkingExpanded === true,
  toolsExpanded: value?.toolsExpanded === true,
  autoShowGenerated: value?.autoShowGenerated !== false,
});

export function getAgentDisplayPreferences(): AgentDisplayPreferences {
  try {
    return normalize(JSON.parse(localStorage.getItem(KEY) || 'null'));
  } catch {
    return normalize(null);
  }
}

export function setAgentDisplayPreferences(patch: Partial<AgentDisplayPreferences>): AgentDisplayPreferences {
  const next = normalize({ ...getAgentDisplayPreferences(), ...patch });
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* 隐私模式忽略本地保存错误 */ }
  window.dispatchEvent(new CustomEvent('nai-agent-display-changed', { detail: next }));
  return next;
}

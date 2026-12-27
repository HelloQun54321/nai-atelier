import { readActiveNaiKey } from './naiKeyStorage';

interface RollStatus {
  running: boolean;
  roundInFlight: boolean;
  experimentId: string;
  revision?: number;
  rounds: number;
  maxRounds: number;
  generatedCount: number;
  stopReason: string;
  stopLabel: string;
  lastError: string;
}

export const AGENT_ROLL_FINISHED = 'nai-agent-roll-finished';
let status: RollStatus | undefined;
const listeners = new Set<() => void>();
const publish = (value: RollStatus | undefined) => {
  status = value;
  listeners.forEach(listener => listener());
};
export const getAgentRollSession = () => status;
export const subscribeAgentRoll = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

let tracker: { seriesId: string; stop: () => void; detach: () => void } | undefined;
export const stopAgentRoll = () => tracker?.stop();

/** 只跟随本页明确发起的连续 Roll。切工作区仍可观察，关页或切 Key 就通知后端停止。 */
export function trackAgentRoll(sessionId: string, seriesId: string, key: string) {
  if (!sessionId || !seriesId || !key || tracker?.seriesId === seriesId) return;
  if (tracker) {
    tracker.stop();
    tracker.detach();
    publish(undefined);
  }
  let timer: ReturnType<typeof setTimeout> | undefined, stopping = false, sequence = 0;
  const detach = () => {
    clearTimeout(timer);
    window.removeEventListener('pagehide', stop);
    window.removeEventListener('nai-api-key-changed', checkKey);
    window.removeEventListener('storage', checkKey);
  };
  const finish = (label?: string, error?: string) => {
    if (tracker?.stop !== stop) return;
    detach();
    tracker = undefined;
    publish(undefined);
    window.dispatchEvent(new CustomEvent(AGENT_ROLL_FINISHED, { detail: { label, error } }));
  };
  const send = async (stopRequested: boolean) => {
    const response = await fetch('/api/prompt-agent/control', {
      method: 'POST', keepalive: stopRequested, signal: AbortSignal.timeout(15_000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ action: stopRequested ? 'stop_roll' : 'observe_roll', seriesId, sessionId }),
    });
    if (!response.ok) throw new Error('连续 Roll 状态读取失败');
    const next = await response.json() as RollStatus;
    if (typeof next?.running !== 'boolean' || typeof next.roundInFlight !== 'boolean') throw new Error('连续 Roll 状态读取失败');
    return next;
  };
  const request = async (stopRequested: boolean) => {
    const version = ++sequence;
    clearTimeout(timer);
    try {
      const next = await send(stopRequested);
      if (tracker?.stop !== stop || sequence !== version) return;
      if (!next.running && !next.roundInFlight) { finish(next.stopLabel, next.lastError); return; }
      if (status?.running !== next.running || status?.rounds !== next.rounds || status?.revision !== next.revision ||
        status?.generatedCount !== next.generatedCount || status?.roundInFlight !== next.roundInFlight) publish(next);
      timer = setTimeout(() => { if (!stopping && readActiveNaiKey().trim() !== key) stop(); else void request(false); }, 1500);
    } catch {
      if (tracker?.stop !== stop || sequence !== version) return;
      if (!stopRequested) void send(true).catch(() => {});
      finish(undefined, '连续 Roll 状态读取失败，请检查生成队列');
    }
  };
  const stop = () => {
    if (stopping) return;
    stopping = true;
    void request(true);
  };
  const checkKey = () => { if (readActiveNaiKey().trim() !== key) stop(); };
  tracker = { seriesId, stop, detach };
  window.addEventListener('pagehide', stop);
  window.addEventListener('nai-api-key-changed', checkKey);
  window.addEventListener('storage', checkKey);
  if (readActiveNaiKey().trim() !== key) stop();
  else void request(false);
}

import { notifyLanAccessRequired, parseErrorResponse } from './api';

export const DEFAULT_GENERATION_TIMEOUT_SECONDS = 300;
export const MIN_GENERATION_TIMEOUT_SECONDS = 60;
export const MAX_GENERATION_TIMEOUT_SECONDS = 3600;
export const GENERATION_TIMEOUT_PRESET_MINUTES = [5, 10, 15, 30] as const;

export interface GenerationTimeoutSettings {
  timeoutSeconds: number;
  defaultSeconds: number;
  minSeconds: number;
  maxSeconds: number;
}

const normalizeSeconds = (value: unknown): number => {
  const numeric = Number(value);
  return Number.isInteger(numeric) && numeric >= MIN_GENERATION_TIMEOUT_SECONDS && numeric <= MAX_GENERATION_TIMEOUT_SECONDS
    ? numeric
    : DEFAULT_GENERATION_TIMEOUT_SECONDS;
};

/** 校验用户输入的分钟数（1～60 的整数），合法时换算为秒数，否则返回 null。 */
export const parseGenerationTimeoutMinutesInput = (raw: string): number | null => {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const minutes = Number(trimmed);
  const seconds = minutes * 60;
  if (!Number.isInteger(minutes) || seconds < MIN_GENERATION_TIMEOUT_SECONDS || seconds > MAX_GENERATION_TIMEOUT_SECONDS) {
    return null;
  }
  return seconds;
};

export const getGenerationTimeout = async (): Promise<GenerationTimeoutSettings> => {
  const response = await fetch(`/api/generation-timeout?_t=${Date.now()}`, { cache: 'no-store' });
  notifyLanAccessRequired(response);
  if (!response.ok) throw await parseErrorResponse(response);
  const data = await response.json();
  return {
    timeoutSeconds: normalizeSeconds(data?.timeoutSeconds),
    defaultSeconds: DEFAULT_GENERATION_TIMEOUT_SECONDS,
    minSeconds: MIN_GENERATION_TIMEOUT_SECONDS,
    maxSeconds: MAX_GENERATION_TIMEOUT_SECONDS,
  };
};

export const setGenerationTimeout = async (timeoutSeconds: number): Promise<GenerationTimeoutSettings> => {
  const response = await fetch('/api/generation-timeout', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ timeoutSeconds }),
  });
  notifyLanAccessRequired(response);
  if (!response.ok) throw await parseErrorResponse(response);
  const data = await response.json();
  return {
    timeoutSeconds: normalizeSeconds(data?.timeoutSeconds),
    defaultSeconds: DEFAULT_GENERATION_TIMEOUT_SECONDS,
    minSeconds: MIN_GENERATION_TIMEOUT_SECONDS,
    maxSeconds: MAX_GENERATION_TIMEOUT_SECONDS,
  };
};

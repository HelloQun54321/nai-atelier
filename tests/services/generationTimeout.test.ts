import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GENERATION_TIMEOUT_SECONDS,
  getGenerationTimeout,
  MAX_GENERATION_TIMEOUT_SECONDS,
  MIN_GENERATION_TIMEOUT_SECONDS,
  parseGenerationTimeoutMinutesInput,
  setGenerationTimeout,
} from '../../services/generationTimeout';

describe('generationTimeout', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parseGenerationTimeoutMinutesInput 校验 1～60 整数分钟并换算为秒', () => {
    expect(parseGenerationTimeoutMinutesInput('1')).toBe(60);
    expect(parseGenerationTimeoutMinutesInput('5')).toBe(300);
    expect(parseGenerationTimeoutMinutesInput(' 15 ')).toBe(900);
    expect(parseGenerationTimeoutMinutesInput('60')).toBe(3600);
    expect(parseGenerationTimeoutMinutesInput('0')).toBeNull();
    expect(parseGenerationTimeoutMinutesInput('61')).toBeNull();
    expect(parseGenerationTimeoutMinutesInput('5.5')).toBeNull();
    expect(parseGenerationTimeoutMinutesInput('-5')).toBeNull();
    expect(parseGenerationTimeoutMinutesInput('')).toBeNull();
    expect(parseGenerationTimeoutMinutesInput('abc')).toBeNull();
  });

  it('getGenerationTimeout 读取并归一化后端超时，异常值回退默认 5 分钟', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ timeoutSeconds: 900 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ timeoutSeconds: 10 }), { status: 200 })));

    await expect(getGenerationTimeout()).resolves.toEqual({
      timeoutSeconds: 900,
      defaultSeconds: DEFAULT_GENERATION_TIMEOUT_SECONDS,
      minSeconds: MIN_GENERATION_TIMEOUT_SECONDS,
      maxSeconds: MAX_GENERATION_TIMEOUT_SECONDS,
    });
    await expect(getGenerationTimeout()).resolves.toMatchObject({ timeoutSeconds: DEFAULT_GENERATION_TIMEOUT_SECONDS });
  });

  it('setGenerationTimeout 发送 PUT 保存并返回生效值，400 时透出后端报错', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ timeoutSeconds: 1800 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: '生图等待超时须为 1～60 分钟（60～3600 秒）' }), { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(setGenerationTimeout(1800)).resolves.toMatchObject({ timeoutSeconds: 1800 });
    expect(fetchMock).toHaveBeenCalledWith('/api/generation-timeout', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ timeoutSeconds: 1800 }),
    }));
    await expect(setGenerationTimeout(30)).rejects.toThrow(/1～60 分钟/);
  });
});

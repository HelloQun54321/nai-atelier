import { afterEach, expect, it, vi } from 'vitest';
import { promptAgentService, agentRuntimeWarning } from '../../services/promptAgent';
import type { PromptAgentConfig } from '../../services/promptAgent';
import type { PromptAgentDraft } from '../../types';
import { parsePromptTags, resolvePromptTranslations, subscribeTagTranslations } from '../../services/tagTranslations';

vi.mock('../../services/tagDictionary', () => ({
  normalizeTagQuery: (value: string) => value.replaceAll('_', ' ').replace(/\s+/g, ' ').trim().toLowerCase(),
  lookupTagDictionaryEntries: vi.fn(async () => new Map()),
  lookupTagTranslations: vi.fn(async () => new Map()),
}));

afterEach(() => vi.unstubAllGlobals());
const input = { sessionId: 'test', message: 'hello', draft: {} as PromptAgentDraft, context: {} };
const stream = (lines: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(lines)));

it('业务回调异常正常传播', async () => {
  stream('{"type":"text_delta","delta":"a"}\n{"type":"done"}\n');
  await expect(promptAgentService.run(input, () => { throw new Error('callback failed'); })).rejects.toThrow('callback failed');
});
it('服务端错误与缺少终态都不冒充成功', async () => {
  stream('{"type":"error","error":"provider failed"}\n');
  await expect(promptAgentService.run(input, () => {})).rejects.toThrow('provider failed');
  stream('{"type":"text_delta","delta":"a"}\n');
  await expect(promptAgentService.run(input, () => {})).rejects.toThrow('连接中断');
});
it('仅跳过坏 JSON，正确分发尾部完成事件', async () => {
  stream('bad json\n{"type":"text_delta","delta":"a"}\n{"type":"done"}');
  const callback = vi.fn();
  await promptAgentService.run(input, callback);
  expect(callback.mock.calls.map(([event]) => event.type)).toEqual(['text_delta', 'done']);
});

it.each(['run', 'getTask'] as const)('%s 收到已落盘译文事件后静默更新 Tag 翻译缓存', async source => {
  const tag = `agent-cached-translation-${source}`;
  const lookupTag = tag.replaceAll('-', ' ').toLowerCase();
  const event = { type: 'tag_translations', items: [{ tag: ` ${tag.replaceAll('-', '_')} `, chinese: '已保存译文' }] };
  const request = vi.fn(async (url: string, _init?: RequestInit) => url.endsWith('/run')
    ? new Response(`${JSON.stringify(event)}\n${JSON.stringify({ type: 'done', draft: {}, message: '', provider: '', model: '' })}\n`)
    : new Response(JSON.stringify({ events: [event] }), { headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', request);
  const listener = vi.fn();
  const unsubscribe = subscribeTagTranslations(listener);
  try {
    if (source === 'run') await promptAgentService.run(input, () => {});
    else await promptAgentService.getTask('test');
    expect(listener).toHaveBeenCalledTimes(1);
    await expect(resolvePromptTranslations(parsePromptTags(lookupTag))).resolves.toMatchObject([
      { lookupTag, chinese: '已保存译文', source: 'ai' },
    ]);
    expect(request.mock.calls.some(([url, init]) => url.includes('tag-translations') || String(init?.body || '').includes('"action":"translate"'))).toBe(false);
  } finally {
    unsubscribe();
  }
});

it('本地图片携带当前 Key，外部地址不会收到凭据', async () => {
  vi.stubGlobal('sessionStorage', { getItem: () => 'synthetic-key' });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['image'], { type: 'image/png' }))));
  const path = '/api/prompt-agent/local-image?sessionId=s&id=' + 'a'.repeat(32);
  await promptAgentService.getLocalImage(path);
  expect(fetch).toHaveBeenCalledWith(path, expect.objectContaining({ headers: { Authorization: 'Bearer synthetic-key' }, cache: 'no-store' }));
  await expect(promptAgentService.getLocalImage('https://example.com/image')).rejects.toThrow('引用无效');
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('后端旧版本、未重启与已同步状态有准确提示', () => {
  const config = { backendVersion: 'synthetic-version' } as PromptAgentConfig;
  expect(agentRuntimeWarning(config, 'synthetic-version')).toBe('');
  expect(agentRuntimeWarning({ ...config, restartRequired: true }, 'synthetic-version')).toContain('关闭原服务');
  expect(agentRuntimeWarning(config, 'next-version')).toContain('未同步');
  expect(agentRuntimeWarning({} as PromptAgentConfig, 'next-version')).toContain('旧版');
  expect(agentRuntimeWarning({ ...config, sourceVersion: 'new-version' }, 'synthetic-version')).toContain('关闭原服务');
  expect(agentRuntimeWarning({ ...config, sourceVersion: 'synthetic-version' }, 'old-page')).toContain('刷新页面');
  expect(agentRuntimeWarning({ ...config, sourceVersion: 'synthetic-version' }, 'old-page')).not.toContain('关闭原服务');
});
it('权限切档发送规范参数，后端拒绝的原因可见', async () => {
  const request = vi.fn(async () => new Response(JSON.stringify({ permissionMode: 'full' }), { headers: { 'content-type': 'application/json' } })); vi.stubGlobal('fetch', request);
  expect((await promptAgentService.setPermissionMode('full')).permissionMode).toBe('full');
  expect(request).toHaveBeenCalledWith('/api/prompt-agent/permissions', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ mode: 'full' }) }));
  request.mockImplementation(async () => new Response(JSON.stringify({ error: '请先停止当前 Agent 任务' }), { status: 409, headers: { 'content-type': 'application/json' } }));
  await expect(promptAgentService.setPermissionMode('read_only')).rejects.toThrow('请先停止当前 Agent 任务');
});

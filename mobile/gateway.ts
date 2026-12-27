import { GenerationTasks, validateGenerationInterval, validateGenerationIntervalJitter } from '../worker/generationTasks.mjs';
import { native, nativeFetch, bytesToBase64 } from './native';
import { db } from './storage';
import { runHandler } from './node-http';
import { json } from '../worker/routes/types';
import { thumbnailResponse } from './image';
import { resolveNaiConnection, resolveNaiGatewayUrl } from '../worker/naiConnection.mjs';
import { fetchCodexData } from '../worker/codexRemote.mjs';
import { createAgentRollJobs, rollBalanceFromSubscription } from '../scripts/agent-roll-jobs.mjs';
import { generationJobRetainId } from './generationJobModel';
import { createMobileGenerationJobs, rememberNaiSubscription } from './generationJobs';
import { AITAG_BROWSER_HEADERS } from 'mobile:remote';
import {
  getNaiRuntime, applyNaiRuntimeOverride, computeNaiRuntimeSync, extractNaiRuntimeChunkPaths, fetchNaiRuntimeText,
  sanitizeNovelAiSubscription, CloudQueueCoordinator,
  normalizeCloudQueuePreferences, keyHashFromAuthorization, runAgentGenerationQueue,
  handleGenerateRequest, handleGenerateStreamRequest, handleGenerationTaskRequest, handleVibeEncodeRequest,
  recoverPendingVibeEncodings,
  assertVibeEncodingIdle,
} from 'mobile:gateway';

const tasks = new GenerationTasks();
const queue = new CloudQueueCoordinator((...args: any[]) => fetch(args[0], args[1]));
// 后台有限任务与手动／助手入口共用同一份单并发、暂停与间隔状态；这里只持有任务，不建持久表。
const generationJobs = createMobileGenerationJobs({ tasks, queue, readGatewayUrl: authorization => mobileNaiGatewayUrl(authorization) });
export const agentGenerationQueue = (keyHash: string, action: 'read' | 'pause' | 'resume' | 'cancel') => runAgentGenerationQueue(action, keyHash, tasks, generationJobs.jobs);
/** 独立设备只使用本机样张和当前账户，复用手机队列与原有授权费用复核。 */
export const agentRollServices = (req: { headers: Record<string, string> }, scope: { keyHash: string; preferences: { generationIntervalSeconds: number; generationIntervalJitterPercent: number } }) => {
  const authorization = req.headers.authorization || '';
  return {
    getNaiRuntime,
    readArtistPacks: async () => ({ packs: [] }),
    readNaiBalance: async () => {
      if (!scope.keyHash) return { available: false, reason: '请先配置 NovelAI Key' };
      const res = await fetch('/api/novelai-subscription', { headers: { authorization }, signal: AbortSignal.timeout(30_000) });
      if (!res.ok) return { available: false, reason: '无法读取账户额度' };
      return rollBalanceFromSubscription(await res.json());
    },
    ...createAgentRollJobs({
      jobs: generationJobs.jobs, key: scope.keyHash, context: {
        authorization, isRollPerUse: async () => resolveNaiConnection(authorization, await readSetting('nai_key_vault', [])).billingMode === 'per-use',
      },
      keepAlive: (token: string, active: boolean) => native.backgroundJob({ action: active ? 'retain' : 'release', id: generationJobRetainId(scope.keyHash, token) }),
      setInterval: () => tasks.setInterval(scope.keyHash, scope.preferences.generationIntervalSeconds, scope.preferences.generationIntervalJitterPercent),
    }),
  };
};
export async function agentInspectImageTags(buffer: Uint8Array, options: { model?: string; threshold?: number; characterThreshold?: number } = {}) {
  const status = await native.tagger({ action: 'status' });
  const model = typeof options.model === 'string' ? options.model : status.model;
  if (!status.models?.some((item: any) => item.id === model && item.downloaded)) throw new Error('反推模型尚未就绪；请先在设置中下载并选择模型');
  return native.tagger({ action: 'infer', model, data: bytesToBase64(buffer), ...(Number.isFinite(options.threshold) ? { threshold: options.threshold } : {}), ...(Number.isFinite(options.characterThreshold) ? { characterThreshold: options.characterThreshold } : {}) });
}
export function assertMobileVibeNotBusy(vibeId: string) {
  if (tasks.size || [...generationJobs.jobs.jobs.values()].some(job => !['succeeded', 'failed', 'cancelled'].includes(job.state))) {
    throw Object.assign(new Error('请先完成或取消生成任务，再删除 Vibe'), { status: 409 });
  }
  assertVibeEncodingIdle(vibeId);
}
export async function readSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.prepare('SELECT value FROM settings WHERE key=?').bind(key).first<{ value: string }>();
  try { return row ? JSON.parse(row.value) : fallback; } catch { return fallback; }
}
export async function writeSetting(key: string, value: unknown) { await db.prepare('INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)').bind(key, JSON.stringify(value)).run(); }
export async function initMobileRuntime() {
  const cached = await readSetting('mobile_nai_runtime', null);
  if (cached) applyNaiRuntimeOverride(cached);
  // 页面重载后内存任务已经丢失：清掉上一页残留的保活与唤醒锁，不恢复旧任务。
  await native.backgroundJob({ action: 'reset' }).catch(() => {});
  await recoverPendingVibeEncodings(0);
  // 记住的 Key 先进入工坊，官方同步在后台完成。
  setTimeout(() => refreshRuntime().catch(console.warn), 1000);
}
async function refreshRuntime() {
  const previous = getNaiRuntime();
  if (previous.health?.ok && Date.now() - previous.syncedAt < 86400000) return;
  try {
    const html = await fetchNaiRuntimeText('https://novelai.net/image');
    const paths = extractNaiRuntimeChunkPaths(html);
    const texts = await Promise.all(paths.map(path => fetchNaiRuntimeText('https://novelai.net' + path)));
    const next = computeNaiRuntimeSync(texts.join('\n'));
    if (next.health.missed.length) throw new Error('官方规则未能完整提取：' + next.health.missed.join(', '));
    applyNaiRuntimeOverride({ ...next.runtime, syncedAt: Date.now(), health: next.health }); await writeSetting('mobile_nai_runtime', getNaiRuntime());
  } catch (error) {
    applyNaiRuntimeOverride({ health: { ok: false, reason: String(error) } });
    await writeSetting('mobile_nai_runtime', getNaiRuntime());
    setTimeout(() => refreshRuntime().catch(console.warn), 300000);
  }
}
export const mobileNaiGatewayUrl = async (authorization: string) => resolveNaiGatewayUrl(authorization, await readSetting('nai_key_vault', []));
export async function queuePreferences(authorization: string, next?: any) {
  const hash = keyHashFromAuthorization(authorization);
  const key = 'mobile_queue_' + hash;
  const old = normalizeCloudQueuePreferences(await readSetting(key, {}));
  if (next === undefined) return old;
  if (!hash) throw new Error('请先配置 NovelAI API Key');
  if (next.generationIntervalSeconds !== undefined) validateGenerationInterval(next.generationIntervalSeconds);
  if (next.generationIntervalJitterPercent !== undefined) validateGenerationIntervalJitter(next.generationIntervalJitterPercent);
  const value = normalizeCloudQueuePreferences({ ...old, ...next });
  if (next.enabled === true && !value.serviceUrl) throw new Error('请先填写公共队列服务地址');
  await writeSetting(key, value); return value;
}
const DEFAULT_MOBILE_GENERATION_TIMEOUT_SECONDS = 300;
const MIN_MOBILE_GENERATION_TIMEOUT_SECONDS = 60;
const MAX_MOBILE_GENERATION_TIMEOUT_SECONDS = 3600;
const normalizeMobileGenerationTimeout = (value: unknown) => {
  const numeric = Number(value);
  return Number.isInteger(numeric) && numeric >= MIN_MOBILE_GENERATION_TIMEOUT_SECONDS && numeric <= MAX_MOBILE_GENERATION_TIMEOUT_SECONDS
    ? numeric
    : DEFAULT_MOBILE_GENERATION_TIMEOUT_SECONDS;
};
const readMobileGenerationTimeoutSeconds = async () => normalizeMobileGenerationTimeout(await readSetting('mobile_generation_timeout_seconds', DEFAULT_MOBILE_GENERATION_TIMEOUT_SECONDS));

export async function mobileGateway(request: Request): Promise<Response | null> {
  const url = new URL(request.url), path = url.pathname, authorization = request.headers.get('authorization') || '';
  if (path === '/api/codex/data') {
    if (request.method !== 'GET') return json({ error: '法典仅支持读取' }, 405);
    return fetchCodexData(url.searchParams.get('url') || '', nativeFetch, request.signal);
  }
  if (path === '/api/novelai-runtime') return json(getNaiRuntime());
  if (path === '/api/novelai-subscription') {
    const gatewayUrl = await mobileNaiGatewayUrl(authorization);
    const response = await (gatewayUrl ? nativeFetch : fetch)(gatewayUrl ? `${gatewayUrl}/user/subscription` : 'https://image.novelai.net/user/subscription', { headers: { authorization }, signal: request.signal, ...(gatewayUrl ? { redirect: 'error' as const } : {}) });
    if (!response.ok) return response;
    const subscription = sanitizeNovelAiSubscription(await response.json(), gatewayUrl); rememberNaiSubscription(authorization, subscription); return json(subscription);
  }
  if (path === '/api/generation-queue/preferences') return json(await queuePreferences(authorization, request.method === 'PUT' ? await request.json() : undefined));
  if (path === '/api/generation-queue/status') { const keyHash = keyHashFromAuthorization(authorization); const item = queue.get(keyHash, url.searchParams.get('taskId') || ''); return item ? json({ ...item, controller: undefined, keyHash: undefined }) : json({ error: '排队任务不存在' }, 404); }
  if (path === '/api/generation-queue/cancel') {
    const keyHash = keyHashFromAuthorization(authorization);
    const body = await request.json(), item = queue.get(keyHash, body.taskId);
    if (!item) return json({ error: '排队任务不存在' }, 404);
    if (!item.cancelable || !item.controller) return json({ error: '当前任务已不能取消' }, 409);
    item.controller.abort(new DOMException('已取消', 'AbortError'));
    queue.update(keyHash, body.taskId, { phase: 'cancelled', cancelable: false, controller: null });
    return json({ status: 'ok' });
  }
  if (path === '/api/generation-job') {
    const preferences = await queuePreferences(authorization);
    const keyHash = keyHashFromAuthorization(authorization);
    if (keyHash) tasks.setInterval(keyHash, preferences.generationIntervalSeconds, preferences.generationIntervalJitterPercent);
    return generationJobs.handle(request);
  }
  if (path === '/api/generation-task') {
    const preferences = await queuePreferences(authorization);
    return runHandler(request, (req, res) => handleGenerationTaskRequest(req, res, '', tasks, { preferences, jobs: generationJobs.jobs, saveInterval: (seconds: number, jitterPercent?: number) => queuePreferences(authorization, { generationIntervalSeconds: seconds, ...(jitterPercent === undefined ? {} : { generationIntervalJitterPercent: jitterPercent }) }) }));
  }
  if (path === '/api/generation-timeout') {
    const payload = (timeoutSeconds: number) => ({
      timeoutSeconds,
      defaultSeconds: DEFAULT_MOBILE_GENERATION_TIMEOUT_SECONDS,
      minSeconds: MIN_MOBILE_GENERATION_TIMEOUT_SECONDS,
      maxSeconds: MAX_MOBILE_GENERATION_TIMEOUT_SECONDS,
    });
    if (request.method === 'GET') return json(payload(await readMobileGenerationTimeoutSeconds()));
    if (request.method !== 'PUT') return json({ error: 'Method not allowed' }, 405);
    const body = await request.json().catch(() => ({}));
    const numeric = Number(body?.timeoutSeconds);
    if (!Number.isInteger(numeric) || numeric < MIN_MOBILE_GENERATION_TIMEOUT_SECONDS || numeric > MAX_MOBILE_GENERATION_TIMEOUT_SECONDS) {
      return json({ error: '生图等待超时须为 1～60 分钟（60～3600 秒）', code: 'invalid_generation_timeout' }, 400);
    }
    await writeSetting('mobile_generation_timeout_seconds', numeric);
    queue.waitTimeoutMs = numeric * 1000;
    return json(payload(numeric));
  }
  if (path === '/api/generate' || path === '/api/generate-stream') {
    const prefs = await queuePreferences(authorization);
    const handler = path.endsWith('-stream') ? handleGenerateStreamRequest : handleGenerateRequest;
    const gatewayUrl = await mobileNaiGatewayUrl(authorization);
    const timeoutSeconds = await readMobileGenerationTimeoutSeconds();
    queue.waitTimeoutMs = timeoutSeconds * 1000;
    return runHandler(request, (req, res) => handler(req, res, '', 0, queue, prefs, (...args: any[]) => (gatewayUrl ? nativeFetch : fetch)(args[0], args[1]), { tasks, gatewayUrl, generationTimeoutMs: timeoutSeconds * 1000 }));
  }
  const encode = path.match(/^\/api\/vibes\/([^/]+)\/encodings$/);
  if (encode && request.method === 'POST') {
    const gatewayUrl = await mobileNaiGatewayUrl(authorization);
    const timeoutSeconds = await readMobileGenerationTimeoutSeconds();
    return runHandler(request, (req, res) => handleVibeEncodeRequest(req, res, '', 0, decodeURIComponent(encode[1]), (...args: any[]) => (gatewayUrl ? nativeFetch : fetch)(args[0], args[1]), gatewayUrl, { generationTimeoutMs: timeoutSeconds * 1000 }));
  }
  if (path.startsWith('/api/image-tagger')) {
    const action = path === '/api/image-tagger' ? 'infer' : path.split('/').pop();
    const options = action === 'infer' ? { model: url.searchParams.get('model') || undefined, ...(url.searchParams.has('threshold') ? { threshold: Number(url.searchParams.get('threshold')) } : {}), ...(url.searchParams.has('characterThreshold') ? { characterThreshold: Number(url.searchParams.get('characterThreshold')) } : {}), data: bytesToBase64(new Uint8Array(await request.arrayBuffer())) } : request.method === 'POST' ? await request.json() : {};
    return json(await native.tagger({ action, ...options }));
  }
  if (path === '/api/media/prewarm') return json({ ok: true });
  if (path === '/api/media/cache') return json({ bytes: 0 });
  if (path === '/api/media') {
    const source = url.searchParams.get('source') || url.searchParams.get('url') || url.searchParams.get('src') || '';
    const variant = url.searchParams.get('variant') || 'original';
    if (source.startsWith('/api/')) {
      const {canUseMediaGateway}=await import('../services/mobileImageCache');
      if(!canUseMediaGateway(source))return json({error:'不支持的本地图片来源'},400);
      return thumbnailResponse(await fetch(new URL(source, location.origin),{signal:request.signal}),variant);
    }
    const { validateMediaSource } = await import('../worker/mediaValidation');
    const validated = validateMediaSource(source);
    if (!validated) return json({ error: '不支持的图片来源' }, 400);
    const headers:Record<string,string> = /pximg.net/.test(source) ? { referer: 'https://www.pixiv.net/' } : /10118899.xyz/.test(source) ? { ...AITAG_BROWSER_HEADERS, accept:'image/*' } : {};
    const response = await fetch(source, { headers, signal: request.signal });
    if (!response.ok) return response;
    return thumbnailResponse(response,variant);
  }
  return null;
}
